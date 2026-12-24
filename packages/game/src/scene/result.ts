import type { VersusTotals } from '@boboforces/format';
import { ENTITY_KIND, entityIndex, isOwnerDormant, NULL_ENTITY, type SimEvent, type SimView } from '@boboforces/sim';
import { t } from '@boboforces/ui';
import type { MatchRecord } from '../scene-api.ts';

/**
 * M2 (fase 2e): as contas do resultado (gameplay.md §2.2; arte-ux.md §6). Os números saem dos EVENTOS da partida
 * (determinísticos), sem mexer no estado da sim: tiros e acertos por bobo (o chumbo da escopeta e o foguete contam um
 * tiro por tick), a maior sequência de abates sem morrer, quem mais matou você (Nêmesis), quem você mais matou
 * (Freguês), as quedas e mortes por conta própria. Puro, alocado uma vez por partida.
 */

export interface MatchStats {
  readonly capacity: number;
  readonly shots: Uint16Array;
  readonly hits: Uint16Array;
  /** M2 (fase 4g): ticks com acerto na cabeça (um por tick, como os acertos). */
  readonly heads: Uint16Array;
  readonly streak: Uint16Array;
  readonly bestStreak: Uint16Array;
  /** Mortes sem matador ou pela própria mão (queda, vazio, o próprio foguete). */
  readonly mishaps: Uint16Array;
  /** Último tick com tiro e com acerto de cada bobo (um por tick). */
  readonly shotTick: Int32Array;
  readonly hitTick: Int32Array;
  readonly headTick: Int32Array;
  /** Quantas vezes cada bobo matou o humano, e quantas vezes o humano matou cada um. */
  readonly killedHuman: Uint16Array;
  readonly killedByHuman: Uint16Array;
  /**
   * M2 (fase 5d): Bobo Training: o tick do 1º acerto do humano em cada bobo desde que ele nasceu (-1 = nenhum) e o TTK
   * somado ([ticks, abates]): do 1º acerto ao abate.
   */
  readonly humanFirstHit: Int32Array;
  readonly ttk: Float64Array;
  /** M3 (fase 6a): Bobo Zombies: abates na cabeça, vezes que caiu e colegas que levantou, por bobo. */
  readonly headKills: Uint16Array;
  readonly downs: Uint16Array;
  readonly revives: Uint16Array;
}

export function createMatchStats(capacity: number): MatchStats {
  return {
    capacity,
    shots: new Uint16Array(capacity),
    hits: new Uint16Array(capacity),
    heads: new Uint16Array(capacity),
    streak: new Uint16Array(capacity),
    bestStreak: new Uint16Array(capacity),
    mishaps: new Uint16Array(capacity),
    shotTick: new Int32Array(capacity).fill(-1),
    hitTick: new Int32Array(capacity).fill(-1),
    headTick: new Int32Array(capacity).fill(-1),
    killedHuman: new Uint16Array(capacity),
    killedByHuman: new Uint16Array(capacity),
    humanFirstHit: new Int32Array(capacity).fill(-1),
    ttk: new Float64Array(2),
    headKills: new Uint16Array(capacity),
    downs: new Uint16Array(capacity),
    revives: new Uint16Array(capacity),
  };
}

