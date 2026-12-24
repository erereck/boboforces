import { PERK, ZOMBIE_PERKS } from '../config/zombie.ts';
import { FIGURE_BONE, FIGURE_PART_CATEGORY, type FigurePart } from '@boboforces/format';
import { BUTTON, WEAPON_SLOT_COUNT } from '@boboforces/input';
import { clamp, DEG_TO_RAD, HALF_PI, TAU } from '@boboforces/shared';
import { BLOCK_FLAG, cellBlock, createRayHit, raycastGrid } from '@boboforces/world';
import { MATCH_DEFAULTS } from '../config/rules.ts';
import {
  GRENADE_THROW,
  SPREAD_STATE_MULTIPLIER,
  SPREAD_WALKING_SPEED,
  WEAPON_FIRE,
  WEAPON_SLOT,
  weaponDef,
  type WeaponDef,
} from '../config/weapons.ts';
import { AMMO_RULE, canHurt, hostile, isBody, PART_TORSO, type SimContext } from '../context.ts';
import { partDamage } from './part-damage.ts';
import { BOT_CONTROLLER_BASE, MAX_CONTROLLERS_WITH_ZOMBIES, secondsToTicks } from '../constants.ts';
import { ENTITY_FLAG, ENTITY_KIND, NULL_ENTITY } from '../entity.ts';
import { aimPointWorldWith, figurePostureOf, simEyeHeight, weaponGrip, type AimPoint } from '../hitbox.ts';
import { isLivePhase } from '../view.ts';
import { explode, launchProjectile, rocketFuseTicks } from './projectiles.ts';
import { MOD, modOn } from './chaos.ts';
import { clearHand } from './hand.ts';
import { clearLine, pushCone, pushSelf, pushTarget } from './knockback.ts';
import { boomerangOut, throwBoomerang } from './projectile-acts.ts';
import { actTrigger, cancelsCharge, dropStaleAct, hasAct, idleAct, shotIntervalS } from './weapon-acts.ts';

/**
 * Passo 3: armas (tecnico.md §7.2; M2 fase 1: as 8 armas). Troca de slot, ADS com tempo de entrada, recarga (pente
 * inteiro ou por cartucho), cadência e o disparo de cada tipo (`WEAPON_FIRE`):
 * - bala: DDA na grade até o primeiro bloco que para bala e depois o raio contra as hitboxes dos inimigos;
 * - chumbos: `pellets` raios num cone fixo em volta da mira; o dano soma por alvo (um item de dano por alvo e por
 *   tiro, com a parte e o ponto do primeiro chumbo que acertou);
 * - golpe (faca): o inimigo mais perto à frente até `meleeRangeM`; pelas costas vale `backstabDamage`;
 * - projétil (foguete): lança no pool de projéteis (`projectiles.ts`), que explode no contato;
 * - arremesso (granada): apertar puxa o pino e começa a cozinhar (o pavio corre na mão), soltar joga com o pavio que
 *   sobrou; se o pavio acabar na mão, explode ali. Cozinhando não troca de slot.
 * O dano vai para a fila e só é aplicado no passo 5. Sem fogo amigo no M2 por padrão (o raio atravessa aliados).
 *
 * Recuo: cada tiro sobe `recoilPitch` e anda no padrão horizontal fixo da arma (`recoilPatternDeg`, pelo número do
 * tiro na rajada) mais um ruído pequeno; parado de atirar, volta ao centro. A `SimView` expõe os dois para a câmera e
 * para a IA compensar (controle de recoil).
 *
 * Slots: `InputFrame.weapon` é o slot DESEJADO (absoluto). A sim troca quando o slot desejado tem arma usável (a
 * granada sem nenhuma sobrando não é); se o slot na mão fica vazio (última granada), volta para a primária.
 *
 * Busca linear nas entidades (até 4 + 64 + 64), sem o hash espacial de 4 m: medido no bench headless, não pesa.
 */

const F = ENTITY_FLAG;
const S = WEAPON_SLOT_COUNT;
/** Folga do "pronto para atirar" (s): a soma de frações de tick em float nunca chega a zero exato. */
const FIRE_READY_EPS = 1e-6;
/** Passo do padrão horizontal do recuo por tiro (rad do seno). */
const RECOIL_PATTERN_STEP = 0.9;
/** Faca: meio-ângulo do cone à frente (graus), desnível máximo (m) e o cosseno de "pelas costas". */
const KNIFE_HALF_ANGLE_COS = Math.cos(50 * DEG_TO_RAD);
const KNIFE_MAX_DY = 1.0;
const BACKSTAB_COS = 0.5;
/** M14 (C): a altura (m) da linha livre do golpe da marreta. */
const SWING_SIGHT_Y = 1.1;
/** Granada: a mira sobe isto (rad) no arremesso, e a velocidade de quem joga entra por esta fração. */
const THROW_LIFT = GRENADE_THROW.lift;
const THROW_INHERIT = GRENADE_THROW.inherit;
/** Teto de alvos distintos por tiro de chumbos (a escopeta tem 8 chumbos). */
const MAX_PELLET_TARGETS = 16;

const rayHit = createRayHit();
const knifePoint: AimPoint = { x: 0, y: 0, z: 0 };

/** Rascunho do tiro de chumbos (alocado uma vez; regra 11). */
const pelletTarget = new Int32Array(MAX_PELLET_TARGETS);
const pelletDamage = new Float64Array(MAX_PELLET_TARGETS);
const pelletPart = new Uint8Array(MAX_PELLET_TARGETS);
const pelletBodyPart = new Uint8Array(MAX_PELLET_TARGETS);
const pelletPoint = new Float64Array(MAX_PELLET_TARGETS * 3);
const pelletDir = new Float64Array(MAX_PELLET_TARGETS * 3);
/** Direção do raio atual (saída de `aimDirection` e de `coneOffset`). */
const dir = new Float64Array(3);

/** O slot `k` (índice já multiplicado) tem arma usável? A granada sem nenhuma sobrando não conta. */
function slotUsable(s: SimContext['s'], k: number): boolean {
  const code = s.loadout[k]!;
  const def = weaponDef(code);
  if (def === null) return false;
  return def.fire !== WEAPON_FIRE.thrown || s.slotClip[k]! > 0;
}

