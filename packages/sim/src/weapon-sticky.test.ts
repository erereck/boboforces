import { BUTTON } from '@boboforces/input';
import { BitReader, BitWriter } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE, weaponDef } from './config/weapons.ts';
import { ENTITY_FLAG, NULL_ENTITY } from './entity.ts';
import { only, RANGE_READY, WeaponRange, type RangeOptions } from './testing/weapon-range.ts';
import { PROJECTILE_STATE } from './view.ts';

/** M14 (C): o chiclete (a Gumdrop): gruda no bloco ou no bobo, acompanha, apita e estoura. */

const GUM = weaponDef(WEAPON_CODE.stickyLauncher)!;
const FUSE = Math.round(GUM.stickFuseS * 60);

function range(o: Partial<RangeOptions> & { d?: number } = {}): WeaponRange {
  const { d = 8, ...rest } = o;
  const r = new WeaponRange({
    allowed: ['rocket.sticky'],
    bodies: [
      { x: 15, z: 40 },
      { x: 15, z: 40 - d },
    ],
    ...rest,
    recipe: { players: { hp: 1000 }, ...rest.recipe },
  });
  r.run(RANGE_READY);
  r.aimAt(0, 1);
  return r;
}
/** O único projétil vivo (o lugar no pool), ou -1. */
function live(r: WeaponRange): number {
  const p = r.v.projectiles;
  for (let i = 0; i < p.count; i++) if (p.alive[i] === 1) return i;
  return -1;
}
const at = (r: WeaponRange, p: number): number[] => [...r.v.projectiles.position.subarray(p * 3, p * 3 + 3)];
const actions = (r: WeaponRange): string[] => only(r.log, 'projectile').map((ev) => ev.action);
/** Atira e espera grudar. */
function stick(r: WeaponRange): number {
  r.hold(0, BUTTON.fire, 1);
  for (let i = 0; i < 90 && !actions(r).includes('stick'); i++) r.run(1);
  expect(actions(r)).toEqual(['launch', 'stick']);
  return live(r);
}

