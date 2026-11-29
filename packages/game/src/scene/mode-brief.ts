import { isRoyaleMode, PAINTBALL_DEFAULTS, ZOMBIES_DEFAULTS, type MatchRecipe } from '@boboforces/format';
import { WEAPON_SLOT_COUNT } from '@boboforces/input';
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
  WEAPON_SLOT,
  isOwnerDormant,
  matchLimits,
  weaponDef,
  type SimView,
} from '@boboforces/sim';
import { t, type StringKey, type UiNode } from '@boboforces/ui';
import { PAUSE_ACTION } from '../pause.ts';

/**
 * M13 (Q1a): a partida que se explica (ARCHITECTURE §24.6). O que a cena diz a cada modo: o objetivo na 1ª linha da
 * contagem, o nome certo no Tab e no loading, as linhas do placar (o nível do Gun Game, a posição no Todos contra todos,
 * a rodada do BoboStrike com o papel), o estado da loja do BoboStrike e os avisos de momento que só o modo conhece
 * (o 1º infectado, o último sobrevivente, o nível que sobe e cai, a Boom Box na mão, a caixa que mudou de lugar, o
 * recorde do Zombies). Puro e sem DOM; sem alocar por quadro (as strings só nos eventos e quando um número muda). O
 * `scene/match.ts` só cola.
 */

/** O "card" que a receita joga (o Gun Game é um FFA com a escada; o Infection e o Chaos, Times com o bloco deles). */
export type BriefKind =
  | 'tdm'
  | 'ffa'
  | 'gunGame'
  | 'infection'
  | 'chaos'
  | 'domination'
  | 'jugg'
  | 'juggFixed'
  | 'paintball'
  | 'strike'
  | 'royale'
  | 'zombies'
  | 'zombiesArmed'
  | 'fortress'
  | 'training'
  | 'sandbox';

export function briefKind(recipe: MatchRecipe): BriefKind {
  switch (recipe.mode) {
    case 'training':
    case 'sandbox':
    case 'strike':
    case 'paintball':
    case 'chaos':
      return recipe.mode;
    case 'warfare.domination':
      return 'domination';
    case 'juggernaut':
      return recipe.juggernaut?.variant === 'fixed' ? 'juggFixed' : 'jugg';
    case 'zombies':
      return recipe.zombies?.variant === 'fortress'
        ? 'fortress'
        : recipe.zombies?.variant === 'armed'
          ? 'zombiesArmed'
          : 'zombies';
  }
  if (isRoyaleMode(recipe.mode)) return 'royale';
  // A mesma conta da cena (`gunGame` no `match.ts`): a escada liga o Gun Game.
  if ((recipe.weapons?.ladder?.length ?? 0) > 0) return 'gunGame';
  if (recipe.infection !== undefined) return 'infection';
  if (recipe.chaos !== undefined) return 'chaos';
  return recipe.mode === 'warfare.ffa' ? 'ffa' : 'tdm';
}

/**
 * A 1ª linha da contagem: o objetivo do modo ("Plante ou desarme a Boom Box.", "Primeiro a subir as 7 armas."). No
 * BoboStrike, `attacking` dá o papel do jogador (null = sem jogador: a frase dos dois). Sem linha no Sandbox e no
 * Training (`''`).
 */
