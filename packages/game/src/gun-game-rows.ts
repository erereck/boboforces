import {
  GUN_GAME_DEFAULTS,
  GUN_GAME_LADDERS,
  RECIPE_RANGES,
  type GunGameLadder,
  type GunGameRules,
  type MatchRecipe,
} from '@boboforces/format';
import { t, type StringKey } from '@boboforces/ui';
import type { CustomSideView, RowDef } from './custom-match.ts';
import { FIXED_LADDERS } from './gun-game-ladders.ts';
import { LADDER_TIME_S, withLadder } from './more-modes.ts';

/**
 * M14 (T): a escada do Gun Game nos menus (puro): o nome e a frase de cada uma (o briefing e a Personalizada), as linhas
 * dele na aba Partida e a ficha com as armas da escada. As linhas que não valem no modo (a meta de abates, as armas
 * permitidas e no mapa, a Troca por abate) saem por aqui também.
 */

/**
 * Quanto a partida costuma levar (min): 12 partidas de cada no Construto, com 8 bobos Normal (medianas: 260, 193, 92,
 * 272 e 633 s).
 */
const LADDER_MINUTES: Readonly<Record<GunGameLadder, number>> = {
  random: 4,
  classic: 3,
  lightning: 2,
  crazy: 4,
  full: 10,
};
/** Cada abate a mais por nível alonga a partida nisto (7 armas com 2 abates: 1,7×). */
const EXTRA_KILL = 0.7;

const key = (k: string): StringKey => k as StringKey;

/** A receita é um Gun Game (tem escada)? */
export function hasLadder(r: MatchRecipe): boolean {
  return r.weapons?.ladder !== undefined;
}

/** A opção de escada da receita; `null` = uma lista à mão (as partidas salvas de antes do M14). */
export function ladderKind(r: MatchRecipe): GunGameLadder | null {
  return r.gunGame?.ladder ?? null;
}

export function ladderName(kind: GunGameLadder): string {
  return t(key(`ladder.${kind}`));
}

/** "uns 4 min" (`kills` = os abates por nível). */
export function ladderAbout(kind: GunGameLadder, kills = 1): string {
  return t(key('ladder.about'), { min: Math.round(LADDER_MINUTES[kind] * (1 + EXTRA_KILL * (kills - 1))) });
}

/** A frase do card e do briefing: "Suba 15 armas sorteadas, uma por abate, até a faca." */
export function ladderLine(kind: GunGameLadder): string {
  return t(key('hub.line.gunGame'), { ladder: t(key(`ladder.arms.${kind}`)) });
}

/** A frase da escada: "Outras armas e outra ordem a cada partida." */
export function ladderPhrase(kind: GunGameLadder): string {
  return `${t(key(`ladder.help.${kind}`))}.`;
}

/** A escada vizinha (dá a volta); da lista à mão, a primeira ou a última. */
export function stepLadder(kind: GunGameLadder | null, delta: number): GunGameLadder {
  const n = GUN_GAME_LADDERS.length;
  if (kind === null) return GUN_GAME_LADDERS[delta < 0 ? n - 1 : 0]!;
  return GUN_GAME_LADDERS[(GUN_GAME_LADDERS.indexOf(kind) + delta + n) % n]!;
}

/** O tempo da partida é o da escada (ninguém escolheu outro)? */
export function ladderTime(r: MatchRecipe): boolean {
  const kind = ladderKind(r);
  return kind !== null && r.match?.timeLimitS === LADDER_TIME_S[kind];
}

/** Muda uma regra; a que volta ao padrão sai do bloco (a receita fica como a do card). */
function withRule(r: MatchRecipe, patch: Partial<GunGameRules>): MatchRecipe {
  const next: Record<string, unknown> = { ...r.gunGame, ...patch };
  for (const [k, v] of Object.entries(GUN_GAME_DEFAULTS)) if (next[k] === v) delete next[k];
  const { gunGame: _old, ...rest } = r;
  return Object.keys(next).length > 0 ? { ...rest, gunGame: next as GunGameRules } : rest;
}