describe('M14 (C): o chiclete', () => {
  it('no bobo: grudar não fere, acompanha o corpo (andar, virar, agachar) e estoura em stickFuseS', () => {
    const r = range();
    const p = stick(r);
    const e = r.e(1);
    expect(r.v.projectiles.state[p]).toBe(PROJECTILE_STATE.onBody);
    expect(r.v.projectiles.target[p]).toBe(r.id(1));
    expect(only(r.log, 'hit')).toHaveLength(0);
    const rel = (): number[] => at(r, p).map((c, a) => c - r.pos(1)[a]!);
    const first = rel();
    // Grudado na frente do corpo (o lado de quem atirou), na pele.
    expect(first[2]!).toBeGreaterThan(0.05);
    expect(Math.hypot(first[0]!, first[2]!)).toBeLessThan(0.6);
    // Anda de lado: vai junto.
    r.frame(1).moveX = 127;
    r.run(20);
    expect(Math.abs(r.pos(1)[0] - 15)).toBeGreaterThan(0.5);
    for (let a = 0; a < 3; a++) expect(rel()[a]!).toBeCloseTo(first[a]!, 1);
    // Vira de costas: o chiclete vai para o outro lado.
    r.frame(1).moveX = 0;
    r.look(1, 0, 0);
    r.run(10);
    expect(rel()[2]!).toBeCloseTo(-first[2]!, 1);
    // Agacha: nunca acima da cabeça.
    r.frame(1).buttons = BUTTON.crouch;
    r.run(15);
    expect(r.v.flags[e]! & ENTITY_FLAG.crouching).not.toBe(0);
    expect(rel()[1]!).toBeLessThan(1.3);
    // O pavio: stickFuseS depois de grudar, o dano é o de `damage`, uma vez.
    r.run(FUSE - 45 - 1);
    expect(live(r)).toBe(p);
    r.run(1);
    expect(live(r)).toBe(-1);
    const hits = only(r.log, 'hit');
    expect(hits.map((h) => [h.target, h.damage])).toEqual([[r.id(1), GUM.damage]]);
    expect(only(r.log, 'explosion')).toHaveLength(1);
  });

  it('os outros levam a área, com a queda dela; o grudado não leva duas vezes', () => {
    const r = range({
      bodies: [
        { x: 15, z: 40 },
        { x: 15, z: 32 },
        { x: 16.6, z: 32 },
      ],
    });
    stick(r);
    r.run(FUSE);
    const hits = only(r.log, 'hit');
    expect(hits.filter((h) => h.target === r.id(1)).map((h) => h.damage)).toEqual([GUM.damage]);
    const near = hits.filter((h) => h.target === r.id(2));
    expect(near).toHaveLength(1);
    expect(near[0]!.damage).toBeGreaterThan(0);
    expect(near[0]!.damage).toBeLessThan(GUM.damage);
  });

  it('no bloco: fica no lugar, com a posição parada, e quem passar na hora leva a área', () => {
    const r = range({ build: (box) => box(10, 0.5, 30, 20, 5, 31) });
    r.place(1, 25, 0.5, 5);
    r.look(0, 0, 0);
    const p = stick(r);
    expect(r.v.projectiles.state[p]).toBe(PROJECTILE_STATE.stuck);
    expect(r.v.projectiles.target[p]).toBe(NULL_ENTITY);
    const where = at(r, p);
    expect(where[2]!).toBeCloseTo(31.05, 2);
    r.run(30);
    expect(at(r, p)).toEqual(where);
    r.place(1, 15.8, 0.5, 32);
    r.run(FUSE - 30);
    expect(live(r)).toBe(-1);
    expect(only(r.log, 'hit').map((h) => h.target)).toEqual([r.id(1)]);
  });

  it('quem está com ele morre antes: cai do corpo até o chão e estoura na hora marcada, sem outro evento', () => {
    const r = range({ d: 6 });
    const p = stick(r);
    // Morre de queda (5,5 m, com 1 de vida: a regeneração não vale): o chiclete larga o corpo.
    r.place(1, 15, 6, 34);
    let ticks = 0;
    while (r.v.projectiles.state[p] === PROJECTILE_STATE.onBody && ticks < FUSE) {
      r.v.health[r.e(1)] = 1;
      r.run(1);
      ticks++;
    }
    expect(only(r.log, 'kill').map((k) => k.victim)).toEqual([r.id(1)]);
    expect(r.v.projectiles.state[p]).toBe(PROJECTILE_STATE.loose);
    expect(r.v.projectiles.target[p]).toBe(NULL_ENTITY);
    expect(at(r, p)[1]!).toBeGreaterThan(0.8);
    r.run(FUSE - ticks - 1);
    expect(r.v.projectiles.state[p]).toBe(PROJECTILE_STATE.stuck);
    expect(at(r, p)[1]!).toBeCloseTo(0.55, 1);
    r.run(1);
    expect(live(r)).toBe(-1);
    expect(only(r.log, 'explosion')).toHaveLength(1);
    expect(actions(r)).toEqual(['launch', 'stick']);
  });

  it('sem fogo amigo passa pelo aliado e não o fere', () => {
    const r = range({
      bodies: [
        { x: 15, z: 40 },
        { x: 15, z: 30 },
        { x: 15, z: 36, team: 0 },
      ],
    });
    r.look(0, 0, 0.1);
    const p = stick(r);
    expect(r.v.projectiles.target[p]).toBe(r.id(1));
    r.run(FUSE);
    expect(only(r.log, 'hit').map((h) => h.target)).toEqual([r.id(1)]);
  });

  it('encostado na parede a área ainda sai (não estoura dentro do bloco)', () => {
    const r = range({
      build: (box) => box(10, 0.5, 31, 20, 5, 31.5),
      bodies: [
        { x: 15, z: 40 },
        { x: 15, z: 31.81 },
        { x: 16.5, z: 33 },
      ],
    });
    // Gruda na frente e vira: o chiclete fica do lado da parede.
    stick(r);
    r.look(1, 0, 0);
    r.run(FUSE);
    expect(
      only(r.log, 'hit')
        .map((h) => h.target)
        .sort(),
    ).toEqual([r.id(1), r.id(2)].sort());
  });

  it('quem morre encostado na parede solta o chiclete do lado de cá: a área ainda fere', () => {
    let inside = 0;
    for (let k = 0; k < 12; k++) {
      const r = range({
        bodies: [
          { x: 15, z: 40 },
          { x: 15, z: 37 },
          { x: 16.2, z: 37.4 },
        ],
        build: (box) => box(10, 0.5, 34, 20, 4, 35),
        recipe: { players: { hp: 100, respawnS: 5 } },
      });
      const yaw = (k / 12) * Math.PI * 2;
      r.look(1, yaw, 0);
      r.run(2);
      const p = stick(r);
      // Vira de costas para a parede com ele grudado, e morre.
      r.place(1, 15, 0.5, 35.3);
      r.look(1, yaw + Math.PI, 0);
      r.place(2, 16.2, 0.5, 35.6);
      r.run(2);
      if (at(r, p)[2]! < 35) inside++;
      r.v.flags[r.e(1)] = r.v.flags[r.e(1)]! | ENTITY_FLAG.dead;
      r.run(1);
      expect(at(r, p)[2]!, `rumo ${k}`).toBeGreaterThan(35);
      r.run(FUSE);
      expect(
        only(r.log, 'hit').filter((h) => h.target === r.id(2)),
        `rumo ${k}`,
      ).toHaveLength(1);
    }
    // Em algum rumo a pele estava mesmo dentro da parede.
    expect(inside).toBeGreaterThan(0);
  });

  it('quem grudou mudou de time (o Infection): o chiclete some', () => {
    const r = range();
    stick(r);
    r.v.team[r.e(0)] = 1;
    r.run(FUSE + 2);
    expect(live(r)).toBe(-1);
    expect(only(r.log, 'explosion')).toHaveLength(0);
  });

  it('dá o abate a quem grudou, mesmo se ele morrer antes de estourar', () => {
    const r = range({ recipe: { players: { hp: 100 } } });
    stick(r);
    r.place(0, 15, -100, 40);
    r.run(FUSE + 2);
    const kills = only(r.log, 'kill').filter((k) => k.victim === r.id(1));
    expect(kills.map((k) => [k.killer, k.weapon])).toEqual([[r.id(0), GUM.code]]);
  });

  it('o snapshot com ele grudado continua igual', () => {
    const a = range();
    const b = range();
    stick(a);
    a.run(15);
    const w = new BitWriter(512 * 1024);
    a.sim.writeSnapshot(w);
    b.sim.readSnapshot(new BitReader(w.bytes()));
    expect(b.sim.stateHash()).toBe(a.sim.stateHash());
    for (const r of [a, b]) {
      r.frame(1).moveX = 90;
      r.run(80);
    }
    expect(only(b.log, 'hit')).toHaveLength(1);
    expect(b.sim.stateHash()).toBe(a.sim.stateHash());
  });
});
