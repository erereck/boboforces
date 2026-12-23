import { ARSENAL } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { VIEWMODEL_TWEAK_M14, VIEWMODELS_M14, viewmodelYawM14 } from './viewmodel-m14.ts';

describe('viewmodel das armas do M14', () => {
  it('cobre os códigos 32 a 47, em ordem, com valores na faixa dos ajustes de antes', () => {
    expect(VIEWMODELS_M14.map((v) => v.code)).toEqual(Array.from({ length: 16 }, (_, i) => 32 + i));
    expect(VIEWMODEL_TWEAK_M14.size).toBe(16);
    for (const v of VIEWMODELS_M14) {
      expect(v.scale, v.id).toBeGreaterThanOrEqual(0.6);
      expect(v.scale, v.id).toBeLessThanOrEqual(1);
      for (const d of [v.x, v.y, v.z]) expect(Math.abs(d), v.id).toBeLessThanOrEqual(0.15);
    }
  });

  it('o id de cada código é o da arma na sim', () => {
    for (const w of ARSENAL) {
      const v = VIEWMODELS_M14.find((x) => x.code === w.code);
      if (v !== undefined) expect(w.id).toBe(v.id);
    }
  });

  it('só a marreta e o bumerangue giram na mão, e o giro some mirando', () => {
    for (const v of VIEWMODELS_M14) {
      if (v.code === 46 || v.code === 47) expect(viewmodelYawM14(v.code, 1), v.id).toBeGreaterThan(0);
      else expect(viewmodelYawM14(v.code, 1), v.id).toBe(0);
      expect(viewmodelYawM14(v.code, 0), v.id).toBe(0);
    }
    expect(viewmodelYawM14(1, 1)).toBe(0);
  });
});
