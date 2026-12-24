import { validateBot, type BotDocument } from './bot.ts';
import { DEFAULT_WEAPON_LOCAL, isValidContentLocal, resolveContent, resolveWeaponId } from './content-ids.ts';
import type { FormatId } from './format-id.ts';
import { migrateDocument } from './migrations.ts';
import { ENGINE_MAX_BOTS, ENGINE_MAX_LOCAL_HUMANS, ENGINE_MAX_TEAMS } from './platform-profiles.ts';
import {
  isPlainObject,
  issue,
  unknownFields,
  type IssueCode,
  type RecipeLimits,
  type ValidationIssue,
  type ValidationResult,
} from './validation.ts';

/**
 * MatchRecipe@1: a ÚNICA entrada da sim (tecnico.md §4.4). Menu, preset, Surpreenda-me, Partida Rápida, golden,
 * robô de balanceamento e lobby online geram a mesma receita.
 *
 * É o subconjunto mínimo do esquema `preset@1` (gameplay.md §10.4): o preset é a receita com `name`. Por isso o
 * `format` é `boboforces/preset@1`. Os blocos `players`, `weapons`, `embeddedBots`, `director` e `modifiers` entram no
 * M2 sem quebrar documentos (campos novos opcionais). Valores de conteúdo vão SEM prefixo de tipo.
 */
export const MATCH_RECIPE_FORMAT = 'boboforces/preset@1' satisfies FormatId;

/** Níveis rápidos de dificuldade (decisão #21): Pela vibe, De boa, Normal, Suado, Tryhard. */
export const BOT_LEVELS = ['vibe', 'chill', 'normal', 'sweaty', 'tryhard'] as const;

export type BotLevel = (typeof BOT_LEVELS)[number];

/** Ref de bot: de fábrica (`builtin:normal-bob`) ou embutido no preset (`embedded:<id>`). */
export type BotRef = `builtin:${string}` | `embedded:${string}`;

/** Bot de fábrica de um nível: `chill` → `builtin:chill-bob`. */
export function builtinBotRef(level: BotLevel): BotRef {
  return `builtin:${level}-bob`;
}

/** Nível do bot de fábrica, ou `null` se a ref não for de um bot de nível. */
export function botLevelFromRef(ref: string): BotLevel | null {
  const m = /^builtin:([a-z]+)-bob$/.exec(ref);
  if (!m) return null;
  const level = m[1] as BotLevel;
  return (BOT_LEVELS as readonly string[]).includes(level) ? level : null;
}

/** Perfis de movimento (gameplay.md §3.3): `bobo` é o padrão e o único do M0. */
export type MovementProfileId = 'bobo' | 'tactical' | 'arcade' | 'custom';

export interface BotSlotRecipe {
  readonly ref: BotRef;
  readonly count: number;
}

export interface TeamRecipe {
  /** Nome exibido do time (texto do jogador); sem nome, a UI usa a cor do time. */
  readonly name?: string;
  /** `'all'` = todos os humanos locais entram neste time; número = quantos slots humanos. Ausente = nenhum. */
  readonly humans?: 'all' | number;
  readonly bots: readonly BotSlotRecipe[];
  /**
   * M9 (fase 2): o Bobo Sandbox: a vida (1 a 1000) e as armas permitidas (como `weapons.allowed`) de todo o time,
   * humanos e bots; a regra do próprio bot (`bot@1`) ganha da do time. Só valem com `mode: 'sandbox'`.
   */
  readonly hp?: number;
  readonly weapons?: readonly string[];
  /**
   * M10 (fase 8): a cor do time no Sandbox (índice da paleta de `TEAM_COLOR_COUNT` cores de time do `ui`, 0 a 7);
   * ausente = a da posição (o time 0 é o Laranja…). O validador não deixa dois times com a mesma cor. Só vale com
   * `mode: 'sandbox'`.
   */
  readonly color?: number;
}

/** M10 (fase 8): quantas cores de time a paleta tem (as 4 da posição e mais 4 só do Sandbox). */
export const TEAM_COLOR_COUNT = 8;

export interface MatchRules {
  readonly timeLimitS?: number;
  readonly scoreLimit?: number;
  /** Alcance de visão da partida (humanos e bots); o perfil da plataforma só define o teto. */
  readonly viewDistanceM?: number;
}

/** Regeneração da vida (gameplay.md §10.3): desligada, lenta, padrão (25/s depois de 5 s) ou rápida. */
export const REGEN_RULES = ['off', 'slow', 'default', 'fast'] as const;

/** M2 (fase 6b): "Câmera permitida" (gameplay.md §3.5): 1ª e 3ª pessoa (padrão) ou só a 1ª. */
export const CAMERA_RULES = ['any', 'first'] as const;
export type CameraRule = (typeof CAMERA_RULES)[number];
export type RegenRule = (typeof REGEN_RULES)[number];

export interface PlayerRules {
  readonly movement?: MovementProfileId;
  readonly hp?: number;
  readonly respawnS?: number;
  /** M2 (fase 4e): regeneração, proteção de spawn (s), gravidade (multiplicador) e dano de queda. */
  readonly regen?: RegenRule;
  readonly spawnProtectionS?: number;
  readonly gravity?: number;
  readonly fallDamage?: boolean;
  /**
   * M2 (fase 6a): o perfil Personalizado (gameplay.md §3.4): velocidade (andar, correr, agachar, deslize) e altura do
   * pulo, multiplicadores. Só valem com `movement: 'custom'`.
   */
  readonly speed?: number;
  readonly jump?: number;
  /** M2 (fase 6b): a câmera permitida. */
  readonly camera?: CameraRule;
}

/** Munição da partida (gameplay.md §4.5): normal, reserva infinita ou pente infinito. */
export const AMMO_MODES = ['normal', 'infiniteReserve', 'infiniteClip'] as const;
export type AmmoMode = (typeof AMMO_MODES)[number];

/** Fogo amigo (gameplay.md §4.5): desligado, metade ou inteiro. */
export const FRIENDLY_FIRE_LEVELS = [0, 0.5, 1] as const;

/**
 * M2 (fase 4e): os modificadores de arma do M2 (gameplay.md §4.5), regras da partida inteira. Ausente = o padrão do
 * jogo (dano 1×, munição normal, ADS, recuo e espalhamento ligados, fogo amigo desligado, autodano ligado).
 */
export interface WeaponRules {
  readonly damageMul?: number;
  readonly headshotOnly?: boolean;
  readonly oneShot?: boolean;
  readonly ammo?: AmmoMode;
  readonly ads?: boolean;
  readonly recoil?: boolean;
  readonly spread?: boolean;
  readonly friendlyFire?: number;
  readonly selfDamage?: boolean;
  readonly sniperBodyKill?: boolean;
  /** Ids de arma permitidos (`rifle`, `shotgun`…); vazio ou ausente = todas. */
  readonly allowed?: readonly string[];
  /** Assistência de mira permitida (padrão: sim). */
  readonly aimAssist?: boolean;
  /**
   * M6 (fase 2): o Gun Game (GDD §4.1.2): a escada de armas, na ordem (ids: `rifle`, `knife`…). Cada bobo só tem a arma
   * do nível dele; cada abate sobe um nível; morrer pela faca desce um; quem abate com a última vence. Ausente = sem
   * escada. M14 (G): com `gunGame.ladder`, quem abre a partida troca esta lista pela da opção (`resolveGunGame`).
   */
  readonly ladder?: readonly string[];
  /**
   * M11 (fase 4): as armas no mapa (GDD §4.3.2 e §4.4, estilo arena): todo mundo nasce sem a primária (pistola, faca e
   * granadas) e pega as armas nos `weaponSpots` do mapa; a arma pega volta ao ponto 20 s depois. Só nos modos de
   * `WEAPON_PICKUP_MODES`, sem a escada e sem o Infection (fora disso, o validador tira com aviso). Ausente = o loadout.
   */
  readonly pickups?: boolean;
}

