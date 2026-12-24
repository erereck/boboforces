import { FIGURE_BONE } from '@boboforces/format';
import { DEG_TO_RAD } from '@boboforces/shared';
import { BLOCK_FLAG, createRayHit, raycastGrid } from '@boboforces/world';
import { METRICS } from '../config/metrics.ts';
import type { WeaponDef } from '../config/weapons.ts';
import { secondsToTicks } from '../constants.ts';
import { canHurt, hostile, isBody, PART_TORSO, type SimContext } from '../context.ts';
import { ENTITY_FLAG, NULL_ENTITY, type EntityId } from '../entity.ts';

/**
 * M14 (C): o empurrão (o canhão de ar e a marreta). Só mexe na VELOCIDADE: quem anda é sempre o `movement.ts`, com a caixa
 * varrida contra a grade, então ninguém entra num bloco nem atravessa um; bater na parede ou no teto só para o eixo que
 * bateu.
 *
 * Previsível de propósito: antes de somar, o que a vítima trazia CONTRA o empurrão (correndo para cima dele, caindo) sai da
 * conta (na proporção da força: um sopro fraco não para ninguém no ar), e a direção sobe pelo menos `minPitchDeg` (no
 * chão, o atrito comeria o empurrão em meio metro). Assim o mesmo tiro joga sempre o mesmo tanto. Os tiros do tick só
 * entram na fila (`PushQueue`); o `pushSystem` aplica depois do dano (quem morreu não voa: o desmonte tem a força dele).
 *
 * O teto da subida é de ALTURA (`maxRiseM` acima do último chão pisado, `SimState.pushGroundY`), e não de velocidade: a
 * gravidade fraca, o pulo antes e o pulo duplo do Arcade não levam ninguém aos telhados que os mapas fecham.
 *
 * O baque: quem foi empurrado e bate forte num bloco logo depois leva `slamDamage` (uma vez por empurrão), de quem empurrou.
 * Com o tiro inteiro da Big Sneeze (5 × 14) ele soma 98: um tiro só nunca derruba quem está com 100 de vida.
 */
export const PUSH = {
  /** A menor e a maior subida (graus) do empurrão em quem leva. */
  minPitchDeg: 25,
  maxPitchDeg: 80,
  /** A subida mínima de quem atira do chão para a frente (graus): um pulinho para trás. */
  selfMinPitchDeg: 12,
  /** Tetos depois de somar (m/s), no plano e para cima. */
  maxPlaneMps: 20,
  maxUpMps: 11,
  /** O ápice: até tanto (m) acima do último chão pisado. Menos que os 2,5 m dos contêineres, que cercam o Porto. */
  maxRiseM: 2.25,
  /** Menos que isto (m/s, já com o peso) não é empurrão: a ponta do sopro não tira ninguém do chão. */
  minMps: 1.5,
  /** No ar, o coice só vira salto a partir desta subida (m/s): o tiro de lado só recua, e não gasta o salto do voo. */
  hopMps: 2,
  /** Folga do cone do canhão além do dos chumbos (graus). */
  coneSlackDeg: 2,
  /** O peso pelo tamanho do corpo (÷ escala), nos limites; e o do Jugg. */
  minWeight: 0.35,
  maxWeight: 1.25,
  juggWeight: 0.5,
  /** Por quanto tempo (s) a queda e o vazio são de quem empurrou, e o menor empurrão (m/s) que dá esse crédito. */
  creditS: 3,
  creditMps: 3,
  /** O baque: a menor velocidade contra o bloco (m/s, na horizontal), até quando (s) depois do empurrão, e o dano. */
  slamMps: 6,
  slamS: 0.6,
  slamDamage: 28,
  slamForce: 5,
} as const;

const F = ENTITY_FLAG;
const UP_MIN = Math.sin(PUSH.minPitchDeg * DEG_TO_RAD);
const UP_MAX = Math.sin(PUSH.maxPitchDeg * DEG_TO_RAD);
const SELF_LIFT = Math.sin(PUSH.selfMinPitchDeg * DEG_TO_RAD);

/** `SimState.pushAir`: no ar pelo próprio canhão (o pulo no ar do Arcade obedece ao teto), e já com o salto do voo gasto. */
export const PUSH_AIR = { none: 0, lifted: 1, hopped: 2 } as const;

