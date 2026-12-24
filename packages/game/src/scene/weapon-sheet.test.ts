import { weaponCodeOf, weaponDef } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { CLASS_WEAPONS } from '../weapon-classes.ts';
import { fillSheetBars, SHEET_BAR_COUNT, weaponHint } from './weapon-sheet.ts';

const IDS = Object.values(CLASS_WEAPONS).flat();
const barsOf = (id: string): number[] => {
  const out = new Float32Array(SHEET_BAR_COUNT);
  fillSheetBars(weaponDef(weaponCodeOf(id))!, out);
  return [...out];
};

describe('a ficha curta da arma (M14, E)', () => {
  it('as 4 barras de toda arma ficam entre o piso e 1', () => {
    for (const id of IDS)
      for (const b of barsOf(id)) {
        expect(b, id).toBeGreaterThan(0);
        expect(b, id).toBeLessThanOrEqual(1);
      }
  });

  it('comparam: a sniper bate mais e vai mais longe que a SMG; a SMG atira mais rápido', () => {
    const [sniper, smg] = [barsOf('sniper'), barsOf('smg')];
    expect(sniper[0]!).toBeGreaterThan(smg[0]!);
    expect(sniper[2]!).toBeGreaterThan(smg[2]!);
    expect(smg[1]!).toBeGreaterThan(sniper[1]!);
  });

  it('toda arma tem a frase dela, curta (cabe no card) e diferente das outras', () => {
    const hints = IDS.map(weaponHint);
    for (const [i, h] of hints.entries()) {
      expect(h, IDS[i]).not.toBe('');
      expect(h.length, h).toBeLessThanOrEqual(36);
    }
    expect(new Set(hints).size).toBe(hints.length);
    expect(weaponHint('nada')).toBe('');
  });
});
