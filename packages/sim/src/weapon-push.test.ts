import { BUTTON } from '@boboforces/input';
import { BitReader, BitWriter } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { METRICS } from './config/metrics.ts';
import { WEAPON_CODE, weaponDef } from './config/weapons.ts';
import { ENTITY_FLAG, NULL_ENTITY } from './entity.ts';
import { PUSH } from './systems/knockback.ts';
import { only, RANGE_READY, WeaponRange, type RangeOptions } from './testing/weapon-range.ts';

/**
 * M14 (C): o empurrão (o canhão de ar e a marreta): sempre o mesmo tanto na mesma distância, nunca dentro de um bloco, e a
 * queda de quem foi empurrado é de quem empurrou.
 */

const AIR = weaponDef(WEAPON_CODE.airCannon)!;
const HAMMER = weaponDef(WEAPON_CODE.hammer)!;

function range(o: Partial<RangeOptions> & { d?: number } = {}): WeaponRange {
  const { d = 3, ...rest } = o;
  const r = new WeaponRange({
    allowed: ['shotgun.air'],
    bodies: [
      { x: 15, z: 40 },
      { x: 15, z: 40 - d },
    ],
    ...rest,
    recipe: { players: { hp: 1000 }, ...rest.recipe },
  });
  r.run(Math.ceil((RANGE_READY * (o.hz ?? 60)) / 60));
  r.aimAt(0, 1);
  return r;
}
const plane = (v: readonly [number, number, number]): number => Math.hypot(v[0], v[2]);

