import { createHeadlessMatch } from '@boboforces/ai';
import { builtinBotRef, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { BOT_CONTROLLER_BASE, WEAPON_CODE, type OwnerCommand } from '@boboforces/sim';
import { buildTestArena } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { createLocalDriver } from './local-driver.ts';

/** M9 (fase 4): as Ferramentas do Dono pelo driver local (sem UI): o comando, o log e o replay dele. */
const recipe: MatchRecipe = {
  format: MATCH_RECIPE_FORMAT,
  mode: 'warfare.tdm',
  map: 'test',
  seed: 3,
  match: { timeLimitS: 0, scoreLimit: 0 },
  teams: [
    { bots: [{ ref: builtinBotRef('normal'), count: 2 }] },
    { bots: [{ ref: builtinBotRef('normal'), count: 2 }] },
  ],
};
const owner = { reserve: 2 } as const;

describe('LocalDriver: as Ferramentas do Dono', () => {
  it('o comando vale no próximo tick, vai para o log e o log toca igual na partida headless', () => {
    const driver = createLocalDriver({ recipe, map: buildTestArena(), humans: 0, writeHumanFrame: () => {}, owner });
    const plan = new Map<number, OwnerCommand>([
      [100, { kind: 'spawnBot', team: 0, x: 16, y: 0.5, z: 16, yaw: 0 }],
      [200, { kind: 'freeze', entity: driver.sim.controllerEntity(BOT_CONTROLLER_BASE), on: true }],
      [300, { kind: 'setModifier', modifier: 'speed', on: true }],
    ]);
    for (let i = 0; i < 600; i++) {
      const cmd = plan.get(i);
      if (cmd !== undefined) expect(driver.command(cmd)).toBeGreaterThan(0);
      driver.update(1 / 60);
    }
    expect(driver.ownerLog.entries.map((e) => e.cmd.kind)).toEqual(['spawnBot', 'freeze', 'setModifier']);
    expect(driver.sim.view().owner!.frozen[driver.sim.controllerEntity(BOT_CONTROLLER_BASE) & 0xffff]).toBe(1);
    const headless = createHeadlessMatch({
      recipe,
      map: buildTestArena(),
      humans: 0,
      owner,
      ownerScript: driver.ownerLog.entries,
    });
    headless.run(driver.sim.tick);
    expect(headless.sim.stateHash()).toBe(driver.sim.stateHash());
    headless.dispose();
    driver.dispose();
    // Sem as ferramentas: -1 e nada no log.
    const plain = createLocalDriver({ recipe, map: buildTestArena(), humans: 0, writeHumanFrame: () => {} });
    expect(plain.command({ kind: 'setModifier', modifier: 'speed', on: true })).toBe(-1);
    expect(plain.ownerLog.entries).toHaveLength(0);
    plain.dispose();
  });
});

describe('LocalDriver: as ondas do Zombies (Z1)', () => {
  it('o `zombieRamp: false` dos benches chega à sim: a 1ª onda volta a ter 10 zumbis (com a rampa, 6)', () => {
    const zombies: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'zombies',
      map: 'test',
      seed: 3,
      teams: [{ bots: [{ ref: builtinBotRef('normal'), count: 1 }] }],
    };
    const firstWave = (zombieRamp?: boolean): number => {
      const driver = createLocalDriver({
        recipe: zombies,
        map: buildTestArena(),
        humans: 0,
        writeHumanFrame: () => {},
        zombies: 4,
        ...(zombieRamp !== undefined ? { zombieRamp } : {}),
      });
      const v = driver.sim.view();
      for (let i = 0; i < 20 * 60 && v.match.zombieWave === 0; i++) driver.update(1 / 60);
      const left = v.match.zombiesLeft;
      driver.dispose();
      return left;
    };
    expect(firstWave()).toBe(6);
    expect(firstWave(false)).toBe(10);
  });
});

describe('LocalDriver: as armas do 1º nascer (M14, E)', () => {
  it('`secondaries` e `melees` chegam à sim: o jogador nasce com a dupla e a marreta', () => {
    const driver = createLocalDriver({
      recipe: { ...recipe, teams: [{ humans: 1, bots: [] }, { bots: [] }] },
      map: buildTestArena(),
      humans: 1,
      writeHumanFrame: () => {},
      secondaries: [WEAPON_CODE.pocketShotgun],
      melees: [WEAPON_CODE.hammer],
    });
    const v = driver.sim.view();
    const at = (driver.sim.controllerEntity(0) & 0xffff) * WEAPON_SLOT_COUNT;
    expect([v.loadout[at + 1], v.loadout[at + 2]]).toEqual([WEAPON_CODE.pocketShotgun, WEAPON_CODE.hammer]);
    driver.dispose();
  });
});
