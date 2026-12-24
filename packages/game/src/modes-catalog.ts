import {
  BOT_LEVELS,
  builtinBotRef,
  MATCH_RECIPE_FORMAT,
  presetBotCounts,
  presetLevel,
  SANDBOX_DEFAULTS,
  selectPlatformProfile,
  withPresetLevel,
  ZOMBIES_DEFAULTS,
  ZOMBIES_WAVE_CHOICES,
  type BotLevel,
  type BotRef,
  type GunGameLadder,
  type MatchRecipe,
  type PlatformFamily,
  type TeamRecipe,
} from '@boboforces/format';
import { t, type StringKey } from '@boboforces/ui';
import {
  hasLadder,
  ladderAbout,
  ladderKind,
  ladderLine,
  ladderName,
  ladderPhrase,
  ladderTime,
  stepLadder,
} from './gun-game-rows.ts';
import { FORTRESS_MAPS, mapBotCap, mapName, mapsForMode, playableOn, soloViewMode } from './maps.ts';
import { fortressName, moreModePreset, withLadder } from './more-modes.ts';
import { roomPreset } from './online-presets.ts';
import { presetSummary, zombieWaves } from './presets-ui.ts';
import { factoryPresets, QUICK_MINUTES, quickToPreset, scoreFor } from './quick-match.ts';
import { homeSummary } from './title-home.ts';
import { trainingPreset } from './training.ts';

/**
 * M13 (frente C, ARCHITECTURE §24.3): o catálogo do hub de Modos. Toda entrada jogável numa categoria (Continuar,
 * Clássicos, Festa, Sobrevivência, Criar e treinar, Prontos), com o nome, a frase, a miniatura, os mapas possíveis, as
 * linhas do briefing que valem para ela e a receita. Generaliza a Partida Rápida (as linhas Mapa, Nível, Bots e Duração
 * agora valem para cada modo, com as regras dele) e reaproveita as receitas da página Mais modos. Lógica pura: o hub e
 * o briefing (`modes-hub.ts`) montam as telas a partir daqui; o `game` só recebe a receita.
 */

/** As categorias, na ordem das fileiras. O ícone de cada uma é o sprite `icon:<categoria>`. */
export const HUB_CATEGORIES = ['continue', 'classics', 'party', 'survival', 'create', 'ready'] as const;
export type HubCategory = (typeof HUB_CATEGORIES)[number];

/**
 * As linhas do briefing, na ordem da tela. M14 (T): a Escada do Gun Game fica no lugar da Duração (quem acaba a partida
 * é ela, e o tempo de cada uma vai junto; o tempo à mão continua na Personalizada): no celular só cabem 4.
 */
export const BRIEF_ROWS = ['map', 'level', 'size', 'ladder', 'minutes'] as const;
export type BriefRow = (typeof BRIEF_ROWS)[number];

/**
 * Como a linha Bots mexe na receita: `sides` = bobos por lado nos 2 times (você conta no seu); `ffa` = bots num time só;
 * `crowd` = todos começam do mesmo lado (Infection e Juggernaut: o 2º time nasce vazio); `support` = os bots de apoio do
 * Bobo Zombies (0 a 3); `none` = sem a linha.
 */
export type SizeKind = 'sides' | 'ffa' | 'crowd' | 'support' | 'none';

/** Um card de modo (as fileiras Clássicos, Festa, Sobrevivência e Criar e treinar). */
interface ModeDef {
  readonly id: string;
  readonly category: Exclude<HubCategory, 'continue' | 'ready'>;
  readonly nameKey: StringKey;
  readonly lineKey: StringKey;
  /** `recipe` joga uma receita; `custom` abre a Personalizada; `surprise`, o Surpreenda-me; `arsenal` (M14), o Arsenal. */
  readonly kind: 'recipe' | 'custom' | 'surprise' | 'arsenal';
  /** Os mapas do modo (o primeiro é o de série). */
  readonly maps: readonly string[];
  readonly size: SizeKind;
  /** O teto da linha Bots além do mapa e do aparelho (o Jugg Fixo: uma rodada por bobo). */
  readonly maxSize?: number;
  readonly level: boolean;
  /** As durações da linha Duração em minutos (ou em ondas, com `waves`); vazio = sem a linha. */
  readonly durations: readonly number[];
  readonly waves?: boolean;
  /** M14 (T): a linha Escada (o Gun Game). */
  readonly ladder?: boolean;
  /** A meta de pontos de cada duração (sem ela, a da receita base fica). */
  readonly score?: (minutes: number) => number;
  /** Quantos jogam no sofá (1 = sem sofá) e se a sala do Online aceita. */
  readonly couch: number;
  readonly online: boolean;
  readonly base: () => MatchRecipe | null;
  /** M13 (E): a miniatura, quando o card não tem a dele (`mode:<id>`): o X1 da sala mostra o Ringue. */
  readonly sprite?: string;
}

const TDM_MAPS: readonly string[] = mapsForMode('warfare.tdm');
const FFA_MAPS: readonly string[] = mapsForMode('warfare.ffa');
/** O Bobo Zombies começa na Base Abandonada (à noite), como o card de sempre. */
const ZOMBIE_MAPS: readonly string[] = ['base', 'posto', 'farm', 'construto'];