export function modeObjective(recipe: MatchRecipe, attacking: boolean | null = null): string {
  const score = matchLimits(recipe).scoreLimit;
  const withScore = (key: string, open: string): string =>
    score > 0 ? t(key as StringKey, { n: score }) : t(open as StringKey);
  switch (briefKind(recipe)) {
    case 'tdm':
      return withScore('brief.tdm', 'brief.tdmOpen');
    case 'ffa':
      return withScore('brief.ffa', 'brief.ffaOpen');
    case 'gunGame':
      return t('brief.gunGame' as StringKey, { n: recipe.weapons?.ladder?.length ?? 0 });
    case 'infection':
      return t('brief.infection' as StringKey);
    case 'chaos':
      return withScore('brief.chaos', 'brief.tdmOpen');
    case 'domination':
      return withScore('brief.domination', 'mode.desc.domination');
    case 'jugg':
      return t('brief.jugg' as StringKey);
    case 'juggFixed':
      return t('brief.juggFixed' as StringKey);
    case 'paintball': {
      const hits = recipe.paintball?.hits ?? PAINTBALL_DEFAULTS.hits;
      return hits <= 1 ? t('mode.desc.paintball' as StringKey) : t('brief.paintball' as StringKey, { n: hits });
    }
    case 'strike':
      return t((attacking === null ? 'brief.strike' : attacking ? 'brief.strikeAtk' : 'brief.strikeDef') as StringKey);
    case 'royale':
      return t(((recipe.royale?.squad ?? 'solo') === 'solo' ? 'brief.royale' : 'brief.royaleSquad') as StringKey);
    case 'zombies': {
      const waves = recipe.zombies?.waves ?? ZOMBIES_DEFAULTS.waves;
      return waves > 0 ? t('brief.zombies' as StringKey, { n: waves }) : t('brief.zombiesEndless' as StringKey);
    }
    case 'zombiesArmed':
      return t('brief.zombiesArmed' as StringKey);
    case 'fortress':
      return t('brief.fortress' as StringKey);
    case 'training':
    case 'sandbox':
      return '';
  }
}

/** O nome do card quando a receita é outro modo por baixo (o Gun Game é um FFA): `''` = o nome do próprio modo. */
function cardName(kind: BriefKind): string {
  switch (kind) {
    case 'gunGame':
      return t('mode.name.gunGame' as StringKey);
    case 'infection':
      return t('mode.name.infection' as StringKey);
    case 'chaos':
      return t('mode.name.chaos' as StringKey);
    case 'juggFixed':
      return t('mode.name.juggernautFixed' as StringKey);
    case 'zombiesArmed':
      return t('mode.name.zombiesArmed' as StringKey);
    case 'fortress':
      return t('mode.name.zombiesFortress' as StringKey);
    default:
      return '';
  }
}

/** O título do placar do Tab: "Gun Game" (antes "Bobo Warfare: Todos contra todos"), "Infection", "Bobo Chaos"… */
export function sceneModeTitle(recipe: MatchRecipe): string {
  const card = cardName(briefKind(recipe));
  return card !== '' ? card : t(`mode.${recipe.mode}` as StringKey);
}

// --- O placar: o líder, a posição, a escada --------------------------------------------------------------------------

/** Um bobo que conta no placar (vivo no slot, não dormente do dono). */
function counted(v: SimView, i: number): boolean {
  return v.alive[i] === 1 && v.kind[i] === ENTITY_KIND.bobo && !isOwnerDormant(v, i);
}

/**
 * O líder pelos `score` (o nível do Gun Game nos pontos; os abates no FFA): o maior, no empate o de mais abates e
 * depois o de menor índice; -1 sem ninguém.
 */
export function leaderOf(v: SimView, score: ArrayLike<number>): number {
  let best = -1;
  for (let i = 0; i < v.count; i++) {
    if (!counted(v, i)) continue;
    if (best < 0 || score[i]! > score[best]! || (score[i] === score[best] && v.kills[i]! > v.kills[best]!)) best = i;
  }
  return best;
}

/** A posição de `e` pelos `score` (1 = na frente; empate divide o lugar) e quantos contam. Sem alocar. */
export interface Standing {
  place: number;
  count: number;
}

export function standingOf(v: SimView, e: number, score: ArrayLike<number>, out: Standing): Standing {
  let ahead = 0;
  let count = 0;
  for (let i = 0; i < v.count; i++) {
    if (!counted(v, i)) continue;
    count++;
    if (i !== e && score[i]! > score[e]!) ahead++;
  }
  out.place = ahead + 1;
  out.count = count;
  return out;
}

/**
 * O nível do Gun Game que a HUD mostra (1 = a 1ª arma) pelos pontos da sim (0 = a 1ª; quem fecha a escada fica com
 * `n` pontos): `min(pontos + 1, n)`. O Tab e o resultado usam o mesmo número.
 */
export function ladderLevel(points: number, n: number): number {
  return n > 0 ? Math.min(points + 1, n) : points + 1;
}

