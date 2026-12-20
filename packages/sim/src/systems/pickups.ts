import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { BLOCK_FLAG, createRayHit, raycastGrid } from '@boboforces/world';
import { MATCH_DEFAULTS } from '../config/rules.ts';
import { WEAPON_CODE, weaponDef } from '../config/weapons.ts';
import type { SimContext } from '../context.ts';
import { ENTITY_FLAG, ENTITY_KIND } from '../entity.ts';
import { PICKUP_KIND } from '../view.ts';
import { ZOMBIE_BARRICADES, ZOMBIE_DROPS, ZOMBIE_SHOP } from '../config/zombie.ts';
import { BOT_CONTROLLER_BASE, secondsToTicks } from '../constants.ts';
import { NULL_ENTITY } from '../entity.ts';
import { isHorde, PART_TORSO, WEAPON_NUKE } from '../context.ts';
import { FIGURE_BONE } from '@boboforces/format';
import { isRoyaleItem, royaleTake } from './royale.ts';
import { mapWeaponCountdown, mapWeaponTouch } from './map-weapons.ts';

/**
 * M2 (fase 2b): a caixinha de munição do Bobo Warfare (gameplay.md §4.1). Quem morre deixa uma nos pés; ela salta um
 * pouco, cai com a gravidade do bobo até o chão e fica parada (o cenário é estático, #4) até alguém pegar ou o tempo
 * acabar. Quem passa por cima ganha 1 pente de reserva de cada arma com reserva (primária e pistola) e 1 granada, até o
 * máximo de cada; com tudo cheio, a caixinha fica para o próximo.
 */

const F = ENTITY_FLAG;
const hit = createRayHit();
/** A caixinha nasce um pouco acima dos pés (e cai), para não nascer enterrada num degrau. */
const DROP_LIFT_M = 0.25;
/** Velocidade inicial de queda: diferente de 0 marca "no ar" (0 = parada no chão). */
const DROP_START_VY = -0.001;
/** Altura da caixinha em relação aos pés de quem pega (m): de um pouco abaixo até a cabeça. */
const REACH_BELOW_M = 0.6;
const REACH_ABOVE_M = 1.8;

/** Solta a caixinha de quem morreu (`e`) nos pés dele. Sem vaga no pool, não solta. */
export function dropAmmoBox(ctx: SimContext, e: number): void {
  const s = ctx.s;
  const i = s.allocatePickup();
  if (i < 0) return;
  const e3 = e * 3;
  const i3 = i * 3;
  const x = s.position[e3]!;
  const y = s.position[e3 + 1]! + DROP_LIFT_M;
  const z = s.position[e3 + 2]!;
  s.pickKind[i] = PICKUP_KIND.ammoBox;
  s.pickPosition[i3] = x;
  s.pickPosition[i3 + 1] = y;
  s.pickPosition[i3 + 2] = z;
  s.pickPrevPosition[i3] = x;
  s.pickPrevPosition[i3 + 1] = y;
  s.pickPrevPosition[i3 + 2] = z;
  s.pickVelY[i] = DROP_START_VY;
  s.pickTicks[i] = ctx.ammoBoxTicks;
  ctx.events.pickup(ctx.tick, 'drop', i, s.idOf(e), x, y, z);
}

/** M3 (fase 4d): o drop `kind` (`PICKUP_KIND`, de `maxAmmo` a `carpenter`) nos pés do zumbi `e` que caiu. */
export function dropZombieDrop(ctx: SimContext, e: number, kind: number): void {
  const s = ctx.s;
  const i = s.allocatePickup();
  if (i < 0) return;
  const e3 = e * 3;
  const i3 = i * 3;
  const x = s.position[e3]!;
  const y = s.position[e3 + 1]! + DROP_LIFT_M;
  const z = s.position[e3 + 2]!;
  s.pickKind[i] = kind;
  s.pickPosition[i3] = x;
  s.pickPosition[i3 + 1] = y;
  s.pickPosition[i3 + 2] = z;
  s.pickPrevPosition[i3] = x;
  s.pickPrevPosition[i3 + 1] = y;
  s.pickPrevPosition[i3 + 2] = z;
  s.pickVelY[i] = DROP_START_VY;
  s.pickTicks[i] = Math.max(1, secondsToTicks(ZOMBIE_DROPS.lifeS, ctx.hz));
  ctx.events.pickup(ctx.tick, 'drop', i, s.idOf(e), x, y, z, kind);
}

