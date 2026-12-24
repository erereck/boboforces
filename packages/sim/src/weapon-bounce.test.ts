import { BUTTON } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE, weaponDef } from './config/weapons.ts';
import { only, RANGE_READY, WeaponRange, type RangeOptions } from './testing/weapon-range.ts';

/** M14 (C): o quique (a Pinball): 2 por bala, o dano sobe a cada um, e o alcance conta o caminho inteiro. */

const PINBALL = weaponDef(WEAPON_CODE.ricochetRifle)!;
const EYE = 0.5 + 1.55;

/** A parede do fundo (z = 20) e um biombo entre o 0 e o alvo. */
function range(o: Partial<RangeOptions> = {}): WeaponRange {
  const r = new WeaponRange({
    allowed: ['rifle.ricochet'],
    bodies: [
      { x: 10, z: 40 },
      { x: 20, z: 40 },
    ],
    recipe: { players: { hp: 1000 } },
    build: (box) => {
      box(0, 0.5, 19, 30, 5, 20);
      box(14.5, 0.5, 30, 15.5, 5, 60);
    },
    ...o,
  });
  r.run(RANGE_READY);
  return r;
}

/** Um corredor de 4 m de largura ao longo de z: mirando de lado, a bala vai em zigue-zague. */
function corridor(weapon: string, target: number, recipe: RangeOptions['recipe']): WeaponRange {
  const r = new WeaponRange({
    allowed: [weapon],
    bodies: [
      { x: 10, z: 40 },
      { x: 10, z: target },
    ],
    recipe: { players: { hp: 1000 }, ...recipe },
    build: (box) => {
      box(7, 0.5, 20, 8, 5, 50);
      box(12, 0.5, 20, 13, 5, 50);
    },
  });
  r.run(RANGE_READY);
  // 12 m de corredor com 2 tabelas: x anda 2 + 4 + 2 = 8 m.
  r.look(0, -Math.atan2(8, 12), -0.02);
  return r;
}

describe('M14 (C): o quique', () => {
  it('a tabela no fundo acerta quem está atrás do biombo, com 25% a mais, e a linha sai por trechos', () => {
    const r = range();
    // O quique é um espelho: mira na imagem do alvo atrás da parede.
    r.lookAt(0, 20, EYE - 0.4, 0);
    const [x, , z] = r.pos(0);
    const ev = r.hold(0, BUTTON.fire, 1);
    const shot = only(ev, 'shot');
    const bounces = only(ev, 'ricochet');
    const hits = only(ev, 'hit');
    expect([shot.length, bounces.length, hits.length]).toEqual([1, 1, 1]);
    expect(hits[0]!.target).toBe(r.id(1));
    // A queda do dano é a da distância inteira; o quique multiplica o que sobrou.
    const path = shot[0]!.distance + bounces[0]!.distance;
    const f = (path - PINBALL.falloffStartM) / (PINBALL.falloffEndM - PINBALL.falloffStartM);
    expect(path).toBeGreaterThan(40);
    expect(hits[0]!.damage).toBeCloseTo((PINBALL.damage - (PINBALL.damage - PINBALL.minDamage) * f) * 1.25, 1);
    // Os trechos emendam: o 2º começa onde o 1º acabou (a 5 cm da face) e termina no alvo.
    const b = bounces[0]!;
    expect(b.x).toBeCloseTo(x + shot[0]!.dirX * shot[0]!.distance, 1);
    expect(b.z).toBeCloseTo(z + shot[0]!.dirZ * shot[0]!.distance + 0.05, 2);
    expect(b.dirZ).toBeCloseTo(-shot[0]!.dirZ, 6);
    expect(b.x + b.dirX * b.distance).toBeCloseTo(hits[0]!.x, 5);
    expect([b.weapon, b.shooter]).toEqual([PINBALL.code, r.id(0)]);
  });

  it('dois quiques: 32 → 40 → 50; no 3º bloco para, com um impacto por bloco', () => {
    const r = corridor('rifle.ricochet', 28, {});
    const ev = r.hold(0, BUTTON.fire, 1);
    expect(only(ev, 'ricochet')).toHaveLength(2);
    expect(only(ev, 'impact')).toHaveLength(2);
    const hit = only(ev, 'hit')[0]!;
    expect(hit.part).toBe('torso');
    expect(hit.damage).toBeCloseTo(PINBALL.damage * PINBALL.bounceDamageMul ** 2, 1);
    // Sem ninguém no caminho: 3 blocos marcados, 2 trechos.
    r.place(1, 25, 0.5, 5);
    r.run(30);
    const miss = r.hold(0, BUTTON.fire, 1);
    expect(only(miss, 'impact')).toHaveLength(3);
    expect(only(miss, 'ricochet')).toHaveLength(2);
    expect(only(miss, 'hit')).toHaveLength(0);
  });

  it('o alcance é o do caminho inteiro, e quem atira não se acerta', () => {
    const r = range({ build: (box) => box(0, 0.5, 19, 30, 5, 20) });
    r.look(0, 0, 0);
    const ev = r.hold(0, BUTTON.fire, 1);
    const back = only(ev, 'ricochet');
    expect(back).toHaveLength(1);
    expect(only(ev, 'shot')[0]!.distance + back[0]!.distance).toBeCloseTo(PINBALL.rangeM, 5);
    expect(only(ev, 'hit')).toHaveLength(0);
  });

  it('com o modificador Ricochete vale o maior: 2 na Pinball, 1 nas outras', () => {
    for (const [weapon, n] of [
      ['rifle.ricochet', 2],
      ['rifle', 1],
    ] as const) {
      const r = corridor(weapon, 5, { modifiers: ['ricochet'] });
      const ev = r.hold(0, BUTTON.fire, 1);
      expect(only(ev, 'ricochet'), weapon).toHaveLength(n);
      expect(only(ev, 'impact'), weapon).toHaveLength(n + 1);
    }
  });

  it('num canto a bala não entra no bloco nem trava', () => {
    const r = range({
      build: (box) => {
        box(0, 0.5, 19, 30, 5, 20);
        box(9, 0.5, 20, 10.5, 5, 60);
      },
    });
    r.place(0, 11, 0.5, 21);
    let bounces = 0;
    for (let yaw = -3.1; yaw < 3.1; yaw += 0.31) {
      for (const pitch of [-1.4, -0.7, 0, 0.4]) {
        r.look(0, yaw, pitch);
        r.v.slotClip[r.e(0) * 4] = 24;
        for (const b of only(r.hold(0, BUTTON.fire, 1), 'ricochet')) {
          bounces++;
          expect(b.distance).toBeGreaterThanOrEqual(0);
          expect(r.grid.get(Math.floor(b.x * 2), Math.floor(b.y * 2), Math.floor(b.z * 2))).toBe(0);
        }
        r.run(8);
      }
    }
    expect(bounces).toBeGreaterThan(40);
  });
});
