import { DEBUT_PRESET, type MatchRecipe } from '@boboforces/format';
import {
  BOMB,
  BOX,
  ENTITY_FLAG,
  ENTITY_KIND,
  NULL_ENTITY,
  ROUND,
  ROUND_PHASE,
  STRIKE_DATA,
  STRIKE_SHOP,
  WEAPON_CODE,
  type SimView,
} from '@boboforces/sim';
import { t, type StringKey } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { moreModePreset } from '../more-modes.ts';
import { trainingPreset } from '../training.ts';
import {
  briefKind,
  createBriefWatch,
  downedMateNear,
  leaderOf,
  modeLine,
  modeObjective,
  pctLabel,
  sceneModeTitle,
  SHOP_ITEM,
  standingOf,
  strikeShopStates,
  trainingPauseHelp,
  trainingPauseItems,
  watchBrief,
  boxMarkOn,
  BOX_MARK_S,
  type BriefContext,
} from './mode-brief.ts';

/** M13 (Q1a): a partida que se explica (sem desenho: o que a cena mostra e quando avisa). */

const ffa: MatchRecipe = { ...DEBUT_PRESET, mode: 'warfare.ffa', match: { timeLimitS: 300, scoreLimit: 15 } };

describe('M13 (Q1a): o objetivo do modo na contagem', () => {
  it('cada card tem a sua frase; o Sandbox e o Treino ficam sem', () => {
    expect(modeObjective(DEBUT_PRESET)).toBe('Primeiro time a 30 abates vence.');
    expect(modeObjective(ffa)).toBe('Primeiro a 15 abates vence.');
    expect(modeObjective({ ...ffa, match: { timeLimitS: 300, scoreLimit: 0 } })).toBe('Quem abater mais vence.');
    expect(modeObjective(moreModePreset('gunGame')!)).toBe('Primeiro a subir as 7 armas.');
    expect(modeObjective(moreModePreset('strike')!, true)).toBe('Você ataca: plante a Boom Box em A ou B.');
    expect(modeObjective(moreModePreset('strike')!, false)).toBe('Você defende: não deixe plantar a Boom Box.');
    expect(modeObjective(moreModePreset('strike')!)).toBe('Plante ou desarme a Boom Box.');
    expect(modeObjective(moreModePreset('zombiesArmed')!)).toBe('Sobreviva às ondas de soldados.');
    const zombies: MatchRecipe = { ...DEBUT_PRESET, mode: 'zombies', teams: [{ humans: 'all', bots: [] }] };
    expect(modeObjective(zombies)).toBe('Sobreviva às 10 ondas.');
    expect(modeObjective({ ...zombies, zombies: { waves: 0 } })).toBe('Sobreviva às ondas o quanto der.');
    expect(modeObjective({ ...DEBUT_PRESET, mode: 'sandbox' })).toBe('');
    expect(modeObjective(trainingPreset())).toBe('');
    // Todo card da página de modos (o Treino à parte) diz alguma coisa e não devolve chave crua.
    for (const id of [
      'warfare.domination',
      'infection',
      'juggernaut',
      'chaos',
      'paintball',
      'zombiesFortress',
      'juggernautFixed',
      'royale',
    ]) {
      const line = modeObjective(moreModePreset(id)!);
      expect(line, id).not.toBe('');
      expect(line, id).not.toMatch(/^[a-z]+\.[a-z]/);
    }
  });

  it('o tipo de cada card (o Gun Game é um FFA com a escada; o Chaos e o Infection, Times com o bloco)', () => {
    expect(briefKind(moreModePreset('gunGame')!)).toBe('gunGame');
    expect(briefKind(moreModePreset('infection')!)).toBe('infection');
    expect(briefKind(moreModePreset('chaos')!)).toBe('chaos');
    expect(briefKind(moreModePreset('juggernautFixed')!)).toBe('juggFixed');
    expect(briefKind(moreModePreset('zombiesFortress')!)).toBe('fortress');
    expect(briefKind(moreModePreset('royaleGrande')!)).toBe('royale');
    expect(briefKind(ffa)).toBe('ffa');
  });

  it('o Tab com o nome do card (o loading usa o `homeSummary` da casa, M13 D)', () => {
    const gg = moreModePreset('gunGame')!;
    expect(sceneModeTitle(gg)).toBe('Gun Game');
    expect(sceneModeTitle(DEBUT_PRESET)).toBe(t('mode.warfare.tdm'));
  });
});