function tdmBase(): MatchRecipe {
  return quickToPreset({ mode: 'warfare.tdm', map: 'construto', level: 'normal', size: 4, minutes: 5 });
}

/** O Bobo Zombies dos Modos (a Curta: 10 ondas na Base Abandonada, só os humanos contra as ondas). */
function zombiesBase(): MatchRecipe {
  return {
    format: MATCH_RECIPE_FORMAT,
    mode: 'zombies',
    map: 'base',
    seed: 0,
    match: { timeLimitS: 0, scoreLimit: 0 },
    teams: [{ humans: 'all', bots: [] }],
  };
}

/** O Bobo Sandbox de série: os Times de 4 contra 4 (a Personalizada põe o 3º e o 4º time, os nomes e as cores). */
function sandboxBase(): MatchRecipe {
  const normal = builtinBotRef('normal');
  return {
    format: MATCH_RECIPE_FORMAT,
    mode: 'sandbox',
    map: 'construto',
    seed: 0,
    match: { timeLimitS: 600, scoreLimit: 75 },
    teams: [{ humans: 'all', bots: [{ ref: normal, count: 3 }] }, { bots: [{ ref: normal, count: 4 }] }],
  };
}

const more = (id: string) => (): MatchRecipe | null => moreModePreset(id);
const tdmScore = (m: number): number => scoreFor('warfare.tdm', m);

