import { builtinBotRef, MATCH_RECIPE_FORMAT, stepLevel, type MatchRecipe } from '@boboforces/format';
import { createInputFrames, createSim, entityIndex, NULL_ENTITY, type SimEvent } from '@boboforces/sim';
import { createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { challengeLevel } from '../pause.ts';
import {
  accuracyPct,
  averageLine,
  createMatchStats,
  localMatchRecord,
  localRows,
  PRIZE_RULES,
  recordMatchEvent,
  summarizeMatch,
  trainingNumbers,
} from './result.ts';

/** M2, fase 2e: as contas do resultado (tiros e acertos por tick, sequência, Nêmesis, Freguês, prêmios). */

const ev = (e: Record<string, unknown>): SimEvent => e as unknown as SimEvent;
const id = (index: number): number => (1 << 16) | index;

describe('estatísticas pelos eventos', () => {
  it('um tiro por tick (os 8 chumbos da escopeta e o foguete contam um) e um acerto por tick', () => {
    const st = createMatchStats(8);
    for (let p = 0; p < 8; p++) recordMatchEvent(st, ev({ type: 'shot', tick: 10, shooter: id(1) }), NULL_ENTITY);
    recordMatchEvent(st, ev({ type: 'projectile', action: 'launch', tick: 20, owner: id(1) }), NULL_ENTITY);
    recordMatchEvent(st, ev({ type: 'projectile', action: 'bounce', tick: 21, owner: id(1) }), NULL_ENTITY);
    recordMatchEvent(st, ev({ type: 'hit', tick: 10, shooter: id(1), target: id(2) }), NULL_ENTITY);
    recordMatchEvent(st, ev({ type: 'hit', tick: 10, shooter: id(1), target: id(3) }), NULL_ENTITY);
    // Dano em si mesmo (o próprio foguete) não é acerto.
    recordMatchEvent(st, ev({ type: 'hit', tick: 20, shooter: id(1), target: id(1) }), NULL_ENTITY);
    expect([st.shots[1], st.hits[1], accuracyPct(st, 1)]).toEqual([2, 1, 50]);
    expect(accuracyPct(st, 2)).toBe(-1);
    // M2 (fase 4g): cabeça conta uma por tick, mesmo quando o primeiro chumbo do tick pegou no tronco.
    recordMatchEvent(st, ev({ type: 'hit', tick: 30, shooter: id(1), target: id(2), part: 'torso' }), NULL_ENTITY);
    recordMatchEvent(st, ev({ type: 'hit', tick: 30, shooter: id(1), target: id(2), part: 'head' }), NULL_ENTITY);
    recordMatchEvent(st, ev({ type: 'hit', tick: 30, shooter: id(1), target: id(2), part: 'head' }), NULL_ENTITY);
    expect([st.hits[1], st.heads[1]]).toEqual([2, 1]);
  });

  it('sequência sem morrer, quedas e quem mata o humano / quem o humano mata', () => {
    const st = createMatchStats(8);
    const human = id(0);
    const kill = (killer: number, victim: number): void =>
      recordMatchEvent(st, ev({ type: 'kill', tick: 1, killer, victim }), human);
    kill(human, id(3));
    kill(human, id(3));
    kill(human, id(4));
    kill(id(5), human);
    kill(human, id(3));
    kill(NULL_ENTITY, id(4));
    kill(id(4), id(4));
    expect([st.bestStreak[0], st.streak[0]]).toEqual([3, 1]);
    expect([st.killedByHuman[3], st.killedByHuman[4], st.killedHuman[5]]).toEqual([3, 1, 1]);
    expect(st.mishaps[4]).toBe(2);
  });
});

describe('Bobo Training (M2, fase 5d)', () => {
  it('TTK médio: do 1º acerto do humano ao abate dele; abate de outro zera a contagem daquele alvo', () => {
    const st = createMatchStats(8);
    const human = id(0);
    const hit = (tick: number, target: number, part = 'torso'): void =>
      recordMatchEvent(st, ev({ type: 'hit', tick, shooter: human, target: id(target), part }), human);
    const kill = (tick: number, killer: number, victim: number): void =>
      recordMatchEvent(
        st,
        ev({ type: 'kill', tick, killer: killer < 0 ? NULL_ENTITY : id(killer), victim: id(victim) }),
        human,
      );
    hit(100, 1);
    hit(120, 1, 'head');
    kill(130, 0, 1); // 30 ticks
    hit(200, 2);
    kill(260, 3, 2); // outro matou: não conta
    hit(300, 2);
    kill(390, 0, 2); // 90 ticks
    expect([st.ttk[0], st.ttk[1]]).toEqual([120, 2]);
    const view = { kills: new Uint16Array([2, 0, 0, 0, 0, 0, 0, 0]) } as never;
    const out = { accuracy: 0, headPct: 0, ttkS: 0, kills: 0 };
    trainingNumbers(st, view, 0, 60, out);
    expect(out.ttkS).toBeCloseTo(1, 9);
    expect(out.kills).toBe(2);
    expect(out.headPct).toBe(25);
  });
});

describe('resumo do fim', () => {
  function duel(extra: Partial<MatchRecipe> = {}) {
    const grid = createWorldGrid(40, 12, 80);
    const blocks = createTestBlocks();
    fillBox(grid, 0, 0, 0, 39, 0, 79, makeCell(blocks.byKey('concrete')!.id));
    const recipe: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'test',
      seed: 1,
      teams: [
        { humans: 1, bots: [{ ref: builtinBotRef('normal'), count: 1 }] },
        { bots: [{ ref: builtinBotRef('normal'), count: 2 }] },
      ],
      ...extra,
    };
    const spawns = [
      { x: 10, y: 0.5, z: 30, yaw: 0, team: 0 },
      { x: 10, y: 0.5, z: 10, yaw: 0, team: 1 },
    ];
    const sim = createSim({ recipe, map: { grid, blocks, spawns }, humans: 1 });
    sim.step(createInputFrames());
    return sim;
  }

  it('M13 (Q1a, revisão): no Gun Game o placar é o nível da HUD (os pontos + 1, até o tamanho da escada)', () => {
    const sim = duel();
    const v = sim.view();
    const m = v.match as unknown as { winnerEntity: number };
    const points = v.points as Int32Array;
    // Você no nível 3 (2 pontos); o 2 fechou a escada de 7 (7 pontos).
    points.set([2, 0, 7, 1]);
    m.winnerEntity = (1 << 16) | 2;
    const st = createMatchStats(v.capacity);
    const sum = summarizeMatch(st, v, 0, true, false, 7);
    expect([sum.ownScore, sum.otherScore]).toEqual([3, 7]);
  });

  it('M14 (T): no Gun Game o MVP é o vencedor da sim (o nível e os abates nele); no empate, mais abates e menos mortes', () => {
    const ladder = ['pistol', 'smg', 'rifle', 'shotgun', 'knife'];
    const end = (points: number[], inLevel: number[], kills: number[], deaths: number[]) => {
      const sim = duel({
        mode: 'warfare.ffa',
        match: { timeLimitS: 0, scoreLimit: 0 },
        weapons: { ladder },
        gunGame: { ladder: 'classic', killsPerLevel: 3 },
        teams: [{ humans: 1, bots: [{ ref: builtinBotRef('normal'), count: 3 }] }],
      });
      const v = sim.view();
      (v.points as Int32Array).set(points);
      (v.ladderKills as Uint8Array).set(inLevel);
      (v.kills as Uint16Array).set(kills);
      (v.deaths as Uint16Array).set(deaths);
      sim.finish();
      sim.step(createInputFrames());
      const w = sim.view().match.winnerEntity;
      const sum = summarizeMatch(createMatchStats(v.capacity), sim.view(), 0, true, false, ladder.length);
      return { mvp: sum.mvp, winner: w === NULL_ENTITY ? -1 : entityIndex(w) };
    };
    // Quem mais abateu (o 0) não é quem subiu mais.
    expect(end([2, 3, 1, 0], [0, 0, 0, 0], [15, 9, 4, 1], [0, 8, 2, 3])).toEqual({ mvp: 1, winner: 1 });
    // O mesmo nível: decidem os abates nele.
    expect(end([3, 3, 1, 0], [1, 2, 0, 0], [15, 9, 4, 1], [0, 8, 2, 3])).toEqual({ mvp: 1, winner: 1 });
    // Tudo igual na escada: a sim dá empate, e o MVP sai dos abates e das mortes.
    expect(end([3, 3, 3, 0], [1, 1, 1, 0], [9, 12, 12, 1], [0, 8, 2, 3])).toEqual({ mvp: 2, winner: -1 });
    // Quem fechou a escada, mesmo com menos abates.
    const sim = duel();
    const v = sim.view();
    (v.points as Int32Array).set([4, 1, 5, 0]);
    (v.kills as Uint16Array).set([14, 2, 6, 1]);
    expect(summarizeMatch(createMatchStats(v.capacity), v, 0, true, false, 5).mvp).toBe(2);
    expect(summarizeMatch(createMatchStats(v.capacity), v, 0, true).mvp).toBe(0);
  });

  it('derrota feia, MVP, Nêmesis, Freguês, os 3 números e até 3 prêmios', () => {
    const sim = duel();
    const v = sim.view();
    const m = v.match as unknown as { winnerTeam: number; teamScore: Int32Array };
    m.teamScore[0] = 10;
    m.teamScore[1] = 25;
    m.winnerTeam = 1;
    // Entidades: 0 = você, 1 = aliado, 2 e 3 = adversários.
    const kills = v.kills as Uint16Array;
    const deaths = v.deaths as Uint16Array;
    const assists = v.assists as Uint16Array;
    kills.set([4, 6, 15, 10]);
    deaths.set([9, 7, 3, 8]);
    assists.set([1, 4, 0, 2]);
    const st = createMatchStats(v.capacity);
    st.killedHuman[2] = 5;
    st.killedHuman[3] = 4;
    st.killedByHuman[3] = 3;
    st.bestStreak[0] = 2;
    st.shots[0] = 40;
    st.hits[0] = 10;
    st.shots[1] = PRIZE_RULES.crookedAimMinShots;
    st.hits[1] = 1;
    st.shots[2] = 90;
    st.hits[2] = 60;
    st.shots[3] = 3;
    st.mishaps[3] = 2;
    const sum = summarizeMatch(st, v, 0, false);
    expect([sum.outcome, sum.ownScore, sum.otherScore, sum.uglyLoss]).toEqual(['loss', 10, 25, true]);
    expect([sum.mvp, sum.nemesis, sum.nemesisKills, sum.victim, sum.victimKills]).toEqual([2, 2, 5, 3, 3]);
    expect([sum.kills, sum.accuracy, sum.bestStreak]).toEqual([4, 25, 2]);
    // M2 (fase 4g): o resto dos números do jogador (para o `stats@1`).
    expect([sum.deaths, sum.assists, sum.shots, sum.hits, sum.headshots]).toEqual([9, 1, 40, 10, 0]);
    expect(sum.prizes.map((p) => [p.prize, p.entity])).toEqual([
      ['crookedAim', 1],
      ['kamikaze', 3],
      // Um prêmio por bobo: o 3 já é o Kamikaze, então o covarde é quem menos atirou entre os outros.
      ['coward', 0],
    ]);
    m.winnerTeam = 0;
    m.teamScore[0] = 25;
    expect(summarizeMatch(st, v, 0, false).outcome).toBe('win');
    m.winnerTeam = -1;
    expect(summarizeMatch(st, v, 0, false).outcome).toBe('draw');
    // Refino R4: ninguém com abate nem assistência, nenhum MVP (antes era o 1º da lista, com 0).
    kills.fill(0);
    assists.fill(0);
    expect(summarizeMatch(st, v, 0, false).mvp).toBe(-1);
    assists[3] = 1;
    expect(summarizeMatch(st, v, 0, false).mvp).toBe(3);
  });

  it('rodada 8 (D5): tela dividida soma os locais; o recorde é do melhor; o resultado, o melhor deles', () => {
    const sim = duel();
    const v = sim.view();
    const m = v.match as unknown as { winnerTeam: number; winnerEntity: number };
    m.winnerTeam = 0;
    (v.kills as Uint16Array).set([4, 6, 15, 10]);
    (v.deaths as Uint16Array).set([9, 7, 3, 8]);
    (v.assists as Uint16Array).set([1, 4, 0, 2]);
    const st = createMatchStats(v.capacity);
    st.shots.set([40, 20]);
    st.hits.set([10, 25]); // mais acertos que tiros: corta nos tiros
    st.heads.set([3, 2]);
    st.bestStreak.set([2, 5]);
    // As entidades 0 e 1 como dois jogadores locais no mesmo time.
    expect(localMatchRecord(st, v, [0, 1], false, 300)).toEqual({
      outcome: 'win',
      kills: 10,
      deaths: 16,
      assists: 5,
      shots: 60,
      hits: 30,
      headshots: 5,
      bestKills: 6,
      bestStreak: 5,
      playTimeS: 300,
    });
    // FFA: vitória se um dos locais venceu; senão, derrota.
    m.winnerEntity = sim.controllerEntity(0);
    expect(localMatchRecord(st, v, [1, 0], true, 300).outcome).toBe('win');
    m.winnerEntity = NULL_ENTITY;
    expect(localMatchRecord(st, v, [0, 1], true, 300).outcome).toBe('draw');
  });
});

