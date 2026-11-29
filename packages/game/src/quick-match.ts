import { builtinBotRef, MATCH_RECIPE_FORMAT, type BotLevel, type BotRef, type MatchRecipe } from '@boboforces/format';
import { t } from '@boboforces/ui';

/**
 * M2 (fase 4d): a Partida Rápida (arte-ux.md §6.3; gameplay.md §10.1: "modo, mapa, nível, quantidade de bots") e os
 * presets de fábrica que já têm modo (gameplay.md §10.4). M13 (E, AN2): a tela saiu (virou o briefing de cada modo, no
 * hub); ficam as receitas dos Times e do Todos contra todos das linhas e a meta por duração (o catálogo usa), e os
 * prontos (a fileira Prontos e o sofá).
 */

export const QUICK_MODES = ['warfare.tdm', 'warfare.ffa'] as const;
export type QuickMode = (typeof QUICK_MODES)[number];

/** Durações em minutos; 0 = sem limite de tempo (só a meta de abates). */
export const QUICK_MINUTES = [3, 5, 10, 15, 20, 0] as const;

export interface QuickSettings {
  readonly mode: QuickMode;
  readonly map: string;
  readonly level: BotLevel;
  /** TDM: bobos por lado (você conta no seu); FFA: quantos bots. */
  readonly size: number;
  readonly minutes: number;
}

/**
 * Meta de abates por duração (gameplay.md §7.4: TDM com 75 abates ou 10 min). O TDM soma o time; o FFA é de um bobo
 * só. Sem limite de tempo, a meta do jogo de 10 min.
 */
const SCORE_BY_MINUTES: Readonly<Record<QuickMode, Readonly<Record<number, number>>>> = {
  'warfare.tdm': { 3: 20, 5: 30, 10: 75, 15: 100, 20: 125, 0: 75 },
  'warfare.ffa': { 3: 10, 5: 15, 10: 25, 15: 30, 20: 40, 0: 25 },
};

export function scoreFor(mode: QuickMode, minutes: number): number {
  return SCORE_BY_MINUTES[mode][minutes] ?? SCORE_BY_MINUTES[mode][10]!;
}

/** O preset das opções: bots de nível nos dois times (TDM) ou no time único (FFA). */
export function quickToPreset(q: QuickSettings): MatchRecipe {
  const ref = builtinBotRef(q.level);
  const match = {
    ...(q.minutes > 0 ? { timeLimitS: q.minutes * 60 } : { timeLimitS: 0 }),
    scoreLimit: scoreFor(q.mode, q.minutes),
  };
  if (q.mode === 'warfare.ffa') {
    return {
      format: MATCH_RECIPE_FORMAT,
      mode: q.mode,
      map: q.map,
      seed: 0,
      match,
      teams: [{ humans: 'all', bots: [{ ref, count: q.size }] }],
    };
  }
  return {
    format: MATCH_RECIPE_FORMAT,
    mode: q.mode,
    map: q.map,
    seed: 0,
    match,
    teams: [
      { humans: 'all', bots: q.size > 1 ? [{ ref, count: q.size - 1 }] : [] },
      { bots: [{ ref, count: q.size }] },
    ],
  };
}

/**
 * Presets de fábrica cujo modo já existe (gameplay.md §10.4): Vibe (Pela vibe, 4v4), Tryhard (6v6) e Imortais
 * (você e 5 Normal Bob contra 6 Jorge the Immortal; rodada 8, D2: era "Sexta do Jorge"); M3 (fase 6c): Sofá Zombies e
 * Zombies Relâmpago. Os outros (X1 Sniper, 2v2 + bots, 4 vs 40, Paintball) chegam
 * com o modo, o mapa ou o multijogador deles.
 */
export function factoryPresets(): MatchRecipe[] {
  const tdm = (
    name: string,
    ally: BotRef,
    allies: number,
    foe: BotRef,
    foes: number,
    minutes: number,
  ): MatchRecipe => ({
    format: MATCH_RECIPE_FORMAT,
    name,
    mode: 'warfare.tdm',
    map: 'construto',
    seed: 0,
    match: { timeLimitS: minutes * 60, scoreLimit: scoreFor('warfare.tdm', minutes) },
    teams: [{ humans: 'all', bots: [{ ref: ally, count: allies }] }, { bots: [{ ref: foe, count: foes }] }],
  });
  // M3 (fase 6c): Bobo Zombies na Base Abandonada. O Sofá Zombies leva 3 bots de apoio, e quem entra no sofá toma o
  // lugar deles (até 4 humanos); o Relâmpago são 5 ondas.
  const zombies = (name: string, waves: number, support: number): MatchRecipe => ({
    format: MATCH_RECIPE_FORMAT,
    name,
    mode: 'zombies',
    map: 'base',
    seed: 0,
    match: { timeLimitS: 0, scoreLimit: 0 },
    zombies: { waves },
    teams: [{ humans: 'all', bots: support > 0 ? [{ ref: builtinBotRef('normal'), count: support }] : [] }],
  });
  return [
    tdm(t('preset.name.vibe'), builtinBotRef('vibe'), 3, builtinBotRef('vibe'), 4, 5),
    tdm(t('preset.name.tryhard'), builtinBotRef('tryhard'), 5, builtinBotRef('tryhard'), 6, 10),
    tdm(t('preset.name.immortals'), builtinBotRef('normal'), 5, 'builtin:jorge-the-immortal', 6, 10),
    zombies(t('preset.name.couchZombies'), 10, 3),
    zombies(t('preset.name.zombiesBlitz'), 5, 0),
  ];
}
