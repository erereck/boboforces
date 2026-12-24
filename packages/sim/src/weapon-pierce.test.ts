import { BUTTON } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE, weaponDef } from './config/weapons.ts';
import type { SimEvent } from './events.ts';
import { only, RANGE_READY, WeaponRange, type RangeOptions } from './testing/weapon-range.ts';

/** M14 (C): atravessar (a Kettle): todo mundo na linha, uma vez cada, até o bloco. */

const KETTLE = weaponDef(WEAPON_CODE.chargeSniper)!;

function line(o: Partial<RangeOptions> = {}): WeaponRange {
  const r = new WeaponRange({
    allowed: ['sniper.charge'],
    bodies: [
      { x: 15, z: 50 },
      { x: 15, z: 44 },
      { x: 15, z: 38 },
      { x: 15, z: 32 },
      { x: 15, z: 26 },
    ],
    recipe: { players: { hp: 1000 } },
    ...o,
  });
  r.run(RANGE_READY);
  r.look(0, 0, -0.03);
  return r;
}

/** Um tiro com a carga cheia. */
function full(r: WeaponRange): SimEvent[] {
  r.hold(0, BUTTON.fire, 45);
  return r.run(1);
}

describe('M14 (C): atravessar', () => {
  it('acerta os 4 da fila, uma vez cada, na ordem do caminho e com o dano cheio', () => {
    const r = line();
    const hits = only(full(r), 'hit');
    expect(hits.map((h) => h.target)).toEqual([1, 2, 3, 4].map((i) => r.id(i)));
    for (const h of hits) expect(h.damage).toBeGreaterThan(KETTLE.damage * 0.7);
    const z = hits.map((h) => h.z);
    expect([...z].sort((a, b) => b - a)).toEqual(z);
  });

  it('para no bloco: quem está atrás da parede não leva, e a linha do tiro vai até ela', () => {
    const r = line({ build: (box) => box(10, 0.5, 34.5, 20, 4, 35) });
    const ev = full(r);
    expect(only(ev, 'hit').map((h) => h.target)).toEqual([r.id(1), r.id(2)]);
    expect(only(ev, 'shot')[0]!.distance).toBeCloseTo(15, 0);
    expect(only(ev, 'impact')).toHaveLength(1);
  });

  it('o aliado no meio não leva nem segura a bala (sem fogo amigo); com ele, leva', () => {
    const bodies = [
      { x: 15, z: 50 },
      { x: 15, z: 38 },
      { x: 15, z: 44, team: 0 },
      { x: 15, z: 32 },
    ];
    const r = line({ bodies });
    expect(only(full(r), 'hit').map((h) => h.target)).toEqual([r.id(1), r.id(3)]);
    const friendly = line({
      bodies,
      recipe: { players: { hp: 1000 }, weapons: { allowed: ['sniper.charge'], friendlyFire: 1 } },
    });
    expect(only(full(friendly), 'hit').map((h) => h.target)).toEqual([2, 1, 3].map((i) => friendly.id(i)));
  });

  it('um tiro, quatro abates: contam os quatro', () => {
    const r = line({ recipe: { players: { hp: 60 } } });
    const kills = only(full(r), 'kill');
    expect(kills).toHaveLength(4);
    expect(kills.every((k) => k.killer === r.id(0) && k.weapon === KETTLE.code)).toBe(true);
    expect(r.v.kills[r.e(0)]).toBe(4);
  });

  it('com o Ricochete, atravessa, quica uma vez e não acerta ninguém duas vezes', () => {
    const r = line({
      build: (box) => box(0, 0.5, 19, 30, 6, 20),
      recipe: { players: { hp: 1000 }, modifiers: ['ricochet'] },
    });
    r.look(0, 0, 0);
    const ev = full(r);
    expect(only(ev, 'ricochet')).toHaveLength(1);
    const targets = only(ev, 'hit').map((h) => h.target);
    expect(new Set(targets).size).toBe(targets.length);
    expect(targets).toHaveLength(4);
  });
});