/** Os cards de modo, na ordem das fileiras (a ordem dentro da categoria é a da tela). */
const MODE_DEFS: readonly ModeDef[] = [
  {
    id: 'warfare.tdm',
    category: 'classics',
    nameKey: 'mode.name.warfare.tdm',
    lineKey: 'hub.line.tdm',
    kind: 'recipe',
    maps: TDM_MAPS,
    size: 'sides',
    level: true,
    durations: QUICK_MINUTES,
    score: tdmScore,
    couch: 4,
    online: true,
    base: tdmBase,
  },
  {
    id: 'warfare.ffa',
    category: 'classics',
    nameKey: 'mode.name.warfare.ffa',
    lineKey: 'hub.line.ffa',
    kind: 'recipe',
    maps: FFA_MAPS,
    size: 'ffa',
    level: true,
    durations: QUICK_MINUTES,
    score: (m) => scoreFor('warfare.ffa', m),
    couch: 4,
    online: true,
    base: () => quickToPreset({ mode: 'warfare.ffa', map: 'construto', level: 'normal', size: 7, minutes: 5 }),
  },
  {
    id: 'zombies',
    category: 'classics',
    nameKey: 'mode.name.zombies',
    lineKey: 'hub.line.zombies',
    kind: 'recipe',
    maps: ZOMBIE_MAPS,
    size: 'support',
    level: false,
    durations: ZOMBIES_WAVE_CHOICES,
    waves: true,
    couch: 4,
    online: true,
    base: zombiesBase,
  },
  {
    id: 'warfare.domination',
    category: 'classics',
    nameKey: 'mode.name.domination',
    lineKey: 'hub.line.domination',
    kind: 'recipe',
    maps: mapsForMode('warfare.domination'),
    size: 'sides',
    level: true,
    durations: [5, 10, 15, 20],
    couch: 4,
    online: true,
    base: more('warfare.domination'),
  },
  {
    id: 'strike',
    category: 'classics',
    nameKey: 'mode.name.strike',
    lineKey: 'hub.line.strike',
    kind: 'recipe',
    maps: mapsForMode('strike'),
    size: 'sides',
    level: true,
    durations: [],
    couch: 4,
    online: true,
    base: more('strike'),
  },
  // M13 (E): o Gun Game abre a Festa (como no mockup p02), embaixo dos Times: do título, 5 apertos (o DESENHO).
  {
    id: 'gunGame',
    category: 'party',
    nameKey: 'mode.name.gunGame',
    lineKey: 'hub.line.gunGame',
    kind: 'recipe',
    maps: FFA_MAPS,
    size: 'ffa',
    level: true,
    durations: [],
    ladder: true,
    couch: 4,
    online: true,
    base: more('gunGame'),
  },
  {
    id: 'paintball',
    category: 'party',
    nameKey: 'mode.name.paintball',
    lineKey: 'hub.line.paintball',
    kind: 'recipe',
    maps: mapsForMode('paintball'),
    size: 'sides',
    level: true,
    durations: [3, 5, 10],
    couch: 4,
    online: true,
    base: more('paintball'),
  },
  {
    id: 'infection',
    category: 'party',
    nameKey: 'mode.name.infection',
    lineKey: 'hub.line.infection',
    kind: 'recipe',
    maps: TDM_MAPS,
    size: 'crowd',
    level: true,
    durations: [3, 5, 10],
    couch: 4,
    online: true,
    base: more('infection'),
  },
  {
    id: 'chaos',
    category: 'party',
    nameKey: 'mode.name.chaos',
    lineKey: 'hub.line.chaos',
    kind: 'recipe',
    // A Estação Lunar primeiro (o mapa do Chaos no GDD, §4.6.4).
    maps: ['moonbase', ...TDM_MAPS.filter((m) => m !== 'moonbase')],
    size: 'sides',
    level: true,
    durations: [5, 10, 15],
    couch: 4,
    online: true,
    base: more('chaos'),
  },
  {
    id: 'juggernaut',
    category: 'party',
    nameKey: 'mode.name.juggernaut',
    lineKey: 'hub.line.juggernaut',
    kind: 'recipe',
    // O Juggernaut não está no `meta.modes` de nenhum mapa: fica no Construto, como na Mais modos.
    maps: ['construto'],
    size: 'crowd',
    level: true,
    durations: [5, 10, 15],
    couch: 4,
    online: true,
    base: more('juggernaut'),
  },
  {
    id: 'juggernautFixed',
    category: 'party',
    nameKey: 'mode.name.juggernautFixed',
    lineKey: 'hub.line.juggernautFixed',
    kind: 'recipe',
    maps: ['construto'],
    size: 'crowd',
    maxSize: 7,
    level: true,
    durations: [],
    couch: 4,
    online: true,
    base: more('juggernautFixed'),
  },
  {
    id: 'zombiesFortress',
    category: 'survival',
    nameKey: 'mode.name.zombiesFortress',
    lineKey: 'hub.line.zombiesFortress',
    kind: 'recipe',
    maps: FORTRESS_MAPS,
    size: 'none',
    level: false,
    durations: [],
    couch: 4,
    online: true,
    base: more('zombiesFortress'),
  },
  {
    id: 'zombiesArmed',
    category: 'survival',
    nameKey: 'mode.name.zombiesArmed',
    lineKey: 'hub.line.zombiesArmed',
    kind: 'recipe',
    maps: ['base'],
    size: 'none',
    level: false,
    durations: [],
    couch: 4,
    online: true,
    base: more('zombiesArmed'),
  },
  {
    id: 'royale',
    category: 'survival',
    nameKey: 'mode.name.royale',
    lineKey: 'hub.line.royale',
    kind: 'recipe',
    maps: mapsForMode('royale.mini'),
    size: 'none',
    level: true,
    durations: [],
    couch: 4,
    online: true,
    base: more('royale'),
  },
  {
    id: 'royaleGrande',
    category: 'survival',
    nameKey: 'mode.short.royale.grande',
    lineKey: 'hub.line.royaleGrande',
    kind: 'recipe',
    maps: mapsForMode('royale.grande'),
    size: 'none',
    level: true,
    durations: [],
    // GDD §4.1.3: 1 vista só (sem sofá); online só com o host no PC.
    couch: 1,
    online: true,
    base: more('royaleGrande'),
  },
  {
    id: 'training',
    category: 'create',
    nameKey: 'mode.name.training',
    lineKey: 'hub.line.training',
    kind: 'recipe',
    maps: ['ringue'],
    size: 'none',
    level: false,
    durations: [],
    couch: 1,
    online: false,
    base: () => trainingPreset(),
  },
  {
    // M14 (E): as armas uma a uma, com o Testar (o Bobo Training com ela na mão).
    id: 'arsenal',
    category: 'create',
    nameKey: 'mode.name.arsenal',
    lineKey: 'hub.line.arsenal',
    kind: 'arsenal',
    maps: [],
    size: 'none',
    level: false,
    durations: [],
    couch: 1,
    online: false,
    base: () => null,
    sprite: 'map:ringue',
  },
  {
    id: 'custom',
    category: 'create',
    nameKey: 'mode.name.custom',
    lineKey: 'hub.line.custom',
    kind: 'custom',
    maps: [],
    size: 'none',
    level: false,
    durations: [],
    couch: 4,
    online: true,
    base: () => null,
  },
  {
    id: 'sandbox',
    category: 'create',
    nameKey: 'mode.sandbox',
    lineKey: 'hub.line.sandbox',
    kind: 'recipe',
    maps: mapsForMode('sandbox'),
    size: 'sides',
    level: true,
    durations: QUICK_MINUTES,
    score: tdmScore,
    couch: 4,
    online: true,
    base: sandboxBase,
  },
  {
    id: 'surprise',
    category: 'create',
    nameKey: 'title.surprise',
    lineKey: 'hub.line.surprise',
    kind: 'surprise',
    maps: [],
    size: 'none',
    level: false,
    durations: [],
    couch: 4,
    online: true,
    base: () => null,
  },
];

/** Os ids dos cards de modo (as miniaturas `mode:<id>`), na ordem das fileiras. */
export const HUB_MODE_IDS: readonly string[] = MODE_DEFS.map((d) => d.id);

/**
 * M13 (E): a sala do Online escolhe a partida pelo hub, só com os cards que ela joga (os da Personalizada da sala,
 * `CustomLimits.room`, mais o X1 e o Royale Grande com o host no PC), cada um com a receita que a sala precisa (a do
 * `online-presets.ts`, a mesma de antes): o X1 é o TDM de 1 contra 1 no Ringue (com 4, 2 contra 2), o Bobo Zombies
 * coop leva 3 bots de apoio (cada amigo toma o lugar de um) e o Royale é em duplas.
 */
const X1_DEF: ModeDef = {
  id: 'x1',
  category: 'classics',
  nameKey: 'online.mode.x1',
  lineKey: 'online.mode.x1.desc',
  kind: 'recipe',
  maps: ['ringue'],
  size: 'none',
  level: true,
  durations: [],
  couch: 1,
  online: true,
  base: () => roomPreset('x1'),
  sprite: 'map:ringue',
};

