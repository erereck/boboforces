import { WEAPON_CODE } from '@boboforces/sim';

/**
 * M14 (B): quanto cada arma nova vale para o bot que a vê no chão, na mesma régua das de antes (o fuzil 4, a SMG 3,6 a 3,7,
 * a escopeta 3,2, a sniper 2,6 a 2,7, a pistola 1): a ordem é a do rendimento na mão dele (`AI_WEAPON_USE_BY_CODE`). O loot
 * do Royale e as armas no mapa usam a mesma tabela.
 */
const WORTH: Readonly<Partial<Record<number, number>>> = {
  [WEAPON_CODE.burstRifle]: 3.9,
  [WEAPON_CODE.ricochetRifle]: 3.9,
  [WEAPON_CODE.heavyRifle]: 3.7,
  [WEAPON_CODE.rapidSmg]: 3.6,
  [WEAPON_CODE.drumSmg]: 3.6,
  [WEAPON_CODE.minigun]: 3.5,
  [WEAPON_CODE.doubleShotgun]: 3.1,
  [WEAPON_CODE.beamSmg]: 3,
  [WEAPON_CODE.stickyLauncher]: 2.9,
  [WEAPON_CODE.miniRocket]: 2.8,
  [WEAPON_CODE.chargeSniper]: 2.6,
  [WEAPON_CODE.airCannon]: 2,
  [WEAPON_CODE.autoPistol]: 1.5,
  [WEAPON_CODE.pocketShotgun]: 0.8,
  [WEAPON_CODE.boomerang]: 0.8,
  [WEAPON_CODE.hammer]: 0.7,
};

/** O valor da arma nova `code` para o bot; fora da tabela, `other`. */
export function newWeaponWorth(code: number, other: number): number {
  return WORTH[code] ?? other;
}