/**
 * M11 (fase 4): os modos que aceitam as armas no mapa: os de loadout livre e respawn (os Times, o FFA, o Domination, o
 * Sandbox e o Juggernaut, onde só os caçadores pegam). O Bobo Zombies, o Royale, o BoboStrike e o Paintball têm as
 * armas deles; o Gun Game (a escada) e o Infection (o sobrevivente aguenta com o que tem) também ficam de fora.
 */
export const WEAPON_PICKUP_MODES: readonly string[] = [
  'warfare.tdm',
  'warfare.ffa',
  'warfare.domination',
  'sandbox',
  'juggernaut',
];

/** M11 (fase 4): a regra das armas no mapa cabe no modo da receita (sem a escada e sem o Infection)? */
export function weaponPickupsFit(mode: string, ladder: boolean, infection: boolean): boolean {
  return WEAPON_PICKUP_MODES.includes(mode) && !ladder && !infection;
}

/** M11 (fase 4): a receita joga com as armas no mapa (a regra ligada e num modo que aceita)? */
export function recipeWeaponPickups(recipe: MatchRecipe): boolean {
  const w = recipe.weapons;
  return (
    w?.pickups === true && weaponPickupsFit(recipe.mode, (w.ladder?.length ?? 0) > 0, recipe.infection !== undefined)
  );
}

/**
 * M6 (fase 2): o Infection (GDD §4.1.2), sobre os Times: o time 0 são os sobreviventes e o time 1 os infectados. Um
 * sobrevivente sorteado começa infectado; quem morre vira infectado (faca e mais rápido); os sobreviventes vencem se
 * aguentarem até o fim do tempo, e os infectados, se não sobrar ninguém.
 */
export interface InfectionRules {
  /** Velocidade dos infectados (multiplicador). */
  readonly speed?: number;
}

/** M6 (fase 2): os padrões do Infection. */
export const INFECTION_DEFAULTS = { speed: 1.2 } as const;

/**
 * M6 (fase 4): os modificadores (GDD §4.5.3), ligáveis em qualquer modo pela receita (`modifiers`) e sorteados pela
 * Roleta do Bobo Chaos (`chaos`). O índice na lista é o bit da máscara da sim: só acrescentar no fim (os ids vão em
 * presets salvos e nunca mudam).
 */
export const MODIFIERS = [
  'lowGravity',
  'heavyGravity',
  'speed',
  'headshotOnly',
  'oneShot',
  'infiniteAmmo',
  'vampire',
  'explosive',
  'swapOnKill',
  // M6 (fase 4b).
  'bigHead',
  'invisible',
  'confetti',
  // M8 (fase 7): o perfil Arcade a partida toda (fixo na receita; fora da Roleta do Chaos, que troca no meio).
  'arcade',
  // M9 (fase 1): todos com metade do tamanho, os bots com o triplo e as balas quicando uma vez no cenário.
  'mini',
  'giantBots',
  'ricochet',
] as const;
export type ModifierId = (typeof MODIFIERS)[number];

/** A máscara dos modificadores viaja em 16 bits (snapshot e rede): a lista nunca passa disto. */
export const MAX_MODIFIERS = 16;

/** Pares que não andam juntos: o validador fica com o primeiro, e a Roleta nunca põe os dois. */
export const MODIFIER_CONFLICTS: readonly (readonly [ModifierId, ModifierId])[] = [
  ['lowGravity', 'heavyGravity'],
  // Toda explosão mataria todo mundo a 3 m, em corrente.
  ['oneShot', 'explosive'],
  // Morrer de um tiro que não se vê de onde veio (GDD §4.5.3).
  ['invisible', 'oneShot'],
  // M9 (fase 1): o tamanho é um só (metade ou o triplo); a cabeça em dobro no bot triplo passaria de 1,3 m (alvo fácil
  // demais e sempre do outro lado do teto); e o tiro que mata quicando na parede é morte sem chance de reação.
  ['mini', 'giantBots'],
  ['giantBots', 'bigHead'],
  ['ricochet', 'oneShot'],
];

