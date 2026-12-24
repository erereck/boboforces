import { BUTTON } from '@boboforces/input';
import { BitReader, BitWriter } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE, WEAPON_SLOT, weaponDef } from './config/weapons.ts';
import { ENTITY_FLAG } from './entity.ts';
import { BOOMERANG } from './systems/projectile-acts.ts';
import { only, RANGE_READY, WeaponRange, type RangeOptions } from './testing/weapon-range.ts';
import { PROJECTILE_STATE } from './view.ts';

/** M14 (C): o bumerangue (o Comeback): vai, atravessa, volta para a mão, e sem ele não há golpe. */

const BACK = weaponDef(WEAPON_CODE.boomerang)!;

function range(o: Partial<RangeOptions> & { d?: number } = {}): WeaponRange {
  const { d = 6, ...rest } = o;
  const r = new WeaponRange({
    allowed: ['knife.boomerang'],
    bodies: [
      { x: 15, z: 40 },
      { x: 15, z: 40 - d },
    ],
    ...rest,
    recipe: { players: { hp: 1000 }, ...rest.recipe },
  });
  r.run(Math.ceil((RANGE_READY * (o.hz ?? 60)) / 60));
  r.look(0, 0, -0.02);
  return r;
}
const out = (r: WeaponRange, i = 0): number => r.v.weaponAway[r.e(i)]!;
function live(r: WeaponRange): number {
  const p = r.v.projectiles;
  for (let i = 0; i < p.count; i++) if (p.alive[i] === 1) return i;
  return -1;
}
const z = (r: WeaponRange, p: number): number => r.v.projectiles.position[p * 3 + 2]!;
const actions = (r: WeaponRange): string[] => only(r.log, 'projectile').map((ev) => ev.action);
/** Espera ele voltar para a mão; devolve os ticks. */
function wait(r: WeaponRange, max = 600): number {
  for (let i = 0; i < max; i++) {
    if (out(r) === 0) return i;
    r.run(1);
  }
  return -1;
}

