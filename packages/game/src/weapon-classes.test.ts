import { WEAPON_SLOT, weaponCodeOf, weaponSlotOf } from '@boboforces/sim';
import { hasString } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { SLOT_ORDER } from './scene/death.ts';
import { CLASS_WEAPONS, CLASS_WEAPONS_MAX, classOf, classSlot, NEW_WEAPONS, WEAPON_CLASSES } from './weapon-classes.ts';

describe('as classes de armas (M14, E)', () => {
  it('cada arma dos 3 slots está em uma classe só, do slot dela, na ordem do SLOT_ORDER', () => {
    for (const slot of [WEAPON_SLOT.primary, WEAPON_SLOT.secondary, WEAPON_SLOT.melee]) {
      const codes = WEAPON_CLASSES.filter((c) => classSlot(c) === slot).flatMap((c) =>
        CLASS_WEAPONS[c].map(weaponCodeOf),
      );
      expect([...codes].sort((a, b) => a - b)).toEqual([...SLOT_ORDER[slot]!].sort((a, b) => a - b));
      for (const code of codes) expect(weaponSlotOf(code)).toBe(slot);
    }
  });

  it('cabem no anel (8) e na coluna (4), com o nome de cada classe na tabela', () => {
    expect(WEAPON_CLASSES.length).toBeLessThanOrEqual(8);
    for (const c of WEAPON_CLASSES) {
      expect(CLASS_WEAPONS[c].length).toBeLessThanOrEqual(CLASS_WEAPONS_MAX);
      expect(hasString(`weapon.class.${c}`), c).toBe(true);
    }
  });

  it('as 16 novas existem; a granada não é de classe nenhuma', () => {
    expect(NEW_WEAPONS).toHaveLength(16);
    for (const id of NEW_WEAPONS) expect(classOf(id), id).not.toBeNull();
    expect(classOf('grenade')).toBeNull();
  });
});
