import { BUTTON, WEAPON_SLOT_COUNT } from '@boboforces/input';
import { WEAPON_SLOT, weaponDef, type SimView, type WeaponDef } from '@boboforces/sim';
import { aiWeaponUse, type AiWeaponUse } from './config.ts';

/**
 * M14 (C): o gatilho do bot nas armas com jeito próprio: só o que elas precisam para funcionar na mão dele (a esperteza de
 * cada uma é da frente dos bots).
 */
export const AI_WEAPON_ACTS = {
  /** A de carga (Kettle) solta o tiro a partir desta carga, com a mira no alvo. */
  chargeRelease: 0.98,
  /** A giratória (Blender) já girando segura o gatilho com a mira até tantas vezes a folga de sempre. */
  spinToleranceMul: 3,
  /** O bumerangue sai com o alvo a até esta fração do alcance (perto do fim ele já está virando). */
  throwRangeFrac: 0.75,
  /** Sem alvo à vista, a carga fica no fogo até tantos segundos depois de ver o último; daí o bot a apaga (e volta a correr). */
  chargeKeepS: 3,
  /** E a mira (que gira a Blender) segue erguida até tantos segundos. */
  spinKeepS: 1.5,
  /** M14 (B): da secundária de volta à primária só com o alvo esta folga (m) para dentro do `pistolBeyondM`. */
  sideSlackM: 2,
} as const;

/** A arma tem um gatilho diferente (carga ou giro)? */
export function hasTriggerAct(def: WeaponDef): boolean {
  return def.chargeS > 0 || def.spinUpS > 0;
}

/**
 * O gatilho fica apertado neste tick? `want` = a mira de sempre atiraria agora; `error` e `tolerance` (rad) são o que
 * falta para o alvo e a folga.
 */
export function triggerAct(
  view: SimView,
  e: number,
  def: WeaponDef,
  want: boolean,
  error: number,
  tolerance: number,
): boolean {
  // Ferve desde que vê o alvo, e só solta (atira) cheia e com a mira nele. (Quem começa e quem segura entre um tick de
  // combate e outro é o `holdTrigger`.)
  if (def.chargeS > 0) return !(want && view.charge[e]! >= AI_WEAPON_ACTS.chargeRelease);
  return want || (view.spin[e]! > 0 && error <= tolerance * AI_WEAPON_ACTS.spinToleranceMul);
}

/**
 * Os botões finais do tick do bot com a carga ou o giro, seja qual for o caminho que os decidiu (brigando, reagindo,
 * andando, recuando): soltar o gatilho é atirar, então a Kettle só solta quando `release` (o `triggerAct` decidiu). E a
 * Blender segue girando pela mira enquanto o alvo é recente. `unseenS` = há quanto tempo (s) não vê ninguém; `fired` = o
 * gatilho estava apertado no tick passado.
 */
export function holdTrigger(
  view: SimView,
  e: number,
  def: WeaponDef,
  buttons: number,
  release: boolean,
  unseenS: number,
  fired: boolean,
): number {
  if (def.chargeS > 0) {
    if (view.charge[e]! <= 0) {
      // A carga só começa na borda do aperto: o dedo que já vinha apertado solta um tick.
      return fired ? buttons & ~BUTTON.fire : buttons;
    }
    if (release) return buttons & ~(BUTTON.fire | BUTTON.reload);
    // O alvo sumiu faz tempo: apaga o fogo (soltar com o Recarregar apertado não atira).
    if (unseenS > AI_WEAPON_ACTS.chargeKeepS) return (buttons & ~BUTTON.fire) | BUTTON.reload;
    return (buttons | BUTTON.fire) & ~BUTTON.reload;
  }
  if (def.spinUpS > 0 && unseenS <= AI_WEAPON_ACTS.spinKeepS) return (buttons | BUTTON.ads) & ~BUTTON.sprint;
  return buttons;
}

/** O bumerangue está na mão e o alvo ao alcance do arremesso? */
export function canThrowBack(view: SimView, e: number, def: WeaponDef, dist: number): boolean {
  return view.weaponAway[e] === 0 && dist <= def.rangeM * AI_WEAPON_ACTS.throwRangeFrac;
}

/** O pente da primária de `e` acabou (ou a de calor travou)? */
function primaryOut(view: SimView, e: number): boolean {
  const k = e * WEAPON_SLOT_COUNT + WEAPON_SLOT.primary;
  return view.slotClip[k] === 0 && (weaponDef(view.loadout[k]!)?.clipSize ?? 0) > 0;
}

/** M14 (B): com o alvo a `dist` m, a primária manda sacar a secundária? `slot` = o slot de agora (a folga da volta). */
export function sideNow(view: SimView, e: number, use: AiWeaponUse, dist: number, slot: number): boolean {
  if (use.swapEmpty === true && primaryOut(view, e)) return true;
  const slack = slot === WEAPON_SLOT.secondary ? AI_WEAPON_ACTS.sideSlackM : 0;
  return use.pistolBeyondM !== undefined && dist > use.pistolBeyondM - slack;
}

/** M14 (B): sem alvo à vista, a mão volta da secundária para a primária que a mandou sacar (e ela recarrega)? */
export function backToPrimary(view: SimView, e: number): boolean {
  const k = e * WEAPON_SLOT_COUNT + WEAPON_SLOT.primary;
  const def = weaponDef(view.loadout[k]!);
  if (def === null || (view.slotClip[k] === 0 && view.slotReserve[k] === 0)) return false;
  const use = aiWeaponUse(def);
  return use.swapEmpty === true || use.pistolBeyondM !== undefined;
}