describe('M14 (C): o bumerangue', () => {
  it('não fere quem está encostado do outro lado de uma cerca fina; sem ela, fere', () => {
    for (const fence of [true, false]) {
      for (const gap of [0.31, 0.4, 0.5]) {
        const r = range({
          bodies: [
            { x: 15, z: 40 },
            { x: 15, z: 35.22 - gap },
          ],
          build: (box) => fence && box(10, 0.5, 35, 20, 4, 35.5, 'fence'),
        });
        r.look(0, 0, 0);
        r.hold(0, BUTTON.fire, 1);
        wait(r);
        const hits = only(r.log, 'hit').length;
        if (fence) expect(hits, `${gap} m`).toBe(0);
        else expect(hits, `${gap} m`).toBeGreaterThan(0);
      }
    }
  });

  it('quem jogou mudou de time (o Infection): o bumerangue some sem ferir os ex-colegas', () => {
    const r = range({
      bodies: [
        { x: 15, z: 40 },
        { x: 5, z: 5 },
        { x: 15, z: 34, team: 0 },
      ],
    });
    r.look(0, 0, 0);
    r.hold(0, BUTTON.fire, 1);
    r.run(2);
    expect(live(r)).toBeGreaterThanOrEqual(0);
    r.v.team[r.e(0)] = 1;
    r.run(1);
    expect(live(r)).toBe(-1);
    expect(out(r)).toBe(0);
    r.run(60);
    expect(only(r.log, 'hit')).toHaveLength(0);
  });

  it('vai até o alcance, atravessa e volta: 60 na ida e 60 na volta em cada um; em qualquer passo', () => {
    for (const hz of [30, 60, 120]) {
      const r = range({
        hz,
        bodies: [
          { x: 15, z: 40 },
          { x: 15, z: 34 },
          { x: 15, z: 30 },
        ],
      });
      r.hold(0, BUTTON.fire, 1);
      expect(out(r)).toBe(1);
      const p = live(r);
      let far = 40;
      let ticks = 1;
      while (out(r) === 1 && ticks < hz * 4) {
        r.run(1);
        ticks++;
        if (live(r) === p) far = Math.min(far, z(r, p));
      }
      expect(40 - far, `${hz}`).toBeCloseTo(BACK.rangeM, 0);
      // Uns 1,3 s de ida e volta.
      expect(ticks / hz, `${hz}`).toBeGreaterThan(1);
      expect(ticks / hz, `${hz}`).toBeLessThan(1.4);
      const hits = only(r.log, 'hit');
      expect(
        hits.map((h) => h.target),
        `${hz}`,
      ).toEqual([1, 2, 2, 1].map((i) => r.id(i)));
      expect(hits.every((h) => h.damage === BACK.damage)).toBe(true);
      // Só o evento de lançamento, nenhum golpe.
      expect(actions(r)).toEqual(['launch']);
      expect(only(r.log, 'melee')).toHaveLength(0);
      r.sim.dispose();
    }
  });

  it('fora da mão não há golpe, nem de perto; na mão de novo, sai o próximo', () => {
    const r = range({ d: 1 });
    r.frame(0).buttons = BUTTON.fire;
    r.run(30);
    expect(actions(r)).toEqual(['launch']);
    expect(only(r.log, 'melee')).toHaveLength(0);
    r.run(90);
    // Com o gatilho preso, ele joga de novo assim que pega.
    expect(actions(r)).toEqual(['launch', 'launch']);
  });

  it('volta para onde a mão está agora: andou, pulou, foi para trás de uma parede', () => {
    const r = range({ d: 30, build: (box) => box(17, 0.5, 30, 18, 6, 45) });
    r.hold(0, BUTTON.fire, 1);
    r.run(20);
    r.place(0, 20, 0.5, 38);
    expect(wait(r)).toBeGreaterThan(5);
    // Voltou por dentro da parede, sem bater nela.
    expect(actions(r)).toEqual(['launch']);
    expect(live(r)).toBe(-1);
  });

  it('no bloco quica fraco (um bounce), cai, e volta sozinho', () => {
    const r = range({ d: 30, build: (box) => box(10, 0.5, 33, 20, 6, 34) });
    r.hold(0, BUTTON.fire, 1);
    const p = live(r);
    let resting = 0;
    let low = 9;
    for (let i = 0; i < 300 && out(r) === 1; i++) {
      r.run(1);
      if (live(r) !== p) break;
      if (r.v.projectiles.state[p] === PROJECTILE_STATE.resting) {
        resting++;
        low = Math.min(low, r.v.projectiles.position[p * 3 + 1]!);
      }
      expect(z(r, p)).toBeGreaterThan(34);
    }
    expect(actions(r)).toEqual(['launch', 'bounce']);
    expect(Math.abs(resting - BOOMERANG.restS * 60)).toBeLessThanOrEqual(1);
    expect(low).toBeLessThan(1);
    expect(out(r)).toBe(0);
  });

  it('a parede entre os dois protege: na volta por dentro dela também', () => {
    // O alvo do outro lado da parede; quem jogou dá a volta enquanto o bumerangue está no ar.
    const r = range({ d: 4, build: (box) => box(10, 0.5, 37.5, 20, 6, 38) });
    r.hold(0, BUTTON.fire, 1);
    expect(wait(r)).toBeGreaterThan(0);
    expect(only(r.log, 'hit')).toHaveLength(0);
  });

  it('morrer com ele no ar: a ida termina, some, e a vida nova começa com ele na mão', () => {
    const r = range({ d: 11 });
    r.hold(0, BUTTON.fire, 1);
    r.run(4);
    r.place(0, 15, -100, 40);
    r.run(2);
    expect(r.v.flags[r.e(0)]! & ENTITY_FLAG.dead).not.toBe(0);
    r.run(100);
    // Só a ida acertou.
    expect(only(r.log, 'hit').filter((h) => h.target === r.id(1))).toHaveLength(1);
    expect(live(r)).toBe(-1);
    for (let i = 0; i < 600 && (r.v.flags[r.e(0)]! & ENTITY_FLAG.dead) !== 0; i++) r.run(1);
    expect(out(r)).toBe(0);
    r.run(100);
    r.hold(0, BUTTON.fire, 1);
    expect(actions(r)).toEqual(['launch', 'launch']);
  });

  it('trocar de arma com ele no ar: volta para a mão mesmo assim', () => {
    const r = range({ allowed: ['pistol', 'knife.boomerang'], d: 30 });
    r.frame(0).weapon = WEAPON_SLOT.melee;
    r.run(40);
    r.hold(0, BUTTON.fire, 1);
    r.frame(0).weapon = WEAPON_SLOT.secondary;
    r.run(1);
    expect(out(r)).toBe(1);
    expect(wait(r)).toBeGreaterThan(10);
    r.frame(0).weapon = WEAPON_SLOT.melee;
    r.run(40);
    r.hold(0, BUTTON.fire, 1);
    expect(actions(r)).toEqual(['launch', 'launch']);
  });

  it('não fere o aliado, e quem foge dele ainda o pega (no máximo em backMaxS)', () => {
    const r = range({
      bodies: [
        { x: 15, z: 40 },
        { x: 5, z: 5 },
        { x: 15, z: 35, team: 0 },
      ],
    });
    r.hold(0, BUTTON.fire, 1);
    for (let i = 0; i < 400 && out(r) === 1; i++) {
      // Foge a 22 m/s para o lado (o bumerangue não alcança).
      const [x, y, zz] = r.pos(0);
      r.place(0, x > 28 ? 2 : x + 0.36, y, zz);
      r.run(1);
    }
    expect(out(r)).toBe(0);
    expect(only(r.log, 'hit')).toHaveLength(0);
  });

  it('o snapshot com ele voltando continua igual (quem já levou não leva de novo)', () => {
    const a = range({ d: 11 });
    const b = range({ d: 11 });
    a.hold(0, BUTTON.fire, 1);
    a.run(44);
    const w = new BitWriter(512 * 1024);
    a.sim.writeSnapshot(w);
    b.sim.readSnapshot(new BitReader(w.bytes()));
    expect(out(b)).toBe(1);
    expect(b.sim.stateHash()).toBe(a.sim.stateHash());
    const seen = only(a.log, 'hit').length;
    a.run(80);
    b.run(80);
    expect(only(a.log, 'hit')).toHaveLength(2);
    expect(only(b.log, 'hit')).toHaveLength(2 - seen);
    expect(b.sim.stateHash()).toBe(a.sim.stateHash());
  });
});
