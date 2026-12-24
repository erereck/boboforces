import { builtinBotRef, MATCH_RECIPE_FORMAT, type BotLevel, type MatchRecipe } from '@boboforces/format';
import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { yawToU16 } from '@boboforces/shared';
import {
  ARSENAL,
  BOT_CONTROLLER_BASE,
  DEFAULT_PRIMARY,
  entityIndex,
  isPrimaryWeapon,
  MAX_CONTROLLERS,
  SIM_HZ,
  WEAPON_CODE,
  WEAPON_FIRE,
  weaponDef,
  WEAPONS_M14,
  type SimEvent,
  type SimMap,
} from '@boboforces/sim';
import { cellCenter, createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { createHeadlessMatch, type HeadlessMatch } from './headless.ts';
import { BOT_PRIMARY_WEIGHTS, BOT_PRIMARY_WEIGHTS_EASY, botPrimaries, botPrimary } from './weapons.ts';

/**
 * M2, fase 1d: a IA usa as armas novas (gameplay.md §4.3: "nenhuma arma entra sem o bot saber quando usá-la"). Um
 * humano parado (controlador 0) e um bot Normal (controlador 4) frente a frente num chão aberto.
 */

const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);
const HUMAN_Z = 35;

function arena(botZ: number): SimMap {
  const grid = createWorldGrid(40, 12, 80);
  fillBox(grid, 0, 0, 0, 39, 0, 79, concrete);
  return {
    grid,
    blocks,
    spawns: [
      { x: cellCenter(20), y: 0.5, z: HUMAN_Z, yaw: 0, team: 0 },
      { x: cellCenter(20), y: 0.5, z: botZ, yaw: Math.PI, team: 1 },
    ],
  };
}

function duelRecipe(seed = 3, hp?: number): MatchRecipe {
  return {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'test',
    seed,
    // M12 (fase 7a): sem a proteção de spawn (o bot não mira no protegido; estes testes são do uso das armas).
    players: { spawnProtectionS: 0, ...(hp !== undefined ? { hp } : {}) },
    teams: [{ humans: 1, bots: [] }, { bots: [{ ref: builtinBotRef('normal'), count: 1 }] }],
  };
}

/** Bot com a primária `primary` a `distance` m do humano parado; `onEvents` vê os eventos de cada tick. */
function botVsDummy(
  primary: number,
  distance: number,
  onEvents: (events: readonly SimEvent[], match: HeadlessMatch) => void,
  hp?: number,
): HeadlessMatch {
  const primaries = new Array<number>(MAX_CONTROLLERS).fill(WEAPON_CODE.rifle);
  primaries[BOT_CONTROLLER_BASE] = primary;
  let self: HeadlessMatch | null = null;
  const match = createHeadlessMatch({
    recipe: duelRecipe(3, hp),
    map: arena(HUMAN_Z - distance),
    humans: 1,
    primaries,
    writeHumans: (f) => {
      f[0]!.yaw = yawToU16(0);
      f[0]!.buttons = 0;
    },
    onEvents: (events) => {
      if (self) onEvents(events, self);
    },
  });
  self = match;
  return match;
}

describe('primária dos bots', () => {
  it('sorteio determinístico, só primárias, perto dos pesos; humanos ficam com a padrão', () => {
    const counts = new Map<number, number>();
    for (let seed = 0; seed < 400; seed++) {
      for (let c = BOT_CONTROLLER_BASE; c < BOT_CONTROLLER_BASE + 10; c++) {
        const p = botPrimary(seed, c);
        expect(botPrimary(seed, c)).toBe(p);
        expect(isPrimaryWeapon(p)).toBe(true);
        counts.set(p, (counts.get(p) ?? 0) + 1);
      }
    }
    for (const w of BOT_PRIMARY_WEIGHTS) {
      const share = ((counts.get(w.code) ?? 0) / 4000) * 100;
      expect(Math.abs(share - w.weight), `código ${w.code}: ${share.toFixed(1)}%`).toBeLessThan(3);
    }
    const r = duelRecipe(77);
    const list = botPrimaries(r, 1);
    expect(list.length).toBe(MAX_CONTROLLERS);
    expect(list[0]).toBe(DEFAULT_PRIMARY);
    expect(list[BOT_CONTROLLER_BASE]).toBe(botPrimary(77, BOT_CONTROLLER_BASE));
  });
});

describe('M14 (B): as armas novas na mão dos bots', () => {
  it('os pesos somam 100, toda primária nova aparece (40%), e os níveis fáceis ficam sem as de explosão e a chaleira', () => {
    const fresh = WEAPONS_M14.filter((w) => isPrimaryWeapon(w.code));
    const sum = (list: typeof BOT_PRIMARY_WEIGHTS, pick: (code: number) => boolean): number =>
      list.reduce((a, w) => a + (pick(w.code) ? w.weight : 0), 0);
    for (const list of [BOT_PRIMARY_WEIGHTS, BOT_PRIMARY_WEIGHTS_EASY]) {
      expect(sum(list, () => true)).toBe(100);
      expect(sum(list, (c) => fresh.some((w) => w.code === c))).toBe(40);
      for (const w of list) expect(isPrimaryWeapon(w.code), String(w.code)).toBe(true);
    }
    for (const w of fresh) {
      expect(
        sum(BOT_PRIMARY_WEIGHTS, (c) => c === w.code),
        w.id,
      ).toBeGreaterThan(0);
      const hard = w.fire === WEAPON_FIRE.projectile || w.chargeS > 0;
      expect(sum(BOT_PRIMARY_WEIGHTS_EASY, (c) => c === w.code) > 0, w.id).toBe(!hard);
    }
  });
});