export function weaponSystem(ctx: SimContext): void {
  const s = ctx.s;
  const hz = ctx.hz;
  const switchTicks = secondsToTicks(MATCH_DEFAULTS.weaponSwitchS, hz);
  const playing = isLivePhase(ctx.match.phase);

  for (let e = 0; e < s.count; e++) {
    if (s.alive[e] === 0 || s.kind[e] !== ENTITY_KIND.bobo) continue;
    let fl = s.flags[e]! & ~(F.firing | F.reloading);
    if ((fl & F.dead) !== 0) {
      s.flags[e] = fl;
      continue;
    }
    const btn = s.inButtons[e]!;
    const pressed = btn & ~s.prevButtons[e]!;
    const base = e * S;

    if (s.fireCooldownS[e]! > FIRE_READY_EPS) s.fireCooldownS[e] = s.fireCooldownS[e]! - ctx.dt;
    if ((fl & F.sprinting) === 0 && s.sprintFireDelayTicks[e]! > 0) s.sprintFireDelayTicks[e]!--;

    // Troca de slot: o desejado, se usável; o da mão vazio (última granada) volta para a primária.
    let want = s.inWeapon[e]!;
    if (want >= S || !slotUsable(s, base + want) || s.cookTicks[e]! >= 0) want = s.slot[e]!;
    // Sem o slot da mão (a lista de armas do bot tirou a primária, M2 fase 3b): o 1º slot usável.
    for (let q = 0; q < S && !slotUsable(s, base + want); q++) want = q;
    if (want !== s.slot[e]) {
      s.slot[e] = want;
      s.weapon[e] = s.loadout[base + want]!;
      s.switchTicks[e] = switchTicks;
      clearHand(ctx, e);
      // RF (revisão): forçada = a sim escolheu outro slot que não o pedido (a última granada saiu da mão).
      ctx.events.weapon(ctx.tick, s.idOf(e), s.weapon[e]!, 'switch', want !== s.inWeapon[e]);
    }
    // M14 (C): a rajada, o giro e a carga são da arma que os começou (e há trocas sem o `clearHand`: a compra, a tinta).
    dropStaleAct(s, e);
    if (s.switchTicks[e]! > 0) s.switchTicks[e]!--;
    // M2 (fase 3b): munição infinita (regra do bot): pente ou reserva voltam ao cheio a cada tick.
    // M6 (fase 4): o modificador "munição infinita sem recarga" vale como pente infinito nas armas de tiro (a granada e
    // as de calor, como a Big Brrt, em que o pente é o calor, ficam com a regra de cada uma).
    const ruleAmmo = ctx.rules.ammo[e]!;
    const chaosAmmo = modOn(ctx, MOD.infiniteAmmo);
    if (ruleAmmo !== AMMO_RULE.normal || chaosAmmo) {
      for (let q = 0; q < S; q++) {
        const d = weaponDef(s.loadout[base + q]!);
        if (d === null) continue;
        const ammoRule =
          chaosAmmo && d.fire !== WEAPON_FIRE.thrown && d.heatPerShot === 0 ? AMMO_RULE.infiniteClip : ruleAmmo;
        if (ammoRule === AMMO_RULE.infiniteClip) s.slotClip[base + q] = d.clipSize;
        else if (ammoRule === AMMO_RULE.infiniteReserve) s.slotReserve[base + q] = d.reserve;
      }
    }
    // Refino R2 (#79): arremesso rápido no botão granada (G, RB, o botão do toque), de qualquer arma: segurar
    // cozinha, soltar joga a granada do slot de arremesso; a arma da mão fica (não há troca).
    const kT = base + WEAPON_SLOT.throwable;
    if (s.quickNade[e] === 1 && s.cookTicks[e]! >= 0) {
      const nade = weaponDef(s.loadout[kT]!);
      if (nade === null || nade.fire !== WEAPON_FIRE.thrown) {
        s.quickNade[e] = 0;
        s.cookTicks[e] = -1;
      } else {
        s.cookTicks[e] = s.cookTicks[e]! - 1;
        if (s.cookTicks[e]! <= 0) {
          // Cozinhou demais: explode na mão.
          s.cookTicks[e] = -1;
          s.quickNade[e] = 0;
          s.slotClip[kT] = s.slotClip[kT]! - 1;
          const e3 = e * 3;
          explode(
            ctx,
            s.position[e3]!,
            s.position[e3 + 1]! + simEyeHeight(ctx, e, fl),
            s.position[e3 + 2]!,
            nade,
            s.idOf(e),
            -1,
          );
        } else if ((btn & BUTTON.grenade) === 0 || !playing) {
          throwGrenade(ctx, e, kT, nade, fl, s.cookTicks[e]!);
          s.cookTicks[e] = -1;
          s.quickNade[e] = 0;
          s.lastShotTick[e] = ctx.tick;
          fl |= F.firing;
          fl &= ~F.spawnProtected;
          s.spawnProtectTicks[e] = 0;
        }
      }
    } else if (
      (pressed & BUTTON.grenade) !== 0 &&
      s.cookTicks[e]! < 0 &&
      playing &&
      s.switchTicks[e] === 0 &&
      s.slotClip[kT]! > 0 &&
      weaponDef(s.loadout[kT]!)?.fire === WEAPON_FIRE.thrown
    ) {
      // Recarga no meio é cancelada (arcade: a granada sai na hora).
      if (s.reloadTicks[e]! > 0) {
        s.reloadTicks[e] = 0;
        ctx.events.weapon(ctx.tick, s.idOf(e), s.weapon[e]!, 'reloadEnd');
      }
      s.cookTicks[e] = Math.max(2, secondsToTicks(weaponDef(s.loadout[kT]!)!.fuseS, hz));
      s.quickNade[e] = 1;
      ctx.events.weapon(ctx.tick, s.idOf(e), s.loadout[kT]!, 'cook');
    }
    // Cozinhando no arremesso rápido, a arma da mão não atira nem recarrega.
    if (s.quickNade[e] === 1) {
      idleAct(ctx, e, weaponDef(s.weapon[e]!));
      s.flags[e] = fl;
      continue;
    }

    const def = weaponDef(s.weapon[e]!);
    if (def === null) {
      s.flags[e] = fl;
      continue;
    }
    const k = base + s.slot[e]!;

    // ADS: entra e sai em `adsInS` (o movimento liga o bit `ads` só parado de correr e de deslizar).
    const adsStep = def.adsInS > 0 ? ctx.dt / def.adsInS : 1;
    // M2 (fase 4e): sem ADS na partida, a mira nunca entra.
    s.adsAmount[e] =
      (fl & F.ads) !== 0 && ctx.mods.ads
        ? Math.min(1, s.adsAmount[e]! + adsStep)
        : Math.max(0, s.adsAmount[e]! - adsStep);

    const trigger = def.automatic ? (btn & BUTTON.fire) !== 0 : (pressed & BUTTON.fire) !== 0;

    // Recarga: termina (pente inteiro ou 1 cartucho), ou começa (botão com pente incompleto, ou pente vazio). A
    // escopeta (por cartucho) interrompe a recarga quando o gatilho é puxado com algum cartucho no pente.
    if (s.reloadTicks[e]! > 0 && def.reloadPerRoundS > 0 && trigger && s.slotClip[k]! > 0) {
      s.reloadTicks[e] = 0;
      ctx.events.weapon(ctx.tick, s.idOf(e), s.weapon[e]!, 'reloadEnd');
    }
    if (s.reloadTicks[e]! > 0) {
      if (--s.reloadTicks[e]! === 0) finishReload(ctx, e, k, def);
    } else if (
      s.switchTicks[e] === 0 &&
      def.clipSize > 0 &&
      // M14: a arma de calor não gasta reserva (nunca acaba).
      (s.slotReserve[k]! > 0 || def.heatPerShot > 0) &&
      // M6 (fase 3): a de calor não recarrega no botão (o pente é o calor: esfria sozinha; só o zero trava).
      (s.slotClip[k] === 0 ||
        ((pressed & BUTTON.reload) !== 0 &&
          s.slotClip[k]! < def.clipSize &&
          def.heatPerShot === 0 &&
          !cancelsCharge(s, e, def, btn)))
    ) {
      s.reloadTicks[e] = Math.max(
        1,
        secondsToTicks((def.reloadPerRoundS > 0 ? def.reloadPerRoundS : def.reloadS) * reloadMul(ctx, e), hz),
      );
      ctx.events.weapon(ctx.tick, s.idOf(e), s.weapon[e]!, 'reloadStart');
    }
    if (s.reloadTicks[e]! > 0) fl |= F.reloading;
    // M6 (fase 3): a de calor (a Big Brrt; M14: a Hair Dryer, a Blender) esfria parada; no zero, a recarga acima é o
    // superaquecimento.
    else if (def.heatPerShot > 0 && s.slotClip[k]! < def.clipSize) {
      const n = ctx.tick - s.lastShotTick[e]! - secondsToTicks(def.heatCoolDelayS, hz);
      if (n > 0) s.slotClip[k] = Math.min(def.clipSize, s.slotClip[k]! + heatCooled(def, n, hz));
    }

    const ready =
      playing &&
      s.reloadTicks[e] === 0 &&
      s.switchTicks[e] === 0 &&
      s.fireCooldownS[e]! <= FIRE_READY_EPS &&
      // M8 (fase 7): no Arcade atira correndo.
      ((fl & F.sprinting) === 0 || ctx.profile.fireWhileSprinting === true) &&
      s.sprintFireDelayTicks[e] === 0;

    // Granada: cozinha segurando, joga ao soltar, explode na mão se o pavio acabar.
    if (def.fire === WEAPON_FIRE.thrown) {
      let thrown = false;
      if (s.cookTicks[e]! >= 0) {
        s.cookTicks[e] = s.cookTicks[e]! - 1;
        if (s.cookTicks[e]! <= 0) {
          s.cookTicks[e] = -1;
          s.slotClip[k] = s.slotClip[k]! - 1;
          const e3 = e * 3;
          explode(
            ctx,
            s.position[e3]!,
            s.position[e3 + 1]! + simEyeHeight(ctx, e, fl),
            s.position[e3 + 2]!,
            def,
            s.idOf(e),
            -1,
          );
          thrown = true;
        } else if ((btn & BUTTON.fire) === 0 || !playing) {
          throwGrenade(ctx, e, k, def, fl, s.cookTicks[e]!);
          s.cookTicks[e] = -1;
          thrown = true;
        }
      } else if ((pressed & BUTTON.fire) !== 0 && ready && s.slotClip[k]! > 0) {
        s.cookTicks[e] = Math.max(2, secondsToTicks(def.fuseS, hz));
        ctx.events.weapon(ctx.tick, s.idOf(e), s.weapon[e]!, 'cook');
      }
      if (thrown) {
        s.fireCooldownS[e] = 60 / def.rpm;
        s.lastShotTick[e] = ctx.tick;
        fl |= F.firing;
        fl &= ~F.spawnProtected;
        s.spawnProtectTicks[e] = 0;
      }
    }

    // Gatilho. M14 (C): a rajada, o giro e a carga decidem quando o tiro sai (`weapon-acts.ts`).
    let pull = trigger && ready;
    let power = 1;
    if (hasAct(def)) {
      const free = playing && s.reloadTicks[e] === 0 && s.switchTicks[e] === 0;
      power = actTrigger(ctx, e, def, btn, pressed, (fl & F.ads) !== 0, s.slotClip[k]!, free, ready);
      pull = power > 0;
    }
    if (pull && def.fire !== WEAPON_FIRE.thrown) {
      let fired = false;
      if (def.returns) {
        // M14 (C): o bumerangue: o ataque é o arremesso, e com ele fora da mão não há nenhum.
        if (!boomerangOut(s, s.idOf(e))) {
          throwHeld(ctx, e, def, fl);
          fired = true;
        }
      } else if (def.fire === WEAPON_FIRE.melee) {
        swingKnife(ctx, e, def);
        fired = true;
      } else if (
        def.fire === WEAPON_FIRE.bullet ||
        def.fire === WEAPON_FIRE.pellets ||
        def.fire === WEAPON_FIRE.projectile ||
        def.fire === WEAPON_FIRE.bolt
      ) {
        if (s.slotClip[k] === 0) {
          if ((pressed & BUTTON.fire) !== 0) ctx.events.weapon(ctx.tick, s.idOf(e), s.weapon[e]!, 'empty');
        } else {
          // M10 (fase 7): o virote da besta sai como o foguete (o pool de projéteis), com a gravidade da arma.
          if (def.fire === WEAPON_FIRE.projectile || def.fire === WEAPON_FIRE.bolt) fireRocket(ctx, e, k, def, fl);
          else {
            // M5 (fase 2d): o tiro de um jogador remoto testa os alvos onde ele os via.
            ctx.rewind?.select(s, e, ctx.tick);
            fireHitscan(ctx, e, k, def, fl, power);
            if (ctx.rewind !== null) ctx.rewind.active = 0;
          }
          fired = true;
        }
      }
      if (fired) {
        fl |= F.firing;
        fl &= ~F.spawnProtected;
        s.spawnProtectTicks[e] = 0;
      }
    }
    // O resto só vale atirando sem parar: parado, o próximo tiro não pode "adiantar" (sem rajada acumulada).
    if ((fl & F.firing) === 0 && s.fireCooldownS[e]! < 0) s.fireCooldownS[e] = 0;

    // Recuo volta ao centro depois de um tempo sem atirar; centrado, a rajada recomeça do 1º tiro do padrão.
    if (ctx.tick - s.lastShotTick[e]! > secondsToTicks(def.recoilRecoverDelayS, hz)) {
      const step = def.recoilRecoverDegPerS * DEG_TO_RAD * ctx.dt;
      s.recoilPitch[e] = towardZero(s.recoilPitch[e]!, step);
      s.recoilYaw[e] = towardZero(s.recoilYaw[e]!, step);
      if (s.recoilPitch[e] === 0 && s.recoilYaw[e] === 0) s.burstShots[e] = 0;
    }
    s.flags[e] = fl;
  }
}

