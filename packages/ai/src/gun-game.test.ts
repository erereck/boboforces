import { builtinBotRef, MATCH_RECIPE_FORMAT, type BotLevel, type MatchRecipe } from '@boboforces/format';
import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { createRng, yawToU16 } from '@boboforces/shared';
import { BOT_CONTROLLER_BASE, ENTITY_FLAG, SIM_HZ, WEAPON_CODE, WEAPON_SLOT, type SimMap } from '@boboforces/sim';
import { cellCenter, createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { AI_GUN_GAME, AI_KNIFE } from './config.ts';
import type { AiContext } from './context.ts';
import { chooseLadderSlot, ladderPrey, ladderSlot } from './gun-game.ts';
import { createHeadlessMatch, type HeadlessMatch } from './headless.ts';
import { PathFollower } from './paths.ts';
import { SoldierBrain, SoldierTiming } from './soldier.ts';

/** M14 (G): a faca do bot no Gun Game e o passeio atrás de quem está no último degrau. */

const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);
const HUMAN_Z = 35;
const timing = new SoldierTiming(SIM_HZ);

function arena(gap: number): SimMap {
  const grid = createWorldGrid(40, 12, 80);
  fillBox(grid, 0, 0, 0, 39, 0, 79, concrete);
  return {
    grid,
    blocks,
    spawns: [
      { x: cellCenter(20), y: 0.5, z: HUMAN_Z, yaw: 0, team: 0 },
      { x: cellCenter(20), y: 0.5, z: HUMAN_Z - gap, yaw: Math.PI, team: 1 },
    ],
  };
}

/** Um humano parado, virado para o bot (ou de costas), e um bot a `gap` m, na escada `ladder`. */
function duel(ladder: readonly string[], gap: number, level: BotLevel = 'normal', humanYaw = 0): HeadlessMatch {
  const recipe: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'test',
    seed: 3,
    match: { timeLimitS: 0, scoreLimit: 0 },
    weapons: { ladder, ammo: 'infiniteReserve' },
    players: { spawnProtectionS: 0 },
    teams: [{ humans: 1, bots: [] }, { bots: [{ ref: builtinBotRef(level), count: 1 }] }],
  };
  return createHeadlessMatch({
    recipe,
    map: arena(gap),
    humans: 1,
    writeHumans: (f) => {
      f[0]!.yaw = yawToU16(humanYaw);
      f[0]!.buttons = 0;
    },
  });
}

/** [humano, bot]. */
function pair(m: HeadlessMatch): [number, number] {
  const v = m.sim.view();
  const at = (c: number): number => [...Array(v.count).keys()].find((e) => v.alive[e] === 1 && v.controller[e] === c)!;
  return [at(0), at(BOT_CONTROLLER_BASE)];
}

function brain(level: BotLevel, target: number): SoldierBrain {
  const b = new SoldierBrain(0, BOT_CONTROLLER_BASE, level, createRng(1), timing, new PathFollower(0));
  b.target = target;
  return b;
}

