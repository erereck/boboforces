import { builtinBotRef, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { createInputFrames, createSim, METRICS, type SimView } from '@boboforces/sim';
import {
  BLOCK_FLAG,
  createBlockRegistry,
  createWorldGrid,
  fillBox,
  makeCell,
  TEST_BLOCK_DEFS,
  type WorldGrid,
} from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { createReticleState, enemyAtReticle, RETICLE, stepReticle } from './reticle.ts';

// Os blocos de teste e o arbusto (a folhagem que balança: não segura bala nem vista na sim).
const blocks = createBlockRegistry([
  ...TEST_BLOCK_DEFS,
  {
    key: 'bush',
    shape: 'cross',
    faces: [4, 4, 4, 4, 4, 4],
    flags: BLOCK_FLAG.cutout | BLOCK_FLAG.swaysInWind,
    frames: 1,
    stepSound: '',
  },
]);
const bush = makeCell(blocks.byKey('bush')!.id);
const concrete = makeCell(blocks.byKey('concrete')!.id);
const EYE = METRICS.eyeHeight;

/** Você em (10, 0,5, 30) olhando para −Z; o bot do time `botTeam` em (10, 0,5, 10). */
function scene(botTeam: number, build?: (grid: WorldGrid) => void): SimView {
  const grid = createWorldGrid(40, 12, 80);
  fillBox(grid, 0, 0, 0, 39, 0, 79, concrete);
  build?.(grid);
  const bots = { bots: [{ ref: builtinBotRef('normal'), count: 1 }] };
  const recipe: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'test',
    seed: 1,
    teams: botTeam === 0 ? [{ humans: 1, ...bots }, { bots: [] }] : [{ humans: 1, bots: [] }, bots],
  };
  const spawns = [
    { x: 10, y: 0.5, z: 30, yaw: 0, team: 0 },
    { x: 10, y: 0.5, z: 10, yaw: 0, team: botTeam },
  ];
  const sim = createSim({ recipe, map: { grid, blocks, spawns }, humans: 1 });
  sim.step(createInputFrames());
  return sim.view();
}

function bot(v: SimView): number {
  for (let i = 0; i < v.count; i++) if (v.alive[i] === 1 && i !== 0 && v.kind[i] === v.kind[0]) return i;
  return -1;
}

describe('a retícula que reage (M13, Q1b)', () => {
  const eyeY = 0.5 + EYE;
  const pitch = Math.atan2(1.4 - eyeY, 20);
  const at = (v: SimView, yaw: number, maxM = 80, hidden: Uint8Array | null = null): boolean =>
    enemyAtReticle(v, 0, false, 10, eyeY, 30, 10, eyeY, 30, yaw, pitch, maxM, hidden);

  it('acende no inimigo à vista e ao alcance; não fora da linha, nem atrás da parede, nem longe demais', () => {
    const v = scene(1);
    expect(at(v, 0)).toBe(true);
    expect(at(v, 0.3)).toBe(false);
    // Alcance da arma de 15 m: o inimigo a 20 m não acende.
    expect(at(v, 0, 15)).toBe(false);
    const walled = scene(1, (grid) => fillBox(grid, 0, 1, 40, 39, 10, 40, concrete));
    expect(at(walled, 0)).toBe(false);
  });

  it('revisão: o arbusto na frente (só a retícula para nele; a sim não muda) não acende', () => {
    // Arbusto em z = 12 (1 m na frente do adversário), da altura do pé até 2 m.
    const bushed = scene(1, (grid) => fillBox(grid, 0, 1, 24, 39, 4, 24, bush));
    expect(at(bushed, 0)).toBe(false);
  });

  it('o colega não acende; o invisível do caos também não', () => {
    expect(at(scene(0), 0)).toBe(false);
    const v = scene(1);
    const hidden = new Uint8Array(v.count);
    hidden[bot(v)] = 1;
    expect(at(v, 0, 80, hidden)).toBe(false);
  });

  it('a cor segura um pouco fora do alvo; com Reduzir efeitos, no máximo 3 trocas por segundo', () => {
    const st = createReticleState();
    expect(stepReticle(st, true, 1 / 60, false)).toBe(true);
    expect(stepReticle(st, false, 1 / 60, false)).toBe(true);
    expect(stepReticle(st, false, RETICLE.holdS, false)).toBe(false);
    // Reduzido: entra e sai de 1 em 1 quadro; troca de cor no máximo a cada `reducedHoldS`.
    const r = createReticleState();
    let changes = 0;
    let last = false;
    for (let i = 0; i < 60; i++) {
      const now = stepReticle(r, i % 2 === 0, 1 / 60, true);
      if (now !== last) changes++;
      last = now;
    }
    expect(changes).toBeLessThanOrEqual(3);
  });
});
