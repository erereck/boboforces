import { BUILTIN_BOTS, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { BUTTON, FRAME_HUMAN, WEAPON_SLOT_COUNT, type InputFrame } from '@boboforces/input';
import { BitReader, BitWriter, yawToU16 } from '@boboforces/shared';
import { cellCenter, createTestBlocks, createWorldGrid, fillBox, makeCell, type MapSpawn } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE, WEAPON_SLOT } from './config/weapons.ts';
import { SIM_HZ } from './constants.ts';
import { WEAPON_NONE } from './context.ts';
import { ENTITY_FLAG, entityIndex, NULL_ENTITY } from './entity.ts';
import type { LadderEvent, SimEvent, WeaponEvent } from './events.ts';
import { createInputFrames } from './loop.ts';
import { matchLimits } from './recipe.ts';
import { createSim, type Sim, type SimMap } from './sim.ts';
import { GUN_GAME, ladderLeader, ladderLevel, ladderTop, onLastRung } from './systems/gun-game.ts';

/**
 * M14 (G): a escada do Gun Game na sim. Humanos num chão plano, postos frente a frente à mão (a view divide os arrays
 * com o estado): a arma do nível e a faca do lado, a facada, o empurrãozinho, o último degrau e os mesmos ticks.
 */
const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);
const F = ENTITY_FLAG;

function flatMap(): SimMap {
  const grid = createWorldGrid(80, 16, 80);
  fillBox(grid, 0, 0, 0, 79, 0, 79, concrete);
  const spawns: MapSpawn[] = [10, 30, 50, 70].map((x) => ({
    x: cellCenter(x),
    y: 0.5,
    z: cellCenter(40),
    yaw: 0,
    team: -1,
  }));
  return { grid, blocks, spawns };
}

const LADDER = ['rifle', 'smg', 'shotgun', 'pistol', 'rocket', 'knife'];

const recipe = (extra: Partial<MatchRecipe> = {}): MatchRecipe => ({
  format: MATCH_RECIPE_FORMAT,
  mode: 'warfare.ffa',
  map: 'test',
  seed: 5,
  match: { timeLimitS: 0, scoreLimit: 0 },
  players: { respawnS: 1, spawnProtectionS: 0 },
  weapons: { ladder: LADDER, ammo: 'infiniteReserve' },
  teams: [{ humans: 'all', bots: [] }],
  ...extra,
});

interface Stage {
  readonly sim: Sim;
  readonly frames: InputFrame[];
  readonly e: readonly number[];
  step(n?: number): void;
  /** Os eventos juntados desde o último `take`. */
  take(): SimEvent[];
}

function stage(r: MatchRecipe = recipe(), humans = 3): Stage {
  const sim = createSim({ recipe: r, map: flatMap(), humans });
  const frames = createInputFrames();
  const log: SimEvent[] = [];
  const step = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      // Quadros de humano: o pedido de arma velho fica travado depois da troca da sim (`hand.ts`).
      for (const f of frames) f.buttons |= FRAME_HUMAN;
      sim.step(frames);
      const out: SimEvent[] = [];
      sim.drainEvents(out);
      for (const ev of out) log.push({ ...ev });
    }
  };
  // A contagem inicial.
  for (let i = 0; i < 10 * SIM_HZ && sim.view().match.phase === 'warmup'; i++) step();
  step();
  log.length = 0;
  const e = Array.from({ length: humans }, (_, c) => entityIndex(sim.controllerEntity(c)));
  return { sim, frames, e, step, take: () => log.splice(0) };
}

/** Põe `a` a 1 m de `b`, um olhando para o outro (`back`: `b` de costas), com `b` por um fio se `weak`. */
function faceOff(s: Stage, a: number, b: number, opts: { back?: boolean; weak?: boolean } = {}): void {
  const v = s.sim.view();
  const ea = s.e[a]!;
  const eb = s.e[b]!;
  v.position[eb * 3] = v.position[ea * 3]!;
  v.position[eb * 3 + 1] = v.position[ea * 3 + 1]!;
  v.position[eb * 3 + 2] = v.position[ea * 3 + 2]! - 1;
  s.frames[a]!.yaw = yawToU16(0);
  s.frames[b]!.yaw = yawToU16(opts.back ? 0 : Math.PI);
  if (opts.weak) v.health[eb] = 1;
}

