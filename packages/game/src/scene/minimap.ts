// M3 (fase 7a): o minimapa do quadrante livre (tela dividida de 3; PLANO_M3 "Tela dividida"; rodada 14, K7). Só
// retângulos da UI (nenhum caminho novo no render): a planta sai da grade uma vez (paredes a 1–1,5 m do chão, juntadas
// em retângulos) e das props; por cima, a cada quadro, as portas fechadas, a Caixa Misteriosa, os zumbis, os aliados e
// os jogadores locais na cor de cada um. Norte para cima (o −z do mundo, para onde a câmera olha com yaw 0), fixo.
import {
  capHeightPx,
  COLORS,
  paintIcon,
  paintText,
  pushRect,
  pushShape,
  type DrawList,
  type MsdfFont,
} from '@boboforces/ui';
import {
  BLOCK_FLAG,
  cellBlock,
  CELLS_PER_METER,
  type BlockRegistry,
  type StaticColliders,
  type WorldGrid,
} from '@boboforces/world';
import { BOX, CIRCLE, ENTITY_FLAG, ENTITY_KIND, type SimView } from '@boboforces/sim';

/** Números do minimapa (revisáveis). */
export const MINIMAP = {
  /** Parede = bloco que tapa a vista entre `wallFromM` e `wallToM` acima do chão do mapa. */
  wallFromM: 1,
  wallToM: 1.5,
  /** Props a partir desta altura entram na planta. */
  propMinM: 0.9,
  /** Teto de retângulos da planta (paredes e props), para a lista de desenho do quadro. */
  maxRects: 420,
  /** Margem dentro do quadrante (fração do lado menor). */
  marginFrac: 0.06,
  /** Tamanho dos pontos (px de referência 640×360, multiplicado pela escala da HUD). */
  playerPx: 5,
  allyPx: 3.5,
  zombiePx: 2.5,
  colors: {
    floor: 0x1d2530ff,
    wall: 0x8c97a6ff,
    prop: 0x5b6573ff,
    door: 0xf2b134ff,
    box: 0xe9eef5ff,
    zombie: 0x7bd36aff,
    ally: 0xc9d3e0ff,
    outline: 0x0b0f14ff,
  },
} as const;

/** A planta do mapa em metros: os limites e os retângulos (x0, z0, x1, z1) das paredes e das props. */
export interface MinimapPlan {
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
  readonly rects: Float32Array;
  /** Quantos retângulos são paredes (os primeiros); o resto até `count` são props. */
  readonly walls: number;
  readonly count: number;
}

const solidAt = (world: WorldGrid, blocks: BlockRegistry, x: number, y: number, z: number): boolean => {
  if (!world.inBounds(x, y, z)) return false;
  const b = cellBlock(world.get(x, y, z));
  return b !== 0 && (blocks.flags[b]! & (BLOCK_FLAG.solid | BLOCK_FLAG.blocksSight)) !== 0;
};

/** O chão do mapa (célula y do bloco mais alto mais comum), por amostra de 1 coluna a cada 4×4. */
function groundCell(world: WorldGrid, blocks: BlockRegistry, x0: number, z0: number, x1: number, z1: number): number {
  const hist = new Uint32Array(world.sizeY + 1);
  for (let z = z0; z < z1; z += 4) {
    for (let x = x0; x < x1; x += 4) {
      for (let y = world.sizeY - 1; y >= 0; y--) {
        if (solidAt(world, blocks, x, y, z)) {
          hist[y + 1]!++;
          break;
        }
      }
    }
  }
  let best = 0;
  for (let i = 1; i < hist.length; i++) if (hist[i]! > hist[best]!) best = i;
  // O índice guarda "y do bloco + 1": é a célula onde ficam os pés.
  return best;
}

/**
 * A planta, uma vez por partida: as colunas com bloco que tapa a vista entre 1 e 1,5 m acima do chão viram parede, e
 * as paredes se juntam em retângulos (uma passada em linhas e o crescimento para baixo, como o mesher guloso); as props
 * (as caixas de colisão do mapa, sem janelas e portas) com 0,9 m ou mais entram por cima. Corta no teto de retângulos.
 */
