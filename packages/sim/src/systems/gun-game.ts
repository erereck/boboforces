import { GUN_GAME_DEFAULTS, type MatchRecipe } from '@boboforces/format';
import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { MATCH_DEFAULTS } from '../config/rules.ts';
import { WEAPON_CODE, WEAPON_SLOT, weaponCodeOf, weaponDef } from '../config/weapons.ts';
import { MAX_ENTITIES, MAX_TEAMS, secondsToTicks } from '../constants.ts';
import { hostile, type SimContext } from '../context.ts';
import { ENTITY_FLAG, ENTITY_KIND, NULL_ENTITY, type EntityId } from '../entity.ts';
import type { SimView } from '../view.ts';
import { holdOnly, lockStaleRequest } from './hand.ts';

/**
 * M14 (G): o Gun Game, a regra da escada (`weapons.ladder` e o bloco `gunGame` da receita). Cada bobo tem a arma do
 * nível dele e, fora dos degraus de corpo a corpo, a faca no slot dela (`stab`). O nível mora nos pontos
 * (`SimState.points`) e os abates feitos nele em `SimState.ladderKills` (só passa de 0 com `killsPerLevel` > 1).
 * - Cada abate sobe um nível e põe a arma nova na mão na hora. A facada mortal sobe quem deu (sem esperar o
 *   `killsPerLevel`) e rebaixa quem levou, nunca abaixo do primeiro.
 * - O empurrãozinho (`catchUp`): quem está mais de um quarto da escada atrás do líder sobe 2 (mais de meia, 3), sem
 *   pular o último degrau e no máximo uma vez por tick (o foguete com três abates empurra uma vez só).
 * - No último degrau, o bobo corre um pouco mais, e só a arma dele (ou a facada) fecha a escada: o foguete que ainda
 *   voava não vence pela faca. Quem fecha não é mais rebaixado.
 * - Os abates do tick contam juntos, no fim do dano (`resolveLadder`): na troca de facadas os dois sobem e caem, e quem
 *   está no último degrau vence, seja qual for a ordem. O abate de quem já morreu vale (o foguete que voava) e a arma vem
 *   no renascer; a explosão de quem morreu ("explode ao morrer", "tudo explode") não sobe ninguém.
 */
export const GUN_GAME = {
  /**
   * Sobe mais quem está atrás do líder por mais que esta fração da escada (e por mais níveis que o próprio salto: nunca
   * empata com o líder). Medido com 8 bobos Normal na de 15: com 1/3 o último via 58% da escada; com 1/4, 68%, no mesmo
   * tempo de partida.
   */
  catchUpGap: 1 / 4,
  catchUpLevels: 2,
  /** Mais de meia escada atrás: sobe 3 (1 De boa entre 7 Normal vê 72% da escada, 68% sem isto; 1 Pela vibe, 44%, 38% sem). */
  farGap: 1 / 2,
  farLevels: 3,
  /** A velocidade no último degrau (× a do bobo). */
  lastSpeed: 1.12,
} as const;

/** Por que o nível mudou (`LadderEvent.reason`). */
export type LadderReason = 'kill' | 'stab' | 'catchUp' | 'stabbed';

export interface LadderState {
  /** Os códigos das armas da escada, na ordem. */
  readonly weapons: Uint8Array;
  readonly stab: boolean;
  readonly catchUp: boolean;
  readonly killsPerLevel: number;
  /** A velocidade de cada bobo fora do último degrau (a regra fica fora do estado: sai do nível, que o estado leva). */
  readonly fast: Uint8Array;
  readonly baseSpeed: Float32Array;
  /** Os abates do tick, à espera do fim do dano: quem morreu, quem abateu e com quê. Vazia entre os ticks. */
  queued: number;
  readonly victims: Uint16Array;
  readonly killers: Uint16Array;
  readonly codes: Uint8Array;
}

/** A escada na `SimView`: as armas (códigos) e as regras. O nível de cada bobo mora nos `points` (0 = o primeiro). */
export interface LadderView {
  readonly weapons: Uint8Array;
  readonly stab: boolean;
  readonly catchUp: boolean;
  readonly killsPerLevel: number;
}