const ladders = (events: readonly SimEvent[]): LadderEvent[] =>
  events.filter((ev): ev is LadderEvent => ev.type === 'ladder');
const loadout = (s: Stage, c: number): number[] => {
  const k = s.e[c]! * WEAPON_SLOT_COUNT;
  return [...s.sim.view().loadout.subarray(k, k + WEAPON_SLOT_COUNT)];
};
const setLevel = (s: Stage, c: number, level: number): void => {
  s.sim.view().points[s.e[c]!] = level;
};

/** `a` saca a faca e golpeia `b` (por um fio) até ele cair; os botões ficam soltos no fim. */
function stab(s: Stage, a: number, b: number): void {
  s.frames[a]!.weapon = WEAPON_SLOT.melee;
  for (let i = 0; i < SIM_HZ; i++) {
    faceOff(s, a, b, { weak: true });
    s.frames[a]!.buttons = i > 0.5 * SIM_HZ ? BUTTON.fire : 0;
    s.step();
    if ((s.sim.view().flags[s.e[b]!]! & F.dead) !== 0) break;
  }
  s.frames[a]!.buttons = 0;
  expect((s.sim.view().flags[s.e[b]!]! & F.dead) !== 0).toBe(true);
}

/** `a` atira em `b` (por um fio) com a arma do nível até ele cair. */
function shoot(s: Stage, a: number, b: number): void {
  for (let i = 0; i < 2 * SIM_HZ; i++) {
    faceOff(s, a, b, { weak: true });
    s.frames[a]!.buttons = i % 2 === 0 ? BUTTON.fire : 0;
    s.step();
    if ((s.sim.view().flags[s.e[b]!]! & F.dead) !== 0) break;
  }
  s.frames[a]!.buttons = 0;
  expect((s.sim.view().flags[s.e[b]!]! & F.dead) !== 0).toBe(true);
}

