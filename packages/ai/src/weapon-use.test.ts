import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { ARSENAL, WEAPON_CODE, WEAPON_SLOT, weaponDef, type SimView } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { AI_WEAPON_USE, AI_WEAPON_USE_BY_CODE, aiWeaponUse } from './config.ts';
import { AI_WEAPON_ACTS, backToPrimary, sideNow } from './weapon-acts.ts';

/** Um bobo só, com a primária `code` (`clip` no pente, `reserve` na reserva). */
function holding(code: number, clip: number, reserve = 10): SimView {
  const at = (v: number): number[] => Array.from({ length: WEAPON_SLOT_COUNT }, (_, s) => (s === 0 ? v : 0));
  return { loadout: at(code), slotClip: at(clip), slotReserve: at(reserve) } as unknown as SimView;
}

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

  it('M14 (B): a arma de alcance curto não atira de onde não pega, e o bot chega (ou corre) até onde ela pega', () => {
    for (const w of ARSENAL) {
      const use = aiWeaponUse(w);
      if (use.fireMaxM === undefined) continue;
      expect(use.fireMaxM, w.id).toBeLessThanOrEqual(w.rangeM);
      expect(use.approachM, w.id).toBeLessThan(use.fireMaxM);
      if (use.rushM !== undefined) expect(use.rushM, w.id).toBeGreaterThan(use.fireMaxM);
    }
    for (const c of ['beamSmg', 'pocketShotgun', 'doubleShotgun', 'airCannon'] as const) {
      expect(aiWeaponUse(weaponDef(WEAPON_CODE[c])).fireMaxM, c).toBeDefined();
    }
  });

  it('M14 (B): de longe ou com o pente vazio na cara do alvo, a secundária; e a volta, com folga', () => {
    const { primary, secondary } = WEAPON_SLOT;
    const use = aiWeaponUse(weaponDef(WEAPON_CODE.doubleShotgun));
    const far = use.pistolBeyondM!;
    const full = holding(WEAPON_CODE.doubleShotgun, 2);
    expect(sideNow(full, 0, use, far - 0.5, primary)).toBe(false);
    expect(sideNow(full, 0, use, far + 0.5, primary)).toBe(true);
    expect(sideNow(full, 0, use, far - 0.5, secondary)).toBe(true);
    expect(sideNow(full, 0, use, far - AI_WEAPON_ACTS.sideSlackM - 0.1, secondary)).toBe(false);
    expect(sideNow(holding(WEAPON_CODE.doubleShotgun, 0), 0, use, 3, primary)).toBe(true);
    // O fuzil nunca manda sacar a pistola (nem as outras 13 de antes).
    expect(sideNow(holding(WEAPON_CODE.rifle, 0), 0, AI_WEAPON_USE.rifle, 90, primary)).toBe(false);
    for (const w of ARSENAL) {
      if (w.code >= WEAPON_CODE.burstRifle) continue;
      const u = aiWeaponUse(w);
      expect([u.fireMaxM, u.rushM, u.pistolBeyondM, u.swapEmpty], w.id).toEqual(Array(4).fill(undefined));
    }
    // Sem alvo, a mão volta à primária para recarregar; sem bala nenhuma nela, não.
    expect(backToPrimary(holding(WEAPON_CODE.doubleShotgun, 0), 0)).toBe(true);
    expect(backToPrimary(holding(WEAPON_CODE.doubleShotgun, 0, 0), 0)).toBe(false);
    expect(backToPrimary(holding(WEAPON_CODE.rifle, 0), 0)).toBe(false);
  });
});