/** Os empurrões do tick (alocada uma vez; fora do estado: esvazia no `pushSystem`). */
export class PushQueue {
  readonly capacity: number;
  count = 0;
  readonly target: Int32Array;
  /** Quem empurrou (`NULL_ENTITY` = o próprio, pelo coice do canhão). */
  readonly from: Uint32Array;
  readonly weapon: Uint8Array;
  /** Direção no plano (unitária), a velocidade nela e a para cima (m/s). */
  readonly dirX: Float64Array;
  readonly dirZ: Float64Array;
  readonly plane: Float64Array;
  readonly up: Float64Array;
  /** A força (0 a 1): 1 = o empurrão inteiro da arma. */
  readonly force: Float64Array;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.target = new Int32Array(capacity);
    this.from = new Uint32Array(capacity);
    this.weapon = new Uint8Array(capacity);
    this.dirX = new Float64Array(capacity);
    this.dirZ = new Float64Array(capacity);
    this.plane = new Float64Array(capacity);
    this.up = new Float64Array(capacity);
    this.force = new Float64Array(capacity);
  }

  push(
    target: number,
    from: EntityId,
    weapon: number,
    dx: number,
    dz: number,
    plane: number,
    up: number,
    force: number,
  ): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.target[i] = target;
    this.from[i] = from;
    this.weapon[i] = weapon;
    this.dirX[i] = dx;
    this.dirZ[i] = dz;
    this.plane[i] = plane;
    this.up[i] = up;
    this.force[i] = force;
  }
}

const sight = createRayHit();

/** Nada que para bala entre os dois pontos? */
export function clearLine(
  ctx: SimContext,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-6) return true;
  return !raycastGrid(
    ctx.grid,
    ctx.blocks,
    x0,
    y0,
    z0,
    dx / d,
    dy / d,
    dz / d,
    d,
    BLOCK_FLAG.blocksBullets,
    sight,
    ctx.colliders,
  );
}

/** Põe na fila o empurrão de `e` em `target`, de `speed` m/s na direção (dx, dy, dz) do golpe, com a subida mínima. */
export function pushTarget(
  ctx: SimContext,
  e: number,
  target: number,
  def: WeaponDef,
  dx: number,
  dy: number,
  dz: number,
  speed: number,
): void {
  if (speed <= 0) return;
  const s = ctx.s;
  const h = Math.sqrt(dx * dx + dz * dz);
  // Para baixo ou para cima na vertical: o rumo de quem empurra.
  const hx = h > 0.05 ? dx / h : -Math.sin(s.yaw[e]!);
  const hz = h > 0.05 ? dz / h : -Math.cos(s.yaw[e]!);
  const up = dy < UP_MIN ? UP_MIN : dy > UP_MAX ? UP_MAX : dy;
  const force = Math.min(1, speed / def.knockbackMps);
  ctx.pushes.push(target, s.idOf(e), def.code, hx, hz, speed * Math.sqrt(1 - up * up), speed * up, force);
}

/**
 * O sopro do canhão de ar de `e`, do olho (ox, oy, oz) na direção (dx, dy, dz): todo corpo que ele pode ferir no cone, à
 * vista e até o alcance, empurrado na direção da mira, com menos força quanto mais longe. É do TIRO, não dos chumbos: a
 * sorte deles não muda o empurrão. O tiro de quem joga online mede cada um onde ele o via (`RewindState`, como a bala).
 */
export function pushCone(
  ctx: SimContext,
  e: number,
  def: WeaponDef,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
): void {
  const s = ctx.s;
  const rw = ctx.rewind !== null && ctx.rewind.active > 0 ? ctx.rewind : null;
  const cone = (def.pelletSpreadDeg + PUSH.coneSlackDeg) * DEG_TO_RAD;
  const flat = Math.sqrt(dx * dx + dz * dz);
  for (let j = 0; j < s.count; j++) {
    if (s.alive[j] === 0 || !isBody(s.kind[j]!) || !canHurt(ctx, e, j)) continue;
    if ((s.flags[j]! & (F.dead | F.downed)) !== 0) continue;
    if (rw !== null && !rw.has(j)) continue;
    if (rw !== null) rw.swapIn(s, j);
    const j3 = j * 3;
    const k = s.bodyScale[j]! * s.chaosScale[j]!;
    const px = s.position[j3]!;
    const py = s.position[j3 + 1]!;
    const pz = s.position[j3 + 2]!;
    if (rw !== null) rw.swapOut(s, j);
    const crouch = ((rw !== null ? rw.flagsOf(j) : s.flags[j]!) & F.crouching) !== 0;
    const top = py + (crouch ? METRICS.aabbCrouchHeight : METRICS.aabbHeight) * k;
    const half = (METRICS.aabbWidth / 2) * k;
    // O ponto do eixo do corpo mais perto da linha da mira.
    const ax = px - ox;
    const az = pz - oz;
    const plan = Math.sqrt(ax * ax + az * az);
    // Quem está nas costas não leva, nem colado (de perto o cone não decide: o corpo já envolve o olho).
    if (flat > 0.05 && ax * dx + az * dz < -1e-6) continue;
    const line = flat > 0.05 ? oy + (dy / flat) * plan : (py + top) / 2;
    const cy = line < py ? py : line > top ? top : line;
    const ay = cy - oy;
    const d = Math.sqrt(plan * plan + ay * ay);
    const reach = Math.max(0, d - half);
    if (reach >= def.rangeM) continue;
    if (d > half) {
      const cos = (ax * dx + ay * dy + az * dz) / d;
      if (Math.acos(cos < -1 ? -1 : cos > 1 ? 1 : cos) > cone + Math.atan(half / d)) continue;
      if (!clearLine(ctx, ox, oy, oz, px, cy, pz)) continue;
    }
    pushTarget(ctx, e, j, def, dx, dy, dz, def.knockbackMps * (1 - reach / def.rangeM));
  }
}

