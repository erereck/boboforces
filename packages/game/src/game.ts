import {
  BOT_RANGES,
  BUILTIN_BOTS,
  COUCH_PLAYER_KEYS,
  DEBUT_PRESET,
  effectiveQuality,
  GAME_CODENAME,
  GAME_VERSION,
  MATCH_RECIPE_FORMAT,
  guessQuality,
  qualityKnobs,
  recipeLimitsFor,
  selectPlatformProfile,
  stepLevel,
  withPresetLevel,
  type BotDocument,
  type BotLevel,
  type CouchPlayerSettings,
  type MatchRecipe,
  type QualityLevel,
  type SettingsDocument,
  parseLoopManifest,
  validateMatchRecipe,
} from '@boboforces/format';
import type { WorkshopFile } from './workshop-files.ts';
import {
  confirmConventionFor,
  createLocalPlayers,
  createMenuInput,
  createRawInputState,
  PAD_BUTTON,
  type DeviceBinding,
  type MenuConfirmConvention,
  type RawInputState,
} from '@boboforces/input';
import type { Platform, TextInputSession } from '@boboforces/platform-api';
import type { Renderer, ViewDesc } from '@boboforces/render/data';
import { createRng, type Disposable, type Unsubscribe } from '@boboforces/shared';
import {
  createDrawList,
  formatDecimal,
  createLoadingModel,
  createTestScreenModel,
  drawLoadingScreen,
  drawTestScreen,
  drawTitleLogo,
  CUSTOM_ACTION,
  CUSTOM_ROW_PREFIX,
  CUSTOM_SHARE_ROW,
  CUSTOM_TAB_PREFIX,
  COUCH_ACTION,
  couchScreen,
  type CouchSeatView,
  LAB_ACTION,
  LAB_INTRO_ACTION,
  labIntroScreen,
  MODES_ACTION,
  NEWS_ACTION,
  NEWS_ITEMS,
  newsScreen,
  MODES_PREFIX,
  modesScreen,
  type ModesState,
  QUICK_ACTION,
  QUICK_ROWS,
  QUICK_SHORTCUT_PREFIX,
  quickMatchScreen,
  registerStrings,
  MIN_TEXT,
  MIN_TOUCH_TARGET,
  resetDrawList,
  rotateScreen,
  TABBED_ROW_PREFIX,
  TABBED_TAB_PREFIX,
  TITLE_ACTION,
  TITLE_ACTION_TEST_PREFIX,
  t,
  titleScreen,
  titleShowcaseKey,
  titleFits,
  spinTitle,
  testListScreen,
  TEST_LIST_ACTION,
  uiScale,
  type LayoutOptions,
  type MenuNavigation,
  type StringKey,
  type TitleExtraItem,
  type UiAtlasImage,
  type UiFonts,
} from '@boboforces/ui';
import { loadGameAssets } from './assets.ts';
import type { BenchConfig, GameDebugApi, TestItem, TestRunner } from './bench/types.ts';
import type { SceneDriver } from './scene/scene-driver.ts';
import type { EndSeat, LocalSeat } from './scene/seats.ts';
import { createMenuController, followTab, setMenuSoundSink, type UiFrame } from './menu.ts';
import { createMenuEntry } from './menu-entry.ts';
import { createCustomDraft, startButtonHeld } from './menu-memory.ts';
import type { SettingsFlow } from './settings-flow.ts';
import { presetShortcut, presetSummary, rollSurprise } from './presets-ui.ts';
import {
  couchMatchView,
  homeSummary,
  createTitleHome,
  fillLoading,
  homeModeCount,
  HOME_UPDATE,
  HOME_MODE_ROWS,
  HOME_MOSAIC,
  HOME_POOL,
} from './title-home.ts';
import type { ShareFlow } from './share.ts';
import type { WorkshopFlow } from './workshop.ts';
import type { SurpriseFlow } from './surprise.ts';
import { botCardLines, botDisplayName, copyName, isBuiltinBot, newBotId } from './bot-card.ts';
import type * as EditorsModule from './editors.ts';
import type * as OnlineModule from './online-screens.ts';
import type { OnlineRoom, OnlineRooms, OnlineSession } from './online-api.ts';
import { trainingPreset } from './training.ts';
import { playableOn, soloViewMode } from './maps.ts';
import { colorName, teamColorIndex } from './team-colors.ts';
import {
  factoryPresets,
  QUICK_MODES,
  quickFromPreset,
  quickToPreset,
  quickValue,
  stepQuick,
  type QuickMode,
  type QuickSettings,
} from './quick-match.ts';
import { createSaveStore, libraryCapsFor, STORAGE_RECIPE_LIMITS, type SaveStore } from './save-store.ts';
import { addMatch, markNewsSeen, markTipSeen, migratedCount, newsOnBoot } from './stats.ts';
import { skipCappedFrame } from './frame-cap.ts';
import {
  applyAudioSettings,
  loadSoundFiles,
  MENU_MUSIC,
  MENU_MUSIC_ID,
  MENU_SOUNDS,
  playUiSound,
  UI_EDGE_VOLUME,
  UI_EXTRA_SOUNDS,
  UI_JOIN_RATES,
  UI_START_RATE,
  wantsMusic,
} from './sound-bank.ts';
import { createMixer, type MixerStats } from '@boboforces/audio';
import type { OnscreenKeyboard } from './onscreen-keyboard.ts';
import {
  DEFAULT_RENDERER_ROUTES,
  type BatteryReading,
  type RendererFactory,
  type RendererRoutes,
  type Scene,
  type SceneBundle,
  type SceneKind,
  type SceneRequest,
} from './scene-api.ts';

/** Menus não têm mundo: `renderViews` vazio só zera as estatísticas do frame (o F2 mostra o custo da UI). */
const NO_VIEWS: readonly ViewDesc[] = [];
/** Teste do sofá: jogadores locais no máximo (decisão #1: até 4 em tela dividida). */

/** Linha que o `game` grava no log da plataforma no primeiro frame do menu (o portcheck e o Teste Zero procuram). */
export const MENU_READY_MARKER = '[boot] menu-ready';

/** Item extra do título na web (decisão da integração do M1): andar no Construto sem bots. */
export const VITRINE_ITEM_ID = 'vitrine';

/** Ganchos da casca (todos opcionais; o Switch e os testes passam só o que têm). */
export interface GameHooks {
  /** Progresso do carregamento inicial, de 0 a 1 (barra do splash na web). */
  onProgress?(fraction: number): void;
  /** O primeiro frame do título foi desenhado (a web troca o splash pela canvas). */
  onMenuReady?(): void;
  /** Falha que impede o jogo de seguir (asset essencial, erro dentro do frame). O laço para. */
  onError?(error: unknown): void;
  /** Só a web: pedir o pointer lock (o jogo quer o mouse para mirar) e soltar (pausa, menu). */
  requestPointerLock?(): void;
  releasePointerLock?(): void;
  /**
   * M1: o bench terminou; `text` é o relatório (`formatBenchReport`). A web mostra para copiar; o Switch grava no
   * `runtime.log` linha a linha com `[bench] `.
   */
  onBenchReport?(text: string): void;
}

export interface GameDeps {
  readonly platform: Platform;
  /**
   * `null` = sem GPU (portcheck, testes): o jogo roda com o NullRenderer. M1: recebe as rotas do Teste Zero (`routes`;
   * ausente = as do bench pedido na criação ou o padrão); o jogo recria o renderer quando um bench pede outra rota.
   */
  readonly createRenderer: RendererFactory | null;
  /**
   * M9 (fase 0): o renderer que não desenha (`createNullRenderer`, exportado deste pacote), obrigatório com
   * `createRenderer: null` (o Switch sem GPU e os testes passam). A web nunca usa, e assim ele fica fora do menu dela.
   */
  readonly nullRenderer?: () => Renderer;
  readonly hooks?: GameHooks;
  /**
   * M1: começar direto no bench com esta configuração (web: `?bench&…`, lida pela casca com `parseBenchParams`;
   * Switch: `bench.json` no SD). Ausente = título normal.
   */
  readonly bench?: BenchConfig;
  /** M1: avisos da leitura do bench (parâmetro desconhecido, valor limitado); entram em `BenchReport.warnings`. */
  readonly benchWarnings?: readonly string[];
  /** M1: itens extras de teste no título (Switch: presets do bench, Controles, Teclado, Áudio). */
  readonly testItems?: readonly TestItem[];
  /**
   * M4 (fase 1): a LOCAL EDITION (GDD §3.6): sem título, o jogo abre no lobby do sofá, que é a casa (toda volta ao
   * título cai nele, com os mesmos jogadores). Switch: sempre; web: `?edicao=local` no servidor de desenvolvimento.
   */
  readonly localEdition?: boolean;
  /**
   * M4 (fase 2c): os arquivos da pasta `oficina/` do SD (bots e presets feitos no PC), lidos uma vez no boot e
   * importados sem passar por cima do que já existe (`importWorkshopFiles`). Só o Switch passa.
   */
  readonly workshopFiles?: () => readonly WorkshopFile[];
  /** M4 (fase 3): a bateria (Switch); a pausa mostra o nível e a partida avisa uma vez abaixo de 20% sem carregar. */
  readonly battery?: () => BatteryReading | null;
  /**
   * M1: a cena (Construto). Web: `import()` do subcaminho `@boboforces/game/scene` (fora da carga inicial do menu) e o
   * renderer completo; Switch e testes: o módulo direto. Ausente = JOGAR não abre nada (só registra no log).
   */
  readonly loadScene?: () => Promise<SceneBundle>;
  /**
   * M3: as telas de edição (`@boboforces/game/editors`): web por `import()` (fora do menu), Switch e testes direto. O
   * jogo pede logo depois do menu pronto. Ausente = Laboratório, Oficina e Partida personalizada (M9: e os Ajustes)
   * não abrem.
   */
  readonly loadEditors?: () => Promise<Editors>;
  /**
   * M5 (fase 4c): o Online (só a web): as telas (`@boboforces/game/online`) e a sala de verdade (feita com o `net`),
   * pedidas ao abrir o botão Online do título. Ausente = sem o botão (Switch, #1).
   */
  readonly loadOnline?: () => Promise<OnlineBundle>;
  /**
   * M5 (fase 4d): o jogo abriu por um link de sala (o hash `#sala=XXXXX`, que não sai do navegador): no primeiro quadro
   * do título, o Online abre direto no Entrar com o código. Quem lê e valida o código é o pedaço do Online.
   */
  readonly onlineLink?: string;
  /** M8 (fase 1): o hash do link de um código (`#bot=…` ou `#p=…`), lido uma vez na casca; abre a tela de receber. */
  readonly shareLink?: string;
  /** M8 (fase 1): monta o link inteiro de um hash (a casca da web); ausente = sem "Copiar link". */
  readonly shareLinkFor?: (hash: string) => string;
}

/** M3: o módulo das telas de edição (`editors.ts`). */
export type Editors = typeof EditorsModule;

/** M5 (fase 4c): o que a casca web entrega ao abrir o Online. */
export interface OnlineBundle {
  readonly module: typeof OnlineModule;
  readonly rooms: OnlineRooms;
}

/** Alguma tecla, botão do mouse ou do controle ainda apertado. */
function anyInputHeld(raw: Readonly<RawInputState>): boolean {
  if (raw.mouseButtons !== 0) return true;
  for (let k = 0; k < raw.keys.length; k++) if (raw.keys[k] === 1) return true;
  for (const pad of raw.gamepads) {
    if (!pad.connected) continue;
    for (let b = 0; b < pad.buttons.length; b++) if (pad.buttons[b]! >= 0.5) return true;
  }
  return false;
}

export type GameScreen =
  | 'loading'
  | 'title'
  | 'news'
  | 'workshop'
  | 'lab'
  | 'labIntro'
  | 'quick'
  | 'modes'
  | 'more'
  | 'tests'
  | 'custom'
  | 'surprise'
  | 'share'
  | 'couch'
  | 'settings'
  | 'online'
  | 'scene'
  | 'test'
  | 'error';

export interface GameHandle extends Disposable {
  /** Renderer em uso (o real ou o NullRenderer). M1: pode trocar (menu → cena completa; rotas do bench). */
  readonly renderer: Renderer;
  readonly screen: GameScreen;
  /** Partida pausada (só faz sentido na cena). */
  readonly paused: boolean;
  /** A cena está rodando no teclado/mouse: a casca web pede o pointer lock no próximo clique. */
  readonly wantsPointerLock: boolean;
  /** Frames rodados desde o boot. */
  readonly frames: number;
  /** Partida em andamento (testes e F2); `null` fora da cena (e durante o loading dela). */
  readonly match: SceneDriver | null;
  /** Cena em andamento (loading ou partida); `null` fora dela. */
  readonly scene: Scene | null;
  /** M1: gancho de depuração dos prints (`window.__bfDebug.print`): não nulo quando o Construto carregou. */
  readonly debug: GameDebugApi | null;
  /** M2 (fase 4b): o save do jogador (ajustes, estatísticas, presets e bots), lido na criação. */
  readonly save: SaveStore;
  /** M5 (fase 4c): a sala do Online aberta agora (o F2 e o teste das duas abas). */
  readonly onlineRoom: OnlineRoom | null;
  /**
   * M12 (fase 3): um link de código (`#bot=…`, `#p=…`) que chegou com o jogo aberto (a web, no `hashchange`): a tela de
   * receber abre quando o jogador estiver no título (no meio da partida, ao sair dela).
   */
  receiveLink(hash: string): void;
  /** M2 (fase 7b): os contadores do mixer e o estado do contexto (`'none'` sem áudio), para o F2 e os scripts. */
  readonly audio: {
    readonly stats: MixerStats;
    readonly state: string;
    readonly sounds: number;
    /** M2 (fase 7d): a música tocando agora, ou `null`. */
    readonly music: string | null;
  };
}