/** Os dois modificadores conflitam? */
export function modifiersConflict(a: ModifierId, b: ModifierId): boolean {
  return MODIFIER_CONFLICTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

/**
 * M6 (fase 4): a Roleta do Bobo Chaos (GDD §4.1.2): `count` modificadores sorteados na largada; a cada `everyS`, um
 * sai e outro entra, com aviso 5 s antes. Vale sobre qualquer modo; os `modifiers` fixos da receita ficam sempre.
 */
export interface ChaosRules {
  readonly count?: number;
  readonly everyS?: number;
}

/**
 * M6 (fase 5): o Bobo Paintball (`mode: 'paintball'`, GDD §4.1.2): `hits` acertos de tinta derrubam (1 a 3).
 */
export interface PaintballRules {
  readonly hits?: number;
}

export const PAINTBALL_DEFAULTS = { hits: 1 } as const;

/**
 * M7 (fase 0): o Juggernaut (`mode: 'juggernaut'`): o Rodízio (padrão: quem derruba o Jugg vira o Jugg) ou o Fixo
 * (rodadas de 3 min; cada um é o Jugg uma vez, pela ordem).
 */
export const JUGGERNAUT_VARIANTS = ['rotation', 'fixed'] as const;
export type JuggernautVariant = (typeof JUGGERNAUT_VARIANTS)[number];
export interface JuggernautRules {
  readonly variant?: JuggernautVariant;
}

/**
 * M11 (fase 5): os modos do Bobo Royale: o Mini (M7) e o Grande (só no PC, 48 participantes no Arquipélago). Os dois
 * têm a mesma sim (os esquadrões, o loot, a zona) e a mesma IA; o Grande muda só a zona (mais fases, mais longas) e o
 * teto de participantes (`RecipeLimits.maxRoyaleGrandeParticipants`).
 */
export const ROYALE_MODES = ['royale.mini', 'royale.grande'] as const;
/** M11 (fase 5, revisão): os modos onde a escada do Gun Game (`weapons.ladder`) vale; nos outros, ela sai. */
export const LADDER_MODES: readonly string[] = ['warfare.ffa', 'warfare.tdm'];
export function isRoyaleMode(mode: string): boolean {
  return mode === 'royale.mini' || mode === 'royale.grande';
}

/**
 * M14 (G): as regras do Gun Game (o bloco `gunGame`; só junto da escada, `weapons.ladder`, senão sai com aviso).
 * `ladder` é a opção de escada: quem abre a partida monta a lista (a sorteada, pela semente) e ela viaja pronta em
 * `weapons.ladder`; ausente = a lista à mão. `stab` (padrão: sim): a faca sempre à mão, e a facada mortal sobe quem deu
 * e rebaixa quem levou. `catchUp` (sim): o empurrãozinho de quem ficou para trás. `killsPerLevel` (1): abates por arma
 * (a facada sobe na hora).
 */
export const GUN_GAME_LADDERS = ['random', 'classic', 'lightning', 'crazy', 'full'] as const;
export type GunGameLadder = (typeof GUN_GAME_LADDERS)[number];
export interface GunGameRules {
  readonly ladder?: GunGameLadder;
  readonly stab?: boolean;
  readonly catchUp?: boolean;
  readonly killsPerLevel?: number;
}
export const GUN_GAME_DEFAULTS = { stab: true, catchUp: true, killsPerLevel: 1 } as const;

/** M7 (fase 6): o Bobo Royale Mini (`mode: 'royale.mini'`): solo (padrão), duplas ou quartetos (em grupo, o reviver). */
export const ROYALE_SQUADS = ['solo', 'duo', 'quad'] as const;
export type RoyaleSquad = (typeof ROYALE_SQUADS)[number];
export interface RoyaleRules {
  readonly squad?: RoyaleSquad;
}

/**
 * M8 (fase 5): o Diretor de Partida (gameplay.md §6.8; GDD §4.4.4): ajusta só a mira dos bots para os humanos ficarem
 * na faixa de K/D do objetivo (Relax 2–3, Equilibrado 1–1,5, Desafio 0,7–1). Desligado por padrão: o bloco ausente.
 */
export const DIRECTOR_GOALS = ['relax', 'balanced', 'challenge'] as const;
export type DirectorGoal = (typeof DIRECTOR_GOALS)[number];
export interface DirectorRules {
  /** Ausente = Equilibrado. */
  readonly goal?: DirectorGoal;
}

/**
 * M9 (fase 2): o Bobo Sandbox (`mode: 'sandbox'`, GDD §4.1.2): até 4 times; o objetivo é a eliminação (sem respawn; o
 * último time de pé vence), os pontos (como o TDM; padrão) ou nenhum (o "brinquedo": sem tempo nem meta).
 */
export const SANDBOX_OBJECTIVES = ['elimination', 'points', 'none'] as const;
export type SandboxObjective = (typeof SANDBOX_OBJECTIVES)[number];
export interface SandboxRules {
  /** Ausente = pontos. */
  readonly objective?: SandboxObjective;
}

/**
 * M9 (fase 2): os padrões do Sandbox. Nos pontos e na eliminação, o tempo e a meta AUSENTES da receita são os do TDM
 * (10 min, 75 abates); o 0 explícito continua "sem limite". Na eliminação a meta não vale; no "nenhum", nem o tempo.
 */
export const SANDBOX_DEFAULTS = { objective: 'points', timeLimitS: 600, scoreLimit: 75 } as const;

/** Participantes por esquadrão de cada formato do Royale. */
export function royaleSquadSize(squad: RoyaleSquad | undefined): number {
  return squad === 'quad' ? 4 : squad === 'duo' ? 2 : 1;
}

/** M6 (fase 4): os padrões da Roleta. */
export const CHAOS_DEFAULTS = { count: 3, everyS: 60, warnS: 5 } as const;

/** M2 (fase 4e): o que a HUD mostra (gameplay.md §10.3, "Tela da partida"). Ausente = tudo ligado. */
export interface HudRules {
  readonly killFeed?: boolean;
  readonly hitmarker?: boolean;
  readonly allyMarkers?: boolean;
}

/**
 * M3 (fase 2a): o Bobo Zombies (GDD §4.1.5; gameplay.md "Bobo Zombies"). Só vale com `mode: 'zombies'`; ausente = os
 * padrões (Curta, 10 ondas, tudo 1×, especiais e chefões ligados, 3 "levanta sozinho").
 */
export interface ZombiesRules {
  /** Ondas até a vitória: 5 (Relâmpago), 10 (Curta, padrão) ou 0 (sem fim). */
  readonly waves?: number;
  /** Multiplicador da quantidade de zumbis por onda. */
  readonly quantity?: number;
  /** Multiplicador da vida dos zumbis. */
  readonly hpMul?: number;
  /** M3 (fase 6a): multiplicador da velocidade dos zumbis (todos os tipos). */
  readonly speed?: number;
  /** Zumbis especiais (Sprinter, Chonker, Spitter) e o chefão a cada 5 ondas. */
  readonly specials?: boolean;
  readonly bosses?: boolean;
  /** Multiplicador dos pontos. */
  readonly economy?: number;
  /** "Levanta sozinho" no solo por partida; -1 = sem limite. */
  readonly selfRevives?: number;
  /** M6 (fase 6): a variante: as ondas de zumbis (padrão), de soldados (`armed`) ou o gerador a defender (`fortress`). */
  readonly variant?: ZombiesVariant;
}

/** M6 (fase 6): as variantes do Bobo Zombies (GDD §4.1.5). */
export const ZOMBIES_VARIANTS = ['classic', 'armed', 'fortress'] as const;
export type ZombiesVariant = (typeof ZOMBIES_VARIANTS)[number];

/** M3 (fase 2a): as durações do Bobo Zombies (Relâmpago, Curta, sem fim). */
export const ZOMBIES_WAVE_CHOICES = [5, 10, 0] as const;

/** M3 (fase 2a): os padrões do Bobo Zombies (`ZombiesRules` ausente ou incompleto). */
export const ZOMBIES_DEFAULTS = {
  waves: 10,
  quantity: 1,
  hpMul: 1,
  speed: 1,
  specials: true,
  bosses: true,
  economy: 1,
  selfRevives: 3,
} as const;

export interface MatchRecipe {
  readonly format: typeof MATCH_RECIPE_FORMAT;
  /** Só presets têm nome. */
  readonly name?: string;
  /** ID do modo sem prefixo, ex.: `warfare.tdm`. */
  readonly mode: string;
  /** ID do mapa sem prefixo, ex.: `construto`. */
  readonly map: string;
  /** Semente u32 da partida: raiz de todos os fluxos de RNG da sim e da IA. */
  readonly seed: number;
  readonly match?: MatchRules;
  readonly players?: PlayerRules;
  /** M2 (fase 4e): modificadores de arma e o que a HUD mostra. */
  readonly weapons?: WeaponRules;
  readonly hud?: HudRules;
  /** M3 (fase 2a): as regras do Bobo Zombies (só com `mode: 'zombies'`). */
  readonly zombies?: ZombiesRules;
  /** M6 (fase 2): o Infection (sobre os Times). */
  readonly infection?: InfectionRules;
  /** M14 (G): as regras do Gun Game (só com `weapons.ladder`). */
  readonly gunGame?: GunGameRules;
  /** M6 (fase 4): os modificadores ligados a partida toda (qualquer modo). */
  readonly modifiers?: readonly ModifierId[];
  /** M6 (fase 4): a Roleta do Bobo Chaos. */
  readonly chaos?: ChaosRules;
  /** M6 (fase 5): o Bobo Paintball (só com `mode: 'paintball'`). */
  readonly paintball?: PaintballRules;
  /** M7 (fase 0): o Juggernaut (só com `mode: 'juggernaut'`). */
  readonly juggernaut?: JuggernautRules;
  /** M7 (fase 6): o Bobo Royale Mini (só com `mode: 'royale.mini'`). */
  readonly royale?: RoyaleRules;
  /** M8 (fase 5): o Diretor de Partida (ausente = desligado; no Bobo Zombies não vale). */
  readonly director?: DirectorRules;
  /** M9 (fase 2): o Bobo Sandbox (só com `mode: 'sandbox'`). */
  readonly sandbox?: SandboxRules;
  /** FFA usa um time só com todo mundo. */
  readonly teams: readonly TeamRecipe[];
  /** M2 (fase 3a): bots do jogador levados no preset (`bot@1` já validados; refs `embedded:<id>`). */
  readonly embeddedBots?: readonly BotDocument[];
}

/**
 * Faixas dos campos da receita (gameplay.md §10.3). Fora da faixa, o validador limita e avisa (`recipe.valueClamped`).
 * O teto do alcance de visão é o do perfil da plataforma (`RecipeLimits.maxViewDistanceM`).
 */
export const RECIPE_RANGES = {
  nameMaxLength: 40,
  teamNameMaxLength: 24,
  /** 0 = sem limite de tempo; senão 3 a 30 min. */
  timeLimitS: { min: 180, max: 1800 },
  /** 0 = sem meta. */
  scoreLimit: { min: 0, max: 999 },
  viewDistanceM: { min: 20 },
  hp: { min: 25, max: 1000 },
  // M9 (fase 2): a vida do time no Sandbox (a faixa da regra do bot).
  teamHp: { min: 1, max: 1000 },
  // M10 (fase 8): a cor do time no Sandbox (índice da paleta).
  teamColor: { min: 0, max: TEAM_COLOR_COUNT - 1 },
  respawnS: { min: 0, max: 15 },
  spawnProtectionS: { min: 0, max: 5 },
  gravity: { min: 0.25, max: 2 },
  speed: { min: 0.5, max: 2 },
  jump: { min: 0.5, max: 3 },
  damageMul: { min: 0.25, max: 5 },
  maxTeams: ENGINE_MAX_TEAMS,
  maxBotEntriesPerTeam: 16,
  // M3 (fase 2a): Bobo Zombies.
  zombieQuantity: { min: 0.5, max: 3 },
  // M6 (fase 2): o Gun Game e o Infection. M14: até 32 degraus (era 12): a escada com o arsenal inteiro.
  ladderLength: { min: 2, max: 32 },
  // M14 (G): os abates por degrau.
  killsPerLevel: { min: 1, max: 3 },
  infectedSpeed: { min: 0.5, max: 2 },
  // M6 (fase 4): a Roleta.
  chaosCount: { min: 1, max: 4 },
  chaosEveryS: { min: 20, max: 300 },
  paintHits: { min: 1, max: 3 },
  zombieHpMul: { min: 0.25, max: 5 },
  zombieSpeed: { min: 0.5, max: 2 },
  zombieEconomy: { min: 0.5, max: 3 },
  selfRevives: { min: -1, max: 9 },
} as const;

/** Bot que entra quando a ref não existe nesta versão (fallback de conteúdo). */
export const FALLBACK_BOT_REF: BotRef = 'builtin:normal-bob';

const TOP_KEYS = [
  'format',
  'name',
  'mode',
  'map',
  'seed',
  'match',
  'players',
  'weapons',
  'hud',
  'zombies',
  'infection',
  'gunGame',
  'modifiers',
  'chaos',
  'paintball',
  'juggernaut',
  'royale',
  'director',
  'sandbox',
  'teams',
  'embeddedBots',
] as const;
const MATCH_KEYS = ['timeLimitS', 'scoreLimit', 'viewDistanceM'] as const;
const PLAYER_KEYS = [
  'movement',
  'hp',
  'respawnS',
  'regen',
  'spawnProtectionS',
  'gravity',
  'fallDamage',
  'speed',
  'jump',
  'camera',
] as const;
const WEAPON_KEYS = [
  'damageMul',
  'headshotOnly',
  'oneShot',
  'ammo',
  'ads',
  'recoil',
  'spread',
  'friendlyFire',
  'selfDamage',
  'sniperBodyKill',
  'allowed',
  'aimAssist',
  'ladder',
  'pickups',
] as const;
const HUD_KEYS = ['killFeed', 'hitmarker', 'allyMarkers'] as const;
const TEAM_KEYS = ['name', 'humans', 'bots', 'hp', 'weapons', 'color'] as const;
const BOT_KEYS = ['ref', 'count'] as const;

/** Quantos bots a receita põe em campo (soma de todos os `count`). */
export function recipeBotCount(recipe: MatchRecipe): number {
  let total = 0;
  for (const team of recipe.teams) for (const slot of team.bots) total += slot.count;
  return total;
}

interface Ctx {
  readonly errors: ValidationIssue[];
  readonly warnings: ValidationIssue[];
}

/** Valor curto e seguro para o `detail` (nunca lança, nem com ciclo ou BigInt). */
function describe(value: unknown): string {
  let text: string;
  try {
    text = JSON.stringify(value) ?? String(value);
  } catch {
    text = String(value);
  }
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

function warn(ctx: Ctx, path: string, code: IssueCode, detail?: string): void {
  ctx.warnings.push(issue(path, code, detail));
}

/** Número finito, `undefined` se ausente; tipo errado vira aviso e `undefined`. */
function readNumber(ctx: Ctx, value: unknown, path: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  warn(ctx, path, 'recipe.invalidField', describe(value));
  return undefined;
}

function clampWarn(ctx: Ctx, v: number, min: number, max: number, path: string): number {
  const c = v < min ? min : v > max ? max : v;
  if (c !== v) warn(ctx, path, 'recipe.valueClamped', `${v} → ${c}`);
  return c;
}

/** Texto do jogador: corta espaços nas pontas e limita o tamanho (em caracteres, sem partir emoji). */
function readText(ctx: Ctx, value: unknown, path: string, maxLength: number): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    warn(ctx, path, 'recipe.invalidField', describe(value));
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  const chars = Array.from(trimmed);
  if (chars.length <= maxLength) return trimmed;
  warn(ctx, path, 'recipe.valueClamped', `${chars.length} → ${maxLength} caracteres`);
  return chars.slice(0, maxLength).join('').trimEnd();
}

/** Modo ou mapa: obrigatório e registrado; ausente recusa a receita (tecnico.md §14.5). */
function readRequiredContent(ctx: Ctx, kind: 'mode' | 'map', value: unknown): string | undefined {
  const code = kind === 'mode' ? 'content.missingMode' : 'content.missingMap';
  if (typeof value !== 'string' || !isValidContentLocal(value)) {
    ctx.errors.push(issue(kind, code, describe(value)));
    return undefined;
  }
  const r = resolveContent(kind, value);
  if (r.status === 'known') return r.local;
  if (r.status === 'retired') {
    warn(ctx, kind, 'content.retired', `${value} → ${r.local}`);
    return r.local;
  }
  ctx.errors.push(issue(kind, code, value));
  return undefined;
}

function readSeed(ctx: Ctx, value: unknown): number {
  if (value === undefined) {
    warn(ctx, 'seed', 'recipe.seedMissing');
    return 0;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    warn(ctx, 'seed', 'recipe.invalidField', describe(value));
    return 0;
  }
  const seed = Math.trunc(value) >>> 0;
  if (seed !== value) warn(ctx, 'seed', 'recipe.valueClamped', `${value} → ${seed}`);
  return seed;
}

function readMatch(ctx: Ctx, value: unknown, limits: RecipeLimits): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'match', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  const time = readNumber(ctx, value['timeLimitS'], 'match.timeLimitS');
  if (time !== undefined) {
    const t = Math.round(time);
    if (t === 0) out['timeLimitS'] = 0;
    else {
      const { min, max } = RECIPE_RANGES.timeLimitS;
      out['timeLimitS'] =
        t < 0 ? clampWarn(ctx, t, 0, 0, 'match.timeLimitS') : clampWarn(ctx, t, min, max, 'match.timeLimitS');
    }
  }
  const score = readNumber(ctx, value['scoreLimit'], 'match.scoreLimit');
  if (score !== undefined) {
    const { min, max } = RECIPE_RANGES.scoreLimit;
    out['scoreLimit'] = clampWarn(ctx, Math.round(score), min, max, 'match.scoreLimit');
  }
  const view = readNumber(ctx, value['viewDistanceM'], 'match.viewDistanceM');
  if (view !== undefined) {
    const cap = Math.max(RECIPE_RANGES.viewDistanceM.min, limits.maxViewDistanceM);
    if (view > cap) {
      warn(ctx, 'match.viewDistanceM', 'recipe.viewDistanceOverPlatformCap', `${view} → ${cap}`);
      out['viewDistanceM'] = cap;
    } else {
      out['viewDistanceM'] = clampWarn(ctx, view, RECIPE_RANGES.viewDistanceM.min, cap, 'match.viewDistanceM');
    }
  }
  return Object.assign(out, unknownFields(value, MATCH_KEYS));
}

