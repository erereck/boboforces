import { BUTTON } from '@boboforces/input';
import { burstPauseS, NO_WEAPON_CHOICE, type WeaponDef } from '../config/weapons.ts';
import type { SimContext } from '../context.ts';
import type { SimState } from '../state.ts';

/**
 * M14 (C): os jeitos novos de puxar o gatilho, no passo das armas (`weapons.ts` pergunta aqui se o tiro sai):
 * - **rajada** (`burstCount`): um aperto solta a rajada inteira na cadência de `burstRpm`, mesmo soltando o gatilho; depois
 *   vem a pausa (`burstPauseS`). Pente com menos: sai o que tem. Um aperto no fim da pausa fica guardado
 *   (`WEAPON_ACT.burstQueueS`): quem aperta no ritmo não perde a rajada;
 * - **giro** (`spinUpS`): o gatilho ou a mira giram; só atira com o giro cheio, e solto ele cai em `spinDownS`;
 * - **carga** (`chargeS`): segurar enche, soltar atira com o dano da carga; cheia, espera sem limite. Só começa num aperto
 *   feito com ela na mão (o dedo que já vinha apertado não ferve), e soltar com o Recarregar apertado apaga o fogo sem
 *   atirar: é assim que a cena tira o gatilho da mão de quem joga (a pausa, o menu) sem que isso valha um tiro.
 *
 * O estado é próprio (`SimState.actFields`), da arma `actWeapon`: trocar de arma (por qualquer caminho), recarregar, morrer,
 * cair ou cozinhar a granada rápida acaba com a rajada e com a carga; o giro só desce.
 */

export const WEAPON_ACT = {
  /** Rajada: o aperto a até isto (s) do fim da pausa fica guardado para a próxima. */
  burstQueueS: 0.15,
} as const;

/** Folga do "cheio" (o giro e a carga somam frações em f32). */
const FULL = 1 - 1e-4;
/** O mesmo "pronto para atirar" do `weapons.ts`. */
const READY_EPS = 1e-6;

/** A arma tem algum dos jeitos daqui? */
export function hasAct(def: WeaponDef): boolean {
  return def.burstCount > 1 || def.spinUpS > 0 || def.chargeS > 0;
}

/** A mão mudou para outra arma: o que estava em curso era da antiga. */
export function dropStaleAct(s: SimState, e: number): void {
  if (s.actWeapon[e] !== NO_WEAPON_CHOICE && s.actWeapon[e] !== s.weapon[e]) s.clearAct(e);
}

/** Um tick com a mão ocupada (a granada rápida): a rajada e a carga acabam, o giro desce. */
export function idleAct(ctx: SimContext, e: number, def: WeaponDef | null): void {
  const s = ctx.s;
  if (s.actWeapon[e] === NO_WEAPON_CHOICE) return;
  s.burstLeft[e] = 0;
  s.burstNext[e] = 0;
  s.charge[e] = 0;
  s.spin[e] = def !== null && def.spinDownS > 0 ? Math.max(0, s.spin[e]! - ctx.dt / def.spinDownS) : 0;
  settle(s, e);
}

/** Sem nada em curso, a arma deixa de ser dona do estado (o hash volta a ser o de antes). */
function settle(s: SimState, e: number): void {
  const on = s.burstLeft[e] !== 0 || s.burstNext[e] !== 0 || s.spin[e]! > 0 || s.charge[e]! > 0;
  s.actWeapon[e] = on ? s.weapon[e]! : NO_WEAPON_CHOICE;
}

/** O intervalo (s) até o próximo tiro, depois do que acabou de sair: dentro da rajada, entre rajadas ou o da cadência. */
export function shotIntervalS(s: SimState, e: number, def: WeaponDef): number {
  return def.burstCount > 1 && s.burstLeft[e]! > 0 ? 60 / def.burstRpm : burstPauseS(def);
}

/**
 * O tiro sai neste tick? 0 = não; > 0 = sim, com o dano multiplicado por isto. `free` = pode mexer na arma (jogando, sem
 * recarga nem troca); `ready` = `free`, com a cadência e a corrida liberadas; `clip` = o pente. Com o pente vazio e o
 * gatilho puxado também responde "sai": quem chama faz o clique de vazio.
 */