/**
 * M3 (fase 7c): no Bobo Zombies o bot de apoio não gasta a reserva (recarrega o pente, mas a reserva não acaba). Ele não
 * compra munição na parede: sem isso, lá pela onda 7 os 4 bots estavam só na faca (robô das 10 ondas).
 */
const freeReserve = (ctx: SimContext, e: number): boolean =>
  ctx.zombiesMode && ctx.s.controller[e]! >= BOT_CONTROLLER_BASE;

/**
 * M14: quantos tiros a arma de calor esfria no `n`-ésimo tick depois da espera (`heatCoolDelayS`): a diferença dos
 * totais arredondados, para a soma ser a do `heatCoolPerS` em qualquer `hz` (22,5 por segundo não vira 60).
 */
export function heatCooled(def: WeaponDef, n: number, hz: number): number {
  const perS = def.heatCoolPerS * def.clipSize;
  return Math.floor((n * perS) / hz) - Math.floor(((n - 1) * perS) / hz);
}

/** Fim de um ciclo de recarga: o pente inteiro, ou 1 cartucho (e o próximo ciclo, se ainda faltar). */
function finishReload(ctx: SimContext, e: number, k: number, def: WeaponDef): void {
  const s = ctx.s;
  const spend = freeReserve(ctx, e) ? 0 : 1;
  if (def.heatPerShot > 0) s.slotClip[k] = def.clipSize;
  else if (def.reloadPerRoundS > 0) {
    s.slotClip[k] = s.slotClip[k]! + 1;
    s.slotReserve[k] = s.slotReserve[k]! - spend;
    if (s.slotClip[k]! < def.clipSize && s.slotReserve[k]! > 0) {
      s.reloadTicks[e] = Math.max(1, secondsToTicks(def.reloadPerRoundS * reloadMul(ctx, e), ctx.hz));
      return;
    }
  } else {
    const take = Math.min(def.clipSize - s.slotClip[k]!, s.slotReserve[k]!);
    s.slotClip[k] = s.slotClip[k]! + take;
    s.slotReserve[k] = s.slotReserve[k]! - take * spend;
  }
  ctx.events.weapon(ctx.tick, s.idOf(e), s.weapon[e]!, 'reloadEnd');
}

