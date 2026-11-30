import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { WEAPON_FIRE, weaponDef, type SimView } from '@boboforces/sim';

/** Todos os slots (o padrão do mapeador). */
export const ALL_SLOTS = (1 << WEAPON_SLOT_COUNT) - 1;

/**
 * RF (o Royale de faca, 29/11/2026): os slots com arma do bobo `e` (1 bit por slot), os que a sim aceita na mão: com
 * arma, e a granada só com alguma sobrando (`slotUsable` do sistema de armas). Fora da vista (`e` inválido), todos. O
 * mapeador usa para a próxima e a anterior arma pularem os vazios (no Royale, de faca e sem pistola nem primária).
 */
export function usableSlotMask(v: SimView, e: number): number {
  if (e < 0 || e >= v.count) return ALL_SLOTS;
  let mask = 0;
  for (let s = 0; s < WEAPON_SLOT_COUNT; s++) {
    const k = e * WEAPON_SLOT_COUNT + s;
    const def = weaponDef(v.loadout[k]!);
    if (def === null || (def.fire === WEAPON_FIRE.thrown && v.slotClip[k]! <= 0)) continue;
    mask |= 1 << s;
  }
  return mask === 0 ? ALL_SLOTS : mask;
}
