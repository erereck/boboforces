import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { BUTTON, WEAPON_SLOT_COUNT } from '@boboforces/input';
import { createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PRIMARY, WEAPON_CODE, WEAPON_SLOT, weaponDef } from '../config/weapons.ts';
import { entityIndex } from '../entity.ts';
import { createInputFrames } from '../loop.ts';
import { createSim, type Sim, type SimMap } from '../sim.ts';

/** M13 (Q1b): o "Trocar arma" do Treino: a primária pedida vai para a mão na hora; nos outros modos, não. */

const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);

function flatMap(): SimMap {
  const grid = createWorldGrid(40, 12, 40);
  fillBox(grid, 0, 0, 0, 39, 0, 39, concrete);
  return {
    grid,
    blocks,
    spawns: [
      { x: 10, y: 0.5, z: 15, yaw: 0, team: 0 },
      { x: 10, y: 0.5, z: 5, yaw: Math.PI, team: 1 },
    ],
  };
}

function recipe(mode: 'training' | 'warfare.tdm'): MatchRecipe {
  return {
    format: MATCH_RECIPE_FORMAT,
    mode,
    map: 'test',
    seed: 3,
    match: { timeLimitS: 0, scoreLimit: 0 },
    teams: [{ humans: 'all', bots: [] }, { bots: [{ ref: 'builtin:training-dummy', count: 1 }] }],
  };
}

/** Passa a contagem (o Treino não tem; o TDM sim). */
function live(sim: Sim, f: ReturnType<typeof createInputFrames>): void {
  for (let i = 0; i < 20 * 60 && sim.view().match.phase === 'warmup'; i++) sim.step(f);
}

describe('Trocar arma no Treino (M13, Q1b)', () => {
  for (const mode of ['training', 'warfare.tdm'] as const) {
    it(`${mode}: ${mode === 'training' ? 'a arma pedida vai para a mão na hora, cheia' : 'só vale no próximo nascer'}`, () => {
      const sim = createSim({ recipe: recipe(mode), map: flatMap(), humans: 1 });
      const f = createInputFrames();
      live(sim, f);
      const v = sim.view();
      const e = entityIndex(sim.controllerEntity(0));
      const k = e * WEAPON_SLOT_COUNT + WEAPON_SLOT.primary;
      expect(v.loadout[k]).toBe(DEFAULT_PRIMARY);
      f[0]!.primary = WEAPON_CODE.shotgun + 1;
      sim.step(f);
      sim.step(f);
      if (mode === 'training') {
        expect(v.loadout[k]).toBe(WEAPON_CODE.shotgun);
        expect(v.weapon[e]).toBe(WEAPON_CODE.shotgun);
      } else expect(v.loadout[k]).toBe(DEFAULT_PRIMARY);
      sim.dispose();
    });
  }

  it('revisão: com a pistola na mão, a arma pedida vai para a mão (o slot da primária) no mesmo quadro', () => {
    const sim = createSim({ recipe: recipe('training'), map: flatMap(), humans: 1 });
    const f = createInputFrames();
    live(sim, f);
    for (let i = 0; i < 30; i++) sim.step(f);
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(0));
    // A pistola na mão (o mapeador pede o slot da secundária).
    f[0]!.weapon = WEAPON_SLOT.secondary;
    for (let i = 0; i < 60; i++) sim.step(f);
    expect(v.slot[e]).toBe(WEAPON_SLOT.secondary);
    // A cena pede a primária E o slot dela (`setWeapon`); a sim já troca no quadro do pedido.
    f[0]!.primary = WEAPON_CODE.shotgun + 1;
    sim.step(f);
    expect(v.slot[e]).toBe(WEAPON_SLOT.primary);
    expect(v.weapon[e]).toBe(WEAPON_CODE.shotgun);
    f[0]!.weapon = WEAPON_SLOT.primary;
    for (let i = 0; i < 30; i++) sim.step(f);
    expect(v.slot[e]).toBe(WEAPON_SLOT.primary);
    expect(v.weapon[e]).toBe(WEAPON_CODE.shotgun);
    sim.dispose();
  });

  it('revisão: pedir de novo a mesma (0 por um quadro e ela) enche o pente e a reserva', () => {
    const sim = createSim({ recipe: recipe('training'), map: flatMap(), humans: 1 });
    const f = createInputFrames();
    live(sim, f);
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(0));
    const k = e * WEAPON_SLOT_COUNT + WEAPON_SLOT.primary;
    const def = weaponDef(DEFAULT_PRIMARY)!;
    v.slotClip[k] = 3;
    v.slotReserve[k] = 7;
    // O mesmo valor de sempre: sem borda, nada.
    f[0]!.primary = 0;
    sim.step(f);
    expect(v.slotClip[k]).toBe(3);
    f[0]!.primary = DEFAULT_PRIMARY + 1;
    sim.step(f);
    expect(v.slotClip[k]).toBe(def.clipSize);
    expect(v.slotReserve[k]).toBe(def.reserve);
    sim.dispose();
  });

  it('revisão (B7): o golden pequeno do Treino com troca de arma', () => {
    const run = (): string => {
      const sim = createSim({ recipe: recipe('training'), map: flatMap(), humans: 1 });
      const f = createInputFrames();
      for (let t = 0; t < 600; t++) {
        f[0]!.primary = t < 120 ? 0 : t < 300 ? WEAPON_CODE.shotgun + 1 : t < 302 ? 0 : WEAPON_CODE.shotgun + 1;
        f[0]!.weapon = t < 200 ? WEAPON_SLOT.secondary : WEAPON_SLOT.primary;
        f[0]!.buttons = t % 40 < 6 ? BUTTON.fire : 0;
        sim.step(f);
      }
      const h = (sim.stateHash() >>> 0).toString(16).padStart(8, '0');
      sim.dispose();
      return h;
    };
    const a = run();
    expect(run()).toBe(a);
    expect(a).toBe(GOLDEN_TRAINING_SWAP_HASH);
  });
});

/** M13 (Q1b, revisão B7): o hash do Treino com a troca de arma (re-grave com o motivo se a sim do Treino mudar). */
const GOLDEN_TRAINING_SWAP_HASH = '602dd07d';