/** Piso do texto em px reais (arte-ux.md §6.8): TV/Switch na dock, ou 13 px de layout no navegador. */
function minTextFor(platform: Platform): number {
  if (platform.id === 'switch') return MIN_TEXT.tv;
  return MIN_TEXT.phone * Math.max(1, platform.graphics.pixelRatio);
}

/**
 * M12 (fase 3): o card dos Modos que joga a receita (o foco abre nele): os Times, o Todos contra todos e o Bobo Zombies
 * de sempre; o Sandbox é da Personalizada; o resto (as festas, as variantes) mora na Mais modos.
 */
export function modesCardFor(r: MatchRecipe): string {
  if (r.mode === 'zombies') return r.zombies?.variant === undefined ? 'zombies' : 'more';
  if (r.mode === 'sandbox') return 'custom';
  if (r.mode !== 'warfare.tdm' && r.mode !== 'warfare.ffa') return 'more';
  return r.weapons?.ladder !== undefined || r.infection !== undefined || r.chaos !== undefined ? 'more' : r.mode;
}

function routesOf(bench: BenchConfig | null | undefined): RendererRoutes {
  return bench ? { textureMode: bench.textureMode, vertexAttributes: bench.vertexAttributes } : DEFAULT_RENDERER_ROUTES;
}

/**
 * Ponto de entrada das duas cascas: boot (fontes pela `platform.assets`) → título (UI WebGL) → JOGAR (Construto em
 * TDM com bots), Cena-vitrine (web) ou um item de teste (Switch) → a cena carrega por etapas e roda, com pausa e volta
 * ao título. Bench (`GameDeps.bench`) entra na cena depois de um frame do título. O laço é `platform.requestFrame`; o
 * tempo do frame é a diferença entre os timestamps do rAF, limitado a 0,1 s. Com `createRenderer: null` tudo roda
 * igual, só que o NullRenderer não desenha (portcheck, testes).
 */
