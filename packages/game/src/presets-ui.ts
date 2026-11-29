import {
  BOT_LEVELS,
  builtinBotRef,
  MATCH_RECIPE_FORMAT,
  SANDBOX_DEFAULTS,
  ZOMBIES_DEFAULTS,
  presetBotCounts,
  presetLevel,
  type MatchRecipe,
} from '@boboforces/format';
import type { Rng } from '@boboforces/shared';
import { t, type StringKey } from '@boboforces/ui';
import { mapWeaponsInEffect } from './maps.ts';

/**
 * M2 (fase 4c): o preset em texto (o resumo do JOGAR no título e as linhas do card do Surpreenda-me) e o sorteio do
 * Surpreenda-me. Pela tabela de textos (regra 13); só um jogador local no M2.
 */

const LOCAL_HUMANS = 1;

function humansIn(team: MatchRecipe['teams'][number]): number {
  return team.humans === 'all' ? LOCAL_HUMANS : (team.humans ?? 0);
}

function ffa(recipe: MatchRecipe): boolean {
  return recipe.mode === 'warfare.ffa';
}

/**
 * M9 (fase 3): os tamanhos dos times, com você no seu, juntos por "×" ("3×3×2×2"; o "×" da tabela, um par por vez):
 * o Sandbox com 3 ou 4 times.
 */
function teamSizes(recipe: MatchRecipe, counts: readonly number[]): string {
  let out = '';
  recipe.teams.forEach((team, i) => {
    const n = counts[i]! + humansIn(team);
    out = i === 0 ? String(n) : t('summary.teamsShort', { a: out, b: n });
  });
  return out;
}

/** "4 contra 4" (você conta no seu time) ou "8 bobos" no FFA. M9 (fase 3): com 3 ou 4 times, "3×3×2×2". */
function sides(recipe: MatchRecipe): string {
  const counts = presetBotCounts(recipe);
  if (ffa(recipe) || recipe.teams.length < 2) {
    const n = counts.reduce((a, b) => a + b, 0) + recipe.teams.reduce((a, team) => a + humansIn(team), 0);
    return t('summary.ffa', { n });
  }
  if (recipe.teams.length > 2) return teamSizes(recipe, counts);
  const a = counts[0]! + humansIn(recipe.teams[0]!);
  const b = counts[1]! + humansIn(recipe.teams[1]!);
  return t('summary.teams', { a, b });
}

/** "5 min ou 30 abates", "10 min", "até 30 abates"; `''` sem limite na receita. */
function duration(recipe: MatchRecipe): string {
  let time = recipe.match?.timeLimitS ?? 0;
  let score = recipe.match?.scoreLimit ?? 0;
  // M9 (fase 3): no Sandbox, o objetivo manda (como o `matchLimits` da sim): os padrões dele, a eliminação sem meta e
  // sempre com tempo, e o "nenhum" sem os dois.
  if (recipe.mode === 'sandbox') {
    const objective = recipe.sandbox?.objective ?? SANDBOX_DEFAULTS.objective;
    const rawTime = recipe.match?.timeLimitS;
    time =
      objective === 'none'
        ? 0
        : objective === 'elimination'
          ? rawTime || SANDBOX_DEFAULTS.timeLimitS
          : (rawTime ?? SANDBOX_DEFAULTS.timeLimitS);
    score = objective === 'points' ? (recipe.match?.scoreLimit ?? SANDBOX_DEFAULTS.scoreLimit) : 0;
  }
  const min = Math.round(time / 60);
  if (time > 0 && score > 0) return t('summary.timeOrScore', { min, n: score });
  if (time > 0) return t('summary.time', { min });
  if (score > 0) return t('summary.score', { n: score });
  return '';
}

function levelName(recipe: MatchRecipe): string {
  const level = presetLevel(recipe);
  return level === null ? '' : t(`level.${level}` as StringKey);
}

/** M3 (fase 2d): "10 ondas" ou "Sem fim" no Bobo Zombies; `''` nos outros modos. */
export function zombieWaves(recipe: MatchRecipe): string {
  if (recipe.mode !== 'zombies') return '';
  const waves = recipe.zombies?.waves ?? ZOMBIES_DEFAULTS.waves;
  return waves > 0 ? t('summary.zombieWaves', { n: waves }) : t('summary.zombieEndless');
}

/** Resumo de uma linha para o título: "Times · De boa · 4 contra 4 · Construto". */
export function presetSummary(recipe: MatchRecipe): string {
  if (recipe.mode === 'zombies') {
    return [t('mode.short.zombies'), zombieWaves(recipe), t(`map.${recipe.map}` as StringKey)].join(
      t('summary.separator'),
    );
  }
  const parts = [
    t(`mode.short.${recipe.mode}` as StringKey),
    levelName(recipe),
    sides(recipe),
    t(`map.${recipe.map}` as StringKey),
    // M8 (fase 5): o Diretor de Partida ligado (também no lobby online, pergunta Z4).
    recipe.director !== undefined ? t('summary.director') : '',
    // M11 (fase 4): as armas no mapa (revisão: só quando valem de verdade, como a sim joga).
    mapWeaponsInEffect(recipe) ? t('summary.mapWeapons') : '',
  ].filter((p) => p !== '');
  return parts.join(t('summary.separator'));
}