describe('M14 (C): o canhão de ar em quem leva', () => {
  it('cai em linha reta com a distância até 0 no alcance, igual em qualquer passo', () => {
    for (const hz of [30, 60, 120]) {
      for (const d of [1, 3, 5, 8]) {
        const r = range({ d, hz });
        r.hold(0, BUTTON.fire, 1);
        const v = r.vel(1);
        const speed = AIR.knockbackMps * (1 - (d - 0.3) / AIR.rangeM);
        // O ponto do corpo mais perto da mira fica um pouco abaixo do olho: a folga é a dessa inclinação.
        expect(Math.hypot(...v) / speed, `${hz} Hz, ${d} m`).toBeGreaterThan(0.93);
        expect(Math.hypot(...v) / speed, `${hz} Hz, ${d} m`).toBeLessThan(1.05);
        expect(v[2]).toBeLessThan(0);
        expect(Math.abs(v[0])).toBeLessThan(0.05);
      }
    }
    // Além do alcance, nada.
    const far = range({ d: 10.5 });
    far.hold(0, BUTTON.fire, 1);
    expect(plane(far.vel(1))).toBe(0);
  });

  it('de perto, quem corre para cima do canhão voa o mesmo que quem estava parado; de longe, só freia', () => {
    const run = (move: boolean, d: number): number => {
      const r = range({ d: 9 });
      if (move) r.frame(1).moveY = 127;
      r.run(10);
      // Os dois param no mesmo lugar: só a velocidade é outra.
      const e3 = r.e(1) * 3;
      const vz = r.vel(1)[2];
      r.place(1, 15, 0.5, 40 - d);
      r.aimAt(0, 1);
      r.v.velocity[e3 + 2] = vz;
      r.frame(1).moveY = 0;
      r.hold(0, BUTTON.fire, 1);
      return r.vel(1)[2];
    };
    expect(run(true, 1)).toBeCloseTo(run(false, 1), 0);
    // A 7 m o sopro é um terço: a corrida (4,8 m/s) perde força, mas ele não voa para trás como o parado.
    expect(run(false, 7)).toBeLessThan(-3);
    expect(run(true, 7) - run(false, 7)).toBeGreaterThan(1.5);
  });

  it('não pega aliado sem fogo amigo, nem quem está atrás da parede ou fora do cone, nem o protegido', () => {
    const bodies = [
      { x: 15, z: 40 },
      { x: 5, z: 5 },
      { x: 15, z: 37, team: 0 },
    ];
    const ally = range({ bodies });
    ally.look(0, 0, 0);
    ally.hold(0, BUTTON.fire, 1);
    expect(plane(ally.vel(2))).toBe(0);
    const friendly = range({ bodies, recipe: { weapons: { allowed: ['shotgun.air'], friendlyFire: 1 } } });
    friendly.look(0, 0, 0);
    friendly.hold(0, BUTTON.fire, 1);
    expect(plane(friendly.vel(2))).toBeGreaterThan(4);

    const wall = range({ build: (box) => box(10, 0.5, 38, 20, 4, 38.5) });
    wall.look(0, 0, 0);
    wall.hold(0, BUTTON.fire, 1);
    expect(plane(wall.vel(1))).toBe(0);

    const aside = range();
    aside.look(0, 0.7, 0);
    aside.hold(0, BUTTON.fire, 1);
    expect(plane(aside.vel(1))).toBe(0);
  });

  it('nem quem está nas costas, colado', () => {
    const r = range();
    for (const dz of [0.1, 0.25, 0.5]) {
      r.place(0, 15, 0.5, 40);
      r.place(1, 15, 0.5, 40 + dz);
      r.v.slotClip[r.e(0) * 4] = 4;
      r.look(0, 0, 0);
      r.hold(0, BUTTON.fire, 1);
      expect(plane(r.vel(1)), `${dz} m atrás`).toBe(0);
      r.run(60);
    }
    // Colado na frente, leva inteiro.
    r.place(0, 15, 0.5, 40);
    r.place(1, 15, 0.5, 39.8);
    r.v.slotClip[r.e(0) * 4] = 4;
    r.hold(0, BUTTON.fire, 1);
    expect(plane(r.vel(1))).toBeGreaterThan(10);
  });

  it('a ponta do sopro não tira ninguém do chão nem freia quem cai; o sopro médio freia na proporção', () => {
    const tip = range({ d: 9.6 });
    tip.hold(0, BUTTON.fire, 1);
    expect(tip.vel(1)).toEqual([0, 0, 0]);
    expect(tip.v.flags[tip.e(1)]! & ENTITY_FLAG.onGround).not.toBe(0);
    const fall = (d: number): number => {
      const r = range({ d });
      r.place(1, 15, 1.5, 40 - d);
      r.v.velocity[r.e(1) * 3 + 1] = -15;
      r.v.flags[r.e(1)] = r.v.flags[r.e(1)]! & ~ENTITY_FLAG.onGround;
      r.lookAt(0, 15, 2.3, 40 - d);
      r.hold(0, BUTTON.fire, 1);
      return r.vel(1)[1];
    };
    expect(fall(9.6)).toBeLessThan(-15);
    // A meio caminho sobra metade da queda; colado, nada.
    expect(fall(5.3)).toBeGreaterThan(-8);
    expect(fall(5.3)).toBeLessThan(-3);
    expect(fall(1)).toBeGreaterThan(2);
  });

  it('contra a parede para nela; no teto baixo não sobe; ninguém entra no bloco', () => {
    const wall = range({ build: (box) => box(10, 0.5, 34, 20, 4, 35) });
    wall.hold(0, BUTTON.fire, 1);
    wall.run(60, () => expect(wall.inBlock(1)).toBe(false));
    expect(wall.pos(1)[2]).toBeCloseTo(35.3, 2);
    expect(wall.vel(1)[2]).toBeCloseTo(0, 5);

    // Um teto a 2 m do chão (a caixa em pé tem 1,8): bate, para de subir e segue para trás.
    const roof = range({ d: 1.5, build: (box) => box(5, 2.5, 20, 25, 3, 45) });
    roof.hold(0, BUTTON.fire, 1);
    let top = 0;
    roof.run(60, () => {
      top = Math.max(top, roof.pos(1)[1]);
      expect(roof.inBlock(1)).toBe(false);
    });
    expect(top).toBeCloseTo(2.5 - METRICS.aabbHeight, 2);
    expect(roof.pos(1)[2]).toBeLessThan(36.5);
  });

  it('na escada, no canto e em todos os rumos: nunca dentro de um bloco, nunca abaixo do chão', () => {
    const r = range({
      build: (box) => {
        // Uma escada de meio bloco subindo para -Z, uma parede do lado e um pilar.
        for (let i = 0; i < 6; i++) box(12, 0.5, 34 - i, 18, 1 + i * 0.5, 35 - i);
        box(18, 0.5, 20, 19, 6, 45);
        box(13, 0.5, 37, 13.5, 4, 37.5);
      },
    });
    let climbed = 0;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const d = 0.8 + (i % 4) * 0.5;
      r.place(1, 15.5, 0.5, 37);
      r.place(0, Math.min(17.6, 15.5 + Math.sin(a) * d), 0.5, 37 + Math.cos(a) * d);
      r.v.slotClip[r.e(0) * 4] = 4;
      if (r.inBlock(0)) continue;
      r.aimAt(0, 1);
      r.hold(0, BUTTON.fire, 1);
      r.run(50, () => {
        for (const b of [0, 1]) {
          expect(r.inBlock(b), `${i}`).toBe(false);
          expect(r.pos(b)[1]).toBeGreaterThanOrEqual(0.499);
        }
      });
      climbed = Math.max(climbed, r.pos(1)[1]);
    }
    // Alguém foi parar em cima da escada.
    expect(climbed).toBeGreaterThan(0.9);
  });

  it('na água (uma laje sem colisão) voa igual ao seco', () => {
    const go = (wet: boolean): number => {
      const r = range({ build: (box) => wet && box(10, 0.5, 20, 20, 1, 45, 'water') });
      r.hold(0, BUTTON.fire, 1);
      r.run(80);
      return r.pos(1)[2];
    };
    expect(go(true)).toBe(go(false));
  });

  it('dois canhões juntos não passam do teto', () => {
    const r = range({
      d: 1,
      bodies: [
        { x: 15, z: 40 },
        { x: 15, z: 39 },
        { x: 15.4, z: 40, team: 0 },
        { x: 14.6, z: 40, team: 0 },
      ],
    });
    for (const i of [0, 2, 3]) {
      r.aimAt(i, 1);
      r.frame(i).buttons = BUTTON.fire;
    }
    r.run(1);
    expect(plane(r.vel(1))).toBeLessThanOrEqual(PUSH.maxPlaneMps + 1e-6);
    expect(r.vel(1)[1]).toBeLessThanOrEqual(PUSH.maxUpMps + 1e-6);
  });
});