/** As receitas da sala no lugar das de série (o resto dos cards da sala joga como no jogo sozinho). */
const ROOM_BASES: Readonly<Record<string, () => MatchRecipe>> = {
  zombies: () => roomPreset('zombies'),
  royale: () => roomPreset('royale'),
  royaleGrande: () => roomPreset('royaleGrande'),
};

/** Os cards da sala, na ordem das fileiras. */
export const ROOM_HUB_IDS: readonly string[] = [
  'warfare.tdm',
  'warfare.ffa',
  'x1',
  'zombies',
  'warfare.domination',
  'gunGame',
  'royale',
  'royaleGrande',
  'custom',
  'sandbox',
  'surprise',
];

/** Os cards de modo cujas receitas a sala joga (o Continuar e os Prontos da sala: os mesmos da Personalizada dela). */
const ROOM_PLAYS: ReadonlySet<string> = new Set([
  'warfare.tdm',
  'warfare.ffa',
  'zombies',
  'warfare.domination',
  'gunGame',
  'royale',
  'royaleGrande',
  'sandbox',
]);

/** Os defs da sala: os de série com a receita da sala (sem sofá: cada um joga no aparelho dele). */
const ROOM_DEFS: readonly ModeDef[] = ROOM_HUB_IDS.map((id) => {
  const def = id === 'x1' ? X1_DEF : MODE_DEFS.find((d) => d.id === id)!;
  const base = ROOM_BASES[id];
  return { ...def, couch: 1, ...(base !== undefined ? { base } : {}) };
});

const DEF_BY_ID: ReadonlyMap<string, ModeDef> = new Map(MODE_DEFS.map((d) => [d.id, d]));
const ROOM_DEF_BY_ID: ReadonlyMap<string, ModeDef> = new Map(ROOM_DEFS.map((d) => [d.id, d]));

/** A sala joga a receita (o Continuar e os Prontos dela)? */
export function roomPlays(r: MatchRecipe): boolean {
  const card = cardForRecipe(r);
  return card !== null && ROOM_PLAYS.has(card);
}

/**
 * O card de modo que joga a receita (o foco do hub abre nele; a miniatura de um recente): generaliza o `moreCardFor` e
 * o `modesCardFor`. Os Times e o Todos contra todos com regra de festa (a escada, a infecção, a Roleta) são o card da
 * festa; `null` = nenhum (um modo que o menu não tem).
 */
export function cardForRecipe(r: MatchRecipe): string | null {
  switch (r.mode) {
    case 'training':
    case 'sandbox':
    case 'paintball':
    case 'strike':
    case 'warfare.domination':
      return r.mode;
    case 'juggernaut':
      return r.juggernaut?.variant === 'fixed' ? 'juggernautFixed' : 'juggernaut';
    case 'zombies':
      return r.zombies?.variant === 'fortress'
        ? 'zombiesFortress'
        : r.zombies?.variant === 'armed'
          ? 'zombiesArmed'
          : 'zombies';
    case 'royale.mini':
      return 'royale';
    case 'royale.grande':
      return 'royaleGrande';
  }
  if (r.weapons?.ladder !== undefined) return 'gunGame';
  if (r.infection !== undefined) return 'infection';
  if (r.chaos !== undefined) return 'chaos';
  return r.mode === 'warfare.tdm' || r.mode === 'warfare.ffa' ? r.mode : null;
}

/** O que o briefing escolhe numa entrada (o nível é o mesmo para todos os cards de modo: o "nível que segue"). */
export interface BriefSettings {
  readonly map: string;
  readonly level: BotLevel;
  /** Bobos por lado, bots, ou bots de apoio (conforme o modo). */
  readonly size: number;
  /** Minutos (0 = sem limite) ou ondas do Bobo Zombies (0 = sem fim). */
  readonly minutes: number;
  /** M14 (T): a escada do Gun Game. */
  readonly ladder?: GunGameLadder;
}

/** Uma entrada do hub (um card). */
export interface HubEntry {
  /** O id do card: o do modo (`gunGame`), `recent:<i>`, `fav:<i>` ou `ready:<i>`. */
  readonly id: string;
  readonly category: HubCategory;
  readonly kind: 'mode' | 'recipe' | 'custom' | 'surprise' | 'arsenal';
  /** O card de modo que ela joga (a de uma receita; `null` se nenhum). */
  readonly card: string | null;
  readonly name: string;
  /** A frase da vitrine. */
  readonly line: string;
  /** A miniatura: `mode:<card>`, ou `map:<mapa>` quando a receita joga fora do mapa de série do modo. */
  readonly sprite: string;
  /** Os mapas da tira do briefing (o primeiro é o de série). */
  readonly maps: readonly string[];
  readonly rows: readonly BriefRow[];
  /** Quantos jogam no sofá (1 = sem sofá) e se a sala do Online aceita. */
  readonly couch: number;
  readonly online: boolean;
  readonly pcOnly: boolean;
  /** A receita das entradas de receita (Continuar e Prontos). */
  readonly recipe: MatchRecipe | null;
  /** M13 (E): o card da sala do Online (as linhas e a receita saem do def da sala: `ROOM_DEFS`). */
  readonly room?: boolean;
}

