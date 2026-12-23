import { ARSENAL, WEAPON_CODE, weaponDef } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { AI_WEAPON_USE, AI_WEAPON_USE_BY_CODE, aiWeaponUse } from './config.ts';

describe('como o bot usa cada arma (M14)', () => {
  it('a linha da arma, ou a da categoria; sem arma, a do fuzil', () => {
    for (const w of ARSENAL) {
      expect(aiWeaponUse(w), w.id).toBe(AI_WEAPON_USE_BY_CODE[w.code] ?? AI_WEAPON_USE[w.category]);
    }
    expect(aiWeaponUse(null)).toBe(AI_WEAPON_USE.rifle);
  });

  it('toda arma de fogo chega dentro do alcance dela, e a escopeta que mata de perto dispensa a faca', () => {
    for (const w of ARSENAL) {
      if (w.rangeM > 0) expect(aiWeaponUse(w).approachM, w.id).toBeLessThanOrEqual(w.rangeM);
    }
    for (const c of [WEAPON_CODE.shotgun, WEAPON_CODE.autoShotgun, WEAPON_CODE.doubleShotgun]) {
      expect(aiWeaponUse(weaponDef(c)).closeKill, String(c)).toBe(true);
    }
    expect(aiWeaponUse(weaponDef(WEAPON_CODE.airCannon)).closeKill).toBe(false);
  });
});