export function createLadderState(recipe: MatchRecipe): LadderState | null {
  const codes: number[] = [];
  for (const id of recipe.weapons?.ladder ?? []) {
    const code = weaponCodeOf(id);
    if (code >= 0) codes.push(code);
  }
  if (codes.length < 2) return null;
  const g = recipe.gunGame;
  return {
    weapons: Uint8Array.from(codes),
    stab: g?.stab ?? GUN_GAME_DEFAULTS.stab,
    catchUp: g?.catchUp ?? GUN_GAME_DEFAULTS.catchUp,
    killsPerLevel: g?.killsPerLevel ?? GUN_GAME_DEFAULTS.killsPerLevel,
    fast: new Uint8Array(MAX_ENTITIES),
    baseSpeed: new Float32Array(MAX_ENTITIES),
    queued: 0,
    victims: new Uint16Array(MAX_ENTITIES),
    killers: new Uint16Array(MAX_ENTITIES),
    codes: new Uint8Array(MAX_ENTITIES),
  };
}

/** A arma do nível de `e` (e a faca do lado, se a escada deixa e o degrau não é de corpo a corpo). */
export function ladderLoadout(ctx: SimContext, e: number): void {
  const l = ctx.party.ladder!;
  const s = ctx.s;
  const code = l.weapons[Math.min(s.points[e]!, l.weapons.length - 1)]!;
  holdOnly(ctx, e, code);
  if (l.stab && weaponDef(code)?.slot !== WEAPON_SLOT.melee) {
    s.loadout[e * WEAPON_SLOT_COUNT + WEAPON_SLOT.melee] = WEAPON_CODE.knife;
  }
}

/** O nível mais alto agora (de quem está na partida, vivo ou esperando o respawn). */
function topLevel(ctx: SimContext): number {
  const s = ctx.s;
  let best = 0;
  for (let e = 0; e < s.count; e++) {
    if (s.alive[e] === 1 && s.kind[e] === ENTITY_KIND.bobo && s.points[e]! > best) best = s.points[e]!;
  }
  return best;
}

/**
 * Um abate na escada (chamado por `partyKill`): só entra na lista do tick, que `resolveLadder` conta no fim do dano.
 * Não contam a explosão de quem morreu (`posthumous`), o fogo amigo e nada depois do fim da partida.
 */
export function ladderKill(
  ctx: SimContext,
  victim: number,
  killer: EntityId,
  weapon: number,
  posthumous: boolean,
): void {
  const l = ctx.party.ladder!;
  const s = ctx.s;
  if (posthumous || ctx.match.phase === 'ended' || ctx.party.winnerEntity !== NULL_ENTITY) return;
  if (s.kind[victim] !== ENTITY_KIND.bobo || killer === NULL_ENTITY || !s.isCurrent(killer)) return;
  const k = killer & 0xffff;
  if (s.alive[k] !== 1 || s.kind[k] !== ENTITY_KIND.bobo || !hostile(ctx, k, victim)) return;
  // Cada um morre no máximo uma vez por tick: a lista (uma vaga por entidade) nunca enche.
  if (l.queued >= l.victims.length) return;
  l.victims[l.queued] = victim;
  l.killers[l.queued] = k;
  l.codes[l.queued] = weapon;
  l.queued++;
}

const isStab = (l: LadderState, i: number): boolean => l.stab && l.codes[i] === WEAPON_CODE.knife;

/**
 * Os abates do tick, no fim do dano, em duas fases (a ordem da fila de dano não decide nada): primeiro todos sobem,
 * com os níveis do começo do tick; depois caem os esfaqueados, menos quem venceu.
 */