/** Uma fileira do hub. */
export interface HubSection {
  readonly category: HubCategory;
  readonly entries: readonly HubEntry[];
}

export interface HubContext {
  /** O aparelho (o Royale Grande só no PC; o sofá não existe no celular). */
  readonly family: PlatformFamily;
  /** As últimas partidas (a mais nova primeiro) e os favoritos (já resolvidos dos nomes). */
  readonly recent: readonly MatchRecipe[];
  readonly favorites: readonly MatchRecipe[];
  /**
   * M13 (E): o hub da sala do Online (o host escolhe a partida dela): só os cards que a sala joga (`ROOM_HUB_IDS`),
   * com as receitas dela, e o Continuar e os Prontos que ela joga (`roomPlays`). `family` é o aparelho do host.
   */
  readonly room?: boolean;
}

/** Os bots do aparelho com 1 jogador local (o teto da linha Bots), como a Partida Rápida. */
export interface HubLimits {
  readonly maxBots: number;
}

function defOf(id: string | null, room = false): ModeDef | null {
  return id === null ? null : ((room ? ROOM_DEF_BY_ID : DEF_BY_ID).get(id) ?? null);
}

/** O def do card da entrada (o da sala, no hub da sala). */
function defFor(entry: HubEntry): ModeDef | null {
  return defOf(entry.card, entry.room === true);
}

function rowsOf(def: ModeDef): BriefRow[] {
  if (def.kind !== 'recipe') return [];
  const rows: BriefRow[] = ['map'];
  if (def.level) rows.push('level');
  if (def.size !== 'none') rows.push('size');
  if (def.ladder === true) rows.push('ladder');
  if (def.durations.length > 0) rows.push('minutes');
  return rows;
}

/** O teto de bots do aparelho com 1 jogador local (o que o validador corta na hora de jogar). */
function maxBotsOf(family: PlatformFamily): number {
  return selectPlatformProfile(family, 1).maxBots;
}

/** A receita só roda no PC (o Royale Grande; `playableOn`). */
function pcOnly(r: MatchRecipe): boolean {
  return !playableOn(r, 'mobile') || !playableOn(r, 'switch');
}

function modeEntry(def: ModeDef, maxBots: number, room: boolean): HubEntry {
  const base = def.base();
  return {
    id: def.id,
    category: def.category,
    kind: def.kind === 'recipe' ? 'mode' : def.kind,
    card: def.id,
    name: t(def.nameKey),
    line:
      def.id === 'royale'
        ? t(def.lineKey, { n: Math.min(23, maxBots) + 1 })
        : def.ladder === true
          ? ladderLine('random')
          : t(def.lineKey),
    sprite: def.sprite ?? `mode:${def.id}`,
    maps: def.maps,
    rows: rowsOf(def),
    couch: def.couch,
    online: def.online,
    pcOnly: base !== null && pcOnly(base),
    recipe: null,
    ...(room ? { room: true } : {}),
  };
}

/** Os bobos da receita (humanos contam 1 por time com `all`). */
function participants(r: MatchRecipe): number {
  return presetBotCounts(r).reduce((a, b) => a + b, 0) + r.teams.filter((tm) => tm.humans !== undefined).length;
}

/** Os nomes de receita que são do próprio card (o recente do Gun Game mostra "Gun Game", não o nome da receita). */
function cardOwnName(name: string, def: ModeDef | null): boolean {
  if (def === null) return false;
  if (def.id === 'zombiesFortress') return name.startsWith(t('mode.name.zombiesFortress'));
  return name === (def.base()?.name ?? '');
}

/**
 * Uma entrada de receita (um recente, um favorito ou um pronto): o nome do card (ou o da receita, quando ela tem um
 * nome dado: um pronto, um favorito), a frase com o resumo, a miniatura do modo (R37: em qualquer mapa; a do mapa só sem
 * card) e as linhas que valem sem mudar a partida: o mapa (só os que cabem os bobos dela) e o nível (com bots de nível).
 */
function recipeEntry(id: string, category: HubCategory, r: MatchRecipe, named: boolean, room = false): HubEntry {
  const card = cardForRecipe(r);
  const def = defOf(card);
  const own = (r.name ?? '').trim();
  const name = own !== '' && (named || !cardOwnName(own, def)) ? own : def !== null ? t(def.nameKey) : presetSummary(r);
  const total = participants(r);
  const maps =
    def !== null && def.maps.includes(r.map)
      ? def.maps.filter((m) => m === r.map || mapBotCap(m, 99) + 1 >= total)
      : [r.map];
  const rows: BriefRow[] = ['map'];
  if (presetLevel(r) !== null) rows.push('level');
  return {
    id,
    category,
    kind: 'recipe',
    card,
    name,
    // R37: o resumo da casa e do loading ("Bobo Royale · Normal…", com o nome do card), não o curto do preset.
    line: homeSummary(r),
    // R37: a miniatura do modo em qualquer mapa, como a vitrine da casa (`homeRecent`): a do mapa só sem card.
    sprite: def !== null ? `mode:${def.id}` : `map:${r.map}`,
    maps,
    rows,
    couch: room || soloViewMode(r.mode) || r.mode === 'training' ? 1 : 4,
    online: r.mode !== 'training',
    pcOnly: pcOnly(r),
    recipe: r,
  };
}