function towardZero(v: number, step: number): number {
  if (v > step) return v - step;
  if (v < -step) return v + step;
  return 0;
}

/** Direção da mira em `dir` (InputFrame + recuo acumulado; convenção do shared: yaw 0 olha para -Z). */
function aimDirection(ctx: SimContext, e: number): void {
  const s = ctx.s;
  const yaw = s.yaw[e]! + s.recoilYaw[e]!;
  const pitch = clamp(s.pitch[e]! + s.recoilPitch[e]!, -HALF_PI, HALF_PI);
  const cp = Math.cos(pitch);
  dir[0] = -Math.sin(yaw) * cp;
  dir[1] = Math.sin(pitch);
  dir[2] = -Math.cos(yaw) * cp;
}

/** Desvia `dir` por um ponto uniforme no disco do cone de meio-ângulo `halfAngle` (rad), com o RNG das armas. */
function coneOffset(ctx: SimContext, halfAngle: number): void {
  const rng = ctx.rngWeapons;
  const r = halfAngle * Math.sqrt(rng.next());
  const a = rng.next() * TAU;
  if (r <= 0) return;
  const dx = dir[0]!;
  const dy = dir[1]!;
  const dz = dir[2]!;
  // Base ortonormal em volta de `d`: direita no plano e "cima" perpendicular.
  let rx = -dz;
  let rz = dx;
  const rl = Math.sqrt(rx * rx + rz * rz);
  if (rl < 1e-9) {
    rx = 1;
    rz = 0;
  } else {
    rx /= rl;
    rz /= rl;
  }
  // up = right × d
  const ux = -rz * dy;
  const uy = rz * dx - rx * dz;
  const uz = rx * dy;
  const sr = Math.sin(r);
  const cr = Math.cos(r);
  const ca = Math.cos(a) * sr;
  const sa = Math.sin(a) * sr;
  let nx = dx * cr + rx * ca + ux * sa;
  let ny = dy * cr + uy * sa;
  let nz = dz * cr + rz * ca + uz * sa;
  const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
  nx /= nl;
  ny /= nl;
  nz /= nl;
  dir[0] = nx;
  dir[1] = ny;
  dir[2] = nz;
}