/** Soma um evento da partida. `human` = a entidade do jogador (`NULL_ENTITY` sem humano). */
export function recordMatchEvent(st: MatchStats, ev: SimEvent, human: number): void {
  switch (ev.type) {
    case 'shot':
      countShot(st, ev.shooter, ev.tick);
      break;
    case 'projectile':
      if (ev.action === 'launch') countShot(st, ev.owner, ev.tick);
      break;
    case 'hit': {
      if (ev.shooter === NULL_ENTITY || ev.shooter === ev.target) break;
      const a = entityIndex(ev.shooter);
      if (a >= st.capacity) break;
      if (human !== NULL_ENTITY && ev.shooter === human) {
        const v = entityIndex(ev.target);
        if (v < st.capacity && st.humanFirstHit[v]! < 0) st.humanFirstHit[v] = ev.tick;
      }
      if (ev.part === 'head' && st.headTick[a] !== ev.tick) {
        st.headTick[a] = ev.tick;
        st.heads[a] = st.heads[a]! + 1;
      }
      if (st.hitTick[a] === ev.tick) break;
      st.hitTick[a] = ev.tick;
      st.hits[a] = st.hits[a]! + 1;
      break;
    }
    case 'kill': {
      const v = entityIndex(ev.victim);
      if (v < st.capacity) {
        const first = st.humanFirstHit[v]!;
        if (human !== NULL_ENTITY && ev.killer === human && first >= 0) {
          st.ttk[0] = st.ttk[0]! + (ev.tick - first);
          st.ttk[1] = st.ttk[1]! + 1;
        }
        st.humanFirstHit[v] = -1;
      }
      if (v < st.capacity) st.streak[v] = 0;
      if (ev.killer === NULL_ENTITY || ev.killer === ev.victim) {
        if (v < st.capacity) st.mishaps[v] = st.mishaps[v]! + 1;
        break;
      }
      const k = entityIndex(ev.killer);
      if (k >= st.capacity) break;
      if (ev.headshot) st.headKills[k] = st.headKills[k]! + 1;
      st.streak[k] = st.streak[k]! + 1;
      if (st.streak[k]! > st.bestStreak[k]!) st.bestStreak[k] = st.streak[k]!;
      if (human !== NULL_ENTITY && ev.victim === human) st.killedHuman[k] = st.killedHuman[k]! + 1;
      if (human !== NULL_ENTITY && ev.killer === human && v < st.capacity) {
        st.killedByHuman[v] = st.killedByHuman[v]! + 1;
      }
      break;
    }
    case 'down': {
      // M3 (fase 6a): caiu, e quem levantou um colega (levantar sozinho não conta).
      const e = entityIndex(ev.entity);
      if (ev.action === 'down' && e < st.capacity) st.downs[e] = st.downs[e]! + 1;
      if (ev.action === 'revive' && ev.by !== NULL_ENTITY) {
        const b = entityIndex(ev.by);
        if (b < st.capacity) st.revives[b] = st.revives[b]! + 1;
      }
      break;
    }
    default:
      break;
  }
}

function countShot(st: MatchStats, shooter: number, tick: number): void {
  if (shooter === NULL_ENTITY) return;
  const i = entityIndex(shooter);
  if (i >= st.capacity || st.shotTick[i] === tick) return;
  st.shotTick[i] = tick;
  st.shots[i] = st.shots[i]! + 1;
}

/** M2 (fase 5d): os números do Bobo Training do humano: precisão e cabeça (%, -1 = sem dado) e TTK médio (s, -1). */
export interface TrainingNumbers {
  accuracy: number;
  headPct: number;
  ttkS: number;
  kills: number;
}

export function trainingNumbers(st: MatchStats, view: SimView, human: number, hz: number, out: TrainingNumbers): void {
  out.accuracy = human >= 0 ? accuracyPct(st, human) : -1;
  const hits = human >= 0 ? st.hits[human]! : 0;
  out.headPct = hits > 0 ? Math.round((Math.min(st.heads[human]!, hits) * 100) / hits) : -1;
  out.ttkS = st.ttk[1]! > 0 ? st.ttk[0]! / st.ttk[1]! / hz : -1;
  out.kills = human >= 0 ? view.kills[human]! : 0;
}

/** Precisão (0..100, inteiro) de um bobo; -1 sem tiro. */
export function accuracyPct(st: MatchStats, i: number): number {
  const s = st.shots[i]!;
  return s === 0 ? -1 : Math.round((Math.min(st.hits[i]!, s) * 100) / s);
}

/** Prêmios bobos (arte-ux.md §6: até 3), na ordem em que entram. */
export const PRIZES = ['crookedAim', 'kamikaze', 'coward', 'waiter', 'immortal'] as const;
export type Prize = (typeof PRIZES)[number];

