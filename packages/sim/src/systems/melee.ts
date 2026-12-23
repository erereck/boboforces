import { FIGURE_BONE } from '@boboforces/format';
import { BUTTON } from '@boboforces/input';
import { DEG_TO_RAD } from '@boboforces/shared';
import { BLOCK_FLAG, createRayHit, raycastGrid } from '@boboforces/world';
import { ZOMBIE_BARRICADES, ZOMBIE_KINDS, ZOMBIE_RULES, ZOMBIE_SPECIALS, ZOMBIE_TYPE } from '../config/zombie.ts';
import { ZOMBIE_SPIT } from '../config/weapons.ts';
import { launchProjectile } from './projectiles.ts';
import { canHurt, hostile, isBody, PART_TORSO, WEAPON_NONE, type SimContext } from '../context.ts';
import { ENTITY_FLAG, ENTITY_KIND, NULL_ENTITY } from '../entity.ts';
import { aimPointWorldWith, type AimPoint } from '../hitbox.ts';
import { isLivePhase } from '../view.ts';

/**
 * Passo 3 (zumbis): o golpe corpo a corpo do zumbi do teste de estresse. Segurando `melee` (ou `fire`), golpeia a cada
 * `ZOMBIE_RULES.meleeIntervalS`: acerta o inimigo mais perto dentro do alcance, à frente e na mesma altura, com dano no
 * tronco pela fila (passo 5; o ponto do golpe é o centro da hitbox do tronco na postura e no pitch do alvo), e emite
 * `melee` (com o alvo, ou `NULL_ENTITY` se errou) para animação e som.
 * O tempo até o próximo golpe usa o mesmo campo do tiro (`fireCooldownS`): zumbi não tem arma.
 */

const F = ENTITY_FLAG;
const READY_EPS = 1e-6;
const CONE_COS = Math.cos(ZOMBIE_RULES.meleeHalfAngleDeg * DEG_TO_RAD);
const point: AimPoint = { x: 0, y: 0, z: 0 };
/**
 * M13 (Q1a, revisão): a altura do peito (m, × a escala do corpo do zumbi) da reta zumbi → alvo que não pode cruzar
 * parede: o Chonker do lado de fora, ao lado da janela, acertava quem consertava por dentro através do muro. No peito
 * (e não no pé) o golpe ainda passa por cima de cobertura baixa (≤ 1 m).
 */
const MELEE_SIGHT_Y = 1.2;
const sightHit = createRayHit();

export function meleeSystem(ctx: SimContext): void {
  const s = ctx.s;
  const playing = isLivePhase(ctx.match.phase);
  for (let e = 0; e < s.count; e++) {
    if (s.alive[e] === 0 || s.kind[e] !== ENTITY_KIND.zombie) continue;
    let fl = s.flags[e]! & ~F.firing;
    if ((fl & F.dead) !== 0) {
      s.flags[e] = fl;
      continue;
    }
    if (s.fireCooldownS[e]! > READY_EPS) s.fireCooldownS[e] = s.fireCooldownS[e]! - ctx.dt;
    const btn = s.inButtons[e]!;
    const kind = ZOMBIE_KINDS[s.zombieType[e]!] ?? ZOMBIE_KINDS[0]!;
    if (playing && (btn & (BUTTON.melee | BUTTON.fire)) !== 0 && s.fireCooldownS[e]! <= READY_EPS) {
      // M3 (fase 3b): o Spitter cospe com o atirar (o golpe continua no corpo a corpo).
      if (s.zombieType[e] === ZOMBIE_TYPE.spitter && (btn & BUTTON.melee) === 0) {
        s.fireCooldownS[e] = ZOMBIE_SPECIALS.spitCooldownS;
        spit(ctx, e);
      } else {
        s.fireCooldownS[e] = kind.intervalS;
        swing(ctx, e, kind.damage, kind.rangeM * kind.rangeM);
      }
      fl |= F.firing;
    }
    s.flags[e] = fl;
  }
}

