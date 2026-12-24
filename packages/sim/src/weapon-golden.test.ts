import { BUTTON } from '@boboforces/input';
import { BitReader, BitWriter } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { WEAPON_SLOT, WEAPONS_M14, type WeaponDef } from './config/weapons.ts';
import { only, RANGE_READY, WeaponRange } from './testing/weapon-range.ts';

/**
 * M14 (C): o golden das 16 armas novas: 2 × 2 com a mesma arma, 9 s de roteiro (sem IA: a esperteza dos bots muda; o jeito
 * da arma, não), com parede, pilar, teto baixo e uma escada. Um hash por arma: mudou um, foi ela. Mudou de
 * propósito? Grave o que o teste mostrar.
 *
 * M14 (B): regravadas a Party Popper (o confete chega 1 m mais longe) e a Big Sneeze (5 × 17 a 7°, era 5 × 10 a 10°).
 */

const GOLDEN: Readonly<Record<string, string>> = {
  'rifle.burst': 'd5f75f24',
  'rifle.heavy': 'f7e67cb3',
  'rifle.ricochet': '93a3c14f',
  'smg.rapid': '18d449c5',
  'smg.drum': 'e8d851dd',
  'smg.beam': '38905dab',
  'pistol.auto': 'b3727683',
  'pistol.pocket': '82d9f0cf',
  'shotgun.double': 'f150ecad',
  'shotgun.air': 'cbaf326a',
  'sniper.charge': '536fb2fc',
  'lmg.minigun': '843c76fe',
  'rocket.mini': '4bc16143',
  'rocket.sticky': '5942bbf5',
  'knife.hammer': '2b51ae42',
  'knife.boomerang': '135d50b9',
};

/**
 * O roteiro do gatilho novo (recuo ligado, corrida, recarga no meio, troca de arma e o dedo que fica apertado): o que o
 * de cima não faz.
 */
const GOLDEN_TRIGGER: Readonly<Record<string, string>> = {
  'rifle.burst': 'bec5cb0d',
  'lmg.minigun': '46809e2b',
  'sniper.charge': '3c93c69c',
};

const TICKS = 9 * 60;

function build(w: WeaponDef, trigger = false): WeaponRange {
  const r = new WeaponRange({
    allowed: trigger ? [w.id, 'pistol'] : [w.id],
    spread: true,
    bodies: [
      { x: 12, z: 36 },
      { x: 12, z: 29 },
      { x: 16, z: 35, team: 0 },
      { x: 15, z: 28, team: 1 },
    ],
    recipe: { players: { respawnS: 1 }, ...(trigger ? { weapons: { allowed: [w.id, 'pistol'], recoil: true } } : {}) },
    build: (box) => {
      box(4, 0.5, 22, 24, 5, 23);
      box(4, 0.5, 42, 24, 5, 43);
      box(4, 0.5, 22, 5, 5, 43);
      box(23, 0.5, 22, 24, 5, 43);
      box(14, 0.5, 31.5, 14.5, 3, 32);
      box(17, 3, 25, 23, 3.5, 31);
      for (let i = 0; i < 4; i++) box(18, 0.5, 38 - i * 0.5, 22, 1 + i * 0.5, 38.5 - i * 0.5);
    },
  });
  r.run(RANGE_READY);
  return r;
}

/** O roteiro: cada um anda de lado, pula de vez em quando e atira no vizinho de frente no ritmo da arma. */
function play(r: WeaponRange, w: WeaponDef, from: number, ticks: number): void {
  for (let n = from; n < from + ticks; n++) {
    for (let i = 0; i < 4; i++) {
      const f = r.frame(i);
      r.aimAt(i, i % 2 === 0 ? 1 + ((n >> 7) & 1) * 2 : ((n >> 7) & 1) * 2, (n >> 6) % 3 === 0);
      f.moveX = ((n + i * 13) >> 5) % 2 === 0 ? 90 : -90;
      f.moveY = w.meleeRangeM > 0 || w.rangeM < 20 ? 127 : 0;
      const beat = n + i * 7;
      const held = w.chargeS > 0 ? beat % 70 < 50 : w.automatic ? beat % 100 < 80 : beat % 4 < 2;
      f.buttons =
        (held ? BUTTON.fire : 0) |
        (beat % 97 === 0 ? BUTTON.jump : 0) |
        (beat % 230 > 200 ? BUTTON.ads : 0) |
        (beat % 310 > 290 ? BUTTON.crouch : 0);
    }
    r.run(1);
  }
}