export function startGame(deps: GameDeps): GameHandle {
  const { platform } = deps;
  const hooks = deps.hooks ?? {};
  // M2 (fase 4b): o save do jogador. O que veio estragado ou de versão antiga vai para o log (e para o relatório).
  const save = createSaveStore(platform.storage, libraryCapsFor(platform.id));
  for (const w of save.loadWarnings) platform.diagnostics.appendLog(`[save] ${w.path}: ${w.code}`);
  // M2 (fase 7b): um mixer só para o jogo inteiro (a interface e a partida tocam nele). Sem áudio na plataforma, ele
  // existe mudo. Os MP3 do banco carregam depois do primeiro frame do título (`startSoundFiles`).
  const mixer = createMixer(platform.audio);
  let soundFiles: Promise<void> | null = null;
  let soundCount = 0;
  // M2 (fase 7c): os volumes dos Ajustes valem na hora (o `step` compara a referência do documento salvo) e os
  // menus tocam pelo mixer.
  let audioApplied: SettingsDocument | null = null;
  /**
   * M2 (fase 8b): a qualidade aplicada na resolução da casca (arte-ux.md §1.12). Muda na hora com os Ajustes; os
   * detritos valem na próxima partida. O bench mede com a resolução que pediu (fica fora).
   */
  let qualityApplied: QualityLevel | null = null;
  function applyQuality(): void {
    if (deps.bench) return;
    const family = platform.features.profileHint;
    const level = effectiveQuality(save.settings.video, family);
    if (level === qualityApplied) return;
    qualityApplied = level;
    const knobs = qualityKnobs(selectPlatformProfile(family, 1), level);
    if (!platform.graphics.setResolution) return;
    platform.graphics.setResolution(knobs.maxPixelRatio, knobs.renderScale);
    log(`[game] qualidade ${level}: dpr até ${knobs.maxPixelRatio}, escala ${knobs.renderScale}`);
  }
  /**
   * M2 (fase 8b): a escolha automática da primeira abertura (tecnico.md §17.2): lê o aparelho uma vez e guarda o nível.
   * Depois que o jogador escolhe a qualidade, não roda mais.
   */
  function pickAutoQuality(): void {
    const video = save.settings.video;
    if (deps.bench || video.quality !== 'auto' || video.autoQuality !== 'none') return;
    platform.diagnostics.collectReport().then(
      (report) => {
        if (disposed || save.settings.video.autoQuality !== 'none') return;
        const level = guessQuality({
          family: platform.features.profileHint,
          gpu: report.gpu,
          cores: Number(report.extra['cores']) || 0,
          memoryGb: Number(report.extra['deviceMemoryGb']) || 0,
        });
        save.setSettings({ ...save.settings, video: { ...save.settings.video, autoQuality: level } });
        log(`[game] qualidade automática: ${level} (gpu "${report.gpu}")`);
      },
      (error: unknown) => log(`[game] qualidade automática: sem leitura do aparelho (${String(error)})`),
    );
  }
  // M12 (fase 3): a borda do D-pad toca o som de erro, baixinho.
  setMenuSoundSink((sound) =>
    sound === 'edge'
      ? playUiSound(mixer, UI_EXTRA_SOUNDS.error, UI_EDGE_VOLUME)
      : playUiSound(mixer, MENU_SOUNDS[sound]),
  );
  function startSoundFiles(): Promise<void> {
    soundFiles ??= loadSoundFiles(mixer, platform.assets, (id, error) =>
      platform.diagnostics.appendLog(`[audio] ${id}: ${error instanceof Error ? error.message : String(error)}`),
    ).then(
      (n) => {
        soundCount += n;
        if (n > 0) platform.diagnostics.appendLog(`[audio] ${n} sons do banco prontos`);
        loadMenuMusic();
      },
      () => {},
    );
    return soundFiles;
  }
  /**
   * M2 (fase 7d): a faixa do menu, sob demanda, depois dos efeitos: o manifesto `loop@1` diz onde o loop começa no
   * áudio decodificado (o atraso do MP3) e quanto dura; o mixer recorta e a música fecha o loop no compasso.
   */
  function loadMenuMusic(): void {
    const base = MENU_MUSIC;
    if (base === null || !mixer.available || mixer.has(MENU_MUSIC_ID)) return;
    platform.assets
      .loadText(`${base}.json`)
      .then(async (text) => {
        const loop = parseLoopManifest(JSON.parse(text));
        await mixer.decode(MENU_MUSIC_ID, await platform.assets.loadBytes(`${base}.mp3`));
        if (!mixer.crop(MENU_MUSIC_ID, loop.loopStartS, loop.loopS)) throw new Error('o loop não cabe no MP3');
        return loop;
      })
      .then(
        (loop) => platform.diagnostics.appendLog(`[audio] música do menu pronta (loop de ${loop.loopS.toFixed(1)} s)`),
        (error: unknown) =>
          platform.diagnostics.appendLog(`[audio] música: ${error instanceof Error ? error.message : String(error)}`),
      );
  }
  /** 1x por frame: a música do menu segue a tela (menus e resultado) e o Ajuste "Música na partida". */
  function updateMusic(): void {
    if (screen === 'scene' && scene?.ownsMusic === true) return;
    if (!mixer.has(MENU_MUSIC_ID)) return;
    const want = wantsMusic(screen === 'scene', scene?.wantsMusic ?? false, save.settings.audio.musicInMatch);
    if (want && mixer.music !== MENU_MUSIC_ID) mixer.playMusic(MENU_MUSIC_ID);
    else if (!want && mixer.music !== null) mixer.stopMusic();
  }
  function firstRenderer(): Renderer {
    if (deps.createRenderer) return deps.createRenderer(platform.graphics, routesOf(deps.bench));
    if (!deps.nullRenderer) throw new Error('startGame: createRenderer null pede o nullRenderer (createNullRenderer)');
    return deps.nullRenderer();
  }
  let renderer: Renderer = firstRenderer();
  /** Fábrica do renderer completo, quando a casca entrega outra junto com a cena (web). */
  let sceneFactory: RendererFactory | null = deps.createRenderer;
  let sceneRendererReady = false;
  const convention: MenuConfirmConvention = confirmConventionFor(platform.id);
  const raw = createRawInputState();
  const menuInput = createMenuInput(convention);
  const list = createDrawList(4096);
  const titleMenu = createMenuController();
  const testItems = deps.testItems ?? [];
  const localEdition = deps.localEdition === true;
  const extraItems: TitleExtraItem[] = [
    // M5 (fase 4c): no celular com o Online, a Cena-vitrine sai do título (a 4ª fileira de botões de toque não cabe).
    ...(platform.id === 'web' && deps.loadScene && !(deps.loadOnline && platform.features.profileHint === 'mobile')
      ? [{ id: VITRINE_ITEM_ID, labelKey: 'title.vitrine' as const }]
      : []),
    ...testItems.map((item) => ({ id: item.id, labelKey: item.labelKey })),
  ];
  // Refino R3b (#79): a tela dos itens de teste (antes, à direita do título).
  const testsMenu = createMenuController();
  testsMenu.setRoot(testListScreen.build({ items: extraItems }));
  /**
   * M2 (fase 4c): o que o JOGAR joga: o último preset (o save guarda os 5 últimos) ou, na primeira vez, a partida de
   * estreia (gameplay.md §2.5).
   */
  /** M11 (fase 5, revisão): o aparelho roda a receita (o Royale Grande só no PC; `playableOn`). */
  const playableHere = (r: MatchRecipe): boolean => playableOn(r, platform.features.profileHint);
  /** M11 (fase 5, revisão): o aviso no lugar do resumo do JOGAR ("Este modo só roda no PC."), até a próxima partida. */
  let titleNote = '';
  // M11 (fase 5, revisão): o recente que este aparelho não roda (o Grande de um backup do PC) fica para trás.
  const currentPreset = (): MatchRecipe => save.presets.recent.find(playableHere) ?? DEBUT_PRESET;
  /** O preset da partida em andamento (para De novo, Mais fácil, Mais difícil, Mudar regras e Salvar preset). */
  let playingPreset: MatchRecipe | null = null;
  /** M7 (fase 9): a última partida pedida foi um Aquário (o "De novo" repete assim) e o liga/desliga do Mais modos. */
  let lastSpectate = false;
  let moreWatch = false;
  /** M8 (fase 3): o Surpreenda-me completo (a tela mora no pedaço dos editores). O sorteio simples fica para a sala. */
  let surpriseFlow: SurpriseFlow | null = null;
  const surpriseRng = createRng(Math.floor(platform.now()) >>> 0);
  /**
   * M12 (fase 3): toda tecla responde: uma tela pedida está chegando (o pedaço dos editores ou do Online). O título e
   * os Modos dizem "Abrindo…" até ela abrir (`syncOpening`, 1x por frame).
   */
  let openingShown = false;
  /**
   * M13 (D): a casa: as últimas partidas que o aparelho roda (até 5; sem nenhuma, a de estreia), a do JOGAR (o ◀ ▶), o
   * foco que a vitrine segue e o giro do SURPREENDA-ME (`title-home.ts`).
   */
  const home = createTitleHome();
  let titleShowKey = '';
  const titleRecents = (): readonly MatchRecipe[] => home.recents(save.presets.recent, playableHere, DEBUT_PRESET).list;
  function refreshTitle(): void {
    const recents = home.recents(save.presets.recent, playableHere, DEBUT_PRESET);
    if (home.index >= recents.list.length) home.index = 0;
    const state = {
      version: GAME_VERSION,
      codename: GAME_CODENAME,
      canExit: platform.features.canExit,
      recent: recents.views,
      recentIndex: home.index,
      debut: recents.debut,
      compact: home.compact,
      focus: home.focus,
      mosaic: HOME_MOSAIC,
      pool: HOME_POOL,
      spin: home.spin,
      modeCount: homeModeCount(platform.features.profileHint === 'pc'),
      modeRows: HOME_MODE_ROWS,
      ...(titleNote !== '' ? { note: titleNote } : {}),
      ...(openingShown ? { opening: true } : {}),
      // M13 (D, AN4): o TESTES sai da casa da web (a Cena-vitrine vai para Ajustes › Sobre, `TITLE_ACTION.vitrine`);
      // fica só com os itens da casca (a prévia do título do Switch).
      ...(testItems.length > 0 ? { extraItems } : {}),
      ...(deps.loadOnline ? { online: true } : {}),
    };
    titleShowKey = titleShowcaseKey(state);
    titleMenu.setRoot(titleScreen.build(state));
  }
  refreshTitle();
  // M2 (fase 6c): o Meu Bobo entre o Laboratório e os Ajustes (GDD §2.2).

  // M2 (fase 5a): a Oficina (a entrada do Laboratório). M8 (fase 2): a tela inteira mora no pedaço dos editores
  // (`workshop.ts`, com os esquadrões); aqui só abre, volta e leva ao Laboratório.
  const botRng = createRng((Math.floor(platform.now()) ^ 0x5bd1e995) >>> 0);
  const factoryBots = Object.values(BUILTIN_BOTS);
  let workshopFlow: WorkshopFlow | null = null;
  /** M8 (fase 1): a tela de compartilhar (do pedaço dos editores) e a tela para onde ela volta. */
  let shareFlow: ShareFlow | null = null;
  let shareReturn: GameScreen = 'title';
  /** M8 (fase 1, revisão): o link da carga, esperando o jogador estar no título (aberto, vira `undefined`). */
  let pendingShareLink = deps.shareLink;
  /** M13 (Q2): um link de sala que chegou com o jogo aberto (abre quando o jogador estiver no título ou no Online). */
  let pendingRoomLink: string | undefined;
  function openShare(from: GameScreen, open: (flow: ShareFlow) => void): void {
    withEditors(() => {
      // O pedaço chegou depois: só abre se o jogador ainda está onde pediu.
      if (screen !== from) return;
      shareReturn = from;
      open(getShareFlow());
      screen = 'share';
    });
  }
  function getShareFlow(): ShareFlow {
    shareFlow ??= editors!.createShareFlow({
      platform,
      save,
      limits: recipeLimitsFor(selectPlatformProfile(platform.features.profileHint, 1)),
      linkFor: deps.shareLinkFor ?? null,
      rng: botRng,
      factoryBots,
      play: (preset) => (preset.mode === 'training' ? playTraining(preset) : playPreset(preset)),
    });
    return shareFlow;
  }
  /** Abre a Oficina (no bot ou esquadrão `select`, com o aviso `note`). */
  function openWorkshop(select: string | null = null, note = ''): void {
    withEditors(() => {
      workshopFlow ??= editors!.createWorkshopFlow({
        platform,
        save,
        rng: botRng,
        factoryBots,
        share: getShareFlow,
        usesGamepad: () => menuInput.lastDevice === 'gamepad',
      });
      workshopFlow.open(select, note);
      screen = 'workshop';
    });
  }

  // M2 (fase 5b): o Laboratório, o editor de um bot por vez.
  const labMenu = createMenuController();
  let labDoc: BotDocument = factoryBots[0]!;
  let labTab = 0;
  let labNote = '';
  /** Mudou algo desde que abriu (Voltar pede confirmação); `labDiscard` = já pediu. */
  let labDirty = false;
  let labDiscard = false;
  /** Digitando o nome (o menu não anda) e, depois, esperando soltar tudo (o Enter não reabre a digitação). */
  let labTyping: TextInputSession | null = null;
  /** M4 (fase 4d): o teclado do jogo aberto sobre o Laboratório. */
  let labKeyboard: OnscreenKeyboard | null = null;
  let labTypingFrom = '';
  /** M4 (fase 4d): se havia mudança antes de digitar (cancelar volta a isso, e não pede confirmação à toa). */
  let labTypingDirty = false;
  let labHold = false;
  /** Testando o bot no Bobo Training (a volta da cena cai no Laboratório). */
  let labTesting = false;
  /** M2 (fase 6c): a cena aberta é o Meu Bobo (o Voltar dela leva ao menu principal). */
  let wardrobeOpen = false;
  const allBotNames = (): Set<string> => new Set([...save.bots, ...factoryBots].map(botDisplayName));
  function rebuildLab(): void {
    labMenu.setRoot(
      editors!.labScreen.build({
        tabs: editors!.LAB_TABS.map((id) => editors!.LAB_TAB_LABELS[id]),
        tab: labTab,
        // M4 (fase 4d): sempre dá para digitar (sem teclado do sistema, o teclado do jogo).
        rows: editors!.labRows(editors!.LAB_TABS[labTab]!, labDoc),
        summary: editors!.labSummary(labDoc),
        note: labNote,
      }),
    );
  }
  /** De fábrica: edita uma cópia nova (o original fica); dos seus: o próprio (salvar substitui). */
  function openLab(bot: BotDocument): void {
    if (isBuiltinBot(bot)) {
      const ids = new Set([...save.bots.map((b) => b.id), ...factoryBots.map((b) => b.id)]);
      labDoc = { ...bot, id: newBotId(botRng, ids), name: copyName(botDisplayName(bot), allBotNames()) };
    } else labDoc = bot;
    labTab = 0;
    labNote = '';
    labDirty = false;
    labDiscard = false;
    labMenu.focus(null);
    rebuildLab();
    screen = 'lab';
  }
  function closeLab(select: string | null = null, note = ''): void {
    endTyping();
    openWorkshop(select, note);
  }
  function endTyping(): void {
    labTyping?.close();
    labTyping = null;
    labKeyboard = null;
    labHold = true;
  }
  function startTyping(): void {
    if (labTyping !== null || labKeyboard !== null) return;
    labTypingFrom = labDoc.name;
    labTypingDirty = labDirty;
    // M4 (fase 4d): o teclado do jogo quando não há o do sistema, quando ele não abre, ou digitando com o controle na
    // web (o do Switch é o próprio swkbd).
    const own = !platform.textInput.available || (menuInput.lastDevice === 'gamepad' && platform.id !== 'switch');
    if (own) {
      openOwnKeyboard();
      return;
    }
    const done = (name: string): void => {
      labDoc = { ...labDoc, name: name.trim() || labTypingFrom };
      labNote = '';
      endTyping();
      rebuildLab();
    };
    labTyping = platform.textInput.open(
      { initial: labDoc.name, maxLength: BOT_RANGES.nameMaxLength, kind: 'name' },
      {
        onChange: (value) => {
          labDoc = { ...labDoc, name: editors!.cleanBotName(value) };
          labDirty = true;
          rebuildLab();
        },
        onSubmit: (value) => done(editors!.cleanBotName(value)),
        onCancel: () => {
          done(labTypingFrom);
          labDirty = labTypingDirty;
        },
      },
    );
    if (labTyping !== null) labNote = t('lab.typing');
    else openOwnKeyboard();
  }
  function openOwnKeyboard(): void {
    labHold = true;
    labKeyboard = editors!.createOnscreenKeyboard({
      title: t('lab.keyboardTitle'),
      initial: labDoc.name,
      maxLength: BOT_RANGES.nameMaxLength,
      clean: editors!.cleanBotName,
      onChange: (value) => {
        labDoc = { ...labDoc, name: value };
        labDirty = true;
      },
    });
  }
  function labAction(nav: MenuNavigation): void {
    const a = nav.activated;
    if (nav.tab !== 0) {
      labTab = (labTab + nav.tab + editors!.LAB_TABS.length) % editors!.LAB_TABS.length;
      followTab(labMenu, labTab);
      labNote = '';
    } else if (nav.back || a === LAB_ACTION.back) {
      if (labDirty && !labDiscard) {
        labDiscard = true;
        labNote = t('lab.discardAsk');
      } else {
        closeLab();
        return;
      }
    } else if (a === LAB_ACTION.test) {
      // O bot vai embutido no treino (sem salvar), junto dos alvos; na volta, o editor continua de onde estava.
      labTesting = true;
      playTraining(trainingPreset([{ ref: `embedded:${labDoc.id}`, count: 1 }], [labDoc]));
      return;
    } else if (a === LAB_ACTION.save) {
      if (save.saveBot(labDoc)) {
        closeLab(labDoc.id, t('lab.saved', { name: labDoc.name }));
        return;
      }
      labNote = t('workshop.full', { n: save.bots.length });
    } else if (a !== null && a.startsWith(TABBED_TAB_PREFIX)) {
      labTab = Number(a.slice(TABBED_TAB_PREFIX.length));
      labNote = '';
    } else if (a !== null && a.startsWith(TABBED_ROW_PREFIX)) {
      const id = a.slice(TABBED_ROW_PREFIX.length);
      const tab = editors!.LAB_TABS[labTab]!;
      labNote = '';
      labDiscard = false;
      if (tab === 'name' && id === 'roll') {
        labDoc = { ...labDoc, name: editors!.rollBotName(botRng, allBotNames()) };
        labDirty = true;
      } else if (tab === 'name' && id === 'name') startTyping();
      else {
        const next = editors!.stepLab(tab, labDoc, id, nav.delta);
        if (next !== labDoc) {
          labDoc = next;
          labDirty = true;
        }
      }
    }
    rebuildLab();
  }

  // M2 (fase 4h): o aviso "Gire o celular" (celular em retrato).
  const rotateMenu = createMenuController();
  rotateMenu.setRoot(rotateScreen.build(null));

  // M2 (fase 4g): Novidades: uma vez depois de atualizar (no boot, antes do título) e sempre pelo menu principal.
  const newsMenu = createMenuController();
  let newsReturn: 'title' | 'settings' = 'title';
  /** Documentos do save que vieram de um formato antigo neste boot (a Novidades avisa em 1 linha). */
  const migrated = migratedCount(save.loadWarnings);
  function openNews(back: 'title' | 'settings'): void {
    newsReturn = back;
    newsMenu.setRoot(
      newsScreen.build({
        version: GAME_VERSION,
        codename: GAME_CODENAME,
        items: NEWS_ITEMS,
        migrated: migrated > 0 ? t('news.migrated', { n: migrated }) : '',
      }),
    );
    save.setStats(markNewsSeen(save.stats, GAME_VERSION));
    screen = 'news';
  }

  // M2 (fase 4d): Partida Rápida e Modos.
  const quickMenu = createMenuController();
  const modesMenu = createMenuController();
  const moreMenu = createMenuController();
  const MODES_STATE: ModesState = {
    modes: [
      ...QUICK_MODES.map((id) => ({
        id,
        nameKey: id === 'warfare.tdm' ? ('mode.name.warfare.tdm' as const) : ('mode.name.warfare.ffa' as const),
        descKey: id === 'warfare.tdm' ? ('mode.desc.warfare.tdm' as const) : ('mode.desc.warfare.ffa' as const),
      })),
      // M3 (fase 2d): o Bobo Zombies começa direto (fase 5a: na Base Abandonada).
      { id: 'zombies', nameKey: 'mode.name.zombies' as const, descKey: 'mode.desc.zombies' as const },
      // M6 (fase 0): o Bobo Training foi para a página "Mais modos", com os modos novos (fora do menu).
      { id: 'more', nameKey: 'mode.name.more' as const, descKey: 'mode.desc.more' as const },
      // Refino R3b (#79): o Surpreenda-me e a Partida personalizada (com a última partida) moram aqui agora.
      { id: 'surprise', nameKey: 'title.surprise' as const, descKey: 'mode.desc.surprise' as const },
      { id: 'custom', nameKey: 'mode.name.custom' as const, descKey: 'mode.desc.custom' as const },
    ],
  };
  /**
   * M12 (fase 3): os Modos com o "Abrindo…" na linha do título enquanto o pedaço dos editores chega (só ele: o Online
   * é do título).
   */
  let modesOpeningShown = false;
  function rebuildModes(): void {
    modesMenu.setRoot(modesScreen.build(modesOpeningShown ? { ...MODES_STATE, note: t('menu.opening') } : MODES_STATE));
  }
  rebuildModes();
  /**
   * M12 (fase 3): na 1ª vez da sessão, os Modos e a Mais modos abrem com o foco no card da última partida (depois, o
   * controlador lembra o último foco).
   */
  let modesOpened = false;
  let moreOpened = false;
  function openModes(): void {
    if (!modesOpened) {
      modesOpened = true;
      modesMenu.focus(MODES_PREFIX + modesCardFor(currentPreset()));
    }
    screen = 'modes';
  }
  /** A Mais modos, com a linha de ajuda do card com o foco (refeita quando o foco anda). */
  let moreFocus: string | null = null;
  function rebuildMore(): void {
    moreFocus = moreMenu.focusedId;
    const pc = platform.features.profileHint === 'pc';
    moreMenu.setRoot(editors!.moreModesRoot(moreWatch, pc, moreFocus, platform.features.touch));
  }
  /**
   * M12 (fase 3): o rascunho da Personalizada aberta pelos Modos e a aba dele (na sessão; `menu-memory.ts`): o Voltar
   * guarda só se a receita ou a aba mudaram; qualquer partida começada limpa (`requestScene`).
   */
  const customDraft = createCustomDraft();
  /**
   * M3 (fase 2d): o Bobo Zombies dos Modos: a Curta (10 ondas), só os humanos contra as ondas. Fase 5a: na Base
   * Abandonada, à noite (o Posto Avançado e o Construto continuam nos recentes).
   */
  const ZOMBIES_PRESET: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'zombies',
    map: 'base',
    seed: 0,
    match: { timeLimitS: 0, scoreLimit: 0 },
    teams: [{ humans: 'all', bots: [] }],
  };
  /** Teto de bots do aparelho com 1 jogador local (a Partida Rápida não deixa passar). */
  const maxBots = selectPlatformProfile(platform.features.profileHint, 1).maxBots;
  let quick: QuickSettings = quickFromPreset(DEBUT_PRESET, maxBots);
  /** Os atalhos na tela, por grupo, para achar o preset do botão apertado. */
  const quickGroups = new Map<string, readonly MatchRecipe[]>();
  function rebuildQuick(): void {
    // M11 (fase 5, revisão): só o que este aparelho roda (o Royale Grande de um backup do PC some no celular).
    const favorites = save.presets.favorites
      .map((name) => save.presets.saved.find((p) => p.name === name))
      .filter((p): p is MatchRecipe => p !== undefined && playableHere(p));
    const groups = [
      { id: 'recent', titleKey: 'quick.recent' as const, presets: save.presets.recent.filter(playableHere) },
      { id: 'favorites', titleKey: 'quick.favorites' as const, presets: favorites },
      { id: 'factory', titleKey: 'quick.factory' as const, presets: factoryPresets() },
    ];
    quickGroups.clear();
    for (const g of groups) quickGroups.set(g.id, g.presets);
    quickMenu.setRoot(
      quickMatchScreen.build({
        values: QUICK_ROWS.map((row) => quickValue(quick, row)),
        groups: groups.map((g) => ({ id: g.id, titleKey: g.titleKey, items: g.presets.map(presetShortcut) })),
      }),
    );
  }
  // M2 (fase 4e): Partida personalizada.
  const customMenu = createMenuController();
  let customRecipe: MatchRecipe = DEBUT_PRESET;
  let customTab = 0;
  let customNote = '';
  let customReturn: GameScreen = 'quick';
  /** M5 (fase 4c): aberta pela sala do Online: o Começar devolve a receita para a sala (`null` = Voltar). */
  let customDone: ((recipe: MatchRecipe | null) => void) | null = null;
  // M2 (fase 5b): os bots da Oficina entram na escolha do bot de cada time (lidos na hora: a Oficina muda).
  const customLimits = {
    maxBots,
    maxViewM: selectPlatformProfile(platform.features.profileHint, 1).maxViewDistanceM,
    get savedBots(): readonly BotDocument[] {
      return save.bots;
    },
    get squads() {
      return save.squads;
    },
  };
  /** Refino R4c: o foco com que a Partida personalizada foi montada (a frase de ajuda é dele). */
  let customHelpFocus: string | null = null;
  /** M9 (fase 3): digitando o nome de um time do Sandbox (o teclado mora no pedaço dos editores). */
  let customTyping: EditorsModule.NameEntry | null = null;
  function rebuildCustom(): void {
    const ed = editors!;
    customHelpFocus = customMenu.focusedId;
    // M3 (fase 6b): o Bobo Zombies tem outras abas; trocar o modo pode deixar a aba atual fora da lista.
    const tabs = ed.customTabs(customRecipe);
    customTab = Math.min(customTab, tabs.length - 1);
    const tab = tabs[customTab]!;
    customMenu.setRoot(
      ed.customMatchScreen.build({
        tabs: tabs.map((id) => ed.CUSTOM_TAB_LABELS[id]),
        tab: customTab,
        rows: ed.customRowViews(tab, customRecipe, customLimits),
        // M9 (fase 3): no Sandbox, o preset é um Cenário.
        scenario: customRecipe.mode === 'sandbox',
        summary: presetSummary(customRecipe),
        note: customNote,
        help: ed.customHelp(tabs, customHelpFocus),
        ...(customDone !== null ? { forRoom: true } : { share: customTab === 0 && ed.shareAvailable(platform).copy }),
      }),
    );
  }
  function openCustom(
    recipe: MatchRecipe,
    back: GameScreen,
    done: ((recipe: MatchRecipe | null) => void) | null = null,
    tab = 0,
  ): void {
    const from = screen;
    withEditors(() => {
      // M5 (fase 4c): o pedaço dos editores chegou depois de o host já ter começado a partida: não abre por cima dela.
      // M12 (fase 3, revisão): vale para todo caminho (os Modos, a Partida Rápida): só abre com o jogador onde pediu.
      if (screen !== from) return;
      customDone = done;
      customRecipe = recipe;
      customTab = tab;
      customDraft.opened(recipe, tab);
      customNote = '';
      customReturn = back;
      rebuildCustom();
      customMenu.focus('start');
      screen = 'custom';
    });
  }

  // --- M5 (fase 4c): o Online chega à parte (`GameDeps.loadOnline`), ao abrir o botão do título ---
  let onlineFlow: OnlineModule.OnlineFlow | null = null;
  let onlineLoading = false;
  /** A partida em andamento é online (a volta é para a sala). */
  let playingOnline = false;
  const onlineRng = createRng((Math.floor(platform.now()) ^ 0x0b0b0) >>> 0);
  /** O link da sala esperando o pedaço do Online chegar. */
  let onlineLink: string | undefined;
  function openOnline(link?: string): void {
    if (link !== undefined) onlineLink = link;
    if (onlineFlow !== null) {
      const pending = onlineLink;
      onlineLink = undefined;
      onlineFlow.open(pending);
      screen = 'online';
      return;
    }
    // M12 (fase 3): carregando, o título já diz "Abrindo…" (o aperto a mais não pede de novo).
    if (onlineLoading || !deps.loadOnline) return;
    onlineLoading = true;
    if (titleNote !== '') {
      titleNote = '';
      refreshTitle();
    }
    deps.loadOnline().then(
      (bundle) => {
        onlineLoading = false;
        if (disposed) return;
        onlineFlow = bundle.module.createOnlineFlow({
          platform,
          rooms: bundle.rooms,
          log,
          // M11 (fase 5, revisão): o `currentPreset` já pula o que o aparelho não roda (o Grande no celular).
          initialRecipe: () => (currentPreset().mode === 'training' ? DEBUT_PRESET : currentPreset()),
          summary: presetSummary,
          pickMatch: (recipe, done) => openCustom(recipe, 'online', done),
          surprise: () => rollSurprise(surpriseRng),
          play: (recipe, seed, session) => requestScene('play', null, recipe, false, { session, seed }),
          exit: () => {
            screen = 'title';
            refreshTitle();
            titleMenu.focus(TITLE_ACTION.online);
          },
          checkRecipe: (recipe) => {
            const r = validateMatchRecipe(recipe, STORAGE_RECIPE_LIMITS);
            return r.ok ? r.value : null;
          },
          seed: () => onlineRng.nextU32(),
          lastDevice: () => menuInput.lastDevice,
          createKeyboard: (options) => editors?.createOnscreenKeyboard(options) ?? null,
          // M13 (Q2): quem entra na sala soa no tom do lugar dele (como no sofá); quem sai, o voltar.
          sound: (kind, slot) => {
            if (kind === 'join') playUiSound(mixer, UI_EXTRA_SOUNDS.join, 1, UI_JOIN_RATES[slot] ?? 1);
            else playUiSound(mixer, MENU_SOUNDS.back);
          },
        });
        // Só abre se o jogador ainda está no título (pode ter ido a outra tela enquanto o pedaço chegava).
        if (screen === 'title') openOnline();
      },
      (error: unknown) => {
        onlineLoading = false;
        // Sem rede (o pedaço não veio): o jogo segue; o botão tenta de novo no próximo aperto. M12 (fase 3): o título
        // avisa ("Sem conexão: tente de novo.", com o som de erro), até a próxima partida ou o próximo aperto.
        log(`[online] não carregou: ${error instanceof Error ? error.message : String(error)}`);
        if (disposed) return;
        titleNote = t('title.noConnection');
        playUiSound(mixer, UI_EXTRA_SOUNDS.error);
        refreshTitle();
      },
    );
  }

  // --- M3: as telas de edição chegam à parte (`GameDeps.loadEditors`) ---
  let editors: Editors | null = null;
  let editorsPromise: Promise<void> | null = null;
  /** O que ficou esperando o módulo (abrir a tela pedida); roda no primeiro frame depois que ele chega. */
  let editorsAfter: (() => void) | null = null;
  function loadEditors(): void {
    if (editorsPromise !== null || !deps.loadEditors) return;
    editorsPromise = deps.loadEditors().then(
      (m) => {
        // M6 (fase 1): os textos do pedaço (a tabela extra), registrados aqui: a chamada no topo dele some no build.
        registerStrings(m.EXTRA_STRINGS);
        editors = m;
        // M9 (fase 3): o resumo do JOGAR pode usar a tabela extra (o modo do Sandbox): refaz com ela. M13 (D, revisão):
        // o lobby do Switch também (o nome e o resumo do painel da partida).
        refreshTitle();
        couchSig = -1;
        // M4 (fase 2c): bots e presets da pasta `oficina/` do cartão, uma vez (o importador mora no pedaço das telas
        // de edição, fora do menu da web; o Switch carrega esse pedaço logo no boot). O que não entra vai ao registro.
        if (deps.workshopFiles) {
          const limits = recipeLimitsFor(selectPlatformProfile(platform.features.profileHint, 1));
          const got = m.importWorkshopFiles(deps.workshopFiles(), save, limits);
          for (const line of got.lines) platform.diagnostics.appendLog(`[save] ${line}`);
          if (got.bots + got.presets > 0) {
            platform.diagnostics.appendLog(`[save] oficina: ${got.bots} bot(s) e ${got.presets} preset(s) novos`);
          }
        }
      },
      (error: unknown) => fail(error),
    );
  }
  /** Roda agora, se as telas de edição já chegaram; senão pede e roda quando chegarem. */
  function withEditors(then: () => void): void {
    if (editors !== null) {
      then();
      return;
    }
    if (!deps.loadEditors) {
      log('[game] telas de edição indisponíveis nesta casca (sem loadEditors)');
      return;
    }
    editorsAfter = then;
    loadEditors();
  }
  /** Salva o preset com nome do gerador ("Times 4×4 De boa"; repetido, " 2"); devolve o aviso para a tela. */
  function saveCustomPreset(recipe: MatchRecipe): string {
    const short = presetShortcut({ ...recipe, name: '' }).label;
    // M9 (fase 3): o preset do Sandbox é um Cenário ("Cenário 3×3×2").
    const scenario = recipe.mode === 'sandbox';
    const base = `${t(scenario ? 'custom.scenario' : (`mode.short.${recipe.mode}` as StringKey))} ${short}`;
    const name = editors!.presetName(base, (n) => save.presets.saved.some((p) => p.name === n));
    const ok = save.savePreset({ ...recipe, name, seed: 0 });
    return ok ? t(scenario ? 'custom.savedScenario' : 'custom.saved', { name }) : t('custom.full');
  }

  /** Abre a Partida Rápida como o último preset estava (com o modo pedido, se veio dos Modos). */
  function openQuick(mode: QuickMode | null): void {
    quick = quickFromPreset(currentPreset(), maxBots);
    if (mode !== null && mode !== quick.mode) quick = stepQuick(quick, 'mode', 1, maxBots);
    rebuildQuick();
    quickMenu.focus('start');
    screen = 'quick';
  }
  // M2 (fase 4f): Ajustes. M9 (fase 0): a tela inteira mora no pedaço dos editores (`settings-flow.ts`, como a Oficina);
  // aqui só abre, desenha e segue o que ela pede. Na web o pedaço já veio logo depois do título; se ainda não chegou,
  // abre quando chegar (com o jogador ainda na tela de onde pediu).
  let settingsFlow: SettingsFlow | null = null;
  function openSettings(): void {
    const from = screen;
    withEditors(() => {
      if (screen !== from) return;
      settingsFlow ??= editors!.createSettingsFlow({
        platform,
        save,
        renderer: () => renderer,
        log,
        imported: refreshTitle,
      });
      settingsFlow.open(menuInput.lastDevice);
      screen = 'settings';
    });
  }
  /** M12 (fase 3, revisão): de onde o Surpreenda-me abriu (os Modos ou o lobby do Switch): o voltar leva para lá. */
  let surpriseReturn: GameScreen = 'modes';
  function openSurprise(): void {
    const from = screen;
    withEditors(() => {
      if (screen !== from) return;
      surpriseFlow ??= editors!.createSurpriseFlow({ platform, rng: surpriseRng });
      surpriseFlow.open();
      surpriseReturn = from;
      screen = 'surprise';
    });
  }

  let screen: GameScreen = 'loading';
  let fonts: UiFonts | null = null;
  let uiAtlas: UiAtlasImage | null = null;
  let scene: Scene | null = null;
  /** Cena pedida esperando o `loadScene` (web: o chunk da cena chegando). */
  let pendingScene: SceneRequest | null = null;
  /** O loading enquanto o chunk da cena chega (o mapa, o resumo e a dica: `requestScene`). */
  const pendingLoading = createLoadingModel();
  let runner: TestRunner | null = null;
  const testModel = createTestScreenModel();
  let matches = 0;
  let frames = 0;
  let frameHandle = -1;
  /** Timestamp do rAF do frame anterior (-1 antes do primeiro). */
  let lastFrameMs = -1;
  const bootAt = platform.now();
  let menuReady = false;
  let wantsLock = false;
  let disposed = false;
  let bundle: SceneBundle | null = null;
  let bundlePromise: Promise<SceneBundle> | null = null;

  // UI do frame: refeita só quando o tamanho, a safe area ou as fontes mudam (o layout dos menus segue a revisão).
  let ui: UiFrame = { width: 1, height: 1, scale: 1, userScale: 1, options: {}, revision: 0 };
  function syncUi(): UiFrame {
    const g = platform.graphics;
    const w = Math.max(1, g.width);
    const h = Math.max(1, g.height);
    const safe = g.safeArea;
    const o = ui.options;
    // M2 (fase 4f): o tamanho da interface vem dos Ajustes.
    const userScale = save.settings.video.uiScale;
    if (
      ui.width === w &&
      ui.height === h &&
      ui.userScale === userScale &&
      o.fonts === fonts &&
      o.safeArea !== undefined &&
      o.safeArea.top === safe.top &&
      o.safeArea.right === safe.right &&
      o.safeArea.bottom === safe.bottom &&
      o.safeArea.left === safe.left
    ) {
      return ui;
    }
    const options: LayoutOptions = {
      fonts,
      safeArea: { top: safe.top, right: safe.right, bottom: safe.bottom, left: safe.left },
      minTarget: platform.features.touch ? MIN_TOUCH_TARGET * Math.max(1, g.pixelRatio) : 0,
      minTextPx: minTextFor(platform),
    };
    ui = {
      width: w,
      height: h,
      scale: uiScale(w, h, userScale),
      userScale,
      options,
      revision: ui.revision + 1,
    };
    return ui;
  }

  function log(line: string): void {
    platform.diagnostics.appendLog(line);
  }

  function fail(error: unknown): void {
    if (disposed) return;
    screen = 'error';
    const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
    log(`[game] erro: ${message}`);
    hooks.onError?.(error);
  }

  /**
   * Troca o renderer (entre frames, sem cena viva): menu → completo na primeira cena da web, ou outra rota de
   * criação pedida por um bench (atlas, atributos em float; Teste Zero). O contexto GL é da casca e continua.
   */
  function swapRenderer(factory: RendererFactory, routes: RendererRoutes): void {
    renderer.setUiAtlas(null);
    renderer.dispose();
    renderer = factory(platform.graphics, routes);
    renderer.setUiAtlas(uiAtlas);
    log(`[game] renderer recriado: textura=${routes.textureMode} atributos=${routes.vertexAttributes}`);
  }

  function prepareRenderer(next: SceneBundle, routes: RendererRoutes): void {
    if (!deps.createRenderer) return;
    if (next.createRenderer && !sceneRendererReady) {
      sceneFactory = next.createRenderer;
      sceneRendererReady = true;
      swapRenderer(sceneFactory, routes);
      return;
    }
    sceneRendererReady = true;
    const info = renderer.info;
    if (
      sceneFactory &&
      (info.textureMode !== routes.textureMode || info.vertexAttributes !== routes.vertexAttributes)
    ) {
      swapRenderer(sceneFactory, routes);
    }
  }

  // --- M3 (fase 1b): a tela do sofá ---
  /** Os assentos (P1 a P4) da tela do sofá; o P1 é quem abriu a tela. */
  const locals = createLocalPlayers();
  /** O lado de cada assento: 0 = com o P1, 1 = contra (o do P1 é sempre 0). */
  const couchSides = new Uint8Array(4);
  let couchActive = false;
  /** M4 (fase 1): o 1º aperto do Sair da casa (o 2º fecha o jogo). */
  let quitArmed = false;
  let couchPresets: MatchRecipe[] = [];
  let couchPreset = 0;
  /** Assinatura do que a tela mostra (refaz a árvore só quando muda). */
  let couchSig = -1;
  /** M13 (Q2): até quando (ms da plataforma) a linha de cima avisa do Joy-Con sozinho. */
  let couchNoteUntil = 0;
  let couchStartPrev = false;
  const couchMenu = createMenuController();
  const KEYBOARD_DEVICE: DeviceBinding = { kind: 'keyboardMouse' };
  const TOUCH_DEVICE: DeviceBinding = { kind: 'touch' };

  function couchDeviceLabel(d: DeviceBinding): string {
    if (d.kind === 'gamepad') return t('couch.device.pad', { n: d.index + 1 });
    if (d.kind === 'touch') return t('couch.device.touch');
    return t(platform.features.keyboardMouse ? 'couch.device.keyboard' : 'couch.device.keyboardOnly');
  }

  /** O preset escolhido tem dois lados (TDM): os jogadores 2 a 4 escolhem com ou contra o P1. */
  function couchTeams(): boolean {
    const r = couchPresets[couchPreset];
    return (
      r !== undefined &&
      r.mode !== 'warfare.ffa' &&
      r.mode !== 'training' &&
      r.mode !== 'juggernaut' &&
      r.mode !== 'zombies' &&
      r.teams.length >= 2
    );
  }

  /** M9 (fase 3): quantos lados o jogador 2 a 4 escolhe (os times da receita; o Sandbox vai a 4). */
  function couchSideCount(): number {
    return couchTeams() ? couchPresets[couchPreset]!.teams.length : 1;
  }

  function couchSeats(): LocalSeat[] {
    const n = couchSideCount();
    const out: LocalSeat[] = [];
    for (const s of locals.slots) {
      if (s.device === null) continue;
      // M13 (Q2): o número do jogador vai junto (o P3 com o P2 vago continua P3 na partida).
      out.push({ device: s.device, side: s.index > 0 ? couchSides[s.index]! % n : 0, player: s.index });
    }
    return out;
  }

  /**
   * M13 (Q2): o sofá lembra quem jogou: os assentos como a partida terminou (quem entrou no meio, saiu, trocou de
   * controle ou de time) voltam para o lobby, e o "De novo" sai com eles.
   */
  function rememberCouch(seats: readonly EndSeat[] | null): void {
    if (!couchActive || seats === null || seats.length === 0) return;
    locals.clear();
    couchSides.fill(0);
    for (const s of seats) {
      if (!locals.place(s.player, s.device, s.padId)) continue;
      couchSides[s.player] = s.side;
    }
    const p1 = locals.slots[0]!.device;
    if (p1 !== null) menuInput.setOwner(p1);
    couchSig = -1;
    log(`[game] sofá: ${seats.length} jogador(es) lembrados da partida`);
  }

  /** M3 (fase 1e): muda e guarda o ajuste do jogador `k` (1 = P2) e refaz a tela. */
  function tuneCouchPlayer(k: number, f: (p: CouchPlayerSettings) => CouchPlayerSettings): void {
    const key = COUCH_PLAYER_KEYS[k - 1];
    if (key === undefined) return;
    const couch = save.settings.couch;
    save.setSettings({ ...save.settings, couch: { ...couch, [key]: f(couch[key]) } });
    couchSig = -1;
  }

  /** O ajuste do jogador `k` (1 = P2) para o cartão: "Mira 1,2× · Y invertido". */
  function couchTune(k: number): string | null {
    const key = COUCH_PLAYER_KEYS[k - 1];
    if (key === undefined) return null;
    const p = save.settings.couch[key];
    return t('couch.tune', {
      sens: formatDecimal(p.sensitivity, 1),
      y: t(p.invertY ? 'couch.tune.inverted' : 'couch.tune.normal'),
    });
  }

  function rebuildCouch(): void {
    let sig = couchPreset << 16;
    for (const s of locals.slots) {
      if (s.device !== null) sig |= (1 + (s.connected ? 2 : 0) + couchSides[s.index]! * 4) << (s.index * 4);
    }
    if (locals.slotOf(KEYBOARD_DEVICE) >= 0) sig |= 1 << 24;
    if (quitArmed) sig |= 1 << 25;
    const note = platform.now() < couchNoteUntil;
    if (note) sig |= 1 << 26;
    if (sig === couchSig) return;
    couchSig = sig;
    const n = couchSideCount();
    const preset = couchPresets[couchPreset];
    // M9 (fase 3): com 3 ou 4 times, o lado é o nome da cor do time (contado a partir do do P1).
    const home = Math.max(0, preset?.teams.findIndex((tm) => (tm.humans ?? 0) !== 0) ?? 0);
    const seats: CouchSeatView[] = locals.slots.map((s) => {
      const side = s.index > 0 && n > 1 && s.device !== null ? couchSides[s.index]! % n : null;
      return {
        device: s.device ? couchDeviceLabel(s.device) : null,
        side,
        // M10 (fase 8): a cor escolhida no Sandbox dá o nome.
        ...(side !== null && n > 2 && preset ? { sideText: colorName(teamColorIndex(preset, (home + side) % n)) } : {}),
        disconnected: s.device !== null && !s.connected,
        tune: s.index > 0 && s.device !== null ? couchTune(s.index) : null,
      };
    });
    // M13 (D): o painel da partida: a miniatura, o nome do preset ("Imortais") e "2/6"; o Training diz "1 jogador".
    const matchView = couchMatchView(couchPresets, couchPreset);
    couchMenu.setRoot(
      couchScreen.build({
        seats,
        match: preset ? homeSummary(preset) : '',
        ...(matchView !== undefined ? { matchView } : {}),
        keyboardFree: locals.slotOf(KEYBOARD_DEVICE) < 0,
        ...(localEdition ? { home: { tests: extraItems.length > 0, quitArmed } } : {}),
        ...(note ? { note: true } : {}),
      }),
    );
  }

  /** Abre a tela: quem abriu é o P1 e passa a ser o único que navega nos menus (gameplay.md §10.6). */
  function openCouch(raw: Readonly<RawInputState>): void {
    const last = menuInput.lastDevice;
    const pad = Math.max(0, menuInput.lastGamepad);
    const p1: DeviceBinding =
      last === 'gamepad' ? { kind: 'gamepad', index: pad } : last === 'touch' ? TOUCH_DEVICE : KEYBOARD_DEVICE;
    locals.clear();
    couchSides.fill(0);
    // M4 (fase 1): no boot da LOCAL EDITION ninguém apertou nada ainda: o 1º que apertar A vira o P1 (couchFrame).
    if (last !== null || !localEdition) {
      locals.join(p1, p1.kind === 'gamepad' ? (raw.gamepads[pad]?.id ?? '') : '');
      menuInput.setOwner(p1);
    } else menuInput.setOwner(null);
    refreshCouchPresets();
    couchActive = true;
    couchSig = -1;
    couchStartPrev = true;
    rebuildCouch();
    couchMenu.focus('start');
    screen = 'couch';
    log(`[game] sofá aberto (P1: ${couchDeviceLabel(p1)})`);
  }

  /** A partida da tela: o último preset (o do JOGAR) e os de fábrica. */
  function refreshCouchPresets(): void {
    // M11 (fase 5, revisão): o Royale Grande não tem sofá (1 vista só): o último jogado fica fora da lista.
    const current = save.presets.recent.find((p) => playableHere(p) && !soloViewMode(p.mode)) ?? DEBUT_PRESET;
    couchPresets = [current, ...factoryPresets().filter((p) => p.name !== current.name)];
    couchPreset = 0;
  }

  /**
   * M4 (fase 1): a casa da LOCAL EDITION. A 1ª vez abre o lobby (o P1 entra); as outras voltam a ele com os mesmos
   * jogadores e a partida que acabou de ser jogada (ou escolhida) na frente.
   */
  function enterLobby(raw: Readonly<RawInputState>): void {
    if (!couchActive) {
      openCouch(raw);
      return;
    }
    refreshCouchPresets();
    quitArmed = false;
    couchSig = -1;
    couchStartPrev = true;
    rebuildCouch();
    couchMenu.focus('start');
    screen = 'couch';
  }

  function closeCouch(): void {
    // M4 (fase 1): na LOCAL EDITION o lobby é a casa: os assentos ficam (Mudar regras, Laboratório).
    if (localEdition) return;
    locals.clear();
    menuInput.setOwner(null);
    couchActive = false;
  }

  /** Um frame da tela: entradas e saídas de cada dispositivo, o lado de cada um e os botões do P1. */
  function couchFrame(raw: Readonly<RawInputState>, u: UiFrame): void {
    const joined = locals.update(raw, true);
    // M13 (Q2): o Joy-Con sozinho não senta: a linha de cima avisa por 3 s, com o som de erro.
    if (locals.refusedPad >= 0) {
      log(`[game] sofá: Joy-Con sozinho no controle ${locals.refusedPad + 1}: junte o par`);
      playUiSound(mixer, UI_EXTRA_SOUNDS.error);
      couchNoteUntil = platform.now() + 3000;
    }
    if (joined >= 0) {
      log(`[game] sofá: P${joined + 1} entrou (${couchDeviceLabel(locals.slots[joined]!.device!)})`);
      // M12 (fase 3): cada jogador que entra soa um tom acima do anterior (P1 a P4).
      playUiSound(mixer, UI_EXTRA_SOUNDS.join, 1, UI_JOIN_RATES[joined] ?? 1);
    }
    // M4 (fase 1): o 1º A da casa só põe o P1 (que passa a mandar nos menus); o mesmo aperto não começa a partida.
    const p1Device = locals.slots[0]!.device;
    if (joined === 0 && localEdition && p1Device !== null) {
      menuInput.setOwner(p1Device);
      couchStartPrev = true;
      rebuildCouch();
      return;
    }
    for (let k = 1; k < locals.slots.length; k++) {
      const d = locals.slots[k]!.device;
      if (d === null || k === joined) continue;
      if (menuInput.pressedBy(d, 'back')) {
        locals.leave(k);
        couchSides[k] = 0;
        log(`[game] sofá: P${k + 1} saiu`);
      } else if (couchTeams() && (menuInput.pressedBy(d, 'left') || menuInput.pressedBy(d, 'right'))) {
        const n = couchSideCount();
        couchSides[k] = ((couchSides[k]! % n) + (menuInput.pressedBy(d, 'left') ? n - 1 : 1)) % n;
      } else if (menuInput.pressedBy(d, 'tabPrev') || menuInput.pressedBy(d, 'tabNext')) {
        // M3 (fase 1e): os ombros mudam a mira deste jogador em 0,1×; o botão de cima inverte o Y. Fica guardado.
        const dir = menuInput.pressedBy(d, 'tabNext') ? 1 : -1;
        tuneCouchPlayer(k, (p) => ({
          ...p,
          sensitivity: Math.round(Math.min(3, Math.max(0.3, p.sensitivity + dir * 0.1)) * 10) / 10,
        }));
      } else if (menuInput.pressedBy(d, 'secondary')) {
        tuneCouchPlayer(k, (p) => ({ ...p, invertY: !p.invertY }));
      }
    }
    rebuildCouch();
    const nav = couchMenu.update(menuInput, raw, u);
    // O Start (o +) do P1 também começa.
    const p1 = locals.slots[0]!.device;
    const startDown = p1?.kind === 'gamepad' && (raw.gamepads[p1.index]?.buttons[PAD_BUTTON.start] ?? 0) >= 0.5;
    const start = startDown && !couchStartPrev;
    couchStartPrev = startDown;
    const a = nav.activated;
    // M4 (fase 1): o Sair arma no 1º aperto e fecha no 2º; qualquer outra coisa desarma.
    if (quitArmed && (a !== null || couchMenu.focusedId !== COUCH_ACTION.quit)) {
      quitArmed = a === COUCH_ACTION.quit ? quitArmed : false;
      couchSig = -1;
    }
    if (localEdition && a !== null && a !== COUCH_ACTION.match && a !== COUCH_ACTION.start) {
      if (a === COUCH_ACTION.quit) {
        if (quitArmed) platform.exit();
        quitArmed = true;
        couchSig = -1;
      } else if (a === COUCH_ACTION.modes) openModes();
      else if (a === COUCH_ACTION.surprise) openSurprise();
      else if (a === COUCH_ACTION.settings) openSettings();
      else if (a === COUCH_ACTION.lab) openWorkshop();
      else if (a === COUCH_ACTION.tests) screen = 'tests';
      else if (a === COUCH_ACTION.bobo) {
        wardrobeOpen = true;
        requestScene('wardrobe', null);
      }
      rebuildCouch();
    } else if (nav.back || a === COUCH_ACTION.back) {
      // Na casa o voltar do P1 não sai para lugar nenhum.
      if (!localEdition) {
        closeCouch();
        screen = 'title';
      }
    } else if (nav.activated === COUCH_ACTION.match && couchPresets.length > 0) {
      const n = couchPresets.length;
      couchPreset = (couchPreset + (nav.delta === 0 ? 1 : nav.delta) + n) % n;
      rebuildCouch();
    } else if ((nav.activated === COUCH_ACTION.start || start) && couchPresets[couchPreset]) {
      playPreset(couchPresets[couchPreset]!);
    }
  }

  function requestScene(
    kind: SceneKind,
    bench: BenchConfig | null,
    recipe: MatchRecipe | null = null,
    calibrate = false,
    online: { readonly session: OnlineSession; readonly seed: number } | null = null,
    spectate = false,
  ): void {
    if (!deps.loadScene) {
      log('[game] cena indisponível nesta casca (sem loadScene)');
      return;
    }
    // M11 (fase 5, revisão): a receita que este aparelho não roda (o Royale Grande fora do PC) não abre a cena (ela
    // recusaria com o erro fatal): volta ao título com o aviso. A sala online traz a receita do host (ele é o PC).
    if (kind === 'play' && online === null && recipe !== null && !playableHere(recipe)) {
      log(`[game] ${recipe.mode} recusado: este aparelho não roda o modo`);
      titleNote = t('title.pcOnly');
      playUiSound(mixer, UI_EXTRA_SOUNDS.error);
      screen = 'title';
      refreshTitle();
      titleMenu.focus(TITLE_ACTION.play);
      return;
    }
    titleNote = '';
    matches++;
    // M3 (fase 1b): os assentos da tela do sofá. O Bobo Training (e a calibração) é de 1 jogador: o treino lê só o
    // humano 0. M11 (fase 5, revisão): o Royale Grande também (1 vista só): do sofá, vai só o P1 (o dispositivo dele).
    const couchSeatsNow =
      kind === 'play' && couchActive && !calibrate && !spectate && recipe?.mode !== 'training' ? couchSeats() : [];
    const seats = recipe !== null && soloViewMode(recipe.mode) ? couchSeatsNow.slice(0, 1) : couchSeatsNow;
    lastSpectate = spectate;
    if (seats.length >= 2) {
      log(
        `[game] sofá: ${seats.length} jogadores (${seats.map((s) => couchDeviceLabel(s.device) + (s.side > 0 ? ' contra' : '')).join(', ')})`,
      );
    }
    const p1 = seats.length >= 1 ? seats[0]!.device : null;
    pendingScene = {
      kind,
      bench,
      benchWarnings: bench ? (deps.benchWarnings ?? []) : [],
      seed: online ? online.seed : bench ? bench.seed : (0x6b0b0 + matches * 0x9e37) >>> 0,
      convention,
      device: p1 ? p1.kind : menuInput.lastDevice,
      gamepad: p1?.kind === 'gamepad' ? p1.index : menuInput.lastGamepad,
      ...(recipe ? { recipe } : {}),
      ...(calibrate ? { calibrate: true } : {}),
      ...(seats.length >= 1 ? { seats } : {}),
      ...(online ? { online: online.session } : {}),
      ...(spectate ? { spectate: true } : {}),
    };
    playingOnline = online !== null;
    screen = 'scene';
    pendingLoading.current = 0;
    // M12 (fase 3): o loading fala do jogo desde o 1º quadro (o chunk da cena ainda chegando): o mapa da receita (no
    // Meu Bobo, o nome dele), o resumo da partida e uma dica; as etapas com ms só no bench (e com o F2, na cena). M13
    // (D): e a ficha do mapa e do modo, com a dica só das que valem para ele (`fillLoading`, a mesma da cena).
    fillLoading(pendingLoading, kind, recipe, pendingScene.seed);
    pendingLoading.details = bench !== null;
    // M12 (fase 3): começar a partida soa mais pesado que um confirmar (a trava do pente, mais grave, por cima dele).
    // Revisão: e limpa o rascunho da Personalizada (ela volta a abrir com a última partida).
    if (kind === 'play') {
      playUiSound(mixer, UI_EXTRA_SOUNDS.start, 1, UI_START_RATE);
      customDraft.clear();
    }
    if (!bundlePromise) {
      bundlePromise = deps.loadScene();
      bundlePromise.then(
        (b) => {
          bundle = b;
        },
        (error: unknown) => fail(error),
      );
    }
  }

  function startPendingScene(): void {
    const request = pendingScene;
    if (!request || !bundle) return;
    pendingScene = null;
    prepareRenderer(bundle, routesOf(request.bench));
    scene = bundle.module.createScene(
      {
        platform,
        renderer,
        fonts,
        uiAtlas,
        log,
        settings: {
          get current() {
            return save.settings;
          },
          save: (doc) => save.setSettings(doc),
        },
        stats: {
          get current() {
            return save.stats;
          },
          tipSeen: (id) => save.setStats(markTipSeen(save.stats, id)),
          // M8 (fase 4): o rival depois da partida.
          setNemesis: (memory) => {
            const { nemesis: _old, ...rest } = save.stats;
            save.setStats(memory === null ? rest : { ...rest, nemesis: memory });
          },
          record: (m) => {
            const r = addMatch(save.stats, m);
            save.setStats(r.doc);
            return r.records;
          },
        },
        bobo: {
          get current() {
            return save.bobo;
          },
          save: (doc) => save.setBobo(doc),
        },
        audio: {
          mixer,
          get files() {
            return startSoundFiles();
          },
        },
        benchReport: (text) => hooks.onBenchReport?.(text),
        ...(localEdition ? { localEdition: true } : {}),
        ...(deps.battery ? { battery: deps.battery } : {}),
      },
      request,
    );
    log(`[game] cena ${matches}: ${request.kind}${request.bench ? ` (vistas=${request.bench.views})` : ''}`);
  }

  function leaveScene(left = false): void {
    // M2 (fase 5e): o Testar do Laboratório volta para o editor, com os números do treino.
    const report = labTesting ? (scene?.trainingReport() ?? null) : null;
    // M13 (Q2): antes de soltar a cena, os assentos de agora vão para o lobby do sofá.
    if (!playingOnline) rememberCouch(scene?.couchSeats?.() ?? null);
    scene?.dispose();
    scene = null;
    pendingScene = null;
    if (playingOnline) {
      // M5 (fase 4c): da partida online, de volta à sala (o amigo que saiu pela pausa sai dela).
      playingOnline = false;
      screen = 'online';
      onlineFlow?.afterMatch(left);
      return;
    }
    if (wardrobeOpen) {
      wardrobeOpen = false;
      screen = 'title';
      return;
    }
    if (labTesting) {
      labTesting = false;
      const none = t('result.noAccuracy');
      labNote =
        report === null
          ? ''
          : t('lab.tested', {
              accuracy: report.botAccuracy >= 0 ? t('settings.percent', { n: report.botAccuracy }) : none,
              kills: report.kills,
              deaths: report.deaths,
              ttk: report.ttkS >= 0 ? t('lab.seconds', { n: Math.round(report.ttkS * 10) / 10 }) : none,
            });
      rebuildLab();
      screen = 'lab';
      return;
    }
    if (couchActive) {
      // M3 (fase 1b): do sofá, a volta é para a tela do sofá, com os mesmos jogadores. M4: a partida jogada na frente.
      refreshCouchPresets();
      couchSig = -1;
      couchStartPrev = true;
      rebuildCouch();
      screen = 'couch';
      return;
    }
    screen = 'title';
    refreshTitle();
    // De volta da partida, o foco é o JOGAR (revanche em 1 interação, arte-ux.md §6.4).
    titleMenu.focus('play');
  }

  /**
   * M2 (fase 5e): o card "Conheça o Laboratório", uma vez, ao sair da 1ª partida terminada (só pelo Sair: De novo e
   * as outras emendam outra partida). Fica marcado como visto já ao abrir.
   */
  const labIntroMenu = createMenuController();
  const LAB_INTRO_SEEN = 'labCard';
  function maybeLabIntro(): void {
    if (screen !== 'title' || save.stats.totals.matches !== 1) return;
    if (save.stats.onboarding.tipsSeen.includes(LAB_INTRO_SEEN)) return;
    save.setStats(markTipSeen(save.stats, LAB_INTRO_SEEN));
    const jorge = factoryBots.find((b) => b.id === 'jorge-the-immortal')!;
    labIntroMenu.setRoot(labIntroScreen.build({ name: botDisplayName(jorge), lines: botCardLines(jorge) }));
    screen = 'labIntro';
  }

  /** M2 (fase 5e): o Nêmesis do resultado vai para a Oficina (cópia, com o nome dele ou "… 2"). */
  function saveNemesis(): void {
    const doc = scene?.nemesisBot() ?? null;
    if (doc === null) return;
    const ids = new Set([...save.bots.map((b) => b.id), ...factoryBots.map((b) => b.id)]);
    const names = allBotNames();
    const base = botDisplayName(doc);
    save.saveBot({ ...doc, id: newBotId(botRng, ids), name: names.has(base) ? copyName(base, names) : base });
  }

  /** M2 (fase 4c): joga um preset: ele vira o último (o do JOGAR) e a partida começa com semente nova. */
  function playPreset(preset: MatchRecipe, spectate = false): void {
    playingPreset = preset;
    // M13 (D, revisão): qualquer partida (o JOGAR, os Modos, o sofá) vira a 1ª das últimas: o ◀ ▶ volta a ela.
    home.index = 0;
    // M7 (fase 9): o Aquário não vira o último preset (o JOGAR continua sendo a última partida jogada). M11 (fase 5,
    // revisão): nem o que o aparelho recusa (o `requestScene` volta ao título com o aviso).
    if (!spectate && playableHere(preset)) save.pushRecent({ ...preset, seed: 0 });
    requestScene('play', null, preset, false, null, spectate);
  }

  /** M2 (fase 5d): o treino não vira o último preset (o JOGAR continua sendo a última partida). */
  function playTraining(preset: MatchRecipe, calibrate = false): void {
    playingPreset = preset;
    requestScene('play', null, preset, calibrate);
  }

  /** JOGAR do título: a partida que o ◀ ▶ escolheu entre as últimas (ou a de estreia). M13 (D): ela vira a 1ª. */
  function play(): void {
    const recipe = titleRecents()[home.index] ?? currentPreset();
    home.index = 0;
    playPreset(recipe);
  }

  function startTest(item: TestItem): void {
    if (item.bench) {
      requestScene('bench', item.bench);
      return;
    }
    if (!item.start) return;
    runner = item.start({ platform, log });
    screen = 'test';
  }

  function closeTest(): void {
    runner?.dispose();
    runner = null;
    // Refino R3b (#79): os testes se abrem pela tela Testes; voltam para ela.
    screen = 'tests';
  }

  /** Pointer lock na borda: pede quando a cena passa a querer o mouse, solta quando deixa de querer. */
  function syncPointerLock(): void {
    const want = scene?.wantsPointerLock ?? false;
    if (want === wantsLock) return;
    wantsLock = want;
    if (want) hooks.requestPointerLock?.();
    else hooks.releasePointerLock?.();
  }

  /** M12 (fase 3): o "Abrindo…" do título e dos Modos segue o pedaço pedido (refaz as telas só quando muda). */
  function syncOpening(): void {
    const busy = editorsAfter !== null || onlineLoading;
    if (busy !== openingShown) {
      openingShown = busy;
      refreshTitle();
    }
    // Revisão: nos Modos, só o pedaço dos editores (o Online é do título).
    const modesBusy = editorsAfter !== null;
    if (modesBusy !== modesOpeningShown) {
      modesOpeningShown = modesBusy;
      rebuildModes();
    }
  }

  /** M12 (fase 3): o +/Start do quadro anterior (com o sofá, só o do P1: `startButtonHeld`). */
  let startWasDown = true;

  /** M12 (fase 3): a entrada seca da tela de menu (`menu-entry.ts`) e o quadro entregue ao renderer. */
  const menuEntry = createMenuEntry();
  let frameMs = 0;
  function presentMenu(): void {
    menuEntry.apply(
      list,
      0,
      screen,
      frameMs,
      save.settings.accessibility.reduceShake || platform.features.reducedMotion,
      ui.scale,
    );
    renderer.renderViews(NO_VIEWS);
    renderer.drawUi(list);
  }

  function step(timestampMs: number): void {
    // O timestamp do rAF marca o vsync; `platform.now()` aqui dentro somaria o jitter de quando o callback rodou.
    const nowMs = Number.isFinite(timestampMs) ? timestampMs : platform.now();
    // Intervalo cru (bench e F2 medem o frame de verdade) e o limitado a 0,1 s (a sim não salta mais que isso).
    const intervalMs = lastFrameMs < 0 ? 0 : Math.max(0, nowMs - lastFrameMs);
    const dt = Math.min(0.1, intervalMs / 1000);
    lastFrameMs = nowMs;
    if (save.settings !== audioApplied) {
      audioApplied = save.settings;
      applyAudioSettings(mixer, audioApplied.audio);
      applyQuality();
    }
    // M2 (fase 8c): a versão nova baixada pelo service worker só vale no título (GDD §2), nunca no meio da partida.
    if (screen === 'title' && !deps.bench && platform.updates?.ready) {
      log('[game] versão nova: aplicando no título');
      platform.updates.apply();
    }
    // M9 (fase 0, revisão): o pedaço dos editores (onde moram os Ajustes) é pedido no 1º frame de qualquer tela, não
    // só do título: com as Novidades no boot, ou um clique rápido em Ajustes, ele já está a caminho.
    if (frames > 0 && screen !== 'loading' && screen !== 'error') loadEditors();
    // M3: a tela de edição pedida antes de o módulo chegar abre agora.
    if (editors !== null && editorsAfter !== null) {
      const then = editorsAfter;
      editorsAfter = null;
      then();
    }
    syncOpening();
    updateMusic();
    platform.input.poll(raw);
    menuInput.update(raw, dt);
    frameMs = intervalMs;
    // M12 (fase 3): o +/Start (borda de subida) começa a Rápida, a Personalizada e o Surpreenda-me. Só lido nessas
    // telas; fora delas conta como apertado, para o + que entrou segurado não começar nada.
    let startPressed = false;
    if (screen === 'quick' || screen === 'custom' || screen === 'surprise') {
      const startDown = startButtonHeld(raw, couchActive ? locals.slots[0]!.device : null);
      startPressed = startDown && !startWasDown;
      startWasDown = startDown;
    } else startWasDown = true;
    // M5 (fase 4c): a sala anda em toda tela (no lobby, na partida e no resultado).
    onlineFlow?.tick();
    const u = syncUi();
    resetDrawList(list, u.width, u.height);

    // M2 (fase 4h): celular em retrato (gameplay.md §2.5): "Gire o celular" por cima de tudo; a partida pausa e
    // nenhuma tela anda até o aparelho deitar.
    if (
      platform.features.profileHint === 'mobile' &&
      u.height > u.width &&
      screen !== 'loading' &&
      screen !== 'error'
    ) {
      scene?.pause();
      rotateMenu.draw(list, u);
      renderer.renderViews(NO_VIEWS);
      renderer.drawUi(list);
      syncPointerLock();
      frames++;
      checkMenuReady();
      return;
    }

    // M4 (fase 1): na LOCAL EDITION não há título; quem volta para ele cai no lobby (no mesmo quadro).
    if (screen === 'title' && localEdition) enterLobby(raw);
    if (pendingRoomLink !== undefined && (screen === 'title' || screen === 'online')) {
      const link = pendingRoomLink;
      pendingRoomLink = undefined;
      openOnline(link);
    }
    switch (screen) {
      case 'loading':
      case 'error':
        // Nada para desenhar: na web o splash (ou a página de erro) cobre a canvas.
        break;
      case 'title': {
        // M8 (fase 1): aberto por um link de código (`#bot=`, `#p=`): a tela de receber, com o jogador no título.
        if (pendingShareLink !== undefined) {
          const link = pendingShareLink;
          openShare('title', (f) => {
            pendingShareLink = undefined;
            f.openCode(editors!.shareCodeFromHash(link) ?? '');
          });
        }
        // M13 (D, revisão): a casa no quadro dela (o Tamanho da interface com piso: `TitleHome.frame`).
        const tu = home.frame(u);
        const nav = titleMenu.update(menuInput, raw, tu);
        const action = nav.activated;
        const reduce = save.settings.accessibility.reduceShake || platform.features.reducedMotion;
        // M13 (D): o ◀ ▶ do JOGAR anda pelas últimas partidas (confirmar joga); o foco leva a vitrine e o giro anda.
        if (action === TITLE_ACTION.play && nav.delta !== 0) {
          home.step(nav.delta, titleRecents().length);
          refreshTitle();
        } else if (action === TITLE_ACTION.play) play();
        else if (action === TITLE_ACTION.surprise) openSurprise();
        else if (action === TITLE_ACTION.modes) openModes();
        else if (action === TITLE_ACTION.online) openOnline();
        else if (action === TITLE_ACTION.couch) openCouch(raw);
        else if (action === TITLE_ACTION.settings) openSettings();
        else if (action === TITLE_ACTION.lab) openWorkshop();
        else if (action === TITLE_ACTION.bobo) {
          // M2 (fase 6c): o editor é uma cena (o bobo em 3D); na volta, o título.
          wardrobeOpen = true;
          requestScene('wardrobe', null);
        } else if (action === TITLE_ACTION.tests) screen = 'tests';
        else if (action === TITLE_ACTION.quit) platform.exit();
        if (screen === 'title') {
          // M13 (D, revisão): a casa compacta quando não cabe (Tamanho da interface acima de ×1); o foco refaz a tela; o
          // giro só troca as miniaturas.
          const compact = !titleFits(tu.width, tu.height, tu.scale, tu.options.safeArea);
          if (compact !== home.compact) {
            home.compact = compact;
            refreshTitle();
          }
          const want = home.update(titleMenu.focusedId, frameMs, reduce);
          if (want === HOME_UPDATE.rebuild) refreshTitle();
          else if (want === HOME_UPDATE.spin && titleMenu.layout !== null) {
            spinTitle(titleMenu.layout, HOME_POOL, home.spin, home.focus);
          }
          titleMenu.draw(list, tu);
          home.fadeVitrine(list, titleMenu.layout, titleShowKey, frameMs, reduce);
          // M12 (fase 3, #43): o logo em blocos na caixa que o título reserva.
          if (titleMenu.layout !== null) drawTitleLogo(list, titleMenu.layout);
          presentMenu();
        }
        break;
      }
      case 'tests': {
        // Refino R3b (#79): os itens de teste da casca (bench, controles, teclado, áudio; a cena-vitrine na web).
        const nav = testsMenu.update(menuInput, raw, u);
        const action = nav.activated;
        if (nav.back || action === TEST_LIST_ACTION.back) screen = 'title';
        else if (action !== null && action.startsWith(TITLE_ACTION_TEST_PREFIX)) {
          const id = action.slice(TITLE_ACTION_TEST_PREFIX.length);
          if (id === VITRINE_ITEM_ID) requestScene('vitrine', null);
          else {
            const item = testItems.find((i) => i.id === id);
            if (item) startTest(item);
          }
        }
        if (screen === 'tests') {
          testsMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'couch': {
        couchFrame(raw, u);
        if (screen === 'couch') {
          couchMenu.draw(list, u);
          // M13 (D): o lobby do Switch tem o logo em blocos (pela metade) na caixa `logo`; o sofá da web, não.
          if (couchMenu.layout !== null) drawTitleLogo(list, couchMenu.layout);
          presentMenu();
        }
        break;
      }
      case 'labIntro': {
        const nav = labIntroMenu.update(menuInput, raw, u);
        const a = nav.activated;
        if (nav.back || a === LAB_INTRO_ACTION.later) screen = 'title';
        else if (a === LAB_INTRO_ACTION.open) openWorkshop();
        else if (a === LAB_INTRO_ACTION.test) {
          // Testar o Jorge: o treino com ele; na volta, o título.
          screen = 'title';
          playTraining(trainingPreset([{ ref: 'builtin:jorge-the-immortal', count: 1 }]));
        }
        if (screen === 'labIntro') {
          labIntroMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'lab': {
        // Digitando o nome, ou logo depois (até soltar tudo): o menu não anda.
        if (labHold && !anyInputHeld(raw)) labHold = false;
        if (labTyping === null && labKeyboard === null && !labHold) labAction(labMenu.update(menuInput, raw, u));
        if (screen === 'lab') {
          // M4 (fase 4d): o teclado do jogo no lugar do Laboratório (OK grava o nome; B volta o de antes). O aperto que
          // o abriu não digita: até soltar tudo (`labHold`), ele só aparece.
          const kb = labKeyboard;
          const r = kb === null ? 'open' : labHold ? (kb.draw(list, u), 'open') : kb.frame(menuInput, raw, u, list);
          if (kb !== null && r !== 'open') {
            labDoc = { ...labDoc, name: r === 'submit' ? kb.value.trim() || labTypingFrom : labTypingFrom };
            if (r === 'cancel') labDirty = labTypingDirty;
            endTyping();
            rebuildLab();
          }
          if (labKeyboard === null) labMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'share': {
        // M8 (fase 1): compartilhar e receber; ao fechar, volta de onde veio (o bot salvo aparece na Oficina).
        const r = shareFlow!.frame(menuInput, raw, u, list);
        if (!r.open) {
          if (screen === 'share') screen = shareReturn;
          // Do link da carga, o bot (ou esquadrão) salvo aparece na Oficina.
          if (screen === 'title' && r.savedBot !== null) openWorkshop(r.savedBot, r.note);
          else if (screen === 'custom') {
            customNote = r.note;
            rebuildCustom();
          }
        } else {
          presentMenu();
        }
        break;
      }
      case 'workshop': {
        const r = workshopFlow!.frame(menuInput, raw, u, list);
        if (r.kind === 'back') screen = 'title';
        else if (r.kind === 'lab') openLab(r.bot);
        else if (screen === 'workshop') {
          // (Jogar uma partida recebida troca a tela no meio do frame: aí não desenha o menu.)
          presentMenu();
        }
        break;
      }
      case 'news': {
        const nav = newsMenu.update(menuInput, raw, u);
        if (nav.back || nav.activated === NEWS_ACTION.ok) screen = newsReturn;
        else {
          newsMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'quick': {
        const nav = quickMenu.update(menuInput, raw, u);
        const a = startPressed ? QUICK_ACTION.start : nav.activated;
        // Refino R3b (#79): a Partida Rápida se abre pelos Modos (Times, Todos contra todos).
        if (nav.back || a === QUICK_ACTION.back) screen = 'modes';
        else if (a === QUICK_ACTION.start) playPreset(quickToPreset(quick));
        else if (a === QUICK_ACTION.custom) openCustom(quickToPreset(quick), 'quick');
        else if (a !== null && (QUICK_ROWS as readonly string[]).includes(a)) {
          // Linha de opção: esquerda e direita andam; o confirmar avança um.
          quick = stepQuick(quick, a as (typeof QUICK_ROWS)[number], nav.delta === 0 ? 1 : nav.delta, maxBots);
          rebuildQuick();
        } else if (a !== null && a.startsWith(QUICK_SHORTCUT_PREFIX)) {
          const [group, index] = a.slice(QUICK_SHORTCUT_PREFIX.length).split(':');
          const preset = quickGroups.get(group ?? '')?.[Number(index)];
          if (preset) playPreset(preset);
        }
        if (screen === 'quick') {
          quickMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'custom': {
        // M9 (fase 3): o nome de um time: o teclado do jogo desenha por cima; com o do sistema, a tela fica parada.
        if (customTyping !== null) {
          const typing = customTyping.frame(menuInput, raw, u, list);
          if (typing !== 'done') {
            if (typing === 'system') customMenu.draw(list, u);
            presentMenu();
            break;
          }
          customTyping = null;
          customNote = '';
          rebuildCustom();
        }
        const nav = customMenu.update(menuInput, raw, u);
        const a = startPressed ? CUSTOM_ACTION.start : nav.activated;
        // M12 (fase 3): aberta pelos Modos, o que foi mexido (a receita ou a aba) fica guardado na sessão no Voltar;
        // sem mexida, o rascunho fica como estava (começar uma partida limpa: `requestScene`).
        if (customReturn === 'modes' && customDone === null && (nav.back || a === CUSTOM_ACTION.back)) {
          customDraft.back(customRecipe, customTab);
        }
        if (nav.tab !== 0 && !startPressed) {
          const count = editors!.customTabs(customRecipe).length;
          customTab = (customTab + nav.tab + count) % count;
          followTab(customMenu, customTab);
          rebuildCustom();
        } else if (nav.back || a === CUSTOM_ACTION.back || (a === CUSTOM_ACTION.start && customDone !== null)) {
          // M5 (fase 4c): da sala do Online, o "Usar na sala" leva a receita de volta (o Voltar, nada).
          const done = customDone;
          customDone = null;
          screen = customReturn;
          done?.(a === CUSTOM_ACTION.start ? customRecipe : null);
        } else if (a === CUSTOM_ACTION.start) playPreset(customRecipe);
        else if (a === CUSTOM_ACTION.watch) playPreset(customRecipe, true);
        else if (a === CUSTOM_ROW_PREFIX + CUSTOM_SHARE_ROW) {
          openShare('custom', (f) => f.openExport('preset', customRecipe, presetSummary(customRecipe)));
        } else if (a === CUSTOM_ACTION.save) {
          customNote = saveCustomPreset(customRecipe);
          rebuildCustom();
        } else if (a !== null && a.startsWith(CUSTOM_TAB_PREFIX)) {
          customTab = Number(a.slice(CUSTOM_TAB_PREFIX.length));
          rebuildCustom();
        } else if (a !== null && a.startsWith(CUSTOM_ROW_PREFIX)) {
          const id = a.slice(CUSTOM_ROW_PREFIX.length);
          customTyping = editors!.customNameEntry(
            id,
            nav.delta,
            platform,
            menuInput.lastDevice === 'gamepad',
            () => customRecipe,
            (r) => {
              customRecipe = r;
              rebuildCustom();
            },
          );
          if (customTyping === null) {
            customRecipe = editors!.stepCustom(
              editors!.customTabs(customRecipe)[customTab]!,
              customRecipe,
              id,
              nav.delta,
              customLimits,
            );
          }
          customNote = customTyping?.system === true ? t('custom.typing') : '';
          rebuildCustom();
        }
        // Refino R4c: a frase de ajuda segue o foco.
        if (screen === 'custom' && customMenu.focusedId !== customHelpFocus) rebuildCustom();
        if (screen === 'custom') {
          customMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'modes': {
        const nav = modesMenu.update(menuInput, raw, u);
        const a = nav.activated;
        if (nav.back || a === MODES_ACTION.back) screen = 'title';
        else if (a !== null && a.startsWith(MODES_PREFIX)) {
          const id = a.slice(MODES_PREFIX.length);
          if ((QUICK_MODES as readonly string[]).includes(id)) openQuick(id as QuickMode);
          else if (id === 'more') {
            withEditors(() => {
              // M12 (fase 3, revisão): o pedaço chegou com o jogador em outra tela: não puxa para a Mais modos.
              if (screen !== 'modes') return;
              moreWatch = false;
              // M12 (fase 3): na 1ª vez da sessão, o foco no card da última partida.
              if (!moreOpened) {
                moreOpened = true;
                const card = editors!.moreCardFor(playingPreset ?? currentPreset());
                if (card !== null) moreMenu.focus(MODES_PREFIX + card);
              }
              rebuildMore();
              screen = 'more';
            });
          } else if (id === 'zombies') playPreset(ZOMBIES_PRESET);
          else if (id === 'surprise') openSurprise();
          else if (id === 'custom') openCustom(customDraft.recipeOr(currentPreset()), 'modes', null, customDraft.tab);
        }
        if (screen === 'modes') {
          modesMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'more': {
        // M6 (fase 0): os modos novos (e o Bobo Training): cada card começa direto.
        const nav = moreMenu.update(menuInput, raw, u);
        const a = nav.activated;
        if (nav.back || a === MODES_ACTION.back) {
          screen = 'modes';
          modesMenu.focus(MODES_PREFIX + 'more');
        } else if (a === editors!.MORE_WATCH_ACTION) {
          // M7 (fase 9): o Aquário liga e desliga (o foco fica no botão).
          moreWatch = !moreWatch;
          rebuildMore();
        } else if (a !== null && a.startsWith(MODES_PREFIX)) {
          const id = a.slice(MODES_PREFIX.length);
          const preset = editors!.moreModePreset(id);
          if (id === 'training') playTraining(trainingPreset());
          else if (preset !== null) playPreset(preset, moreWatch);
        }
        // M12 (fase 3): a linha de ajuda segue o foco (o resumo do card; o que o Aquário faz).
        if (screen === 'more' && moreMenu.focusedId !== moreFocus) rebuildMore();
        if (screen === 'more') {
          moreMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'surprise': {
        // M12 (fase 3): o +/Start joga o sorteio da tela, como o Jogar.
        if (startPressed) {
          playPreset(surpriseFlow!.play());
          break;
        }
        const r = surpriseFlow!.frame(menuInput, raw, u, list);
        if (r.kind === 'back') screen = surpriseReturn;
        else if (r.kind === 'play') playPreset(r.recipe);
        else {
          presentMenu();
        }
        break;
      }
      case 'settings': {
        // M9 (fase 0): a tela mora no pedaço dos editores; o frame que sai ainda desenha os Ajustes (como antes).
        const r = settingsFlow!.frame(menuInput, raw, u, list);
        if (r === 'back') screen = 'title';
        else if (r === 'news') openNews('settings');
        else if (r === 'calibrate') playTraining(trainingPreset(), true);
        presentMenu();
        break;
      }
      case 'test': {
        const r = runner;
        if (!r) {
          screen = 'title';
          break;
        }
        r.update(raw, dt);
        if (r.finished || menuInput.pressed('back')) {
          closeTest();
          break;
        }
        r.describe(testModel);
        drawTestScreen(list, fonts, testModel, u.width, u.height);
        renderer.renderViews(NO_VIEWS);
        renderer.drawUi(list);
        break;
      }
      case 'online': {
        onlineFlow!.frame(menuInput, raw, u, list);
        if (screen === 'online') {
          presentMenu();
        }
        break;
      }
      case 'scene':
        break;
    }
    if (screen === 'scene') {
      // M12 (fase 3): a tela de menu que vier depois da cena entra do zero.
      menuEntry.clear();
      if (pendingScene !== null) {
        if (bundle !== null) startPendingScene();
        else {
          // O código da cena ainda está chegando (web: o chunk do `import()`).
          drawLoadingScreen(list, fonts, pendingLoading, u.width, u.height, {
            minTextPx: u.options.minTextPx ?? MIN_TEXT.phone,
            safeArea: platform.graphics.safeArea,
          });
          renderer.renderViews(NO_VIEWS);
          renderer.drawUi(list);
        }
      }
      const signal = scene !== null ? scene.frame(dt, raw, menuInput, u, list, intervalMs) : 'none';
      if (signal === 'leave') leaveScene(true);
      else if (signal === 'quit') {
        leaveScene();
        maybeLabIntro();
      } else if (signal === 'again' || signal === 'easier' || signal === 'harder') {
        // M2 (fase 2e): De novo / Mais fácil / Mais difícil: a mesma partida com semente nova, um passo de nível.
        const level = scene!.level;
        const next = signal === 'easier' ? stepLevel(level, -1) : signal === 'harder' ? stepLevel(level, 1) : level;
        const preset = playingPreset ?? currentPreset();
        leaveScene();
        // M2 (fase 4c): o nível novo vale para todos os bots de nível do preset, e ele vira o último.
        playPreset(withPresetLevel(preset, next), lastSpectate);
      } else if (signal === 'rules') {
        // M2 (fase 4e): Mudar regras abre a Partida personalizada com o preset desta partida (e o sofá acaba).
        const preset = playingPreset ?? currentPreset();
        closeCouch();
        leaveScene();
        // M3 (fase 6b): também no Bobo Zombies (a Partida personalizada sabe as regras dele).
        openCustom(preset, 'title');
      } else if (signal === 'save') {
        const preset = playingPreset ?? currentPreset();
        withEditors(() => void saveCustomPreset(preset));
      } else if (signal === 'nemesis') saveNemesis();
      else if (signal === 'lab') {
        // M2 (fase 5e): Abrir Laboratório (no Tryhard): sai da partida para a Oficina (e o sofá acaba).
        closeCouch();
        leaveScene();
        openWorkshop();
      }
    }
    syncPointerLock();
    frames++;
    checkMenuReady();
  }

  /** O primeiro frame do título (ou do aviso de retrato por cima dele): o splash da casca pode sair. */
  function checkMenuReady(): void {
    if (menuReady || screen !== (localEdition ? 'couch' : 'title')) return;
    menuReady = true;
    log(`${MENU_READY_MARKER} ${Math.round(platform.now() - bootAt)} ms`);
    hooks.onMenuReady?.();
    void startSoundFiles();
    pickAutoQuality();
    loadEditors();
    // M5 (fase 4d): aberto por um link de sala: direto no Entrar.
    if (deps.onlineLink !== undefined && deps.loadOnline) openOnline(deps.onlineLink);

    // O bench abre a cena só depois de UM frame do título: assim o `loading_ms` mede o mesmo que JOGAR no menu.
    // Antes, a cena começava no boot e o loading pagava o primeiro desenho da UI (programa, atlas e, no Eden, a
    // compilação dos shaders do emulador): ~0,75 s a mais na mesma build.
    if (deps.bench) requestScene('bench', deps.bench);
  }

  function onFrame(frameMs: number): void {
    if (disposed || screen === 'error') return;
    // M2 (fase 6e): o limite de 30 FPS dos Ajustes pula o quadro que chega cedo (o bench mede sem limite).
    if (!deps.bench && skipCappedFrame(save.settings.video.fpsCap, lastFrameMs, frameMs)) {
      frameHandle = platform.requestFrame(onFrame);
      return;
    }
    try {
      step(frameMs);
    } catch (error) {
      fail(error);
      return;
    }
    frameHandle = platform.requestFrame(onFrame);
  }

  const unsubscribes: Unsubscribe[] = [
    // Pointer lock perdido, aba oculta, HOME, dock↔portátil, controle desconectado: solo pausa (tecnico.md §4.2).
    platform.lifecycle.onPause(() => scene?.pause()),
    // M5 (fase 5a): o host online avisa os amigos quando a aba some (e encerra o PvP se voltar depois de 10 s).
    platform.lifecycle.onVisibility((visible) => scene?.driver?.setHidden(!visible, platform.now())),
  ];

  log(
    `[boot] BoboForces ${GAME_VERSION} "${GAME_CODENAME}" · ${platform.id} · render ${deps.createRenderer ? 'WebGL2' : 'nulo'}`,
  );
  hooks.onProgress?.(0.1);
  loadGameAssets(platform.assets, (f) => hooks.onProgress?.(0.1 + f * 0.8)).then(
    (loaded) => {
      if (disposed) return;
      fonts = loaded.fonts.fonts;
      uiAtlas = loaded.uiAtlas;
      renderer.setUiAtlas(loaded.uiAtlas);
      screen = 'title';
      // M2 (fase 4g): versão nova para quem já jogava: Novidades antes do título; instalação nova só marca como vista.
      const news = newsOnBoot(save.stats, GAME_VERSION);
      if (news === 'show') openNews('title');
      else if (news === 'silent') save.setStats(markNewsSeen(save.stats, GAME_VERSION));
    },
    (error: unknown) => fail(error),
  );
  frameHandle = platform.requestFrame(onFrame);

  return {
    get renderer(): Renderer {
      return renderer;
    },
    get screen(): GameScreen {
      return screen;
    },
    get paused(): boolean {
      return scene?.paused ?? false;
    },
    get wantsPointerLock(): boolean {
      return scene?.wantsPointerLock ?? false;
    },
    get frames(): number {
      return frames;
    },
    get match(): SceneDriver | null {
      return scene?.driver ?? null;
    },
    get scene(): Scene | null {
      return scene;
    },
    get debug(): GameDebugApi | null {
      return scene?.debug ?? null;
    },
    save,
    get onlineRoom(): OnlineRoom | null {
      return onlineFlow?.room ?? null;
    },
    receiveLink(hash: string): void {
      // M13 (Q2): o link de uma sala (`#sala=`) com o jogo aberto abre o Entrar com o código (no título ou no Online).
      if (/(^#|&)sala=/i.test(hash)) {
        if (deps.loadOnline) pendingRoomLink = hash;
        else log('[online] link de sala com o Online desligado nesta página');
        return;
      }
      pendingShareLink = hash;
    },
    get audio() {
      return { stats: mixer.stats, state: mixer.context?.state ?? 'none', sounds: soundCount, music: mixer.music };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      platform.cancelFrame(frameHandle);
      for (const unsubscribe of unsubscribes) unsubscribe();
      runner?.dispose();
      runner = null;
      scene?.dispose();
      scene = null;
      onlineFlow?.dispose();
      onlineFlow = null;
      if (wantsLock) hooks.releasePointerLock?.();
      renderer.setUiAtlas(null);
      renderer.dispose();
      setMenuSoundSink(null);
      mixer.dispose();
    },
  };
}