export function buildMinimapPlan(
  world: WorldGrid,
  blocks: BlockRegistry,
  area: { readonly minX: number; readonly minZ: number; readonly maxX: number; readonly maxZ: number } | null,
  colliders: StaticColliders | null,
): MinimapPlan {
  const c = CELLS_PER_METER;
  const minX = area?.minX ?? 0;
  const minZ = area?.minZ ?? 0;
  const maxX = area?.maxX ?? world.sizeX / c;
  const maxZ = area?.maxZ ?? world.sizeZ / c;
  const x0 = Math.max(0, Math.floor(minX * c));
  const z0 = Math.max(0, Math.floor(minZ * c));
  const x1 = Math.min(world.sizeX, Math.ceil(maxX * c));
  const z1 = Math.min(world.sizeZ, Math.ceil(maxZ * c));
  const w = Math.max(0, x1 - x0);
  const h = Math.max(0, z1 - z0);
  const ground = groundCell(world, blocks, x0, z0, x1, z1);
  const yFrom = ground + Math.round(MINIMAP.wallFromM * c);
  const yTo = ground + Math.round(MINIMAP.wallToM * c);
  const wall = new Uint8Array(w * h);
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      for (let y = yFrom; y <= yTo; y++) {
        if (solidAt(world, blocks, x0 + x, y, z0 + z)) {
          wall[z * w + x] = 1;
          break;
        }
      }
    }
  }
  const rects = new Float32Array(MINIMAP.maxRects * 4);
  let count = 0;
  // Guloso: a corrida mais longa na linha, crescendo para baixo enquanto a linha de baixo tem a mesma corrida inteira.
  for (let z = 0; z < h && count < MINIMAP.maxRects; z++) {
    for (let x = 0; x < w && count < MINIMAP.maxRects;) {
      if (wall[z * w + x] !== 1) {
        x++;
        continue;
      }
      let xe = x;
      while (xe < w && wall[z * w + xe] === 1) xe++;
      let ze = z + 1;
      for (; ze < h; ze++) {
        let full = true;
        for (let k = x; k < xe && full; k++) full = wall[ze * w + k] === 1;
        if (!full) break;
      }
      for (let zz = z; zz < ze; zz++) wall.fill(2, zz * w + x, zz * w + xe);
      rects.set([(x0 + x) / c, (z0 + z) / c, (x0 + xe) / c, (z0 + ze) / c], count * 4);
      count++;
      x = xe;
    }
  }
  const walls = count;
  if (colliders !== null) {
    const groundM = ground / c;
    for (let i = 0; i < colliders.count && count < MINIMAP.maxRects; i++) {
      // Janelas e portas (dono -1) ficam de fora: as portas são desenhadas pelo estado.
      if (colliders.owner[i]! < 0) continue;
      const o = i * 6;
      const b = colliders.boxes;
      if (b[o + 4]! - Math.max(groundM, b[o + 1]!) < MINIMAP.propMinM) continue;
      if (b[o + 3]! < minX || b[o]! > maxX || b[o + 5]! < minZ || b[o + 2]! > maxZ) continue;
      rects.set([b[o]!, b[o + 2]!, b[o + 3]!, b[o + 5]!], count * 4);
      count++;
    }
  }
  return { minX, minZ, maxX, maxZ, rects, walls, count };
}

/** Onde desenhar e quem é quem (índices de entidade dos locais e a cor de cada um). */
export interface MinimapFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Escala da HUD (px de referência 640×360 → px da superfície). */
  readonly scale: number;
  readonly locals: readonly number[];
  readonly localColors: readonly number[];
  /** Time dos aliados que aparecem (o dos locais; -1 = nenhum: FFA). */
  readonly allyTeam: number;
  /** Bobo Zombies: os zumbis aparecem. */
  readonly zombies: boolean;
  /** M6 (fase 6b): o time da horda de bots, que aparece como os zumbis (a Horda armada: 1; -1 = nenhum). */
  readonly hordeTeam?: number;
  /**
   * M13 (Q2): o símbolo de cada local (0 ▲, 1 ●, 2 ■, 3 ◆: o número do jogador, o mesmo da vista e da HUD), na ordem de
   * `locals`; ausente = o ponto quadrado de antes.
   */
  readonly localIcons?: readonly number[];
  /** M13 (Q2): a cor de cada time (os pontos do Domination com dono); ausente = sem os pontos. */
  readonly teamColors?: readonly number[];
  /** M13 (Q2): as letras dos pontos e dos sítios ("A", "B"…); `null` = só os quadrados. */
  readonly font?: MsdfFont | null;
  readonly letters?: readonly string[];
}