/** Passo 4b (depois dos projéteis): tempo, queda e coleta das caixinhas. */
export function pickupSystem(ctx: SimContext): void {
  const s = ctx.s;
  const reach2 = MATCH_DEFAULTS.ammoBoxReachM * MATCH_DEFAULTS.ammoBoxReachM;
  for (let i = 0; i < s.pickCount; i++) {
    if (s.pickAlive[i] === 0) continue;
    const i3 = i * 3;
    s.pickPrevPosition[i3] = s.pickPosition[i3]!;
    s.pickPrevPosition[i3 + 1] = s.pickPosition[i3 + 1]!;
    s.pickPrevPosition[i3 + 2] = s.pickPosition[i3 + 2]!;
    // M11 (fase 4): o ponto vazio da arma no mapa só conta a volta (não cai nem se pega).
    if (s.pickKind[i]! >= PICKUP_KIND.spotBase) {
      mapWeaponCountdown(ctx, i);
      continue;
    }
    // M7 (fase 6): os itens do Royale não somem (o `pickTicks` deles guarda a munição da arma).
    if (!isRoyaleItem(s.pickKind[i]!)) {
      s.pickTicks[i] = s.pickTicks[i]! - 1;
      if (s.pickTicks[i]! <= 0) {
        s.freePickup(i);
        continue;
      }
    }
    const x = s.pickPosition[i3]!;
    const z = s.pickPosition[i3 + 2]!;
    let y = s.pickPosition[i3 + 1]!;
    let vy = s.pickVelY[i]!;
    if (vy !== 0) {
      vy = Math.max(vy - ctx.profile.gravity * ctx.dt, -MATCH_DEFAULTS.terminalSpeed);
      const fall = -vy * ctx.dt;
      if (raycastGrid(ctx.grid, ctx.blocks, x, y, z, 0, -1, 0, fall, BLOCK_FLAG.solid, hit, ctx.colliders)) {
        y = hit.y;
        vy = 0;
      } else y -= fall;
      if (y < ctx.killPlaneY) {
        s.freePickup(i);
        continue;
      }
      s.pickPosition[i3 + 1] = y;
      s.pickVelY[i] = vy;
    }
    for (let e = 0; e < s.count; e++) {
      if (s.alive[e] === 0 || s.kind[e] !== ENTITY_KIND.bobo || (s.flags[e]! & F.dead) !== 0) continue;
      // M6 (fase 6b): o soldado da horda não pega nada.
      if (ctx.zombieArmed && isHorde(ctx, e)) continue;
      const e3 = e * 3;
      const dx = s.position[e3]! - x;
      const dz = s.position[e3 + 2]! - z;
      if (dx * dx + dz * dz > reach2) continue;
      const dy = y - s.position[e3 + 1]!;
      if (dy < -REACH_BELOW_M || dy > REACH_ABOVE_M) continue;
      const kind = s.pickKind[i]!;
      if (kind === PICKUP_KIND.ammoBox) {
        // M7 (fase 6, revisão): no Royale, o caído não pega.
        if (ctx.royale !== null && (s.flags[e]! & F.downed) !== 0) continue;
        if (!refill(ctx, e)) continue;
      } else if (isRoyaleItem(kind)) {
        // M11 (fase 4): a arma no mapa: pegou, o ponto fica vazio (o mesmo pickup, contando a volta).
        if (ctx.mapWeapons !== null) {
          if (mapWeaponTouch(ctx, e, i, kind)) break;
          continue;
        }
        // M7 (fase 6): o item do Royale: quem pega precisa estar de pé (e querer: o colete melhor, o kit até o teto, a
        // arma com a primária vazia).
        if ((s.flags[e]! & F.downed) !== 0 || !royaleTake(ctx, e, i, kind)) continue;
      } else {
        // M3 (fase 4d): o drop: quem pega precisa estar de pé.
        if ((s.flags[e]! & F.downed) !== 0) continue;
        applyDrop(ctx, e, kind);
      }
      ctx.events.pickup(ctx.tick, 'take', i, s.idOf(e), x, y, z, kind);
      s.freePickup(i);
      break;
    }
  }
}

/**
 * Dá a munição da caixinha a `e`: +1 pente de reserva em cada slot com reserva (até a reserva cheia da arma) e +1 na
 * granada (até o pente dela). Devolve se coube alguma coisa.
 */