function readPlayers(ctx: Ctx, value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'players', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  const movement = value['movement'];
  if (movement !== undefined) {
    if (typeof movement !== 'string') warn(ctx, 'players.movement', 'recipe.invalidField', describe(movement));
    else {
      const r = resolveContent('movement', movement);
      if (r.status === 'known') out['movement'] = r.local;
      else if (r.status === 'retired') {
        warn(ctx, 'players.movement', 'content.retired', `${movement} → ${r.local}`);
        out['movement'] = r.local;
      } else if (r.status === 'fallback' && r.local !== null) {
        warn(ctx, 'players.movement', 'content.missingMovement', `${movement} → ${r.local}`);
        out['movement'] = r.local;
      }
    }
  }
  const hp = readNumber(ctx, value['hp'], 'players.hp');
  if (hp !== undefined)
    out['hp'] = clampWarn(ctx, Math.round(hp), RECIPE_RANGES.hp.min, RECIPE_RANGES.hp.max, 'players.hp');
  const respawn = readNumber(ctx, value['respawnS'], 'players.respawnS');
  if (respawn !== undefined) {
    const { min, max } = RECIPE_RANGES.respawnS;
    out['respawnS'] = clampWarn(ctx, respawn, min, max, 'players.respawnS');
  }
  // M2 (fase 4e).
  readChoice(ctx, value, 'regen', 'players', REGEN_RULES, out);
  readRange(ctx, value, 'spawnProtectionS', 'players', RECIPE_RANGES.spawnProtectionS, out);
  readRange(ctx, value, 'gravity', 'players', RECIPE_RANGES.gravity, out);
  readFlag(ctx, value, 'fallDamage', 'players', out);
  // M2 (fase 6a).
  readRange(ctx, value, 'speed', 'players', RECIPE_RANGES.speed, out);
  readRange(ctx, value, 'jump', 'players', RECIPE_RANGES.jump, out);
  readChoice(ctx, value, 'camera', 'players', CAMERA_RULES, out);
  return Object.assign(out, unknownFields(value, PLAYER_KEYS));
}