/** Meio-ângulo da dispersão da mira (rad) pelo estado do corpo e pelo ADS; 0 sem espalhamento na partida. */
function aimSpread(ctx: SimContext, e: number, def: WeaponDef, fl: number): number {
  if (!ctx.mods.spread) return 0;
  const s = ctx.s;
  const i3 = e * 3;
  const vx = s.velocity[i3]!;
  const vz = s.velocity[i3 + 2]!;
  let mul: number;
  // M2 (fase 6a): o perfil pesa a dispersão andando e no ar (o Tático erra mais em movimento).
  const moving = ctx.profile.moveSpreadMul ?? 1;
  // M8 (fase 7): correndo no Arcade, a dispersão de "no ar".
  if ((fl & F.onGround) === 0 || ((fl & F.sprinting) !== 0 && ctx.profile.fireWhileSprinting === true)) {
    mul = SPREAD_STATE_MULTIPLIER.air * moving;
  } else if ((fl & F.crouching) !== 0) mul = SPREAD_STATE_MULTIPLIER.crouching;
  else if (vx * vx + vz * vz > SPREAD_WALKING_SPEED * SPREAD_WALKING_SPEED)
    mul = SPREAD_STATE_MULTIPLIER.walking * moving;
  else mul = SPREAD_STATE_MULTIPLIER.still;
  const ads = s.adsAmount[e]!;
  mul *= 1 + (def.adsSpreadMul - 1) * ads;
  return def.hipSpreadDeg * mul * DEG_TO_RAD;
}

/**
 * Lança um raio de `dir` a partir de (ox, oy, oz): cenário até `range`, depois as hitboxes dos inimigos antes disso.
 * Devolve o índice do alvo (ou -1) e deixa a distância em `castT` e o osso em `castBone`; sem alvo e com cenário,
 * `rayHit` traz o impacto.
 */
let castT = 0;
let castBone: FigurePart = FIGURE_BONE.torso;
function castRay(ctx: SimContext, e: number, ox: number, oy: number, oz: number, range: number): number {
  const s = ctx.s;
  const dx = dir[0]!;
  const dy = dir[1]!;
  const dz = dir[2]!;
  raycastGrid(ctx.grid, ctx.blocks, ox, oy, oz, dx, dy, dz, range, BLOCK_FLAG.blocksBullets, rayHit, ctx.colliders);
  const wallT = rayHit.hit ? rayHit.distance : range;
  const figures = ctx.figures;
  figures.beginRay(ox, oy, oz, dx, dy, dz, wallT);
  let best = -1;
  let bestBone: FigurePart = FIGURE_BONE.torso;
  for (let j = 0; j < s.count; j++) {
    if (s.alive[j] === 0 || !isBody(s.kind[j]!) || !canHurt(ctx, e, j)) continue;
    if ((s.flags[j]! & F.dead) !== 0) continue;
    const bone = testBody(ctx, j);
    if (bone >= 0) {
      best = j;
      bestBone = bone as FigurePart;
    }
  }
  castT = best >= 0 ? figures.bestT() : wallT;
  castBone = bestBone;
  return best;
}

/**
 * O raio do `beginRay` contra o corpo `j`: o osso, ou -1. M5 (fase 2d): voltando no tempo, o alvo é testado onde estava
 * (a postura daquele tick; o cache das caixas usa o tick antigo como chave). M9: no tamanho daquele tick (o Mini e o
 * gigante, apertado ou não; `RewindState`).
 */
function testBody(ctx: SimContext, j: number): number {
  const s = ctx.s;
  const grip = weaponGrip(s.weapon[j]!);
  const rw = ctx.rewind;
  if (rw !== null && rw.active > 0) {
    if (!rw.has(j)) return -1;
    rw.swapIn(s, j);
    const hit = ctx.figures.testEntity(s, j, figurePostureOf(rw.flagsOf(j), grip, s.kind[j]!), rw.tick);
    rw.swapOut(s, j);
    return hit;
  }
  return ctx.figures.testEntity(s, j, figurePostureOf(s.flags[j]!, grip, s.kind[j]!), ctx.tick);
}

function emitImpact(ctx: SimContext): void {
  ctx.events.impact(
    ctx.tick,
    rayHit.x,
    rayHit.y,
    rayHit.z,
    rayHit.normalX,
    rayHit.normalY,
    rayHit.normalZ,
    rayHit.cellX,
    rayHit.cellY,
    rayHit.cellZ,
    rayHit.prop >= 0 ? 0 : cellBlock(rayHit.cell),
    rayHit.face,
    rayHit.prop,
  );
}

/** M9 (fase 1): o quique: a bala recomeça a isto (m) da face, pela normal (o raio novo não nasce dentro dela). */
const RICOCHET_LIFT_M = 0.05;
/**
 * Saídas do `castShot`: a distância do 1º trecho (o `distance` do `shot`), a distância total até o alvo (o dano cai
 * com ela), o quanto os quiques multiplicam o dano, e o ponto e a direção do acerto.
 */
let shotFirstT = 0;
let shotTotalT = 0;
let shotMul = 1;
const shotPoint = new Float64Array(3);
const shotDir = new Float64Array(3);

/** Quantas vezes a bala de `def` quica no cenário: a da arma (M14) ou a do Ricochete (M9), a maior; nunca a soma. */
function bouncesOf(ctx: SimContext, def: WeaponDef): number {
  return modOn(ctx, MOD.ricochet) ? Math.max(1, def.bounces) : def.bounces;
}

/**
 * Um raio de bala ou de chumbo em `dir` a partir de (ox, oy, oz) até `range` (`castRay`; o `impact` do cenário sai
 * aqui). M9 (fase 1) e M14 (C): com quiques (`bouncesOf`), a cada face (normal não nula; o raio que começa dentro do bloco
 * não quica) a direção reflete (r = d − 2(d·n)n), o raio recomeça `RICOCHET_LIFT_M` fora dela com o resto do alcance (as
 * hitboxes valem, a volta no tempo também, e quem atirou continua fora) e sai um `ricochet` por trecho; o dano sobe
 * `bounceDamageMul` por quique. Com `pierce`, cada trecho entra na lista do `castPierce` e o raio só para no bloco.
 * Devolve o alvo (ou -1), com o osso em `castBone`. Sem sorteio: o RNG das armas não muda.
 */
