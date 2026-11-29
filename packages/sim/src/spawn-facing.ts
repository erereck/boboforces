import { wrapAngle } from '@boboforces/shared';
import {
  BLOCK_FLAG,
  createRayHit,
  raycastGrid,
  type BlockRegistry,
  type StaticColliders,
  type WorldGrid,
} from '@boboforces/world';
import { METRICS } from './config/metrics.ts';
import { SPAWN_FACING } from './config/rules.ts';

/**
 * M12 (fase 7b): para onde o bobo olha ao nascer. O yaw vem do marcador do mapa (o `mapc` aponta quase todos para o
 * meio do mapa); quando há parede logo à frente (o abrigo de 2,5 m dos nascimentos do Ringue, o nicho atrás de um
 * pilar), o nascido ficava de cara para ela, sem pista de onde está o jogo. Aqui, uma vez por mapa (no `SimMap`, sem
 * mudar o ponto; e nas casas dos times sem ponto do Sandbox): se a vista no rumo do marcador, na altura do olho e nos
 * dois rumos vizinhos (±22,5°), acaba antes de `SPAWN_FACING.keepM`, o yaw vira o do lado mais aberto (a maior
 * abertura entre `directions` rumos, medida pelo pior de 3 vizinhos, com um bônus para o rumo do marcador). Só conta o
 * que tapa a vista (revisão: a cerca, o vidro e a prop fina não). Determinístico (só raios na grade e nas props).
 *
 * M13 (Q5): na LARGADA, o humano que nasceria olhando a nuca de um aliado de verdade (outro do time já posto num ponto)
 * a menos de `keepM` vira para outro rumo (`startYawAwayFromMates`): no Construto, o humano do time A nascia virado para
 * o aliado a 3,2 m, a 7° do centro da mira. Só entre os rumos cuja vista do cenário não é pior que a do rumo da 7b (até
 * `keepM`); sem nenhum, fica o da 7b. O respawn e os bots ficam com o rumo da 7b (revisão: com os aliados contados no
 * mapa, as colunas de pontos do Ringue voltavam a olhar a mureta do abrigo).
 */