/** As linhas do card do sorteio: o modo (em destaque), o mapa, o nível, os times e a duração. */
export function presetLines(recipe: MatchRecipe): string[] {
  if (recipe.mode === 'zombies') return [t('mode.zombies'), t(`map.${recipe.map}` as StringKey), zombieWaves(recipe)];
  return [
    t(`mode.${recipe.mode}` as StringKey),
    t(`map.${recipe.map}` as StringKey),
    levelName(recipe),
    sides(recipe),
    duration(recipe),
    // M8 (fase 6): o Diretor ligado também no card (a partida recebida por link, o sorteio).
    recipe.director !== undefined ? t('summary.director') : '',
    // M11 (fase 4): as armas no mapa (revisão: só quando valem de verdade, como a sim joga).
    mapWeaponsInEffect(recipe) ? t('summary.mapWeapons') : '',
  ].filter((l) => l !== '');
}

/**
 * Sorteio do Surpreenda-me: modo (TDM 70%, FFA 30%), um dos 5 níveis, o tamanho (TDM de 3 a 6 por lado; FFA de 5 a 9
 * bots, dentro do teto do celular) e a duração (5 ou 10 min, com a meta de abates do modo). Mapa: o Construto (o
 * Ringue entra na fase 5).
 */
export function rollSurprise(rng: Rng): MatchRecipe {
  const level = BOT_LEVELS[rng.int(0, BOT_LEVELS.length)]!;
  const ref = builtinBotRef(level);
  const long = rng.chance(0.5);
  if (rng.chance(0.3)) {
    return {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.ffa',
      map: 'construto',
      seed: 0,
      match: { timeLimitS: long ? 600 : 300, scoreLimit: long ? 25 : 15 },
      teams: [{ humans: 'all', bots: [{ ref, count: rng.int(5, 10) }] }],
    };
  }
  const side = rng.int(3, 7);
  return {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'construto',
    seed: 0,
    match: { timeLimitS: long ? 600 : 300, scoreLimit: long ? 75 : 30 },
    teams: [{ humans: 'all', bots: side > 1 ? [{ ref, count: side - 1 }] : [] }, { bots: [{ ref, count: side }] }],
  };
}

/**
 * M13 (D): os chips da vitrine da casa: o mapa, os jogadores e o tempo (no Bobo Zombies, as ondas; no Training, "1
 * jogador"). O 2º time vazio (o Infection e o Juggernaut começam todos do mesmo lado) conta "8 bobos", não "8 contra 0".
 */
export function presetChips(recipe: MatchRecipe): string[] {
  const map = t(`map.${recipe.map}` as StringKey);
  if (recipe.mode === 'zombies') return [map, zombieWaves(recipe)];
  if (recipe.mode === 'training') return [map, t('couch.solo')];
  const second = recipe.teams[1];
  const lone = second !== undefined && second.bots.length === 0 && second.humans === undefined;
  const n = presetBotCounts(recipe)[0]! + humansIn(recipe.teams[0]!);
  return [map, lone ? t('summary.ffa', { n }) : sides(recipe), duration(recipe)].filter((c) => c !== '');
}

/**
 * M2 (fase 4d): um atalho da Partida Rápida: o rótulo curto do botão (o nome do preset ou "4×4 De boa") e a linha de
 * baixo ("Times · 5 min ou 30 abates"; o mapa entra quando houver mais de um, na fase 5).
 */
export function presetShortcut(recipe: MatchRecipe): { label: string; caption: string } {
  if (recipe.mode === 'zombies') {
    // M3 (fase 6c): o Bobo Zombies não tem tamanho de time nem nível: o nome (ou o mapa) e a duração.
    const named = (recipe.name ?? '').trim();
    return {
      label: named !== '' ? named : t(`map.${recipe.map}` as StringKey),
      caption: [t('mode.short.zombies'), zombieWaves(recipe)].join(t('summary.separator')),
    };
  }
  const counts = presetBotCounts(recipe);
  const size =
    ffa(recipe) || recipe.teams.length < 2
      ? t('quick.bots', { n: counts.reduce((a, b) => a + b, 0) })
      : teamSizes(recipe, counts);
  const name = (recipe.name ?? '').trim();
  const label = name !== '' ? name : [size, levelName(recipe)].filter((p) => p !== '').join(' ');
  const caption = [t(`mode.short.${recipe.mode}` as StringKey), duration(recipe)]
    .filter((p) => p !== '')
    .join(t('summary.separator'));
  return { label, caption };
}