/** Mínimos para um prêmio valer (ninguém leva "Mira torta" com 3 tiros). */
export const PRIZE_RULES = { crookedAimMinShots: 20, waiterMinAssists: 3, immortalMinKills: 1 } as const;

export interface PrizeWinner {
  readonly prize: Prize;
  /** Índice da entidade. */
  readonly entity: number;
}

export type MatchOutcome = 'win' | 'loss' | 'draw';

/** O que a tela de resultado mostra (índices de entidade; os nomes saem da tabela do `game`). */
export interface MatchSummary {
  readonly outcome: MatchOutcome;
  /** TDM: pontos do seu time e do outro; FFA: seus abates e os do vencedor. */
  readonly ownScore: number;
  readonly otherScore: number;
  /** FFA: quem venceu (índice), -1 no empate e no TDM. */
  readonly winner: number;
  readonly mvp: number;
  /** Quem mais te matou e quantas vezes (-1/0 = ninguém). */
  readonly nemesis: number;
  readonly nemesisKills: number;
  /** Quem você mais matou e quantas vezes. */
  readonly victim: number;
  readonly victimKills: number;
  readonly kills: number;
  /** M2 (fase 4g): o resto dos números do jogador, para o `stats@1`. */
  readonly deaths: number;
  readonly assists: number;
  readonly shots: number;
  readonly hits: number;
  readonly headshots: number;
  /** -1 = sem tiro. */
  readonly accuracy: number;
  readonly bestStreak: number;
  readonly prizes: readonly PrizeWinner[];
  /** Derrota feia (GDD §3.8): perdeu com metade ou menos dos pontos do outro lado; o foco vai para "Mais fácil". */
  readonly uglyLoss: boolean;
  /**
   * M13 (Q4): o passeio: venceu com o dobro (ou mais) dos pontos do 2º colocado (no FFA, o melhor dos outros) e K/D ≥ 2.
   * O resultado convida a subir ("Fácil demais? Mais difícil.") e põe o foco no Mais difícil.
   */
  readonly stomp: boolean;
}

/** M13 (Q4): as contas do passeio. */
export const STOMP_RULES = { scoreRatio: 2, kd: 2 } as const;

/** M9 (fase 5): os bots fora de jogo pelo dono (a reserva do Sandbox, os tirados) não concorrem a nada. */
function isBobo(view: SimView, i: number): boolean {
  return view.alive[i] === 1 && view.kind[i] === ENTITY_KIND.bobo && !isOwnerDormant(view, i);
}

/** O bobo com a maior `score` (empate: a menor `tie`, depois o menor índice); -1 se nenhum passa no `ok`. */
function best(
  view: SimView,
  ok: (i: number) => boolean,
  score: (i: number) => number,
  tie: (i: number) => number,
): number {
  let pick = -1;
  for (let i = 0; i < view.count; i++) {
    if (!isBobo(view, i) || !ok(i)) continue;
    if (pick < 0 || score(i) > score(pick) || (score(i) === score(pick) && tie(i) < tie(pick))) pick = i;
  }
  return pick;
}

/** Vitória, derrota ou empate do bobo `human` (FFA: ele venceu; times: o time dele venceu). */
function outcomeOf(view: SimView, human: number, ffa: boolean): MatchOutcome {
  const m = view.match;
  // M3 (fase 2d): Bobo Zombies (já abriu alguma onda): passou da última ou caiu; não existe empate.
  if (m.zombieWave > 0) return m.winnerTeam === 0 ? 'win' : 'loss';
  // M7 (fase 8): no Royale, a colocação do esquadrão (1º vence; quem saiu perdeu, mesmo com a partida seguindo).
  const rv = view.royale;
  if (rv !== null && human >= 0) {
    const place = rv.place[view.team[human]!] ?? 0;
    if (place === 1) return 'win';
    if (place > 1) return 'loss';
  }
  if (ffa) {
    const winner = m.winnerEntity !== NULL_ENTITY ? entityIndex(m.winnerEntity) : -1;
    return winner < 0 ? 'draw' : winner === human ? 'win' : 'loss';
  }
  const team = human >= 0 ? view.team[human]! : 0;
  return m.winnerTeam < 0 ? 'draw' : m.winnerTeam === team ? 'win' : 'loss';
}