describe('M14 (B, revisão): com lista de armas, a mistura continua', () => {
  const M10 = ['rifle.dmr', 'shotgun.auto', 'sniper.crossbow', 'rocket.grenade-launcher'];
  const old = ARSENAL.filter((w) => w.code < WEAPON_CODE.burstRifle).map((w) => w.id);
  const fresh = WEAPONS_M14.map((w) => w.id);
  /** As primárias de 600 bots (60 sementes, 2 times de 5), em fração por código. */
  const mix = (level: BotLevel, extra: Partial<MatchRecipe>, weapons?: string[]): Map<number, number> => {
    const counts = new Map<number, number>();
    for (let seed = 1; seed <= 60; seed++) {
      const team = { bots: [{ ref: builtinBotRef(level), count: 5 }], ...(weapons ? { weapons } : {}) };
      const r: MatchRecipe = { ...duelRecipe(seed), teams: [team, team], ...extra };
      const list = botPrimaries(r, 0);
      for (let i = 0; i < 10; i++) {
        const code = list[BOT_CONTROLLER_BASE + i]!;
        counts.set(code, (counts.get(code) ?? 0) + 1 / 600);
      }
    }
    return counts;
  };
  /** Cada arma da tabela que a lista deixa sai na proporção do peso dela; nenhuma outra sai. */
  const expectWeights = (got: Map<number, number>, table: typeof BOT_PRIMARY_WEIGHTS, allowed: string[]): void => {
    const pool = table.filter((w) => allowed.includes(weaponDef(w.code)!.id));
    const total = pool.reduce((a, w) => a + w.weight, 0);
    expect([...got.keys()].filter((c) => !pool.some((w) => w.code === c))).toEqual([]);
    for (const w of pool) {
      const p = w.weight / total;
      // 4 desvios da binomial de 600.
      const slack = 4 * Math.sqrt((p * (1 - p)) / 600);
      expect(Math.abs((got.get(w.code) ?? 0) - p), `${weaponDef(w.code)!.id} ${p.toFixed(2)}`).toBeLessThan(slack);
    }
  };

  it('600 bots por lista: só as permitidas, na proporção dos pesos (na partida, no time e no nível fácil)', () => {
    for (const allowed of [fresh, old, ['rifle', 'shotgun', 'pistol', 'knife'], ['sniper', 'rocket', 'smg.beam']]) {
      expectWeights(mix('normal', { weapons: { allowed } }), BOT_PRIMARY_WEIGHTS, allowed);
      expectWeights(mix('vibe', { weapons: { allowed } }), BOT_PRIMARY_WEIGHTS_EASY, allowed);
    }
    // A mais comum não passa da metade nem com só as novas (64% de Hiccup antes) nem com as 14 antigas (56% de fuzil).
    for (const allowed of [fresh, old])
      expect(Math.max(...mix('normal', { weapons: { allowed } }).values())).toBeLessThan(0.36);
    // No Sandbox, a lista do time; e a da partida por cima dela.
    expectWeights(mix('normal', { mode: 'sandbox' }, fresh), BOT_PRIMARY_WEIGHTS, fresh);
    const both = mix('normal', { mode: 'sandbox', weapons: { allowed: ['rifle', 'smg', 'rifle.burst'] } }, old);
    expectWeights(both, BOT_PRIMARY_WEIGHTS, ['rifle', 'smg']);
  });

  it('nenhuma da tabela na lista (as do M10; só foguete no nível fácil): as permitidas, com a mesma chance', () => {
    const got = mix('normal', { weapons: { allowed: [...M10, 'knife'] } });
    expect([...got.keys()].map((c) => weaponDef(c)!.id).sort()).toEqual([...M10].sort());
    for (const p of got.values()) expect(Math.abs(p - 0.25)).toBeLessThan(0.08);
    expect([...mix('vibe', { weapons: { allowed: ['rocket', 'knife'] } }).keys()]).toEqual([WEAPON_CODE.rocket]);
    // Lista sem primária: o código não importa (o bot nasce sem ela), mas o sorteio não quebra.
    expect(mix('normal', { weapons: { allowed: ['pistol', 'knife'] } }).size).toBe(1);
  });

  it('a sim respeita o sorteio: o bot nasce com a primária dele, não com a 1ª permitida', () => {
    const r: MatchRecipe = {
      ...duelRecipe(5),
      weapons: { allowed: fresh },
      teams: [{ bots: [{ ref: builtinBotRef('normal'), count: 5 }] }, { bots: [] }],
    };
    const list = botPrimaries(r, 0);
    const m = createHeadlessMatch({ recipe: r, map: arena(10), humans: 0 });
    const v = m.sim.view();
    const born = [0, 1, 2, 3, 4].map(
      (i) => v.loadout[entityIndex(m.sim.controllerEntity(BOT_CONTROLLER_BASE + i)) * WEAPON_SLOT_COUNT],
    );
    expect(born).toEqual(list.slice(BOT_CONTROLLER_BASE, BOT_CONTROLLER_BASE + 5));
    expect(new Set(born).size).toBeGreaterThan(1);
    m.dispose();
  });
});