function ruleFlag(id: 'stab' | 'catchUp'): RowDef {
  const get = (r: MatchRecipe): boolean => r.gunGame?.[id] ?? GUN_GAME_DEFAULTS[id];
  return {
    id,
    labelKey: key(`custom.row.${id}`),
    value: (r) => t(get(r) ? key('custom.on') : key('custom.off')),
    step: (r) => withRule(r, { [id]: !get(r) }),
  };
}

const killsOf = (r: MatchRecipe): number => r.gunGame?.killsPerLevel ?? GUN_GAME_DEFAULTS.killsPerLevel;

/** As linhas do Gun Game na aba Partida, depois do nível dos bots. */
export const GUN_GAME_ROWS: readonly RowDef[] = [
  {
    id: 'ladder',
    labelKey: key('quick.ladder'),
    value: (r) => {
      const kind = ladderKind(r);
      return kind !== null ? ladderName(kind) : t(key('ladder.own'));
    },
    step: (r, d) => withLadder(r, stepLadder(ladderKind(r), d)),
  },
  {
    id: 'killsPerLevel',
    labelKey: key('custom.row.killsPerLevel'),
    value: (r) => String(killsOf(r)),
    step: (r, d) => {
      const { min, max } = RECIPE_RANGES.killsPerLevel;
      const n = max - min + 1;
      return withRule(r, { killsPerLevel: min + ((((killsOf(r) - min + d) % n) + n) % n) });
    },
  },
  ruleFlag('stab'),
  ruleFlag('catchUp'),
];

/** As linhas da Personalizada que não valem no Gun Game: a escada decide a arma, e chegar ao fim dela acaba a partida. */
const DEAD_ROWS: ReadonlySet<string> = new Set(['score', 'pickups', 'allowed', 'swapOnKill']);

export function liveRows(rows: readonly RowDef[]): RowDef[] {
  return rows.filter((x) => !DEAD_ROWS.has(x.id));
}

/** A aba Partida do Gun Game: as linhas de sempre, com as dele depois do nível dos bots. */
export function gunGameMatchRows(rows: readonly RowDef[]): RowDef[] {
  return liveRows(rows).flatMap((x) => (x.id === 'level' ? [x, ...GUN_GAME_ROWS] : [x]));
}

/** "Voltar ao padrão" na aba Partida: a escada e as regras do card. */
export function resetGunGame(r: MatchRecipe, base: MatchRecipe): MatchRecipe {
  if (!hasLadder(r) || base.weapons?.ladder === undefined || base.gunGame === undefined) return r;
  return { ...r, gunGame: base.gunGame, weapons: { ...r.weapons, ladder: base.weapons.ladder } };
}

/** A frase da linha Escada na Personalizada: a da escada de agora e o tempo (no briefing, ele vai no resumo). */
export function ladderHelp(r: MatchRecipe): string {
  const kind = ladderKind(r);
  return kind === null
    ? `${t(key('ladder.help.own'))}.`
    : `${t(key(`ladder.help.${kind}`))}; ${ladderAbout(kind, killsOf(r))}.`;
}

/** A frase da aba Armas: sem a linha das armas permitidas, "quais armas valem" não cabia. */
export function ladderWeaponsHelp(): string {
  return `${t(key('ladder.help.weapons'))}.`;
}

/** A ficha da linha Escada: as armas dela, na ordem (as sorteadas só saem na hora da partida). */
export function ladderSide(r: MatchRecipe, wrap: (lines: readonly string[]) => string[]): CustomSideView {
  const kind = ladderKind(r);
  const label = t(key('quick.ladder'));
  if (kind === 'random' || kind === 'full') {
    return { label, name: ladderName(kind), lines: wrap(t(key(`ladder.card.${kind}`)).split('|')) };
  }
  const ids = kind !== null ? FIXED_LADDERS[kind].map((options) => options[0]!) : (r.weapons?.ladder ?? []);
  const names = ids.map((id) => t(key(`weapon.${id}`)));
  return {
    label,
    name: kind !== null ? ladderName(kind) : t(key('ladder.own')),
    lines: wrap([names.join(' · ')]),
  };
}