/** O coice do canhão em quem atira: o contrário da mira (dx, dy, dz). Mirando no chão, salta. */
export function pushSelf(ctx: SimContext, e: number, def: WeaponDef, dx: number, dy: number, dz: number): void {
  const h = Math.sqrt(dx * dx + dz * dz);
  const hx = h > 1e-6 ? -dx / h : 0;
  const hz = h > 1e-6 ? -dz / h : 0;
  const v = def.selfKnockbackMps;
  const ground = (ctx.s.flags[e]! & F.onGround) !== 0;
  let up = v * (ground ? Math.max(-dy, SELF_LIFT * h) : -dy);
  if (!ground && up > 0 && up < PUSH.hopMps) up = 0;
  ctx.pushes.push(e, NULL_ENTITY, def.code, hx, hz, v * h, up, 1);
}

/** Quanto o empurrão pega em `t`: os grandes voam menos, o Mini mais. */
function weight(ctx: SimContext, t: number): number {
  const s = ctx.s;
  const k = s.bodyScale[t]! * s.chaosScale[t]!;
  const w = k > 0 ? Math.min(PUSH.maxWeight, Math.max(PUSH.minWeight, 1 / k)) : 1;
  return ctx.party.jugg !== null && s.team[t] === 1 ? w * PUSH.juggWeight : w;
}

/** Quanto (m) `e`, na altura `y`, ainda pode subir até `PUSH.maxRiseM` do último chão que ele pisou. */
export function riseLeft(ctx: SimContext, e: number, y: number): number {
  const s = ctx.s;
  const ground = (s.flags[e]! & F.onGround) !== 0 ? y : s.pushGroundY[e]!;
  return Math.max(0, ground + PUSH.maxRiseM - y);
}

/**
 * A maior velocidade (m/s) para cima que ainda deixa o ápice nesse teto. O pulo no ar do Arcade depois do canhão também
 * passa por aqui (`movement.ts`).
 */
export function riseCap(ctx: SimContext, e: number, y: number): number {
  return Math.min(PUSH.maxUpMps, Math.sqrt(2 * ctx.profile.gravity * riseLeft(ctx, e, y)));
}

/**
 * O baque: `e`, empurrado há pouco, bateu num bloco a `speed` m/s na direção (dx, dz). O dano é de quem empurrou, com a arma
 * dele (o fogo amigo e a proteção valem como em qualquer golpe), e o evento `move` `slam` é do som e da tela.
 */
export function wallSlam(ctx: SimContext, e: number, speed: number, dx: number, dz: number): void {
  const s = ctx.s;
  if (ctx.tick - s.pushTick[e]! > secondsToTicks(PUSH.slamS, ctx.hz)) return;
  s.pushSlam[e] = 0;
  const e3 = e * 3;
  const y = s.position[e3 + 1]! + (METRICS.aabbHeight / 2) * s.bodyScale[e]! * s.chaosScale[e]!;
  const i = ctx.damage.push(
    e,
    s.pushFrom[e]!,
    PUSH.slamDamage,
    PART_TORSO,
    FIGURE_BONE.torso,
    s.pushWeapon[e]!,
    s.position[e3]!,
    y,
    s.position[e3 + 2]!,
  );
  ctx.damage.setDirection(i, dx, 0, dz, PUSH.slamForce);
  ctx.events.move(ctx.tick, s.idOf(e), 'slam', speed);
}