/**
 * As fileiras do hub no aparelho: Continuar (as últimas e os favoritos que não repetem um nome das últimas), os cards de
 * modo (o Royale Grande só onde o perfil aceita) e os Prontos. Fileira vazia fica de fora (o Continuar na 1ª vez). M13
 * (E): com `room`, o hub da sala do Online (os cards e as receitas dela).
 */
export function buildHub(ctx: HubContext): HubSection[] {
  const room = ctx.room === true;
  const playable = (r: MatchRecipe): boolean => playableOn(r, ctx.family) && (!room || roomPlays(r));
  const recent = ctx.recent.filter(playable);
  const names = new Set(recent.map((r) => (r.name ?? '').trim()).filter((n) => n !== ''));
  const favorites = ctx.favorites.filter((r) => {
    const name = (r.name ?? '').trim();
    if (!playable(r) || names.has(name)) return false;
    names.add(name);
    return true;
  });
  const sections: HubSection[] = [
    {
      category: 'continue',
      entries: [
        ...recent.map((r, i) => recipeEntry(`recent:${i}`, 'continue', r, false, room)),
        ...favorites.map((r, i) => recipeEntry(`fav:${i}`, 'continue', r, true, room)),
      ],
    },
  ];
  for (const category of ['classics', 'party', 'survival', 'create'] as const) {
    const entries = (room ? ROOM_DEFS : MODE_DEFS)
      .filter((d) => {
        if (d.category !== category) return false;
        const base = d.base();
        return base === null || playableOn(base, ctx.family);
      })
      .map((d) => modeEntry(d, maxBotsOf(ctx.family), room));
    sections.push({ category, entries });
  }
  sections.push({
    category: 'ready',
    entries: factoryPresets()
      .filter(playable)
      .map((r, i) => recipeEntry(`ready:${i}`, 'ready', r, true, room)),
  });
  return sections.filter((s) => s.entries.length > 0);
}

// --- as linhas do briefing ---

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Como a linha Bots conta na entrada (`none` nas de receita: elas jogam como estão). */
export function sizeKind(entry: HubEntry): SizeKind {
  return entry.kind === 'mode' ? (defFor(entry)?.size ?? 'none') : 'none';
}

/** A faixa da linha Bots no mapa (o teto do mapa e o do aparelho valem). */
export function sizeRange(entry: HubEntry, map: string, limits: HubLimits): { min: number; max: number } {
  const def = entry.kind === 'mode' ? defFor(entry) : null;
  const cap = Math.min(mapBotCap(map, limits.maxBots), def?.maxSize ?? Infinity);
  switch (def?.size ?? 'none') {
    case 'sides':
      return { min: 1, max: Math.max(1, Math.floor((cap + 1) / 2)) };
    case 'ffa':
    case 'crowd':
      return { min: 1, max: Math.max(1, cap) };
    case 'support':
      return { min: 0, max: Math.min(3, cap) };
    case 'none':
      return { min: 0, max: 0 };
  }
}

function nearest(list: readonly number[], value: number): number {
  let best = list[0] ?? 0;
  for (const v of list) if (Math.abs(v - value) < Math.abs(best - value)) best = v;
  return best;
}

/** Quantos a linha Bots mostra para a receita (o inverso de `applySize`). */
function sizeOf(def: ModeDef, r: MatchRecipe): number {
  const counts = presetBotCounts(r);
  switch (def.size) {
    case 'sides':
      return Math.max(counts[1] ?? 1, (counts[0] ?? 0) + 1);
    case 'ffa':
    case 'crowd':
    case 'support':
      return counts[0] ?? 0;
    case 'none':
      return 0;
  }
}

/**
 * As linhas de uma entrada a partir de uma receita (a última partida daquele card abre como estava, como a Partida
 * Rápida) ou da receita de série; `level` é o nível que segue entre os cards.
 */
export function settingsFor(
  entry: HubEntry,
  level: BotLevel,
  limits: HubLimits,
  from: MatchRecipe | null = null,
): BriefSettings {
  if (entry.kind === 'recipe' && entry.recipe !== null) {
    return { map: entry.recipe.map, level: presetLevel(entry.recipe) ?? level, size: 0, minutes: 0 };
  }
  const def = defFor(entry);
  const r = from ?? def?.base() ?? null;
  if (def === null || r === null) return { map: '', level, size: 0, minutes: 0 };
  const map = def.maps.includes(r.map) ? r.map : (def.maps[0] ?? r.map);
  const range = sizeRange(entry, map, limits);
  const minutes = def.waves
    ? nearest(def.durations, r.zombies?.waves ?? ZOMBIES_DEFAULTS.waves)
    : nearest(def.durations, Math.round((r.match?.timeLimitS ?? 0) / 60));
  const size = clamp(sizeOf(def, r), range.min, range.max);
  // M14 (T): a lista à mão de uma partida salva não é uma opção: abre na Sorteada.
  return { map, level, size, minutes, ...(def.ladder === true ? { ladder: ladderKind(r) ?? 'random' } : {}) };
}