export function refill(ctx: SimContext, e: number): boolean {
  const s = ctx.s;
  let changed = false;
  for (let slot = 0; slot < WEAPON_SLOT_COUNT; slot++) {
    const k = e * WEAPON_SLOT_COUNT + slot;
    const def = weaponDef(s.loadout[k]!);
    if (def === null) continue;
    if (def.reserve > 0) {
      const reserve = s.slotReserve[k]!;
      if (reserve < def.reserve) {
        s.slotReserve[k] = Math.min(def.reserve, reserve + def.clipSize);
        changed = true;
      }
    } else if (def.category === 'throwable' && s.slotClip[k]! < def.clipSize) {
      s.slotClip[k] = s.slotClip[k]! + 1;
      changed = true;
    }
  }
  return changed;
}

/**
 * Z1: a reserva cheia da arma `code` de `e` (`reserve` = a da tabela): a pistola do humano no Bobo Zombies, fora da
 * Horda Armada, tem `ZOMBIE_SHOP.pistolReserve` (o nascer e a munição cheia do drop). Os bots de apoio não gastam
 * reserva no Zombies: ficam com a da tabela (o golden não muda).
 */
export function fullReserve(ctx: SimContext, e: number, code: number, reserve: number): number {
  const zombiesHuman = ctx.zombiesMode && !ctx.zombieArmed && ctx.s.controller[e]! < BOT_CONTROLLER_BASE;
  return zombiesHuman && code === WEAPON_CODE.pistol ? ZOMBIE_SHOP.pistolReserve : reserve;
}

/** M3 (fase 4d): o efeito do drop `kind` que `e` pegou. */
function applyDrop(ctx: SimContext, e: number, kind: number): void {
  const s = ctx.s;
  const w = ctx.waves;
  const effect = Math.max(1, secondsToTicks(ZOMBIE_DROPS.effectS, ctx.hz));
  if (kind === PICKUP_KIND.maxAmmo) {
    // Todos os bobos: pente e reserva cheios em todo slot (e as granadas).
    for (let b = 0; b < s.count; b++) {
      if (s.alive[b] === 0 || s.kind[b] !== ENTITY_KIND.bobo || (s.flags[b]! & F.dead) !== 0) continue;
      if (isHorde(ctx, b)) continue;
      for (let slot = 0; slot < WEAPON_SLOT_COUNT; slot++) {
        const k = b * WEAPON_SLOT_COUNT + slot;
        const def = weaponDef(s.loadout[k]!);
        if (def === null) continue;
        s.slotClip[k] = def.clipSize;
        s.slotReserve[k] = fullReserve(ctx, b, s.loadout[k]!, def.reserve);
      }
    }
  } else if (kind === PICKUP_KIND.nuke) {
    // A bomba: todo zumbi em jogo morre (sem dono: sem pontos por abate nem drop); quem pegou ganha os pontos. M6
    // (fase 6b): na Horda armada, todo soldado.
    for (let z = 0; z < s.count; z++) {
      if (s.alive[z] === 0 || !isHorde(ctx, z) || (s.flags[z]! & F.dead) !== 0) continue;
      const z3 = z * 3;
      ctx.damage.push(
        z,
        NULL_ENTITY,
        1e9,
        PART_TORSO,
        FIGURE_BONE.torso,
        WEAPON_NUKE,
        s.position[z3]!,
        s.position[z3 + 1]! + 1,
        s.position[z3 + 2]!,
      );
    }
    s.points[e] = s.points[e]! + Math.round(ZOMBIE_DROPS.nukePoints * ctx.zombieRules.economy);
  } else if (kind === PICKUP_KIND.doublePoints) {
    w.doubleTicks = effect;
  } else if (kind === PICKUP_KIND.instaKill) {
    w.instaTicks = effect;
  } else if (kind === PICKUP_KIND.carpenter) {
    const mo = ctx.mapObjects;
    if (mo !== null && !mo.openWindows) {
      for (let i = 0; i < mo.barricades; i++) {
        mo.planks[i] = ZOMBIE_BARRICADES.planks;
        mo.tearTicks[i] = 0;
        mo.syncBarricade(i);
      }
    }
    s.points[e] = s.points[e]! + Math.round(ZOMBIE_DROPS.carpenterPoints * ctx.zombieRules.economy);
  }
}