/** Monta o resumo no fim da partida. `human` = índice da entidade do jogador (-1 sem humano). */
/**
 * `ffa` = o vencedor é um bobo, não um time (o FFA, e no M6 o Juggernaut); `byPoints` = o placar de cada um são os
 * pontos (os segundos de Jugg), não os abates. M13 (Q1a, revisão): `ladder` > 0 = o Gun Game com a escada desse
 * tamanho: o placar é o nível da HUD, `min(pontos + 1, ladder)` (os pontos da sim começam em 0).
 */
export function summarizeMatch(
  st: MatchStats,
  view: SimView,
  human: number,
  ffa: boolean,
  byPoints = false,
  ladder = 0,
): MatchSummary {
  const m = view.match;
  let ownScore = 0;
  let otherScore = 0;
  const outcome = outcomeOf(view, human, ffa);
  let winner = -1;
  if (ffa) {
    winner = m.winnerEntity !== NULL_ENTITY ? entityIndex(m.winnerEntity) : -1;
    const score = byPoints || ladder > 0 ? view.points : view.kills;
    const shown = (i: number): number => (ladder > 0 ? Math.min(score[i]! + 1, ladder) : score[i]!);
    ownScore = human >= 0 ? shown(human) : 0;
    otherScore = winner >= 0 ? shown(winner) : 0;
  } else {
    const team = human >= 0 ? view.team[human]! : 0;
    ownScore = m.teamScore[team] ?? 0;
    for (let tIdx = 0; tIdx < m.teamScore.length; tIdx++) {
      if (tIdx !== team && m.teamScore[tIdx]! > otherScore) otherScore = m.teamScore[tIdx]!;
    }
  }
  // Refino R4 (#79): sem ninguém com abate ou assistência, não há MVP (era o 1º da lista, com 0).
  // M14 (T): no Gun Game é quem fechou a escada ou chegou mais alto, com as contas da sim: o nível e os abates nele
  // (`ladderScore`); no empate, mais abates e depois menos mortes (`beats`).
  const mvp = best(
    view,
    (i) => view.kills[i]! + view.assists[i]! > 0,
    (i) => (ladder > 0 ? view.points[i]! * 4 + view.ladderKills[i]! : view.kills[i]! + view.assists[i]! * 0.5),
    (i) => view.deaths[i]! - (ladder > 0 ? view.kills[i]! * 1e5 : 0),
  );
  const nemesis =
    human >= 0
      ? best(
          view,
          (i) => st.killedHuman[i]! > 0,
          (i) => st.killedHuman[i]!,
          () => 0,
        )
      : -1;
  const victim =
    human >= 0
      ? best(
          view,
          (i) => st.killedByHuman[i]! > 0,
          (i) => st.killedByHuman[i]!,
          () => 0,
        )
      : -1;
  // Prêmios: um por bobo (quem já levou sai da disputa dos próximos), na ordem de `PRIZES`, até 3.
  const prizes: PrizeWinner[] = [];
  const free = (i: number): boolean => !prizes.some((p) => p.entity === i);
  for (const prize of PRIZES) {
    if (prizes.length >= 3) break;
    let pick: number;
    if (prize === 'crookedAim') {
      pick = best(
        view,
        (i) => free(i) && st.shots[i]! >= PRIZE_RULES.crookedAimMinShots,
        (i) => -accuracyPct(st, i),
        (i) => -st.shots[i]!,
      );
    } else if (prize === 'kamikaze') {
      pick = best(
        view,
        (i) => free(i) && st.mishaps[i]! > 0,
        (i) => st.mishaps[i]!,
        () => 0,
      );
    } else if (prize === 'coward') {
      pick = best(
        view,
        free,
        (i) => -st.shots[i]!,
        (i) => view.kills[i]!,
      );
    } else if (prize === 'waiter') {
      pick = best(
        view,
        (i) => free(i) && view.assists[i]! >= PRIZE_RULES.waiterMinAssists,
        (i) => view.assists[i]!,
        () => 0,
      );
    } else {
      pick = best(
        view,
        (i) => free(i) && view.kills[i]! >= PRIZE_RULES.immortalMinKills,
        (i) => -view.deaths[i]!,
        (i) => -view.kills[i]!,
      );
    }
    if (pick >= 0) prizes.push({ prize, entity: pick });
  }
  // M13 (Q4): o passeio. No FFA o "outro" do placar é o vencedor (você mesmo, ao vencer): conta o melhor dos outros.
  let rivalScore = otherScore;
  if (ffa && human >= 0) {
    const score = byPoints ? view.points : view.kills;
    rivalScore = 0;
    for (let i = 0; i < view.count; i++) {
      if (i !== human && isBobo(view, i) && score[i]! > rivalScore) rivalScore = score[i]!;
    }
  }
  const kills = human >= 0 ? view.kills[human]! : 0;
  const deaths = human >= 0 ? view.deaths[human]! : 0;
  const stomp =
    outcome === 'win' &&
    ownScore > 0 &&
    ownScore >= rivalScore * STOMP_RULES.scoreRatio &&
    kills >= Math.max(1, deaths) * STOMP_RULES.kd;
  return {
    stomp,
    outcome,
    ownScore,
    otherScore,
    winner,
    mvp,
    nemesis,
    nemesisKills: nemesis >= 0 ? st.killedHuman[nemesis]! : 0,
    victim,
    victimKills: victim >= 0 ? st.killedByHuman[victim]! : 0,
    kills: human >= 0 ? view.kills[human]! : 0,
    deaths: human >= 0 ? view.deaths[human]! : 0,
    assists: human >= 0 ? view.assists[human]! : 0,
    shots: human >= 0 ? st.shots[human]! : 0,
    hits: human >= 0 ? Math.min(st.hits[human]!, st.shots[human]!) : 0,
    headshots: human >= 0 ? st.heads[human]! : 0,
    accuracy: human >= 0 ? accuracyPct(st, human) : -1,
    bestStreak: human >= 0 ? st.bestStreak[human]! : 0,
    prizes,
    uglyLoss: outcome === 'loss' && ownScore * 2 <= otherScore,
  };
}