/** O que a linha embaixo do relógio do Gun Game e do Todos contra todos precisa (`modeLine`). */
export interface ModeLineInput {
  readonly gunGame: boolean;
  /** A escada do Gun Game (códigos) e o nome de cada arma. */
  readonly ladder: readonly number[];
  weaponName(code: number): string;
  /** O jogador (com 1 local): o nível (pontos) ou os abates, a posição e quantos contam; `mine` < 0 = sem jogador. */
  readonly mine: number;
  readonly place: number;
  readonly count: number;
  /** Quem lidera (o nome; `''` = ninguém) e o placar dele; se é o próprio jogador. */
  readonly leaderName: string;
  readonly leaderScore: number;
  readonly leaderIsYou: boolean;
  /** A meta de abates do FFA (0 = sem meta). */
  readonly goal: number;
}

/**
 * A linha do Gun Game ("NÍVEL 3 DE 7 · PRÓXIMA: ESCOPETA · LÍDER: JORGE") e do FFA ("2º DE 8 · 7/15"), em caixa alta.
 * Com 1 jogador, a vez dele; no sofá (e no Aquário), quem lidera. O líder só entra quando alguém já pontuou (na
 * largada todos empatam no zero). `''` = nada a dizer.
 */
export function modeLine(p: ModeLineInput): string {
  const parts: string[] = [];
  const leading = p.leaderName !== '' && p.leaderScore > 0;
  const leader = leading
    ? t('hud.gg.leader' as StringKey, { leader: p.leaderIsYou ? t('hud.gg.you' as StringKey) : p.leaderName })
    : '';
  const n = p.ladder.length;
  if (p.gunGame) {
    if (n === 0) return '';
    if (p.mine >= 0) {
      const level = Math.min(p.mine, n - 1);
      parts.push(t('hud.gg.level' as StringKey, { level: level + 1, total: n }));
      parts.push(
        level + 1 >= n
          ? t('hud.gg.last' as StringKey)
          : t('hud.gg.next' as StringKey, { next: p.weaponName(p.ladder[level + 1]!) }),
      );
      if (leader !== '') parts.push(leader);
    } else if (leader !== '') {
      parts.push(leader, t('hud.gg.level' as StringKey, { level: Math.min(p.leaderScore, n - 1) + 1, total: n }));
    }
  } else if (p.mine >= 0) {
    parts.push(t('hud.ffa.place' as StringKey, { place: p.place, count: p.count }));
    parts.push(
      p.goal > 0
        ? t('hud.ffa.goal' as StringKey, { kills: p.mine, goal: p.goal })
        : t('hud.ffa.kills' as StringKey, { kills: p.mine }),
    );
  } else if (leader !== '' && p.goal > 0) {
    parts.push(leader, t('hud.ffa.goal' as StringKey, { kills: p.leaderScore, goal: p.goal }));
  }
  return parts.join(t('summary.separator')).toUpperCase();
}

// --- A loja do BoboStrike ------------------------------------------------------------------------------------------

/**
 * O estado de cada item da loja para quem compra: pode comprar, já tem (apagado), sem dinheiro (vermelho) ou não é do
 * seu lado (o kit no ataque: apagado, "Só defesa").
 */
export const SHOP_ITEM = { ok: 0, owned: 1, poor: 2, otherSide: 3 } as const;

/**
 * Preenche `out` (um por item de `STRIKE_SHOP`) para o bobo `e` (as mesmas regras do `buy` da sim): já tem o colete
 * igual ou maior, o kit, a granada no slot, a arma no slot dela; o kit é da defesa; sem o preço no bolso.
 */
export function strikeShopStates(v: SimView, e: number, attackers: number, out: Uint8Array): Uint8Array {
  const money = v.points[e]!;
  const k = e * WEAPON_SLOT_COUNT;
  for (let i = 0; i < STRIKE_SHOP.length && i < out.length; i++) {
    const item = STRIKE_SHOP[i]!;
    let owned = false;
    switch (item.id) {
      case 'armor50':
        owned = v.armor[e]! >= 50;
        break;
      case 'armor100':
        owned = v.armor[e]! >= 100;
        break;
      case 'kit':
        if (v.team[e] === attackers) {
          out[i] = SHOP_ITEM.otherSide;
          continue;
        }
        owned = v.kit[e] === 1;
        break;
      case 'grenade':
        owned =
          v.loadout[k + WEAPON_SLOT.throwable] === WEAPON_CODE.grenade && v.slotClip[k + WEAPON_SLOT.throwable]! > 0;
        break;
      default: {
        const code = WEAPON_CODE[item.id];
        const def = weaponDef(code);
        owned = def !== null && def !== undefined && v.loadout[k + def.slot] === code;
      }
    }
    out[i] = owned ? SHOP_ITEM.owned : money < item.price ? SHOP_ITEM.poor : SHOP_ITEM.ok;
  }
  return out;
}

