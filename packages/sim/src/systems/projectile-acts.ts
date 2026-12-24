import { FIGURE_BONE } from '@boboforces/format';
import { BLOCK_FLAG, createRayHit, raycastGrid } from '@boboforces/world';
import { METRICS } from '../config/metrics.ts';
import { weaponDef, type WeaponDef } from '../config/weapons.ts';
import { PROJ_HIT_WORDS, secondsToTicks } from '../constants.ts';
import { canHurt, isBody, PART_TORSO, type SimContext } from '../context.ts';
import { ENTITY_FLAG, NULL_ENTITY, type EntityId } from '../entity.ts';
import { rayBoxEntry, simEyeHeight } from '../hitbox.ts';
import type { SimState } from '../state.ts';
import { PROJECTILE_STATE } from '../view.ts';
import { clearLine } from './knockback.ts';
import { bodyOnSegment, explode, launchProjectile, rocketFuseTicks } from './projectiles.ts';

/**
 * M14 (C): os dois projéteis que não explodem nem somem no contato. Moram no pool de sempre (`SimState.proj*`), com o
 * estado em `projState` (`PROJECTILE_STATE`) e a posição atualizada a cada tick, até sumirem:
 * - **o chiclete** (`stickFuseS`): voa em arco, gruda no 1º contato (evento `projectile` `stick`; grudar não fere) e
 *   explode `stickFuseS` depois. No bobo, acompanha o corpo; se ele morre ou some, o chiclete cai de onde estava e gruda
 *   no chão, com o mesmo pavio. Na explosão, quem está com ele leva `damage`, e os outros, a área;
 * - **o bumerangue** (`returns`): vai reto até `rangeM`, vira e volta para a mão de quem jogou, onde ela estiver; acerta
 *   cada bobo do caminho uma vez na ida e uma na volta, sem parar neles. No bloco, quica fraco (evento `bounce`), cai e
 *   volta depois de `restS`; a volta atravessa o cenário (não fica preso atrás de nada), mas dentro dele não fere.
 */

export const BOOMERANG = {
  /** Folga (m) em volta da caixa do corpo: o bumerangue é grande e gira. */
  reachM: 0.25,
  /** Chegou a isto (m) da mão: pegou. */
  catchM: 0.7,
  /** No bloco: o que sobra da velocidade no quique, e quanto tempo (s) ele fica caído antes de voltar. */
  wallKeep: 0.35,
  restS: 0.6,
  gravity: 20,
  /** A altura da mão (fração da altura do olho). */
  handEye: 0.75,
  /** Teto da volta (s): quem jogou fugiu do bumerangue por tanto tempo que ele aparece na mão. */
  backMaxS: 4,
} as const;

const F = ENTITY_FLAG;
const ST = PROJECTILE_STATE;
/** Afastamento da superfície ao grudar ou quicar (m), como na granada. */
const SURFACE_OFFSET = 0.05;
/** O chiclete no corpo não passa disto (m) do topo da caixa (quem agacha o leva junto). */
const STICK_TOP_GAP = 0.1;

const rayHit = createRayHit();

/** Há um chiclete ou um bumerangue no pool? (O estado deles só entra no hash nesse caso.) */
export function anyProjectileAct(s: SimState): boolean {
  for (let p = 0; p < s.projCount; p++) {
    if (s.projAlive[p] === 0) continue;
    const def = weaponDef(s.projWeapon[p]!);
    if (def !== null && (def.stickFuseS > 0 || def.returns)) return true;
  }
  return false;
}

/** O bumerangue de `id` está fora da mão? */
export function boomerangOut(s: SimState, id: EntityId): boolean {
  for (let p = 0; p < s.projCount; p++) {
    if (s.projAlive[p] === 1 && s.projOwner[p] === id && weaponDef(s.projWeapon[p]!)?.returns === true) return true;
  }
  return false;
}

/** Refaz o `weaponAway` (a view) a partir do pool. */
export function updateWeaponAway(s: SimState): void {
  s.weaponAway.fill(0, 0, s.count);
  for (let p = 0; p < s.projCount; p++) {
    if (s.projAlive[p] === 0 || weaponDef(s.projWeapon[p]!)?.returns !== true) continue;
    const owner = s.projOwner[p]!;
    if (s.isCurrent(owner)) s.weaponAway[owner & 0xffff] = 1;
  }
}