/** Liga/desliga: só `true`/`false`; o resto vira aviso e fica de fora. */
function readFlag(
  ctx: Ctx,
  src: Record<string, unknown>,
  key: string,
  block: string,
  out: Record<string, unknown>,
): void {
  const v = src[key];
  if (v === undefined) return;
  if (typeof v === 'boolean') out[key] = v;
  else warn(ctx, `${block}.${key}`, 'recipe.invalidField', describe(v));
}

function readChoice(
  ctx: Ctx,
  src: Record<string, unknown>,
  key: string,
  block: string,
  allowed: readonly string[],
  out: Record<string, unknown>,
): void {
  const v = src[key];
  if (v === undefined) return;
  if (typeof v === 'string' && allowed.includes(v)) out[key] = v;
  else warn(ctx, `${block}.${key}`, 'recipe.invalidField', describe(v));
}

function readRange(
  ctx: Ctx,
  src: Record<string, unknown>,
  key: string,
  block: string,
  range: { readonly min: number; readonly max: number },
  out: Record<string, unknown>,
): void {
  const v = readNumber(ctx, src[key], `${block}.${key}`);
  if (v !== undefined) out[key] = clampWarn(ctx, v, range.min, range.max, `${block}.${key}`);
}

const ZOMBIES_KEYS = [
  'waves',
  'quantity',
  'hpMul',
  'speed',
  'specials',
  'bosses',
  'economy',
  'selfRevives',
  'variant',
] as const;

/** M3 (fase 2a): o bloco do Bobo Zombies (a duração só nas escolhas; o resto limitado à faixa). */
function readZombies(ctx: Ctx, value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'zombies', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  const waves = value['waves'];
  if (waves !== undefined) {
    if (typeof waves === 'number' && (ZOMBIES_WAVE_CHOICES as readonly number[]).includes(waves)) out['waves'] = waves;
    else warn(ctx, 'zombies.waves', 'recipe.invalidField', describe(waves));
  }
  readRange(ctx, value, 'quantity', 'zombies', RECIPE_RANGES.zombieQuantity, out);
  readRange(ctx, value, 'hpMul', 'zombies', RECIPE_RANGES.zombieHpMul, out);
  readRange(ctx, value, 'speed', 'zombies', RECIPE_RANGES.zombieSpeed, out);
  readFlag(ctx, value, 'specials', 'zombies', out);
  readFlag(ctx, value, 'bosses', 'zombies', out);
  readChoice(ctx, value, 'variant', 'zombies', ZOMBIES_VARIANTS, out);
  readRange(ctx, value, 'economy', 'zombies', RECIPE_RANGES.zombieEconomy, out);
  readRange(ctx, value, 'selfRevives', 'zombies', RECIPE_RANGES.selfRevives, out);
  if (typeof out['selfRevives'] === 'number') out['selfRevives'] = Math.round(out['selfRevives']);
  return Object.assign(out, unknownFields(value, ZOMBIES_KEYS));
}

const INFECTION_KEYS = ['speed'] as const;
const GUN_GAME_KEYS = ['ladder', 'stab', 'catchUp', 'killsPerLevel'] as const;
const CHAOS_KEYS = ['count', 'everyS'] as const;

/** M6 (fase 4): os modificadores fixos (conhecidos, sem repetir e sem conflito; o que sobra vira aviso). */
function readModifiers(ctx: Ctx, value: unknown): ModifierId[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    warn(ctx, 'modifiers', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: ModifierId[] = [];
  for (const id of value) {
    if (typeof id !== 'string' || !(MODIFIERS as readonly string[]).includes(id)) {
      warn(ctx, 'modifiers', 'recipe.invalidField', describe(id));
      continue;
    }
    const m = id as ModifierId;
    if (out.includes(m)) continue;
    if (out.some((o) => modifiersConflict(o, m))) {
      warn(ctx, 'modifiers', 'recipe.invalidField', describe(id));
      continue;
    }
    out.push(m);
  }
  return out;
}

/** M6 (fase 5): o Paintball. */
function readPaintball(ctx: Ctx, value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'paintball', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  readRange(ctx, value, 'hits', 'paintball', RECIPE_RANGES.paintHits, out);
  return Object.assign(out, unknownFields(value, ['hits']));
}

/**
 * Os blocos de uma escolha só: o Juggernaut (M7, fase 0: a variante), o Bobo Royale (fase 6: os esquadrões), o Diretor
 * de Partida (M8, fase 5: o objetivo) e o Bobo Sandbox (M9, fase 3: o objetivo).
 */
const CHOICE_BLOCKS = [
  ['juggernaut', 'variant', JUGGERNAUT_VARIANTS],
  ['royale', 'squad', ROYALE_SQUADS],
  ['director', 'goal', DIRECTOR_GOALS],
  ['sandbox', 'objective', SANDBOX_OBJECTIVES],
] as const;

function readChoiceBlock(
  ctx: Ctx,
  value: unknown,
  block: string,
  key: string,
  allowed: readonly string[],
): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, block, 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  readChoice(ctx, value, key, block, allowed, out);
  return Object.assign(out, unknownFields(value, [key]));
}