function castShot(
  ctx: SimContext,
  e: number,
  shooter: number,
  def: WeaponDef,
  ox: number,
  oy: number,
  oz: number,
  range: number,
): number {
  const dx0 = dir[0]!;
  const dy0 = dir[1]!;
  const dz0 = dir[2]!;
  const bounces = bouncesOf(ctx, def);
  let x = ox;
  let y = oy;
  let z = oz;
  let left = range;
  let target = -1;
  shotTotalT = 0;
  shotMul = 1;
  pierced = 0;
  for (let n = 0; ; n++) {
    const dx = dir[0]!;
    const dy = dir[1]!;
    const dz = dir[2]!;
    if (def.pierce) castPierce(ctx, e, x, y, z, left);
    else target = castRay(ctx, e, x, y, z, left);
    const t = castT;
    shotTotalT += t;
    if (n === 0) shotFirstT = t;
    else ctx.events.ricochet(ctx.tick, shooter, def.code, x, y, z, dx, dy, dz, t);
    if (target >= 0) {
      shotPoint[0] = x + dx * t;
      shotPoint[1] = y + dy * t;
      shotPoint[2] = z + dz * t;
      shotDir[0] = dx;
      shotDir[1] = dy;
      shotDir[2] = dz;
      break;
    }
    if (!rayHit.hit) break;
    // A parede de depois de um quique que começa dentro de um canto não marca nada.
    if (n === 0 || rayHit.distance > 0) emitImpact(ctx);
    const nx = rayHit.normalX;
    const ny = rayHit.normalY;
    const nz = rayHit.normalZ;
    if (n >= bounces || (nx === 0 && ny === 0 && nz === 0)) break;
    const dn = 2 * (dx * nx + dy * ny + dz * nz);
    x = rayHit.x + nx * RICOCHET_LIFT_M;
    y = rayHit.y + ny * RICOCHET_LIFT_M;
    z = rayHit.z + nz * RICOCHET_LIFT_M;
    dir[0] = dx - dn * nx;
    dir[1] = dy - dn * ny;
    dir[2] = dz - dn * nz;
    left = Math.max(0, left - t);
    shotMul *= def.bounceDamageMul;
  }
  dir[0] = dx0;
  dir[1] = dy0;
  dir[2] = dz0;
  return target;
}

/** M14 (C): os corpos que a bala que atravessa pegou neste tiro, na ordem do caminho (um item por corpo). */
let pierced = 0;
const pierceTarget = new Int32Array(MAX_CONTROLLERS_WITH_ZOMBIES);
const pierceBone = new Uint8Array(MAX_CONTROLLERS_WITH_ZOMBIES);
/** Distância do caminho, o multiplicador dos quiques, e o ponto e a direção (3 + 3) de cada um. */
const pierceT = new Float64Array(MAX_CONTROLLERS_WITH_ZOMBIES);
const pierceMul = new Float64Array(MAX_CONTROLLERS_WITH_ZOMBIES);
const pierceHit = new Float64Array(MAX_CONTROLLERS_WITH_ZOMBIES * 6);

/** Um trecho da bala que atravessa: até o bloco, junta todo corpo que o raio cruza e que ainda não está na lista. */
function castPierce(ctx: SimContext, e: number, ox: number, oy: number, oz: number, range: number): void {
  const s = ctx.s;
  const dx = dir[0]!;
  const dy = dir[1]!;
  const dz = dir[2]!;
  raycastGrid(ctx.grid, ctx.blocks, ox, oy, oz, dx, dy, dz, range, BLOCK_FLAG.blocksBullets, rayHit, ctx.colliders);
  const wallT = rayHit.hit ? rayHit.distance : range;
  const first = pierced;
  for (let j = 0; j < s.count; j++) {
    if (s.alive[j] === 0 || !isBody(s.kind[j]!) || (s.flags[j]! & F.dead) !== 0 || !canHurt(ctx, e, j)) continue;
    let seen = pierced >= pierceTarget.length;
    for (let q = 0; q < first; q++) if (pierceTarget[q] === j) seen = true;
    if (seen) continue;
    // Um raio por corpo: a melhor entrada de um não pode esconder o de trás.
    ctx.figures.beginRay(ox, oy, oz, dx, dy, dz, wallT);
    const bone = testBody(ctx, j);
    if (bone < 0) continue;
    const t = ctx.figures.bestT();
    // Na ordem do caminho (poucos corpos por raio: inserção).
    let q = pierced++;
    for (; q > first && pierceT[q - 1]! > shotTotalT + t; q--) {
      pierceTarget[q] = pierceTarget[q - 1]!;
      pierceBone[q] = pierceBone[q - 1]!;
      pierceT[q] = pierceT[q - 1]!;
      pierceMul[q] = pierceMul[q - 1]!;
      pierceHit.copyWithin(q * 6, (q - 1) * 6, q * 6);
    }
    pierceTarget[q] = j;
    pierceBone[q] = bone;
    pierceT[q] = shotTotalT + t;
    pierceMul[q] = shotMul;
    pierceHit[q * 6] = ox + dx * t;
    pierceHit[q * 6 + 1] = oy + dy * t;
    pierceHit[q * 6 + 2] = oz + dz * t;
    pierceHit[q * 6 + 3] = dx;
    pierceHit[q * 6 + 4] = dy;
    pierceHit[q * 6 + 5] = dz;
  }
  castT = wallT;
}

/** Dano de 1 raio (ou chumbo): `partDamage` (M10: em módulo próprio, o virote da besta usa o mesmo). */
const rayDamage = partDamage;

