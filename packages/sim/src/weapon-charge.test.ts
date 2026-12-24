import { BUTTON, WEAPON_SLOT_COUNT, type InputFrame } from '@boboforces/input';
import { BitReader, BitWriter } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE, WEAPON_SLOT, weaponDef } from './config/weapons.ts';
import { ENTITY_FLAG } from './entity.ts';
import type { SimEvent } from './events.ts';
import { chargeDamage } from './systems/weapon-acts.ts';
import { only, RANGE_READY, WeaponRange } from './testing/weapon-range.ts';

/** M14 (C): a carga (a Kettle): segura para ferver, solta para atirar. */

const KETTLE = weaponDef(WEAPON_CODE.chargeSniper)!;
const range = (hz = 60, allowed: readonly string[] = ['sniper.charge', 'pistol']): WeaponRange => {
  const r = new WeaponRange({
    allowed,
    bodies: [
      { x: 15, z: 40 },
      { x: 15, z: 20 },
    ],
    hz,
    recipe: { players: { hp: 1000 } },
  });
  r.run(Math.ceil((RANGE_READY * hz) / 60));
  r.aimAt(0, 1);
  return r;
};
const damage = (r: WeaponRange, from = 0): number[] => only(r.log.slice(from), 'hit').map((h) => h.damage);