/**
 * Ids de arma conhecidos, sem repetir (`weapons.allowed` e, M9, as armas do time); o resto vira aviso. M10 (revisão):
 * a arma desconhecida com categoria cai na da categoria (`resolveWeaponId`); se a lista não for vazia e nada sobrar,
 * fica a pistola (a lista queria restringir: vazia seria "todas").
 */
function readWeaponIds(ctx: Ctx, value: unknown, path: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    warn(ctx, path, 'recipe.invalidField', describe(value));
    return undefined;
  }
  const ids: string[] = [];
  for (const id of value) {
    const local = typeof id === 'string' ? resolveWeaponId(id) : null;
    if (local === null) warn(ctx, path, 'content.missingWeapon', describe(id));
    else {
      if (local !== id) warn(ctx, path, 'content.missingWeapon', `${String(id)} → ${local}`);
      if (!ids.includes(local)) ids.push(local);
    }
  }
  if (ids.length === 0 && value.length > 0) ids.push(DEFAULT_WEAPON_LOCAL);
  return ids;
}

/** M6 (fase 4): a Roleta do Bobo Chaos. */
function readChaos(ctx: Ctx, value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'chaos', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  readRange(ctx, value, 'count', 'chaos', RECIPE_RANGES.chaosCount, out);
  readRange(ctx, value, 'everyS', 'chaos', RECIPE_RANGES.chaosEveryS, out);
  return Object.assign(out, unknownFields(value, CHAOS_KEYS));
}

/** M6 (fase 2): o bloco do Infection. */
function readInfection(ctx: Ctx, value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'infection', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  readRange(ctx, value, 'speed', 'infection', RECIPE_RANGES.infectedSpeed, out);
  return Object.assign(out, unknownFields(value, INFECTION_KEYS));
}

/** M14 (G): as regras do Gun Game. */
function readGunGame(ctx: Ctx, value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'gunGame', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  readChoice(ctx, value, 'ladder', 'gunGame', GUN_GAME_LADDERS, out);
  readFlag(ctx, value, 'stab', 'gunGame', out);
  readFlag(ctx, value, 'catchUp', 'gunGame', out);
  readRange(ctx, value, 'killsPerLevel', 'gunGame', RECIPE_RANGES.killsPerLevel, out);
  // Abates são inteiros (2,5 vira 2).
  if (out['killsPerLevel'] !== undefined) out['killsPerLevel'] = Math.floor(out['killsPerLevel'] as number);
  return Object.assign(out, unknownFields(value, GUN_GAME_KEYS));
}

/** M2 (fase 4e): os modificadores de arma (gameplay.md §4.5). */
function readWeapons(ctx: Ctx, value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'weapons', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  readRange(ctx, value, 'damageMul', 'weapons', RECIPE_RANGES.damageMul, out);
  for (const key of [
    'headshotOnly',
    'oneShot',
    'ads',
    'recoil',
    'spread',
    'selfDamage',
    'sniperBodyKill',
    'aimAssist',
    // M11 (fase 4): as armas no mapa (o modo é conferido no `validateMatchRecipe`, que já sabe o modo).
    'pickups',
  ]) {
    readFlag(ctx, value, key, 'weapons', out);
  }
  readChoice(ctx, value, 'ammo', 'weapons', AMMO_MODES, out);
  const ff = value['friendlyFire'];
  if (ff !== undefined) {
    if (typeof ff === 'number' && (FRIENDLY_FIRE_LEVELS as readonly number[]).includes(ff)) out['friendlyFire'] = ff;
    else warn(ctx, 'weapons.friendlyFire', 'recipe.invalidField', describe(ff));
  }
  const allowed = readWeaponIds(ctx, value['allowed'], 'weapons.allowed');
  if (allowed !== undefined) out['allowed'] = allowed;
  // M6 (fase 2): a escada do Gun Game (armas conhecidas, na ordem; repetidas valem: a escada é dela). M10 (revisão):
  // a desconhecida com categoria vira a da categoria (`resolveWeaponId`).
  const ladder = value['ladder'];
  if (ladder !== undefined) {
    const ids: string[] = [];
    if (Array.isArray(ladder)) {
      for (const id of ladder) {
        const local = typeof id === 'string' ? resolveWeaponId(id) : null;
        if (local === null) warn(ctx, 'weapons.ladder', 'content.missingWeapon', describe(id));
        else {
          if (local !== id) warn(ctx, 'weapons.ladder', 'content.missingWeapon', `${String(id)} → ${local}`);
          ids.push(local);
        }
      }
    }
    const { min, max } = RECIPE_RANGES.ladderLength;
    if (ids.length >= min) out['ladder'] = ids.slice(0, max);
    else warn(ctx, 'weapons.ladder', 'recipe.invalidField', describe(ladder));
    if (ids.length > max) warn(ctx, 'weapons.ladder', 'recipe.valueClamped', `${ids.length} → ${max}`);
  }
  return Object.assign(out, unknownFields(value, WEAPON_KEYS));
}

/** M2 (fase 4e): o que a HUD mostra. */
function readHud(ctx: Ctx, value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    warn(ctx, 'hud', 'recipe.invalidField', describe(value));
    return undefined;
  }
  const out: Record<string, unknown> = {};
  for (const key of HUD_KEYS) readFlag(ctx, value, key, 'hud', out);
  return Object.assign(out, unknownFields(value, HUD_KEYS));
}

/** IDs dos bots embutidos no documento (o `bot@1` completo é validado no M2; aqui só a existência do id). */
function embeddedBotIds(doc: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  const list = doc['embeddedBots'];
  if (!Array.isArray(list)) return ids;
  for (const bot of list) {
    if (isPlainObject(bot) && typeof bot['id'] === 'string') ids.add(bot['id']);
  }
  return ids;
}

function readBotRef(ctx: Ctx, value: unknown, path: string, embedded: ReadonlySet<string>): BotRef {
  if (typeof value === 'string') {
    if (value.startsWith('builtin:')) {
      const local = value.slice('builtin:'.length);
      if (isValidContentLocal(local)) {
        const r = resolveContent('bot', local);
        if (r.status === 'known') return `builtin:${r.local}`;
        if (r.status === 'retired') {
          warn(ctx, path, 'content.retired', `${value} → builtin:${r.local}`);
          return `builtin:${r.local}`;
        }
      }
    } else if (value.startsWith('embedded:')) {
      const id = value.slice('embedded:'.length);
      if (id !== '' && embedded.has(id)) return `embedded:${id}`;
    }
  }
  warn(ctx, path, 'content.missingBot', `${describe(value)} → ${FALLBACK_BOT_REF}`);
  return FALLBACK_BOT_REF;
}

interface MutableTeam {
  readonly out: Record<string, unknown>;
  /** Entradas de bot (mutáveis para o corte no teto). */
  readonly bots: Record<string, unknown>[];
  humans: 'all' | number | undefined;
}