/** M13 (Q2): as cores do que é objetivo no minimapa (o neutro, os sítios da Boom Box e as duas zonas do Royale). */
const OBJECTIVE = {
  neutral: 0xc9d3e0ff,
  site: 0xf2b134ff,
  zone: 0xe9eef5ff,
  nextZone: 0xf2b134ff,
  /** Os pontos de cada círculo da zona. */
  zoneDots: 48,
} as const;

/** Desenha o minimapa centrado na área (sem alocar: os pontos saem direto da vista). */
export function drawMinimap(list: DrawList, plan: MinimapPlan, v: SimView, f: MinimapFrame): void {
  const spanX = Math.max(1, plan.maxX - plan.minX);
  const spanZ = Math.max(1, plan.maxZ - plan.minZ);
  const margin = Math.min(f.width, f.height) * MINIMAP.marginFrac;
  const k = Math.min((f.width - margin * 2) / spanX, (f.height - margin * 2) / spanZ);
  if (!(k > 0)) return;
  const ox = f.x + (f.width - spanX * k) / 2 - plan.minX * k;
  const oy = f.y + (f.height - spanZ * k) / 2 - plan.minZ * k;
  const C = MINIMAP.colors;
  pushRect(list, ox + plan.minX * k, oy + plan.minZ * k, spanX * k, spanZ * k, C.floor);
  const r = plan.rects;
  for (let i = 0; i < plan.count; i++) {
    const o = i * 4;
    const x = ox + r[o]! * k;
    const y = oy + r[o + 1]! * k;
    // Uma parede fina ainda aparece (pelo menos 1 px).
    const w = Math.max(1, (r[o + 2]! - r[o]!) * k);
    const h = Math.max(1, (r[o + 3]! - r[o + 1]!) * k);
    pushRect(list, x, y, w, h, i < plan.walls ? C.wall : C.prop);
  }
  const mo = v.mapObjects;
  if (mo !== null) {
    for (let d = 0; d < mo.doors; d++) {
      if (mo.doorOpen[d] === 1) continue;
      const o = d * 6;
      const b = mo.doorBox;
      pushRect(
        list,
        ox + b[o]! * k,
        oy + b[o + 2]! * k,
        Math.max(2, (b[o + 3]! - b[o]!) * k),
        Math.max(2, (b[o + 5]! - b[o + 2]!) * k),
        C.door,
      );
    }
    if (mo.boxSpots > 0) {
      const at = mo.boxState[BOX.active]!;
      if (at >= 0 && at < mo.boxSpots) dot(list, ox + mo.boxX[at]! * k, oy + mo.boxZ[at]! * k, 4 * f.scale, C.box);
    }
  }
  const s = f.scale;
  drawObjectives(list, plan, v, f, ox, oy, k, s);
  for (let i = 0; i < v.count; i++) {
    if (v.alive[i] !== 1 || v.flags[i]! & ENTITY_FLAG.dead) continue;
    const kind = v.kind[i];
    const px = ox + v.position[i * 3]! * k;
    const pz = oy + v.position[i * 3 + 2]! * k;
    if (kind === ENTITY_KIND.zombie || (kind === ENTITY_KIND.bobo && v.team[i] === (f.hordeTeam ?? -1))) {
      if (f.zombies) dot(list, px, pz, MINIMAP.zombiePx * s, C.zombie);
    } else if (kind === ENTITY_KIND.bobo && f.allyTeam >= 0 && v.team[i] === f.allyTeam && !f.locals.includes(i)) {
      dot(list, px, pz, MINIMAP.allyPx * s, C.ally);
    }
  }
  // Os locais por cima de tudo, com contorno e um risquinho para onde olham.
  for (let p = 0; p < f.locals.length; p++) {
    const i = f.locals[p]!;
    if (i < 0 || i >= v.count || v.alive[i] !== 1 || v.flags[i]! & ENTITY_FLAG.dead) continue;
    const px = ox + v.position[i * 3]! * k;
    const pz = oy + v.position[i * 3 + 2]! * k;
    const size = MINIMAP.playerPx * s;
    const color = f.localColors[p] ?? COLORS.texto;
    const icon = f.localIcons?.[p] ?? -1;
    if (icon >= 0) {
      // M13 (Q2): o símbolo do jogador (▲ ● ■ ◆), maior que o ponto, com o contorno escuro por trás.
      const big = Math.max(5, Math.round(size * 1.6));
      paintIcon(list, icon, Math.round(px - big / 2) - 1, Math.round(pz - big / 2) - 1, big + 2, C.outline);
      paintIcon(list, icon, Math.round(px - big / 2), Math.round(pz - big / 2), big, color);
    } else {
      dot(list, px, pz, size + 2 * s, C.outline);
      dot(list, px, pz, size, color);
    }
    const yaw = v.yaw[i]!;
    const reach = icon >= 0 ? size * 1.3 : size;
    dot(list, px - Math.sin(yaw) * reach, pz - Math.cos(yaw) * reach, size * 0.45, color);
  }
}