describe('M14 (C): o coice em quem atira', () => {
  it('no chão, para baixo: um salto de 2 m, mais alto que o pulo; em pé, um passo para trás', () => {
    const r = range();
    r.look(0, 0, -1.55);
    r.hold(0, BUTTON.fire, 1);
    let top = 0;
    r.run(90, () => (top = Math.max(top, r.pos(0)[1] - 0.5)));
    expect(top).toBeGreaterThan(1.8);
    expect(top).toBeLessThan(2.3);
    const back = range({ d: 9 });
    back.look(0, 0, 0);
    back.hold(0, BUTTON.fire, 1);
    back.run(60);
    expect(back.pos(0)[2] - 40).toBeGreaterThan(1.5);
    expect(back.pos(0)[2] - 40).toBeLessThan(3);
  });

  it('um salto por voo: o 2º tiro no ar não sobe mais, e pousar libera', () => {
    const r = range();
    r.look(0, 0, -1.55);
    let top = 0;
    r.frame(0).buttons = 0;
    for (let i = 0; i < 240; i++) {
      r.frame(0).buttons = i % 2 === 0 ? BUTTON.fire : 0;
      r.v.slotClip[r.e(0) * 4] = 4;
      r.run(1);
      top = Math.max(top, r.pos(0)[1] - 0.5);
    }
    expect(top).toBeLessThan(2.3);
    expect(only(r.log, 'shot').length).toBeGreaterThanOrEqual(4);
    // Com o pulo junto (o truque do foguete) sobe mais, até o teto, e volta para o chão.
    r.frame(0).buttons = 0;
    r.run(80);
    expect(r.v.flags[r.e(0)]! & ENTITY_FLAG.onGround).not.toBe(0);
    r.hold(0, BUTTON.jump, 1);
    r.run(2);
    r.hold(0, BUTTON.fire, 1);
    top = 0;
    r.run(80, () => (top = Math.max(top, r.pos(0)[1] - 0.5)));
    expect(top).toBeGreaterThan(2.2);
    expect(top).toBeLessThanOrEqual(PUSH.maxRiseM + 1e-6);
  });

  it('o teto é de altura: 2,25 m do último chão, com qualquer gravidade, pulo e momento; e no Arcade também', () => {
    const top = (o: Partial<RangeOptions>, jump: boolean, shot: number, again: number): number => {
      const r = range(o);
      r.look(0, 0, -1.55);
      let best = 0;
      for (let i = 0; i < 300; i++) {
        r.frame(0).buttons = ((jump && i === 0) || i === again ? BUTTON.jump : 0) | (i === shot ? BUTTON.fire : 0);
        r.run(1);
        best = Math.max(best, r.pos(0)[1] - 0.5);
      }
      r.sim.dispose();
      return best;
    };
    const arcade = { recipe: { players: { hp: 1000, movement: 'arcade' as const } } };
    const cases: [string, Partial<RangeOptions>, number][] = [
      ['Bobo', {}, -1],
      ['Lua', { gravity: 0.35 }, -1],
      ['Arcade', arcade, 26],
      ['Arcade na Lua', { ...arcade, gravity: 0.35 }, 60],
    ];
    for (const [name, o, again] of cases) {
      // O pulo (e o duplo) sozinhos, sem o canhão: na gravidade baixa já passam do teto.
      const alone = top(o, true, -1, again);
      for (const shot of [0, 6, 12, 18, 40, 90]) {
        const t = `${name}, tiro no ${shot}`;
        expect(top(o, true, shot, again), t).toBeLessThanOrEqual(Math.max(PUSH.maxRiseM, alone) + 1e-6);
        expect(top(o, false, shot, -1), t).toBeLessThanOrEqual(PUSH.maxRiseM + 1e-6);
      }
    }
    expect(top({}, true, 12, -1)).toBeGreaterThan(2.2);
  }, 30_000);

  it('a borda não passa do teto: do chão, 2 m sim; os 2,5 m de um contêiner, não', () => {
    for (const [h, lands] of [
      [2, true],
      [2.5, false],
    ] as const) {
      const r = range({ build: (box) => box(10, 0.5, 34, 20, 0.5 + h, 38.5) });
      let best = 0;
      for (const shot of [8, 10, 12, 14]) {
        r.place(0, 15, 0.5, 40);
        r.v.slotClip[r.e(0) * 4] = 4;
        r.run(20);
        r.look(0, 0, -1.5);
        r.frame(0).moveY = 127;
        for (let i = 0; i < 70; i++) {
          r.frame(0).buttons = (i === 0 ? BUTTON.jump : 0) | (i === shot ? BUTTON.fire : 0);
          r.run(1);
          if ((r.v.flags[r.e(0)]! & ENTITY_FLAG.onGround) !== 0) best = Math.max(best, r.pos(0)[1] - 0.5);
        }
        r.frame(0).moveY = 0;
      }
      expect(best > 1.9, `${h} m`).toBe(lands);
    }
  });

  it('o tiro de lado no ar só recua: não gasta o salto do voo', () => {
    const hop = (side: boolean): number => {
      const r = range({ gravity: 0.35 });
      r.place(0, 15, 6, 40);
      r.v.flags[r.e(0)] = r.v.flags[r.e(0)]! & ~ENTITY_FLAG.onGround;
      r.look(0, 0, -0.02);
      const vy = r.vel(0)[1];
      if (side) r.hold(0, BUTTON.fire, 1);
      expect(r.vel(0)[1]).toBeLessThanOrEqual(vy);
      r.run(50);
      const before = r.vel(0)[1];
      r.look(0, 0, -1.55);
      r.hold(0, BUTTON.fire, 1);
      return r.vel(0)[1] - before;
    };
    expect(hop(false)).toBeGreaterThan(4);
    expect(hop(true)).toBeCloseTo(hop(false), 0);
  });

  it('atirar para cima no ar empurra para baixo sem atravessar o chão', () => {
    const r = range();
    r.look(0, 0, 1.55);
    r.hold(0, BUTTON.jump, 1);
    r.run(6);
    r.hold(0, BUTTON.fire, 1);
    r.run(40, () => expect(r.pos(0)[1]).toBeGreaterThanOrEqual(0.499));
    expect(r.v.flags[r.e(0)]! & ENTITY_FLAG.onGround).not.toBe(0);
  });
});