/** O bobo renasceu: o bumerangue da outra vida volta para a mão (some do ar). */
export function recallBoomerangs(s: SimState, id: EntityId): void {
  for (let p = s.projCount - 1; p >= 0; p--) {
    if (s.projAlive[p] === 1 && s.projOwner[p] === id && weaponDef(s.projWeapon[p]!)?.returns === true)
      s.freeProjectile(p);
  }
}

/** Joga o bumerangue de `e` do olho, na direção (dx, dy, dz). O evento é só o `projectile` de lançamento. */
export function throwBoomerang(
  ctx: SimContext,
  e: number,
  def: WeaponDef,
  dx: number,
  dy: number,
  dz: number,
  eyeY: number,
): void {
  const s = ctx.s;
  const e3 = e * 3;
  const v = def.projectileSpeed;
  launchProjectile(
    ctx,
    s.idOf(e),
    def,
    s.position[e3]!,
    eyeY,
    s.position[e3 + 2]!,
    dx * v,
    dy * v,
    dz * v,
    rocketFuseTicks(def, ctx.hz),
  );
}

/** O raio do tick (a grade, com o que para bala); a resposta em `rayHit`. */
function castStep(ctx: SimContext, x: number, y: number, z: number, dx: number, dy: number, dz: number, t: number) {
  raycastGrid(ctx.grid, ctx.blocks, x, y, z, dx, dy, dz, t, BLOCK_FLAG.blocksBullets, rayHit, ctx.colliders);
  return rayHit.hit;
}

function setProjectile(s: SimState, p: number, x: number, y: number, z: number, vx: number, vy: number, vz: number) {
  const p3 = p * 3;
  s.projPosition[p3] = x;
  s.projPosition[p3 + 1] = y;
  s.projPosition[p3 + 2] = z;
  s.projVelocity[p3] = vx;
  s.projVelocity[p3 + 1] = vy;
  s.projVelocity[p3 + 2] = vz;
}

/**
 * O dono do projétil trocou de time desde o lançamento (o sobrevivente do Infection que morreu, o dono da sala que o mudou)?
 * O chiclete e o bumerangue dele somem: feririam os ex-colegas.
 */
function changedSides(ctx: SimContext, p: number): boolean {
  const s = ctx.s;
  const owner = s.projOwner[p]!;
  return s.isCurrent(owner) && s.team[owner & 0xffff] !== s.projTeam[p];
}

/** O corpo em que o chiclete está grudado (índice), ou -1 se ele morreu ou sumiu. */
function carrier(s: SimState, p: number): number {
  const id = s.projTarget[p]!;
  if (!s.isCurrent(id)) return -1;
  const t = id & 0xffff;
  return (s.flags[t]! & F.dead) !== 0 ? -1 : t;
}