function readTeam(
  ctx: Ctx,
  value: unknown,
  i: number,
  limits: RecipeLimits,
  embedded: ReadonlySet<string>,
  seenAll: { value: boolean },
): MutableTeam {
  const path = `teams[${i}]`;
  const out: Record<string, unknown> = {};
  const bots: Record<string, unknown>[] = [];
  if (!isPlainObject(value)) {
    warn(ctx, path, 'recipe.invalidField', describe(value));
    return { out, bots, humans: undefined };
  }
  const name = readText(ctx, value['name'], `${path}.name`, RECIPE_RANGES.teamNameMaxLength);
  if (name !== undefined) out['name'] = name;
  // M9 (fase 2): a vida (inteira) e as armas do time no Sandbox.
  readRange(ctx, value, 'hp', path, RECIPE_RANGES.teamHp, out);
  if (out['hp'] !== undefined) out['hp'] = Math.round(out['hp'] as number);
  const weapons = readWeaponIds(ctx, value['weapons'], `${path}.weapons`);
  if (weapons !== undefined) out['weapons'] = weapons;
  // M10 (fase 8): a cor (inteira; a repetida é trocada em `fixTeamColors`).
  readRange(ctx, value, 'color', path, RECIPE_RANGES.teamColor, out);
  if (out['color'] !== undefined) out['color'] = Math.round(out['color'] as number);

  let humans: 'all' | number | undefined;
  const h = value['humans'];
  if (h === 'all') {
    if (seenAll.value) warn(ctx, `${path}.humans`, 'recipe.duplicateAllHumans');
    else {
      humans = 'all';
      seenAll.value = true;
    }
  } else if (h !== undefined) {
    const n = readNumber(ctx, h, `${path}.humans`);
    if (n !== undefined) {
      const r = Math.round(n);
      if (r > limits.maxLocalHumans) {
        warn(ctx, `${path}.humans`, 'recipe.humansOverPlatformCap', `${r} → ${limits.maxLocalHumans}`);
        humans = limits.maxLocalHumans;
      } else humans = clampWarn(ctx, r, 0, limits.maxLocalHumans, `${path}.humans`);
    }
  }

  const list = value['bots'];
  if (list !== undefined && !Array.isArray(list)) warn(ctx, `${path}.bots`, 'recipe.invalidField', describe(list));
  if (Array.isArray(list)) {
    const max = RECIPE_RANGES.maxBotEntriesPerTeam;
    if (list.length > max) warn(ctx, `${path}.bots`, 'recipe.tooManyBotEntries', `${list.length} → ${max}`);
    for (let j = 0; j < list.length && j < max; j++) {
      const entry: unknown = list[j];
      const bpath = `${path}.bots[${j}]`;
      if (!isPlainObject(entry)) {
        warn(ctx, bpath, 'recipe.invalidField', describe(entry));
        continue;
      }
      const count = readNumber(ctx, entry['count'], `${bpath}.count`);
      if (count === undefined) {
        if (entry['count'] === undefined) warn(ctx, `${bpath}.count`, 'recipe.invalidField', 'ausente');
        continue;
      }
      const slot: Record<string, unknown> = {
        ref: readBotRef(ctx, entry['ref'], `${bpath}.ref`, embedded),
        count: clampWarn(ctx, Math.round(count), 0, ENGINE_MAX_BOTS, `${bpath}.count`),
      };
      bots.push(Object.assign(slot, unknownFields(entry, BOT_KEYS)));
    }
  }
  Object.assign(out, unknownFields(value, TEAM_KEYS));
  return { out, bots, humans };
}

/** Corta humanos numéricos acima do teto, dos últimos times para os primeiros. */
function capHumans(ctx: Ctx, teams: MutableTeam[], max: number): void {
  let total = 0;
  for (const t of teams) if (typeof t.humans === 'number') total += t.humans;
  if (total <= max) return;
  warn(ctx, 'teams', 'recipe.humansOverPlatformCap', `${total} → ${max}`);
  let excess = total - max;
  for (let i = teams.length - 1; i >= 0 && excess > 0; i--) {
    const t = teams[i]!;
    if (typeof t.humans !== 'number' || t.humans === 0) continue;
    const cut = Math.min(t.humans, excess);
    t.humans -= cut;
    excess -= cut;
  }
}

/**
 * Corta bots acima do teto e avisa (regra 19). Corte justo e determinístico, um bot por vez:
 * - do time com mais bots (empate: o último), então "4 vs 40" num teto de 12 vira "3 vs 9";
 * - dentro do time, da entrada que perdeu menos em proporção (empate: a maior, depois a última), então uma mistura
 *   70%/30% continua perto de 70%/30%.
 */
function capBots(ctx: Ctx, teams: MutableTeam[], max: number): void {
  const totals: number[] = [];
  const original: number[][] = [];
  let total = 0;
  for (const t of teams) {
    let sum = 0;
    const counts: number[] = [];
    for (const b of t.bots) {
      const c = b['count'] as number;
      counts.push(c);
      sum += c;
    }
    original.push(counts);
    totals.push(sum);
    total += sum;
  }
  if (total <= max) return;
  warn(ctx, 'teams', 'recipe.botsOverPlatformCap', `${total} → ${max}`);
  for (let excess = total - max; excess > 0; excess--) {
    let ti = -1;
    for (let i = 0; i < teams.length; i++) if (totals[i]! > 0 && (ti < 0 || totals[i]! >= totals[ti]!)) ti = i;
    const bots = teams[ti]!.bots;
    const orig = original[ti]!;
    let ei = -1;
    for (let j = 0; j < bots.length; j++) {
      const c = bots[j]!['count'] as number;
      if (c === 0) continue;
      if (ei < 0) {
        ei = j;
        continue;
      }
      const best = bots[ei]!['count'] as number;
      // Compara c/orig[j] com best/orig[ei] sem divisão (contas inteiras, sem erro de arredondamento).
      const lhs = c * orig[ei]!;
      const rhs = best * orig[j]!;
      if (lhs > rhs || (lhs === rhs && c >= best)) ei = j;
    }
    bots[ei]!['count'] = (bots[ei]!['count'] as number) - 1;
    totals[ti]!--;
  }
}

/**
 * M10 (fase 8): dois times nunca ficam com a mesma cor (a escolhida ou, sem ela, a da posição). Na ordem dos times, o
 * que repete a cor de um anterior fica com a 1ª da paleta que ninguém usa, com aviso. Determinístico.
 */
function fixTeamColors(ctx: Ctx, teams: MutableTeam[]): void {
  // M10 (fase 8, revisão): duas passadas: as escolhidas primeiro (a 1ª fica), depois a cor da posição de quem não
  // escolheu; quem repete pega a primeira livre.
  const chosen = teams.map((t) => t.out['color'] as number | undefined);
  const used: number[] = [];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < teams.length; i++) {
      const pick = chosen[i];
      if ((pass === 0) !== (pick !== undefined)) continue;
      const want = pick ?? i;
      if (!used.includes(want)) {
        used.push(want);
        continue;
      }
      let free = 0;
      while (used.includes(free)) free++;
      warn(ctx, `teams[${i}].color`, 'recipe.duplicateTeamColor', `${want} → ${free}`);
      used.push(free);
      teams[i]!.out['color'] = free;
    }
  }
}

/**
 * Valida, limita aos tetos da plataforma (regra 19) e devolve a receita normalizada (tecnico.md §14.5):
 * - `format` com versão maior é recusado; menor passa pelas migrações;
 * - modo e mapa ausentes recusam; bot e perfil de movimento ausentes caem em fallback com aviso;
 * - números fora da faixa são limitados com aviso; bots e humanos acima do teto são cortados com aviso;
 * - campos desconhecidos são ignorados pela sim e MANTIDOS no resultado (para regravar sem perder dados).
 * Puro e determinístico; não altera o documento de entrada.
 */
