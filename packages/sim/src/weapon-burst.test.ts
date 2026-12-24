import { BUTTON, WEAPON_SLOT_COUNT } from '@boboforces/input';
import { BitReader, BitWriter } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { burstPauseS, WEAPON_CODE, WEAPON_SLOT, weaponDef } from './config/weapons.ts';
import { ENTITY_FLAG } from './entity.ts';
import { only, RANGE_READY, WeaponRange } from './testing/weapon-range.ts';

/** M14 (C): a rajada (a Hiccup): 3 balas por aperto, a pausa, e o que acaba com ela no meio. */

const HICCUP = weaponDef(WEAPON_CODE.burstRifle)!;
const range = (hz = 60, allowed: readonly string[] = ['rifle.burst', 'pistol']): WeaponRange => {
  const r = new WeaponRange({
    allowed,
    bodies: [
      { x: 15, z: 40 },
      { x: 5, z: 5 },
    ],
    hz,
  });
  r.run(Math.ceil((RANGE_READY * hz) / 60));
  return r;
};
/** Os ticks dos tiros do 0. */
const shots = (r: WeaponRange, from = 0): number[] =>
  only(r.log.slice(from), 'shot')
    .filter((s) => s.shooter === r.id(0))
    .map((s) => s.tick);
const gaps = (t: readonly number[]): number[] => t.slice(1).map((v, i) => v - t[i]!);

describe('M14 (C): a rajada', () => {
  it('um toque de 1 tick solta as 3, na cadência de dentro da rajada, e mais nada', () => {
    for (const hz of [30, 60, 120]) {
      const r = range(hz);
      r.hold(0, BUTTON.fire, 1);
      expect(r.v.burstLeft[r.e(0)]).toBe(2);
      r.run(hz);
      const t = shots(r);
      expect(t, `${hz}`).toHaveLength(3);
      expect(t[2]! - t[0]!, `${hz}`).toBeCloseTo((2 * 60 * hz) / HICCUP.burstRpm, 0);
      expect(r.v.burstLeft[r.e(0)]).toBe(0);
      r.sim.dispose();
    }
  });

  it('segurar não repete; a pausa segura o próximo aperto, e o do fim dela fica guardado', () => {
    const r = range();
    r.hold(0, BUTTON.fire, 60);
    expect(shots(r)).toHaveLength(3);
    r.run(30);
    // Apertar logo depois da rajada (longe do fim da pausa) não conta.
    let from = r.log.length;
    r.hold(0, BUTTON.fire, 1);
    r.run(9);
    r.hold(0, BUTTON.fire, 1);
    r.run(60);
    expect(shots(r, from)).toHaveLength(3);
    // Apertar a menos de 0,15 s do fim: sai assim que a pausa acaba, e a média é a da ficha.
    from = r.log.length;
    r.hold(0, BUTTON.fire, 1);
    r.run(19);
    r.hold(0, BUTTON.fire, 1);
    r.run(60);
    const t = shots(r, from);
    expect(t).toHaveLength(6);
    expect(gaps(t)[2]!).toBe(Math.ceil(burstPauseS(HICCUP) * 60 - 1e-6));
    expect(Math.abs(t[3]! - t[0]! - (3 * 60 * 60) / HICCUP.rpm)).toBeLessThanOrEqual(1);
  });

  it('o aperto guardado vence com a pausa: quem saiu correndo não atira sozinho ao parar', () => {
    for (const hz of [30, 60, 120]) {
      const r = range(hz);
      const t = (n: number): number => Math.round((n * hz) / 60);
      r.frame(0).moveY = 127;
      r.hold(0, BUTTON.fire, 1);
      r.run(t(20));
      const from = r.log.length;
      // A pausa acaba a ~25 ticks: o toque fica guardado, e ele já sai correndo.
      r.hold(0, BUTTON.fire, 1);
      expect(r.sim.view().burstLeft[r.e(0)]).toBe(0);
      r.hold(0, BUTTON.sprint, t(180));
      r.run(t(60));
      expect(shots(r, from), `${hz} Hz`).toHaveLength(0);
      // Parado, o próximo aperto vale.
      r.hold(0, BUTTON.fire, 1);
      r.run(t(30));
      expect(shots(r, from), `${hz} Hz`).toHaveLength(3);
    }
  });

  it('a rajada que começou sai inteira com o gatilho solto e correndo', () => {
    const r = range();
    r.frame(0).moveY = 127;
    r.hold(0, BUTTON.fire, 1);
    r.hold(0, BUTTON.sprint, 20);
    expect(shots(r)).toHaveLength(3);
  });

  it('pente com menos de 3: sai o que tem, recarrega, e a próxima é inteira', () => {
    const r = range();
    const k = r.e(0) * WEAPON_SLOT_COUNT;
    r.v.slotClip[k] = 2;
    r.hold(0, BUTTON.fire, 1);
    expect(r.v.burstLeft[r.e(0)]).toBe(1);
    r.run(30);
    expect(shots(r)).toHaveLength(2);
    expect(r.v.flags[r.e(0)]! & ENTITY_FLAG.reloading).not.toBe(0);
    r.run(Math.ceil(HICCUP.reloadS * 60));
    expect(r.v.slotClip[k]).toBe(HICCUP.clipSize);
    // A recarga não solta bala sozinha.
    expect(shots(r)).toHaveLength(2);
    r.hold(0, BUTTON.fire, 1);
    r.run(20);
    expect(shots(r)).toHaveLength(5);
  });

  it('trocar de arma ou morrer no meio acaba com ela, e voltar não solta o resto', () => {
    const r = range();
    const e = r.e(0);
    r.hold(0, BUTTON.fire, 2);
    r.frame(0).weapon = WEAPON_SLOT.secondary;
    r.run(1);
    expect(r.v.burstLeft[e]).toBe(0);
    r.run(40);
    r.frame(0).weapon = WEAPON_SLOT.primary;
    r.run(60);
    expect(shots(r)).toHaveLength(1);
    r.hold(0, BUTTON.fire, 1);
    r.v.position[e * 3 + 1] = -100;
    r.run(2);
    expect(r.v.flags[e]! & ENTITY_FLAG.dead).not.toBe(0);
    expect(r.v.burstLeft[e]).toBe(0);
    const from = r.log.length;
    r.run(400);
    expect(r.v.flags[e]! & ENTITY_FLAG.dead).toBe(0);
    expect(shots(r, from)).toHaveLength(0);
  });

  it('a granada rápida no meio corta a rajada', () => {
    const r = range(60, ['rifle.burst', 'grenade']);
    r.hold(0, BUTTON.fire, 1);
    r.hold(0, BUTTON.grenade, 10);
    r.run(60);
    expect(shots(r)).toHaveLength(1);
  });

  it('o snapshot no meio da rajada continua igual, e parada ela não pesa no hash', () => {
    const a = range();
    const b = range();
    a.hold(0, BUTTON.fire, 2);
    const w = new BitWriter(512 * 1024);
    a.sim.writeSnapshot(w);
    b.sim.readSnapshot(new BitReader(w.bytes()));
    expect(b.sim.stateHash()).toBe(a.sim.stateHash());
    a.run(40);
    b.run(40);
    expect(b.sim.stateHash()).toBe(a.sim.stateHash());
    expect(shots(b)).toHaveLength(2);
  });
});
