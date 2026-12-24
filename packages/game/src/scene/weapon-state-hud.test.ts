import { TRACER_STYLE } from '@boboforces/render/data';
import { WEAPON_BIG_BRRT, WEAPON_CODE, WEAPON_NONE, weaponDef, type SimView, type WeaponDef } from '@boboforces/sim';
import { createHudModel, type HudModel } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { fillWeaponStateHud, shotTracerStyle, WEAPON_STATE_HUD } from './weapon-state-hud.ts';

/** M14 (C): o calor e a carga no modelo da HUD, e o estilo do traço. */

const view = (charge = 0): SimView => ({ charge: new Float32Array([charge]) }) as unknown as SimView;
function fill(held: WeaponDef | null, set: (m: HudModel) => void, timeS = 0, reduce = false, charge = 0): HudModel {
  const m = createHudModel();
  m.reload = -1;
  m.reloadKey = 'R';
  set(m);
  fillWeaponStateHud(m, view(charge), 0, held, timeS, reduce);
  return m;
}

describe('M14 (C): o estado da arma na HUD', () => {
  it('as três armas de calor trocam o número pela barra, e somem com o "R recarrega"', () => {
    for (const code of [WEAPON_CODE.beamSmg, WEAPON_CODE.minigun, WEAPON_BIG_BRRT]) {
      const w = weaponDef(code)!;
      const cold = fill(w, (m) => (m.clip = w.clipSize));
      expect([cold.heat, cold.heatWarm, cold.heatLocked, cold.reloadKey], w.id).toEqual([0, false, false, '']);
      const hot = fill(w, (m) => (m.clip = w.clipSize * 0.2));
      expect(hot.heat, w.id).toBeCloseTo(0.8, 6);
      expect(hot.heatWarm).toBe(true);
    }
  });

  it('travada: a barra é o resfriamento, no lugar da barra da recarga; o pisca some com "Reduzir efeitos"', () => {
    const w = weaponDef(WEAPON_CODE.minigun)!;
    const cooling = (t: number, reduce: boolean): HudModel =>
      fill(
        w,
        (m) => {
          m.clip = 0;
          m.reload = 0.25;
        },
        t,
        reduce,
      );
    const m = cooling(0, false);
    expect([m.heat, m.heatLocked, m.reload]).toEqual([0.75, true, -1]);
    const half = 0.6 / WEAPON_STATE_HUD.blinkHz;
    expect([cooling(0, false).heatDim, cooling(half, false).heatDim, cooling(half, true).heatDim]).toEqual([
      false,
      true,
      false,
    ]);
    expect(WEAPON_STATE_HUD.blinkHz).toBeLessThan(3);
  });

  it('a Kettle mostra a carga; as outras, a morte e a mão vazia, nada', () => {
    const kettle = weaponDef(WEAPON_CODE.chargeSniper)!;
    expect(fill(kettle, () => undefined, 0, false, 0.5).charge).toBe(0.5);
    expect(fill(kettle, () => undefined).charge).toBe(-1);
    expect(fill(kettle, (m) => (m.dead = true), 0, false, 0.5).charge).toBe(-1);
    expect(fill(weaponDef(WEAPON_NONE), () => undefined, 0, false, 0.5).charge).toBe(-1);
    const rifle = fill(weaponDef(WEAPON_CODE.rifle), () => undefined, 0, false, 0.5);
    expect([rifle.charge, rifle.heat, rifle.reloadKey]).toEqual([-1, -1, 'R']);
  });

  it('o traço: a Pinball como o quique dela, o Hair Dryer como jato, o resto como sempre', () => {
    expect(shotTracerStyle(WEAPON_CODE.ricochetRifle)).toBe(TRACER_STYLE.ricochet);
    expect(shotTracerStyle(WEAPON_CODE.beamSmg)).toBe(TRACER_STYLE.jet);
    expect(shotTracerStyle(WEAPON_CODE.rifle)).toBe(TRACER_STYLE.normal);
  });
});