describe('M13 (Q4): o passeio, a média e o sofá', () => {
  function duel() {
    const grid = createWorldGrid(40, 12, 80);
    const blocks = createTestBlocks();
    fillBox(grid, 0, 0, 0, 39, 0, 79, makeCell(blocks.byKey('concrete')!.id));
    const recipe: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'test',
      seed: 1,
      teams: [
        { humans: 1, bots: [{ ref: builtinBotRef('normal'), count: 1 }] },
        { bots: [{ ref: builtinBotRef('normal'), count: 2 }] },
      ],
    };
    const spawns = [
      { x: 10, y: 0.5, z: 30, yaw: 0, team: 0 },
      { x: 10, y: 0.5, z: 10, yaw: 0, team: 1 },
    ];
    const sim = createSim({ recipe, map: { grid, blocks, spawns }, humans: 1 });
    sim.step(createInputFrames());
    return sim;
  }

  it('passeio: venceu com o dobro do placar e K/D ≥ 2 (no FFA, contra o melhor dos outros)', () => {
    const sim = duel();
    const v = sim.view();
    const m = v.match as unknown as { winnerTeam: number; winnerEntity: number; teamScore: Int32Array };
    const kills = v.kills as Uint16Array;
    const deaths = v.deaths as Uint16Array;
    const st = createMatchStats(v.capacity);
    m.winnerTeam = 0;
    m.teamScore[0] = 20;
    m.teamScore[1] = 10;
    kills.set([8, 4, 5, 5]);
    deaths.set([4, 4, 6, 6]);
    expect(summarizeMatch(st, v, 0, false).stomp).toBe(true);
    deaths[0] = 5; // K/D 1,6
    expect(summarizeMatch(st, v, 0, false).stomp).toBe(false);
    deaths[0] = 0; // sem morrer: 2 abates bastam
    m.teamScore[1] = 11; // menos que o dobro
    expect(summarizeMatch(st, v, 0, false).stomp).toBe(false);
    m.teamScore[1] = 10;
    expect(summarizeMatch(st, v, 0, false).stomp).toBe(true);
    m.winnerTeam = 1;
    expect(summarizeMatch(st, v, 0, false).stomp).toBe(false);
    // FFA: venceu com 8 e o 2º tem 5: não é passeio; com 4, é.
    m.winnerEntity = sim.controllerEntity(0);
    expect(summarizeMatch(st, v, 0, true).stomp).toBe(false);
    kills.set([8, 4, 4, 3]);
    expect(summarizeMatch(st, v, 0, true).stomp).toBe(true);
  });

  it('a média das partidas de antes, só da 3ª em diante, com uma casa', () => {
    const totals = { matches: 2, wins: 1, losses: 1, draws: 0, kills: 7, deaths: 9, assists: 0 };
    const rest = { shots: 100, hits: 31, headshots: 0, playTimeS: 0 };
    expect(averageLine({ ...totals, ...rest, matches: 1 })).toBeNull();
    const line = averageLine({ ...totals, ...rest })!;
    expect(line).toContain('3,5');
    expect(line).toContain('31%');
    expect(averageLine({ ...totals, ...rest, kills: 6 })).toContain(' 3 ');
    expect(averageLine({ ...totals, ...rest, shots: 0, hits: 0 })).toContain('—');
  });

  it('uma linha por jogador local, na ordem pedida', () => {
    const sim = duel();
    const v = sim.view();
    (v.kills as Uint16Array).set([4, 6, 15, 10]);
    (v.deaths as Uint16Array).set([9, 7, 3, 8]);
    const st = createMatchStats(v.capacity);
    st.shots.set([40, 0]);
    st.hits.set([10, 0]);
    st.bestStreak.set([2, 5]);
    expect(localRows(st, v, [1, 0])).toEqual([
      { entity: 1, kills: 6, deaths: 7, accuracy: -1, streak: 5 },
      { entity: 0, kills: 4, deaths: 9, accuracy: 25, streak: 2 },
    ]);
  });
});

describe('nível rápido', () => {
  it('um passo para cada lado sem passar das pontas; a ação do "Ajustar desafio" vira nível', () => {
    expect([stepLevel('normal', -1), stepLevel('normal', 1)]).toEqual(['chill', 'sweaty']);
    expect([stepLevel('vibe', -1), stepLevel('tryhard', 1)]).toEqual(['vibe', 'tryhard']);
    expect([challengeLevel('level:sweaty'), challengeLevel('level:xx'), challengeLevel('back')]).toEqual([
      'sweaty',
      null,
      null,
    ]);
  });
});