/** Bala ou chumbos: gasta 1 do pente, carrega a cadência e o recuo, e lança o(s) raio(s). `power` = a carga (M14). */
function fireHitscan(ctx: SimContext, e: number, k: number, def: WeaponDef, fl: number, power: number): void {
  const s = ctx.s;
  s.slotClip[k] = s.slotClip[k]! - 1;
  // Carrega o resto do tick (no máximo 1 tick, para cadência acima do tick não acumular dívida).
  s.fireCooldownS[e] = Math.max(s.fireCooldownS[e]!, -ctx.dt) + shotIntervalS(s, e, def);
  s.lastShotTick[e] = ctx.tick;

  const i3 = e * 3;
  const ox = s.position[i3]!;
  const oy = s.position[i3 + 1]! + simEyeHeight(ctx, e, fl);
  const oz = s.position[i3 + 2]!;

  // Centro do tiro: a mira com a dispersão do estado (amostrada uniforme no disco).
  aimDirection(ctx, e);
  coneOffset(ctx, aimSpread(ctx, e, def, fl));
  const cx = dir[0]!;
  const cy = dir[1]!;
  const cz = dir[2]!;

  // Recuo para os próximos tiros: sobe, e anda no padrão horizontal da arma mais o ruído.
  if (ctx.mods.recoil) kickRecoil(ctx, e, def);

  const shooter = s.idOf(e);
  const code = s.weapon[e]!;

  if (def.fire === WEAPON_FIRE.bullet) {
    const target = castShot(ctx, e, shooter, def, ox, oy, oz, def.rangeM);
    for (let q = 0; q < pierced; q++) {
      const j = pierceTarget[q]!;
      const bone = pierceBone[q]! as FigurePart;
      const h = q * 6;
      const i = ctx.damage.push(
        j,
        shooter,
        rayDamage(ctx, def, pierceT[q]!, bone, j) * pierceMul[q]! * power,
        FIGURE_PART_CATEGORY[bone]!,
        bone,
        code,
        pierceHit[h]!,
        pierceHit[h + 1]!,
        pierceHit[h + 2]!,
      );
      ctx.damage.setDirection(i, pierceHit[h + 3]!, pierceHit[h + 4]!, pierceHit[h + 5]!, def.killForce);
    }
    if (target >= 0) {
      const i = ctx.damage.push(
        target,
        shooter,
        rayDamage(ctx, def, shotTotalT, castBone, target) * shotMul * power,
        FIGURE_PART_CATEGORY[castBone]!,
        castBone,
        code,
        shotPoint[0]!,
        shotPoint[1]!,
        shotPoint[2]!,
      );
      ctx.damage.setDirection(i, shotDir[0]!, shotDir[1]!, shotDir[2]!, def.killForce);
    }
    ctx.events.shot(ctx.tick, shooter, code, ox, oy, oz, cx, cy, cz, shotFirstT);
    return;
  }

  // Chumbos: cada um num ponto do cone fixo em volta do centro; o dano soma por alvo.
  let targets = 0;
  const pelletCone = def.pelletSpreadDeg * DEG_TO_RAD;
  for (let p = 0; p < def.pellets; p++) {
    dir[0] = cx;
    dir[1] = cy;
    dir[2] = cz;
    coneOffset(ctx, pelletCone);
    const px = dir[0]!;
    const py = dir[1]!;
    const pz = dir[2]!;
    const target = castShot(ctx, e, shooter, def, ox, oy, oz, def.rangeM);
    if (target >= 0) {
      const amount = rayDamage(ctx, def, shotTotalT, castBone, target) * shotMul;
      let slot = -1;
      for (let q = 0; q < targets; q++) if (pelletTarget[q] === target) slot = q;
      if (slot < 0 && targets < MAX_PELLET_TARGETS) {
        slot = targets++;
        pelletTarget[slot] = target;
        pelletDamage[slot] = 0;
        pelletPart[slot] = FIGURE_PART_CATEGORY[castBone]!;
        pelletBodyPart[slot] = castBone;
        pelletPoint[slot * 3] = shotPoint[0]!;
        pelletPoint[slot * 3 + 1] = shotPoint[1]!;
        pelletPoint[slot * 3 + 2] = shotPoint[2]!;
        pelletDir[slot * 3] = shotDir[0]!;
        pelletDir[slot * 3 + 1] = shotDir[1]!;
        pelletDir[slot * 3 + 2] = shotDir[2]!;
      }
      if (slot >= 0) pelletDamage[slot] = pelletDamage[slot]! + amount;
    }
    ctx.events.shot(ctx.tick, shooter, code, ox, oy, oz, px, py, pz, shotFirstT);
  }
  for (let q = 0; q < targets; q++) {
    // Chumbos a 0 de dano (longe demais) não viram acerto.
    if (pelletDamage[q]! <= 0) continue;
    const i = ctx.damage.push(
      pelletTarget[q]!,
      shooter,
      pelletDamage[q]!,
      pelletPart[q]!,
      pelletBodyPart[q]! as FigurePart,
      code,
      pelletPoint[q * 3]!,
      pelletPoint[q * 3 + 1]!,
      pelletPoint[q * 3 + 2]!,
    );
    ctx.damage.setDirection(i, pelletDir[q * 3]!, pelletDir[q * 3 + 1]!, pelletDir[q * 3 + 2]!, def.killForce);
  }
  // M14 (C): o sopro do canhão de ar, pela mira do tiro, e o coice em quem atirou.
  if (def.knockbackMps > 0) pushCone(ctx, e, def, ox, oy, oz, cx, cy, cz);
  if (def.selfKnockbackMps > 0) pushSelf(ctx, e, def, cx, cy, cz);
}

/**
 * Faca: o inimigo mais perto à frente (cone de 50°, desnível até 1 m) até `meleeRangeM`. Pelas costas (o alvo olha
 * para o mesmo lado do golpe) vale `backstabDamage`. Emite `melee` (com o alvo, ou `NULL_ENTITY` se errou).
 */