export function resolveLadder(ctx: SimContext): void {
  const l = ctx.party.ladder;
  if (l === null || l.queued === 0) return;
  const s = ctx.s;
  const p = ctx.party;
  const n = l.weapons.length;
  const top = topLevel(ctx);
  let winner = -1;
  let last = -1;
  for (let i = 0; i < l.queued; i++) {
    const k = l.killers[i]!;
    // Cada um sobe uma vez só, com todos os abates dele no tick.
    let first = true;
    for (let j = 0; j < i; j++) if (l.killers[j] === k) first = false;
    if (!first) continue;
    const by = climb(ctx, l, i, top);
    if (by >= 0 && (winner < 0 || beats(ctx, k, winner))) {
      winner = k;
      last = by;
    }
  }
  if (winner >= 0) {
    s.points[winner] = n;
    s.ladderKills[winner] = 0;
    p.winnerEntity = s.idOf(winner);
    const stab = l.stab && l.codes[last] === WEAPON_CODE.knife;
    ctx.events.ladder(ctx.tick, s.idOf(winner), n - 1, n, stab ? 'stab' : 'kill', stab, s.idOf(l.victims[last]!));
  }
  for (let i = 0; i < l.queued; i++) {
    const v = l.victims[i]!;
    if (!isStab(l, i) || v === winner) continue;
    const from = s.points[v]!;
    const kills = s.ladderKills[v]!;
    s.ladderKills[v] = 0;
    if (from > 0) s.points[v] = from - 1;
    else if (kills === 0) continue;
    // No primeiro degrau não há para onde cair, mas perde os abates do nível (`from` = `to` = 0).
    ctx.events.ladder(ctx.tick, s.idOf(v), from, s.points[v]!, 'stabbed', true, s.idOf(l.killers[i]!));
  }
  l.queued = 0;
}

/** Dois fecharam a escada no mesmo tick: vence quem abateu mais, depois quem morreu menos. */
function beats(ctx: SimContext, a: number, b: number): boolean {
  const s = ctx.s;
  if (s.kills[a] !== s.kills[b]) return s.kills[a]! > s.kills[b]!;
  return s.deaths[a]! < s.deaths[b]!;
}

/** Quantos níveis o empurrãozinho soma ao abate de quem está `behind` atrás do líder. */
function pushOf(l: LadderState, behind: number): number {
  if (!l.catchUp) return 0;
  const n = l.weapons.length;
  const { catchUpGap, catchUpLevels, farGap, farLevels } = GUN_GAME;
  if (behind > Math.max(n * farGap, farLevels)) return farLevels - 1;
  return behind > Math.max(n * catchUpGap, catchUpLevels) ? catchUpLevels - 1 : 0;
}

/**
 * Sobe quem fez o abate `first` da lista, com todos os abates dele no tick (e um empurrãozinho só). Do penúltimo para
 * baixo, para no último degrau: a escada só fecha com o abate de quem já começou o tick nele, pela arma dele ou pela
 * facada. Quem fechou não sobe aqui: devolve o item da lista que fechou (-1 = não fechou).
 */
function climb(ctx: SimContext, l: LadderState, first: number, top: number): number {
  const s = ctx.s;
  const k = l.killers[first]!;
  const n = l.weapons.length;
  const level = Math.min(s.points[k]!, n - 1);
  const onLast = level === n - 1;
  let kills = 0;
  let stab = -1;
  let by = -1;
  for (let i = first; i < l.queued; i++) {
    if (l.killers[i] !== k) continue;
    if (isStab(l, i)) stab = i;
    else if (!onLast || l.codes[i] === l.weapons[level]) {
      kills++;
      if (by < 0) by = i;
    }
  }
  kills += s.ladderKills[k]!;
  // A facada sobe na hora, sem esperar os abates do nível.
  const steps = Math.floor(kills / l.killsPerLevel) + (stab >= 0 ? 1 : 0);
  if (steps === 0) {
    s.ladderKills[k] = kills;
    return -1;
  }
  const item = stab >= 0 ? stab : by;
  if (onLast) return item;
  let to = Math.min(level + steps, n - 1);
  let reason: LadderReason = stab >= 0 ? 'stab' : 'kill';
  const pushed = Math.min(to + pushOf(l, top - level), n - 2);
  if (pushed > to) {
    to = pushed;
    reason = 'catchUp';
  }
  s.points[k] = to;
  s.ladderKills[k] = 0;
  ctx.events.ladder(ctx.tick, s.idOf(k), level, to, reason, stab >= 0, s.idOf(l.victims[item]!));
  // Morto, a arma do nível novo vem no renascer.
  if ((s.flags[k]! & ENTITY_FLAG.dead) !== 0) return -1;
  ladderLoadout(ctx, k);
  // A troca é da sim: sem a cadência da arma de antes, com o tempo de sacar, o som e o pedido velho do humano travado.
  s.fireCooldownS[k] = 0;
  s.switchTicks[k] = secondsToTicks(MATCH_DEFAULTS.weaponSwitchS, ctx.hz);
  lockStaleRequest(ctx, k, s.slot[k]!);
  ctx.events.weapon(ctx.tick, s.idOf(k), s.weapon[k]!, 'switch', true);
  return -1;
}