describe('M14 (C): a marreta', () => {
  const hammer = (o: Partial<RangeOptions> & { d?: number } = {}): WeaponRange =>
    range({ allowed: ['knife.hammer'], d: 1.6, ...o });

  it('joga longe quem ela não mata, com a força cheia em qualquer distância do golpe', () => {
    for (const d of [0.9, 2.1]) {
      const r = hammer({ d });
      r.look(0, 0, 0);
      const ev = r.hold(0, BUTTON.fire, 1);
      expect(only(ev, 'melee')).toHaveLength(1);
      expect(Math.hypot(...r.vel(1)), `${d}`).toBeCloseTo(HAMMER.knockbackMps, 1);
      // Quem bate não anda.
      expect(plane(r.vel(0))).toBe(0);
    }
  });

  it('não bate através da parede', () => {
    const r = hammer({ d: 1.8, build: (box) => box(10, 0.5, 39, 20, 4, 39.5) });
    r.place(0, 15, 0.5, 39.8);
    r.place(1, 15, 0.5, 38.7);
    r.look(0, 0, 0);
    const ev = r.hold(0, BUTTON.fire, 1);
    expect(only(ev, 'hit')).toHaveLength(0);
    expect(plane(r.vel(1))).toBe(0);
  });
});

describe('M14 (C): o baque na parede', () => {
  const wall = (box: Parameters<NonNullable<RangeOptions['build']>>[0]): void => box(10, 0.5, 34, 20, 4, 35);
  const slams = (r: WeaponRange, from = 0): SlamHit[] => {
    const evs = r.log.slice(from);
    return only(evs, 'move')
      .filter((m) => m.move === 'slam')
      .map((m) => {
        const hit = only(evs, 'hit').find((h) => h.tick === m.tick && h.target === m.entity);
        return { entity: m.entity, speed: m.speed, damage: hit?.damage ?? 0, shooter: hit?.shooter ?? 0 };
      });
  };
  interface SlamHit {
    entity: number;
    speed: number;
    damage: number;
    shooter: number;
  }

  it('quem é jogado na parede leva o baque, uma vez, de quem empurrou; devagar ou tarde, nada', () => {
    const r = range({ d: 3, build: wall });
    r.hold(0, BUTTON.fire, 1);
    r.run(60);
    const s = slams(r);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ entity: r.id(1), damage: PUSH.slamDamage, shooter: r.id(0) });
    expect(s[0]!.speed).toBeGreaterThanOrEqual(PUSH.slamMps);
    // Longe da parede: chega nela depois da janela (ou devagar). E a 7 m, o sopro é fraco.
    const late = range({ d: 3, build: (box) => box(10, 0.5, 20, 20, 4, 21) });
    late.hold(0, BUTTON.fire, 1);
    late.run(120);
    expect(slams(late)).toEqual([]);
    const weak = range({ d: 7, build: (box) => box(10, 0.5, 31, 20, 4, 32.5) });
    weak.hold(0, BUTTON.fire, 1);
    weak.run(60);
    expect(slams(weak)).toEqual([]);
  });

  it('M14 (B, revisão): o tiro inteiro mais o baque nunca derrubam quem está com 100 de vida; o 2º tiro, sim', () => {
    expect(AIR.damage * AIR.pellets + PUSH.slamDamage).toBeLessThanOrEqual(99);
    let slammed = 0;
    for (const d of [1, 1.5, 2, 3]) {
      const r = range({ d, build: (box) => box(10, 0.5, 40 - d - 3, 20, 4, 40 - d - 2) });
      r.v.health[r.e(1)] = 100;
      r.hold(0, BUTTON.fire, 1);
      r.run(40);
      slammed += slams(r).length;
      expect(only(r.log, 'kill'), `${d} m`).toEqual([]);
      expect(r.v.health[r.e(1)], `${d} m`).toBeGreaterThanOrEqual(1);
      expect(r.v.health[r.e(1)], `${d} m`).toBeLessThan(50);
    }
    expect(slammed).toBeGreaterThanOrEqual(3);
  });

  it('mata com a arma de quem empurrou, em qualquer passo; o coice e correr na parede não ferem', () => {
    for (const hz of [30, 60, 120]) {
      const r = range({ d: 3, hz, build: wall });
      // O tiro sozinho não mata (70); com o baque (28), sim.
      r.v.health[r.e(1)] = 80;
      r.hold(0, BUTTON.fire, 1);
      r.run(hz);
      const k = only(r.log, 'kill');
      expect(
        k.map((x) => [x.killer, x.weapon]),
        `${hz} Hz`,
      ).toEqual([[r.id(0), AIR.code]]);
    }
    const self = range({ build: (box) => box(10, 0.5, 41, 20, 4, 42) });
    self.look(0, 0, 0);
    self.place(1, 5, 0.5, 5);
    self.hold(0, BUTTON.fire, 1);
    self.run(60);
    expect(slams(self)).toEqual([]);
    expect(self.v.health[self.e(0)]).toBe(1000);
  });

  it('com fogo amigo, o aliado leva o baque na mesma conta, e não é abate de ninguém', () => {
    const r = range({
      bodies: [
        { x: 15, z: 40 },
        { x: 5, z: 5 },
        { x: 15, z: 37, team: 0 },
      ],
      build: wall,
      recipe: { weapons: { allowed: ['shotgun.air'], friendlyFire: 0.5 } },
    });
    r.look(0, 0, 0);
    r.hold(0, BUTTON.fire, 1);
    r.run(60);
    expect(slams(r).map((s) => [s.entity, s.damage])).toEqual([[r.id(2), PUSH.slamDamage / 2]]);
  });
});