function cycle<T>(list: readonly T[], current: T, delta: number): T {
  const i = Math.max(0, list.indexOf(current));
  return list[(i + delta + list.length * 4) % list.length]!;
}

/** Um passo numa linha (`delta` -1 ou +1; o confirmar avança). Mapa e duração dão a volta; nível e bots param. */
export function stepBrief(
  entry: HubEntry,
  s: BriefSettings,
  row: BriefRow,
  delta: number,
  limits: HubLimits,
): BriefSettings {
  switch (row) {
    case 'map': {
      if (entry.maps.length < 2) return s;
      const map = cycle(entry.maps, s.map, delta);
      const r = sizeRange(entry, map, limits);
      return { ...s, map, size: clamp(s.size, r.min, r.max) };
    }
    case 'level': {
      const i = BOT_LEVELS.indexOf(s.level) + delta;
      return { ...s, level: BOT_LEVELS[clamp(i, 0, BOT_LEVELS.length - 1)]! };
    }
    case 'size': {
      const r = sizeRange(entry, s.map, limits);
      return { ...s, size: clamp(s.size + delta, r.min, r.max) };
    }
    case 'ladder':
      return { ...s, ladder: stepLadder(s.ladder ?? null, delta) };
    case 'minutes': {
      const def = defFor(entry);
      return def === null || def.durations.length === 0 ? s : { ...s, minutes: cycle(def.durations, s.minutes, delta) };
    }
  }
}

function withBots(team: TeamRecipe, ref: BotRef, count: number): TeamRecipe {
  return { ...team, bots: count > 0 ? [{ ref, count }] : [] };
}

/** A linha Bots aplicada na receita (os bots de nível; o nível entra depois, por `withPresetLevel`). */
function applySize(def: ModeDef, r: MatchRecipe, size: number): MatchRecipe {
  const ref = builtinBotRef('normal');
  const teams = r.teams;
  switch (def.size) {
    case 'sides':
      return {
        ...r,
        teams: teams.map((tm, i) => (i === 0 ? withBots(tm, ref, size - 1) : i === 1 ? withBots(tm, ref, size) : tm)),
      };
    case 'ffa':
    case 'crowd':
    case 'support':
      return { ...r, teams: teams.map((tm, i) => (i === 0 ? withBots(tm, ref, size) : tm)) };
    case 'none':
      return r;
  }
}

/**
 * A receita da entrada com as linhas do briefing: o mapa, os bots, a duração e o nível (só nos modos que têm cada
 * linha). `null` = a entrada não é uma partida (a Personalizada e o Surpreenda-me abrem a tela deles).
 */
export function briefRecipe(entry: HubEntry, s: BriefSettings, limits: HubLimits): MatchRecipe | null {
  if (entry.kind === 'recipe' && entry.recipe !== null) {
    const own = entry.recipe;
    let r: MatchRecipe = entry.maps.includes(s.map) ? { ...own, map: s.map } : own;
    if (r.zombies?.variant === 'fortress' && r.map !== own.map) r = { ...r, name: fortressName(r.map) };
    // Revisão: a receita joga como foi (os níveis misturados ficam: a Horda Armada, uma Personalizada Pela vibe contra
    // Tryhard); só um nível escolhido no briefing põe todos os bots de nível nele, como o Mais fácil/Mais difícil.
    return entry.rows.includes('level') && s.level !== presetLevel(own) ? withPresetLevel(r, s.level) : r;
  }
  const def = defFor(entry);
  const base = def?.base() ?? null;
  if (def === null || base === null) return null;
  let r: MatchRecipe = def.maps.includes(s.map) ? { ...base, map: s.map } : base;
  if (def.size !== 'none') {
    const range = sizeRange(entry, r.map, limits);
    r = applySize(def, r, clamp(s.size, range.min, range.max));
  }
  if (def.durations.length > 0) {
    const m = def.durations.includes(s.minutes) ? s.minutes : def.durations[0]!;
    if (def.waves) r = { ...r, zombies: { ...r.zombies, waves: m } };
    else {
      const score = def.score?.(m) ?? r.match?.scoreLimit ?? 0;
      r = { ...r, match: { ...r.match, timeLimitS: m * 60, scoreLimit: score } };
    }
  }
  if (def.ladder === true && s.ladder !== undefined) r = withLadder(r, s.ladder);
  // M12 (fase 3): o nome da Fortaleza leva o mapa (a Personalizada e os recentes trocam junto com ele).
  if (def.id === 'zombiesFortress') r = { ...r, name: fortressName(r.map) };
  return def.level ? withPresetLevel(r, s.level) : r;
}

/** M14 (T): a frase da entrada (o Gun Game diz a escada escolhida). */
export function briefLine(entry: HubEntry, s: BriefSettings): string {
  return s.ladder !== undefined ? ladderLine(s.ladder) : entry.line;
}