function swingKnife(ctx: SimContext, e: number, def: WeaponDef): void {
  const s = ctx.s;
  s.fireCooldownS[e] = Math.max(s.fireCooldownS[e]!, -ctx.dt) + 60 / def.rpm;
  s.lastShotTick[e] = ctx.tick;
  const e3 = e * 3;
  const ex = s.position[e3]!;
  const ey = s.position[e3 + 1]!;
  const ez = s.position[e3 + 2]!;
  const fx = -Math.sin(s.yaw[e]!);
  const fz = -Math.cos(s.yaw[e]!);
  const range2 = def.meleeRangeM * def.meleeRangeM;
  let best = -1;
  let bestD2 = range2;
  for (let j = 0; j < s.count; j++) {
    if (s.alive[j] === 0 || !isBody(s.kind[j]!) || (s.flags[j]! & F.dead) !== 0 || !canHurt(ctx, e, j)) continue;
    const j3 = j * 3;
    const dx = s.position[j3]! - ex;
    const dz = s.position[j3 + 2]! - ez;
    const d2 = dx * dx + dz * dz;
    if (d2 > bestD2 || Math.abs(s.position[j3 + 1]! - ey) > KNIFE_MAX_DY) continue;
    const d = Math.sqrt(d2);
    if (d > 0.05 && (dx * fx + dz * fz) / d < KNIFE_HALF_ANGLE_COS) continue;
    // M14 (C): a marreta alcança mais que a grossura de uma parede: só com a linha livre, de peito a peito.
    if (
      def.knockbackMps > 0 &&
      !clearLine(
        ctx,
        ex,
        ey + SWING_SIGHT_Y,
        ez,
        s.position[j3]!,
        s.position[j3 + 1]! + SWING_SIGHT_Y,
        s.position[j3 + 2]!,
      )
    )
      continue;
    best = j;
    bestD2 = d2;
  }
  const attacker = s.idOf(e);
  if (best < 0) {
    ctx.events.melee(ctx.tick, attacker, NULL_ENTITY, def.code);
    return;
  }
  const b3 = best * 3;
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
  // Pelas costas: o alvo olha para o mesmo lado do golpe.
  const tfx = -Math.sin(s.yaw[best]!);
  const tfz = -Math.cos(s.yaw[best]!);
  const back = tfx * dx + tfz * dz > BACKSTAB_COS;
  const table = ctx.figures.table;
  if (table === null) throw new Error('sim: tabela de jogo solta (dispose)');
  aimPointWorldWith(table, s, best, false, knifePoint, s.chaosScale[best]!);
  ctx.events.melee(ctx.tick, attacker, s.idOf(best), def.code);
  const i = ctx.damage.push(
    best,
    attacker,
    back ? def.backstabDamage : def.damage,
    PART_TORSO,
    FIGURE_BONE.torso,
    s.weapon[e]!,
    knifePoint.x,
    knifePoint.y,
    knifePoint.z,
  );
  ctx.damage.setDirection(i, dx, 0, dz, def.killForce);
  // M14 (C): a marreta joga longe quem não morreu (golpe não perde força com a distância: ou pega, ou não pega).
  if (def.knockbackMps > 0) pushTarget(ctx, e, best, def, dx, 0, dz, def.knockbackMps);
}

/** M14 (C): joga o bumerangue que está na mão, do olho, na mira. */
function throwHeld(ctx: SimContext, e: number, def: WeaponDef, fl: number): void {
  const s = ctx.s;
  s.fireCooldownS[e] = Math.max(s.fireCooldownS[e]!, -ctx.dt) + 60 / def.rpm;
  s.lastShotTick[e] = ctx.tick;
  aimDirection(ctx, e);
  throwBoomerang(ctx, e, def, dir[0]!, dir[1]!, dir[2]!, s.position[e * 3 + 1]! + simEyeHeight(ctx, e, fl));
}

/** Recuo de um disparo (sobe e anda no padrão horizontal da arma, mais o ruído). */
function kickRecoil(ctx: SimContext, e: number, def: WeaponDef): void {
  const s = ctx.s;
  const n = s.burstShots[e]!;
  s.burstShots[e] = Math.min(0xffff, n + 1);
  s.recoilPitch[e] = Math.min(def.recoilMaxDeg * DEG_TO_RAD, s.recoilPitch[e]! + def.recoilKickDeg * DEG_TO_RAD);
  const sideDeg =
    def.recoilPatternDeg * Math.sin(n * RECOIL_PATTERN_STEP) + (ctx.rngWeapons.next() * 2 - 1) * def.recoilYawNoiseDeg;
  s.recoilYaw[e] = clamp(
    s.recoilYaw[e]! + sideDeg * DEG_TO_RAD,
    -def.recoilMaxDeg * DEG_TO_RAD * 0.5,
    def.recoilMaxDeg * DEG_TO_RAD * 0.5,
  );
}

/**
 * Foguete: gasta 1, carrega a cadência e o recuo e lança do olho na direção da mira (com a dispersão do estado). M10: o
 * virote da besta e a granada do lança-granadas saem por aqui também (a gravidade é da arma, no `projectileSystem`).
 */
function fireRocket(ctx: SimContext, e: number, k: number, def: WeaponDef, fl: number): void {
  const s = ctx.s;
  s.slotClip[k] = s.slotClip[k]! - 1;
  s.fireCooldownS[e] = Math.max(s.fireCooldownS[e]!, -ctx.dt) + 60 / def.rpm;
  s.lastShotTick[e] = ctx.tick;
  aimDirection(ctx, e);
  coneOffset(ctx, aimSpread(ctx, e, def, fl));
  if (ctx.mods.recoil) kickRecoil(ctx, e, def);
  const e3 = e * 3;
  const v = def.projectileSpeed;
  launchProjectile(
    ctx,
    s.idOf(e),
    def,
    s.position[e3]!,
    s.position[e3 + 1]! + simEyeHeight(ctx, e, fl),
    s.position[e3 + 2]!,
    dir[0]! * v,
    dir[1]! * v,
    dir[2]! * v,
    rocketFuseTicks(def, ctx.hz),
  );
}

/** Granada: gasta 1 e joga do olho, com a mira um pouco acima, metade da velocidade de quem joga e o pavio que sobrou. */
function throwGrenade(ctx: SimContext, e: number, k: number, def: WeaponDef, fl: number, fuseTicks: number): void {
  const s = ctx.s;
  s.slotClip[k] = s.slotClip[k]! - 1;
  const yaw = s.yaw[e]!;
  const pitch = clamp(s.pitch[e]! + THROW_LIFT, -HALF_PI, HALF_PI);
  const cp = Math.cos(pitch);
  const v = def.projectileSpeed;
  const e3 = e * 3;
  launchProjectile(
    ctx,
    s.idOf(e),
    def,
    s.position[e3]!,
    s.position[e3 + 1]! + simEyeHeight(ctx, e, fl),
    s.position[e3 + 2]!,
    -Math.sin(yaw) * cp * v + s.velocity[e3]! * THROW_INHERIT,
    Math.sin(pitch) * v + s.velocity[e3 + 1]! * THROW_INHERIT,
    -Math.cos(yaw) * cp * v + s.velocity[e3 + 2]! * THROW_INHERIT,
    fuseTicks,
  );
}

/** M3 (fase 4c): a Speedy Soda recarrega na metade do tempo (só no Bobo Zombies). */
function reloadMul(ctx: SimContext, e: number): number {
  return ctx.zombiesMode && (ctx.s.perks[e]! & PERK.speedy) !== 0 ? ZOMBIE_PERKS.speedyReloadMul : 1;
}