const OUTCOME_RANK: Readonly<Record<MatchOutcome, number>> = { loss: 0, draw: 1, win: 2 };

/**
 * Rodada 8 (D5): o que a partida soma no `stats@1` com todos os jogadores locais (`humans` = índices de entidade): os
 * números somados; o resultado é o melhor deles (nos times é o mesmo para todos; no FFA, vitória se um local venceu);
 * os recordes olham o melhor jogador. Uma vez por partida.
 */
export function localMatchRecord(
  st: MatchStats,
  view: SimView,
  humans: readonly number[],
  ffa: boolean,
  playTimeS: number,
  zombies?: { readonly key: string; readonly wave: number },
): MatchRecord {
  let outcome: MatchOutcome = 'loss';
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let shots = 0;
  let hits = 0;
  let headshots = 0;
  let bestKills = 0;
  let bestStreak = 0;
  for (const h of humans) {
    const o = outcomeOf(view, h, ffa);
    if (OUTCOME_RANK[o] > OUTCOME_RANK[outcome]) outcome = o;
    kills += view.kills[h]!;
    deaths += view.deaths[h]!;
    assists += view.assists[h]!;
    shots += st.shots[h]!;
    hits += Math.min(st.hits[h]!, st.shots[h]!);
    headshots += st.heads[h]!;
    bestKills = Math.max(bestKills, view.kills[h]!);
    bestStreak = Math.max(bestStreak, st.bestStreak[h]!);
  }
  // M3 (fase 6a): no Bobo Zombies os recordes de abates e de sequência ficam como estão (são do Warfare: uma onda de
  // zumbis passaria de qualquer partida); vale o recorde de onda.
  if (zombies !== undefined) {
    return { outcome, kills, deaths, assists, shots, hits, headshots, bestKills: 0, bestStreak: 0, playTimeS, zombies };
  }
  // M13 (Q4): a partida versus jogada sozinho entra na conta da média do resultado.
  const versus = humans.length === 1 ? { versus: true } : {};
  return { outcome, kills, deaths, assists, shots, hits, headshots, bestKills, bestStreak, playTimeS, ...versus };
}