export function validateMatchRecipe(input: unknown, limits: RecipeLimits): ValidationResult<MatchRecipe> {
  const migrated = migrateDocument(input, 'preset');
  if (!migrated.ok) return migrated;
  const doc = migrated.value;
  const ctx: Ctx = { errors: [], warnings: [...migrated.warnings] };
  const safeLimits: RecipeLimits = {
    maxBots: Math.max(0, Math.min(ENGINE_MAX_BOTS, Math.floor(limits.maxBots))),
    maxLocalHumans: Math.max(0, Math.min(ENGINE_MAX_LOCAL_HUMANS, Math.floor(limits.maxLocalHumans))),
    maxViewDistanceM: limits.maxViewDistanceM,
  };

  const out: Record<string, unknown> = { format: MATCH_RECIPE_FORMAT };
  const name = readText(ctx, doc['name'], 'name', RECIPE_RANGES.nameMaxLength);
  if (name !== undefined) out['name'] = name;
  out['mode'] = readRequiredContent(ctx, 'mode', doc['mode']);
  out['map'] = readRequiredContent(ctx, 'map', doc['map']);
  out['seed'] = readSeed(ctx, doc['seed']);
  const match = readMatch(ctx, doc['match'], safeLimits);
  if (match !== undefined) out['match'] = match;
  const players = readPlayers(ctx, doc['players']);
  if (players !== undefined) out['players'] = players;
  const weapons = readWeapons(ctx, doc['weapons']);
  // M11 (fase 5, revisão): a escada é do Gun Game (o card joga sobre o FFA; o TDM também aceita). Nos outros modos ela
  // daria uma primária a cada abate (no Royale, uma arma a mais no chão a cada morte, além do pool): sai com aviso.
  if (weapons !== undefined && weapons['ladder'] !== undefined && !LADDER_MODES.includes(String(out['mode']))) {
    warn(ctx, 'weapons.ladder', 'recipe.invalidField', String(out['mode']));
    delete weapons['ladder'];
  }
  if (weapons !== undefined) out['weapons'] = weapons;
  const hud = readHud(ctx, doc['hud']);
  if (hud !== undefined) out['hud'] = hud;
  const zombies = readZombies(ctx, doc['zombies']);
  if (zombies !== undefined) out['zombies'] = zombies;
  const infection = readInfection(ctx, doc['infection']);
  if (infection !== undefined) out['infection'] = infection;
  // M14 (G): o bloco do Gun Game sem a escada (ou fora dos modos dela) não vale nada: sai com aviso.
  const gunGame = readGunGame(ctx, doc['gunGame']);
  if (gunGame !== undefined) {
    if (weapons?.['ladder'] !== undefined) out['gunGame'] = gunGame;
    else warn(ctx, 'gunGame', 'recipe.invalidField', String(out['mode']));
  }
  // M11 (fase 4): as armas no mapa fora dos modos que aceitam (ou com a escada, ou no Infection) saem com aviso.
  if (
    weapons?.['pickups'] === true &&
    !weaponPickupsFit(String(out['mode']), weapons['ladder'] !== undefined, infection !== undefined)
  ) {
    warn(ctx, 'weapons.pickups', 'recipe.invalidField', String(out['mode']));
    delete weapons['pickups'];
  }
  const modifiers = readModifiers(ctx, doc['modifiers']);
  if (modifiers !== undefined) {
    // O "um tiro mata" da regra de arma conta como o modificador nos conflitos.
    const oneShot = (out['weapons'] as { oneShot?: boolean } | undefined)?.oneShot === true;
    out['modifiers'] = oneShot
      ? modifiers.filter((m) => {
          const ok = !modifiersConflict('oneShot', m);
          if (!ok) warn(ctx, 'modifiers', 'recipe.invalidField', m);
          return ok;
        })
      : modifiers;
  }
  const chaos = readChaos(ctx, doc['chaos']);
  if (chaos !== undefined) out['chaos'] = chaos;
  const paintball = readPaintball(ctx, doc['paintball']);
  if (paintball !== undefined) out['paintball'] = paintball;
  for (const [block, key, allowed] of CHOICE_BLOCKS) {
    const v = readChoiceBlock(ctx, doc[block], block, key, allowed);
    if (v === undefined) continue;
    // M9 (fase 2): o bloco do Sandbox fora dele não vale nada: sai com aviso.
    if (block === 'sandbox' && out['mode'] !== 'sandbox') warn(ctx, block, 'recipe.invalidField', String(out['mode']));
    else out[block] = v;
  }

  const teamsIn = doc['teams'];
  if (!Array.isArray(teamsIn) || teamsIn.length === 0) {
    ctx.errors.push(issue('teams', 'recipe.noTeams', describe(teamsIn)));
  } else {
    if (teamsIn.length > RECIPE_RANGES.maxTeams) {
      warn(ctx, 'teams', 'recipe.tooManyTeams', `${teamsIn.length} → ${RECIPE_RANGES.maxTeams}`);
    }
    const embedded = embeddedBotIds(doc);
    const seenAll = { value: false };
    const teams: MutableTeam[] = [];
    for (let i = 0; i < teamsIn.length && i < RECIPE_RANGES.maxTeams; i++) {
      teams.push(readTeam(ctx, teamsIn[i], i, safeLimits, embedded, seenAll));
    }
    capHumans(ctx, teams, safeLimits.maxLocalHumans);
    // M11 (fase 5): o Royale Grande usa o teto de participantes dele (humanos + bots) no lugar do de bots; 0 = o
    // modo não roda neste aparelho. Os humanos "todos" contam 1 (o jogador da tela; na sala, já viram número).
    let botCap = safeLimits.maxBots;
    const grandeCap = limits.maxRoyaleGrandeParticipants;
    if (out['mode'] === 'royale.grande' && grandeCap !== undefined) {
      const cap = Math.max(0, Math.min(ENGINE_MAX_BOTS + ENGINE_MAX_LOCAL_HUMANS, Math.floor(grandeCap)));
      let humans = 0;
      for (const t of teams) humans += t.humans === 'all' ? 1 : (t.humans ?? 0);
      if (cap === 0) ctx.errors.push(issue('mode', 'recipe.modeNotOnPlatform', 'royale.grande'));
      else botCap = Math.min(ENGINE_MAX_BOTS, Math.max(0, cap - humans));
    }
    capBots(ctx, teams, botCap);
    // M10 (fase 8, revisão): a cor do time só vale no Sandbox (nos outros modos, ela fica e é ignorada).
    if (out['mode'] === 'sandbox') fixTeamColors(ctx, teams);
    out['teams'] = teams.map((t) => {
      const team: Record<string, unknown> = {};
      if (t.out['name'] !== undefined) team['name'] = t.out['name'];
      if (t.humans !== undefined) team['humans'] = t.humans;
      team['bots'] = t.bots;
      // Depois dos bots: a vida e as armas do time (M9) e os campos desconhecidos.
      return Object.assign(team, unknownFields(t.out, ['name']));
    });
  }

  // M2 (fase 3a): os bots embutidos passam pelo validador do `bot@1` (avisos com o caminho; o que não é bot cai).
  const embeddedIn = doc['embeddedBots'];
  if (embeddedIn !== undefined) {
    if (!Array.isArray(embeddedIn)) warn(ctx, 'embeddedBots', 'recipe.invalidField', describe(embeddedIn));
    else {
      const bots: BotDocument[] = [];
      embeddedIn.forEach((bot, i) => {
        const r = validateBot(bot);
        if (!r.ok) {
          warn(ctx, `embeddedBots[${i}]`, 'content.missingBot', r.errors[0]?.code);
          return;
        }
        for (const w of r.warnings) ctx.warnings.push({ ...w, path: `embeddedBots[${i}].${w.path}` });
        bots.push(r.value);
      });
      out['embeddedBots'] = bots;
    }
  }
  if (ctx.errors.length > 0) return { ok: false, errors: ctx.errors };
  Object.assign(out, unknownFields(doc, TOP_KEYS));
  return { ok: true, value: out as unknown as MatchRecipe, warnings: ctx.warnings };
}