/** O time que ataca agora no BoboStrike (o 0 no 1º tempo; trocado no 2º). */
export function strikeAttackers(v: SimView): number {
  return v.rounds !== null && v.rounds.data[ROUND.swapped] === 1 ? 1 : 0;
}

// --- Os avisos de momento ----------------------------------------------------------------------------------------

/** O que a cena passa ao `watchBrief` (montado uma vez; `locals` reescrito a cada quadro, sem alocar). */
export interface BriefContext {
  readonly kind: BriefKind;
  /** As entidades (índices) dos jogadores locais nesta olhada. */
  readonly locals: number[];
  /** O nome de quem está na entidade `i` (o do placar). */
  nameOf(i: number): string;
  /** O nome da arma pelo código. */
  weaponName(code: number): string;
  /** A escada do Gun Game (códigos), ou vazia. */
  readonly ladder: readonly number[];
  /** As ondas até a vitória (0 = sem fim) e a maior onda já alcançada nesta configuração (0 = nenhuma). */
  readonly zombieWaves: number;
  readonly zombieRecord: number;
}

/** A memória dos avisos (o que a última olhada viu). */
export interface BriefWatch {
  primed: boolean;
  /** O time e o nível (pontos do Gun Game) de cada entidade na última olhada. */
  readonly team: Int8Array;
  readonly level: Int32Array;
  infected: number;
  survivors: number;
  firstDone: boolean;
  carrier: number;
  /** A rodada do BoboStrike valia na última olhada (o aviso da Boom Box na largada leva o número da rodada). */
  strikeLive: boolean;
  box: number;
  /** A caixa mudou: o lugar novo e até quando a marca fica (s do relógio da cena; -1 = nenhuma). */
  boxMarkUntil: number;
  wave: number;
  recordDone: boolean;
}

export function createBriefWatch(capacity: number): BriefWatch {
  return {
    primed: false,
    team: new Int8Array(capacity).fill(-1),
    level: new Int32Array(capacity).fill(-1),
    infected: 0,
    survivors: 0,
    firstDone: false,
    carrier: NULL_ENTITY,
    strikeLive: false,
    box: -1,
    boxMarkUntil: -1,
    wave: 0,
    recordDone: false,
  };
}

/** Quanto tempo a marca da caixa que mudou de lugar fica na borda (s). */
export const BOX_MARK_S = 10;

const up = (key: string, params?: Record<string, string | number>): string => t(key as StringKey, params).toUpperCase();

function isLocal(c: BriefContext, i: number): boolean {
  for (let k = 0; k < c.locals.length; k++) if (c.locals[k] === i) return true;
  return false;
}

/**
 * Olha a partida e chama `notice` quando algo do modo MUDA (a 1ª olhada só guarda): o Infection (o 1º infectado, o
 * jogador infectado, o último sobrevivente), o Gun Game (o nível do jogador que sobe ou cai; com 1 jogador local), o
 * BoboStrike (a Boom Box na mão de um jogador), o Zombies (a caixa que mudou de lugar, a onda que passa do recorde).
 * `now` é o relógio da cena (s), para a marca da caixa. As strings só saem no evento.
 */