describe('M14 (G): a faca do bot no Gun Game', () => {
  it('colado, qualquer um saca; o N1+ também com o pente vazio, de costas e com a arma ruim de perto', () => {
    const slot = (
      ladder: readonly string[],
      level: BotLevel,
      dist: number,
      opts: { empty?: boolean; reloading?: boolean; back?: boolean; held?: boolean } = {},
    ): number => {
      const m = duel(ladder, 3, level);
      const v = m.sim.view();
      const [human, bot] = pair(m);
      // O bot está no −Z do humano: yaw 0 olha para ele; π dá as costas.
      v.yaw[human] = opts.back === true ? Math.PI : 0;
      if (opts.empty === true) v.slotClip[bot * WEAPON_SLOT_COUNT + ladderSlot(v, bot)] = 0;
      if (opts.reloading === true) v.flags[bot] = v.flags[bot]! | ENTITY_FLAG.reloading;
      const b = brain(level, human);
      if (opts.held === true) b.wantSlot = WEAPON_SLOT.melee;
      chooseLadderSlot(v, b, bot, dist);
      m.dispose();
      return b.wantSlot;
    };
    const { primary, secondary, melee } = WEAPON_SLOT;
    const near = AI_KNIFE.switchM - 0.2;
    expect(slot(['rifle', 'knife'], 'vibe', near)).toBe(melee);
    expect(slot(['rifle', 'knife'], 'vibe', 2.5, { empty: true, back: true })).toBe(primary);
    expect(slot(['rifle', 'knife'], 'normal', 2.5)).toBe(primary);
    expect(slot(['rifle', 'knife'], 'normal', 2.5, { empty: true })).toBe(melee);
    expect(slot(['rifle', 'knife'], 'normal', 3.5, { back: true })).toBe(melee);
    expect(slot(['rifle', 'knife'], 'normal', AI_GUN_GAME.behindM + 0.5, { back: true })).toBe(primary);
    expect(slot(['sniper', 'knife'], 'normal', 3.5)).toBe(melee);
    // M14 (B): a besta também (na escada ela briga de perto, `ladderM`).
    expect(slot(['sniper.crossbow', 'knife'], 'normal', 3.5)).toBe(melee);
    expect(slot(['sniper.crossbow', 'knife'], 'normal', 6)).toBe(primary);
    // A escopeta de perto é melhor que a faca.
    expect(slot(['shotgun', 'knife'], 'normal', near)).toBe(primary);
    expect(slot(['shotgun', 'knife'], 'normal', near, { empty: true })).toBe(melee);
    // Recarregando ou já de faca na mão, com cartucho no pente, é ela.
    expect(slot(['shotgun', 'knife'], 'normal', near, { reloading: true })).toBe(primary);
    expect(slot(['shotgun.auto', 'knife'], 'normal', near, { held: true, back: true })).toBe(primary);
    // A Party Popper mata de colado; a Big Sneeze (escopeta que só empurra) não.
    expect(slot(['pistol.pocket', 'knife'], 'normal', near)).toBe(secondary);
    expect(slot(['shotgun.air', 'knife'], 'normal', near)).toBe(melee);
    // No degrau da marreta, a mão é ela.
    expect(slot(['knife.hammer', 'knife'], 'normal', 10)).toBe(melee);
    expect(slot(['rifle', 'knife'], 'normal', 2.5, { reloading: true })).toBe(melee);
    // Com a faca na mão, uma folga antes de largar; longe, a arma do nível (a pistola no slot dela).
    expect(slot(['pistol', 'knife'], 'normal', AI_KNIFE.switchM + 1, { held: true })).toBe(melee);
    expect(slot(['pistol', 'knife'], 'normal', 8, { held: true })).toBe(secondary);
  });

  it('sem a faca reserva (stab desligado) ou no degrau de corpo a corpo, a mão é a do nível', () => {
    const m = duel(['knife', 'rifle'], 3);
    const v = m.sim.view();
    const [human, bot] = pair(m);
    const b = brain('normal', human);
    chooseLadderSlot(v, b, bot, 20);
    expect(b.wantSlot).toBe(WEAPON_SLOT.melee);
    m.dispose();
  });

  it('de sniper a 5 m, atira (a faca do lado não segura o gatilho); depois da facada, volta à arma do nível', () => {
    const m = duel(['sniper', 'rifle', 'smg', 'knife'], 5);
    const [, bot] = pair(m);
    const v = m.sim.view();
    let shots = 0;
    for (let i = 0; i < 8 * SIM_HZ && v.points[bot] === 0; i++) {
      const clip = v.slotClip[bot * WEAPON_SLOT_COUNT]!;
      m.step();
      if (v.slotClip[bot * WEAPON_SLOT_COUNT]! < clip) shots++;
    }
    expect(v.points[bot]).toBeGreaterThan(0);
    expect(shots).toBeGreaterThan(0);
    m.dispose();

    const close = duel(['rifle', 'smg', 'rifle.dmr', 'lmg', 'shotgun', 'knife'], 1.2, 'normal', Math.PI);
    const [human, stabber] = pair(close);
    const w = close.sim.view();
    let knifed = false;
    for (let i = 0; i < 8 * SIM_HZ && w.points[stabber] === 0; i++) {
      close.step();
      if (w.weapon[stabber] === WEAPON_CODE.knife) knifed = true;
    }
    expect(knifed).toBe(true);
    expect(w.points[stabber]).toBeGreaterThan(0);
    // Com o alvo morto (à espera do respawn), a faca não fica na mão.
    for (let i = 0; i < SIM_HZ; i++) close.step();
    expect(w.weapon[stabber]).toBe(w.ladder!.weapons[w.points[stabber]!]);
    expect(human).toBeGreaterThanOrEqual(0);
    close.dispose();
  });

  it('o passeio atrás do último degrau: só com alguém lá, mais nos espertos, nunca no N0', () => {
    const m = duel(['rifle', 'smg', 'knife'], 20);
    const v = m.sim.view();
    const [human, bot] = pair(m);
    const c = {
      view: v,
      living: (i: number) => v.alive[i] === 1,
      hostile: (a: number, b: number) => v.team[a] !== v.team[b],
    } as unknown as AiContext;
    const share = (level: BotLevel): number => {
      const b = brain(level, -1);
      let n = 0;
      for (let i = 0; i < 1000; i++) if (ladderPrey(c, b, bot) === human) n++;
      return n / 1000;
    };
    expect(share('tryhard')).toBe(0);
    v.points[human] = 2;
    expect(share('vibe')).toBe(0);
    const [normal, tryhard] = [share('normal'), share('tryhard')];
    expect(normal).toBeGreaterThan(0.15);
    expect(tryhard).toBeGreaterThan(normal);
    expect(tryhard).toBeLessThan(0.7);
    m.dispose();
  });
});