/** O valor de cada linha em texto (a linha de opção do briefing). */
export function briefValue(entry: HubEntry, s: BriefSettings, row: BriefRow): string {
  switch (row) {
    case 'map':
      return mapName(s.map);
    case 'level':
      return t(`level.${s.level}`);
    case 'size': {
      const def = defFor(entry);
      if (def?.size === 'sides') return t('summary.teams', { a: s.size, b: s.size });
      if (def?.size === 'crowd') return t('summary.ffa', { n: s.size + 1 });
      if (def?.size === 'support' && s.size === 0) return t('hub.support.none');
      return s.size === 1 ? t('hub.bot.one') : t('quick.bots', { n: s.size });
    }
    case 'ladder':
      return ladderName(s.ladder ?? 'random');
    case 'minutes': {
      const def = defFor(entry);
      if (def?.waves) return s.minutes > 0 ? t('summary.zombieWaves', { n: s.minutes }) : t('summary.zombieEndless');
      return s.minutes === 0 ? t('quick.noTime') : t('summary.time', { min: s.minutes });
    }
  }
}

/**
 * "4 contra 4", "8 bobos", ou as ondas do Bobo Zombies: o tamanho da partida numa palavra (um chip). `maxBots`: o teto
 * do aparelho, que o validador aplica na hora de jogar (o Bobo Royale tem 24 no PC e 13 no celular).
 */
export function sidesText(r: MatchRecipe, maxBots = Number.POSITIVE_INFINITY): string {
  if (r.mode === 'zombies') return zombieWaves(r) || t('summary.ffa', { n: participants(r) });
  const counts = presetBotCounts(r);
  const two = r.teams.length === 2 && (counts[1] ?? 0) + (r.teams[1]?.humans !== undefined ? 1 : 0) > 0;
  if (two && r.mode !== 'warfare.ffa' && r.mode !== 'training') {
    const a = (counts[0] ?? 0) + (r.teams[0]?.humans !== undefined ? 1 : 0);
    const b = (counts[1] ?? 0) + (r.teams[1]?.humans !== undefined ? 1 : 0);
    return t('summary.teams', { a, b });
  }
  if (r.mode === 'training') return t('hub.chip.solo');
  const bots = Math.min(
    maxBots,
    presetBotCounts(r).reduce((a, b) => a + b, 0),
  );
  return t('summary.ffa', { n: bots + r.teams.filter((tm) => tm.humans !== undefined).length });
}

/**
 * "5 min ou 30 abates", "10 min ou 200 pontos" (o Domination e o Juggernaut contam pontos), "até 30 abates" ou `''` (sem
 * limite, ou um modo de rodadas); no Gun Game, "uns 4 min". O Sandbox segue o objetivo dele, como o resumo da Personalizada.
 */
export function durationText(r: MatchRecipe): string {
  if (r.mode === 'zombies' || r.mode === 'strike' || r.mode === 'training') return '';
  // M14 (T): no Gun Game, quanto a escada costuma levar (o tempo da partida é só o teto).
  const kind = hasLadder(r) && ladderTime(r) ? ladderKind(r) : null;
  if (kind !== null) return ladderAbout(kind, r.gunGame?.killsPerLevel);
  let time = r.match?.timeLimitS ?? 0;
  let score = r.match?.scoreLimit ?? 0;
  if (r.mode === 'sandbox') {
    const objective = r.sandbox?.objective ?? SANDBOX_DEFAULTS.objective;
    const raw = r.match?.timeLimitS;
    time =
      objective === 'none'
        ? 0
        : objective === 'elimination'
          ? raw || SANDBOX_DEFAULTS.timeLimitS
          : (raw ?? SANDBOX_DEFAULTS.timeLimitS);
    score = objective === 'points' ? (r.match?.scoreLimit ?? SANDBOX_DEFAULTS.scoreLimit) : 0;
  }
  const points = r.mode === 'warfare.domination' || r.mode === 'juggernaut';
  const min = Math.round(time / 60);
  if (time > 0 && score > 0) return t(points ? 'hub.timeOrPoints' : 'summary.timeOrScore', { min, n: score });
  if (time > 0) return t('summary.time', { min });
  if (score > 0) return t(points ? 'hub.points' : 'summary.score', { n: score });
  return '';
}

/**
 * Os chips da vitrine (o card com o foco): o mapa, o tamanho, o nível dos bots, o sofá e o "Só no PC". `recipe` é a
 * partida que o card joga agora (com as linhas do briefing e o nível que segue); `null` (a Personalizada, o
 * Surpreenda-me) = só o sofá. M13 (E): `maxBots` = outro teto (a sala do Online: o de host).
 */
export function entryChips(
  entry: HubEntry,
  recipe: MatchRecipe | null,
  family: PlatformFamily,
  maxBots: number = maxBotsOf(family),
): string[] {
  const chips: string[] = [];
  if (recipe !== null) {
    // O teto do aparelho (o Grande tem o dele, de participantes: só no PC).
    const cap = recipe.mode === 'royale.grande' ? Number.POSITIVE_INFINITY : maxBots;
    chips.push(mapName(recipe.map), sidesText(recipe, cap));
    const level = entry.rows.includes('level') ? presetLevel(recipe) : null;
    if (level !== null) chips.push(t('hub.chip.level', { level: t(`level.${level}`) }));
  }
  if (entry.couch > 1 && family !== 'mobile') chips.push(t('hub.chip.couch', { n: entry.couch }));
  if (entry.pcOnly) chips.push(t('hub.chip.pcOnly'));
  return chips;
}