/** Um tick do chiclete `p`. */
export function stickyStep(ctx: SimContext, p: number, def: WeaponDef): void {
  const s = ctx.s;
  const p3 = p * 3;
  const owner = s.projOwner[p]!;
  if (changedSides(ctx, p)) {
    s.freeProjectile(p);
    return;
  }
  if (s.projState[p] === ST.onBody) {
    const t = carrier(s, p);
    if (t < 0) dropFromBody(s, p);
    else rideBody(s, p, t);
  }
  const state = s.projState[p]!;
  if (state === ST.flying || state === ST.loose) {
    const vx = s.projVelocity[p3]!;
    const vy = s.projVelocity[p3 + 1]! - def.projectileGravity * ctx.dt;
    const vz = s.projVelocity[p3 + 2]!;
    const x = s.projPosition[p3]!;
    const y = s.projPosition[p3 + 1]!;
    const z = s.projPosition[p3 + 2]!;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const step = speed * ctx.dt;
    let stuck = false;
    if (step > 1e-9) {
      const dx = vx / speed;
      const dy = vy / speed;
      const dz = vz / speed;
      const wall = castStep(ctx, x, y, z, dx, dy, dz, step);
      const wallT = wall ? rayHit.distance : step;
      const target = state === ST.flying ? bodyOnSegment(ctx, owner, x, y, z, dx, dy, dz, wallT) : -1;
      if (target >= 0) {
        const t = ctx.figures.bestT();
        stickToBody(s, p, target, x + dx * t, y + dy * t, z + dz * t);
        stuck = true;
      } else if (wall) {
        s.projState[p] = ST.stuck;
        setProjectile(
          s,
          p,
          rayHit.x + rayHit.normalX * SURFACE_OFFSET,
          rayHit.y + rayHit.normalY * SURFACE_OFFSET,
          rayHit.z + rayHit.normalZ * SURFACE_OFFSET,
          0,
          0,
          0,
        );
        stuck = true;
      }
      if (stuck && state === ST.flying) {
        // Grudou: o pavio começa agora. O solto (o bobo morreu) segue com o dele, e sem outro evento.
        s.projFuseTicks[p] = Math.max(1, secondsToTicks(def.stickFuseS, ctx.hz));
        ctx.events.projectile(
          ctx.tick,
          'stick',
          p,
          def.code,
          owner,
          s.projPosition[p3]!,
          s.projPosition[p3 + 1]!,
          s.projPosition[p3 + 2]!,
          vx,
          vy,
          vz,
        );
        return;
      }
    }
    if (!stuck) setProjectile(s, p, x + vx * ctx.dt, y + vy * ctx.dt, z + vz * ctx.dt, vx, vy, vz);
    if (s.projPosition[p3 + 1]! < ctx.killPlaneY) {
      s.freeProjectile(p);
      return;
    }
  }
  if (--s.projFuseTicks[p]! > 0) return;
  popSticky(ctx, p, def);
  s.freeProjectile(p);
}

function stickToBody(s: SimState, p: number, t: number, x: number, y: number, z: number): void {
  const p3 = p * 3;
  const t3 = t * 3;
  const dx = x - s.position[t3]!;
  const dz = z - s.position[t3 + 2]!;
  const c = Math.cos(s.yaw[t]!);
  const n = Math.sin(s.yaw[t]!);
  s.projState[p] = PROJECTILE_STATE.onBody;
  s.projTarget[p] = s.idOf(t);
  // Nos eixos do bobo (a inversa do `rideBody`): virar leva o chiclete junto.
  s.projStick[p3] = dx * c - dz * n;
  s.projStick[p3 + 1] = y - s.position[t3 + 1]!;
  s.projStick[p3 + 2] = dx * n + dz * c;
  setProjectile(s, p, x, y, z, 0, 0, 0);
}

/** A altura da caixa de `t` agora (m), na escala do corpo. */
function bodyHeight(s: SimState, t: number): number {
  const h = (s.flags[t]! & F.crouching) !== 0 ? METRICS.aabbCrouchHeight : METRICS.aabbHeight;
  return h * s.bodyScale[t]! * s.chaosScale[t]!;
}

/** O chiclete `p` no lugar dele no corpo de `t`. */
function rideBody(s: SimState, p: number, t: number): void {
  const p3 = p * 3;
  const t3 = t * 3;
  const c = Math.cos(s.yaw[t]!);
  const n = Math.sin(s.yaw[t]!);
  const lx = s.projStick[p3]!;
  const lz = s.projStick[p3 + 2]!;
  s.projPosition[p3] = s.position[t3]! + lx * c + lz * n;
  s.projPosition[p3 + 1] =
    s.position[t3 + 1]! + Math.min(s.projStick[p3 + 1]!, Math.max(0, bodyHeight(s, t) - STICK_TOP_GAP));
  s.projPosition[p3 + 2] = s.position[t3 + 2]! - lx * n + lz * c;
}

/**
 * O bobo com o chiclete `p` morreu: ele cai do EIXO do corpo (a pele de quem morre encostado na parede está dentro dela, e
 * de lá a explosão não sairia).
 */