/** Depois do dano: aplica os empurrões do tick e vence o crédito dos antigos. */
export function pushSystem(ctx: SimContext): void {
  const s = ctx.s;
  const q = ctx.pushes;
  const credit = secondsToTicks(PUSH.creditS, ctx.hz);
  for (let e = 0; e < s.count; e++) {
    if (s.pushFrom[e] !== NULL_ENTITY && ctx.tick - s.pushTick[e]! > credit) {
      s.pushFrom[e] = NULL_ENTITY;
      s.pushTick[e] = 0;
      s.pushWeapon[e] = 0;
      s.pushSlam[e] = 0;
    }
    // Pousou: o canhão pode jogar para cima de novo.
    if (s.pushAir[e] !== 0 && (s.flags[e]! & F.onGround) !== 0) s.pushAir[e] = 0;
  }
  if (q.count === 0) return;
  const ended = ctx.match.phase === 'ended';
  for (let i = 0; i < q.count && !ended; i++) apply(ctx, i);
  q.count = 0;
}

function apply(ctx: SimContext, i: number): void {
  const s = ctx.s;
  const q = ctx.pushes;
  const t = q.target[i]!;
  const from = q.from[i]!;
  const self = from === NULL_ENTITY;
  const fl = s.flags[t]!;
  if (s.alive[t] === 0 || (fl & (F.dead | F.downed)) !== 0) return;
  if (!self && (fl & F.spawnProtected) !== 0) return;
  const t3 = t * 3;
  const hx = q.dirX[i]!;
  const hz = q.dirZ[i]!;
  let vx = s.velocity[t3]!;
  let vy = s.velocity[t3 + 1]!;
  let vz = s.velocity[t3 + 2]!;
  const w = self ? 1 : weight(ctx, t);
  let up = q.up[i]! * w;
  const speed = Math.sqrt(q.plane[i]! * q.plane[i]! + q.up[i]! * q.up[i]!) * w;
  if (self) {
    // Um salto por voo: o próximo só empurra de lado (sem escalar o mapa a tiros).
    if (up > 0 && s.pushAir[t] === PUSH_AIR.hopped) up = 0;
  } else {
    if (speed < PUSH.minMps) return;
    // O que ele trazia contra o empurrão sai, na proporção da força.
    const k = Math.min(1, q.force[i]! * w);
    const along = vx * hx + vz * hz;
    if (along < 0) {
      vx -= along * hx * k;
      vz -= along * hz * k;
    }
    if (vy < 0) vy *= 1 - k;
  }
  const before = Math.sqrt(vx * vx + vz * vz);
  vx += hx * q.plane[i]! * w;
  vz += hz * q.plane[i]! * w;
  const plane = Math.sqrt(vx * vx + vz * vz);
  const cap = Math.max(PUSH.maxPlaneMps, before);
  if (plane > cap) {
    vx *= cap / plane;
    vz *= cap / plane;
  }
  const was = vy;
  vy = up > 0 ? Math.max(vy, Math.min(vy + up, riseCap(ctx, t, s.position[t3 + 1]!))) : vy + up;
  s.velocity[t3] = vx;
  s.velocity[t3 + 1] = vy;
  s.velocity[t3 + 2] = vz;
  s.pushSeq[t] = (s.pushSeq[t]! + 1) & 0xff;
  if (vy > was) {
    // Sai do chão (o atrito não come o empurrão) e do deslize (que mandaria na velocidade).
    if (self && s.pushAir[t] !== PUSH_AIR.hopped) s.pushAir[t] = up >= PUSH.hopMps ? PUSH_AIR.hopped : PUSH_AIR.lifted;
    s.flags[t] = fl & ~(F.onGround | F.sliding);
    s.slideTicks[t] = 0;
    s.slideBufferTicks[t] = 0;
    s.coyoteTicks[t] = 0;
  }
  // O do aliado (com fogo amigo) também fica: o baque é dele; o crédito, só de inimigo (`recentPusher`).
  if (!self && speed >= PUSH.creditMps && s.isCurrent(from)) {
    s.pushFrom[t] = from;
    s.pushTick[t] = ctx.tick;
    s.pushWeapon[t] = q.weapon[i]!;
    s.pushSlam[t] = 1;
  }
}

/** Quem empurrou `t` há pouco (`PUSH.creditS`) e ainda existe, ou `NULL_ENTITY`. */
export function recentPusher(ctx: SimContext, t: number): EntityId {
  const s = ctx.s;
  const from = s.pushFrom[t]!;
  if (from === NULL_ENTITY || ctx.tick - s.pushTick[t]! > secondsToTicks(PUSH.creditS, ctx.hz)) return NULL_ENTITY;
  return s.isCurrent(from) && hostile(ctx, from & 0xffff, t) ? from : NULL_ENTITY;
}