function swing(ctx: SimContext, e: number, damage: number, range2: number): void {
  const s = ctx.s;
  const e3 = e * 3;
  const ex = s.position[e3]!;
  const ey = s.position[e3 + 1]!;
  const ez = s.position[e3 + 2]!;
  const fx = -Math.sin(s.yaw[e]!);
  const fz = -Math.cos(s.yaw[e]!);
  let best = -1;
  let bestD2 = range2;
  for (let j = 0; j < s.count; j++) {
    if (s.alive[j] === 0 || !isBody(s.kind[j]!) || (s.flags[j]! & F.dead) !== 0 || !canHurt(ctx, e, j)) continue;
    const j3 = j * 3;
    const dx = s.position[j3]! - ex;
    const dz = s.position[j3 + 2]! - ez;
    const d2 = dx * dx + dz * dz;
    if (d2 > bestD2 || Math.abs(s.position[j3 + 1]! - ey) > ZOMBIE_RULES.meleeMaxDy) continue;
    // Colado no alvo (d ≈ 0) conta como à frente.
    const d = Math.sqrt(d2);
    if (d > 0.05 && (dx * fx + dz * fz) / d < CONE_COS) continue;
    // M13 (Q1a): o golpe não passa pela janela com tábua (o playtest levava golpe através da barricada).
    if (behindBarricade(ctx, ex, ey, ez, s.position[j3]!, s.position[j3 + 2]!)) continue;
    // M13 (Q1a, revisão): nem através da parede (a reta do peito do zumbi ao peito do alvo).
    if (wallBetween(ctx, ex, ey + MELEE_SIGHT_Y * s.bodyScale[e]!, ez, j3)) continue;
    best = j;
    bestD2 = d2;
  }
  const attacker = s.idOf(e);
  if (best < 0) {
    ctx.events.melee(ctx.tick, attacker, NULL_ENTITY, WEAPON_NONE);
    return;
  }
  // Direção pelo eixo do alvo (como antes); o ponto do golpe é o centro do tronco dele.
  const b3 = best * 3;
  const table = ctx.figures.table;
  if (table === null) throw new Error('sim: tabela de jogo solta (dispose)');
  aimPointWorldWith(table, s, best, false, point, s.chaosScale[best]!);
  let dx = s.position[b3]! - ex;
  let dz = s.position[b3 + 2]! - ez;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > 1e-6) {
    dx /= d;
    dz /= d;
  } else {
    dx = fx;
    dz = fz;
  }
  ctx.events.melee(ctx.tick, attacker, s.idOf(best), WEAPON_NONE);
  const i = ctx.damage.push(
    best,
    attacker,
    damage,
    PART_TORSO,
    FIGURE_BONE.torso,
    WEAPON_NONE,
    point.x,
    point.y,
    point.z,
  );
  ctx.damage.setDirection(i, dx, 0, dz, ZOMBIE_RULES.meleeForce);
}

/**
 * M13 (Q1a): a reta do zumbi (x0, z0) ao alvo (x1, z1) cruza o vão de uma janela que ainda tem tábua (uma de cada lado
 * do plano dela, cruzando dentro da largura do vão mais a folga)? Na Horda armada as janelas são vãos abertos.
 * Escolha minha (revisável): qualquer tábua segura o golpe; com a janela aberta (0 tábuas) o zumbi já entra.
 */
function behindBarricade(ctx: SimContext, x0: number, y0: number, z0: number, x1: number, z1: number): boolean {
  const mo = ctx.mapObjects;
  if (mo === null || mo.openWindows) return false;
  for (let i = 0; i < mo.barricades; i++) {
    if (mo.planks[i]! <= 0 || Math.abs(y0 - mo.by[i]!) > 1.5) continue;
    const nx = mo.bnx[i]!;
    const nz = mo.bnz[i]!;
    const ax = x0 - mo.bx[i]!;
    const az = z0 - mo.bz[i]!;
    const bx = x1 - mo.bx[i]!;
    const bz = z1 - mo.bz[i]!;
    const da = ax * nx + az * nz;
    const db = bx * nx + bz * nz;
    if ((da > 0 && db > 0) || (da < 0 && db < 0) || da === db) continue;
    // Onde a reta cruza o plano, na direção do muro.
    const k = da / (da - db);
    const ta = ax * nz - az * nx;
    const tb = bx * nz - bz * nx;
    if (Math.abs(ta + (tb - ta) * k) <= mo.bhw[i]! + ZOMBIE_BARRICADES.sideSlackM) return true;
  }
  return false;
}

/** M13 (Q1a, revisão): parede sólida entre (x0, y0, z0) e o peito do alvo (`j3` = índice × 3 na posição)? */
function wallBetween(ctx: SimContext, x0: number, y0: number, z0: number, j3: number): boolean {
  const s = ctx.s;
  const dx = s.position[j3]! - x0;
  const dy = s.position[j3 + 1]! + MELEE_SIGHT_Y - y0;
  const dz = s.position[j3 + 2]! - z0;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-6) return false;
  return raycastGrid(
    ctx.grid,
    ctx.blocks,
    x0,
    y0,
    z0,
    dx / d,
    dy / d,
    dz / d,
    d,
    BLOCK_FLAG.solid,
    sightHit,
    ctx.colliders,
  );
}

/** M3 (fase 3b): o cuspe do Spitter: projétil lento da boca, na direção da mira. */
function spit(ctx: SimContext, e: number): void {
  const s = ctx.s;
  const e3 = e * 3;
  const yaw = s.yaw[e]!;
  const pitch = s.pitch[e]!;
  const cp = Math.cos(pitch);
  const v = ZOMBIE_SPECIALS.spitSpeed;
  launchProjectile(
    ctx,
    s.idOf(e),
    ZOMBIE_SPIT,
    s.position[e3]!,
    s.position[e3 + 1]! + 1.5 * s.bodyScale[e]!,
    s.position[e3 + 2]!,
    -Math.sin(yaw) * cp * v,
    Math.sin(pitch) * v,
    -Math.cos(yaw) * cp * v,
    0,
  );
}