describe('uso das armas', () => {
  it('foguete a 20 m: lança, explode e mata o alvo parado', () => {
    let launches = 0;
    let kills = 0;
    const match = botVsDummy(WEAPON_CODE.rocket, 20, (events, m) => {
      for (const ev of events) {
        if (ev.type === 'projectile' && ev.action === 'launch') launches++;
        if (ev.type === 'kill' && ev.victim === m.sim.controllerEntity(0)) kills++;
      }
    });
    for (let t = 0; t < 12 * SIM_HZ && kills === 0; t++) match.step();
    expect(launches).toBeGreaterThan(0);
    expect(kills).toBe(1);
    match.dispose();
  });

  it('foguete a 3 m: troca para a pistola e atira várias vezes com ela (o gatilho solta entre os tiros)', () => {
    const switches: number[] = [];
    let pistolShots = 0;
    let rockets = 0;
    const match = botVsDummy(
      WEAPON_CODE.rocket,
      3,
      (events, m) => {
        const bot = m.sim.controllerEntity(BOT_CONTROLLER_BASE);
        for (const ev of events) {
          if (ev.type === 'weapon' && ev.action === 'switch' && ev.entity === bot) switches.push(ev.weapon);
          if (ev.type === 'shot' && ev.shooter === bot && ev.weapon === WEAPON_CODE.pistol) pistolShots++;
          if (ev.type === 'projectile' && ev.action === 'launch' && ev.owner === bot) rockets++;
        }
        // M12 (fase 7a): sem a proteção de spawn, a vida alta segura o humano a 3 m (morto, ele renasceria longe).
      },
      1000,
    );
    match.run(6 * SIM_HZ);
    expect(switches).toContain(WEAPON_CODE.pistol);
    expect(pistolShots).toBeGreaterThan(2);
    expect(rockets).toBe(0);
    match.dispose();
  });

  it('sniper a 30 m: todo tiro sai com o ADS completo', () => {
    let shots = 0;
    let unscoped = 0;
    const match = botVsDummy(WEAPON_CODE.sniper, 30, (events, m) => {
      const bot = m.sim.controllerEntity(BOT_CONTROLLER_BASE);
      for (const ev of events) {
        if (ev.type !== 'shot' || ev.shooter !== bot) continue;
        shots++;
        if (m.sim.view().adsAmount[entityIndex(bot)]! < 0.95) unscoped++;
      }
    });
    match.run(8 * SIM_HZ);
    expect(shots).toBeGreaterThan(0);
    expect(unscoped).toBe(0);
    match.dispose();
  });

  it('colado no alvo: troca o fuzil pela faca e golpeia', () => {
    const switches: number[] = [];
    let stabs = 0;
    const match = botVsDummy(WEAPON_CODE.rifle, 1.2, (events, m) => {
      const bot = m.sim.controllerEntity(BOT_CONTROLLER_BASE);
      for (const ev of events) {
        if (ev.type === 'weapon' && ev.action === 'switch' && ev.entity === bot) switches.push(ev.weapon);
        if (ev.type === 'melee' && ev.attacker === bot && ev.target === m.sim.controllerEntity(0)) stabs++;
      }
    });
    match.run(5 * SIM_HZ);
    expect(switches).toContain(WEAPON_CODE.knife);
    expect(stabs).toBeGreaterThan(0);
    match.dispose();
  });

  it('primária sem munição: vai para a pistola', () => {
    let pistolShots = 0;
    const match = botVsDummy(WEAPON_CODE.shotgun, 40, (events, m) => {
      const bot = m.sim.controllerEntity(BOT_CONTROLLER_BASE);
      for (const ev of events)
        if (ev.type === 'shot' && ev.shooter === bot && ev.weapon === WEAPON_CODE.pistol) pistolShots++;
    });
    // Esvazia a escopeta do bot por fora (pente e reserva), como se tivesse gastado tudo.
    const v = match.sim.view();
    const k = entityIndex(match.sim.controllerEntity(BOT_CONTROLLER_BASE)) * WEAPON_SLOT_COUNT;
    (v.slotClip as Uint16Array)[k] = 0;
    (v.slotReserve as Uint16Array)[k] = 0;
    match.run(6 * SIM_HZ);
    expect(pistolShots).toBeGreaterThan(0);
    match.dispose();
  });
});
