import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { cellCenter, createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE as C } from './config/weapons.ts';
import { entityIndex } from './entity.ts';
import { createSim, type Sim, type SimConfig } from './sim.ts';

/** M14 (E): a secundária e o corpo a corpo do 1º spawn (`SimConfig.secondaries` e `melees`), como a `primaries`. */
const blocks = createTestBlocks();

function start(config: Partial<SimConfig>, extra: Partial<MatchRecipe> = {}): Sim {
  const grid = createWorldGrid(40, 16, 120);
  fillBox(grid, 0, 0, 0, 39, 0, 119, makeCell(blocks.byKey('concrete')!.id));
  const recipe: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'test',
    seed: 17,
    match: { timeLimitS: 0, scoreLimit: 0 },
    teams: [
      { humans: 1, bots: [] },
      { humans: 1, bots: [] },
    ],
    ...extra,
  };
  const spawns = [
    { x: cellCenter(20), y: 0.5, z: 30, yaw: 0, team: 0 },
    { x: cellCenter(20), y: 0.5, z: 5, yaw: Math.PI, team: 1 },
  ];
  return createSim({ recipe, map: { grid, blocks, spawns }, humans: 2, ...config });
}

const hands = (sim: Sim, controller: number): number[] => {
  const k = entityIndex(sim.controllerEntity(controller)) * WEAPON_SLOT_COUNT;
  return Array.from(sim.view().loadout.slice(k, k + 3));
};

describe('M14 (E): as armas do 1º spawn', () => {
  const sides = { secondaries: [C.pocketShotgun], melees: [C.hammer] };

  it('nasce com as três; quem não tem escolha segue de pistola e faca', () => {
    const sim = start({ primaries: [C.burstRifle], ...sides });
    expect(hands(sim, 0)).toEqual([C.burstRifle, C.pocketShotgun, C.hammer]);
    expect(hands(sim, 1)).toEqual([C.rifle, C.pistol, C.knife]);
  });

  it('sem elas, ou com um código de outro slot, nada muda: nem o hash', () => {
    const base = start({}).stateHash();
    expect(start({ secondaries: [], melees: [] }).stateHash()).toBe(base);
    expect(start({ secondaries: [C.hammer, C.smg], melees: [C.revolver, 199] }).stateHash()).toBe(base);
    expect(start(sides).stateHash()).not.toBe(base);
  });

  it('as regras da partida ganham: a arma fora da lista e os modos em que se compra', () => {
    expect(hands(start(sides, { weapons: { allowed: ['rifle', 'pistol', 'knife'] } }), 0)).toEqual([
      C.rifle,
      C.pistol,
      C.knife,
    ]);
    expect(hands(start(sides, { mode: 'strike' }), 0).slice(1)).toEqual([C.pistol, C.knife]);
  });
});