function dropFromBody(s: SimState, p: number): void {
  const id = s.projTarget[p]!;
  const t = id & 0xffff;
  const p3 = p * 3;
  if (s.generation[t] === id >>> 16) {
    s.projPosition[p3] = s.position[t * 3]!;
    s.projPosition[p3 + 2] = s.position[t * 3 + 2]!;
  }
  s.projState[p] = ST.loose;
  s.projTarget[p] = NULL_ENTITY;
}

function popSticky(ctx: SimContext, p: number, def: WeaponDef): void {
  const s = ctx.s;
  const p3 = p * 3;
  const owner = s.projOwner[p]!;
  let x = s.projPosition[p3]!;
  const y = s.projPosition[p3 + 1]!;
  let z = s.projPosition[p3 + 2]!;
  const t = s.projState[p] === ST.onBody ? carrier(s, p) : -1;
  if (t >= 0) {
    // No eixo do corpo: a pele do bobo encostado na parede pode estar dentro dela, e a área não sairia de lá.
    const t3 = t * 3;
    let dx = s.position[t3]! - x;
    let dz = s.position[t3 + 2]! - z;
    const l = Math.sqrt(dx * dx + dz * dz);
    dx = l > 1e-3 ? dx / l : 0;
    dz = l > 1e-3 ? dz / l : 0;
    const i = ctx.damage.push(t, owner, def.damage, PART_TORSO, FIGURE_BONE.torso, def.code, x, y, z);
    ctx.damage.setDirection(i, dx * 0.8, l > 1e-3 ? 0.6 : 1, dz * 0.8, def.killForce);
    x = s.position[t3]!;
    z = s.position[t3 + 2]!;
  }
  explode(ctx, x, y, z, def, owner, t);
}

/** Um tick do bumerangue `p`. */
export function boomerangStep(ctx: SimContext, p: number, def: WeaponDef): void {
  const s = ctx.s;
  const owner = s.projOwner[p]!;
  const o = s.isCurrent(owner) ? owner & 0xffff : -1;
  const gone = o < 0 || (s.flags[o]! & F.dead) !== 0;
  const state = s.projState[p]!;
  // Quem jogou morreu: a ida ainda vale; a volta não tem mão para onde ir.
  if (o < 0 || (gone && state !== ST.flying) || changedSides(ctx, p)) {
    s.freeProjectile(p);
    return;
  }
  if (state === ST.returning) {
    comeBack(ctx, p, def, o);
    return;
  }
  const p3 = p * 3;
  const resting = state === ST.resting;
  let vx = s.projVelocity[p3]!;
  let vy = s.projVelocity[p3 + 1]! - (resting ? BOOMERANG.gravity * ctx.dt : 0);
  let vz = s.projVelocity[p3 + 2]!;
  let x = s.projPosition[p3]!;
  let y = s.projPosition[p3 + 1]!;
  let z = s.projPosition[p3 + 2]!;
  const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const step = speed * ctx.dt;
  let bounced = false;
  if (step > 1e-9) {
    const dx = vx / speed;
    const dy = vy / speed;
    const dz = vz / speed;
    const wall = castStep(ctx, x, y, z, dx, dy, dz, step);
    if (!resting) hitPass(ctx, p, def, o, x, y, z, dx, dy, dz, wall ? rayHit.distance : step);
    if (wall) {
      const nx = rayHit.normalX;
      const ny = rayHit.normalY;
      const nz = rayHit.normalZ;
      x = rayHit.x + nx * SURFACE_OFFSET;
      y = rayHit.y + ny * SURFACE_OFFSET;
      z = rayHit.z + nz * SURFACE_OFFSET;
      const vn = 2 * (vx * nx + vy * ny + vz * nz);
      vx = (vx - vn * nx) * BOOMERANG.wallKeep;
      vy = (vy - vn * ny) * BOOMERANG.wallKeep;
      vz = (vz - vn * nz) * BOOMERANG.wallKeep;
      bounced = true;
    } else {
      x += vx * ctx.dt;
      y += vy * ctx.dt;
      z += vz * ctx.dt;
    }
  }
  setProjectile(s, p, x, y, z, vx, vy, vz);
  if (bounced && !resting) {
    if (gone) {
      s.freeProjectile(p);
      return;
    }
    ctx.events.projectile(ctx.tick, 'bounce', p, def.code, owner, x, y, z, vx, vy, vz);
    s.projState[p] = ST.resting;
    s.projFuseTicks[p] = Math.max(1, secondsToTicks(BOOMERANG.restS, ctx.hz));
    return;
  }
  if (--s.projFuseTicks[p]! > 0) return;
  if (gone) {
    s.freeProjectile(p);
    return;
  }
  // Virou: a volta é outra passada (acerta de novo quem já levou na ida).
  s.projState[p] = ST.returning;
  s.projFuseTicks[p] = Math.max(1, secondsToTicks(BOOMERANG.backMaxS, ctx.hz));
  s.projHits.fill(0, p * PROJ_HIT_WORDS, (p + 1) * PROJ_HIT_WORDS);
}