/** A área jogável (as paredes invisíveis contam como parede). */
interface FacingArea {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Os pés de um aliado já posto na largada. */
export interface FacingMate {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const NO_MATES: readonly FacingMate[] = [];
const hit = createRayHit();
const free = new Float64Array(SPAWN_FACING.directions);
const sceneFree = new Float64Array(SPAWN_FACING.directions);
const mateFree = new Float64Array(SPAWN_FACING.directions);

/** Distância (m) no plano até o cilindro de raio `r` em (cx, cz), saindo de (x, z) no rumo (dx, dz); `Infinity` se não toca. */
function rayCylinder(x: number, z: number, dx: number, dz: number, cx: number, cz: number, r: number): number {
  const ox = cx - x;
  const oz = cz - z;
  const along = ox * dx + oz * dz;
  if (along <= 0) return Infinity;
  const side2 = ox * ox + oz * oz - along * along;
  const r2 = r * r;
  if (side2 > r2) return Infinity;
  return Math.max(0, along - Math.sqrt(r2 - side2));
}

/** Distância livre (m) do olho em (x, y, z) no rumo `yaw` (frente = −sin, −cos), até a parede ou a borda da área. */
function freeAhead(
  grid: WorldGrid,
  blocks: BlockRegistry,
  colliders: StaticColliders | null,
  area: FacingArea | null,
  x: number,
  y: number,
  z: number,
  yaw: number,
): number {
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  let range: number = SPAWN_FACING.rangeM;
  if (area !== null) {
    if (dx > 1e-9) range = Math.min(range, (area.maxX - x) / dx);
    else if (dx < -1e-9) range = Math.min(range, (area.minX - x) / dx);
    if (dz > 1e-9) range = Math.min(range, (area.maxZ - z) / dz);
    else if (dz < -1e-9) range = Math.min(range, (area.minZ - z) / dz);
    range = Math.max(0, range);
  }
  if (range <= 0) return 0;
  const eye = y + METRICS.eyeHeight;
  return raycastGrid(grid, blocks, x, eye, z, dx, 0, dz, range, BLOCK_FLAG.blocksSight, hit, colliders)
    ? hit.distance
    : range;
}

/** Distância (m) até o aliado mais perto (no mesmo piso) no rumo `yaw`; `Infinity` se nenhum. */
function mateAhead(mates: readonly FacingMate[], x: number, y: number, z: number, yaw: number): number {
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  let d = Infinity;
  for (let i = 0; i < mates.length; i++) {
    const m = mates[i]!;
    if (Math.abs(m.y - y) > SPAWN_FACING.mateFloorM) continue;
    d = Math.min(d, rayCylinder(x, z, dx, dz, m.x, m.z, SPAWN_FACING.mateRadiusM));
  }
  return d;
}

/** O pior de 3 rumos vizinhos (o leque de ±22,5°). */
function wideAt(arr: Float64Array, k: number): number {
  const n = arr.length;
  return Math.min(arr[(k + n - 1) % n]!, arr[k]!, arr[(k + 1) % n]!);
}

/**
 * O yaw de nascimento do ponto (pés em x, y, z) com o yaw do marcador `yaw`: o mesmo, com a vista livre à frente; senão
 * o rumo mais aberto (ver `SPAWN_FACING`).
 */
export function openSpawnYaw(
  grid: WorldGrid,
  blocks: BlockRegistry,
  colliders: StaticColliders | null,
  area: FacingArea | null,
  x: number,
  y: number,
  z: number,
  yaw: number,
): number {
  const n = SPAWN_FACING.directions;
  const step = (Math.PI * 2) / n;
  // Os rumos começam no do marcador: o 0 é ele mesmo (e o desempate fica com o mais perto dele). A frente conta com os
  // dois vizinhos (o pilar colado num canto da vista também tapa).
  free[0] = freeAhead(grid, blocks, colliders, area, x, y, z, yaw);
  free[1] = freeAhead(grid, blocks, colliders, area, x, y, z, yaw + step);
  free[n - 1] = freeAhead(grid, blocks, colliders, area, x, y, z, yaw - step);
  if (Math.min(free[0]!, free[1]!, free[n - 1]!) >= SPAWN_FACING.keepM) return yaw;
  for (let k = 2; k < n - 1; k++) free[k] = freeAhead(grid, blocks, colliders, area, x, y, z, yaw + k * step);
  let best = 0;
  let bestValue = -Infinity;
  for (let k = 0; k < n; k++) {
    const wide = wideAt(free, k);
    const value = wide + SPAWN_FACING.bonusM * Math.cos(k * step);
    if (value > bestValue + 1e-9) {
      bestValue = value;
      best = k;
    }
  }
  return best === 0 ? yaw : wrapAngle(yaw + best * step);
}

/**
 * M13 (Q5): o yaw da LARGADA de um humano em (x, y, z), partindo do rumo `yaw` do ponto (o da 7b), com os aliados já
 * postos `mates`. Fica o mesmo se nenhum aliado do mesmo piso está no leque (±22,5°) antes de `keepM` (ou antes da
 * parede, se ela vem antes). Senão, o rumo mais aberto entre os que: (a) têm a vista do cenário pelo menos tão boa quanto
 * a do rumo de partida (até `keepM`) e (b) não têm aliado no leque antes de `keepM` (ou da parede); sem nenhum, o de
 * partida. Nunca deixa a vista do cenário pior que a da 7b.
 */
export function startYawAwayFromMates(
  grid: WorldGrid,
  blocks: BlockRegistry,
  colliders: StaticColliders | null,
  area: FacingArea | null,
  x: number,
  y: number,
  z: number,
  yaw: number,
  mates: readonly FacingMate[] = NO_MATES,
): number {
  if (mates.length === 0) return yaw;
  const n = SPAWN_FACING.directions;
  const step = (Math.PI * 2) / n;
  const keep = SPAWN_FACING.keepM;
  for (let k = 0; k < n; k++) {
    const a = yaw + k * step;
    sceneFree[k] = freeAhead(grid, blocks, colliders, area, x, y, z, a);
    mateFree[k] = Math.min(sceneFree[k]!, mateAhead(mates, x, y, z, a));
  }
  // O aliado tapa o leque quando chega antes da parede e antes de `keepM`.
  const blocked = (k: number): boolean => wideAt(mateFree, k) < Math.min(keep, wideAt(sceneFree, k));
  if (!blocked(0)) return yaw;
  const need = Math.min(keep, wideAt(sceneFree, 0));
  let best = 0;
  let bestValue = -Infinity;
  for (let k = 1; k < n; k++) {
    const scene = wideAt(sceneFree, k);
    if (scene < need || blocked(k)) continue;
    const value = scene + SPAWN_FACING.bonusM * Math.cos(k * step);
    if (value > bestValue + 1e-9) {
      bestValue = value;
      best = k;
    }
  }
  return best === 0 ? yaw : wrapAngle(yaw + best * step);
}
