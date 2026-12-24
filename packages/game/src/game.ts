import {
  BUILTIN_BOTS,
  COUCH_PLAYER_KEYS,
  DEBUT_PRESET,
  effectiveQuality,
  GAME_CODENAME,
  GAME_VERSION,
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
import type { Platform } from '@boboforces/platform-api';
import type { Renderer, ViewDesc } from '@boboforces/render/data';
import { createRng, hashCombine, type Disposable, type Unsubscribe } from '@boboforces/shared';
import {
  createDrawList,
  formatDecimal,
  createLoadingModel,
  createTestScreenModel,
  drawLoadingScreen,
  drawTestScreen,
  drawTitleLogo,
  COUCH_ACTION,
  couchScreen,
  type CouchSeatView,
  LAB_INTRO_ACTION,
  labIntroScreen,
  NEWS_ACTION,
  NEWS_ITEMS,
  newsScreen,
  paintSprite,
  registerStrings,
  MIN_TEXT,
  MIN_TOUCH_TARGET,
  resetDrawList,
  rotateScreen,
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
import type { UiThumbsLoader } from './thumbs.ts';
import type { BenchConfig, GameDebugApi, TestItem, TestRunner } from './bench/types.ts';
import type { SceneDriver } from './scene/scene-driver.ts';
import type { EndSeat, LocalSeat } from './scene/seats.ts';
import { createMenuController, setMenuSoundSink, tickMenuFrame, type UiFrame } from './menu.ts';
import { createMenuEntry } from './menu-entry.ts';
import { createCustomDraft, startButtonHeld } from './menu-memory.ts';
import type { SettingsFlow } from './settings-flow.ts';
import { presetSummary, rollSurprise } from './presets-ui.ts';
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
import { botCardLines, botDisplayName, copyName, newBotId } from './bot-card.ts';
import type * as EditorsModule from './editors.ts';
import type * as OnlineModule from './online-screens.ts';
import type { OnlineRoom, OnlineRooms, OnlineSession } from './online-api.ts';
import { trainingPreset } from './training.ts';
import { playableOn, soloViewMode } from './maps.ts';
import { colorName, setColorblindTeams, teamColorIndex } from './team-colors.ts';
import { factoryPresets } from './quick-match.ts';
import { createSaveStore, libraryCapsFor, STORAGE_RECIPE_LIMITS, type SaveStore } from './save-store.ts';
import { addMatch, addPlayTime, markNewsSeen, markTipSeen, migratedCount, newsOnBoot } from './stats.ts';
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

/** Ganchos da casca (todos opcionais; o Switch e os testes passam só o que têm). */
export interface GameHooks {
  /** Progresso do carregamento inicial, de 0 a 1 (barra do splash na web). */
  onProgress?(fraction: number): void;
  /** O primeiro frame do título, ou das Novidades do boot, foi desenhado (a web troca o splash pela canvas). */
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

export type GameScreen =
  | 'loading'
  | 'title'
  | 'news'
  | 'workshop'
  | 'lab'
  | 'labIntro'
  // M13 (E): o hub de Modos (e o briefing; o da sala do Online também). A Partida Rápida e a Mais modos saíram.
  | 'modes'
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
  /**
   * M13 (frente B, as miniaturas da UI): joga a receita agora, do título, com a semente dada (a mesma semente repete a
   * partida: a sim é determinística) e, com `spectate`, no Aquário (só bots). Não vira a última partida. Só para os
   * scripts de captura (`scripts/miniaturas.ts`, pelo `window.__bfDebug`); `false` fora do título.
   */
  playForPrint?(recipe: MatchRecipe, options?: { readonly spectate?: boolean; readonly seed?: number }): boolean;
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

/** M13 (E): o hub segue aberto (sem alocar por quadro). */
const HUB_OPEN: EditorsModule.ModesHubOutcome = { kind: 'open' };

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
  // M13 (Q4): o Reduzir efeitos que segue o sistema pega o `prefers-reduced-motion` aqui (no lugar do OU escondido).
  const save = createSaveStore(platform.storage, libraryCapsFor(platform.id), platform.features.reducedMotion);
  for (const w of save.loadWarnings) platform.diagnostics.appendLog(`[save] ${w.path}: ${w.code}`);
  // M2 (fase 7b): um mixer só para o jogo inteiro (a interface e a partida tocam nele). Sem áudio na plataforma, ele
  // existe mudo. Os MP3 do banco carregam depois do primeiro frame do título (`startSoundFiles`).
  const mixer = createMixer(platform.audio);
  let soundFiles: Promise<void> | null = null;
  let soundCount = 0;
  // M2 (fase 7c): os volumes dos Ajustes valem na hora (o `step` compara a referência do documento salvo) e os
  // menus tocam pelo mixer.
  let audioApplied: SettingsDocument | null = null;
  /** M13 (Q4): o modo para daltônicos que a tabela de cores usa agora. */
  let colorblindApplied = false;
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
  // M13 (E, AN4): só os itens da casca (o Switch e a prévia do título dele); a Cena-vitrine da web mora em Ajustes › Sobre.
  const extraItems: TitleExtraItem[] = testItems.map((item) => ({ id: item.id, labelKey: item.labelKey }));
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
  /** M7 (fase 9): a última partida pedida foi um Aquário (o "De novo" repete assim; M13: o ASSISTIR do briefing). */
  let lastSpectate = false;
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
      // M13 (Q3a): a partida recebida na Personalizada (o Voltar dela volta para onde o compartilhar abriu; colada na
      // própria Personalizada, ela troca a receita da tela).
      adjust: (preset) =>
        screen === 'custom'
          ? customFlow?.open({ recipe: preset })
          : openCustom(preset, screen === 'share' ? shareReturn : screen),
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
        // M13 (Q3a): o "Jogar contra" troca o time adversário da partida do JOGAR.
        limits: customLimits,
        base: currentPreset,
        // Revisão: as partidas que o aparelho não roda (o Royale Grande fora do PC) ficam fora da lista, como na Rápida.
        playable: playableHere,
      });
      workshopFlow.open(select, note);
      screen = 'workshop';
    });
  }

  // M2 (fase 5b): o Laboratório, o editor de um bot por vez. M13 (Q3a): a tela inteira mora no pedaço dos editores
  // (`lab-flow.ts`, no molde da Oficina); aqui só abre, volta para a Oficina e leva ao treino do Testar.
  let labFlow: EditorsModule.LabFlow | null = null;
  /** Testando o bot no Bobo Training (a volta da cena cai no Laboratório). */
  let labTesting = false;
  /** M2 (fase 6c): a cena aberta é o Meu Bobo (o Voltar dela leva ao menu principal). */
  let wardrobeOpen = false;
  /** M13 (E): a cena aberta é a Cena-vitrine pedida pelo Sobre (a volta é para os Ajustes). */
  let vitrineOpen = false;
  const allBotNames = (): Set<string> => new Set([...save.bots, ...factoryBots].map(botDisplayName));
  /** De fábrica: edita uma cópia nova (o original fica); dos seus: o próprio (salvar substitui). */
  function openLab(bot: BotDocument, fresh = false): void {
    labFlow ??= editors!.createLabFlow({
      platform,
      save,
      rng: botRng,
      factoryBots,
      usesGamepad: () => menuInput.lastDevice === 'gamepad',
    });
    labFlow.open(bot, fresh);
    screen = 'lab';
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

  // M2 (fase 4d): os Modos. M13 (E, AN1/AN2): o hub de Modos (`modes-hub.ts`, no pedaço dos editores: o catálogo, as
  // fileiras com miniatura e o briefing de cada modo) no lugar dos Modos, da Mais modos e da Partida Rápida. O mesmo hub,
  // com `room`, escolhe a partida da sala do Online.
  let modesHub: EditorsModule.ModesHubFlow | null = null;
  let roomHub: EditorsModule.ModesHubFlow | null = null;
  /** O hub na tela (o dos Modos ou o da sala). */
  let hub: EditorsModule.ModesHubFlow | null = null;
  /** Para onde o Voltar dos Modos leva: a casa ou o sofá (o da web e o lobby do Switch). */
  let modesReturn: 'title' | 'couch' = 'title';
  /** A sala do Online esperando a escolha do hub dela (`null` = o hub na tela é o dos Modos). */
  let roomPick: ((recipe: MatchRecipe | null, card: string) => void) | null = null;
  /** A partida da sala quando o hub dela abriu (a Personalizada da sala começa dela). */
  let roomRecipe: MatchRecipe = DEBUT_PRESET;
  /**
   * M13 (E): a partida em andamento veio dos Modos (o hub, o briefing, a Personalizada ou o Surpreenda-me abertos por
   * eles): o Sair volta aos Modos, e não à casa. `nextFromModes` é o pedido da próxima cena (`requestScene`).
   */
  let playingFromModes = false;
  let nextFromModes = false;
  /** As partidas salvas favoritas que existem (o Continuar do hub; o catálogo tira o que o aparelho não roda). */
  const favoritePresets = (): MatchRecipe[] =>
    save.presets.favorites
      .map((name) => save.presets.saved.find((p) => p.name === name))
      .filter((p): p is MatchRecipe => p !== undefined);
  function createHub(room: boolean): EditorsModule.ModesHubFlow {
    return editors!.createModesHubFlow({
      platform,
      recent: () => save.presets.recent,
      favorites: favoritePresets,
      reduceMotion: () => save.settings.accessibility.reduceShake,
      // O teto da linha Bots é o do perfil com os assentos do sofá (a sala: cada um no aparelho dele).
      seats: () => (!room && couchActive ? Math.max(1, couchSeats().length) : 1),
      ...(room ? { room: true } : {}),
    });
  }
  /**
   * Abre o hub dos Modos (o foco no card pedido; senão, no da última partida). `back` = de onde abriu (o Voltar leva para
   * lá); ausente = o de antes (a volta do Sair de uma partida dos Modos). Com o pedaço dos editores ainda chegando, a
   * casa diz "Abrindo…" (`syncOpening`) e o hub abre quando ele chegar, se o jogador ainda estiver onde pediu.
   */
  function openModes(options: EditorsModule.ModesHubOpen = {}, back?: 'title' | 'couch'): void {
    const from = screen;
    withEditors(() => {
      if (screen !== from) return;
      modesHub ??= createHub(false);
      if (back !== undefined) modesReturn = back;
      roomPick = null;
      hub = modesHub;
      modesHub.open(options);
      screen = 'modes';
    });
  }
  /** M13 (E): a sala do Online escolhe a partida pelo hub dela (`OnlineFlowDeps.pickMatch`). */
  function openRoomHub(
    recipe: MatchRecipe,
    card: string,
    done: (recipe: MatchRecipe | null, card: string) => void,
  ): void {
    const from = screen;
    withEditors(() => {
      if (screen !== from) return;
      roomHub ??= createHub(true);
      roomPick = done;
      roomRecipe = recipe;
      hub = roomHub;
      roomHub.open({ focusId: card, focus: recipe });
      screen = 'modes';
    });
  }
  /** A escolha da sala acabou (`null` = Voltar): de volta à sala, com a partida nova. */
  function finishRoomPick(recipe: MatchRecipe | null, card: string): void {
    const done = roomPick;
    roomPick = null;
    hub = null;
    screen = 'online';
    done?.(recipe, card);
  }
  /** M13 (E): a tela de agora é a casa ou o sofá (a volta de uma partida que pode seguir para os Modos)? */
  function backHome(): 'title' | 'couch' | null {
    return screen === 'title' ? 'title' : screen === 'couch' ? 'couch' : null;
  }
  /** O Voltar do hub dos Modos: a casa (o foco no MODOS) ou o sofá (o lobby do Switch, com o foco no COMEÇAR). */
  function leaveModes(): void {
    hub = null;
    // A LOCAL EDITION não tem título: a volta a ele cai no lobby (`enterLobby`), como toda tela de lá.
    if (localEdition) {
      screen = 'title';
      return;
    }
    if (modesReturn === 'couch' && couchActive) {
      couchStartPrev = true;
      couchSig = -1;
      screen = 'couch';
      return;
    }
    screen = 'title';
    titleMenu.focus(TITLE_ACTION.modes);
  }
  /** O + no card do Surpreenda-me: sorteia e joga, sem abrir a tela dele. */
  function playSurpriseNow(): void {
    withEditors(() => {
      surpriseFlow ??= editors!.createSurpriseFlow({ platform, rng: surpriseRng });
      surpriseFlow.open();
      surpriseFlow.act(editors!.SURPRISE_FLOW_ACTION.reroll);
      playPreset(surpriseFlow.play(), false, true);
    });
  }
  /** O que o hub pediu neste quadro (o dos Modos ou o da sala). */
  function followHub(r: EditorsModule.ModesHubOutcome): void {
    if (roomPick !== null) {
      // A sala: o COMEÇAR ("Usar na sala") e o + levam a partida para ela; o Surpreenda-me sorteia como antes; a
      // Personalizada é a da sala (`CustomLimits.room`), e o Voltar dela volta ao hub da sala.
      if (r.kind === 'back') finishRoomPick(null, '');
      else if (r.kind === 'play') finishRoomPick(r.recipe, r.entry);
      else if (r.kind === 'surprise') finishRoomPick(rollSurprise(surpriseRng), 'surprise');
      else if (r.kind === 'custom') {
        openCustom(r.recipe ?? roomRecipe, 'modes', (picked) => {
          if (picked !== null) finishRoomPick(picked, 'custom');
        });
      }
      return;
    }
    if (r.kind === 'back') leaveModes();
    else if (r.kind === 'play') {
      // O Bobo Training não vira a última partida (como antes); o ASSISTIR é o Aquário daquela partida (AN3).
      if (r.recipe.mode === 'training') playTraining(r.recipe, false, true);
      else playPreset(r.recipe, r.watch, true);
    } else if (r.kind === 'custom') {
      // O card Personalizada abre o rascunho da sessão (ou a última partida); o PERSONALIZAR, a partida do briefing.
      if (r.recipe === null) openCustom(customDraft.recipeOr(currentPreset()), 'modes', null, customDraft.tab);
      else openCustom(r.recipe, 'modes');
    } else if (r.kind === 'surprise') {
      if (r.play) playSurpriseNow();
      else openSurprise();
    } else openArsenal();
  }
  /**
   * M12 (fase 3): o rascunho da Personalizada aberta pelos Modos e a aba dele (na sessão; `menu-memory.ts`): o Voltar
   * guarda só se a receita ou a aba mudaram; qualquer partida começada limpa (`requestScene`).
   */
  const customDraft = createCustomDraft();
  /**
   * O perfil do aparelho com os jogadores locais de agora (a Personalizada não deixa passar o teto dele). M13 (E,
   * revisão): com o sofá aberto (o PERSONALIZAR dele, os Modos abertos por ele), os assentos contam, como na partida.
   */
  const customProfile = () =>
    selectPlatformProfile(platform.features.profileHint, couchActive ? Math.max(1, couchSeats().length) : 1);
  // M2 (fase 4e): Partida personalizada. M13 (Q3a): a tela inteira mora no pedaço dos editores (`custom-flow.ts`).
  let customFlow: EditorsModule.CustomFlow | null = null;
  let customReturn: GameScreen = 'title';
  /** M5 (fase 4c): aberta pela sala do Online: o Começar devolve a receita para a sala (`null` = Voltar). */
  let customDone: ((recipe: MatchRecipe | null) => void) | null = null;
  // M2 (fase 5b): os bots da Oficina entram na escolha do bot de cada time (lidos na hora: a Oficina muda).
  const customLimits = {
    get maxBots(): number {
      return customProfile().maxBots;
    },
    get maxViewM(): number {
      return customProfile().maxViewDistanceM;
    },
    // M13 (Q3a): o Royale Grande na linha Modo só no aparelho que o roda, com o teto dele (47 bots no PC).
    grandeBots: Math.max(0, selectPlatformProfile(platform.features.profileHint, 1).royaleGrandeMaxParticipants - 1),
    get savedBots(): readonly BotDocument[] {
      return save.bots;
    },
    get squads() {
      return save.squads;
    },
  };
  /** M13 (E): a Personalizada aberta pelos Modos (direto, ou pelo Surpreenda-me que eles abriram): o Sair volta a eles. */
  function customFromModes(): boolean {
    return customReturn === 'modes' || (customReturn === 'surprise' && surpriseReturn === 'modes');
  }
  /** M13 (Q3a): `editing` = o nome da partida salva aberta pela Oficina (o Salvar grava por cima). */
  function openCustom(
    recipe: MatchRecipe,
    back: GameScreen,
    done: ((recipe: MatchRecipe | null) => void) | null = null,
    tab = 0,
    editing?: string,
  ): void {
    const from = screen;
    withEditors(() => {
      // M5 (fase 4c): o pedaço dos editores chegou depois de o host já ter começado a partida: não abre por cima dela.
      // M12 (fase 3, revisão): vale para todo caminho (os Modos, o sofá): só abre com o jogador onde pediu.
      if (screen !== from) return;
      customFlow ??= editors!.createCustomFlow({
        platform,
        save,
        limits: customLimits,
        draft: customDraft,
        share: getShareFlow,
        usesGamepad: () => menuInput.lastDevice === 'gamepad',
      });
      customDone = done;
      customReturn = back;
      customFlow.open({
        recipe,
        tab,
        ...(done !== null ? { room: true } : {}),
        ...(editing ? { editing } : {}),
        ...(back === 'modes' ? { fromModes: true } : {}),
      });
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
          // M13 (E): o Escolher partida da sala abre o hub da sala (os cards que ela joga e a Personalizada dela).
          pickMatch: openRoomHub,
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
  /**
   * M13 (E, decisão menor revisável; pergunta AN7): o pedaço dos editores (as telas de edição, o hub de Modos e o
   * carregador das miniaturas) não conta na primeira partida (`ON_DEMAND_CODE` do size-check). Para isso valer na rede
   * lenta, o pedido automático espera o menu ficar na tela `EDITORS_IDLE_MS` e nunca sai com uma cena carregando: o
   * JOGAR logo de cara baixa a cena sozinho, e o pedaço vem depois que ela carregar. Quem abre uma tela dele (MODOS,
   * PERSONALIZAR, Ajustes, Oficina, Escolher partida) pede na hora (`withEditors`). O bench não pede.
   */
  const EDITORS_IDLE_MS = 1500;
  let editorsAutoAt = Number.POSITIVE_INFINITY;
  function autoLoadEditors(): void {
    if (editorsPromise !== null || platform.now() < editorsAutoAt) return;
    if (pendingScene !== null || (scene !== null && scene.phase !== 'running')) return;
    loadEditors();
  }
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
        // M13 (frente A): as miniaturas da UI vêm com o pedaço (depois do 1º quadro do menu).
        if (menuReady) startThumbs();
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
    // M13 (E): a tela pedida espera o pedaço (a casa, o sofá e a sala dizem "Abrindo…" até ela abrir).
    if (editorsAfter === null) log('[game] abrindo: esperando o pedaço dos editores');
    editorsAfter = then;
    loadEditors();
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
        // M13 (E, AN4): a Cena-vitrine saiu do título da web para Ajustes › Sobre (no Switch, o TESTES fica).
        ...(platform.id === 'web' && deps.loadScene ? { vitrine: true } : {}),
      });
      settingsFlow.open(menuInput.lastDevice);
      screen = 'settings';
    });
  }
  /** M12 (fase 3, revisão): de onde o Surpreenda-me abriu (a casa, os Modos ou o lobby): o voltar leva para lá. */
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
  /** M13 (frente B): a semente pedida pelo `playForPrint` (vale para a próxima cena só). */
  let printSeed: number | null = null;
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
    // M14: sem mais frames, a cena não para os laços sozinha. Ela pode ser a causa do erro: um segundo não esconde o 1º.
    try {
      scene?.pause();
    } catch {
      // o primeiro erro já foi para o registro
    }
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
    // M13 (E): MODOS ou PERSONALIZAR pedidos com o pedaço dos editores ainda chegando: "Abrindo…".
    const opening = editorsAfter !== null;
    if (opening) sig |= 1 << 27;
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
        ...(opening ? { opening: true } : {}),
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
      } else if (a === COUCH_ACTION.modes) openModes({}, 'couch');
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
    } else if (a === COUCH_ACTION.modes) {
      // M13 (E): o MODOS do sofá da web abre o hub com os assentos (o teto da linha Bots é o do sofá); o Voltar volta.
      openModes({}, 'couch');
    } else if (a === COUCH_ACTION.custom && couchPresets[couchPreset]) {
      // M13 (E): o PERSONALIZAR abre a Personalizada com a partida do painel (o Voltar volta ao sofá; o COMEÇAR joga com
      // os assentos).
      openCustom(couchPresets[couchPreset]!, 'couch');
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
    // M13 (E): só a partida pedida pelos Modos volta a eles no Sair (o pedido vale para esta cena só).
    const fromModes = nextFromModes;
    nextFromModes = false;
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
    if (recipe !== null && recipe.mode !== 'training') testWeapon = -1;
    matches++;
    playingFromModes = fromModes;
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
    // M14 (G): com a escada sorteada do Gun Game, a semente é ao acaso (a contada daria a mesma na 1ª partida). A hora
    // do pedido (em µs) entra na conta: no Switch o boot varia pouco, e a do `onlineRng` sai do boot.
    const localSeed =
      recipe?.gunGame?.ladder !== undefined
        ? hashCombine(onlineRng.nextU32(), Math.floor(platform.now() * 1000) >>> 0)
        : 0x6b0b0 + matches * 0x9e37;
    pendingScene = {
      kind,
      bench,
      benchWarnings: bench ? (deps.benchWarnings ?? []) : [],
      seed: online ? online.seed : bench ? bench.seed : (printSeed ?? localSeed) >>> 0,
      convention,
      device: p1 ? p1.kind : menuInput.lastDevice,
      gamepad: p1?.kind === 'gamepad' ? p1.index : menuInput.lastGamepad,
      ...(recipe ? { recipe } : {}),
      ...(calibrate ? { calibrate: true } : {}),
      ...(seats.length >= 1 ? { seats } : {}),
      ...(online ? { online: online.session } : {}),
      ...(spectate ? { spectate: true } : {}),
      ...(testWeapon >= 0 ? { weapon: testWeapon } : {}),
      ...(kind === 'arsenal' && editors !== null ? { arsenal: editors.createArsenal } : {}),
    };
    printSeed = null;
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
    // M14 (T): a partida com escada mostra o Gun Game com o pedaço dos editores: no loading, espera por ele.
    const ladder = request.recipe?.weapons?.ladder !== undefined;
    if (ladder && editors === null && deps.loadEditors) {
      loadEditors();
      return;
    }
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
          // M13 (Q4): a partida abandonada soma o tempo de jogo.
          playTime: (s) => save.setStats(addPlayTime(save.stats, s)),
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
      ladder && editors !== null ? { ...request, gunGame: editors.createGunGameHud } : request,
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
    // M13 (frente A): as miniaturas que chegaram durante a partida entram agora.
    thumbs?.flush();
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
    if (vitrineOpen) {
      // M13 (E, AN4): a Cena-vitrine aberta pelo Sobre volta aos Ajustes (na aba Sobre, que eles lembram).
      vitrineOpen = false;
      screen = 'title';
      openSettings();
      return;
    }
    if (labTesting) {
      labTesting = false;
      labFlow?.tested(report);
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
  /**
   * M13 (Q4): o card sai no Sair de qualquer partida depois da 1ª terminada (antes, só com exatamente 1: quem emendava
   * De novo na 1ª nunca via) e também na volta ao sofá com 1 jogador (a casa do Switch). Ele vem depois do Sair (o Sair
   * termina de sair; o card abre no título ou no sofá), e o Agora não volta para onde o Sair ia.
   */
  let labIntroFrom: 'title' | 'couch' = 'title';
  function maybeLabIntro(): void {
    const where = screen === 'title' ? 'title' : screen === 'couch' && couchSeats().length <= 1 ? 'couch' : null;
    if (where === null || save.stats.totals.matches < 1) return;
    if (save.stats.onboarding.tipsSeen.includes(LAB_INTRO_SEEN)) return;
    save.setStats(markTipSeen(save.stats, LAB_INTRO_SEEN));
    const jorge = factoryBots.find((b) => b.id === 'jorge-the-immortal')!;
    labIntroMenu.setRoot(labIntroScreen.build({ name: botDisplayName(jorge), lines: botCardLines(jorge) }));
    labIntroFrom = where;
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

  /**
   * M2 (fase 4c): joga um preset: ele vira o último (o do JOGAR) e a partida começa com semente nova. M13 (E):
   * `fromModes` = pedido pelos Modos (o Sair volta a eles).
   */
  function playPreset(preset: MatchRecipe, spectate = false, fromModes = false): void {
    playingPreset = preset;
    nextFromModes = fromModes;
    // M13 (D, revisão): qualquer partida (o JOGAR, os Modos, o sofá) vira a 1ª das últimas: o ◀ ▶ volta a ela.
    home.index = 0;
    // M7 (fase 9): o Aquário não vira o último preset (o JOGAR continua sendo a última partida jogada). M11 (fase 5,
    // revisão): nem o que o aparelho recusa (o `requestScene` volta ao título com o aviso).
    if (!spectate && playableHere(preset)) save.pushRecent({ ...preset, seed: 0 });
    requestScene('play', null, preset, false, null, spectate);
  }

  /** M14 (E): a arma do Testar: a do Treino que o Arsenal abre e a do Arsenal na volta dele (-1 = nenhuma). */
  let testWeapon = -1;
  /** O Arsenal é uma cena pedida pelos Modos: o Voltar dele cai no card dele. */
  function openArsenal(): void {
    nextFromModes = true;
    requestScene('arsenal', null);
  }

  /** M2 (fase 5d): o treino não vira o último preset (o JOGAR continua sendo a última partida). */
  function playTraining(preset: MatchRecipe, calibrate = false, fromModes = false): void {
    playingPreset = preset;
    nextFromModes = fromModes;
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

  /**
   * M12 (fase 3): o "Abrindo…" do título segue o pedaço pedido (refaz a tela só quando muda). M13 (E): o MODOS da casa
   * também espera por ele (o hub mora no pedaço dos editores, que é sob demanda): a casa diz "Abrindo…" até o hub abrir.
   */
  function syncOpening(): void {
    const busy = editorsAfter !== null || onlineLoading;
    if (busy !== openingShown) {
      openingShown = busy;
      refreshTitle();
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
      // M13 (Q4): o ajuste já traz o do sistema (`createSaveStore`); o jogador pode desligar.
      save.settings.accessibility.reduceShake,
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
    // M13 (Q4): as cores dos times para daltônicos (o menu e a próxima partida leem da tabela). Revisão: nunca no meio
    // da partida (as cores dela são montadas no começo, e o resultado diria "Ciano" de um time pintado de Verde).
    const colorblindNow = save.settings.accessibility.colorblindTeams;
    if (screen !== 'scene' && colorblindNow !== colorblindApplied) {
      colorblindApplied = colorblindNow;
      setColorblindTeams(colorblindNow);
    }
    // M2 (fase 8c): a versão nova baixada pelo service worker só vale no título (GDD §2), nunca no meio da partida.
    if (screen === 'title' && !deps.bench && platform.updates?.ready) {
      log('[game] versão nova: aplicando no título');
      platform.updates.apply();
    }
    // M9 (fase 0, revisão): o pedaço dos editores (onde moram os Ajustes) é pedido em qualquer tela de menu, não só no
    // título (com as Novidades no boot ele já vem). M13 (E, AN7): o pedido automático espera o menu parado e a cena
    // carregada (`autoLoadEditors`); um clique em Ajustes pede na hora.
    if (screen !== 'loading' && screen !== 'error') autoLoadEditors();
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
    // M13 (Q3b): o quadro dos menus (a tela que pulou quadros, como a pausa que reabre, fecha o portão do hover).
    tickMenuFrame();
    frameMs = intervalMs;
    // M12 (fase 3): o +/Start (borda de subida) começa a Personalizada e o Surpreenda-me (M13: e o card ou o briefing do
    // hub de Modos). Só lido nessas telas; fora delas conta como apertado, para o + que entrou segurado não começar nada.
    let startPressed = false;
    if (screen === 'modes' || screen === 'custom' || screen === 'surprise') {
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
        else if (action === TITLE_ACTION.modes) openModes({}, 'title');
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
        // Refino R3b (#79): os itens de teste da casca (bench, controles, teclado, áudio). M13 (E): a Cena-vitrine da web saiu\n        // daqui para Ajustes › Sobre.
        const nav = testsMenu.update(menuInput, raw, u);
        const action = nav.activated;
        if (nav.back || action === TEST_LIST_ACTION.back) screen = 'title';
        else if (action !== null && action.startsWith(TITLE_ACTION_TEST_PREFIX)) {
          const id = action.slice(TITLE_ACTION_TEST_PREFIX.length);
          const item = testItems.find((i) => i.id === id);
          if (item) startTest(item);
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
        if (nav.back || a === LAB_INTRO_ACTION.later) screen = labIntroFrom;
        else if (a === LAB_INTRO_ACTION.open) openWorkshop();
        else if (a === LAB_INTRO_ACTION.test) {
          // Testar o Jorge: o treino com ele; na volta, o título (M13: ou o sofá).
          screen = labIntroFrom;
          playTraining(trainingPreset([{ ref: 'builtin:jorge-the-immortal', count: 1 }]));
        }
        if (screen === 'labIntro') {
          labIntroMenu.draw(list, u);
          presentMenu();
        }
        break;
      }
      case 'lab': {
        // M13 (Q3a): a tela mora no pedaço dos editores (`lab-flow.ts`).
        const r = labFlow!.frame(menuInput, raw, u, list);
        if (r.kind === 'back') openWorkshop(r.select, r.note);
        else if (r.kind === 'test') {
          // O bot vai embutido no treino (sem salvar), junto dos alvos; na volta, o editor continua de onde estava.
          labTesting = true;
          playTraining(trainingPreset([{ ref: `embedded:${r.bot.id}`, count: 1 }], [r.bot]));
        } else presentMenu();
        break;
      }
      case 'share': {
        // M8 (fase 1): compartilhar e receber; ao fechar, volta de onde veio (o bot salvo aparece na Oficina).
        const r = shareFlow!.frame(menuInput, raw, u, list);
        if (!r.open) {
          if (screen === 'share') screen = shareReturn;
          // Do link da carga, o bot (ou esquadrão) salvo aparece na Oficina.
          if (screen === 'title' && r.savedBot !== null) openWorkshop(r.savedBot, r.note);
        } else {
          presentMenu();
        }
        break;
      }
      case 'workshop': {
        const r = workshopFlow!.frame(menuInput, raw, u, list);
        if (r.kind === 'back') screen = 'title';
        else if (r.kind === 'lab') openLab(r.bot, r.fresh === true);
        // M13 (Q3a): a partida salva (Jogar; Editar abre a Personalizada) e o "Jogar contra" (foco no Começar).
        else if (r.kind === 'play') playPreset(r.recipe);
        else if (r.kind === 'custom') openCustom(r.recipe, 'workshop', null, 0, r.editing);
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
      case 'custom': {
        // M13 (Q3a): a tela mora no pedaço dos editores; o rascunho e o 2º Voltar são dela.
        const r = customFlow!.frame(menuInput, raw, u, list, startPressed);
        if (r.kind === 'back' || (r.kind === 'start' && customDone !== null)) {
          // M5 (fase 4c): da sala do Online, o "Usar na sala" leva a receita de volta (o Voltar, nada).
          const done = customDone;
          customDone = null;
          screen = customReturn;
          // M13 (Q3a, revisão): de volta à Oficina, a lista mostra o que a Personalizada salvou.
          if (screen === 'workshop') workshopFlow?.refresh();
          done?.(r.kind === 'start' ? r.recipe : null);
        } else if (r.kind === 'start') playPreset(r.recipe, false, customFromModes());
        else if (r.kind === 'watch') playPreset(r.recipe, true, customFromModes());
        else presentMenu();
        break;
      }
      case 'modes': {
        // M13 (E): o hub de Modos (ou o da sala): o + começa o card com o foco ou o briefing aberto, na hora.
        const h = hub!;
        let r: EditorsModule.ModesHubOutcome = startPressed ? h.start() : HUB_OPEN;
        if (r.kind === 'open') r = h.frame(menuInput, raw, u, list, frameMs);
        if (r.kind === 'open') presentMenu();
        else followHub(r);
        break;
      }
      case 'surprise': {
        // M12 (fase 3): o +/Start joga o sorteio da tela, como o Jogar.
        if (startPressed) {
          playPreset(surpriseFlow!.play(), false, surpriseReturn === 'modes');
          break;
        }
        const r = surpriseFlow!.frame(menuInput, raw, u, list);
        if (r.kind === 'back') screen = surpriseReturn;
        else if (r.kind === 'play') playPreset(r.recipe, false, surpriseReturn === 'modes');
        // M13 (Q3a): "Ajustar regras" abre a Personalizada com o sorteio (o Voltar dela volta ao sorteio).
        else if (r.kind === 'custom') openCustom(r.recipe, 'surprise');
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
        else if (r === 'vitrine') {
          // M13 (E, AN4): a Cena-vitrine do Sobre (a volta é para os Ajustes).
          vitrineOpen = true;
          requestScene('vitrine', null);
        }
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
        // M14 (T): ainda aqui: o código da cena (web: o chunk do `import()`) ou, no Gun Game, o pedaço dos editores.
        if (pendingScene !== null) {
          // M13 (E): com a miniatura do mapa (`map:<id>`; a chapa enquanto as páginas não chegam).
          drawLoadingScreen(list, fonts, pendingLoading, u.width, u.height, {
            minTextPx: u.options.minTextPx ?? MIN_TEXT.phone,
            safeArea: platform.graphics.safeArea,
            sprite: paintSprite,
          });
          renderer.renderViews(NO_VIEWS);
          renderer.drawUi(list);
        }
      }
      const signal = scene !== null ? scene.frame(dt, raw, menuInput, u, list, intervalMs) : 'none';
      if (signal === 'leave') leaveScene(true);
      else if (signal === 'quit') {
        // M13 (E): a partida que veio dos Modos volta a eles (o foco no card dela; o Voltar deles leva à casa ou ao
        // sofá); a da casa volta à casa.
        // Revisão: o "Conheça o Laboratório" vem antes (a 1ª partida jogada pelos Modos também o mostra); os Modos só
        // abrem se ele não abriu.
        const toModes = playingFromModes;
        const tested = testWeapon >= 0 && scene!.weapon === undefined;
        leaveScene();
        // M14 (E): do Testar, de volta ao Arsenal, na mesma arma.
        if (tested) openArsenal();
        else {
          testWeapon = -1;
          maybeLabIntro();
          if (toModes && backHome() !== null) openModes();
        }
      } else if (signal === 'again' || signal === 'easier' || signal === 'harder') {
        // M2 (fase 2e): De novo / Mais fácil / Mais difícil: a mesma partida com semente nova, um passo de nível.
        const level = scene!.level;
        const next = signal === 'easier' ? stepLevel(level, -1) : signal === 'harder' ? stepLevel(level, 1) : level;
        const preset = playingPreset ?? currentPreset();
        const fromModes = playingFromModes;
        leaveScene();
        // M2 (fase 4c): o nível novo vale para todos os bots de nível do preset, e ele vira o último.
        playPreset(withPresetLevel(preset, next), lastSpectate, fromModes);
      } else if (signal === 'rules') {
        // M2 (fase 4e): Mudar regras abre a Partida personalizada com o preset desta partida (e o sofá acaba).
        const preset = playingPreset ?? currentPreset();
        closeCouch();
        leaveScene();
        // M3 (fase 6b): também no Bobo Zombies (a Partida personalizada sabe as regras dele).
        openCustom(preset, 'title');
      } else if (signal === 'save') {
        const preset = playingPreset ?? currentPreset();
        withEditors(() => void editors!.saveCustomPreset(save, preset));
      } else if (signal === 'nemesis') saveNemesis();
      else if (signal === 'modes') {
        // M13 (Q4, E): Outro modo: o hub de Modos com o foco no card da partida que acabou (o Voltar dele leva à casa,
        // ou ao sofá de onde ela veio).
        const preset = playingPreset;
        leaveScene();
        const back = backHome();
        if (back !== null) openModes({ focus: preset }, back);
      } else if (signal === 'test') {
        testWeapon = scene!.weapon ?? -1;
        leaveScene();
        playTraining(trainingPreset(), false, true);
      } else if (signal === 'calibrate') {
        // M13 (Q4): o Calibrar mira do resultado da 1ª partida: o Bobo Training calibrando, como o dos Ajustes.
        leaveScene();
        playTraining(trainingPreset(), true);
      } else if (signal === 'lab') {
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

  /**
   * M13 (frente A): as miniaturas da UI chegam depois do menu, pelo carregador do pedaço das telas de edição (fora do
   * chunk do menu), e trocam o atlas (a cena recebe pelo `swapRenderer`). Com a partida rodando, esperam o
   * `leaveScene`. O bench mede sem elas (o upload do atlas no meio do loading mudaria o `loading_ms`).
   */
  let thumbs: UiThumbsLoader | null = null;
  function startThumbs(): void {
    if (disposed || !editors || deps.bench || thumbs !== null) return;
    thumbs = editors.createUiThumbsLoader(
      platform.assets,
      () => uiAtlas,
      (atlas) => {
        uiAtlas = atlas;
        renderer.setUiAtlas(atlas);
      },
      log,
      () => scene?.phase === 'running',
    );
    thumbs.start();
  }

  /** O splash da casca já saiu. */
  let coverLifted = false;

  /**
   * O primeiro frame do título (ou do aviso de retrato por cima dele). O splash sai também nas Novidades do boot: quem
   * vem de outra versão abre nelas e ficava preso no CARREGANDO. O resto (som, link de sala) espera o título.
   */
  function checkMenuReady(): void {
    if (menuReady) return;
    const home = screen === (localEdition ? 'couch' : 'title');
    if (!coverLifted && (home || screen === 'news')) {
      coverLifted = true;
      hooks.onMenuReady?.();
    }
    if (!home) return;
    menuReady = true;
    log(`${MENU_READY_MARKER} ${Math.round(platform.now() - bootAt)} ms`);
    void startSoundFiles();
    pickAutoQuality();
    // M13 (E, AN7): o pedaço dos editores não é pedido aqui (`autoLoadEditors`); se ele já chegou (um Ajustes aberto
    // nas Novidades do boot), as miniaturas começam agora.
    if (editors !== null) startThumbs();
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
      // M13 (E, AN7): o pedaço dos editores é pedido com o menu parado (`autoLoadEditors`); o bench não pede.
      if (!deps.bench) editorsAutoAt = platform.now() + EDITORS_IDLE_MS;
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
    playForPrint(recipe, options = {}): boolean {
      if (disposed || screen !== 'title') return false;
      printSeed = options.seed ?? null;
      playingPreset = recipe;
      requestScene('play', null, recipe, false, null, options.spectate === true);
      return true;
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
      thumbs?.dispose();
      renderer.setUiAtlas(null);
      renderer.dispose();
      setMenuSoundSink(null);
      mixer.dispose();
    },
  };
}