/** A volta: reto para a mão de `o` a cada tick, por dentro do cenário se preciso. */
function comeBack(ctx: SimContext, p: number, def: WeaponDef, o: number): void {
  const s = ctx.s;
  const p3 = p * 3;
  const o3 = o * 3;
  const x = s.projPosition[p3]!;
  const y = s.projPosition[p3 + 1]!;
  const z = s.projPosition[p3 + 2]!;
  let dx = s.position[o3]! - x;
  let dy = s.position[o3 + 1]! + simEyeHeight(ctx, o, s.flags[o]!) * BOOMERANG.handEye - y;
  let dz = s.position[o3 + 2]! - z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const v = def.projectileSpeed;
  const step = v * ctx.dt;
  const last = d <= BOOMERANG.catchM + step || --s.projFuseTicks[p]! <= 0;
  if (d > 1e-6) {
    dx /= d;
    dy /= d;
    dz /= d;
    const len = Math.min(step, d);
    if (!castStep(ctx, x, y, z, dx, dy, dz, len)) hitPass(ctx, p, def, o, x, y, z, dx, dy, dz, len);
  }
  if (last) s.freeProjectile(p);
  else setProjectile(s, p, x + dx * step, y + dy * step, z + dz * step, dx * v, dy * v, dz * v);
}

/**
 * Fere todo corpo no trecho (a caixa dele com `reachM` de folga) que ainda não levou nesta passada, sem nada que pare bala
 * entre o contato e o meio dele (a folga não passa pela cerca nem pelo vidro).
 */
function hitPass(
  ctx: SimContext,
  p: number,
  def: WeaponDef,
  o: number,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  len: number,
): void {
  const s = ctx.s;
  const r = BOOMERANG.reachM;
  for (let j = 0; j < s.count; j++) {
    if (s.alive[j] === 0 || !isBody(s.kind[j]!) || (s.flags[j]! & F.dead) !== 0 || !canHurt(ctx, o, j)) continue;
    const c = s.controller[j]!;
    if (c < 0) continue;
    const word = p * PROJ_HIT_WORDS + (c >> 5);
    const bit = 1 << (c & 31);
    if ((s.projHits[word]! & bit) !== 0) continue;
    const j3 = j * 3;
    const bx = s.position[j3]!;
    const by = s.position[j3 + 1]!;
    const bz = s.position[j3 + 2]!;
    const half = (METRICS.aabbWidth / 2) * s.bodyScale[j]! * s.chaosScale[j]! + r;
    const top = by + bodyHeight(s, j) + r;
    const t = rayBoxEntry(x, y, z, dx, dy, dz, bx - half, by - r, bz - half, bx + half, top, bz + half, len);
    if (t > len) continue;
    const cx = x + dx * t;
    const cy = y + dy * t;
    const cz = z + dz * t;
    if (!clearLine(ctx, cx, cy, cz, bx, Math.min(top - r, Math.max(by, cy)), bz)) continue;
    s.projHits[word] = s.projHits[word]! | bit;
    const i = ctx.damage.push(j, s.projOwner[p]!, def.damage, PART_TORSO, FIGURE_BONE.torso, def.code, cx, cy, cz);
    ctx.damage.setDirection(i, dx, dy, dz, def.killForce);
  }
}