/** Cada um no seu tempo: atira, corre com o gatilho e sem ele, recarrega no meio, troca de arma segurando e volta. */
function playTrigger(r: WeaponRange, from: number, ticks: number): void {
  for (let n = from; n < from + ticks; n++) {
    for (let i = 0; i < 4; i++) {
      const f = r.frame(i);
      r.aimAt(i, i % 2 === 0 ? 1 + ((n >> 7) & 1) * 2 : ((n >> 7) & 1) * 2);
      const beat = (n + i * 53) % 360;
      f.moveX = 0;
      f.moveY = beat > 90 && beat < 200 ? 127 : 0;
      const fire =
        (beat < 60 && beat % 24 < 2) || (beat >= 60 && beat < 105) || (beat > 200 && beat < 250) || beat > 285;
      f.weapon = beat > 240 && beat < 300 ? WEAPON_SLOT.secondary : WEAPON_SLOT.primary;
      f.buttons =
        (fire ? BUTTON.fire : 0) |
        (beat > 104 && beat < 150 ? BUTTON.sprint : 0) |
        (beat === 170 || beat === 225 || (beat > 344 && beat < 348) ? BUTTON.reload : 0);
    }
    r.run(1);
  }
}

const hex = (h: number): string => (h >>> 0).toString(16).padStart(8, '0');

describe('M14 (C): o golden das 16 armas novas', () => {
  it.each(WEAPONS_M14.map((w) => [w.id, w] as const))(
    '%s: o hash gravado, e o snapshot no meio dá o mesmo fim',
    (id, w) => {
      const a = build(w);
      play(a, w, 0, TICKS / 2 + 11);
      const bits = new BitWriter(512 * 1024);
      a.sim.writeSnapshot(bits);
      const b = build(w);
      b.sim.readSnapshot(new BitReader(bits.bytes()));
      expect(hex(b.sim.stateHash())).toBe(hex(a.sim.stateHash()));
      play(a, w, TICKS / 2 + 11, TICKS / 2);
      play(b, w, TICKS / 2 + 11, TICKS / 2);
      const hash = hex(a.sim.stateHash());
      expect(hex(b.sim.stateHash())).toBe(hash);
      // Ninguém acabou dentro de um bloco, e a arma fez o que faz.
      for (let i = 0; i < 4; i++) expect(a.inBlock(i), `${id}: ${i}`).toBe(false);
      expect(only(a.log, 'hit').length, id).toBeGreaterThan(3);
      expect(hash, id).toBe(GOLDEN[id]);
      a.sim.dispose();
      b.sim.dispose();
    },
    60_000,
  );

  it.each(WEAPONS_M14.filter((w) => GOLDEN_TRIGGER[w.id] !== undefined).map((w) => [w.id, w] as const))(
    '%s: o gatilho com recuo, corrida, recarga e troca de arma',
    (id, w) => {
      const a = build(w, true);
      playTrigger(a, 0, 311);
      const bits = new BitWriter(512 * 1024);
      a.sim.writeSnapshot(bits);
      const b = build(w, true);
      b.sim.readSnapshot(new BitReader(bits.bytes()));
      playTrigger(a, 311, 420);
      playTrigger(b, 311, 420);
      const hash = hex(a.sim.stateHash());
      expect(hex(b.sim.stateHash())).toBe(hash);
      const actions = new Set(only(a.log, 'weapon').map((ev) => ev.action));
      expect(actions.has('switch'), id).toBe(true);
      // A de calor não recarrega no botão (o resfriamento dela é outra coisa).
      if (w.heatPerShot === 0) expect(actions.has('reloadStart'), id).toBe(true);
      expect(only(a.log, 'shot').filter((s) => s.weapon === w.code).length, id).toBeGreaterThan(8);
      expect(hash, id).toBe(GOLDEN_TRIGGER[id]);
      a.sim.dispose();
      b.sim.dispose();
    },
    60_000,
  );
});