describe('M14 (C): a carga', () => {
  it('segurando não atira; solta, o dano é o da carga, de chargeMinDamage a damage, em qualquer passo', () => {
    for (const hz of [30, 60, 120]) {
      const full = Math.round(KETTLE.chargeS * hz);
      for (const part of [0.25, 0.5, 1, 3]) {
        const r = range(hz);
        const n = Math.round(full * part);
        r.hold(0, BUTTON.fire, n);
        expect(only(r.log, 'shot'), `${hz} ${part}`).toHaveLength(0);
        expect(r.v.charge[r.e(0)]!, `${hz} ${part}`).toBeCloseTo(Math.min(1, n / full), 3);
        r.run(1);
        expect(only(r.log, 'shot'), `${hz} ${part}`).toHaveLength(1);
        expect(damage(r)[0]!, `${hz} ${part}`).toBeCloseTo(chargeDamage(KETTLE, Math.min(1, n / full)), 1);
        expect(r.v.charge[r.e(0)]).toBe(0);
        r.sim.dispose();
      }
    }
    expect([chargeDamage(KETTLE, 0), chargeDamage(KETTLE, 1)]).toEqual([KETTLE.chargeMinDamage, KETTLE.damage]);
  });

  it('cheia, espera sem limite; um toque sai fraco', () => {
    const r = range();
    r.hold(0, BUTTON.fire, 600);
    expect(r.v.charge[r.e(0)]).toBe(1);
    r.run(1);
    expect(damage(r)).toEqual([KETTLE.damage]);
    r.run(70);
    r.hold(0, BUTTON.fire, 1);
    r.run(1);
    expect(damage(r)[1]!).toBeLessThan(KETTLE.chargeMinDamage + 3);
  });

  it('na cabeça, o multiplicador vale sobre a carga', () => {
    const r = range();
    r.aimAt(0, 1, true);
    r.hold(0, BUTTON.fire, 60);
    r.run(1);
    expect(damage(r)).toEqual([KETTLE.damage * KETTLE.headMultiplier]);
  });

  it('trocar de arma, recarregar e morrer cancelam sem atirar', () => {
    const r = range();
    const e = r.e(0);
    r.hold(0, BUTTON.fire, 30);
    r.frame(0).buttons = BUTTON.fire;
    r.frame(0).weapon = WEAPON_SLOT.secondary;
    r.run(1);
    expect(r.v.charge[e]).toBe(0);
    r.frame(0).buttons = 0;
    r.run(40);
    r.frame(0).weapon = WEAPON_SLOT.primary;
    r.run(60);
    expect(only(r.log, 'shot')).toHaveLength(0);
    // Recarregar (falta 1 no pente).
    r.v.slotClip[e * WEAPON_SLOT_COUNT] = 3;
    r.frame(0).buttons = BUTTON.fire;
    r.run(20);
    expect(r.v.charge[e]!).toBeGreaterThan(0.3);
    r.frame(0).buttons = BUTTON.fire | BUTTON.reload;
    r.run(1);
    expect(r.v.charge[e]).toBe(0);
    expect(r.v.flags[e]! & ENTITY_FLAG.reloading).not.toBe(0);
    r.frame(0).buttons = 0;
    r.run(Math.ceil(KETTLE.reloadS * 60) + 2);
    expect(r.v.slotClip[e * WEAPON_SLOT_COUNT]).toBe(4);
    expect(only(r.log, 'shot')).toHaveLength(0);
    // Morrer.
    r.hold(0, BUTTON.fire, 30);
    r.frame(0).buttons = BUTTON.fire;
    r.v.position[e * 3 + 1] = -100;
    r.run(2);
    expect(r.v.charge[e]).toBe(0);
    r.frame(0).buttons = 0;
    r.run(400);
    expect(only(r.log, 'shot')).toHaveLength(0);
  });

  it('o gatilho que já vinha apertado da outra arma não ferve; um aperto novo, sim', () => {
    const r = range(60, ['sniper.charge', 'pistol.auto']);
    const e = r.e(0);
    r.frame(0).weapon = WEAPON_SLOT.secondary;
    r.run(40);
    r.frame(0).buttons = BUTTON.fire;
    r.run(20);
    r.frame(0).weapon = WEAPON_SLOT.primary;
    r.run(80);
    expect(r.v.weapon[e]).toBe(WEAPON_CODE.chargeSniper);
    expect(r.v.charge[e]).toBe(0);
    const from = r.log.length;
    r.frame(0).buttons = 0;
    r.run(5);
    expect(only(r.log.slice(from), 'shot')).toHaveLength(0);
    r.hold(0, BUTTON.fire, 20);
    expect(r.v.charge[e]!).toBeGreaterThan(0.2);
  });

  it('soltar com o Recarregar apertado apaga o fogo: nem tiro nem recarga, e o dedo ainda apertado não reacende', () => {
    for (const clip of [2, 4]) {
      const r = range();
      const e = r.e(0);
      r.v.slotClip[e * WEAPON_SLOT_COUNT] = clip;
      r.hold(0, BUTTON.fire, 60);
      expect(r.v.charge[e]).toBe(1);
      // Mais de um tick: no online, o quadro repete enquanto o snapshot não confirma.
      r.hold(0, BUTTON.reload, 6);
      expect(r.v.charge[e]).toBe(0);
      r.run(60);
      expect(only(r.log, 'shot')).toHaveLength(0);
      expect(only(r.log, 'weapon').map((w) => w.action)).not.toContain('reloadStart');
      expect(r.v.slotClip[e * WEAPON_SLOT_COUNT]).toBe(clip);
    }
  });

  it('o botão zerado pelo jogo não é soltar: sem entrada (o bot congelado, quem saiu), a carga e a rajada somem', () => {
    for (const id of ['sniper.charge', 'rifle.burst']) {
      const r = range(60, [id, 'pistol']);
      r.hold(0, BUTTON.fire, id === 'rifle.burst' ? 2 : 40);
      const from = r.log.length;
      const inputs: (InputFrame | null)[] = r.f.slice();
      inputs[0] = null;
      for (let t = 0; t < 30; t++) r.sim.step(inputs);
      const out: SimEvent[] = [];
      r.sim.drainEvents(out);
      expect(only(out, 'shot'), id).toHaveLength(0);
      r.run(30);
      expect(only(r.log.slice(from), 'shot'), id).toHaveLength(0);
    }
  });

  it('com a granada cozinhando no arremesso rápido a carga some, e o cozimento não vira carga', () => {
    const r = range(60, ['sniper.charge', 'grenade']);
    const e = r.e(0);
    r.hold(0, BUTTON.fire, 30);
    r.hold(0, BUTTON.fire | BUTTON.grenade, 10);
    expect(r.v.charge[e]).toBe(0);
    expect(r.v.cookTicks[e]!).toBeGreaterThan(0);
    r.run(30);
    expect(only(r.log, 'shot')).toHaveLength(0);
  });

  it('segurar durante a cadência começa a ferver quando ela acaba; pente vazio não ferve', () => {
    const r = range();
    const e = r.e(0);
    r.hold(0, BUTTON.fire, 10);
    r.run(1);
    r.hold(0, BUTTON.fire, 30);
    expect(r.v.charge[e]).toBe(0);
    r.hold(0, BUTTON.fire, 45);
    expect(r.v.charge[e]!).toBeGreaterThan(0.2);
    r.run(1);
    expect(only(r.log, 'shot')).toHaveLength(2);
    r.v.slotClip[e * WEAPON_SLOT_COUNT] = 0;
    r.v.slotReserve[e * WEAPON_SLOT_COUNT] = 0;
    r.run(80);
    const events = r.hold(0, BUTTON.fire, 40);
    expect(r.v.charge[e]).toBe(0);
    expect(only(events, 'weapon').map((w) => w.action)).toEqual(['empty']);
  });

  it('o snapshot no meio da fervura continua igual', () => {
    const a = range();
    const b = range();
    const idle = a.sim.stateHash();
    expect(b.sim.stateHash()).toBe(idle);
    a.hold(0, BUTTON.fire, 25);
    const w = new BitWriter(512 * 1024);
    a.sim.writeSnapshot(w);
    b.sim.readSnapshot(new BitReader(w.bytes()));
    b.frame(0).yaw = a.frame(0).yaw;
    b.frame(0).pitch = a.frame(0).pitch;
    a.run(3);
    b.run(3);
    expect(damage(b)).toEqual(damage(a));
    expect(b.sim.stateHash()).toBe(a.sim.stateHash());
  });
});