export function watchBrief(
  w: BriefWatch,
  v: SimView,
  c: BriefContext,
  now: number,
  notice: (text: string) => void,
): void {
  const n = Math.min(v.count, w.team.length);
  const primed = w.primed;
  const single = c.locals.length === 1;
  if (c.kind === 'infection') {
    let infected = 0;
    let survivors = 0;
    for (let i = 0; i < n; i++) {
      if (!counted(v, i)) continue;
      const team = v.team[i]!;
      if (team === 1) infected++;
      else if (team === 0) survivors++;
      // Um jogador local acabou de virar infectado (o 1º sai no aviso de baixo).
      if (primed && w.firstDone && w.team[i] === 0 && team === 1 && isLocal(c, i)) {
        notice(single ? up('hud.infection.you') : up('hud.infection.other', { name: c.nameOf(i) }));
      }
    }
    if (primed && !w.firstDone && w.infected === 0 && infected > 0) {
      for (let i = 0; i < n; i++) {
        if (!counted(v, i) || v.team[i] !== 1) continue;
        notice(
          single && isLocal(c, i) ? up('hud.infection.firstYou') : up('hud.infection.first', { name: c.nameOf(i) }),
        );
        break;
      }
    }
    if (infected > 0) w.firstDone = true;
    if (primed && w.firstDone && survivors === 1 && w.survivors > 1 && v.match.phase !== 'ended') {
      for (let i = 0; i < n; i++) {
        if (!counted(v, i) || v.team[i] !== 0) continue;
        notice(single && isLocal(c, i) ? up('hud.infection.lastYou') : up('hud.infection.last', { name: c.nameOf(i) }));
        break;
      }
    }
    w.infected = infected;
    w.survivors = survivors;
  }
  if (c.kind === 'gunGame' && single) {
    const i = c.locals[0]!;
    if (i >= 0 && i < n) {
      const level = v.points[i]!;
      const before = w.level[i]!;
      if (primed && before >= 0 && level !== before && level < c.ladder.length) {
        notice(
          level > before
            ? up('hud.gg.up', { level: level + 1, weapon: c.weaponName(c.ladder[level]!) })
            : up('hud.gg.down', { level: level + 1 }),
        );
      }
      w.level[i] = level;
    }
  }
  const sv = v.strike;
  if (c.kind === 'strike' && sv !== null) {
    // Só com a rodada valendo: na compra o aviso ficava por cima do anel da loja. Revisão: na largada da rodada ele sai
    // junto do "RODADA 3" (os dois no mesmo quadro: o último ganhava, e o carregador não via a rodada).
    const live = v.rounds !== null && v.rounds.data[ROUND.phase] === ROUND_PHASE.live;
    const carrier =
      live && sv.data[STRIKE_DATA.bomb] === BOMB.carried ? sv.data[STRIKE_DATA.carrier]! >>> 0 : NULL_ENTITY;
    if (primed && carrier !== w.carrier && carrier !== NULL_ENTITY) {
      const i = carrier & 0xffff;
      if (i < n && isLocal(c, i)) {
        const text = single ? up('hud.strike.carrier') : `${c.nameOf(i)} · ${up('hud.strike.carrier')}`.toUpperCase();
        const start = !w.strikeLive && v.rounds !== null;
        notice(start ? `${up('hud.strike.live', { round: v.rounds!.data[ROUND.round]! })} · ${text}` : text);
      }
    }
    w.carrier = carrier;
    w.strikeLive = live;
  }
  const mo = v.mapObjects;
  if (mo !== null && mo.boxSpots > 1) {
    const box = mo.boxState[BOX.active]!;
    if (primed && w.box >= 0 && box !== w.box) {
      notice(up('hud.zombies.boxMoved'));
      w.boxMarkUntil = now + BOX_MARK_S;
    }
    w.box = box;
  }
  const wave = v.match.zombieWave;
  if (
    primed &&
    wave !== w.wave &&
    c.zombieRecord > 0 &&
    wave > c.zombieRecord &&
    !w.recordDone &&
    v.match.phase !== 'ended'
  ) {
    w.recordDone = true;
    const waveText = c.zombieWaves > 0 ? up('hud.zombies.waveOf', { wave, total: c.zombieWaves }) : '';
    const record = up('hud.zombies.record');
    notice(waveText !== '' ? `${waveText} · ${record}` : record);
  }
  w.wave = wave;
  for (let i = 0; i < n; i++) w.team[i] = counted(v, i) ? v.team[i]! : -1;
  w.primed = true;
}

/** A marca da caixa que mudou de lugar ainda vale? */
export function boxMarkOn(w: BriefWatch, now: number): boolean {
  return w.boxMarkUntil >= 0 && now < w.boxMarkUntil;
}