/** O placar de `e` na escada para o fim do tempo: o nível e, no empate, os abates já feitos nele. */
export function ladderScore(ctx: SimContext, e: number): number {
  return ctx.s.points[e]! * 4 + ctx.s.ladderKills[e]!;
}

/** O time na frente no TDM com escada: o do bobo mais alto; no empate, a soma dos níveis do time (-1 = empate). */
export function ladderTeamLeader(ctx: SimContext): number {
  const s = ctx.s;
  let best = -1;
  let bestTop = -1;
  let bestSum = -1;
  for (let team = 0; team < MAX_TEAMS; team++) {
    let top = -1;
    let sum = 0;
    for (let e = 0; e < s.count; e++) {
      if (s.alive[e] !== 1 || s.kind[e] !== ENTITY_KIND.bobo || s.team[e] !== team) continue;
      const score = ladderScore(ctx, e);
      top = Math.max(top, score);
      sum += score;
    }
    if (top > bestTop || (top === bestTop && sum > bestSum)) {
      best = team;
      bestTop = top;
      bestSum = sum;
    } else if (top === bestTop && sum === bestSum) best = -1;
  }
  return best;
}

/**
 * A velocidade do último degrau acompanha o nível (que o snapshot e a rede trazem). O host chama a cada tick; o amigo,
 * a cada snapshot (a predição dele anda como no host), como as regras do Jugg.
 */
export function syncLadderRules(ctx: SimContext): void {
  const l = ctx.party.ladder;
  if (l === null) return;
  const s = ctx.s;
  const speed = ctx.rules.speed;
  const last = l.weapons.length - 1;
  for (let e = 0; e < s.count; e++) {
    if (s.alive[e] !== 1 || s.kind[e] !== ENTITY_KIND.bobo) continue;
    const fast = s.points[e]! >= last ? 1 : 0;
    if (l.fast[e] === fast) continue;
    if (fast === 1) {
      l.baseSpeed[e] = speed[e]!;
      speed[e] = speed[e]! * GUN_GAME.lastSpeed;
    } else speed[e] = l.baseSpeed[e]!;
    l.fast[e] = fast;
  }
}

/** O nível de `e` na escada (0 = o primeiro), sem passar do último degrau (quem fechou fica nele). */
export function ladderLevel(view: SimView, e: number): number {
  return view.ladder === null ? 0 : Math.min(view.points[e]!, view.ladder.weapons.length - 1);
}

/** `e` está no último degrau (ou já fechou a escada)? */
export function onLastRung(view: SimView, e: number): boolean {
  return view.ladder !== null && view.points[e]! >= view.ladder.weapons.length - 1;
}

/**
 * Quem lidera a escada: o índice do bobo com o nível mais alto (acima do primeiro), ou -1 com ninguém ou com empate no
 * topo. O nível do topo sai em `ladderLevel(view, líder)`; no empate, em `ladderTop(view)`.
 */
export function ladderLeader(view: SimView): number {
  let best = 0;
  let leader = -1;
  for (let e = 0; e < view.count; e++) {
    if (view.alive[e] !== 1 || view.kind[e] !== ENTITY_KIND.bobo) continue;
    const p = view.points[e]!;
    if (p > best) {
      best = p;
      leader = e;
    } else if (p === best) leader = -1;
  }
  return leader;
}

/** O nível mais alto da partida agora (0 = o primeiro). */
export function ladderTop(view: SimView): number {
  let best = 0;
  for (let e = 0; e < view.count; e++) {
    if (view.alive[e] === 1 && view.kind[e] === ENTITY_KIND.bobo) best = Math.max(best, ladderLevel(view, e));
  }
  return best;
}