// --- Uma vista falsa: só os campos que o `mode-brief` lê. ---
interface FakeView {
  count: number;
  alive: Uint8Array;
  kind: Uint8Array;
  flags: Uint16Array;
  respawnTicks: Int32Array;
  team: Uint8Array;
  points: Int32Array;
  kills: Uint16Array;
  armor: Uint8Array;
  kit: Uint8Array;
  loadout: Uint8Array;
  slotClip: Uint16Array;
  position: Float64Array;
  reviveTicks: Int32Array;
  selfUp: Uint8Array;
  match: { phase: string; zombieWave: number };
  rounds: { data: Int32Array } | null;
  strike: { data: Float64Array } | null;
  mapObjects: { boxSpots: number; boxState: Int32Array } | null;
}

function fakeView(n: number): FakeView {
  return {
    count: n,
    alive: new Uint8Array(n).fill(1),
    kind: new Uint8Array(n).fill(ENTITY_KIND.bobo),
    flags: new Uint16Array(n),
    respawnTicks: new Int32Array(n),
    team: new Uint8Array(n),
    points: new Int32Array(n),
    kills: new Uint16Array(n),
    armor: new Uint8Array(n),
    kit: new Uint8Array(n),
    loadout: new Uint8Array(n * 5).fill(255),
    slotClip: new Uint16Array(n * 5),
    position: new Float64Array(n * 3),
    reviveTicks: new Int32Array(n),
    selfUp: new Uint8Array(n),
    match: { phase: 'playing', zombieWave: 0 },
    rounds: null,
    strike: null,
    mapObjects: null,
  };
}
const asView = (f: FakeView): SimView => f as unknown as SimView;

function ctx(kind: BriefContext['kind'], locals: number[], extra: Partial<BriefContext> = {}): BriefContext {
  return {
    kind,
    locals,
    nameOf: (i) => `Bot ${i}`,
    weaponName: (code) => `arma ${code}`,
    ladder: [],
    zombieWaves: 0,
    zombieRecord: 0,
    ...extra,
  };
}

describe('M13 (Q1a): o placar (o líder e a posição)', () => {
  it('o líder pelos pontos, no empate o de mais abates; a posição divide o empate', () => {
    const v = fakeView(4);
    v.points.set([2, 5, 5, 1]);
    v.kills.set([3, 6, 8, 1]);
    expect(leaderOf(asView(v), v.points)).toBe(2);
    const out = { place: 0, count: 0 };
    expect(standingOf(asView(v), 0, v.points, out)).toEqual({ place: 3, count: 4 });
    expect(standingOf(asView(v), 1, v.points, out)).toEqual({ place: 1, count: 4 });
    // Quem está fora de jogo do dono (morto, sem contagem) não conta.
    v.flags[3] = ENTITY_FLAG.dead;
    v.respawnTicks[3] = -1;
    expect(standingOf(asView(v), 0, v.points, out).count).toBe(3);
  });

  it('a linha do Gun Game e do FFA: a vez do jogador; o líder só quando alguém pontuou; no sofá, quem lidera', () => {
    const base = {
      ladder: [WEAPON_CODE.rifle, WEAPON_CODE.smg, WEAPON_CODE.knife],
      weaponName: (code: number): string => (code === WEAPON_CODE.smg ? 'Buzzer' : 'Faca'),
      place: 2,
      count: 8,
      goal: 15,
    };
    const gg = { ...base, gunGame: true };
    expect(modeLine({ ...gg, mine: 0, leaderName: 'P1', leaderScore: 0, leaderIsYou: true })).toBe(
      'NÍVEL 1 DE 3 · PRÓXIMA: BUZZER',
    );
    expect(modeLine({ ...gg, mine: 0, leaderName: 'Jorge', leaderScore: 1, leaderIsYou: false })).toBe(
      'NÍVEL 1 DE 3 · PRÓXIMA: BUZZER · LÍDER: JORGE',
    );
    expect(modeLine({ ...gg, mine: 2, leaderName: 'P1', leaderScore: 2, leaderIsYou: true })).toBe(
      'NÍVEL 3 DE 3 · ÚLTIMA ARMA! · LÍDER: VOCÊ',
    );
    expect(modeLine({ ...gg, mine: -1, leaderName: 'Jorge', leaderScore: 1, leaderIsYou: false })).toBe(
      'LÍDER: JORGE · NÍVEL 2 DE 3',
    );
    const ffaLine = { ...base, gunGame: false };
    expect(modeLine({ ...ffaLine, mine: 7, leaderName: 'Jorge', leaderScore: 9, leaderIsYou: false })).toBe(
      '2º DE 8 · 7/15',
    );
    expect(modeLine({ ...ffaLine, goal: 0, mine: 7, leaderName: '', leaderScore: 0, leaderIsYou: false })).toBe(
      '2º DE 8 · 7 ABATES',
    );
    expect(modeLine({ ...ffaLine, mine: -1, leaderName: 'Jorge', leaderScore: 9, leaderIsYou: false })).toBe(
      'LÍDER: JORGE · 9/15',
    );
  });

  it('o colega caído mais perto, do mesmo time e ao alcance', () => {
    const v = fakeView(3);
    v.position.set([0, 0, 0, 1, 0, 0, 0.5, 0, 0]);
    expect(downedMateNear(asView(v), 0, 1.5)).toBe(-1);
    v.flags[1] = ENTITY_FLAG.downed;
    v.flags[2] = ENTITY_FLAG.downed;
    expect(downedMateNear(asView(v), 0, 1.5)).toBe(2);
    v.team[2] = 1;
    expect(downedMateNear(asView(v), 0, 1.5)).toBe(1);
    expect(downedMateNear(asView(v), 0, 0.8)).toBe(-1);
    // Revisão: quem levanta sozinho não pede ajuda (a sim nem deixa levantar ele).
    v.selfUp[1] = 1;
    expect(downedMateNear(asView(v), 0, 1.5)).toBe(-1);
  });
});

