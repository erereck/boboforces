import { builtinBotRef, levelBot, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { BUTTON } from '@boboforces/input';
import { yawToU16 } from '@boboforces/shared';
import {
  BOT_CONTROLLER_BASE,
  entityIndex,
  MAX_CONTROLLERS,
  SIM_HZ,
  WEAPON_CODE,
  weaponDef,
  type SimEvent,
  type SimMap,
  type SimView,
} from '@boboforces/sim';
import { cellCenter, createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { createHeadlessMatch, type HeadlessMatch } from './headless.ts';
import { holdTrigger } from './weapon-acts.ts';

/** M14 (C): o bot com as armas de jeito próprio, contra um humano parado: usa o gatilho certo e mata com cada uma. */

const blocks = createTestBlocks();
const HUMAN_Z = 50;

function arena(botZ: number, wall: boolean): SimMap {
  const grid = createWorldGrid(40, 12, 240);
  fillBox(grid, 0, 0, 0, 39, 0, 239, makeCell(blocks.byKey('concrete')!.id));
  if (wall) fillBox(grid, 0, 1, 220, 39, 11, 221, makeCell(blocks.byKey('concrete')!.id));
  return {
    grid,
    blocks,
    spawns: [
      { x: cellCenter(20), y: 0.5, z: HUMAN_Z, yaw: 0, team: 0 },
      { x: cellCenter(20), y: 0.5, z: botZ, yaw: Math.PI, team: 1 },
    ],
  };
}

/** Um bot só com a arma `code`, a `distance` m do humano; roda até o 1º abate (ou `maxS`). */
function duel(
  code: number,
  distance: number,
  each?: (m: HeadlessMatch, bot: number) => void,
  maxS = 20,
  wall = false,
): SimEvent[] {
  const def = weaponDef(code)!;
  const melee = def.returns || def.meleeRangeM > 0;
  const primaries = new Array<number>(MAX_CONTROLLERS).fill(melee ? WEAPON_CODE.rifle : code);
  const recipe: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'test',
    seed: 5,
    teams: [{ humans: 1, bots: [] }, { bots: [{ ref: melee ? 'embedded:t' : builtinBotRef('normal'), count: 1 }] }],
    ...(melee
      ? {
          embeddedBots: [
            {
              ...levelBot('normal'),
              id: 't',
              name: 'Teste',
              rules: { ...levelBot('normal').rules, weapons: [def.id] },
            },
          ],
        }
      : { weapons: { allowed: [def.id] } }),
  };
  const log: SimEvent[] = [];
  const match = createHeadlessMatch({
    recipe,
    map: arena(HUMAN_Z - distance, wall),
    humans: 1,
    primaries,
    writeHumans: (f) => {
      f[0]!.yaw = yawToU16(0);
      f[0]!.buttons = 0;
    },
    onEvents: (events) => {
      for (const ev of events) log.push({ ...ev });
    },
  });
  const bot = entityIndex(match.sim.controllerEntity(BOT_CONTROLLER_BASE));
  for (let t = 0; t < maxS * SIM_HZ && !log.some((ev) => ev.type === 'kill'); t++) {
    match.step();
    each?.(match, bot);
  }
  match.dispose();
  return log;
}

describe('M14 (C): o bot e os jeitos novos de atirar', () => {
  it('a Kettle: ferve até o fim antes de soltar, e mata', () => {
    let peak = 0;
    const log = duel(WEAPON_CODE.chargeSniper, 25, (m, bot) => (peak = Math.max(peak, m.sim.view().charge[bot]!)));
    expect(peak).toBeGreaterThan(0.98);
    const kill = log.find((ev) => ev.type === 'kill')!;
    expect(kill.type === 'kill' && kill.weapon).toBe(WEAPON_CODE.chargeSniper);
  });

  it('a Kettle: o alvo some no meio da fervura e o bot não solta; sem ninguém por 3 s, apaga o fogo sem atirar', () => {
    let hidden = 0;
    let boiled = 0;
    let out = -1;
    const log = duel(
      WEAPON_CODE.chargeSniper,
      25,
      (m, bot) => {
        const v = m.sim.view();
        const human = entityIndex(m.sim.controllerEntity(0));
        if (hidden === 0 && v.charge[bot]! > 0.4) hidden = m.sim.tick;
        // Fora do mundo do bot: atrás do muro de fora, bem longe.
        if (hidden > 0) v.position.set([2, 0.5, 118], human * 3);
        if (hidden > 0 && v.charge[bot] === 1) boiled++;
        if (hidden > 0 && out < 0 && v.charge[bot] === 0) out = m.sim.tick - hidden;
      },
      12,
      true,
    );
    expect(hidden).toBeGreaterThan(0);
    expect(boiled).toBeGreaterThan(60);
    expect(out).toBeGreaterThan(2 * SIM_HZ);
    expect(log.filter((ev) => ev.type === 'shot')).toHaveLength(0);
  });

  it('o `holdTrigger`: segura a carga por qualquer caminho, pede a borda para começar e gira pela mira', () => {
    const view = { charge: [0.5, 0], spin: [0, 0] } as unknown as SimView;
    const kettle = weaponDef(WEAPON_CODE.chargeSniper)!;
    const blender = weaponDef(WEAPON_CODE.minigun)!;
    expect(holdTrigger(view, 0, kettle, BUTTON.sprint, false, 1, true)).toBe(BUTTON.sprint | BUTTON.fire);
    expect(holdTrigger(view, 0, kettle, BUTTON.fire, true, 0, true)).toBe(0);
    expect(holdTrigger(view, 0, kettle, 0, false, 5, true)).toBe(BUTTON.reload);
    expect(holdTrigger(view, 1, kettle, BUTTON.fire, false, 0, true)).toBe(0);
    expect(holdTrigger(view, 1, kettle, BUTTON.fire, false, 0, false)).toBe(BUTTON.fire);
    expect(holdTrigger(view, 0, blender, BUTTON.sprint, false, 1, false)).toBe(BUTTON.ads);
    expect(holdTrigger(view, 0, blender, BUTTON.sprint, false, 4, false)).toBe(BUTTON.sprint);
  });

  it('a Blender: segura o gatilho (o giro fica cheio enquanto atira)', () => {
    let full = 0;
    let low = 0;
    let shots = 0;
    const log = duel(WEAPON_CODE.minigun, 15, (m, bot) => {
      const v = m.sim.view();
      const shot = v.lastShotTick[bot] === m.sim.tick - 1;
      if (shot) shots++;
      if (v.spin[bot]! >= 1) full++;
      else if (shots > 0) low++;
    });
    expect(shots).toBeGreaterThan(5);
    expect(full).toBeGreaterThan(low);
    expect(log.some((ev) => ev.type === 'kill' && ev.weapon === WEAPON_CODE.minigun)).toBe(true);
  });

  it('o Comeback: joga de longe, não aperta o gatilho com ele fora da mão, e mata', () => {
    const log = duel(WEAPON_CODE.boomerang, 14, undefined, 40);
    const throws = log.filter((ev) => ev.type === 'projectile' && ev.action === 'launch');
    expect(throws.length).toBeGreaterThanOrEqual(1);
    expect(log.some((ev) => ev.type === 'melee')).toBe(false);
    expect(log.some((ev) => ev.type === 'kill' && ev.weapon === WEAPON_CODE.boomerang)).toBe(true);
  });

  it('a Hiccup, a Gumdrop, a Pinball e a Squeaky Hammer também', () => {
    for (const code of [
      WEAPON_CODE.burstRifle,
      WEAPON_CODE.stickyLauncher,
      WEAPON_CODE.ricochetRifle,
      WEAPON_CODE.hammer,
    ]) {
      const log = duel(code, 12, undefined, 40);
      expect(
        log.some((ev) => ev.type === 'kill' && ev.weapon === code),
        weaponDef(code)!.id,
      ).toBe(true);
    }
  });
});