/**
 * Um rótulo com porcentagem guardado por valor ("JUGG 62%"): a string só é montada quando o número muda (o `cache`
 * guarda o último par).
 */
export interface PctLabel {
  pct: number;
  text: string;
}

export function pctLabel(cache: PctLabel, key: string, pct: number): string {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  if (p !== cache.pct) {
    cache.pct = p;
    cache.text = up(key, { pct: p });
  }
  return cache.text;
}

// --- O Treino na pausa ----------------------------------------------------------------------------------------------

/** A ação do "Zerar números" da pausa do Treino. M13 (Q1b): e a do "Trocar arma" (`training-weapon.ts`). */
export const TRAINING_ACTION = { reset: 'training.reset', weapon: 'training.weapon' } as const;

function pauseButton(id: string, key: string, action: string, extra: Partial<UiNode> = {}): UiNode {
  return { kind: 'button', id, text: { key: key as StringKey }, action, variant: 'secondary', ...extra } as UiNode;
}

/**
 * Os itens do P1 na pausa do Treino: os de sempre (o Calibrar mira no lugar do desafio) mais o "Zerar números" (a
 * precisão, o TTK e os abates contam de novo), logo depois do Calibrar.
 */
export function trainingPauseItems(calibrating: boolean, players: boolean): UiNode[] {
  return [
    pauseButton('calibrate', calibrating ? 'pause.calibrateSkip' : 'pause.calibrate', PAUSE_ACTION.calibrate),
    pauseButton('trainingReset', 'pause.training.reset', TRAINING_ACTION.reset),
    ...(players ? [pauseButton('players', 'pause.players', PAUSE_ACTION.players)] : []),
    pauseButton('settings', 'menu.settings', PAUSE_ACTION.settings),
    pauseButton('unstuck', 'pause.unstuck', PAUSE_ACTION.unstuck),
    pauseButton('quit', 'pause.quitMatch', PAUSE_ACTION.quit, { variant: 'danger' }),
  ];
}

/**
 * M13 (Q1b): o "Trocar arma" do Treino, no canto de cima da pausa (`PauseState.corner`: na coluna, um 7º item passava
 * da tela do celular).
 */
export const TRAINING_WEAPON_CORNER = {
  id: 'trainingWeapon',
  key: 'pause.training.weapon' as StringKey,
  action: TRAINING_ACTION.weapon,
} as const;

/** A frase de ajuda do item do Treino (`null` = um item de sempre: `pauseHelp`). */
export function trainingPauseHelp(focusedId: string | null): string | null {
  if (focusedId === 'trainingWeapon') return t('pause.training.help.weapon' as StringKey);
  return focusedId === 'trainingReset' ? t('pause.training.help.reset' as StringKey) : null;
}

/** O bobo `i` está de pé (vivo, não morto nem caído)? */
export function standing(v: SimView, i: number): boolean {
  return (
    i >= 0 &&
    i < v.count &&
    v.alive[i] === 1 &&
    v.kind[i] === ENTITY_KIND.bobo &&
    (v.flags[i]! & (ENTITY_FLAG.dead | ENTITY_FLAG.downed)) === 0
  );
}

/**
 * O colega caído mais perto de `e` ao alcance `range` (m, em 3D), do mesmo time; -1 = nenhum. O que a sim levantaria
 * com o usar segurado (`updateDowned`): quem está levantando sozinho (`selfUp`) não conta (revisão).
 */
export function downedMateNear(v: SimView, e: number, range: number): number {
  let best = -1;
  let bestD = range * range;
  const e3 = e * 3;
  for (let i = 0; i < v.count; i++) {
    if (i === e || v.alive[i] !== 1 || v.kind[i] !== ENTITY_KIND.bobo || v.team[i] !== v.team[e]) continue;
    const fl = v.flags[i]!;
    if ((fl & ENTITY_FLAG.downed) === 0 || (fl & ENTITY_FLAG.dead) !== 0 || v.selfUp[i] === 1) continue;
    const i3 = i * 3;
    const dx = v.position[i3]! - v.position[e3]!;
    const dy = v.position[i3 + 1]! - v.position[e3 + 1]!;
    const dz = v.position[i3 + 2]! - v.position[e3 + 2]!;
    const d = dx * dx + dy * dy + dz * dz;
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