describe('M13 (Q1a): a loja do BoboStrike', () => {
  it('sem dinheiro fica vermelho; o que já tem fica apagado; o kit é da defesa', () => {
    const v = fakeView(1);
    v.points[0] = 1300;
    v.armor[0] = 50;
    v.loadout[0] = WEAPON_CODE.smg;
    const out = new Uint8Array(STRIKE_SHOP.length);
    strikeShopStates(asView(v), 0, 1, out);
    const at = (id: string): number => out[STRIKE_SHOP.findIndex((it) => it.id === id)]!;
    expect(at('smg')).toBe(SHOP_ITEM.owned);
    expect(at('shotgun')).toBe(SHOP_ITEM.ok);
    expect(at('rifle')).toBe(SHOP_ITEM.poor);
    expect(at('armor50')).toBe(SHOP_ITEM.owned);
    expect(at('armor100')).toBe(SHOP_ITEM.ok);
    expect(at('kit')).toBe(SHOP_ITEM.ok);
    // No ataque (o time 0 ataca), o kit não serve.
    strikeShopStates(asView(v), 0, 0, out);
    expect(at('kit')).toBe(SHOP_ITEM.otherSide);
  });
});

describe('M13 (Q1a): os avisos de momento do modo', () => {
  it('Infection: o 1º infectado, o jogador infectado e o último sobrevivente (a 1ª olhada só guarda)', () => {
    const v = fakeView(4);
    const w = createBriefWatch(4);
    const notes: string[] = [];
    const c = ctx('infection', [0]);
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    expect(notes).toEqual([]);
    v.team[2] = 1;
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    expect(notes).toEqual(['BOT 2 É O PRIMEIRO INFECTADO']);
    v.team[0] = 1;
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    expect(notes[1]).toBe('VOCÊ FOI INFECTADO');
    v.team[1] = 1;
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    expect(notes[2]).toBe('ÚLTIMO SOBREVIVENTE: BOT 3');
    expect(notes).toHaveLength(3);
  });

  it('Infection: você é o 1º infectado', () => {
    const v = fakeView(3);
    const w = createBriefWatch(3);
    const notes: string[] = [];
    watchBrief(w, asView(v), ctx('infection', [1]), 0, (s) => notes.push(s));
    v.team[1] = 1;
    watchBrief(w, asView(v), ctx('infection', [1]), 0, (s) => notes.push(s));
    expect(notes).toEqual(['VOCÊ É O PRIMEIRO INFECTADO']);
  });

  it('Gun Game: o nível sobe (com a arma) e cai; o último nível (vitória) não avisa', () => {
    const v = fakeView(2);
    const w = createBriefWatch(2);
    const notes: string[] = [];
    const c = ctx('gunGame', [0], { ladder: [WEAPON_CODE.rifle, WEAPON_CODE.smg, WEAPON_CODE.knife] });
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    v.points[0] = 1;
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    v.points[0] = 0;
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    v.points[0] = 3;
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    expect(notes).toEqual([`NÍVEL 2: ARMA ${WEAPON_CODE.smg}`, 'CAIU PARA O NÍVEL 1']);
  });

  it('BoboStrike: a Boom Box na mão do jogador', () => {
    const v = fakeView(2);
    v.strike = { data: new Float64Array(16) };
    v.strike.data[STRIKE_DATA.bomb] = BOMB.carried;
    v.strike.data[STRIKE_DATA.carrier] = NULL_ENTITY;
    v.rounds = { data: new Int32Array(8) };
    v.rounds.data[ROUND.round] = 1;
    v.rounds.data[ROUND.phase] = ROUND_PHASE.live;
    const w = createBriefWatch(2);
    const notes: string[] = [];
    watchBrief(w, asView(v), ctx('strike', [0]), 0, (s) => notes.push(s));
    v.strike.data[STRIKE_DATA.carrier] = 0x10001; // a entidade 1 (geração 1)
    watchBrief(w, asView(v), ctx('strike', [0]), 0, (s) => notes.push(s));
    expect(notes).toEqual([]);
    // Na compra, o jogador já carrega, mas o aviso espera a rodada valer.
    v.rounds.data[ROUND.phase] = ROUND_PHASE.buy;
    v.strike.data[STRIKE_DATA.carrier] = 0x10000; // a entidade 0, o jogador
    watchBrief(w, asView(v), ctx('strike', [0]), 0, (s) => notes.push(s));
    expect(notes).toEqual([]);
    v.rounds.data[ROUND.phase] = ROUND_PHASE.live;
    watchBrief(w, asView(v), ctx('strike', [0]), 0, (s) => notes.push(s));
    // Revisão: na largada da rodada, junto do número dela (o aviso da rodada sai no mesmo quadro).
    expect(notes).toEqual(['RODADA 1 · VOCÊ ESTÁ COM A BOOM BOX']);
    // No meio da rodada (pegou do chão), só a Boom Box.
    v.strike.data[STRIKE_DATA.carrier] = 0x10001;
    watchBrief(w, asView(v), ctx('strike', [0]), 0, (s) => notes.push(s));
    v.strike.data[STRIKE_DATA.carrier] = 0x10000;
    watchBrief(w, asView(v), ctx('strike', [0]), 0, (s) => notes.push(s));
    expect(notes[1]).toBe('VOCÊ ESTÁ COM A BOOM BOX');
  });

  it('Zombies: a caixa mudou de lugar (com a marca por 10 s) e o recorde', () => {
    const v = fakeView(1);
    v.mapObjects = { boxSpots: 3, boxState: new Int32Array(8) };
    v.match.zombieWave = 3;
    const w = createBriefWatch(1);
    const notes: string[] = [];
    const c = ctx('zombies', [0], { zombieWaves: 10, zombieRecord: 3 });
    watchBrief(w, asView(v), c, 0, (s) => notes.push(s));
    v.mapObjects.boxState[BOX.active] = 2;
    watchBrief(w, asView(v), c, 5, (s) => notes.push(s));
    expect(notes).toEqual(['A CAIXA MUDOU DE LUGAR']);
    expect(boxMarkOn(w, 5 + BOX_MARK_S - 0.1)).toBe(true);
    expect(boxMarkOn(w, 5 + BOX_MARK_S)).toBe(false);
    v.match.zombieWave = 4;
    watchBrief(w, asView(v), c, 6, (s) => notes.push(s));
    v.match.zombieWave = 5;
    watchBrief(w, asView(v), c, 7, (s) => notes.push(s));
    expect(notes.slice(1)).toEqual(['ONDA 4 DE 10 · NOVO RECORDE!']);
  });
});

describe('M13 (Q1a): os rótulos e o Treino', () => {
  it('"JUGG 62%" só é montado quando o número muda', () => {
    const cache = { pct: -1, text: '' };
    const a = pctLabel(cache, 'hud.jugg.pct', 61.6);
    expect(a).toBe('JUGG 62%');
    expect(pctLabel(cache, 'hud.jugg.pct', 62.2)).toBe(a);
    expect(pctLabel(cache, 'hud.jugg.pct', 140)).toBe('JUGG 100%');
  });

  it('a pausa do Treino tem o "Zerar números" depois do Calibrar mira, com a frase de ajuda', () => {
    const items = trainingPauseItems(false, false);
    // M13 (Q1b): o "Trocar arma" fica no canto de cima (`TRAINING_WEAPON_CORNER`), fora da coluna.
    expect(items.map((n) => n.id)).toEqual(['calibrate', 'trainingReset', 'settings', 'unstuck', 'quit']);
    expect(trainingPauseHelp('trainingReset')).toBe(t('pause.training.help.reset' as StringKey));
    expect(trainingPauseHelp('trainingWeapon')).toBe(t('pause.training.help.weapon' as StringKey));
    expect(trainingPauseHelp('settings')).toBeNull();
  });
});