/** M13 (Q4): a média só aparece com tantas partidas já terminadas antes desta (da 3ª em diante). */
export const AVERAGE_MIN_MATCHES = 2;

/**
 * M13 (Q4): a média das partidas de antes ("Média: 3,1 abates · 31%"), com a conta `stats.versus` ANTES de somar esta
 * (senão a partida puxa a própria média): só as partidas versus jogadas sozinho (o sofá somava todos os locais numa
 * partida, e o Bobo Zombies, os abates de zumbi). `null` antes da 3ª partida contada.
 */
export function averageLine(totals: Readonly<VersusTotals> | undefined): string | null {
  if (totals === undefined || totals.matches < AVERAGE_MIN_MATCHES) return null;
  const kills = Math.round((totals.kills * 10) / totals.matches) / 10;
  const accuracy =
    totals.shots > 0
      ? `${Math.round((Math.min(totals.hits, totals.shots) * 100) / totals.shots)}%`
      : t('result.noAccuracy');
  return t('result.average', { kills, accuracy });
}

/** M13 (Q4): os números de um jogador local para a tabela do resultado do sofá (índice da entidade). */
export interface LocalRow {
  readonly entity: number;
  readonly kills: number;
  readonly deaths: number;
  /** -1 = sem tiro. */
  readonly accuracy: number;
  readonly streak: number;
}

/** M13 (Q4): uma linha por jogador local (`locals`, na ordem dos assentos). */
export function localRows(st: MatchStats, view: SimView, locals: readonly number[]): LocalRow[] {
  const out: LocalRow[] = [];
  for (const e of locals) {
    if (e < 0 || e >= view.count) continue;
    out.push({
      entity: e,
      kills: view.kills[e]!,
      deaths: view.deaths[e]!,
      accuracy: e < st.capacity ? accuracyPct(st, e) : -1,
      streak: e < st.capacity ? st.bestStreak[e]! : 0,
    });
  }
  return out;
}

/** M3 (fase 6a): uma linha do resultado do Bobo Zombies (índice da entidade; o nome sai da tabela do `game`). */
export interface ZombiesRow {
  readonly entity: number;
  readonly points: number;
  readonly kills: number;
  readonly headKills: number;
  readonly downs: number;
  readonly revives: number;
}

/** Quantas linhas o resultado do Bobo Zombies mostra (os humanos primeiro; o robô das ondas tem mais bots). */
export const ZOMBIES_RESULT_ROWS = 8;

/**
 * M3 (fase 6a): as linhas do resultado do Bobo Zombies: os bobos do time 0 (humanos e bots de apoio), na ordem dos
 * controladores (os jogadores locais são os primeiros), até `ZOMBIES_RESULT_ROWS`.
 */
export function zombiesRows(st: MatchStats, view: SimView): ZombiesRow[] {
  const ids: number[] = [];
  for (let i = 0; i < view.count; i++) {
    if (view.alive[i] === 1 && view.kind[i] === ENTITY_KIND.bobo && view.team[i] === 0) ids.push(i);
  }
  ids.sort((a, b) => view.controller[a]! - view.controller[b]!);
  return ids.slice(0, ZOMBIES_RESULT_ROWS).map((i) => ({
    entity: i,
    points: view.points[i]!,
    kills: view.kills[i]!,
    headKills: i < st.capacity ? st.headKills[i]! : 0,
    downs: i < st.capacity ? st.downs[i]! : 0,
    revives: i < st.capacity ? st.revives[i]! : 0,
  }));
}