export function actTrigger(
  ctx: SimContext,
  e: number,
  def: WeaponDef,
  btn: number,
  pressed: number,
  aiming: boolean,
  clip: number,
  free: boolean,
  ready: boolean,
): number {
  const s = ctx.s;
  let fire = 0;
  if (def.burstCount > 1) fire = burstTrigger(s, e, def, pressed, clip, free, ready);
  else if (def.spinUpS > 0) fire = spinTrigger(ctx, e, def, btn, aiming, free, ready);
  else fire = chargeTrigger(ctx, e, def, btn, pressed, clip, free, ready);
  settle(s, e);
  return fire;
}

function burstTrigger(
  s: SimState,
  e: number,
  def: WeaponDef,
  pressed: number,
  clip: number,
  free: boolean,
  ready: boolean,
): number {
  if (!free) {
    s.burstLeft[e] = 0;
    s.burstNext[e] = 0;
    return 0;
  }
  const cool = s.fireCooldownS[e]!;
  const pull = (pressed & BUTTON.fire) !== 0;
  if (s.burstLeft[e]! > 0) {
    if (clip === 0) {
      s.burstLeft[e] = 0;
      return 0;
    }
    if (cool > READY_EPS) return 0;
    // As balas que faltam saem mesmo com o gatilho solto (e correndo).
    s.burstLeft[e] = s.burstLeft[e]! - 1;
    return 1;
  }
  if (!ready) {
    if (cool <= READY_EPS) {
      // A pausa acabou e ele está correndo: o aperto guardado vence (senão a rajada sairia sozinha ao parar de correr).
      s.burstNext[e] = 0;
    } else if (pull && cool <= WEAPON_ACT.burstQueueS) s.burstNext[e] = 1;
    return 0;
  }
  const go = pull || s.burstNext[e] === 1;
  s.burstNext[e] = 0;
  if (!go) return 0;
  s.burstLeft[e] = Math.max(0, Math.min(def.burstCount, clip) - 1);
  return 1;
}

function spinTrigger(
  ctx: SimContext,
  e: number,
  def: WeaponDef,
  btn: number,
  aiming: boolean,
  free: boolean,
  ready: boolean,
): number {
  const s = ctx.s;
  const pull = (btn & BUTTON.fire) !== 0;
  if (free && (pull || aiming)) {
    const v = s.spin[e]! + ctx.dt / def.spinUpS;
    s.spin[e] = v >= FULL ? 1 : v;
  } else {
    const v = s.spin[e]! - ctx.dt / def.spinDownS;
    s.spin[e] = v <= 1 - FULL ? 0 : v;
  }
  return pull && ready && s.spin[e] === 1 ? 1 : 0;
}

/** Soltou o gatilho com o Recarregar apertado e a arma carregando: a carga some sem tiro (e sem recarga). */
export function cancelsCharge(s: SimState, e: number, def: WeaponDef, btn: number): boolean {
  return def.chargeS > 0 && s.charge[e]! > 0 && (btn & (BUTTON.fire | BUTTON.reload)) === BUTTON.reload;
}

function chargeTrigger(
  ctx: SimContext,
  e: number,
  def: WeaponDef,
  btn: number,
  pressed: number,
  clip: number,
  free: boolean,
  ready: boolean,
): number {
  const s = ctx.s;
  const held = (btn & BUTTON.fire) !== 0;
  const charge = s.charge[e]!;
  // O aperto feito com ela na mão fica guardado enquanto o gatilho segue apertado (a cadência, a troca, a recarga).
  if (!held) s.burstNext[e] = 0;
  else if ((pressed & BUTTON.fire) !== 0) s.burstNext[e] = 1;
  if (charge > 0) {
    if (!free || clip === 0 || cancelsCharge(s, e, def, btn)) s.charge[e] = 0;
    else if (held) {
      const v = charge + ctx.dt / def.chargeS;
      s.charge[e] = v >= FULL ? 1 : v;
    } else {
      s.charge[e] = 0;
      return chargeDamage(def, charge) / def.damage;
    }
    return 0;
  }
  if (s.burstNext[e] === 0 || !ready) return 0;
  if (clip === 0) return 1;
  s.burstNext[e] = 0;
  s.charge[e] = Math.min(1, ctx.dt / def.chargeS);
  return 0;
}

/** O dano no tronco da arma de carga com a carga `charge` (0 a 1), em linha reta. */
export function chargeDamage(def: WeaponDef, charge: number): number {
  return def.chargeMinDamage + (def.damage - def.chargeMinDamage) * charge;
}
