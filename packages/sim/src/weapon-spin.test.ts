import { BUTTON, WEAPON_SLOT_COUNT } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE, WEAPON_SLOT, weaponDef } from './config/weapons.ts';
import { only, RANGE_READY, WeaponRange } from './testing/weapon-range.ts';

/** M14 (C): o giro (a Blender): pega em `spinUpS`, cai em `spinDownS`, e a mira mantém girando. */

const BLENDER = weaponDef(WEAPON_CODE.minigun)!;
const range = (hz = 60): WeaponRange => {
  const r = new WeaponRange({
    allowed: ['lmg.minigun', 'pistol'],
    bodies: [
      { x: 15, z: 40 },
      { x: 5, z: 5 },
    ],
    hz,
  });
  r.run(Math.ceil((RANGE_READY * hz) / 60));
  return r;
};
const shots = (r: WeaponRange, from = 0): number => only(r.log.slice(from), 'shot').length;

describe('M14 (C): o giro', () => {
  it('o 1º tiro só sai com o giro cheio, em qualquer passo; depois é a cadência inteira', () => {
    for (const hz of [30, 60, 120]) {
      const r = range(hz);
      const up = Math.round(BLENDER.spinUpS * hz);
      r.frame(0).buttons = BUTTON.fire;
      r.run(up - 1);
      expect(shots(r), `${hz}`).toBe(0);
      expect(r.v.spin[r.e(0)]!, `${hz}`).toBeCloseTo(1 - 1 / up, 4);
      r.run(1);
      expect(shots(r), `${hz}`).toBe(1);
      r.run(hz * 2);
      expect(Math.abs(shots(r) - 1 - (2 * BLENDER.rpm) / 60), `${hz}`).toBeLessThanOrEqual(2);
      r.sim.dispose();
    }
  });

  it('solto, cai em spinDownS; apertar no meio só espera o que falta', () => {
    const r = range();
    const e = r.e(0);
    r.hold(0, BUTTON.fire, 60);
    expect(r.v.spin[e]).toBe(1);
    r.run(21);
    expect(r.v.spin[e]!).toBeCloseTo(0.5, 2);
    const from = r.log.length;
    r.hold(0, BUTTON.fire, 14);
    expect(shots(r, from)).toBe(0);
    r.hold(0, BUTTON.fire, 2);
    expect(shots(r, from)).toBeGreaterThan(0);
    r.run(43);
    expect(r.v.spin[e]).toBe(0);
  });

  it('mirar gira e mantém girando, sem gastar o pente', () => {
    const r = range();
    const e = r.e(0);
    r.hold(0, BUTTON.ads, 40);
    expect(r.v.spin[e]).toBe(1);
    expect(shots(r)).toBe(0);
    r.hold(0, BUTTON.ads, 200);
    expect(r.v.spin[e]).toBe(1);
    expect(r.v.slotClip[e * WEAPON_SLOT_COUNT]).toBe(BLENDER.clipSize);
    r.hold(0, BUTTON.ads | BUTTON.fire, 1);
    expect(shots(r)).toBe(1);
  });

  it('trocar de arma zera; no superaquecimento ele desce e tem que pegar de novo', () => {
    const r = range();
    const e = r.e(0);
    r.hold(0, BUTTON.fire, 60);
    r.frame(0).weapon = WEAPON_SLOT.secondary;
    r.run(1);
    expect(r.v.spin[e]).toBe(0);
    r.frame(0).weapon = WEAPON_SLOT.primary;
    r.run(40);
    expect(r.v.spin[e]).toBe(0);
    // Até travar, com o gatilho preso: o giro desce na trava.
    r.frame(0).buttons = BUTTON.fire;
    for (let i = 0; i < 900 && r.v.slotClip[e * WEAPON_SLOT_COUNT] !== 0; i++) r.run(1);
    r.run(60);
    expect(r.v.spin[e]).toBe(0);
    const from = r.log.length;
    r.run(Math.ceil(BLENDER.reloadS * 60) - 60 + 20);
    expect(shots(r, from)).toBe(0);
    r.run(20);
    expect(shots(r, from)).toBeGreaterThan(0);
  });
});