describe('M14 (G): a escada do Gun Game', () => {
  it('a arma do nível na mão e a faca do lado; no degrau de corpo a corpo, só ele; sem `stab`, sem faca', () => {
    const s = stage();
    expect(loadout(s, 0)).toEqual([WEAPON_CODE.rifle, WEAPON_NONE, WEAPON_CODE.knife, WEAPON_NONE]);
    expect(s.sim.view().ladder).toMatchObject({ stab: true, catchUp: true, killsPerLevel: 1 });
    expect([...s.sim.view().ladder!.weapons].at(-1)).toBe(WEAPON_CODE.knife);
    setLevel(s, 1, 4);
    shoot(s, 0, 1);
    s.step(2 * SIM_HZ);
    // O morto renasce com a arma do nível dele (o foguete) e a faca.
    expect(loadout(s, 1)).toEqual([WEAPON_CODE.rocket, WEAPON_NONE, WEAPON_CODE.knife, WEAPON_NONE]);
    s.sim.dispose();
    const off = stage(recipe({ gunGame: { stab: false } }));
    expect(loadout(off, 0)).toEqual([WEAPON_CODE.rifle, WEAPON_NONE, WEAPON_NONE, WEAPON_NONE]);
    off.sim.dispose();
  });

  it('o abate sobe, avisa a troca (forçada) e a arma nova não herda a cadência da antiga', () => {
    // Da escopeta (lenta) para a pistola: a cadência da escopeta segurava o 1º tiro.
    const s = stage();
    setLevel(s, 0, 1);
    shoot(s, 0, 1);
    setLevel(s, 0, 2);
    s.take();
    s.step(2 * SIM_HZ);
    shoot(s, 0, 1);
    const events = s.take();
    const up = ladders(events);
    expect(up).toHaveLength(1);
    expect(up[0]).toMatchObject({ from: 2, to: 3, reason: 'kill' });
    expect(entityIndex(up[0]!.entity)).toBe(s.e[0]);
    expect(entityIndex(up[0]!.by)).toBe(s.e[1]);
    const swap = events.filter((ev): ev is WeaponEvent => ev.type === 'weapon' && ev.action === 'switch');
    expect(swap.at(-1)).toMatchObject({ weapon: WEAPON_CODE.pistol, forced: true });
    expect(s.sim.view().slot[s.e[0]!]).toBe(WEAPON_SLOT.secondary);
    // O tempo de sacar (0,4 s) e já atira: a pump levaria mais que isso para o tiro seguinte.
    s.take();
    s.frames[0]!.weapon = WEAPON_SLOT.secondary;
    let shotAt = -1;
    for (let i = 0; i < SIM_HZ && shotAt < 0; i++) {
      s.frames[0]!.buttons = i % 2 === 0 ? BUTTON.fire : 0;
      s.step();
      if (s.take().some((ev) => ev.type === 'shot' && entityIndex(ev.shooter) === s.e[0])) shotAt = i;
    }
    expect(shotAt).toBeGreaterThan(0);
    expect(shotAt).toBeLessThanOrEqual(Math.ceil(0.45 * SIM_HZ));
    s.sim.dispose();
  });

  it('a facada sobe quem deu e rebaixa quem levou; o pedido velho da faca não volta a mão para ela', () => {
    const s = stage();
    setLevel(s, 0, 1);
    setLevel(s, 1, 2);
    stab(s, 0, 1);
    const v = s.sim.view();
    expect(v.points[s.e[0]!]).toBe(2);
    expect(v.points[s.e[1]!]).toBe(1);
    const ev = ladders(s.take());
    expect(ev.map((x) => [entityIndex(x.entity), x.from, x.to, x.reason])).toEqual([
      [s.e[0], 1, 2, 'stab'],
      [s.e[1], 2, 1, 'stabbed'],
    ]);
    // O humano ainda pede o slot da faca (o amigo só fica sabendo depois): a mão fica na arma do nível.
    s.step(SIM_HZ);
    expect(s.sim.view().weapon[s.e[0]!]).toBe(WEAPON_CODE.shotgun);
    // Soltou e pediu de novo: vale.
    s.frames[0]!.weapon = WEAPON_SLOT.primary;
    s.step();
    s.frames[0]!.weapon = WEAPON_SLOT.melee;
    s.step(SIM_HZ);
    expect(s.sim.view().weapon[s.e[0]!]).toBe(WEAPON_CODE.knife);
    s.sim.dispose();
  });

  it('no primeiro degrau a facada não rebaixa (nem avisa)', () => {
    const s = stage();
    stab(s, 0, 1);
    expect(s.sim.view().points[s.e[1]!]).toBe(0);
    expect(ladders(s.take()).map((x) => x.reason)).toEqual(['stab']);
    s.sim.dispose();
  });

  it('o empurrãozinho: mais de um quarto atrás do líder sobe 2 (mais de meia, 3), no máximo até o penúltimo; desligado, 1', () => {
    const gap = Math.max(LADDER.length * GUN_GAME.catchUpGap, GUN_GAME.catchUpLevels);
    const run = (leader: number, extra?: MatchRecipe['gunGame']): LadderEvent[] => {
      const s = stage(recipe(extra ? { gunGame: extra } : {}));
      setLevel(s, 2, leader);
      shoot(s, 0, 1);
      const out = ladders(s.take());
      s.sim.dispose();
      return out;
    };
    expect(run(gap)[0]).toMatchObject({ from: 0, to: 1, reason: 'kill' });
    expect(run(gap + 1)[0]).toMatchObject({ from: 0, to: 2, reason: 'catchUp' });
    expect(run(gap + 1, { catchUp: false })[0]).toMatchObject({ from: 0, to: 1, reason: 'kill' });
    // Mais de meia escada atrás, 3 (a de 6 não chega lá: uma de 12).
    const long = ['rifle', 'smg', 'shotgun', 'pistol', 'lmg', 'rifle.dmr', 'sniper', 'rocket', 'sniper.crossbow'];
    const far = stage(recipe({ weapons: { ladder: [...long, 'shotgun.auto', 'pistol.revolver', 'knife'] } }));
    setLevel(far, 2, 7);
    shoot(far, 0, 1);
    expect(ladders(far.take())[0]).toMatchObject({ from: 0, to: 3, reason: 'catchUp' });
    far.sim.dispose();
    // Com o líder na faca, o salto para no penúltimo degrau (a faca é de quem chega nela).
    const s = stage();
    setLevel(s, 0, LADDER.length - 4);
    setLevel(s, 2, LADDER.length - 1);
    shoot(s, 0, 1);
    expect(ladders(s.take())[0]).toMatchObject({ to: LADDER.length - 2, reason: 'catchUp' });
    s.sim.dispose();
  });

  it('mais de um abate por arma: conta no nível, e a facada sobe na hora', () => {
    const s = stage(recipe({ gunGame: { killsPerLevel: 2 } }));
    shoot(s, 0, 1);
    expect(ladders(s.take())).toHaveLength(0);
    expect(s.sim.view().points[s.e[0]!]).toBe(0);
    expect(s.sim.view().ladderKills[s.e[0]!]).toBe(1);
    shoot(s, 0, 2);
    expect(s.sim.view().points[s.e[0]!]).toBe(1);
    expect(s.sim.view().ladderKills[s.e[0]!]).toBe(0);
    s.step(2 * SIM_HZ);
    stab(s, 0, 1);
    expect(s.sim.view().points[s.e[0]!]).toBe(2);
    s.sim.dispose();
  });

  /** O 0 e o 1, por um fio, se esfaqueiam no mesmo tick. */
  const both = (s: Stage): void => {
    for (const c of [0, 1]) s.frames[c]!.weapon = WEAPON_SLOT.melee;
    s.step(SIM_HZ);
    faceOff(s, 0, 1);
    const v = s.sim.view();
    v.health[s.e[0]!] = 1;
    v.health[s.e[1]!] = 1;
    for (const c of [0, 1]) s.frames[c]!.buttons = BUTTON.fire;
    s.take();
    s.step();
    for (const c of [0, 1]) expect((v.flags[s.e[c]!]! & F.dead) !== 0, `${c}`).toBe(true);
  };

  it('a troca de facadas no mesmo tick: os dois sobem e caem, primeiro as subidas', () => {
    const s = stage();
    setLevel(s, 0, 2);
    setLevel(s, 1, 3);
    both(s);
    expect(s.sim.view().points[s.e[0]!]).toBe(2);
    expect(s.sim.view().points[s.e[1]!]).toBe(3);
    const log = s.take();
    expect(ladders(log).map((x) => [x.from, x.to, x.reason, x.stab])).toEqual([
      [2, 3, 'stab', true],
      [3, 4, 'stab', true],
      [4, 3, 'stabbed', true],
      [3, 2, 'stabbed', true],
    ]);
    // Os níveis saem depois dos abates do tick.
    const order = log.map((ev) => ev.type).filter((x) => x === 'kill' || x === 'ladder');
    expect(order).toEqual(['kill', 'kill', 'ladder', 'ladder', 'ladder', 'ladder']);
    s.sim.dispose();
  });

  it('a troca de facadas com um no último degrau: ele vence, seja o índice menor ou o maior, e não é rebaixado', () => {
    for (const top of [0, 1]) {
      const s = stage();
      const other = 1 - top;
      setLevel(s, top, 5);
      setLevel(s, other, 4);
      both(s);
      const v = s.sim.view();
      expect(v.match.phase, `${top}`).toBe('ended');
      expect(entityIndex(v.match.winnerEntity), `${top}`).toBe(s.e[top]);
      expect(v.points[s.e[top]!], `${top}`).toBe(LADDER.length);
      // O outro também subiu (ao último) e levou a dele: 4 → 5 → 4.
      expect(v.points[s.e[other]!], `${top}`).toBe(4);
      s.sim.dispose();
    }
  });

  it('dois fecham no mesmo tick: um só vence (quem abateu mais), e o outro cai pela facada', () => {
    for (const better of [0, 1]) {
      const s = stage();
      setLevel(s, 0, 5);
      setLevel(s, 1, 5);
      s.sim.view().kills[s.e[better]!] = 9;
      both(s);
      const v = s.sim.view();
      expect(entityIndex(v.match.winnerEntity)).toBe(s.e[better]);
      expect(v.points[s.e[better]!]).toBe(LADDER.length);
      expect(v.points[s.e[1 - better]!]).toBe(4);
      s.sim.dispose();
    }
  });

  /** O 0 no degrau `level` com o foguete na mão, e os outros por um fio, juntos a 12 m dele. */
  const rocketAt = (s: Stage, level: number): void => {
    const v = s.sim.view();
    setLevel(s, 0, level);
    const [me, ...rest] = s.e as [number, ...number[]];
    v.position[me * 3] = 30;
    v.position[me * 3 + 2] = 34;
    rest.forEach((e, i) => {
      v.position[e * 3] = 30 + (i % 2) * 0.9;
      v.position[e * 3 + 1] = v.position[me * 3 + 1]!;
      v.position[e * 3 + 2] = 22 - Math.floor(i / 2) * 0.9;
      v.health[e] = 1;
    });
    v.loadout[me * WEAPON_SLOT_COUNT] = WEAPON_CODE.rocket;
    v.weapon[me] = WEAPON_CODE.rocket;
    v.slotClip[me * WEAPON_SLOT_COUNT] = 1;
    s.frames[0]!.yaw = yawToU16(0);
    s.frames[0]!.buttons = BUTTON.fire;
    s.step();
    s.frames[0]!.buttons = 0;
    s.step(SIM_HZ);
  };

  it('um foguete com três abates: sobe três e um empurrãozinho só, num evento só', () => {
    const long = ['rifle', 'smg', 'rifle.dmr', 'lmg', 'pistol', 'rocket', 'shotgun', 'sniper', 'shotgun.auto'];
    const s = stage(recipe({ weapons: { ladder: [...long, 'pistol.revolver', 'sniper.crossbow', 'knife'] } }), 4);
    // O líder (um dos três) a 9 níveis dele: o empurrão é o de 3.
    setLevel(s, 3, 10);
    s.take();
    rocketAt(s, 1);
    const mine = ladders(s.take()).filter((x) => entityIndex(x.entity) === s.e[0]);
    const kills = s.sim.view().kills[s.e[0]!]!;
    expect(kills).toBe(3);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ from: 1, to: 1 + kills + GUN_GAME.farLevels - 1, reason: 'catchUp', stab: false });
    s.sim.dispose();
  });

  it('a facada com o empurrãozinho: o motivo é o empurrãozinho e a facada vai no `stab`', () => {
    const s = stage();
    setLevel(s, 1, 1);
    setLevel(s, 2, 3);
    stab(s, 0, 1);
    expect(ladders(s.take()).map((x) => [x.from, x.to, x.reason, x.stab])).toEqual([
      [0, 2, 'catchUp', true],
      [1, 0, 'stabbed', true],
    ]);
    s.sim.dispose();
  });

  it('a explosão de quem morreu não sobe ninguém ("explode ao morrer" no degrau do foguete e "tudo explode")', () => {
    const doc = BUILTIN_BOTS['normal-bob']!;
    const run = (explodeOnDeath: boolean, extra: Partial<MatchRecipe> = {}): void => {
      const s = stage(
        recipe({
          teams: [{ humans: 2, bots: [{ ref: 'embedded:bomba', count: 1 }] }],
          embeddedBots: [{ ...doc, id: 'bomba', rules: { ...doc.rules, explodeOnDeath } }],
          ...extra,
        }),
        2,
      );
      const v = s.sim.view();
      const bot = [...Array(v.count).keys()].find((e) => v.alive[e] === 1 && !s.e.includes(e))!;
      // O bobo-bomba no degrau do foguete, colado no 1; o 0 abate ele de longe.
      v.points[bot] = 4;
      v.health[bot] = 1;
      v.position[s.e[0]! * 3] = 30;
      v.position[s.e[0]! * 3 + 2] = 34;
      v.position[bot * 3] = 30;
      v.position[bot * 3 + 2] = 24;
      v.position[s.e[1]! * 3] = 30.8;
      v.position[s.e[1]! * 3 + 2] = 23.4;
      v.health[s.e[1]!] = 1;
      s.frames[0]!.yaw = yawToU16(0);
      for (let i = 0; i < SIM_HZ && (v.flags[bot]! & F.dead) === 0; i++) {
        s.frames[0]!.buttons = i % 2 === 0 ? BUTTON.fire : 0;
        s.step();
      }
      s.frames[0]!.buttons = 0;
      s.step(3);
      const log = s.take();
      const kills = log.filter((ev) => ev.type === 'kill');
      expect(kills.some((ev) => entityIndex(ev.killer) === bot && entityIndex(ev.victim) === s.e[1])).toBe(true);
      expect(ladders(log).filter((x) => entityIndex(x.entity) === bot)).toHaveLength(0);
      expect(v.points[bot]).toBe(4);
      s.sim.dispose();
    };
    run(true);
    run(false, { modifiers: ['explosive'] });
  });

  it('mais de um por arma: a facada no 1º degrau zera os abates e avisa; o fim do tempo desempata por eles', () => {
    const s = stage(recipe({ gunGame: { killsPerLevel: 3 }, match: { timeLimitS: 180, scoreLimit: 0 } }));
    s.sim.view().ladderKills[s.e[1]!] = 2;
    stab(s, 0, 1);
    expect(s.sim.view().ladderKills[s.e[1]!]).toBe(0);
    expect(ladders(s.take()).map((x) => [x.from, x.to, x.reason, x.stab])).toEqual([
      [0, 1, 'stab', true],
      [0, 0, 'stabbed', true],
    ]);
    // No nível 1 empatados o 0 e o 2: o 2 já abateu dois nele.
    setLevel(s, 2, 1);
    s.sim.view().ladderKills[s.e[2]!] = 2;
    s.sim.finish();
    s.step();
    expect(entityIndex(s.sim.view().match.winnerEntity)).toBe(s.e[2]);
    s.sim.dispose();
  });

  it('nos Times com a escada, o fim do tempo é pelo nível, não pelos abates; depois do fim ninguém sobe', () => {
    const teams = [
      { humans: 2, bots: [] },
      { humans: 2, bots: [] },
    ];
    const at = (levels: readonly number[], mine: number): number => {
      const s = stage(recipe({ mode: 'warfare.tdm', teams }), 4);
      const v = s.sim.view();
      const order = [0, 1, 2, 3].sort((a, b) => v.team[s.e[a]!]! - v.team[s.e[b]!]!);
      order.forEach((c, i) => setLevel(s, c, levels[i]!));
      // O placar de abates diz o contrário.
      v.match.teamScore[mine] = 0;
      v.match.teamScore[1 - mine] = 50;
      s.sim.finish();
      s.step();
      const won = v.match.winnerTeam;
      s.sim.dispose();
      return won;
    };
    expect(at([3, 0, 2, 2], 0)).toBe(0);
    expect(at([1, 1, 0, 2], 1)).toBe(1);
    // O mesmo topo: a soma do time desempata; tudo igual, empate.
    expect(at([3, 0, 3, 1], 1)).toBe(1);
    expect(at([3, 1, 1, 3], 1)).toBe(-1);

    // Quem cai no vazio depois do fim ainda dá o abate a quem o feriu, mas não o nível.
    const s = stage();
    faceOff(s, 0, 1);
    for (let i = 0; i < 20 && s.take().every((ev) => ev.type !== 'hit'); i++) {
      s.frames[0]!.buttons = i % 2 === 0 ? BUTTON.fire : 0;
      s.step();
    }
    s.frames[0]!.buttons = 0;
    const v = s.sim.view();
    expect((v.flags[s.e[1]!]! & F.dead) === 0).toBe(true);
    s.sim.finish();
    v.position[s.e[1]! * 3 + 1] = -60;
    s.step(2);
    expect((v.flags[s.e[1]!]! & F.dead) !== 0).toBe(true);
    expect(v.kills[s.e[0]!]).toBe(1);
    expect(v.points[s.e[0]!]).toBe(0);
    s.sim.dispose();
  });

  it('no último degrau só a arma dele fecha: o abate de outra arma não vence', () => {
    // O foguete que já voava: atira do penúltimo, sobe por outro abate, e o foguete derruba alguém.
    const s = stage();
    setLevel(s, 0, 4);
    const v = s.sim.view();
    faceOff(s, 0, 1);
    v.position[s.e[1]! * 3 + 2] = v.position[s.e[0]! * 3 + 2]! - 12;
    v.position[s.e[2]! * 3] = v.position[s.e[1]! * 3]!;
    v.position[s.e[2]! * 3 + 2] = v.position[s.e[1]! * 3 + 2]! - 1;
    v.health[s.e[1]!] = 1;
    v.health[s.e[2]!] = 1;
    // O loadout ainda é o do nível 0 (o nível foi posto à mão): renasce para pegar o foguete.
    v.loadout[s.e[0]! * WEAPON_SLOT_COUNT] = WEAPON_CODE.rocket;
    v.weapon[s.e[0]!] = WEAPON_CODE.rocket;
    v.slotClip[s.e[0]! * WEAPON_SLOT_COUNT] = 1;
    s.frames[0]!.buttons = BUTTON.fire;
    s.step();
    s.frames[0]!.buttons = 0;
    s.step(SIM_HZ);
    // Um foguete, dois abates: o 1º leva ao último degrau e o 2º (com o foguete) não fecha a escada.
    expect(s.sim.view().kills[s.e[0]!]).toBe(2);
    expect(s.sim.view().points[s.e[0]!]).toBe(5);
    expect(s.sim.view().match.phase).toBe('playing');
    expect(onLastRung(s.sim.view(), s.e[0]!)).toBe(true);
    s.sim.dispose();
  });

  it('o último degrau corre mais, e a velocidade volta para quem caiu dele', () => {
    const walk = (s: Stage): number => {
      const v = s.sim.view();
      const e3 = s.e[0]! * 3;
      v.position[e3] = 10;
      v.position[e3 + 2] = 30;
      s.frames[0]!.yaw = yawToU16(0);
      s.frames[0]!.moveY = 127;
      s.step(SIM_HZ);
      const from = v.position[e3 + 2]!;
      s.step(SIM_HZ);
      s.frames[0]!.moveY = 0;
      return from - v.position[e3 + 2]!;
    };
    const s = stage();
    const base = walk(s);
    setLevel(s, 0, 5);
    s.step();
    expect(walk(s) / base).toBeCloseTo(GUN_GAME.lastSpeed, 2);
    setLevel(s, 0, 4);
    s.step();
    expect(walk(s) / base).toBeCloseTo(1, 2);
    s.sim.dispose();
  });

  it('a meta de abates não acaba a partida, e o fogo amigo não sobe nem rebaixa', () => {
    const goal = recipe({ match: { timeLimitS: 300, scoreLimit: 1 } });
    expect(matchLimits(goal)).toEqual({ timeLimitS: 300, scoreLimit: 0 });
    expect(matchLimits({ ...goal, weapons: {} }).scoreLimit).toBe(1);
    const s = stage(goal);
    shoot(s, 0, 1);
    s.step(5);
    expect(s.sim.view().match.phase).toBe('playing');
    s.sim.dispose();
    const tdm = stage(
      recipe({
        mode: 'warfare.tdm',
        weapons: { ladder: LADDER, friendlyFire: 1 },
        teams: [
          { humans: 2, bots: [] },
          { humans: 1, bots: [] },
        ],
      }),
    );
    const team = (c: number): number => tdm.sim.view().team[tdm.e[c]!]!;
    const mate = team(1) === team(0) ? 1 : 2;
    expect(team(mate)).toBe(team(0));
    setLevel(tdm, mate, 3);
    // O inimigo longe: os três nascem no mesmo ponto.
    tdm.sim.view().position[tdm.e[3 - mate]! * 3] = 35;
    stab(tdm, 0, mate);
    expect(tdm.sim.view().points[tdm.e[0]!]).toBe(0);
    expect(tdm.sim.view().points[tdm.e[mate]!]).toBe(3);
    tdm.sim.dispose();
  });

  it('o snapshot leva o nível, os abates nele e a velocidade do último degrau; o hash também', () => {
    const s = stage(recipe({ gunGame: { killsPerLevel: 3 } }));
    setLevel(s, 0, 5);
    setLevel(s, 1, 2);
    s.sim.view().ladderKills[s.e[1]!] = 2;
    s.step();
    const w = new BitWriter(1 << 20);
    s.sim.writeSnapshot(w);
    const copy = stage(recipe({ gunGame: { killsPerLevel: 3 } }));
    expect(copy.sim.stateHash()).not.toBe(s.sim.stateHash());
    copy.sim.readSnapshot(new BitReader(w.bytes()));
    expect(copy.sim.stateHash()).toBe(s.sim.stateHash());
    for (const x of [s, copy]) {
      x.frames[0]!.moveY = 127;
      x.step(30);
    }
    expect(copy.sim.stateHash()).toBe(s.sim.stateHash());
    s.sim.dispose();
    copy.sim.dispose();
  });

  it('quem lidera, o topo e o nível de cada um (a view da tela)', () => {
    const s = stage();
    const v = s.sim.view();
    expect([ladderLeader(v), ladderTop(v)]).toEqual([-1, 0]);
    setLevel(s, 1, 3);
    expect([ladderLeader(v), ladderTop(v)]).toEqual([s.e[1], 3]);
    setLevel(s, 2, 3);
    expect([ladderLeader(v), ladderTop(v)]).toEqual([-1, 3]);
    setLevel(s, 0, LADDER.length);
    expect(ladderLeader(v)).toBe(s.e[0]);
    expect(ladderLevel(v, s.e[0]!)).toBe(LADDER.length - 1);
    expect(onLastRung(v, s.e[1]!)).toBe(false);
    expect(NULL_ENTITY).not.toBe(s.sim.controllerEntity(0));
    s.sim.dispose();
  });
});