/**
 * M13 (Q2): o que é objetivo, por baixo dos bonecos: os pontos do Domination (o quadrado na cor do dono, com a letra),
 * os sítios da Boom Box (âmbar, com a letra) e a zona do Royale (o círculo de agora e, em âmbar, o próximo).
 */
function drawObjectives(
  list: DrawList,
  plan: MinimapPlan,
  v: SimView,
  f: MinimapFrame,
  ox: number,
  oy: number,
  k: number,
  s: number,
): void {
  const ring = Math.max(1, Math.round(1.5 * s));
  // `?? null`: a vista falsa dos testes não tem os campos dos modos.
  const cp = v.controlPoints ?? null;
  if (cp !== null && f.teamColors !== undefined) {
    for (let i = 0; i < cp.count; i++) {
      const owner = cp.owner[i]!;
      const color = owner >= 0 ? (f.teamColors[owner] ?? OBJECTIVE.neutral) : OBJECTIVE.neutral;
      const size = Math.max(8 * s, cp.radius[i]! * 2 * k);
      const x = ox + cp.x[i]! * k;
      const y = oy + cp.z[i]! * k;
      pushShape(
        list,
        Math.round(x - size / 2),
        Math.round(y - size / 2),
        Math.round(size),
        Math.round(size),
        color,
        0,
        ring,
      );
      objectiveLabel(list, f.font ?? null, f.letters?.[i] ?? '', x, y, size, color);
    }
  }
  const strike = v.strike ?? null;
  if (strike !== null) {
    for (let i = 0; i < strike.sites.length; i++) {
      const site = strike.sites[i]!;
      const size = Math.max(8 * s, site.radius * 2 * k);
      const x = ox + site.x * k;
      const y = oy + site.z * k;
      pushShape(
        list,
        Math.round(x - size / 2),
        Math.round(y - size / 2),
        Math.round(size),
        Math.round(size),
        OBJECTIVE.site,
        0,
        ring,
      );
      objectiveLabel(list, f.font ?? null, f.letters?.[i] ?? '', x, y, size, OBJECTIVE.site);
    }
  }
  const royale = v.royale ?? null;
  if (royale !== null) {
    const c = royale.circle;
    zoneRing(list, plan, ox, oy, k, c[CIRCLE.toCx]!, c[CIRCLE.toCz]!, c[CIRCLE.toR]!, s, OBJECTIVE.nextZone);
    zoneRing(list, plan, ox, oy, k, c[CIRCLE.cx]!, c[CIRCLE.cz]!, c[CIRCLE.r]!, s, OBJECTIVE.zone);
  }
}

/** A letra de um ponto ou sítio no meio do quadrado (sem fonte, nada). */
function objectiveLabel(
  list: DrawList,
  font: MsdfFont | null,
  text: string,
  x: number,
  y: number,
  size: number,
  color: number,
): void {
  if (font === null || text === '') return;
  const px = Math.max(8, size * 0.55);
  paintText(list, font, text, Math.round(x), Math.round(y - capHeightPx(font, px) / 2), px, color, 0, 0.5);
}

/**
 * Um círculo da zona em pontinhos (só retângulos: nenhum caminho novo no render), em metros (centro e raio). Revisão:
 * o que cai fora da planta não entra (a zona começa maior que o mapa e vazava para fora do quadrante).
 */
function zoneRing(
  list: DrawList,
  plan: MinimapPlan,
  ox: number,
  oy: number,
  k: number,
  cx: number,
  cz: number,
  r: number,
  s: number,
  color: number,
): void {
  if (!(r * k > 1)) return;
  const n = OBJECTIVE.zoneDots;
  const size = Math.max(1, Math.round(1.5 * s));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    if (x < plan.minX || x > plan.maxX || z < plan.minZ || z > plan.maxZ) continue;
    dot(list, ox + x * k, oy + z * k, size, color);
  }
}

function dot(list: DrawList, x: number, y: number, size: number, color: number): void {
  pushRect(
    list,
    Math.round(x - size / 2),
    Math.round(y - size / 2),
    Math.max(1, Math.round(size)),
    Math.max(1, Math.round(size)),
    color,
  );
}