describe('M14 (C): a queda é de quem empurrou', () => {
  // Um terraço de 16 m: a borda em z = 38.
  const cliff = (box: Parameters<NonNullable<RangeOptions['build']>>[0]): void => box(0, 0.5, 38, 30, 16.5, 60);
  const terrace = (o: Partial<RangeOptions> = {}): WeaponRange =>
    range({
      build: cliff,
      bodies: [
        { x: 15, y: 16.5, z: 41 },
        { x: 15, y: 16.5, z: 39 },
      ],
      ...o,
      recipe: { players: { hp: 100 }, ...o.recipe },
    });

  it('o empurrado que morre na queda conta como abate, com a arma; sem empurrão, não é de ninguém', () => {
    const r = terrace();
    const from = r.log.length;
    r.hold(0, BUTTON.fire, 1);
    r.run(120);
    const kills = only(r.log.slice(from), 'kill');
    expect(kills).toHaveLength(1);
    expect([kills[0]!.killer, kills[0]!.victim, kills[0]!.weapon]).toEqual([r.id(0), r.id(1), AIR.code]);
    expect(r.v.kills[r.e(0)]).toBe(1);

    const alone = terrace();
    alone.place(1, 15, 16.5, 37);
    alone.run(120);
    const own = only(alone.log, 'kill');
    expect(own).toHaveLength(1);
    expect(own[0]!.killer).toBe(NULL_ENTITY);
    expect(alone.v.kills[alone.e(0)]).toBe(0);
  });

  it('o crédito vence: quem cai muito depois do empurrão caiu sozinho', () => {
    const r = terrace();
    // Empurrado para longe da borda.
    r.place(0, 15, 16.5, 41);
    r.place(1, 15, 16.5, 43);
    r.look(0, Math.PI, 0);
    r.hold(0, BUTTON.fire, 1);
    r.run(Math.ceil(PUSH.creditS * 60) + 2);
    r.place(1, 15, 16.5, 37);
    r.run(120);
    expect(only(r.log, 'kill').map((k) => k.killer)).toEqual([NULL_ENTITY]);
    // A mesma história, um pouco antes: é dele.
    const near = terrace();
    near.place(0, 15, 16.5, 41);
    near.place(1, 15, 16.5, 43);
    near.look(0, Math.PI, 0);
    near.hold(0, BUTTON.fire, 1);
    near.run(60);
    near.place(1, 15, 16.5, 37);
    near.run(120);
    expect(only(near.log, 'kill').map((k) => k.killer)).toEqual([near.id(0)]);
  });

  it('no vazio também, e o salto do próprio canhão não dá crédito a ninguém', () => {
    const r = terrace({ killPlaneY: 5 });
    r.hold(0, BUTTON.fire, 1);
    r.run(120);
    const kills = only(r.log, 'kill');
    expect(kills.map((k) => [k.killer, k.victim])).toEqual([[r.id(0), r.id(1)]]);

    const self = terrace({ killPlaneY: 5 });
    self.place(1, 5, 16.5, 58);
    self.place(0, 15, 16.5, 38.4);
    self.look(0, Math.PI, 0);
    self.hold(0, BUTTON.fire, 1);
    self.run(120);
    expect(only(self.log, 'kill').map((k) => k.killer)).toEqual([NULL_ENTITY]);
  });

  it('o mais recente leva: quem feriu depois do empurrão, ou quem empurrou depois do dano', () => {
    const go = (hurtAfter: boolean, weak = false): { killer: number; weapon: number; r: WeaponRange } => {
      const r = terrace({
        killPlaneY: 5,
        allowed: ['shotgun.air', 'pistol'],
        bodies: [
          { x: 15, y: 16.5, z: 45 },
          { x: 15, y: 16.5, z: 41 },
          { x: 18, y: 16.5, z: 41, team: 0 },
        ],
        recipe: { players: { hp: 1000 } },
      });
      const from = r.log.length;
      const hurt = (): void => {
        r.frame(2).weapon = 1;
        r.run(40);
        r.aimAt(2, 1);
        r.hold(2, BUTTON.fire, 1);
        r.run(2);
      };
      const push = (): void => {
        if (weak) r.place(1, 15, 16.5, 45 - 9);
        r.aimAt(0, 1);
        r.hold(0, BUTTON.fire, 1);
        r.run(2);
      };
      if (hurtAfter) {
        push();
        r.place(1, 15, 16.5, 41);
        hurt();
      } else {
        hurt();
        push();
      }
      expect(only(r.log.slice(from), 'hit').some((h) => h.shooter === r.id(2) && h.damage > 0)).toBe(true);
      r.place(1, 15, 8, 30);
      r.run(60);
      const k = only(r.log.slice(from), 'kill')[0]!;
      return { killer: k.killer, weapon: k.weapon, r };
    };
    const a = go(true);
    expect(a.killer).toBe(a.r.id(2));
    const b = go(false);
    expect(b.killer).toBe(b.r.id(0));
  });

  it('o sopro fraco (menos de 3 m/s) não dá crédito', () => {
    for (const [d, credit] of [
      [8.2, false],
      [6, true],
    ] as const) {
      const r = terrace({
        killPlaneY: 5,
        bodies: [
          { x: 15, y: 16.5, z: 50 },
          { x: 15, y: 16.5, z: 50 - d },
        ],
      });
      r.hold(0, BUTTON.fire, 1);
      expect(plane(r.vel(1))).toBeGreaterThan(1);
      // Sem os chumbos na conta: só o sopro.
      r.v.health[r.e(1)] = 100;
      if (only(r.log, 'hit').some((h) => h.damage > 0)) continue;
      r.place(1, 15, 8, 30);
      r.run(60);
      expect(
        only(r.log, 'kill').map((k) => k.killer),
        `${d} m`,
      ).toEqual([credit ? r.id(0) : NULL_ENTITY]);
    }
  });

  it('o snapshot no meio do voo guarda o crédito', () => {
    const a = terrace();
    const b = terrace();
    a.hold(0, BUTTON.fire, 1);
    a.run(10);
    const w = new BitWriter(512 * 1024);
    a.sim.writeSnapshot(w);
    b.sim.readSnapshot(new BitReader(w.bytes()));
    a.aimAt(0, 0);
    for (const r of [a, b]) {
      r.frame(0).yaw = 0;
      r.frame(0).pitch = 0;
      r.run(110);
    }
    expect(b.sim.stateHash()).toBe(a.sim.stateHash());
    expect(b.v.kills[b.e(0)]).toBe(1);
  });
});
