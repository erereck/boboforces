import * as EDITORS from './editors.ts';
import * as ONLINE from './online-screens.ts';
import type { OnlineMatchStart, OnlineRoom, OnlineRoomChoice, OnlineRooms, OnlineSession } from './online-api.ts';
import { readFileSync } from 'node:fs';
import { createMixer } from '@boboforces/audio';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHeadlessMatch } from '@boboforces/ai';
import {
  builtinBot,
  builtinBotRef,
  DEBUT_PRESET,
  DEFAULT_BOBO,
  DEFAULT_SETTINGS,
  EMPTY_STATS,
  createFigureGameTable,
  decodeMap,
  FIGURE_BOT_ROTATION,
  FIGURE_GRIP,
  FIGURE_LOOK_DEFAULT,
  FIGURE_MODE,
  FIGURE_POSTURE_INFO,
  FIGURE_PRESETS,
  FIGURE_SKIN_BYTES,
  FIGURE_SKIN_LAYERS,
  FIGURE_STANCE,
  figurePosture,
  GAME_VERSION,
  ISSUE_CODES,
  MATCH_RECIPE_FORMAT,
  normalizeFigureLook,
  PLATFORM_PROFILES,
  SKIN_LAYER_RESERVE,
  type FigureGameTable,
  type FigureLook,
  type MatchRecipe,
} from '@boboforces/format';
import {
  createRawInputState,
  DEFAULT_TOUCH_LAYOUT,
  keyIndex,
  MOUSE_BUTTON,
  PAD_BUTTON,
  placeTouchButton,
  type RawInputState,
  type TouchButtonRect,
} from '@boboforces/input';
import type { Platform, PlatformId, TextInputListener } from '@boboforces/platform-api';
import { ACTOR_KIND, NO_FIGURE, type ActorBuffer } from '@boboforces/render/data';
import { hashToHex } from '@boboforces/shared';
import {
  entityIndex,
  WEAPON_CODE,
  ENTITY_FLAG,
  ENTITY_KIND,
  expandRecipe,
  figurePostureOf,
  weaponDef,
  weaponGrip,
  type Sim,
} from '@boboforces/sim';
import {
  BUTTON,
  layoutTree,
  LOADING_STEPS,
  measureText,
  MIN_TEXT,
  MIN_TOUCH_TARGET,
  moveFocus,
  OPTION,
  parseFontPack,
  shareScreen,
  STRINGS_EDITORS_PT_BR,
  STRINGS_EXTRA_PT_BR,
  t as t_,
  uiScale,
  type StringKey,
  type TestScreenModel,
  type UiNode,
} from '@boboforces/ui';
import { buildTestArena } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { GAME_ASSETS, loadGameAssets } from './assets.ts';
import { BENCH_DEFAULTS, type BenchConfig, type TestItem } from './bench/types.ts';
import { verticalFov } from './camera.ts';
import { MENU_READY_MARKER, startGame, type Editors, type GameDeps, type GameHandle } from './game.ts';
import { createLocalDriver } from './local-driver.ts';
import { createNullRenderer } from './null-renderer.ts';
import { factoryPresets } from './quick-match.ts';
import { pauseScreen, playersScreen } from './pause.ts';
import type { BatteryReading, Scene, SceneBundle, SceneRequest, SceneSignal } from './scene-api.ts';
import { createConstrutoLoader } from './scene/load.ts';
import { SCENE_MODULE } from './scene/index.ts';
import { aquariumPauseItems } from './scene/aquarium.ts';
import { CURTAIN } from './scene/curtain.ts';
import { trainingPauseItems } from './scene/mode-brief.ts';
import {
  createSceneFigures,
  FIGURE_DEFAULT_LOOK,
  figureSetKey,
  planFigureSkins,
  type FigureSkinSet,
  type SceneFigures,
  type SceneFiguresInput,
} from './scene/figures.ts';
import { profileFor, sceneRecipe } from './scene/match.ts';

// --- Plataforma falsa: relógio e frames manuais, input controlado pelo teste, assets lidos de assets-src/ pela
// --- mesma tabela (`runtime-assets.json`) que a web e o Switch usam.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
  preload: string[];
};

function readRuntimeAsset(path: string): Uint8Array {
  const source = RUNTIME.files[path];
  if (!source) throw new Error(`asset desconhecido: ${path}`);
  return new Uint8Array(readFileSync(join(ROOT, 'assets-src', source)));
}

interface FakePlatform extends Platform {
  /** Estado bruto que o próximo `poll` entrega (o teste mexe nele). */
  readonly rawNext: RawInputState;
  readonly logLines: string[];
  exits: number;
  readonly framesPending: number;
  pump(n: number, frameMs?: number): void;
  /** Aperta e solta uma tecla em dois frames (o mapeador vê a borda). */
  tap(code: string): void;
  firePause(): void;
}

function createFakePlatform(
  opts: { id?: PlatformId; brokenAssets?: boolean; store?: Readonly<Record<string, string>> } = {},
): FakePlatform {
  const noop = (): (() => void) => () => {};
  // M2 (fase 4g): o save pode já vir preenchido (um jogador que atualizou o jogo).
  const store = new Map<string, string>(Object.entries(opts.store ?? {}));
  const pauseListeners = new Set<() => void>();
  const callbacks = new Map<number, (nowMs: number) => void>();
  const rawNext = createRawInputState();
  rawNext.surfaceWidth = 1280;
  rawNext.surfaceHeight = 720;
  const id = opts.id ?? 'web';
  let now = 1000;
  let nextHandle = 1;
  const load = (path: string): Uint8Array => {
    if (opts.brokenAssets) throw new Error(`asset ausente: ${path}`);
    return readRuntimeAsset(path);
  };

  const platform: FakePlatform = {
    id,
    features: {
      profileHint: id === 'switch' ? 'switch' : 'pc',
      touch: false,
      keyboardMouse: id !== 'switch',
      reducedMotion: false,
      canExit: id === 'switch',
    },
    graphics: {
      kind: 'webgl2',
      context: null,
      canvas: null,
      width: 1280,
      height: 720,
      pixelRatio: 1,
      safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      onResize: noop,
    },
    storage: {
      get: (k) => store.get(k) ?? null,
      set: (k, v) => void store.set(k, v),
      remove: (k) => void store.delete(k),
      keys: () => [...store.keys()],
      getBackup: () => null,
      flush: async () => {},
    },
    assets: {
      loadBytes: async (path) => load(path),
      loadText: async (path) => new TextDecoder().decode(load(path)),
    },
    files: null,
    textInput: { available: false, open: () => null },
    lifecycle: {
      onPause: (listener) => {
        pauseListeners.add(listener);
        return () => pauseListeners.delete(listener);
      },
      onResume: noop,
      onVisibility: noop,
      setInMatch: () => {},
    },
    diagnostics: {
      collectReport: async () => ({
        platform: id,
        system: 'teste',
        screen: { width: 1280, height: 720, pixelRatio: 1 },
        gpu: 'nenhuma',
        glLimits: {},
        storagePersisted: null,
        extra: {},
      }),
      appendLog: (line) => void platform.logLines.push(line),
      // M4 (fase 7a): o Switch mede o heap (a linha [mem] por minuto de partida).
      ...(id === 'switch' ? { memoryUsage: () => ({ usedHeapBytes: 41_200_000, heapLimitBytes: 537_000_000 }) } : {}),
    },
    input: {
      poll(out) {
        out.keys.set(rawNext.keys);
        out.mouseDX = rawNext.mouseDX;
        out.mouseDY = rawNext.mouseDY;
        out.mouseButtons = rawNext.mouseButtons;
        out.pointerLocked = rawNext.pointerLocked;
        out.surfaceWidth = rawNext.surfaceWidth;
        out.surfaceHeight = rawNext.surfaceHeight;
        out.pixelRatio = 1;
        // M3 (fase 1b): os controles que o teste liga (o sofá).
        for (let i = 0; i < rawNext.gamepads.length; i++) {
          const src = rawNext.gamepads[i]!;
          const dst = out.gamepads[i]!;
          dst.connected = src.connected;
          dst.id = src.id;
          dst.buttons.set(src.buttons);
          dst.axes.set(src.axes);
        }
        rawNext.mouseDX = 0;
        rawNext.mouseDY = 0;
      },
      vibrate: () => {},
    },
    audio: null,
    online: null,
    now: () => now,
    requestFrame(callback) {
      const handle = nextHandle++;
      callbacks.set(handle, callback);
      return handle;
    },
    cancelFrame(handle) {
      callbacks.delete(handle);
    },
    exit() {
      platform.exits++;
    },
    rawNext,
    logLines: [],
    exits: 0,
    get framesPending() {
      return callbacks.size;
    },
    pump(n, frameMs = 1000 / 60) {
      for (let i = 0; i < n; i++) {
        now += frameMs;
        const pending = [...callbacks.values()];
        callbacks.clear();
        for (const cb of pending) cb(now);
      }
    },
    tap(code) {
      const k = keyIndex(code);
      rawNext.keys[k] = 1;
      platform.pump(1);
      rawNext.keys[k] = 0;
      platform.pump(1);
    },
    firePause() {
      for (const listener of pauseListeners) listener();
    },
  };
  return platform;
}

/** Deixa as promessas do carregamento (assets, cena) andarem. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/** A cena vem direto (como no Switch: um arquivo só). */
const loadScene = (): Promise<SceneBundle> => Promise.resolve({ module: SCENE_MODULE });
/** M3: as telas de edição direto (como no Switch). */
const loadEditors = (): Promise<Editors> => Promise.resolve(EDITORS);

async function bootToTitle(
  id: PlatformId = 'web',
  extra: {
    testItems?: readonly TestItem[];
    localEdition?: boolean;
    workshopFiles?: () => readonly { name: string; text: string }[];
    battery?: () => BatteryReading | null;
    /** M13 (E): a cena com o sinal de mentira (`signalScene`). */
    loadScene?: () => Promise<SceneBundle>;
  } = {},
  store: Readonly<Record<string, string>> = {},
) {
  const platform = createFakePlatform({ id, store });
  const events: string[] = [];
  const game = startGame({
    platform,
    createRenderer: null,
    nullRenderer: createNullRenderer,
    loadScene,
    loadEditors,
    ...extra,
    hooks: {
      onMenuReady: () => events.push('menuReady'),
      onError: (e) => events.push(`error ${String(e)}`),
      requestPointerLock: () => events.push('lock'),
      releasePointerLock: () => events.push('unlock'),
    },
  });
  platform.pump(2);
  await settle();
  platform.pump(2);
  await editorsArrive(platform);
  return { platform, game, events };
}

/**
 * M13 (E, AN7): o pedido automático do pedaço dos editores espera o menu parado (`EDITORS_IDLE_MS`, 1,5 s): um quadro
 * longo passa da espera, e as promessas deixam o pedaço chegar (como quem fica no título um pouco).
 */
async function editorsArrive(platform: FakePlatform): Promise<void> {
  platform.pump(1, 1600);
  await settle();
  platform.pump(2);
}

/** M13 (E, AN7): o pedaço dos editores que só chega quando o teste solta (`release`); `calls` conta os pedidos. */
function slowEditors(): { load: () => Promise<Editors>; release(): void; readonly calls: number } {
  let calls = 0;
  let resolve: ((m: Editors) => void) | null = null;
  const pending = new Promise<Editors>((done) => (resolve = done));
  return {
    load: () => {
      calls++;
      return pending;
    },
    release: () => resolve!(EDITORS),
    get calls() {
      return calls;
    },
  };
}

/**
 * M13 (E): a cena de verdade com um sinal posto pelo teste (o "Outro modo" do resultado, o Sair): o próximo quadro dela
 * devolve o sinal, como se o botão tivesse sido apertado.
 */
function signalScene(): { loadScene: () => Promise<SceneBundle>; send(signal: SceneSignal): void } {
  let pending: SceneSignal | null = null;
  const module: typeof SCENE_MODULE = {
    ...SCENE_MODULE,
    createScene(host, request) {
      const scene = SCENE_MODULE.createScene(host, request);
      const frame: Scene['frame'] = (...args) => {
        const out = scene.frame(...args);
        if (pending === null) return out;
        const signal = pending;
        pending = null;
        return signal;
      };
      return Object.create(scene, { frame: { value: frame } }) as Scene;
    },
  };
  return { loadScene: () => Promise.resolve({ module }), send: (signal) => void (pending = signal) };
}

/** Frames + promessas até a cena ficar pronta (o loading roda dentro dos frames). */
async function untilRunning(platform: FakePlatform, game: GameHandle): Promise<void> {
  for (let i = 0; i < 200 && game.scene?.phase !== 'running'; i++) {
    platform.pump(1);
    await settle();
  }
  expect(game.scene?.phase).toBe('running');
}

/**
 * Refino R3b (#79): do título até um botão e confirma. M13 (D): a casa: JOGAR e, embaixo, MODOS | SURPREENDA-ME e SOFÁ
 * (| ONLINE) | OFICINA; no canto de cima (↑ do JOGAR), MEU BOBO | AJUSTES e, com itens da casca ou o Sair (a casa do
 * Switch sem o lobby), uma 2ª linha embaixo deles (TESTES | SAIR): o ↓ do MEU BOBO vai ao 1º dela.
 */
const TITLE_TO = {
  modes: ['ArrowDown'],
  couch: ['ArrowDown', 'ArrowDown'],
  bobo: ['ArrowUp'],
  lab: ['ArrowDown', 'ArrowRight', 'ArrowDown'],
  settings: ['ArrowUp', 'ArrowRight'],
  besideSettings: ['ArrowUp', 'ArrowDown'],
} as const;
function titleTo(platform: { tap(code: string): void }, where: keyof typeof TITLE_TO): void {
  for (const k of TITLE_TO[where]) platform.tap(k);
  platform.tap('Enter');
}

describe('startGame (NullRenderer)', () => {
  it('carrega as fontes, chega ao título e grava o marcador do menu uma vez', async () => {
    const { platform, game, events } = await bootToTitle();
    expect(game.screen).toBe('title');
    expect(game.renderer.stats.programs).toBe(0);
    expect(events).toEqual(['menuReady']);
    expect(platform.logLines.filter((l) => l.startsWith(MENU_READY_MARKER))).toHaveLength(1);
    platform.pump(30);
    expect(events).toEqual(['menuReady']);
    expect(platform.framesPending).toBe(1);
    game.dispose();
    expect(platform.framesPending).toBe(0);
  });

  it('JOGAR abre o Construto (loading por etapas), bots andam, os prints respondem, pausa e volta', async () => {
    const { platform, game, events } = await bootToTitle();
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    expect(game.debug).toBeNull();
    await untilRunning(platform, game);
    expect(platform.logLines.some((l) => l.startsWith('[cena] loading ') && l.includes(' (chegada '))).toBe(true);
    expect(events).toContain('lock');
    const debug = game.debug!;
    expect(debug.cameras).toEqual(expect.arrayContaining(['print:dia', 'print:leitura-50m', 'bench:volta']));
    expect(debug.setCamera('nao-existe')).toBe(false);
    const match = game.match!;
    const sim = match.sim;
    const view = sim.view();
    // M2 (fase 4c): sem nada salvo, o JOGAR é a partida de estreia (TDM 4v4: o jogador e 7 bots De boa).
    expect(match.director!.botCount).toBe(7);
    // M2 (fase 2d): o JOGAR começa com a contagem de 3 s, sem ninguém andar; os bots saem depois dela.
    expect([view.match.phase, view.match.countdownTicks > 0]).toEqual(['warmup', true]);
    platform.pump(view.match.countdownTicks + 5 + CURTAIN.prerollFrames);
    expect(view.match.phase).toBe('playing');
    const bots = [4, 5, 6, 7].map((c) => entityIndex(sim.controllerEntity(c)));
    const start = bots.map((e) => [view.position[e * 3]!, view.position[e * 3 + 2]!] as const);
    const tick0 = sim.tick;
    platform.rawNext.keys[keyIndex('KeyW')] = 1;
    platform.pump(180);
    platform.rawNext.keys[keyIndex('KeyW')] = 0;
    expect(sim.tick - tick0).toBeGreaterThanOrEqual(170);
    const moved = bots.filter((e, i) => {
      const [x, z] = start[i]!;
      return Math.hypot(view.position[e * 3]! - x, view.position[e * 3 + 2]! - z) > 1;
    });
    expect(moved.length).toBeGreaterThanOrEqual(2);
    const me = entityIndex(sim.controllerEntity(0));
    expect(view.flags[me]! & ENTITY_FLAG.dead).toBe(0);

    // Prints: chaves de depuração, congelar e o "pronto".
    expect(debug.setCamera('print:dia')).toBe(true);
    debug.setTimeOfDay('night');
    debug.setMipFilter('off');
    debug.setFrozen(true);
    const ready = debug.whenReady(2);
    platform.pump(3);
    await ready;
    expect(debug.readyForPrint).toBe(true);
    const frozenTick = sim.tick;
    platform.pump(10);
    expect(sim.tick).toBe(frozenTick);
    // Folha das fontes em uso (#54): o atlas real de sempre, sem carga à parte; liga sem vistas 3D e desliga.
    debug.showFontSpecimen(true);
    const sheet = debug.whenReady(2);
    platform.pump(3);
    await sheet;
    expect(debug.readyForPrint).toBe(true);
    expect(game.renderer.stats.viewports).toBe(0);
    debug.showFontSpecimen(false);
    platform.pump(1);
    expect(game.renderer.stats.viewports).toBe(1);
    debug.setFrozen(false);
    debug.setCamera(null);

    // Pausa pelo ciclo de vida congela a sim; Enter continua. M2 (fase 2e): P, Ajustar desafio → Normal (um abaixo do
    // De boa da partida de estreia, que vem com o foco) volta à pausa com o nível novo; 4 × baixo + Enter (Sair) volta
    // ao título.
    platform.firePause();
    expect(game.paused).toBe(true);
    platform.pump(1);
    expect(events.at(-1)).toBe('unlock');
    const paused = sim.tick;
    platform.pump(30);
    expect(sim.tick).toBe(paused);
    platform.tap('Enter');
    expect(game.paused).toBe(false);
    platform.pump(10);
    expect(sim.tick).toBeGreaterThan(paused);
    platform.tap('KeyP');
    expect(game.paused).toBe(true);
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect([game.scene!.level, game.paused]).toEqual(['normal', true]);
    // M12 (fase 3): o Esc nos Ajustes da pausa volta um nível (para a pausa), não fecha os dois.
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Escape');
    expect([game.screen, game.paused]).toEqual(['scene', true]);
    // M13 (Q3b): a pausa volta com o foco no Continuar e dá a volta (o cima de antes, parado na borda, agora iria ao
    // Sair): 4 baixos até o Sair.
    for (let i = 0; i < 4; i++) platform.tap('ArrowDown');
    // M12 (fase 3): o Sair da partida pede dois apertos; o 1º só arma (e outra tecla desarma).
    platform.tap('Enter');
    expect([game.screen, game.paused]).toEqual(['scene', true]);
    platform.tap('ArrowUp');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    platform.tap('Enter');
    expect(game.screen).toBe('title');
    expect(game.scene).toBeNull();
    expect(game.debug).toBeNull();
    game.dispose();
  }, 120_000);

  it('M12 (fase 6): sem entrada nenhuma, o P1 não gira nem anda depois da contagem', async () => {
    // O "P1 gira sozinho" do Edge headless era o mouse de verdade do PC chegando pelo pointer lock com
    // `unadjustedMovement` (ver `plainPointerLockInit` em apps/web/scripts/edge.ts): a cena, sem entrada, fica parada.
    const { platform, game } = await bootToTitle();
    platform.tap('Enter');
    await untilRunning(platform, game);
    const sim = game.match!.sim;
    const view = sim.view();
    platform.pump(view.match.countdownTicks + 5 + CURTAIN.prerollFrames);
    expect(view.match.phase).toBe('playing');
    const me = entityIndex(sim.controllerEntity(0));
    const at = (): number[] => [view.yaw[me]!, view.pitch[me]!, view.position[me * 3]!, view.position[me * 3 + 2]!];
    const start = at();
    for (let s = 0; s < 15; s++) {
      platform.pump(30);
      if ((view.flags[me]! & ENTITY_FLAG.dead) !== 0) break;
      expect(at()).toEqual(start);
    }
    game.dispose();
  }, 120_000);

  it('M12 (fase 6, revisão): o ADS alternado solta na troca de arma, na morte e no renascer', async () => {
    const kbm = { ...DEFAULT_SETTINGS.controls.keyboardMouse, toggleAds: true };
    const settings = JSON.stringify({
      ...DEFAULT_SETTINGS,
      controls: { ...DEFAULT_SETTINGS.controls, keyboardMouse: kbm },
    });
    const { platform, game } = await bootToTitle('web', {}, { settings });
    platform.tap('Enter');
    await untilRunning(platform, game);
    const sim = game.match!.sim;
    const v = sim.view();
    platform.pump(v.match.countdownTicks + 5 + CURTAIN.prerollFrames);
    const me = (): number => entityIndex(sim.controllerEntity(0));
    const ads = (): boolean => (v.flags[me()]! & ENTITY_FLAG.ads) !== 0;
    const aim = (): void => {
      platform.rawNext.mouseButtons = MOUSE_BUTTON.right;
      platform.pump(2);
      platform.rawNext.mouseButtons = 0;
      platform.pump(10);
    };
    platform.rawNext.pointerLocked = true;
    // M13 (Q1b): o aperto na mesma leitura em que o lock chega é o clique que o pediu (não vale): o lock antes.
    platform.pump(1);
    aim();
    expect(ads()).toBe(true);
    // Troca de arma (o 2): o ADS sai.
    platform.tap('Digit2');
    platform.pump(10);
    expect(ads()).toBe(false);
    aim();
    expect(ads()).toBe(true);
    // Morte (o plano de morte) e o renascer: renasce sem mirar.
    v.position[me() * 3 + 1] = -500;
    for (let i = 0; i < 60 && (v.flags[me()]! & ENTITY_FLAG.dead) === 0; i++) platform.pump(1);
    expect(v.flags[me()]! & ENTITY_FLAG.dead).toBe(ENTITY_FLAG.dead);
    for (let i = 0; i < 900 && (v.flags[me()]! & ENTITY_FLAG.dead) !== 0; i++) platform.pump(1);
    expect(v.flags[me()]! & ENTITY_FLAG.dead).toBe(0);
    platform.pump(10);
    expect(ads()).toBe(false);
    game.dispose();
  }, 180_000);

  it('bench (GameDeps.bench): 2 vistas seguindo bots, relatório no formato e sondas [t0] do jogo', async () => {
    const platform = createFakePlatform();
    const reports: string[] = [];
    const bench: BenchConfig = { ...BENCH_DEFAULTS, views: 2, bots: 4, durationS: 1, warmupS: 0, viewDistanceM: 50 };
    const game = startGame({
      platform,
      createRenderer: null,
      nullRenderer: createNullRenderer,
      loadScene,
      loadEditors,
      bench,
      benchWarnings: ['parâmetro desconhecido: foo'],
      hooks: { onBenchReport: (text) => reports.push(text) },
    });
    platform.pump(2);
    await settle();
    await untilRunning(platform, game);
    expect(game.match!.director!.botCount).toBe(6);
    for (let i = 0; i < 120 && reports.length === 0; i++) platform.pump(1);
    expect(reports).toHaveLength(1);
    const lines = reports[0]!.split('\n');
    expect(lines[0]).toBe('BoboForces bench 2');
    expect(lines.at(-1)).toBe('fim');
    expect(lines.some((l) => /\bvistas=2\b/.test(l))).toBe(true);
    expect(lines.filter((l) => /^vista\d /.test(l))).toHaveLength(2);
    expect(lines).toContain('erros=0');
    expect(lines).toContain('aviso "parâmetro desconhecido: foo"');
    expect(lines.some((l) => l.startsWith('loading_ms total='))).toBe(true);
    for (const item of [10, 11, 12, 13, 14, 15, 16]) {
      expect(platform.logLines.some((l) => l.startsWith(`[t0] item=${item} `))).toBe(true);
    }
    game.dispose();
  }, 120_000);

  // --- verificação do M1: sondas sem medição, erros do three, bots limitados, thermal, clarão e manequins ---

  /** Bench com relatório e o log: `t0(n)` devolve a linha `[t0] item=n`. */
  async function runBench(bench: BenchConfig, createRenderer: GameDeps['createRenderer'] = null) {
    const platform = createFakePlatform();
    const reports: string[] = [];
    const game = startGame({
      platform,
      createRenderer,
      nullRenderer: createNullRenderer,
      loadScene,
      loadEditors,
      bench,
      hooks: { onBenchReport: (text) => reports.push(text) },
    });
    platform.pump(2);
    await settle();
    await untilRunning(platform, game);
    const t0 = (item: number): string => platform.logLines.find((l) => l.startsWith(`[t0] item=${item} `)) ?? '';
    return { platform, game, reports, t0 };
  }

  it('bench interrompido no aquecimento: sem amostra as sondas saem `pulado`, nunca `ok` com zeros', async () => {
    const { platform, game, reports, t0 } = await runBench({ ...BENCH_DEFAULTS, views: 1, bots: 2, warmupS: 10 });
    platform.pump(30);
    platform.tap('Escape');
    expect(reports).toHaveLength(1);
    expect(t0(10)).toMatch(/status=pulado motivo=sem_amostras interrompido=1 segundos_medidos=0$/);
    expect(t0(12)).toMatch(/status=pulado motivo=sem_amostras/);
    expect(t0(14)).toMatch(/status=pulado motivo=heap_desconhecido/); // a plataforma falsa não mede heap
    // O item 15 mede o começo da partida (aquecimento incluído), então tem amostra mesmo interrompido.
    expect(t0(15)).toMatch(
      /status=ok primeiro_frame_ms=[\d.]+ max_inicio_ms=[\d.]+ travadas_inicio=0 frames_inicio=3\d /,
    );
    expect(t0(16)).toMatch(/status=pulado motivo=sem_amostras/);
    game.dispose();
  }, 120_000);

  it('bench: erro do three vai para erros=, bots limitados pelo motor e teto de detritos do perfil no relatório', async () => {
    let budget = -1;
    const factory: GameDeps['createRenderer'] = () => {
      const r = createNullRenderer();
      (r.info.warnings as string[]).push('error: THREE.WebGLProgram: Shader Error 1282', 'warn: aviso qualquer');
      r.setDebrisBudget = (n) => void (budget = n);
      return r;
    };
    const { platform, game, reports, t0 } = await runBench(
      { ...BENCH_DEFAULTS, views: 4, bots: 64, durationS: 1, warmupS: 0 },
      factory,
    );
    expect(game.match!.director!.botCount).toBe(64);
    for (let i = 0; i < 200 && reports.length === 0; i++) platform.pump(1);
    const lines = reports[0]!.split('\n');
    expect(lines).toContain('erros=1');
    expect(lines).toContain('erro "three: error: THREE.WebGLProgram: Shader Error 1282"');
    expect(lines).toContain('aviso "three: warn: aviso qualquer"');
    // 4 jogadores locais (bots) + 60 extras = 64; o relatório diz os extras de verdade, o [t0] o total da partida.
    expect(lines[3]).toMatch(/ bots=64 .* bots_efetivos=60 manequins=6 detritos=500 armas=rifle$/);
    expect(t0(12)).toMatch(/ bots=64 /);
    expect(budget).toBe(500); // pcSplit (PC com 4 vistas)
    game.dispose();
  }, 120_000);

  it('item 16 (thermal) compara o 1º minuto com os ÚLTIMOS 60 s por tempo, não com as últimas 14.400 amostras', async () => {
    const { platform, game, reports, t0 } = await runBench({
      ...BENCH_DEFAULTS,
      views: 1,
      bots: 0,
      durationS: 200,
      warmupS: 0,
    });
    // 150 s a 40 ms e o fim a 60 ms (queda de clock nos últimos 50 s): antes o p50_fim cobria a rodada inteira.
    platform.pump(3750, 40);
    for (let i = 0; i < 2000 && reports.length === 0; i++) platform.pump(1, 60);
    expect(reports).toHaveLength(1);
    expect(t0(16)).toMatch(/status=falha p50_inicio=40\.00 p50_fim=60\.00 segundos_fim=6\d segundos=20\d$/);
    // Picos distribuídos: no máximo uma linha por janela (duração ÷ 20).
    const peaks = platform.logLines.filter((l) => l.startsWith('[bench] pico '));
    expect(peaks.length).toBeGreaterThan(0);
    expect(peaks.length).toBeLessThanOrEqual(21);
    // O heap no pico e na amostra de 1 s separa coleta do V8 de espera do GL (`-` = plataforma sem memória).
    expect(peaks[0]).toMatch(/^\[bench\] pico t=\d+ frame_ms=\d+ cpu_ms=.* heap_mb=\S+ heap_1s_mb=\S+$/);
    game.dispose();
  }, 120_000);

  it('clarão de tiro por vista (arte-ux §1.8) e manequins de print só com a câmera deles', async () => {
    const flashes: number[][] = [];
    let actorCount = -1;
    let buffer: ActorBuffer | null = null;
    const factory: GameDeps['createRenderer'] = () => {
      const r = createNullRenderer();
      const render = r.renderViews.bind(r);
      r.renderViews = (views) => {
        flashes.push(views.map((v) => v.flash));
        render(views);
      };
      const setActors = r.setActors.bind(r);
      r.setActors = (a) => {
        actorCount = a.count;
        buffer = a;
        setActors(a);
      };
      return r;
    };
    const { platform, game } = await runBench(
      { ...BENCH_DEFAULTS, views: 2, bots: 6, durationS: 600, warmupS: 0 },
      factory,
    );
    // Algum tiro clareou uma vista e não a outra (antes era um uniform só para as duas). Roda até o 1º tiro de um dos
    // bots das vistas (até 60 s): quando ele vem depende do sorteio das personalidades (fase 3g).
    const split = (): boolean => flashes.some((f) => f.length === 2 && Math.abs(f[0]! - f[1]!) > 0.2);
    for (let k = 0; k < 60 && !split(); k++) platform.pump(60);
    expect(split()).toBe(true);
    const debug = game.debug!;
    debug.setFrozen(true);
    platform.pump(2);
    const base = actorCount;
    debug.setCamera('print:leitura-30m');
    platform.pump(1);
    expect(actorCount).toBe(base + 2);
    debug.setCamera('print:densidade-1m');
    platform.pump(1);
    expect(actorCount).toBe(base + 1);
    // Régua de métricas (#53): `altura:em-pe`, `altura:agachado` e (#56) `altura:deslizando` só com a `print:altura`.
    debug.setCamera('print:altura');
    platform.pump(1);
    expect(actorCount).toBe(base + 3);
    // O deslize é a postura `slide` de verdade (sem arma: 17), não o em pé de antes.
    const slide = figurePosture(FIGURE_STANCE.slide, FIGURE_GRIP.none, FIGURE_MODE.base, false);
    const b = buffer! as ActorBuffer;
    const mannequinPostures: number[] = [];
    for (let i = 0; i < b.count; i++) if (b.kind[i] === ACTOR_KIND.mannequin) mannequinPostures.push(b.posture[i]!);
    expect(mannequinPostures).toContain(slide);
    // Fila (#56, `MANNEQUIN_KIND.line`): os 8 `linha:*` só com as `print:linha-*`; o close só com a `print:close-1m`.
    debug.setCamera('print:linha-frente');
    platform.pump(1);
    expect(actorCount).toBe(base + 8);
    debug.setCamera('print:close-1m');
    platform.pump(1);
    expect(actorCount).toBe(base + 2);
    debug.setCamera('print:dia');
    platform.pump(1);
    expect(actorCount).toBe(base);
    debug.setCamera(null);
    platform.pump(1);
    expect(actorCount).toBe(base);
    game.dispose();
  }, 120_000);

  it('E.12: em 600 ticks, ActorBuffer.posture = figurePostureOf da sim e a empunhadura = WeaponDef.grip', async () => {
    let sim: Sim | null = null;
    let checked = 0;
    let zombies = 0;
    const seen = new Set<number>();
    const problems: string[] = [];
    const factory: GameDeps['createRenderer'] = () => {
      const r = createNullRenderer();
      const setActors = r.setActors.bind(r);
      r.setActors = (a) => {
        const s = sim;
        if (s) {
          const v = s.view();
          for (let i = 0; i < a.count; i++) {
            if (a.kind[i] === ACTOR_KIND.mannequin || a.entity[i] === 0) continue;
            const e = entityIndex(a.entity[i]!);
            const expected = figurePostureOf(v.flags[e]!, weaponGrip(v.weapon[e]!), v.kind[e]!);
            if (a.posture[i] !== expected) problems.push(`tick ${s.tick}: ${a.posture[i]} ≠ ${expected}`);
            const zombie = v.kind[e] === ENTITY_KIND.zombie;
            const grip = zombie ? FIGURE_GRIP.none : (weaponDef(v.weapon[e]!)?.grip ?? FIGURE_GRIP.none);
            if (FIGURE_POSTURE_INFO[a.posture[i]! * 3 + 1] !== grip) problems.push(`tick ${s.tick}: empunhadura`);
            if (a.figure[i] === NO_FIGURE) problems.push(`tick ${s.tick}: sem gabarito`);
            if (zombie) zombies++;
            seen.add(a.posture[i]!);
            checked++;
          }
        }
        setActors(a);
      };
      return r;
    };
    const { platform, game } = await runBench(
      { ...BENCH_DEFAULTS, views: 1, bots: 8, zombies: 2, durationS: 600, warmupS: 0 },
      factory,
    );
    sim = game.match!.sim;
    const tick0 = sim.tick;
    for (let i = 0; i < 700 && sim.tick - tick0 < 600; i++) platform.pump(1);
    expect(sim.tick - tick0).toBeGreaterThanOrEqual(600);
    expect(problems.slice(0, 5)).toEqual([]);
    expect(checked).toBeGreaterThan(600 * 5);
    expect(zombies).toBeGreaterThan(0);
    // A partida passa por mais de uma postura (em pé, correndo, ADS, zumbi…), não só pela de repouso.
    expect(seen.size).toBeGreaterThan(2);
    game.dispose();
  }, 120_000);

  it('gancho dos prints da rodada 3: setMannequins (looks sob demanda) e setFigureClip (dt fixo)', async () => {
    let buffer: ActorBuffer | null = null;
    const clock: number[] = [];
    let setFiguresCalls = 0;
    let templates = 0;
    const factory: GameDeps['createRenderer'] = () => {
      const r = createNullRenderer();
      r.setActors = (a) => void (buffer = a);
      r.setEnvironment = (env) => void clock.push(env.timeS);
      r.setFigures = (t) => {
        setFiguresCalls++;
        templates = t?.count ?? 0;
      };
      return r;
    };
    const { platform, game } = await runBench(
      { ...BENCH_DEFAULTS, views: 1, bots: 2, durationS: 600, warmupS: 0, prints: true },
      factory,
    );
    const debug = game.debug!;
    debug.setFrozen(true);
    platform.pump(2);
    const actorsOf = (pick: (a: ActorBuffer, i: number) => boolean): number[] => {
      const a = buffer!;
      const out: number[] = [];
      for (let i = 0; i < a.count; i++) if (pick(a, i)) out.push(i);
      return out;
    };
    // Com o pedido de prints, a fila veste o visual n no manequim n (8 skins diferentes); sem ele, o mapa (recruta).
    debug.setCamera('print:linha-frente');
    platform.pump(1);
    // A fila fica em x = 74,5 (a vitrine também aparece: é de sempre).
    const line = actorsOf((a, i) => a.kind[i] === ACTOR_KIND.mannequin && Math.abs(a.position[i * 3]! - 74.5) < 0.01);
    expect(line).toHaveLength(8);
    expect(new Set(line.map((i) => buffer!.skin[i])).size).toBe(8);

    expect(debug.setMannequins([{ name: 'nao-existe' }])).toBe(false);
    expect(debug.setMannequins([{ name: 'altura:em-pe', look: 'skin:nao-existe' }])).toBe(false);
    debug.setCamera('print:altura');
    const before = setFiguresCalls;
    const templatesBefore = templates;
    expect(
      debug.setMannequins([
        { name: 'altura:em-pe', look: 'skin:classico', team: -1, pose: 'crouch', weapon: 'rifle', pitch: 0.6 },
        { name: 'altura:agachado', look: 'skin:classico', team: -1, pose: 'crouch', weapon: 'rifle', hairStyle: 31 },
      ]),
    ).toBe(true);
    // Afro gigante por cima do Clássico: look fora da cena, gabarito novo (sob demanda na web) e repassado ao render.
    expect(setFiguresCalls).toBe(before + 1);
    expect(templates).toBe(templatesBefore + 1);
    platform.pump(1);
    const crouchRifle = figurePosture(FIGURE_STANCE.crouch, FIGURE_GRIP.rifle, FIGURE_MODE.base, false);
    const aimed = actorsOf((a, i) => Math.abs(a.pitch[i]! - 0.6) < 1e-6);
    expect(aimed).toHaveLength(1);
    // Mira ≠ 0: entidade sintética (o rig zera o pitch da entidade 0), ainda manequim para o render.
    expect(buffer!.entity[aimed[0]!]).not.toBe(0);
    expect(buffer!.kind[aimed[0]!]).toBe(ACTOR_KIND.mannequin);
    expect(buffer!.posture[aimed[0]!]).toBe(crouchRifle);
    expect(debug.setMannequins([])).toBe(true);

    // Clipe com dt fixo: 30 passos de preparo + o quadro 9 + o passo 0 (boneco novo).
    debug.setCamera('print:linha-3-4');
    expect(debug.setFigureClip({ mannequin: 'nao', clip: 'start', frame: 9, dtS: 1 / 60 })).toBe(false);
    expect(debug.setFigureClip({ mannequin: 'linha:4', clip: 'nao' as 'start', frame: 9, dtS: 1 / 60 })).toBe(false);
    clock.length = 0;
    expect(debug.setFigureClip({ mannequin: 'linha:4', clip: 'start', frame: 9, dtS: 1 / 60 })).toBe(true);
    let resolved = false;
    const ready = debug.whenReady(1).then(() => void (resolved = true));
    platform.pump(10);
    await settle();
    expect(resolved).toBe(false);
    expect(debug.readyForPrint).toBe(false);
    platform.pump(40);
    await ready;
    const steps = clock.slice(1).map((t, i) => t - clock[i]!);
    const moving = steps.filter((d) => d > 0);
    expect(moving).toHaveLength(30 + 9);
    for (const d of moving) expect(d).toBeCloseTo(1 / 60, 9);
    const clipActor = actorsOf((a, i) => a.entity[i]! >>> 16 === 0xfffc);
    expect(clipActor).toHaveLength(1);
    const k = clipActor[0]! * 3;
    // Quadro 9 do arranque: já correndo a 6,8 m/s (aceleração de 60 m/s²), parado no lugar.
    expect(Math.hypot(buffer!.velocity[k]!, buffer!.velocity[k + 2]!)).toBeCloseTo(6.8, 6);
    expect(buffer!.kind[clipActor[0]!]).toBe(ACTOR_KIND.bobo);
    // Depois do clipe a cena fica parada (o relógio do render não anda mais).
    const end = clock.at(-1)!;
    platform.pump(5);
    expect(clock.at(-1)).toBe(end);
    expect(debug.setFigureClip(null)).toBe(true);
    game.dispose();
  }, 120_000);

  it('a tela de loading lista as etapas na ordem em que o loader roda (luz antes da malha)', async () => {
    const platform = createFakePlatform();
    let clock = 0;
    const host = {
      platform: { ...platform, now: () => (clock += 0.05) },
      renderer: createNullRenderer(),
      fonts: null,
      uiAtlas: null,
      log: () => {},
      settings: { current: DEFAULT_SETTINGS, save: () => {} },
      stats: {
        current: EMPTY_STATS,
        record: () => ({ mostKills: false, bestStreak: false, zombieWave: false }),
        tipSeen: () => {},
        setNemesis: () => {},
      },
      bobo: { current: DEFAULT_BOBO, save: () => {} },
      audio: { mixer: createMixer(null), files: Promise.resolve() },
      benchReport: () => {},
    };
    const loader = createConstrutoLoader(host);
    const seen: number[] = [];
    for (let i = 0; i < 20000; i++) {
      const done = loader.step(1);
      await settle();
      if (seen.at(-1) !== loader.model.current) seen.push(loader.model.current);
      if (done) break;
    }
    // O índice da etapa em andamento só cresce: nenhuma etapa "Na fila" fica acima da que está rodando.
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThan(seen[i - 1]!);
    expect(seen.map((s) => LOADING_STEPS[s])).toEqual(expect.arrayContaining(['light', 'mesh']));
    // Leitura e decodificação dos assets separadas para o log do Teste Zero.
    const ad = loader.assetsDetail;
    // 9 arquivos desde o M12 (§23.9: sem os 3 `.mips.png`).
    expect(ad.files).toBeGreaterThan(8);
    expect(ad.readMs).toBeGreaterThan(0);
    expect(ad.readMs).toBeLessThanOrEqual(loader.times.assets);
    expect(ad.decodeMs).toBeGreaterThan(0);
  }, 120_000);

  it('itens de teste do título: a tela da casca abre, desenha e volta no voltar', async () => {
    let updates = 0;
    let disposed = 0;
    const item: TestItem = {
      id: 'audio',
      labelKey: 'test.audio',
      start: () => ({
        update: () => void updates++,
        describe: (out: TestScreenModel) => {
          out.titleKey = 'test.audio';
          out.lineCount = 0;
        },
        finished: false,
        dispose: () => void disposed++,
      }),
    };
    const { platform, game } = await bootToTitle('switch', { testItems: [item] });
    // Refino R3b: o item fica na tela Testes (o botão ao lado de Ajustes), já com o foco.
    titleTo(platform, 'besideSettings');
    expect(game.screen).toBe('tests');
    platform.tap('Enter');
    expect(game.screen).toBe('test');
    platform.pump(3);
    expect(updates).toBeGreaterThan(0);
    platform.tap('Escape');
    expect(game.screen).toBe('tests');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    expect(disposed).toBe(1);
    game.dispose();
  });

  it('no Switch o título tem "Sair", que chama platform.exit()', async () => {
    const { platform, game } = await bootToTitle('switch');
    // Convenção do Switch: o botão da direita confirma; no teclado do teste, Enter confirma do mesmo jeito.
    // Refino R3b: Sair fica ao lado de Ajustes (sem itens de teste).
    titleTo(platform, 'besideSettings');
    expect(platform.exits).toBe(1);
    game.dispose();
  });

  it('asset quebrado: tela de erro, onError e o laço para', async () => {
    const platform = createFakePlatform({ brokenAssets: true });
    const errors: unknown[] = [];
    const game = startGame({
      platform,
      createRenderer: null,
      nullRenderer: createNullRenderer,
      hooks: { onError: (e) => errors.push(e) },
    });
    platform.pump(2);
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('error');
    expect(errors).toHaveLength(1);
    expect(platform.framesPending).toBe(0);
    game.dispose();
  });
});

describe('orçamento de skins do boneco (E.16, #56): 2 camadas por skin, 32 na reserva', () => {
  const MAP = decodeMap(readRuntimeAsset('maps/construto.bfmap'));
  const MANNEQUINS = MAP.markers.mannequins;
  let table: FigureGameTable | null = null;
  const tableOnce = (): FigureGameTable => (table ??= createFigureGameTable());
  const CAPACITY = SKIN_LAYER_RESERVE / FIGURE_SKIN_LAYERS;

  /** Receita do bench (TDM só de bots) com `views` jogadores locais e `bots` extras no perfil dado. */
  function benchRecipe(profileId: keyof typeof PLATFORM_PROFILES, views: 1 | 2 | 3 | 4, bots: number) {
    const bench: BenchConfig = { ...BENCH_DEFAULTS, views, bots, profile: profileId };
    const request: SceneRequest = {
      kind: 'bench',
      bench,
      benchWarnings: [],
      seed: 1,
      convention: undefined as unknown as SceneRequest['convention'],
      device: null,
      gamepad: 0,
    };
    const profile = profileFor('switch', views, bench);
    return { profile, recipe: sceneRecipe(request, profile).recipe };
  }

  /** Pinta o plano e devolve as escritas (1ª camada, bytes e texels opacos). */
  function paint(input: SceneFiguresInput) {
    const figures = createSceneFigures(input);
    const writes: { first: number; bytes: number; opaque: number }[] = [];
    figures.paintSkins((first, rgba) => {
      let opaque = 0;
      for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! === 255) opaque++;
      writes.push({ first, bytes: rgba.length, opaque });
    }, 1000);
    return { figures, writes };
  }

  /** Conjunto efetivo (look e time) que uma skin veste. */
  function setOf(figures: SceneFigures, skin: number): FigureSkinSet | null {
    const k = figures.setSkins.indexOf(skin);
    return k >= 0 ? figures.plan.sets[k]! : null;
  }

  it('switch34p TDM com 16 bots + 4 jogadores locais: 10 skins (3 looks × 3 times + zumbi), 0 estouro', () => {
    const { profile, recipe } = benchRecipe('switch34p', 4, 16);
    expect(profile.id).toBe('switch34p');
    const { figures, writes } = paint({
      profile,
      teamCount: recipe.teams.length,
      mannequins: MANNEQUINS,
      prints: false,
      capacity: CAPACITY,
      onDemand: false,
      table: tableOnce(),
    });
    expect(CAPACITY).toBe(32);
    expect(writes).toHaveLength(10);
    expect(figures.plan.overflow).toEqual([]);
    expect(figures.cache!.stats).toMatchObject({ used: 10, composed: 10, overflows: 0 });
    // Skins seguidas na reserva, 2 camadas cada, pintadas (cabeça e tronco opacos).
    expect(writes.map((w) => w.first)).toEqual(Array.from({ length: 10 }, (_, i) => 1000 + i * FIGURE_SKIN_LAYERS));
    for (const w of writes) {
      expect(w.bytes).toBe(FIGURE_SKIN_BYTES);
      expect(w.opaque).toBeGreaterThan(1000);
    }
    // Cada controlador da receita veste a rotação no PRÓPRIO time.
    for (const slot of expandRecipe(recipe, 0)) {
      const p = slot.controller % figures.botLooks;
      const set = setOf(figures, figures.botSkin(p, slot.team));
      expect(set, `controlador ${slot.controller}`).toEqual({ look: FIGURE_BOT_ROTATION[p], team: slot.team });
    }
    expect(setOf(figures, figures.zombieSkin)).toEqual({ look: 'zombie', team: -1 });
    figures.dispose();
  });

  it('M9 (fase 3): o Sandbox com 4 times: cada time veste a sua cor, no PC (6 looks) e no Switch (3), sem estouro', () => {
    for (const [profileId, skins] of [
      ['pc', 6 * 5 + 1],
      ['switch34p', 3 * 5 + 1],
    ] as const) {
      const { profile } = benchRecipe(profileId, 1, 4);
      const { figures, writes } = paint({
        profile,
        teamCount: 4,
        mannequins: MANNEQUINS,
        prints: false,
        capacity: CAPACITY,
        onDemand: false,
        table: tableOnce(),
      });
      // A rotação × (sem time e os 4 times) + o zumbi, dentro das 32 da reserva.
      expect(writes, profileId).toHaveLength(skins);
      expect(figures.plan.overflow, profileId).toEqual([]);
      for (let team = 0; team < 4; team++) {
        for (let p = 0; p < figures.botLooks; p++) {
          expect(setOf(figures, figures.botSkin(p, team)), `${profileId}: time ${team}`).toEqual({
            look: FIGURE_BOT_ROTATION[p],
            team,
          });
        }
      }
      figures.dispose();
    }
  });

  it('pc: 19 skins (6 looks × 3 times + zumbi); com o pedido de prints a fila inteira cabe (31)', () => {
    const { profile, recipe } = benchRecipe('pc', 1, 12);
    const base = {
      profile,
      teamCount: recipe.teams.length,
      mannequins: MANNEQUINS,
      capacity: CAPACITY,
      onDemand: false,
      table: tableOnce(),
    };
    const pc = paint({ ...base, prints: false });
    expect(pc.writes).toHaveLength(19);
    expect(pc.figures.plan.overflow).toEqual([]);
    pc.figures.dispose();
    const prints = paint({ ...base, prints: true });
    expect(prints.writes).toHaveLength(31);
    expect(prints.figures.plan.overflow).toEqual([]);
    prints.figures.dispose();
  });

  it('forçando 40 conjuntos: o excedente veste o look padrão do PRÓPRIO time e nenhum bobo veste outro time', () => {
    const rotation = Array.from({ length: 13 }, (_, k): readonly [string, FigureLook] => [
      `teste${k}`,
      normalizeFigureLook({ ...FIGURE_LOOK_DEFAULT, hairStyle: k + 2 }),
    ]);
    const { profile, recipe } = benchRecipe('switch34p', 4, 16);
    const { figures, writes } = paint({
      profile,
      teamCount: recipe.teams.length,
      mannequins: [],
      prints: false,
      capacity: CAPACITY,
      onDemand: false,
      table: tableOnce(),
      rotation,
    });
    // 13 looks × 3 times + zumbi = 40 pedidos; reserva de 32 = 29 conjuntos + o padrão de cada um dos 3 times.
    expect(writes).toHaveLength(32);
    expect(figures.cache!.stats.overflows).toBe(0);
    expect(figures.plan.overflow).toHaveLength(11);
    let defaults = 0;
    for (let p = 0; p < rotation.length; p++) {
      for (const team of [-1, 0, 1]) {
        const set = setOf(figures, figures.botSkin(p, team))!;
        expect(set.team, `look ${p} time ${team}`).toBe(team);
        const key = figureSetKey(rotation[p]![0], team);
        if (figures.plan.overflow.includes(key)) {
          expect(set.look).toBe(FIGURE_DEFAULT_LOOK);
          defaults++;
        } else {
          expect(set.look).toBe(rotation[p]![0]);
        }
      }
    }
    expect(defaults).toBe(11);
    // O zumbi vem primeiro no pedido: nunca estoura.
    expect(setOf(figures, figures.zombieSkin)).toEqual({ look: 'zombie', team: -1 });
    figures.dispose();
  });

  it('o plano é puro: dentro da reserva fica como pediu; reserva menor que os times lança', () => {
    const plan = planFigureSkins(
      [
        { look: 'a', team: 0 },
        { look: 'a', team: 0 },
        { look: 'b', team: 1 },
      ],
      2,
    );
    expect(plan.sets).toEqual([
      { look: 'a', team: 0 },
      { look: 'b', team: 1 },
    ]);
    expect(plan.overflow).toEqual([]);
    const many = [0, 1, 2].map((team) => ({ look: 'x', team }));
    expect(() => planFigureSkins([...many, { look: 'y', team: 0 }], 2)).toThrow(/não cabem/);
  });

  it('o cache solta o pintor no fim da partida (opção release do skin-cache)', () => {
    const { profile, recipe } = benchRecipe('switch34p', 4, 16);
    const { figures } = paint({
      profile,
      teamCount: recipe.teams.length,
      mannequins: [],
      prints: false,
      capacity: CAPACITY,
      onDemand: false,
      table: tableOnce(),
    });
    const cache = figures.cache!;
    figures.dispose();
    expect(figures.cache).toBeNull();
    expect(() => cache.acquire({ look: FIGURE_LOOK_DEFAULT, team: -1, teamColors: [] })).toThrow(/dispose/);
  });
});

describe('textos do game com o atlas real (#54)', () => {
  const fonts = parseFontPack(JSON.parse(new TextDecoder().decode(readRuntimeAsset('fonts/ui-fonts.json')))).fonts;

  interface Target {
    readonly name: string;
    readonly w: number;
    readonly h: number;
    readonly minTextPx: number;
    readonly minTarget: number;
  }
  const TARGETS: readonly Target[] = [
    { name: 'web 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.phone, minTarget: 0 },
    { name: 'web 640×360', w: 640, h: 360, minTextPx: MIN_TEXT.phone, minTarget: 0 },
    { name: 'celular 1334×750', w: 1334, h: 750, minTextPx: MIN_TEXT.phone * 2, minTarget: MIN_TOUCH_TARGET * 2 },
    { name: 'web 1920×1080', w: 1920, h: 1080, minTextPx: MIN_TEXT.phone, minTarget: 0 },
    { name: 'web 4:3 1024×768', w: 1024, h: 768, minTextPx: MIN_TEXT.phone, minTarget: 0 },
    { name: 'Switch 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0 },
  ];

  it('pausa: título e botões cabem (texto ≤ largura − 2·padX·escala) e o D-pad passa pelos 5 botões', () => {
    for (const t of TARGETS) {
      // Refino R4: com a frase de ajuda mais longa embaixo dos botões.
      const help = (Object.keys(STRINGS_EXTRA_PT_BR) as StringKey[])
        .filter((k) => k.startsWith('pause.help.'))
        .map((k) => t_(k))
        .reduce((x, y) => (y.length > x.length ? y : x));
      // M4 (fase 3): na LOCAL EDITION (sem toque), o item Jogadores, a bateria e o aviso de controle, tudo junto.
      const battery = t_('pause.batteryCharging', { n: 100 });
      const local = t.minTarget === 0;
      const state = local ? { challenge: true, help, players: true, battery, lost: 3 } : { challenge: true, help };
      const layout = layoutTree(pauseScreen.build(state), { x: 0, y: 0, w: t.w, h: t.h }, 1, {
        fonts,
        minTextPx: t.minTextPx,
        minTarget: t.minTarget,
      });
      const c = layout.content;
      for (const node of layout.order) {
        const r = layout.rects.get(node)!;
        const text = layout.texts.get(node);
        if (!text) continue;
        expect(text.px, `${t.name}: ${text.text}`).toBeGreaterThanOrEqual(t.minTextPx);
        if (node.kind === 'button') {
          const room = r.w - 2 * BUTTON.padX * layout.scale;
          expect(text.width, `${t.name}: "${text.text}" em ${room.toFixed(1)} px`).toBeLessThanOrEqual(room);
          expect(text.height).toBeLessThanOrEqual(r.h);
          expect(r.h).toBeGreaterThanOrEqual(t.minTarget);
        } else {
          expect(r.x, t.name).toBeGreaterThanOrEqual(c.x - 0.5);
          expect(r.x + text.width, `${t.name}: "${text.text}"`).toBeLessThanOrEqual(c.x + c.w + 0.5);
        }
      }
      // Refino R4: a frase, centrada embaixo dos botões, fica dentro da tela (pode passar da largura da coluna).
      const helpNode = layout.byId.get('help')!;
      const helpRect = layout.rects.get(helpNode)!;
      const helpW = layout.texts.get(helpNode)!.width;
      const mid = helpRect.x + helpRect.w / 2;
      expect(mid - helpW / 2, t.name).toBeGreaterThanOrEqual(c.x - 0.5);
      expect(mid + helpW / 2, t.name).toBeLessThanOrEqual(c.x + c.w + 0.5);
      expect(helpRect.y + helpRect.h, t.name).toBeLessThanOrEqual(c.y + c.h + 1);
      // M2 (fase 2e): Continuar · Dificuldade · (M4: Jogadores) · Ajustes · Estou preso · Sair.
      const order = ['resume', 'challenge', ...(local ? ['players'] : []), 'settings', 'unstuck', 'quit'];
      for (let i = 0; i + 1 < order.length; i++) {
        expect(moveFocus(layout, order[i]!, 'down'), t.name).toBe(order[i + 1]);
        expect(moveFocus(layout, order[i + 1]!, 'up'), t.name).toBe(order[i]);
      }
    }
  });

  it('R37: a pausa enxuta do toque (celular 844×390, o Treino com 6 itens) começa abaixo da plaquinha do alto', () => {
    const items = trainingPauseItems(false, false);
    const top = (compact: boolean): number => {
      const layout = layoutTree(
        pauseScreen.build({ challenge: true, help: t_('pause.help.resume'), compact, items }),
        { x: 0, y: 0, w: 844, h: 390 },
        1,
        { fonts, minTextPx: MIN_TEXT.phone, minTarget: MIN_TOUCH_TARGET },
      );
      expect(layout.byId.has('title')).toBe(!compact);
      const first = layout.byId.get(compact ? 'resume' : 'title')!;
      return layout.rects.get(first)!.y;
    };
    // A plaquinha do alto (o placar, a linha do Treino) vai até ~36 px no 844×390; sem o título, a coluna desce.
    expect(top(true)).toBeGreaterThan(36);
    expect(top(true)).toBeGreaterThan(top(false));
    expect(items.length).toBe(5);
  });

  /** M8 (fase 3): a tela do Surpreenda-me com o sorteio mais comprido (o modo, as estrelas e 3 modificadores). */
  function surpriseRoot(): UiNode {
    return EDITORS.surpriseTree(
      {
        // O mais comprido: os Times com 3 modificadores e 2 estrelas, travados.
        mode: 'warfare.tdm',
        map: 'construto',
        weapon: 'shotgun',
        mods: ['heavyGravity', 'headshotOnly', 'infiniteAmmo'],
        level: 'vibe',
        stars: ['jorge-the-immortal', 'hunter-hank'],
        size: 6,
        long: true,
      },
      new Set(['mode', 'mods', 'enemies']),
      t_('surprise.copied'),
      true,
    );
  }

  // M13 (E, AN3): o liga/desliga do Aquário saiu com a Mais modos (o ASSISTIR do briefing cabe: modes-hub.test.ts).
  it('M7 (fase 9) e M8 (fase 1): o Aquário e o compartilhar cabem (a pausa, o Assistir e as telas de código)', () => {
    const help = t_('pause.help.speed');
    const custom: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'construto',
      seed: 0,
      teams: [{ humans: 'all', bots: [] }, { bots: [] }],
    };
    const tabs = EDITORS.customTabs(custom);
    const roots: readonly (readonly [string, UiNode, readonly string[]])[] = [
      [
        'pausa assistindo',
        pauseScreen.build({
          challenge: true,
          help,
          items: aquariumPauseItems({ speed: '0,25×', piloting: false, canTake: true, challenge: true, list: true }),
        }),
        ['resume', 'speed', 'take', 'list', 'settings', 'quit'],
      ],
      [
        'pausa com o bot',
        pauseScreen.build({
          challenge: true,
          help: t_('pause.help.take'),
          items: aquariumPauseItems({ speed: '4×', piloting: true, canTake: false, challenge: true, list: false }),
        }),
        ['resume', 'watch', 'challenge', 'settings', 'unstuck', 'quit'],
      ],
      // M8 (fase 3): o Surpreenda-me com as linhas mais compridas e os 4 botões.
      ['Surpreenda-me', surpriseRoot(), []],
      // M8 (fase 1): a tela de compartilhar (o jeito com mais botões e a partida recebida com o resumo).
      [
        'Compartilhar',
        shareScreen.build({
          mode: 'export',
          title: 'Compartilhar o bot Jorge the Immortal da Silva',
          lines: [t_('share.exportSize', { n: 3999 }), t_('share.exportHintPreset')],
          note: t_('share.tooLong'),
          canCopy: true,
          canLink: true,
          canPaste: true,
        }),
        ['copyCode', 'paste'],
      ],
      [
        'Partida recebida',
        shareScreen.build({
          mode: 'preset',
          title: 'Partida recebida: Times De boa 4×4',
          lines: [
            'Times · De boa · 4 contra 4 · Construto',
            t_('issue.name.blocked'),
            t_('issue.recipe.botsOverPlatformCap'),
          ],
          note: '',
          canCopy: true,
          canLink: true,
          canPaste: true,
        }),
        ['play', 'back'],
      ],
      [
        'Partida personalizada',
        EDITORS.customMatchScreen.build({
          tabs: tabs.map((id) => EDITORS.CUSTOM_TAB_LABELS[id]),
          tab: 0,
          rows: EDITORS.customRows(tabs[0]!, custom).map((r) => ({
            id: r.id,
            labelKey: r.labelKey,
            value: r.value(custom),
          })),
          summary: 'Times · De boa · 4 contra 4 · Construto',
          note: '',
        }),
        [],
      ],
    ];
    for (const t of TARGETS) {
      for (const [name, root, order] of roots) {
        const layout = layoutTree(root, { x: 0, y: 0, w: t.w, h: t.h }, 1, {
          fonts,
          minTextPx: t.minTextPx,
          minTarget: t.minTarget,
        });
        const c = layout.content;
        for (const node of layout.order) {
          const r = layout.rects.get(node)!;
          const text = layout.texts.get(node);
          if (!text || node.kind !== 'button') continue;
          // As abas da Partida personalizada e os cards são de antes (só os botões de baixo e o do título aqui).
          if (
            !name.startsWith('pausa') &&
            !name.startsWith('Compart') &&
            !name.startsWith('Partida rec') &&
            !['back', 'save', 'watch', 'start', 'surprise.reroll', 'surprise.play'].includes(node.id ?? '')
          ) {
            continue;
          }
          // As linhas do Surpreenda-me ficam na coluna com rolagem (no celular, o Copiar código vem rolando).
          if (name.startsWith('Surpreenda') && (node.id ?? '').startsWith('row:')) {
            // Mas o texto da linha cabe na largura (só a altura rola).
            expect(r.x + r.w, `${t.name} ${name}: ${node.id}`).toBeLessThanOrEqual(c.x + c.w + 0.5);
            // E o valor cabe entre as setas (a área do valor menos as duas setas).
            const value = layout.values.get(node);
            if (value) {
              const room = (OPTION.valueWidth - 2 * OPTION.arrow) * layout.scale;
              expect(value.width, `${t.name} ${name}: "${value.text}" em ${room.toFixed(1)} px`).toBeLessThanOrEqual(
                room,
              );
            }
            continue;
          }
          const room = r.w - 2 * BUTTON.padX * layout.scale;
          expect(text.width, `${t.name} ${name}: "${text.text}" em ${room.toFixed(1)} px`).toBeLessThanOrEqual(room);
          expect(r.h, `${t.name} ${name}`).toBeGreaterThanOrEqual(t.minTarget);
          expect(r.x, `${t.name} ${name}: ${node.id}`).toBeGreaterThanOrEqual(c.x - 0.5);
          expect(r.x + r.w, `${t.name} ${name}: ${node.id}`).toBeLessThanOrEqual(c.x + c.w + 0.5);
          expect(r.y + r.h, `${t.name} ${name}: ${node.id}`).toBeLessThanOrEqual(c.y + c.h + 0.5);
        }
        for (let i = 0; i + 1 < order.length; i++) {
          expect(moveFocus(layout, order[i]!, 'down'), `${t.name} ${name}`).toBe(order[i + 1]);
        }
        if (name === 'Partida personalizada') expect(layout.byId.get('watch'), t.name).toBeDefined();
      }
    }
  });

  it('M4 (fase 3): a página Jogadores cabe, com as 4 linhas e as frases mais longas', () => {
    const states = [
      {
        seats: [
          { player: 0, state: 'pad', pad: 3 },
          { player: 1, state: 'lost', pad: -1 },
          { player: 2, state: 'keyboard', pad: -1 },
          { player: 3, state: 'free', pad: -1 },
        ],
        lost: 1,
        canJoin: true,
        canLeave: true,
      },
      { seats: [{ player: 0, state: 'pad', pad: 0 }], lost: -1, canJoin: true, canLeave: false },
      { seats: [{ player: 0, state: 'pad', pad: 0 }], lost: -1, canJoin: false, canLeave: true },
    ] as const;
    for (const t of TARGETS) {
      for (const st of states) {
        const layout = layoutTree(playersScreen.build(st), { x: 0, y: 0, w: t.w, h: t.h }, 1, {
          fonts,
          minTextPx: t.minTextPx,
          minTarget: t.minTarget,
        });
        const c = layout.content;
        for (const node of layout.order) {
          const r = layout.rects.get(node)!;
          const text = layout.texts.get(node);
          if (!text) continue;
          expect(text.px, `${t.name}: ${text.text}`).toBeGreaterThanOrEqual(t.minTextPx);
          const mid = r.x + r.w / 2;
          expect(mid - text.width / 2, `${t.name}: "${text.text}"`).toBeGreaterThanOrEqual(c.x - 0.5);
          expect(mid + text.width / 2, `${t.name}: "${text.text}"`).toBeLessThanOrEqual(c.x + c.w + 0.5);
          expect(r.y + r.h, `${t.name}: "${text.text}"`).toBeLessThanOrEqual(c.y + c.h + 1);
          if (node.kind === 'button') expect(r.h).toBeGreaterThanOrEqual(t.minTarget);
        }
        expect(layout.byId.get('resume'), t.name).toBeDefined();
      }
    }
  });

  it('texto do bench na tela e rótulos dos botões de toque cabem (sem "?" nem estouro)', () => {
    const hud = fonts.hud;
    const glyphs = new Set<number>();
    for (let i = 0; i < hud.glyphData.length; i += 8) glyphs.add(hud.glyphData[i]!);
    // Bench: Switch (piso da TV) e web (piso do celular), como o `drawBenchStatus` desenha.
    const benchTexts = [
      ['test.bench.warmup', 'test.bench.running', 'test.bench.done', 'test.bench.hint'],
      ['test.bench.warmup', 'test.bench.running', 'bench.webDone'],
    ] as const;
    for (const [i, t] of [TARGETS[5]!, TARGETS[1]!].entries()) {
      const px = Math.max(Math.round(16 * uiScale(t.w, t.h)), t.minTextPx);
      for (const key of benchTexts[i]!) {
        const text = STRINGS_EXTRA_PT_BR[key];
        for (const ch of text) expect(glyphs.has(ch.charCodeAt(0)), `${key}: ${ch}`).toBe(true);
        expect(measureText(hud, text, px, 0.04) + px, `${t.name}: ${key}`).toBeLessThanOrEqual(t.w);
      }
    }
    // Toque: o rótulo em caixa alta cabe na corda do círculo à meia altura de maiúscula (DPR 1 e 2).
    const rect: TouchButtonRect = { control: 'fire', x: 0, y: 0, radius: 0 };
    for (const dpr of [1, 2]) {
      const labelPx = Math.max(13 * dpr, MIN_TEXT.phone * dpr * 0.75);
      for (let b = 0; b < DEFAULT_TOUCH_LAYOUT.buttons.length; b++) {
        const { control, radius } = placeTouchButton(DEFAULT_TOUCH_LAYOUT, b, 667 * dpr, 375 * dpr, dpr, rect);
        const label = (STRINGS_EXTRA_PT_BR as Readonly<Record<string, string>>)[`touch.${control}`]!.toUpperCase();
        const half = (hud.capHeight * labelPx) / hud.size / 2;
        const chord = 2 * Math.sqrt(radius * radius - half * half);
        expect(measureText(hud, label, labelPx, 0.04), `DPR ${dpr}: ${label}`).toBeLessThanOrEqual(chord);
      }
    }
  });
});

describe('assets do boot', () => {
  it('a tabela runtime-assets cobre os caminhos lógicos do jogo e o preload é subconjunto', () => {
    for (const path of Object.values(GAME_ASSETS)) expect(RUNTIME.files[path], path).toBeTypeOf('string');
    for (const path of RUNTIME.preload) expect(RUNTIME.files[path], path).toBeTypeOf('string');
  });

  it('decodifica o atlas da UI', async () => {
    const assets = await loadGameAssets({
      loadBytes: async (p) => readRuntimeAsset(p),
      loadText: async (p) => new TextDecoder().decode(readRuntimeAsset(p)),
    });
    expect(assets.uiAtlas.pixels.length).toBe(assets.uiAtlas.width * assets.uiAtlas.height * assets.uiAtlas.layers * 4);
  });
});

describe('ganchos de print e fallback do boneco (revisão do passo 5, #56)', () => {
  const MAP = decodeMap(readRuntimeAsset('maps/construto.bfmap'));
  const table = createFigureGameTable();

  async function benchWithActors(prints: boolean) {
    let buffer: ActorBuffer | null = null;
    const createRenderer: GameDeps['createRenderer'] = () => {
      const r = createNullRenderer();
      r.setActors = (a) => void (buffer = a);
      return r;
    };
    const platform = createFakePlatform();
    const bench: BenchConfig = { ...BENCH_DEFAULTS, views: 1, bots: 2, durationS: 600, warmupS: 0, prints };
    const game = startGame({ platform, createRenderer, loadScene, bench });
    platform.pump(2);
    await settle();
    await untilRunning(platform, game);
    return { platform, game, actors: () => buffer! as ActorBuffer };
  }

  it('look fora do plano e sem vaga veste o recruta do time, nunca o zumbi', () => {
    for (const [profile, prints, onDemand] of [
      [PLATFORM_PROFILES.switch34p, false, false],
      [PLATFORM_PROFILES.pc, true, true],
    ] as const) {
      const f = createSceneFigures({
        profile,
        teamCount: 2,
        mannequins: MAP.markers.mannequins,
        prints,
        capacity: SKIN_LAYER_RESERVE / FIGURE_SKIN_LAYERS,
        onDemand,
        table,
      });
      f.paintSkins(() => {}, 1000);
      for (const team of [-1, 0, 1]) {
        // Duas aparências fora do plano seguidas: com prints a 1ª pega a última vaga e a 2ª cai no fallback.
        for (const id of ['sardento', 'bandana'] as const) {
          const slot = f.resolve(id, FIGURE_PRESETS[id], team);
          expect(slot).not.toBeNull();
          expect(slot!.look).not.toBe('zombie');
          if (slot!.team !== team) expect(slot!.team).toBe(-1);
        }
      }
      f.dispose();
    }
  });

  it('setMannequins recusa pose, arma, time e números inválidos sem mudar nada', async () => {
    const { platform, game } = await benchWithActors(false);
    const debug = game.debug!;
    debug.setFrozen(true);
    debug.setCamera('print:altura');
    const bad = [
      { name: 'altura:em-pe', pose: 'voando' as 'stand' },
      { name: 'altura:em-pe', weapon: 'bazuca' },
      { name: 'altura:em-pe', team: 7 },
      { name: 'altura:em-pe', turnDeg: Number.NaN },
      { name: 'altura:em-pe', pitch: Number.POSITIVE_INFINITY },
      { name: 'altura:em-pe', expression: 9 },
    ];
    for (const o of bad) expect(debug.setMannequins([o])).toBe(false);
    expect(debug.setMannequins([{ name: 'altura:em-pe', pose: 'crouch', weapon: 'rifle', team: 0 }])).toBe(true);
    platform.pump(1);
    game.dispose();
  }, 60_000);

  it('clipe de andar nas 3 câmeras da fila: a velocidade vai para a frente do corpo', async () => {
    const { platform, game, actors } = await benchWithActors(true);
    const debug = game.debug!;
    debug.setFrozen(true);
    for (const camera of ['print:linha-frente', 'print:linha-3-4', 'print:linha-costas'] as const) {
      debug.setCamera(camera);
      expect(
        debug.setMannequins([
          { name: 'linha:4', look: 'skin:classico', team: 0, pose: 'stand', weapon: 'rifle', pitch: 0 },
        ]),
      ).toBe(true);
      expect(debug.setFigureClip({ mannequin: 'linha:4', clip: 'walk', frame: 30, dtS: 1 / 60 })).toBe(true);
      for (let i = 0; i < 80 && !debug.readyForPrint; i++) {
        platform.pump(1);
        await settle();
      }
      const a = actors();
      let k = -1;
      for (let i = 0; i < a.count; i++) if (a.entity[i]! >>> 16 === 0xfffc) k = i;
      expect(k, camera).toBeGreaterThanOrEqual(0);
      const yaw = a.yaw[k]!;
      const vx = a.velocity[k * 3]!;
      const vz = a.velocity[k * 3 + 2]!;
      // As contas do rig: frente = (−sen yaw, −cos yaw); direita = (cos yaw, −sen yaw).
      const forward = -vx * Math.sin(yaw) - vz * Math.cos(yaw);
      const side = vx * Math.cos(yaw) - vz * Math.sin(yaw);
      expect(forward, camera).toBeGreaterThan(0.5);
      expect(Math.abs(Math.atan2(side, forward)), camera).toBeLessThan(0.02);
    }
    game.dispose();
  }, 120_000);
});

describe('LocalDriver', () => {
  it('sem humanos é a mesma partida do headless (mesmo hash no mesmo tick)', () => {
    const recipe: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'test-arena',
      seed: 7,
      teams: [
        { bots: [{ ref: builtinBotRef('normal'), count: 2 }] },
        { bots: [{ ref: builtinBotRef('normal'), count: 2 }] },
      ],
    };
    const driver = createLocalDriver({ recipe, map: buildTestArena(), humans: 0, writeHumanFrame: () => {} });
    for (let i = 0; i < 600; i++) driver.update(1 / 60);
    const ticks = driver.sim.tick;
    expect(ticks).toBeGreaterThan(590);
    const headless = createHeadlessMatch({ recipe, map: buildTestArena(), humans: 0 });
    headless.run(ticks);
    expect(hashToHex(driver.sim.stateHash())).toBe(hashToHex(headless.sim.stateHash()));
    // Frame longo (volta do HOME): no máximo 4 ticks.
    expect(driver.update(5)).toBe(4);
    driver.dispose();
    headless.dispose();
  });
});

describe('câmera', () => {
  const deg = (r: number): number => (r * 180) / Math.PI;
  it('Hor+: vertical fixo em 16:9, horizontal limitado a 110° (32:9) e a 80° no estreito', () => {
    expect(deg(verticalFov(90, 16 / 9))).toBeCloseTo(58.72, 1);
    expect(deg(verticalFov(90, 21 / 9))).toBeCloseTo(58.72, 1);
    const wide = verticalFov(90, 32 / 9);
    expect(deg(2 * Math.atan(Math.tan(wide / 2) * (32 / 9)))).toBeCloseTo(110, 3);
    const narrow = verticalFov(90, 8 / 9);
    expect(deg(2 * Math.atan(Math.tan(narrow / 2) * (8 / 9)))).toBeCloseTo(80, 3);
  });
});

describe('textos', () => {
  it('todo código de ISSUE_CODES (format) tem texto issue.<código> na tabela pt-BR', () => {
    // M9 (fase 0): os avisos dos validadores fora do menu; M14 (E): na tabela dos editores (só o compartilhar mostra).
    const keys = Object.keys(STRINGS_EDITORS_PT_BR);
    for (const code of ISSUE_CODES) expect(keys, code).toContain(`issue.${code}`);
  });
});

describe('título, menu principal e Surpreenda-me (M2, fase 4c)', () => {
  it('refino R3b: o título abre cada tela direto (Modos, Ajustes) e o Voltar volta ao título', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'modes');
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    // O título lembra o foco (Modos). M13 (D): cima (JOGAR), cima (o canto: MEU BOBO) e direita chegam a Ajustes.
    platform.tap('ArrowUp');
    platform.tap('ArrowUp');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('settings');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    game.dispose();
  });

  it('Surpreenda-me sorteia, Jogar começa a partida sorteada e o JOGAR seguinte repete o mesmo preset', async () => {
    const { platform, game } = await bootToTitle();
    // M13 (E): Modos (o hub, com o foco nos Times) → E 3 vezes (Festa, Sobrevivência, Criar e treinar, na mesma coluna:
    // o Bobo Training) → o Surpreenda-me, o 5º card da fileira (M14: o Arsenal é o 2º).
    titleTo(platform, 'modes');
    expect(game.screen).toBe('modes');
    for (let i = 0; i < 3; i++) platform.tap('KeyE');
    for (let i = 0; i < 4; i++) platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('surprise');
    // M8 (fase 3): Rolar de novo (à esquerda de Jogar) fica na tela; Jogar começa a partida.
    platform.tap('ArrowLeft');
    platform.tap('Enter');
    expect(game.screen).toBe('surprise');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    const rolled = game.save.presets.recent[0]!;
    const bots = rolled.teams.reduce((n, team) => n + team.bots.reduce((m, b) => m + b.count, 0), 0);
    expect(game.match!.director!.botCount).toBe(bots);
    // Sai pela pausa (P, 4 × baixo, Sair) e joga de novo pelo JOGAR: o mesmo jeito de partida. M13 (E): a partida veio
    // dos Modos, e o Sair volta a eles; o Voltar deles, à casa (o foco no MODOS: o JOGAR fica em cima).
    platform.tap('KeyP');
    for (let i = 0; i < 4; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter'); // M12 (fase 3): o Sair pede dois apertos.
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    platform.tap('ArrowUp');
    platform.tap('Enter');
    await untilRunning(platform, game);
    expect(game.match!.director!.botCount).toBe(bots);
    expect(game.save.presets.recent).toHaveLength(1);
    game.dispose();
  }, 120_000);

  it('M13 (D, revisão): o ▶ do JOGAR anda pelas últimas, e a partida jogada por outro caminho volta a ser a 1ª', async () => {
    const [vibe, tryhard, immortals] = factoryPresets();
    const store = {
      presets: JSON.stringify({ recent: [vibe, tryhard, immortals], saved: [], favorites: [], botFavorites: [] }),
    };
    const { platform, game } = await bootToTitle('web', {}, store);
    // ▶ ▶: o JOGAR está na 3ª (o Imortais). Daí o SURPREENDA-ME (baixo, direita) sorteia e o Jogar começa.
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('surprise');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    const rolled = game.save.presets.recent[0]!;
    const bots = rolled.teams.reduce((n, team) => n + team.bots.reduce((m, b) => m + b.count, 0), 0);
    platform.tap('KeyP');
    for (let i = 0; i < 4; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('title');
    // O JOGAR joga a 1ª da lista nova (a sorteada), não a 3ª dela.
    platform.tap('Enter');
    await untilRunning(platform, game);
    expect(game.match!.director!.botCount).toBe(bots);
    expect(game.save.presets.recent[0]).toEqual(rolled);
    game.dispose();
  }, 120_000);
});

/** M13 (E): conta os apertos (cada `tap`) de um caminho do menu. */
function counting(platform: FakePlatform): { tap(code: string): void; readonly taps: number } {
  let taps = 0;
  return {
    tap(code) {
      taps++;
      platform.tap(code);
    },
    get taps() {
      return taps;
    },
  };
}

describe('Modos: o hub e o briefing (M13, E; antes a Partida Rápida, M2 fase 4d)', () => {
  it('casa → MODOS → Times → briefing: mudar os bots e COMEÇAR; o Sair volta aos Modos e o Voltar, à casa', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'modes');
    expect(game.screen).toBe('modes');
    // O foco abre nos Times (sem partida, o 1º card); A abre o briefing com o foco no COMEÇAR.
    platform.tap('Enter');
    expect(game.screen).toBe('modes');
    // Cima 2 (Duração, Bots), direita (5 contra 5); de volta: baixo 2 (Duração, a fileira de baixo) e direita (COMEÇAR).
    platform.tap('ArrowUp');
    platform.tap('ArrowUp');
    platform.tap('ArrowRight');
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    expect(game.match!.director!.botCount).toBe(9);
    expect(game.save.presets.recent[0]!.teams[1]!.bots[0]!.count).toBe(5);
    platform.tap('KeyP');
    for (let i = 0; i < 4; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter'); // M12 (fase 3): o Sair pede dois apertos.
    expect(game.screen).toBe('modes');
    // O foco voltou no card dos Times: A e A jogam de novo o mesmo 5 contra 5 (a linha ficou guardada).
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    expect(game.save.presets.recent[0]!.teams[1]!.bots[0]!.count).toBe(5);
    expect(game.save.presets.recent).toHaveLength(1);
    game.dispose();
  }, 120_000);

  it('ASSISTIR joga aquela partida no Aquário (sem virar a última); PERSONALIZAR abre a Personalizada e volta', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'modes');
    platform.tap('Enter');
    // À esquerda do COMEÇAR, o ASSISTIR; mais à esquerda, o PERSONALIZAR.
    platform.tap('ArrowLeft');
    platform.tap('ArrowLeft');
    platform.tap('Enter');
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('custom');
    platform.tap('Escape');
    expect(game.screen).toBe('modes');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    // O Aquário não vira a última partida (o JOGAR segue sendo a de antes).
    expect(game.save.presets.recent).toHaveLength(0);
    game.dispose();
  }, 120_000);

  it('os apertos do DESENHO a partir da casa: Gun Game 5, BoboStrike 8, Bobo Royale 8', async () => {
    const paths: readonly (readonly [string, readonly string[], (r: MatchRecipe) => boolean])[] = [
      // MODOS, A; o Gun Game abre a Festa, embaixo dos Times; A (briefing), A (COMEÇAR).
      ['Gun Game', ['ArrowDown', 'Enter', 'ArrowDown', 'Enter', 'Enter'], (r) => r.weapons?.ladder !== undefined],
      // O BoboStrike fecha os Clássicos (o 5º).
      [
        'BoboStrike',
        ['ArrowDown', 'Enter', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter', 'Enter'],
        (r) => r.mode === 'strike',
      ],
      // O Bobo Royale: a Sobrevivência (2 abaixo), o 3º card.
      [
        'Bobo Royale',
        ['ArrowDown', 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'Enter', 'Enter'],
        (r) => r.mode === 'royale.mini',
      ],
    ];
    const want: Readonly<Record<string, number>> = { 'Gun Game': 5, BoboStrike: 8, 'Bobo Royale': 8 };
    for (const [name, keys, check] of paths) {
      const { platform, game } = await bootToTitle();
      const c = counting(platform);
      for (const k of keys) c.tap(k);
      expect(game.screen, name).toBe('scene');
      expect(check(game.save.presets.recent[0]!), name).toBe(true);
      expect(c.taps, name).toBe(want[name]);
      game.dispose();
    }
  }, 120_000);

  it('o "Outro modo" do resultado leva ao hub com o foco no card da partida; o Sair dos Modos volta a eles', async () => {
    const fake = signalScene();
    const { platform, game } = await bootToTitle('web', { loadScene: fake.loadScene });
    // MODOS → Domination (o 4º dos Clássicos) → ASSISTIR (o Aquário: não vira a última partida).
    titleTo(platform, 'modes');
    for (let i = 0; i < 3; i++) platform.tap('ArrowRight');
    platform.tap('Enter');
    platform.tap('ArrowLeft');
    platform.tap('Enter');
    await untilRunning(platform, game);
    expect(game.save.presets.recent).toHaveLength(0);
    // O "Outro modo": o hub abre no card do Domination (não nos Times, o 1º sem partida); A e A jogam ele.
    fake.send('modes');
    platform.pump(1);
    expect(game.screen).toBe('modes');
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    expect(game.save.presets.recent[0]!.mode).toBe('warfare.domination');
    await untilRunning(platform, game);
    // O Sair (o resultado ou a pausa) de uma partida dos Modos volta a eles; da casa (o JOGAR), à casa.
    fake.send('quit');
    platform.pump(1);
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    platform.tap('ArrowUp');
    platform.tap('Enter');
    await untilRunning(platform, game);
    fake.send('quit');
    platform.pump(1);
    expect(game.screen).toBe('title');
    // Do resultado de uma partida da casa, o "Outro modo" abre o hub no card dela (o Voltar volta à casa).
    platform.tap('Enter');
    await untilRunning(platform, game);
    fake.send('modes');
    platform.pump(1);
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    game.dispose();
  }, 120_000);

  it('M14 (E): o Arsenal do hub: Testar abre o Treino com a arma na mão, o Sair volta a ele na mesma arma, e aos Modos', async () => {
    const fake = signalScene();
    const { platform, game } = await bootToTitle('web', { loadScene: fake.loadScene });
    titleTo(platform, 'modes');
    // Clássicos → Festa → Sobrevivência → Criar e treinar; o Arsenal é o 2º card.
    for (let i = 0; i < 3; i++) platform.tap('KeyE');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    await untilRunning(platform, game);
    expect(game.scene!.weapon).toBe(WEAPON_CODE.rifle);
    // A 2ª da classe, o Testar (a → da arma) e o Treino.
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    await untilRunning(platform, game);
    expect(game.scene!.weapon).toBeUndefined();
    platform.pump(20);
    const sim = game.match!.sim;
    const me = entityIndex(sim.controllerEntity(0));
    expect(sim.view().weapon[me]).toBe(WEAPON_CODE.burstRifle);
    // O Treino não vira a última partida; o Sair volta ao Arsenal, na mesma arma.
    expect(game.save.presets.recent).toHaveLength(0);
    fake.send('quit');
    platform.pump(1);
    await untilRunning(platform, game);
    expect(game.scene!.weapon).toBe(WEAPON_CODE.burstRifle);
    platform.tap('Escape');
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    game.dispose();
  }, 120_000);

  it('AN4: a Cena-vitrine saiu da casa da web e mora em Ajustes › Sobre (a volta é para os Ajustes)', async () => {
    const fake = signalScene();
    const { platform, game } = await bootToTitle('web', { loadScene: fake.loadScene });
    titleTo(platform, 'settings');
    expect(game.screen).toBe('settings');
    // Q: a aba de trás (da 1ª, a última: Sobre); baixo 3: Copiar o relatório, Novidades, Cena-vitrine.
    platform.tap('KeyQ');
    for (let i = 0; i < 3; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    expect(platform.logLines.some((l) => l.includes('(vitrine)'))).toBe(true);
    fake.send('quit');
    platform.pump(1);
    expect(game.screen).toBe('settings');
    game.dispose();
  }, 120_000);
});
describe('Partida personalizada (M2, fase 4e)', () => {
  it('Mais regras → aba Jogadores → Vida 150 → COMEÇAR; no resultado, Salvar preset e Mudar regras', async () => {
    const { platform, game } = await bootToTitle();
    // M13 (E): Título → Modos → Times (o briefing) → PERSONALIZAR (2 à esquerda do COMEÇAR: o ASSISTIR fica no meio).
    titleTo(platform, 'modes');
    platform.tap('Enter');
    platform.tap('ArrowLeft');
    platform.tap('ArrowLeft');
    platform.tap('Enter');
    expect(game.screen).toBe('custom');
    // E (próxima aba): Jogadores (7 linhas desde a fase 6b: Movimento em cima, Câmera embaixo). M13 (Q3b): do COMEÇAR,
    // baixo dá a volta para a aba escolhida; baixo 2 (Movimento, Vida); direita: 150. De volta: cima 2 (a aba) e cima
    // de novo (a volta para o último botão do canto, o COMEÇAR).
    platform.tap('KeyE');
    platform.tap('ArrowDown');
    for (let k = 0; k < 2; k++) platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    for (let k = 0; k < 3; k++) platform.tap('ArrowUp');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    const sim = game.match!.sim;
    expect(sim.view().health[entityIndex(sim.controllerEntity(0))]).toBe(150);
    // Resultado (o gancho dos prints abre no meio): baixo (Mudar regras), direita (Salvar preset).
    game.debug!.showResult();
    platform.pump(2);
    // O resultado dos prints não grava estatística (M2, fase 4g).
    expect(game.save.stats.totals.matches).toBe(0);
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.save.presets.saved.map((p) => p.players?.hp)).toEqual([150]);
    // M13 (Q4): salvo, o foco fica na fileira, no Mudar regras ao lado (antes caía no De novo).
    platform.tap('Enter');
    expect(game.screen).toBe('custom');
    game.dispose();
  }, 120_000);

  it('M9 (fase 3): o Bobo Sandbox: o modo, a aba Times, o nome pelo teclado, Salvar Cenário e COMEÇAR com 4 times', async () => {
    const { platform, game } = await bootToTitle();
    const kb = systemKeyboard(platform);
    titleTo(platform, 'modes');
    platform.tap('Enter');
    platform.tap('ArrowLeft');
    platform.tap('ArrowLeft');
    platform.tap('Enter');
    expect(game.screen).toBe('custom');
    // Do COMEÇAR até a 1ª linha (o Modo; M13 Q3b: baixo dá a volta para a aba) e esquerda: o Sandbox (o último do
    // ciclo).
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('ArrowLeft');
    // E: a aba Times; baixo: a linha Times (+2: 4 times); baixo 3 (M13: Seu time, Editando): o nome do Laranja; o
    // confirmar abre o teclado.
    platform.tap('KeyE');
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(kb.listener).not.toBeNull();
    kb.listener!.onChange('Os Bobões', 9);
    kb.listener!.onSubmit('Os Bobões');
    platform.pump(2);
    // M13 (Q3b): cima 4 até a aba, cima de novo (a volta: o COMEÇAR) e esquerda 2: o Salvar Cenário.
    for (let k = 0; k < 5; k++) platform.tap('ArrowUp');
    for (let k = 0; k < 2; k++) platform.tap('ArrowLeft');
    platform.tap('Enter');
    const saved = game.save.presets.saved[0]!;
    expect(saved.name).toMatch(/^Cenário /);
    expect(saved.mode).toBe('sandbox');
    expect(saved.teams.map((tm) => tm.name)).toEqual(['Os Bobões', undefined, undefined, undefined]);
    // Direita 2 (Assistir, COMEÇAR): a partida com os 4 times.
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    const v = game.match!.sim.view();
    expect(new Set(Array.from(v.team.slice(0, v.count))).size).toBe(4);
    game.dispose();
  }, 120_000);
});

describe('Meu Bobo (M2, fase 6c)', () => {
  it('Meu Bobo abre o editor no Ringue; o visual muda na hora, fica salvo e o Voltar leva ao título', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'bobo');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    expect(game.save.bobo.preset).toBe('recruit');
    // O foco abre na aba Pronto; baixo vai para o visual pronto e a direita troca para o Mecânico.
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    expect(game.save.bobo.preset).toBe('mechanic');
    // E (aba Rosto): baixo até a Barba (Pele, Rosto, Sobrancelha, Barba) e direita.
    platform.tap('KeyE');
    for (let i = 0; i < 4; i++) platform.tap('ArrowDown');
    const beard = game.save.bobo.look.beard;
    platform.tap('ArrowRight');
    expect(game.save.bobo.look.beard).toBe((beard + 1) % 12);
    expect(platform.logLines).toContain('[meu bobo] abriu: recruit');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    game.dispose();
  }, 60_000);
});

describe('3ª pessoa (M2, fase 6b)', () => {
  it('na partida, T troca a câmera e X o ombro; a escolha vai para os Ajustes', async () => {
    const { platform, game } = await bootToTitle();
    platform.tap('Enter');
    await untilRunning(platform, game);
    const view = game.match!.sim.view();
    platform.pump(view.match.countdownTicks + 5 + CURTAIN.prerollFrames);
    expect(game.save.settings.video).toMatchObject({ view: 'first', shoulder: 'right' });
    // X sem a 3ª pessoa não faz nada.
    platform.tap('KeyX');
    expect(game.save.settings.video.shoulder).toBe('right');
    platform.tap('KeyT');
    platform.tap('KeyX');
    platform.pump(5);
    expect(game.save.settings.video).toMatchObject({ view: 'third', shoulder: 'left' });
    expect(platform.logLines).toContain('[partida] câmera: 3ª pessoa, ombro esquerdo');
    platform.tap('KeyT');
    expect(game.save.settings.video.view).toBe('first');
    game.dispose();
  }, 60_000);
});

describe('Ajustes (M2, fase 4f)', () => {
  it('menu: Ajustes → Vídeo (E) → Tamanho dos menus; na pausa, Acessibilidade → Reduzir tremor vale na hora', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'settings');
    expect(game.screen).toBe('settings');
    // E E: Tela. Da aba (o foco vai junto) desce até a 7ª linha (refino R3c: Tamanho dos menus, a última) e anda um
    // para a direita.
    platform.tap('KeyE');
    platform.tap('KeyE');
    for (let i = 0; i < 7; i++) platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    expect(game.save.settings.video.uiScale).toBe(1.1);
    // Q: Botões. Desce até "Andar: frente" (depois do dispositivo), confirma e aperta o I.
    platform.tap('KeyQ');
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('KeyI');
    expect(game.save.settings.controls.keyboardMouse.bindings).toEqual({ forward: ['key:KeyI'] });
    // De novo, mas o Esc cancela (e não sai dos Ajustes).
    platform.tap('Enter');
    platform.tap('Escape');
    expect(game.screen).toBe('settings');
    expect(game.save.settings.controls.keyboardMouse.bindings).toEqual({ forward: ['key:KeyI'] });
    platform.tap('Escape');
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    // Na partida (o foco do título ficou em Ajustes, no canto: M13, o ↓ volta ao JOGAR): P, Ajustes (2 abaixo), E ×4
    // (Acessibilidade, depois do Áudio da fase 7c), baixo, confirmar: Reduzir tremor ligado.
    platform.tap('ArrowDown');
    platform.tap('Enter');
    await untilRunning(platform, game);
    platform.tap('KeyP');
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    for (let i = 0; i < 4; i++) platform.tap('KeyE');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(game.save.settings.accessibility.reduceShake).toBe(true);
    // Q Q Q: Botões; "Pular" (dispositivo, 4 de andar, atirar, mirar, pular) vira J na hora; o P (da pausa) é recusado.
    platform.tap('KeyQ');
    platform.tap('KeyQ');
    platform.tap('KeyQ');
    for (let i = 0; i < 8; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('KeyP');
    expect(game.save.settings.controls.keyboardMouse.bindings).toEqual({ forward: ['key:KeyI'] });
    platform.tap('Enter');
    platform.tap('KeyJ');
    expect(game.save.settings.controls.keyboardMouse.bindings).toEqual({ forward: ['key:KeyI'], jump: ['key:KeyJ'] });
    game.dispose();
  }, 120_000);
});

describe('Novidades (M2, fase 4g)', () => {
  it('quem já jogava vê a Novidades uma vez antes do título; o menu principal abre de novo', async () => {
    const stats = { ...EMPTY_STATS, totals: { ...EMPTY_STATS.totals, matches: 3 } };
    const { platform, game } = await bootToTitle('web', {}, { stats: JSON.stringify(stats) });
    expect(game.screen).toBe('news');
    platform.tap('Enter');
    expect(game.screen).toBe('title');
    expect(game.save.stats.onboarding.seenNews).toBe(GAME_VERSION);
    // M9 (fase 0): os Ajustes moram no pedaço dos editores, pedido no 1º frame do título (aqui, só depois da
    // Novidades): no jogo os frames são tarefas separadas e a promessa anda entre eles; aqui, o teste espera.
    await settle();
    // Refino R3b: Título → Ajustes → Sobre (a 7ª aba) → Novidades (a última linha) → volta aos Ajustes.
    titleTo(platform, 'settings');
    for (let i = 0; i < 6; i++) platform.tap('KeyE');
    // Da aba: Copiar relatório, Novidades.
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(game.screen).toBe('news');
    platform.tap('Escape');
    expect(game.screen).toBe('settings');
    game.dispose();
  }, 60_000);

  it('o splash sai já nas Novidades do boot, uma vez só', async () => {
    const stats = { ...EMPTY_STATS, totals: { ...EMPTY_STATS.totals, matches: 3 } };
    const { platform, game, events } = await bootToTitle('web', {}, { stats: JSON.stringify(stats) });
    expect(game.screen).toBe('news');
    expect(events).toEqual(['menuReady']);
    expect(platform.logLines.filter((l) => l.startsWith(MENU_READY_MARKER))).toHaveLength(0);
    platform.tap('Enter');
    expect(game.screen).toBe('title');
    expect(events).toEqual(['menuReady']);
    expect(platform.logLines.filter((l) => l.startsWith(MENU_READY_MARKER))).toHaveLength(1);
    game.dispose();
  }, 60_000);

  it('instalação nova: direto no título, com a versão marcada como vista', async () => {
    const { game } = await bootToTitle();
    expect(game.screen).toBe('title');
    expect(game.save.stats.onboarding.seenNews).toBe(GAME_VERSION);
    game.dispose();
  }, 60_000);
});

describe('Oficina (M2, fase 5a)', () => {
  it('Laboratório abre a Oficina; duplicar um de fábrica salva, favoritar e apagar (com confirmação)', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'lab');
    expect(game.screen).toBe('workshop');
    // O foco começa no escolhido (o Vibe Bob, primeiro de fábrica). Desce 5 (Jorge the Immortal) e escolhe.
    for (let i = 0; i < 5; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    // M13 (Q3a): o confirmar já leva o foco à primeira ação do card (Editar); direita: Duplicar.
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.save.bots.map((b) => b.name)).toEqual(['Jorge the Immortal 2']);
    expect(game.save.bots[0]!.rules.hp).toBe(500);
    const id = game.save.bots[0]!.id;
    expect(id).toMatch(/^[0-9a-f]{6}$/);
    // O foco foi para a cópia na lista; direita (Editar), baixo (Favoritar), confirmar.
    platform.tap('ArrowRight');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(game.save.presets.botFavorites).toEqual([id]);
    // Apagar (à direita): o primeiro aperto só pede confirmação.
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.save.bots).toHaveLength(1);
    platform.tap('Enter');
    expect(game.save.bots).toHaveLength(0);
    expect(game.save.presets.botFavorites).toEqual([]);
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    game.dispose();
  }, 60_000);
});

describe('Laboratório (M2, fase 5b)', () => {
  it('Editar um de fábrica abre uma cópia; mudar a vida, rolar o nome e salvar; Voltar com mudança pede confirmação', async () => {
    const { platform, game } = await bootToTitle();
    // Título → Laboratório → Jorge (6º de fábrica) → direita (Editar).
    titleTo(platform, 'lab');
    for (let i = 0; i < 5; i++) platform.tap('ArrowDown');
    // M13 (Q3a): o confirmar no item leva o foco ao Editar.
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('lab');
    // E ×3: Regras; baixo (Vida) e direita: 500 → 750.
    for (let i = 0; i < 3; i++) platform.tap('KeyE');
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    // E: Nome; baixo ×2 (Rolar nome) e confirmar.
    platform.tap('KeyE');
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    // Baixo cai na fileira do canto (Voltar); direita duas vezes (Testar, Salvar).
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('workshop');
    expect(game.save.bots).toHaveLength(1);
    const bot = game.save.bots[0]!;
    expect(bot.rules.hp).toBe(750);
    expect(bot.name).not.toBe('Jorge the Immortal 2');
    expect(bot.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    // O salvo fica escolhido (foco nele): direita (Editar), confirmar; muda o nível e tenta voltar.
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('lab');
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('Escape');
    expect(game.screen).toBe('lab');
    platform.tap('Escape');
    expect(game.screen).toBe('workshop');
    expect(game.save.bots[0]).toEqual(bot);
    game.dispose();
  }, 60_000);
  it('M4 (fase 4d): sem teclado do sistema, o Nome abre o teclado do jogo; só com setas e confirmar, OK grava e B cancela', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'lab');
    for (let i = 0; i < 5; i++) platform.tap('ArrowDown');
    // M13 (Q3a): o confirmar no item leva o foco ao Editar.
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('lab');
    // E ×4: Nome; baixo (a linha do nome) e confirmar: o teclado do jogo abre por cima.
    for (let i = 0; i < 4; i++) platform.tap('KeyE');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.pump(2);
    // Q (o L do controle) apaga tudo; o foco começa no "q", e a 1ª letra sai maiúscula; direita e "w".
    for (let i = 0; i < 30; i++) platform.tap('KeyQ');
    platform.tap('Enter');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    // Baixo ×3 (linhas de baixo e Maiúsc.), baixo (Espaço), direita (OK).
    for (let i = 0; i < 4; i++) platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('lab');
    // De volta no Laboratório: baixo (Rolar), baixo (Voltar), direita ×2 (Salvar).
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('workshop');
    expect(game.save.bots[0]?.name).toBe('Qw');
    // Editar de novo e digitar, mas o Esc (o B) cancela: o nome volta.
    platform.tap('ArrowRight');
    platform.tap('Enter');
    for (let i = 0; i < 4; i++) platform.tap('KeyE');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.pump(2);
    platform.tap('Enter');
    platform.tap('Escape');
    expect(game.screen).toBe('lab');
    platform.tap('Escape');
    expect(game.screen).toBe('workshop');
    expect(game.save.bots[0]?.name).toBe('Qw');
    game.dispose();
  }, 60_000);
});

describe('Ringue (M2, fase 5c)', () => {
  it('JOGAR com um preset no Ringue carrega o mapa e a partida roda (X1)', async () => {
    const { platform, game } = await bootToTitle();
    game.save.pushRecent({
      ...DEBUT_PRESET,
      map: 'ringue',
      teams: [{ humans: 'all', bots: [] }, { bots: [{ ref: builtinBotRef('chill'), count: 1 }] }],
    });
    platform.tap('Enter');
    await untilRunning(platform, game);
    expect(platform.logLines.some((l) => l.includes('[cena] ringue (play)'))).toBe(true);
    const sim = game.match!.sim;
    platform.pump(120);
    // O jogador nasce no oeste (x < 12), dentro da área jogável do Ringue.
    const e = entityIndex(sim.controllerEntity(0));
    const x = sim.view().position[e * 3]!;
    expect(x).toBeGreaterThan(6);
    expect(x).toBeLessThan(42);
    game.dispose();
  }, 120_000);
});

describe('Bobo Training (M2, fase 5d)', () => {
  it('M6 (fase 0; M13, E): Modos → Domination: o Voltar do briefing volta ao card dele; ele abre no Construto', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'modes');
    // O Domination: o 4º dos Clássicos.
    for (let i = 0; i < 3; i++) platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('modes');
    // O foco voltou no card: Enter abre de novo, e o COMEÇAR (com o foco) joga.
    platform.tap('Enter');
    platform.tap('Enter');
    await untilRunning(platform, game);
    expect(platform.logLines.some((l) => l.includes('[cena] construto (play)'))).toBe(true);
    expect(game.save.presets.recent[0]!.mode).toBe('warfare.domination');
    game.dispose();
  }, 60_000);

  it('M6 (fase 2; M13, E): Modos → Gun Game: a escada na receita, a 1ª arma na mão e a faca do lado', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'modes');
    // O Gun Game abre a Festa, embaixo dos Times.
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter');
    await untilRunning(platform, game);
    // M14 (G): o recente guarda a opção (a escada sorteada muda a cada partida).
    expect(game.save.presets.recent[0]!.gunGame?.ladder).toBe('random');
    expect(game.save.presets.recent[0]!.weapons?.ladder?.[0]).toBe('rifle');
    const sim = game.match!.sim;
    const v = sim.view();
    const me = entityIndex(sim.controllerEntity(0));
    // A cena montou a Sorteada (13 armas com o arsenal de antes do M14; a faca fecha): a 1ª na mão, a faca do lado (6)
    // e os outros slots vazios.
    const ladder = [...v.ladder!.weapons];
    expect(ladder.length).toBeGreaterThanOrEqual(13);
    expect(ladder.at(-1)).toBe(6);
    expect(v.weapon[me]).toBe(ladder[0]);
    const slots = [...v.loadout.subarray(me * 4, me * 4 + 4)];
    expect(slots.filter((c) => c !== 255)).toEqual([ladder[0], 6]);
    game.dispose();
  }, 60_000);

  it('M14 (G): a Sorteada da 1ª partida muda com a hora do pedido, mesmo com o boot igual', async () => {
    const first = async (waitMs: number): Promise<string> => {
      const { platform, game } = await bootToTitle();
      platform.pump(1, waitMs);
      titleTo(platform, 'modes');
      platform.tap('ArrowDown');
      platform.tap('Enter');
      platform.tap('Enter');
      await untilRunning(platform, game);
      const ladder = [...game.match!.sim.view().ladder!.weapons].join();
      game.dispose();
      return ladder;
    };
    const base = await first(16);
    expect(await first(16)).toBe(base);
    expect(await first(17)).not.toBe(base);
  }, 60_000);

  it('M11 (fase 3; M13, E): Modos → Fortaleza: a cena carrega a Fazenda à noite com o gerador na sala', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'modes');
    // A Fortaleza: o 1º card da Sobrevivência (2 fileiras abaixo dos Times).
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter');
    await untilRunning(platform, game);
    expect(platform.logLines.some((l) => l.includes('[cena] farm (play)'))).toBe(true);
    expect(game.save.presets.recent[0]).toMatchObject({ map: 'farm', zombies: { variant: 'fortress' } });
    const f = game.match!.sim.view().fortress!;
    // A sala da casa (x 50..68, z 74..88), onde os bobos nascem.
    expect(f.x > 50.5 && f.x < 68 && f.z > 74.5 && f.z < 88, `gerador em (${f.x}, ${f.z})`).toBe(true);
    expect(f.hp[0]).toBe(f.maxHp);
    game.dispose();
  }, 120_000);

  it('Modos → Bobo Training: Ringue sem placar, alvos espalhados que não atacam e a linha dos números', async () => {
    const { platform, game } = await bootToTitle();
    // M13 (E): Título → Modos → o 1º card de Criar e treinar (3 fileiras abaixo dos Times) → o briefing → COMEÇAR.
    titleTo(platform, 'modes');
    expect(game.screen).toBe('modes');
    for (let i = 0; i < 3; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter');
    // O treino não vira a última partida (o JOGAR segue sendo a de antes).
    expect(game.save.presets.recent).toHaveLength(0);
    await untilRunning(platform, game);
    expect(platform.logLines.some((l) => l.includes('[cena] ringue (play)'))).toBe(true);
    // 10 s de jogo: ninguém atira no jogador (os alvos não atacam) e nenhum nasce atrás do abrigo leste.
    platform.pump(600, 1000 / 60);
    const sim = game.match!.sim;
    const v = sim.view();
    const me = entityIndex(sim.controllerEntity(0));
    expect(v.health[me]).toBe(100);
    let bots = 0;
    for (let i = 0; i < v.count; i++) {
      if (i === me || v.alive[i] !== 1 || v.kind[i] !== ENTITY_KIND.bobo) continue;
      bots++;
      // Atrás do abrigo leste (x além de 37,5 m, z entre 15 e 33 m) ninguém veria o alvo.
      const x = v.position[i * 3]!;
      const z = v.position[i * 3 + 2]!;
      expect(x > 37.5 && z > 15 && z < 33, `bot ${i} em (${x}, ${z})`).toBe(false);
    }
    expect(bots).toBe(4);
    expect(v.match.phase).not.toBe('ended');
    game.dispose();
  }, 120_000);
});

describe('Pontes do Laboratório (M2, fase 5e)', () => {
  it('Testar abre o Bobo Training com o bot (sem salvar) e Sair volta ao Laboratório', async () => {
    const { platform, game } = await bootToTitle();
    // Título → Laboratório → Jorge (6º de fábrica) → Editar.
    titleTo(platform, 'lab');
    for (let i = 0; i < 5; i++) platform.tap('ArrowDown');
    // M13 (Q3a): o confirmar no item leva o foco ao Editar.
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('lab');
    // Da aba (o foco inicial), cima dá a volta para o último botão do canto (Salvar; M13 Q3b); esquerda: Testar.
    platform.tap('ArrowUp');
    platform.tap('ArrowLeft');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    const sim = game.match!.sim;
    // Você, os 4 alvos e o bot testado (embutido).
    platform.pump(30);
    let bobos = 0;
    for (let i = 0; i < sim.view().count; i++) if (sim.view().kind[i] === ENTITY_KIND.bobo) bobos++;
    expect(bobos).toBe(6);
    // Pausa → Sair (o último item; M13 Q1a: o Treino ganhou o "Zerar números" depois do Calibrar mira).
    platform.tap('KeyP');
    for (let i = 0; i < 5; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter'); // M12 (fase 3): o Sair pede dois apertos.
    expect(game.screen).toBe('lab');
    expect(game.save.bots).toHaveLength(0);
    game.dispose();
  }, 120_000);
});

describe('Conheça o Laboratório (M2, fase 5e)', () => {
  it('sair da partida com 1 terminada mostra o card uma vez; Agora não volta ao título e não mostra de novo', async () => {
    const stats = {
      ...EMPTY_STATS,
      totals: { ...EMPTY_STATS.totals, matches: 1 },
      onboarding: { tipsSeen: [], seenNews: GAME_VERSION },
    };
    const { platform, game } = await bootToTitle('web', {}, { stats: JSON.stringify(stats) });
    expect(game.screen).toBe('title');
    const quitMatch = async (): Promise<void> => {
      platform.tap('Enter');
      await untilRunning(platform, game);
      platform.tap('KeyP');
      for (let i = 0; i < 4; i++) platform.tap('ArrowDown');
      // M12 (fase 3): o Sair da partida pede dois apertos.
      platform.tap('Enter');
      platform.tap('Enter');
    };
    await quitMatch();
    expect(game.screen).toBe('labIntro');
    expect(game.save.stats.onboarding.tipsSeen).toContain('labCard');
    // Agora não (o 3º botão).
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('title');
    await quitMatch();
    expect(game.screen).toBe('title');
    game.dispose();
  }, 120_000);
});

describe('Calibrar mira (M2, fase 5f)', () => {
  it('Ajustes → Controles → Calibrar mira abre o treino calibrando; a pausa oferece Pular calibração', async () => {
    const { platform, game } = await bootToTitle();
    // Título → Ajustes → baixo ×11 (dispositivo e as 9 linhas do teclado, com o "Correr com 2 toques" do M13 (C1),
    // depois a ação) → confirmar.
    titleTo(platform, 'settings');
    expect(game.screen).toBe('settings');
    for (let i = 0; i < 11; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    // A contagem (3 s) e o começo da calibração.
    platform.pump(240);
    expect(platform.logLines.some((l) => l.includes('[partida] calibrar mira: começou'))).toBe(true);
    // Pausa → o 2º item (Pular calibração).
    platform.tap('KeyP');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(platform.logLines.some((l) => l.includes('[partida] calibrar mira: pulou'))).toBe(true);
    expect(game.scene?.paused).toBe(false);
    game.dispose();
  }, 120_000);
});

describe('sofá (M3, fase 1b)', () => {
  it('Jogar no sofá: o teclado é o P1; o controle 2 entra, troca de lado e sai; Começar joga com os assentos', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'couch');
    expect(game.screen).toBe('couch');
    const pad = platform.rawNext.gamepads[1]!;
    pad.connected = true;
    pad.id = 'controle de teste';
    const tapPad = (button: number): void => {
      pad.buttons[button] = 1;
      platform.pump(1);
      pad.buttons[button] = 0;
      platform.pump(1);
    };
    // O A do controle 2 entra (e não aperta o Começar, que é do P1).
    tapPad(PAD_BUTTON.faceDown);
    expect(game.screen).toBe('couch');
    expect(platform.logLines.some((l) => l.includes('sofá: P2 entrou (Controle 2)'))).toBe(true);
    // Direita: contra o P1; o voltar dele (botão da direita na web) sai; o Start entra de novo.
    tapPad(PAD_BUTTON.dpadRight);
    tapPad(PAD_BUTTON.faceRight);
    expect(platform.logLines.some((l) => l.includes('sofá: P2 saiu'))).toBe(true);
    tapPad(PAD_BUTTON.start);
    tapPad(PAD_BUTTON.dpadLeft);
    // Fase 1e: o ombro direito sobe a mira do P2 em 0,1× e o botão de cima inverte o Y (fica guardado).
    tapPad(PAD_BUTTON.bumperRight);
    tapPad(PAD_BUTTON.faceUp);
    expect(game.save.settings.couch.p2).toEqual({ sensitivity: 1.1, invertY: true });
    expect(game.screen).toBe('couch');
    // O Enter do P1 começa (o foco abre no Começar).
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    expect(platform.logLines.some((l) => l.includes('sofá: 2 jogadores (Teclado e mouse, Controle 2 contra)'))).toBe(
      true,
    );
    await untilRunning(platform, game);
    // Fase 1c: o controle 3, livre, segura A por 1 s e entra no meio, no lugar de um bot do time com menos humanos
    // locais (aqui 1 a 1: o primeiro bot da lista). Antes de 1 s, nada.
    const pad3 = platform.rawNext.gamepads[2]!;
    pad3.connected = true;
    pad3.id = 'controle 3 de teste';
    pad3.buttons[PAD_BUTTON.faceDown] = 1;
    platform.pump(30);
    expect(platform.logLines.some((l) => l.includes('entrou no meio'))).toBe(false);
    platform.pump(40);
    pad3.buttons[PAD_BUTTON.faceDown] = 0;
    platform.pump(2);
    const joinedLine = platform.logLines.find((l) => l.includes('[partida] sofá: P3 entrou no meio (controle 3)'));
    expect(joinedLine).toBeDefined();
    // M13 (Q2): o boneco dele passa a se chamar P3 (o aviso central diz no lugar de quem ele entrou).
    expect(joinedLine).toMatch(/no lugar de /);
    // O Start do P3 pausa: a pausa é dele (Continuar, Trocar de time e Sair do sofá). M13 (Q2): baixo e A trocam de
    // time (no lugar de um bot de lá).
    const tap3 = (button: number): void => {
      pad3.buttons[button] = 1;
      platform.pump(1);
      pad3.buttons[button] = 0;
      platform.pump(1);
    };
    tap3(PAD_BUTTON.start);
    expect(game.scene?.paused).toBe(true);
    tap3(PAD_BUTTON.dpadDown);
    tap3(PAD_BUTTON.faceDown);
    expect(platform.logLines.some((l) => l.includes('[partida] sofá: P3 trocou para o time'))).toBe(true);
    expect(game.scene?.paused).toBe(false);
    // Revisão: trocando de volta, ele volta ao boneco em que entrou (o bot dele recupera o nome; nada de dois "P3").
    const original = joinedLine!.split('no lugar de ')[1]!;
    tap3(PAD_BUTTON.start);
    tap3(PAD_BUTTON.dpadDown);
    tap3(PAD_BUTTON.faceDown);
    const back = platform.logLines.filter((l) => l.includes('[partida] sofá: P3 trocou para o time'));
    expect(back).toHaveLength(2);
    expect(back[1]!.endsWith(`no lugar de ${original}`)).toBe(true);
    // De novo: baixo, baixo e A saem, e um bot assume.
    tap3(PAD_BUTTON.start);
    expect(game.scene?.paused).toBe(true);
    tap3(PAD_BUTTON.dpadDown);
    tap3(PAD_BUTTON.dpadDown);
    tap3(PAD_BUTTON.faceDown);
    expect(platform.logLines.some((l) => l.includes('[partida] sofá: P3 saiu; um bot assume'))).toBe(true);
    expect(game.scene?.paused).toBe(false);
    // O controle do P2 cai: pausa e avisa; ele volta no mesmo índice e o P1 continua.
    pad.connected = false;
    platform.pump(2);
    expect(platform.logLines.some((l) => l.includes('[partida] sofá: controle do P2 desconectado'))).toBe(true);
    expect(game.scene?.paused).toBe(true);
    pad.connected = true;
    platform.pump(2);
    platform.tap('Enter');
    expect(game.scene?.paused).toBe(false);
    // Sai pela pausa (P, 5 × baixo, Sair; M13: com o item Jogadores na web): volta para o sofá, com os mesmos
    // jogadores (M13 Q2: os da partida: o P2 com o controle 2); o Esc do P1 fecha.
    platform.tap('KeyP');
    for (let i = 0; i < 5; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter'); // M12 (fase 3): o Sair pede dois apertos.
    expect(game.screen).toBe('couch');
    expect(platform.logLines.some((l) => l.includes('[game] sofá: 2 jogador(es) lembrados da partida'))).toBe(true);
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    game.dispose();
  }, 120_000);
});

describe('o pedaço dos editores sob demanda (M13, E, AN7)', () => {
  const bootSlow = async (
    extra: {
      localEdition?: boolean;
      loadScene?: () => Promise<SceneBundle>;
      nullRenderer?: typeof createNullRenderer;
    } = {},
    store: Readonly<Record<string, string>> = {},
  ) => {
    const slow = slowEditors();
    const platform = createFakePlatform({ store });
    const game = startGame({
      platform,
      createRenderer: null,
      nullRenderer: createNullRenderer,
      loadScene,
      loadEditors: slow.load,
      ...extra,
    });
    platform.pump(2);
    await settle();
    platform.pump(2);
    return { platform, game, slow };
  };

  it('o JOGAR logo de cara baixa a cena sozinho: o pedaço só é pedido com ela carregada e o menu parado', async () => {
    const { platform, game, slow } = await bootSlow();
    expect(game.screen).toBe('title');
    // Antes de 1,5 s de menu, nada é pedido; o JOGAR abre a cena.
    expect(slow.calls).toBe(0);
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    // A espera passou com a cena carregando: o pedaço continua esperando (não divide a banda com ela).
    platform.pump(1, 1600);
    expect(slow.calls).toBe(0);
    await untilRunning(platform, game);
    platform.pump(2);
    expect(slow.calls).toBe(1);
    slow.release();
    await settle();
    game.dispose();
  }, 120_000);

  it('M14 (T): o JOGAR com o Gun Game da última vez pede o pedaço na hora, e o loading espera por ele', async () => {
    const requests: SceneRequest[] = [];
    const module: typeof SCENE_MODULE = {
      ...SCENE_MODULE,
      createScene(host, request) {
        requests.push(request);
        return SCENE_MODULE.createScene(host, request);
      },
    };
    const recent = [EDITORS.moreModePreset('gunGame')];
    let draws = 0;
    const nullRenderer = () => ({ ...createNullRenderer(), drawUi: () => void draws++ });
    const { platform, game, slow } = await bootSlow(
      { loadScene: () => Promise.resolve({ module }), nullRenderer },
      { presets: JSON.stringify({ recent, saved: [], favorites: [], botFavorites: [] }) },
    );
    platform.tap('Enter');
    await settle();
    platform.pump(20);
    expect(game.screen).toBe('scene');
    expect([slow.calls, requests.length]).toEqual([1, 0]);
    // O loading continua desenhando enquanto espera (parecia travado).
    draws = 0;
    platform.pump(10);
    expect(draws).toBe(10);
    slow.release();
    await settle();
    await untilRunning(platform, game);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.gunGame).toBe(EDITORS.createGunGameHud);
    platform.pump(30);
    game.dispose();
  }, 120_000);

  it('MODOS antes de o pedaço chegar pede na hora ("Abrindo…") e abre o hub quando ele chega', async () => {
    const { platform, game, slow } = await bootSlow();
    titleTo(platform, 'modes');
    expect(slow.calls).toBe(1);
    expect(game.screen).toBe('title');
    expect(platform.logLines.filter((l) => l.includes('[game] abrindo: esperando o pedaço'))).toHaveLength(1);
    slow.release();
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('modes');
    game.dispose();
  }, 60_000);

  it('no sofá da web, MODOS também espera o pedaço (com o "Abrindo…" na linha de cima) e abre o hub', async () => {
    const { platform, game, slow } = await bootSlow();
    titleTo(platform, 'couch');
    expect(game.screen).toBe('couch');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(slow.calls).toBe(1);
    expect(game.screen).toBe('couch');
    expect(platform.logLines.some((l) => l.includes('[game] abrindo: esperando o pedaço'))).toBe(true);
    slow.release();
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('couch');
    game.dispose();
  }, 60_000);
});

describe('a volta dos Modos (M13, E, revisão)', () => {
  it('a 1ª partida terminada jogada pelos Modos mostra o "Conheça o Laboratório" antes de voltar aos Modos', async () => {
    const stats = {
      ...EMPTY_STATS,
      totals: { ...EMPTY_STATS.totals, matches: 1 },
      onboarding: { tipsSeen: [], seenNews: GAME_VERSION },
    };
    const fake = signalScene();
    const { platform, game } = await bootToTitle(
      'web',
      { loadScene: fake.loadScene },
      { stats: JSON.stringify(stats) },
    );
    titleTo(platform, 'modes');
    platform.tap('Enter');
    platform.tap('Enter');
    await untilRunning(platform, game);
    fake.send('quit');
    platform.pump(1);
    expect(game.screen).toBe('labIntro');
    // Agora não (o 3º botão): a casa (o card abre na volta; os Modos ficam para o próximo Sair).
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('title');
    game.dispose();
  }, 120_000);

  it('no lobby do Switch: o Sair de uma partida dos Modos volta a eles e o "Outro modo" abre o hub; o Voltar, o lobby', async () => {
    const fake = signalScene();
    const { platform, game } = await bootToTitle('web', { localEdition: true, loadScene: fake.loadScene });
    expect(game.screen).toBe('couch');
    platform.tap('Enter');
    // COMEÇAR | MODOS: o hub, o card com o foco (os Times), o briefing e o COMEÇAR.
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('modes');
    platform.tap('Enter');
    platform.tap('Enter');
    await untilRunning(platform, game);
    fake.send('quit');
    platform.pump(1);
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('couch');
    // Do lobby (o COMEÇAR com o foco), o "Outro modo" do resultado abre o hub; o Voltar dele, o lobby.
    platform.tap('Enter');
    await untilRunning(platform, game);
    fake.send('modes');
    platform.pump(1);
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('couch');
    game.dispose();
  }, 120_000);
});
describe('sofá da web com os Modos (M13, E)', () => {
  it('MODOS abre o hub com os assentos; PERSONALIZAR, a Personalizada da partida do painel; a volta é o sofá', async () => {
    const { platform, game } = await bootToTitle();
    titleTo(platform, 'couch');
    expect(game.screen).toBe('couch');
    const pad = platform.rawNext.gamepads[1]!;
    pad.connected = true;
    pad.id = 'controle de teste';
    pad.buttons[PAD_BUTTON.faceDown] = 1;
    platform.pump(1);
    pad.buttons[PAD_BUTTON.faceDown] = 0;
    platform.pump(1);
    expect(platform.logLines.some((l) => l.includes('sofá: P2 entrou (Controle 2)'))).toBe(true);
    // COMEÇAR | MODOS | PERSONALIZAR | VOLTAR: à direita do COMEÇAR, o MODOS; o Voltar do hub volta ao sofá.
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('couch');
    // PERSONALIZAR: a Personalizada com a partida do painel; o Voltar dela volta ao sofá.
    platform.tap('ArrowRight');
    platform.tap('Enter');
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('custom');
    platform.tap('Escape');
    expect(game.screen).toBe('couch');
    // MODOS → Times → COMEÇAR: a partida sai com os 2 assentos; o Sair volta aos Modos e o Voltar deles, ao sofá.
    platform.tap('ArrowLeft');
    platform.tap('Enter');
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    expect(platform.logLines.some((l) => l.includes('sofá: 2 jogadores'))).toBe(true);
    await untilRunning(platform, game);
    platform.tap('KeyP');
    for (let i = 0; i < 5; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('modes');
    expect(platform.logLines.some((l) => l.includes('[game] sofá: 2 jogador(es) lembrados da partida'))).toBe(true);
    platform.tap('Escape');
    expect(game.screen).toBe('couch');
    game.dispose();
  }, 120_000);
});
describe('LOCAL EDITION (M4, fase 1)', () => {
  it('abre no lobby, sem título; o 1º Enter só põe o P1; as telas voltam para o lobby com ele sentado', async () => {
    const { platform, game, events } = await bootToTitle('web', { localEdition: true });
    expect(game.screen).toBe('couch');
    expect(events).toContain('menuReady');
    // O 1º Enter põe o teclado no P1 e não começa a partida.
    platform.tap('Enter');
    expect(game.screen).toBe('couch');
    expect(platform.logLines.some((l) => l.includes('[game] sofá: P1 entrou'))).toBe(true);
    // COMEÇAR | Modos | Surpreenda-me; embaixo, Meu Bobo, Laboratório, Ajustes, Testes, Sair (do COMEÇAR, o baixo
    // cai no Laboratório, o mais perto).
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('settings');
    platform.tap('Escape');
    expect(game.screen).toBe('couch');
    // Modos e o voltar dele também caem no lobby (o título não existe).
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('couch');
    // O P1 não entrou de novo: o COMEÇAR (com o foco) joga.
    expect(platform.logLines.filter((l) => l.includes('[game] sofá: P1 entrou')).length).toBe(1);
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    // Pausa → Sair da partida (o 6º item: o sofá tem Jogadores): a volta é o lobby.
    platform.tap('KeyP');
    for (let i = 0; i < 5; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter'); // M12 (fase 3): o Sair pede dois apertos.
    platform.pump(2);
    expect(game.screen).toBe('couch');
    game.dispose();
  }, 120_000);

  it('Sair: o 1º aperto arma, sair do botão desarma, dois apertos seguidos fecham o jogo', async () => {
    const { platform, game } = await bootToTitle('web', { localEdition: true });
    platform.tap('Enter');
    // Do COMEÇAR: baixo (Laboratório) e 2 para a direita (Ajustes, Sair). M13 (E, AN4): a web não tem mais o Testes (a
    // Cena-vitrine foi para Ajustes › Sobre).
    platform.tap('ArrowDown');
    for (let i = 0; i < 2; i++) platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(platform.exits).toBe(0);
    platform.tap('ArrowLeft');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(platform.exits).toBe(0);
    platform.tap('Enter');
    expect(platform.exits).toBe(1);
    game.dispose();
  }, 60_000);

  it('fase 3: a pausa do sistema abre a página Jogadores; A num controle livre entra ou fica no lugar de quem caiu; B sai; a bateria avisa uma vez', async () => {
    let battery: BatteryReading | null = { level: 0.15, charging: false };
    const { platform, game } = await bootToTitle('web', { localEdition: true, battery: () => battery });
    platform.tap('Enter');
    const pad = (i: number, id: string) => {
      const p = platform.rawNext.gamepads[i]!;
      p.connected = true;
      p.id = id;
      return (button: number): void => {
        p.buttons[button] = 1;
        platform.pump(1);
        p.buttons[button] = 0;
        platform.pump(1);
      };
    };
    const tap2 = pad(1, 'controle 2 de teste');
    tap2(PAD_BUTTON.faceDown);
    expect(platform.logLines.some((l) => l.includes('sofá: P2 entrou (Controle 2)'))).toBe(true);
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    platform.pump(30);
    // A bateria (15%, sem carregar): um aviso só, mesmo com a partida seguindo.
    platform.pump(400);
    expect(platform.logLines.filter((l) => l.includes('[partida] bateria em 15% sem carregar: aviso')).length).toBe(1);
    battery = null;
    // HOME/dock (a pausa do sistema): na LOCAL EDITION, a página Jogadores. Um A só (sem segurar) no controle 3 entra.
    platform.firePause();
    platform.pump(1);
    expect(game.scene?.paused).toBe(true);
    const tap3 = pad(2, 'controle 3 de teste');
    tap3(PAD_BUTTON.faceDown);
    expect(platform.logLines.some((l) => l.includes('[partida] sofá: P3 entrou no meio (controle 3)'))).toBe(true);
    expect(game.scene?.paused).toBe(true);
    // O B (botão da direita na web) do P3 sai do sofá; a partida continua pausada.
    tap3(PAD_BUTTON.faceRight);
    expect(platform.logLines.some((l) => l.includes('[partida] sofá: P3 saiu; um bot assume'))).toBe(true);
    expect(game.scene?.paused).toBe(true);
    platform.tap('Enter');
    expect(game.scene?.paused).toBe(false);
    // O controle do P2 cai: a pausa abre na página; o A do controle 4 (um Joy-Con que voltou em outro índice) fica no
    // lugar dele, e o Enter do P1 continua.
    platform.rawNext.gamepads[1]!.connected = false;
    platform.pump(2);
    expect(game.scene?.paused).toBe(true);
    const tap4 = pad(3, 'controle 4 de teste');
    tap4(PAD_BUTTON.faceDown);
    expect(platform.logLines.some((l) => l.includes('[partida] sofá: o P2 agora joga no controle 4'))).toBe(true);
    expect(platform.logLines.some((l) => l.includes('P4 entrou no meio'))).toBe(false);
    expect(game.scene?.paused).toBe(true);
    platform.tap('Enter');
    expect(game.scene?.paused).toBe(false);
    // O controle 2 volta: o assento é do controle 4 agora (nada de pausa nova).
    platform.rawNext.gamepads[1]!.connected = true;
    platform.pump(2);
    expect(game.scene?.paused).toBe(false);
    game.dispose();
  }, 120_000);
});

describe('pasta oficina/ no boot (M4, fase 2c)', () => {
  it('os arquivos entram quando as telas de edição chegam; o quebrado vira linha no registro', async () => {
    const bot = { ...builtinBot('chill-bob')!, id: 'pc-bot-boot', name: 'Do PC' };
    const { platform, game } = await bootToTitle('switch', {
      workshopFiles: () => [
        { name: 'bot.json', text: JSON.stringify(bot) },
        { name: 'ruim.json', text: 'nada' },
      ],
    });
    platform.pump(2);
    await settle();
    expect(game.save.bots.map((b) => b.id)).toContain('pc-bot-boot');
    expect(platform.logLines.some((l) => l.includes('oficina: ruim.json ignorado (não é JSON)'))).toBe(true);
    expect(platform.logLines.some((l) => l.includes('oficina: 1 bot(s) e 0 preset(s) novos'))).toBe(true);
    game.dispose();
  }, 60_000);
});

describe('heap no runtime.log (M4, fase 7a)', () => {
  it('no Switch, uma linha [mem] por minuto de partida com o heap, o pico e o teto', async () => {
    const { platform, game } = await bootToTitle('switch');
    platform.tap('Enter');
    await untilRunning(platform, game);
    const before = platform.logLines.filter((l) => l.startsWith('[mem]')).length;
    for (let i = 0; i < 62; i++) platform.pump(60);
    const lines = platform.logLines.filter((l) => l.startsWith('[mem]'));
    expect(lines.length - before).toBeGreaterThanOrEqual(1);
    expect(lines[0]).toBe('[mem] t=1min heap_mb=41.2 max_mb=41.2 limite_mb=537');
    game.dispose();
  }, 180_000);
});

// --- M5 (fase 4c): o Online pelo título, com uma sala de mentira (a de verdade é da web, com o `net`) ---

interface FakeRoom extends OnlineRoom {
  status: OnlineRoom['status'];
  end: OnlineRoom['end'];
  view: OnlineRoom['view'];
  mySlot: number;
  match: OnlineMatchStart | null;
  readonly calls: string[];
  readonly choices: OnlineRoomChoice[];
  readonly notices: ('friend' | 'host')[];
}

/** Uma sessão de mentira: o host lê o amigo parado; o cliente só manda a entrada; `close()` fecha a partida. */
function fakeSession(
  role: 'host' | 'client',
  calls: string[],
  zombiePool?: number,
): { session: OnlineSession; close(): void; absent: { s: number; notified: boolean } } {
  let closed = false;
  const absent = { s: 0, notified: false };
  const hostStats = {
    sentBytes: 0,
    receivedBytes: 0,
    peers: 3,
    snapshots: 0,
    lagTicks: -1,
    reconciles: 0,
    mispredicts: 0,
  };
  const session: OnlineSession = {
    role,
    humans: 2,
    ...(zombiePool !== undefined ? { zombiePool } : {}),
    localController: role === 'host' ? 0 : 1,
    remoteControllers: role === 'host' ? [1] : [0],
    names: ['Erick', 'Bia'],
    get closed() {
      return closed;
    },
    attachHost: () => ({
      receive: () => void calls.push('receive'),
      writeRemoteFrame: () => true,
      recordEvents: () => undefined,
      // M5 (fase 7a): um snapshot por quadro com ticks para os 3 amigos (1 KB para cada).
      afterTicks: () => {
        hostStats.snapshots++;
        hostStats.sentBytes += 3 * 1024;
        hostStats.receivedBytes += 3 * 512;
      },
      takeLost: () => 0,
      takeControl: () => 0,
      setAway: (on) => void calls.push(`away:${on}`),
      stats: hostStats,
      dispose: () => void calls.push('host-dispose'),
    }),
    attachClient: (_sim, write) => {
      const f = { seq: 0, buttons: 0, moveX: 0, moveY: 0, yaw: 0, pitch: 0, weapon: 0, primary: 0 };
      let seq = 0;
      // M5 (fase 7a): 2 KB descem e 1 KB sobe a cada quadro de atualização (a conta do F2 e da linha `[rede]`).
      const stats = {
        sentBytes: 0,
        receivedBytes: 0,
        peers: 1,
        snapshots: 0,
        lagTicks: 6,
        reconciles: 0,
        mispredicts: 0,
      };
      return {
        stats,
        update: () => {
          write(f, ++seq);
          stats.sentBytes += 1024;
          stats.receivedBytes += 2048;
          stats.snapshots++;
          calls.push('client-update');
          return 0;
        },
        alpha: 0,
        get hostAbsentS() {
          return absent.s;
        },
        get hostAwayNotified() {
          return absent.notified;
        },
        dispose: () => void calls.push('client-dispose'),
      };
    },
  };
  return { session, close: () => (closed = true), absent };
}

function fakeRoom(role: 'host' | 'client', code: string): FakeRoom {
  const calls: string[] = [];
  const choices: OnlineRoomChoice[] = [];
  const notices: ('friend' | 'host')[] = [];
  const room: FakeRoom = {
    role,
    code,
    status: role === 'host' ? 'lobby' : 'connecting',
    end: null,
    view:
      role === 'host'
        ? {
            code,
            locked: false,
            summary: '',
            teams: true,
            playing: false,
            members: [{ slot: 0, name: '', team: -1, ready: true }],
          }
        : null,
    mySlot: role === 'host' ? 0 : -1,
    match: null,
    calls,
    choices,
    notices,
    takeVersionNotice: () => notices.shift() ?? null,
    update: () => void (calls.length < 5000 && calls.push('update')),
    setChoice: (c) => void choices.push(c),
    setSummary: (text, teams) => void calls.push(`summary:${text}:${teams}`),
    setLocked: (on) => void calls.push(`lock:${on}`),
    kick: (slot) => void calls.push(`kick:${slot}`),
    start(recipe, seed, controllers, zombies) {
      calls.push(`pool:${zombies}`);
      calls.push(`start:${seed}:${controllers.join(',')}`);
      room.status = 'playing';
      room.match = { recipe, seed, session: fakeSession('host', calls).session };
      return room.match;
    },
    reopen: () => {
      calls.push('reopen');
      room.status = 'lobby';
    },
    copyLink: () => Promise.resolve(true),
    leave: () => {
      calls.push('leave');
      room.status = 'ended';
    },
  };
  return room;
}

async function bootWithOnline(
  store: Readonly<Record<string, string>> = {},
  onlineLink?: string,
  mobile = false,
  /** M13 (E): o pedaço dos editores que chega quando o teste quiser (`slowEditors`). */
  editorsLoader: () => Promise<Editors> = loadEditors,
) {
  const platform = createFakePlatform({ store });
  // M5 (fase 6b): um celular (o host com o teto menor e os snapshots a 20 Hz).
  if (mobile) (platform.features as { profileHint: string }).profileHint = 'mobile';
  const made: FakeRoom[] = [];
  const rooms: OnlineRooms = {
    create: (choice, snapshotHz) => {
      const r = fakeRoom('host', 'BOBOS');
      r.calls.push(`hz:${snapshotHz}`);
      r.choices.push(choice);
      made.push(r);
      return r;
    },
    join: (code, choice) => {
      const r = fakeRoom('client', code);
      r.choices.push(choice);
      made.push(r);
      return r;
    },
    codeAlphabet: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
    codeLength: 5,
    codeFromLink: (text) => /sala=([a-z2-9]{5})/i.exec(text)?.[1]?.toUpperCase() ?? null,
    newDeviceId: () => '0123456789abcdef',
  };
  const game = startGame({
    platform,
    createRenderer: null,
    nullRenderer: createNullRenderer,
    loadScene,
    loadEditors: editorsLoader,
    loadOnline: () => Promise.resolve({ module: ONLINE, rooms }),
    ...(onlineLink !== undefined ? { onlineLink } : {}),
  });
  platform.pump(2);
  await settle();
  platform.pump(2);
  await editorsArrive(platform);
  return { platform, game, made };
}

/** Do título ao Online. M13 (D): embaixo dos cards, SOFÁ | ONLINE | OFICINA. */
async function openOnlineFromTitle(platform: FakePlatform): Promise<void> {
  platform.tap('ArrowDown');
  platform.tap('ArrowDown');
  platform.tap('ArrowRight');
  platform.tap('Enter');
  await settle();
  platform.pump(2);
}

/** O teclado do sistema (a web) de mentira: o teste é quem digita. */
function systemKeyboard(platform: FakePlatform, onOpen?: (listener: TextInputListener) => void) {
  const state: { listener: TextInputListener | null } = { listener: null };
  (platform as { textInput: Platform['textInput'] }).textInput = {
    available: true,
    open: (_request, listener) => {
      state.listener = listener;
      onOpen?.(listener);
      return { close: () => (state.listener = null) };
    },
  };
  return state;
}

describe('o Online pelo título (M5 fase 4c)', () => {
  it('host: o aviso na 1ª vez, Criar sala, Começar, a partida online e a volta à sala', async () => {
    const { platform, game, made } = await bootWithOnline();
    expect(game.screen).toBe('title');
    await openOnlineFromTitle(platform);
    expect(game.screen).toBe('online');
    // O aviso de privacidade: Entendi grava a versão lida no perfil `online@1`.
    platform.tap('Enter');
    const profile = JSON.parse(platform.storage.get(ONLINE.ONLINE_PROFILE_KEY)!) as { privacy: number };
    expect(profile.privacy).toBe(ONLINE.ONLINE_PRIVACY_VERSION);
    // A casa: o foco em Criar sala.
    platform.tap('Enter');
    const room = made[0]!;
    expect(room.role).toBe('host');
    expect(room.calls.some((c) => c.startsWith('summary:') && c.endsWith(':true'))).toBe(true);
    expect(room.calls).toContain('update');
    // Um amigo ainda no resultado da partida anterior: Começar espera por ele (nada começa).
    const away = {
      code: 'BOBOS',
      locked: false,
      summary: '',
      teams: true,
      playing: false,
      members: [
        { slot: 0, name: '', team: -1, ready: true },
        { slot: 1, name: 'Bia', team: 1, ready: false },
      ],
    };
    room.view = away;
    platform.pump(2);
    platform.tap('Enter');
    expect(room.calls.some((c) => c.startsWith('start:'))).toBe(false);
    expect(game.screen).toBe('online');
    // Ele voltou: na sala, o foco em Começar abre a partida com a sessão online (o host com o diretor dos bots).
    room.view = { ...away, members: away.members.map((m) => ({ ...m, ready: true })) };
    platform.pump(2);
    platform.tap('Enter');
    // Os dois na partida: o host (laranja) é o controlador 0 e a Bia (azul), o 1.
    expect(room.calls.find((c) => c.startsWith('start:'))).toMatch(/:0,1$/);
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    expect(game.match!.online).toBe(true);
    expect(game.match!.director).not.toBeNull();
    platform.pump(10);
    expect(room.calls).toContain('receive');
    // Pausa → Sair (4 × baixo): o host volta à sala e ela volta ao lobby.
    platform.firePause();
    platform.pump(1);
    for (let i = 0; i < 4; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter'); // M12 (fase 3): o Sair pede dois apertos.
    expect(game.screen).toBe('online');
    expect(room.calls).toContain('host-dispose');
    expect(room.calls).toContain('reopen');
    expect(game.match).toBeNull();
    // Voltar não sai da sala (põe o foco no Sair da sala); o Enter nele sai.
    platform.tap('Escape');
    platform.tap('Enter');
    expect(room.calls).toContain('leave');
    expect(game.onlineRoom).toBeNull();
    // Da casa, Voltar volta ao título.
    platform.tap('Escape');
    expect(game.screen).toBe('title');
    game.dispose();
  }, 60_000);

  it('amigo: o código por link colado, a espera, a sala, a partida do host e sair pela pausa sai da sala', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({
        format: 'boboforces/online@1',
        name: 'Bia',
        privacy: ONLINE.ONLINE_PRIVACY_VERSION,
      }),
    };
    const { platform, game, made } = await bootWithOnline(store);
    const keyboard = systemKeyboard(platform);
    await openOnlineFromTitle(platform);
    // Sem o aviso (já lido): a casa, com o foco em Criar sala; Entrar com código logo abaixo abre a digitação.
    platform.tap('ArrowDown');
    platform.tap('Enter');
    const listener = keyboard.listener!;
    expect(listener).not.toBeNull();
    // Colou o link inteiro: o código sai do `#sala=`.
    listener.onChange('https://jogo.test/#sala=ab3cd', 0);
    listener.onSubmit('https://jogo.test/#sala=ab3cd');
    platform.pump(2);
    const room = made[0]!;
    expect([room.role, room.code]).toEqual(['client', 'AB3CD']);
    expect(room.choices[0]!.name).toBe('Bia');
    // O host respondeu: a sala.
    room.status = 'lobby';
    room.mySlot = 1;
    room.view = {
      code: 'AB3CD',
      locked: false,
      summary: 'Times · Construto',
      teams: true,
      playing: false,
      members: [
        { slot: 0, name: 'Erick', team: 0, ready: true },
        { slot: 1, name: 'Bia', team: -1, ready: true },
      ],
    };
    platform.pump(3);
    // O foco no time: direita troca de "tanto faz" para o laranja.
    platform.tap('ArrowRight');
    expect(room.choices.at(-1)!.team).toBe(0);
    // O host começou: a receita passa pelo validador e a partida abre com a sessão do amigo.
    const fake = fakeSession('client', room.calls);
    room.status = 'playing';
    room.match = { recipe: DEBUT_PRESET, seed: 5, session: fake.session };
    platform.pump(1);
    expect(game.screen).toBe('scene');
    expect(room.choices.at(-1)!.ready).toBe(false);
    await untilRunning(platform, game);
    expect(game.match!.director).toBeNull();
    platform.pump(5);
    expect(room.calls).toContain('client-update');
    // A partida fecha (o host voltou ao lobby): de volta à sala, pronto de novo.
    fake.close();
    room.status = 'lobby';
    platform.pump(2);
    expect(game.screen).toBe('online');
    platform.pump(2);
    expect(room.choices.at(-1)!.ready).toBe(true);
    // A próxima partida: sair pela pausa (sem o Ajustar desafio: 3 × baixo) sai da sala.
    const next = fakeSession('client', room.calls);
    room.status = 'playing';
    room.match = { recipe: DEBUT_PRESET, seed: 6, session: next.session };
    platform.pump(1);
    await untilRunning(platform, game);
    platform.firePause();
    platform.pump(1);
    for (let i = 0; i < 3; i++) platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter'); // M12 (fase 3): o Sair pede dois apertos.
    expect(game.screen).toBe('online');
    expect(room.calls).toContain('leave');
    expect(game.onlineRoom).toBeNull();
    game.dispose();
  }, 60_000);

  it('M5 (fase 5a): o host ausente: a faixa no amigo e, num PvP, o resultado depois de 10 s', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({ format: 'boboforces/online@1', name: 'Bia', privacy: 1 }),
    };
    const { platform, game, made } = await bootWithOnline(store, '#sala=AB3CD');
    await settle();
    platform.pump(2);
    platform.tap('Enter');
    const room = made[0]!;
    room.status = 'playing';
    room.mySlot = 1;
    const fake = fakeSession('client', room.calls);
    room.match = { recipe: DEBUT_PRESET, seed: 7, session: fake.session };
    platform.pump(1);
    await untilRunning(platform, game);
    // Só silêncio (pode ser a minha conexão): a faixa, sem contagem e sem fim. M13 (Q2): "Sem sinal do host".
    fake.absent.s = 12;
    platform.pump(2);
    expect(platform.logLines.some((l) => l.includes('[partida] host ausente (sem sinal)'))).toBe(true);
    expect(platform.logLines.some((l) => l.includes('o host não voltou em 10 s'))).toBe(false);
    fake.absent.s = 0;
    platform.pump(1);
    // O aviso do host: a contagem do PvP.
    fake.absent.notified = true;
    fake.absent.s = 4;
    platform.pump(2);
    expect(platform.logLines.some((l) => l.includes('[partida] host ausente (PvP: 10 s)'))).toBe(true);
    fake.absent.s = 10.2;
    platform.pump(2);
    expect(platform.logLines.some((l) => l.includes('o host não voltou em 10 s'))).toBe(true);
    // O resultado online (só "Voltar à sala"): o Enter volta à sala. M12 (fase 2): depois da trava de 0,5 s.
    platform.pump(40);
    platform.tap('Enter');
    expect(game.screen).toBe('online');
    game.dispose();
  }, 60_000);

  it('M5 (fase 5b): a conexão cai no meio da partida: "voltando à sala" e de volta à partida', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({ format: 'boboforces/online@1', name: 'Bia', privacy: 1 }),
    };
    const { platform, game, made } = await bootWithOnline(store, '#sala=AB3CD');
    await settle();
    platform.pump(2);
    platform.tap('Enter');
    const room = made[0]!;
    // O aparelho ganhou um id (sorteado e guardado no perfil) e ele foi com o Entrar.
    const saved = JSON.parse(platform.storage.get(ONLINE.ONLINE_PROFILE_KEY)!) as { id: string };
    expect(saved.id).toMatch(/^[0-9a-f]{16}$/);
    room.status = 'playing';
    room.mySlot = 1;
    const first = fakeSession('client', room.calls);
    room.match = { recipe: DEBUT_PRESET, seed: 7, session: first.session };
    platform.pump(1);
    await untilRunning(platform, game);
    // Caiu: a partida fecha para este aparelho e o Online mostra "voltando".
    first.close();
    room.status = 'reconnecting';
    platform.pump(3);
    expect(game.screen).toBe('online');
    expect(platform.logLines.some((l) => l.includes('[online] voltando à sala AB3CD'))).toBe(true);
    // Voltou: o host mandou o começo de novo; o amigo entra na partida.
    room.status = 'playing';
    room.match = { recipe: DEBUT_PRESET, seed: 7, session: fakeSession('client', room.calls).session };
    platform.pump(2);
    expect(game.screen).toBe('scene');
    game.dispose();
  }, 60_000);

  it('M5 (fase 5c): versão antiga: procura a nova, o Atualizar acende quando ela chega e aplica; o host é avisado', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({ format: 'boboforces/online@1', name: 'Bia', privacy: 1 }),
    };
    const { platform, game, made } = await bootWithOnline(store, '#sala=AB3CD');
    const updates = { ready: false, checks: 0, applied: 0 };
    (platform as { updates?: Platform['updates'] }).updates = {
      get ready() {
        return updates.ready;
      },
      apply: () => void updates.applied++,
      check: () => void updates.checks++,
    };
    await settle();
    platform.pump(2);
    platform.tap('Enter');
    const room = made[0]!;
    room.status = 'ended';
    room.end = 'update-self';
    platform.pump(2);
    expect(updates.checks).toBe(1);
    // Ainda sem a versão nova, o Atualizar fica apagado; quando ela chega, ele acende.
    updates.ready = true;
    platform.pump(2);
    // Chegou: o foco vai para o Atualizar, e o Enter aplica.
    platform.tap('Enter');
    expect(updates.applied).toBe(1);
    expect(platform.logLines.some((l) => l.includes('[online] atualizando para a versão nova'))).toBe(true);
    game.dispose();
    // O host: alguém com o jogo desatualizado tentou entrar.
    const second = await bootWithOnline(store);
    await openOnlineFromTitle(second.platform);
    second.platform.tap('Enter');
    const hostRoom = second.made[0]!;
    hostRoom.notices.push('friend');
    second.platform.pump(2);
    expect(second.platform.logLines.some((l) => l.includes('aviso de versão: o amigo está desatualizado'))).toBe(true);
    second.game.dispose();
  }, 60_000);

  it('a receita do host que não passa no validador não abre: a sala acaba com o aviso', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({ format: 'boboforces/online@1', name: '', privacy: 1 }),
    };
    const { platform, game, made } = await bootWithOnline(store);
    systemKeyboard(platform, (listener) => queueMicrotask(() => listener.onSubmit('ZZZZZ')));
    await openOnlineFromTitle(platform);
    platform.tap('ArrowDown');
    platform.tap('Enter');
    await settle();
    platform.pump(2);
    const room = made[0]!;
    expect(room.code).toBe('ZZZZZ');
    room.status = 'playing';
    room.mySlot = 1;
    room.match = {
      recipe: { format: 'boboforces/preset@1', mode: 'nada' },
      seed: 1,
      session: fakeSession('client', []).session,
    };
    platform.pump(2);
    expect(game.screen).toBe('online');
    expect(room.calls).toContain('leave');
    expect(game.onlineRoom).toBeNull();
    game.dispose();
  });

  it('M5 (fase 4d): aberto por um link de sala, cai no Entrar com o código (depois do aviso, na 1ª vez)', async () => {
    // 1ª vez: o aviso, e o Entrar logo depois; um aperto entra.
    const first = await bootWithOnline({}, '#sala=ab3cd');
    await settle();
    first.platform.pump(2);
    expect(first.game.screen).toBe('online');
    first.platform.tap('Enter');
    first.platform.tap('Enter');
    expect(first.made.map((r) => [r.role, r.code])).toEqual([['client', 'AB3CD']]);
    expect(first.platform.logLines.some((l) => l.includes('[online] link da sala AB3CD'))).toBe(true);
    first.game.dispose();
    // Aviso já lido: direto no Entrar.
    const read = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({ format: 'boboforces/online@1', name: 'Bia', privacy: 1 }),
    };
    const again = await bootWithOnline(read, '#x=1&sala=ZZZZZ');
    await settle();
    again.platform.pump(2);
    again.platform.tap('Enter');
    expect(again.made.map((r) => r.code)).toEqual(['ZZZZZ']);
    again.game.dispose();
    // Link sem código válido: a casa (o foco em Criar sala).
    const bad = await bootWithOnline(read, '#sala=0O1I');
    await settle();
    bad.platform.pump(2);
    expect(bad.game.screen).toBe('online');
    bad.platform.tap('Enter');
    expect(bad.made.map((r) => r.role)).toEqual(['host']);
    bad.game.dispose();
  });

  it('M5 (fase 6a; M13, E): a partida da sala pelo hub: X1, Bobo Zombies, a personalizada (Voltar não muda), o Grande e o Surpreenda-me', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({
        format: 'boboforces/online@1',
        name: 'Erick',
        privacy: ONLINE.ONLINE_PRIVACY_VERSION,
      }),
    };
    const { platform, game, made } = await bootWithOnline(store);
    await openOnlineFromTitle(platform);
    platform.tap('Enter');
    const room = made[0]!;
    const summaries = () => room.calls.filter((c) => c.startsWith('summary:'));
    // Começar → (baixo) Escolher partida: o hub da sala (os cards que ela joga), com o foco nos Times.
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(game.screen).toBe('modes');
    // O X1 (o 3º dos Clássicos): A abre o briefing, A ("Usar na sala") leva a partida para a sala.
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    platform.tap('Enter');
    expect(game.screen).toBe('online');
    // O nível da sala é o das receitas dela (Normal), sem seguir as partidas solo; o briefing muda.
    expect(summaries().at(-1)).toBe('summary:Times · Normal · 1 contra 1 · Ringue:true');
    expect(platform.logLines.some((l) => l.includes('[online] partida da sala: x1 (warfare.tdm, ringue)'))).toBe(true);
    // De novo: o foco volta no X1; o Bobo Zombies (do lado) é coop, sem times, com os 3 bots de apoio.
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    platform.tap('Enter');
    expect(summaries().at(-1)).toBe('summary:Zombies · 10 ondas · Base Abandonada:false');
    // M14 (T): o Gun Game (a Festa, embaixo): a sala diz o nome e a escada; a linha Escada troca (Relâmpago).
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('KeyE');
    platform.tap('Enter');
    platform.tap('Enter');
    expect(summaries().at(-1)).toBe('summary:Gun Game · Sorteada · Normal · 8 bobos · Construto:false');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('Enter');
    platform.tap('ArrowUp');
    platform.tap('ArrowRight');
    platform.tap('ArrowRight');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(summaries().at(-1)).toBe('summary:Gun Game · Relâmpago · Normal · 8 bobos · Construto:false');
    // A personalizada (E 2 vezes: a Sobrevivência e Criar e treinar, na mesma coluna) abre a tela de sempre; Voltar não muda a partida e volta ao hub da sala; o Voltar dele, à sala.
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('KeyE');
    platform.tap('KeyE');
    platform.tap('Enter');
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('custom');
    const before = summaries().length;
    platform.tap('Escape');
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('online');
    expect(summaries().length).toBe(before);
    // M11 (fase 5): com o host no PC, o Royale Grande (o card ao lado do Royale) no Arquipélago, em duplas. O Voltar do
    // hub deixou o foco no Escolher partida.
    platform.tap('Enter');
    platform.tap('KeyE');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    platform.tap('Enter');
    expect(summaries().length).toBe(before + 1);
    expect(summaries().at(-1)).toMatch(/^summary:Royale Grande · .*Arquipélago:false$/);
    expect(
      platform.logLines.some((l) => l.includes('partida da sala: royaleGrande (royale.grande, archipelago)')),
    ).toBe(true);
    // De novo (o foco volta no Grande): o Surpreenda-me (embaixo, o último de Criar e treinar) sorteia TDM ou FFA.
    platform.tap('ArrowDown');
    platform.tap('Enter');
    platform.tap('KeyE');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    expect(game.screen).toBe('online');
    expect(summaries().length).toBe(before + 2);
    expect(summaries().at(-1)).toMatch(/^summary:(Times|Todos).*Construto:(true|false)$/);
    game.dispose();
  }, 60_000);
  it('M13 (E, AN7): o Escolher partida com o pedaço dos editores ainda chegando: a sala espera ("Abrindo…") e o hub abre', async () => {
    const slow = slowEditors();
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({
        format: 'boboforces/online@1',
        name: 'Erick',
        privacy: ONLINE.ONLINE_PRIVACY_VERSION,
      }),
    };
    const { platform, game } = await bootWithOnline(store, undefined, false, slow.load);
    await openOnlineFromTitle(platform);
    platform.tap('Enter');
    platform.tap('ArrowDown');
    platform.tap('Enter');
    expect(game.screen).toBe('online');
    expect(platform.logLines.some((l) => l.includes('[game] abrindo: esperando o pedaço'))).toBe(true);
    slow.release();
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('modes');
    platform.tap('Escape');
    expect(game.screen).toBe('online');
    game.dispose();
  }, 60_000);
  it('M5 (fase 6b): o host no celular: snapshots a 20 Hz, o celular na escolha, até 8 bots e 16 zumbis', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({
        format: 'boboforces/online@1',
        name: 'Erick',
        privacy: ONLINE.ONLINE_PRIVACY_VERSION,
      }),
    };
    const { platform, game, made } = await bootWithOnline(store, undefined, true);
    await openOnlineFromTitle(platform);
    expect(game.screen).toBe('online');
    platform.tap('Enter');
    const room = made[0]!;
    expect(room.calls).toContain('hz:20');
    expect(room.choices[0]!.mobile).toBe(true);
    expect(platform.logLines.some((l) => l.includes('criada (snapshots a 20 Hz)'))).toBe(true);
    // Um amigo no PC: o teto continua o do host no celular.
    room.view = {
      ...room.view!,
      members: [
        { slot: 0, name: 'Erick', team: -1, ready: true, mobile: true },
        { slot: 1, name: 'Bia', team: -1, ready: true },
      ],
    };
    platform.pump(2);
    platform.tap('Enter');
    expect(room.calls).toContain('pool:16');
    expect(platform.logLines.some((l) => l.includes('até 8 bots e 16 zumbis'))).toBe(true);
    game.dispose();
  }, 60_000);

  it('revisão da fase 6: o resumo é o da partida jogada; um celular corta os bots e, saindo, devolve', async () => {
    // A última partida (a da sala nova): 10 contra 10, 19 bots.
    const big: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'construto',
      seed: 0,
      match: { timeLimitS: 600, scoreLimit: 75 },
      teams: [
        { humans: 'all', bots: [{ ref: builtinBotRef('normal'), count: 9 }] },
        { bots: [{ ref: builtinBotRef('normal'), count: 10 }] },
      ],
    };
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({
        format: 'boboforces/online@1',
        name: 'Erick',
        privacy: ONLINE.ONLINE_PRIVACY_VERSION,
      }),
      presets: JSON.stringify({ recent: [big], saved: [], favorites: [], botFavorites: [] }),
    };
    const { platform, game, made } = await bootWithOnline(store);
    await openOnlineFromTitle(platform);
    platform.tap('Enter');
    const room = made[0]!;
    const summaries = () => room.calls.filter((c) => c.startsWith('summary:'));
    expect(summaries().at(-1)).toContain('10 contra 10');
    const host = { slot: 0, name: 'Erick', team: -1, ready: true };
    // Um amigo no PC: o mesmo tamanho (ele toma o lugar de um bot do outro lado).
    room.view = { ...room.view!, members: [host, { slot: 1, name: 'Bia', team: -1, ready: true }] };
    platform.pump(2);
    expect(summaries().at(-1)).toContain('10 contra 10');
    // Ele está no celular: 12 bots no máximo; o resumo é o cortado.
    room.view = { ...room.view, members: [host, { slot: 1, name: 'Bia', team: -1, ready: true, mobile: true }] };
    platform.pump(2);
    const cut = summaries().at(-1)!;
    expect(cut).not.toContain('10 contra 10');
    expect(cut).toContain('7 contra 6');
    // Ele saiu: a partida inteira de novo.
    room.view = { ...room.view, members: [host] };
    platform.pump(2);
    expect(summaries().at(-1)).toContain('10 contra 10');
    game.dispose();
  }, 60_000);

  it('M5 (fase 7a): a linha [rede] a cada 30 s de partida online, com as médias da janela', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({ format: 'boboforces/online@1', name: 'Bia', privacy: 1 }),
    };
    const { platform, game, made } = await bootWithOnline(store);
    const keyboard = systemKeyboard(platform);
    await openOnlineFromTitle(platform);
    platform.tap('ArrowDown');
    platform.tap('Enter');
    keyboard.listener!.onSubmit('AB3CD');
    platform.pump(2);
    const room = made[0]!;
    room.status = 'lobby';
    room.mySlot = 1;
    room.view = {
      code: 'AB3CD',
      locked: false,
      summary: 'Times · Construto',
      teams: true,
      playing: false,
      members: [
        { slot: 0, name: 'Erick', team: 0, ready: true },
        { slot: 1, name: 'Bia', team: 1, ready: true },
      ],
    };
    platform.pump(3);
    const fake = fakeSession('client', room.calls);
    room.status = 'playing';
    room.match = { recipe: DEBUT_PRESET, seed: 3, session: fake.session };
    platform.pump(1);
    await untilRunning(platform, game);
    // ~36 s a 10 quadros por segundo (o passo da cena vai até 0,1 s): o link de mentira desce 2 KB e sobe 1 KB por
    // quadro, ou seja 20 e 10 KB/s.
    platform.pump(360, 100);
    const line = platform.logLines.find((l) => /\[rede\] amigo t=3\ds/.test(l));
    expect(line).toBeDefined();
    expect(line).toContain('desce_kbs=20.0 sobe_kbs=10.0 snapshots_s=10.0');
    expect(line).toContain('atraso_ticks=6.0 predicao_errada=0/0 host_ausente_s=0.0 fps=10.0');
    // Revisão da fase 7: 2 min com a aba atrás (um quadro só) não diluem a média da próxima linha.
    const before = platform.logLines.filter((l) => l.includes('[rede] amigo')).length;
    platform.pump(1, 120_000);
    platform.pump(360, 100);
    const lines = platform.logLines.filter((l) => l.includes('[rede] amigo'));
    expect(lines.length).toBe(before + 1);
    expect(lines.at(-1)).toContain('desce_kbs=20.0 sobe_kbs=10.0 snapshots_s=10.0');
    expect(lines.at(-1)).toContain('fps=10.0');
    game.dispose();
  }, 60_000);

  it('revisão da fase 7: a linha [rede] do host com 3 amigos (snapshots do host; bytes por amigo)', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({ format: 'boboforces/online@1', name: 'Erick', privacy: 1 }),
    };
    const { platform, game, made } = await bootWithOnline(store);
    await openOnlineFromTitle(platform);
    platform.tap('Enter');
    const room = made[0]!;
    room.view = {
      ...room.view!,
      members: [
        { slot: 0, name: 'Erick', team: -1, ready: true },
        { slot: 1, name: 'Bia', team: -1, ready: true },
      ],
    };
    platform.pump(2);
    platform.tap('Enter');
    await untilRunning(platform, game);
    platform.pump(360, 100);
    const line = platform.logLines.find((l) => /\[rede\] host t=3\ds/.test(l));
    expect(line).toBeDefined();
    // 10 quadros por segundo: 10 snapshots/s do host (sem dividir pelos 3) e 1 KB por amigo em cada um.
    expect(line).toContain('sobe_kbs=10.0 desce_kbs=5.0 amigos=3 snapshots_s=10.0');
    expect(line).toContain('fps=10.0');
    game.dispose();
  }, 60_000);

  it('revisão da fase 6: o amigo cria a sim do Bobo Zombies com o pool que o host mandou', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({ format: 'boboforces/online@1', name: 'Bia', privacy: 1 }),
    };
    const { platform, game, made } = await bootWithOnline(store);
    const keyboard = systemKeyboard(platform);
    await openOnlineFromTitle(platform);
    platform.tap('ArrowDown');
    platform.tap('Enter');
    keyboard.listener!.onSubmit('AB3CD');
    platform.pump(2);
    const room = made[0]!;
    room.status = 'lobby';
    room.mySlot = 1;
    room.view = {
      code: 'AB3CD',
      locked: false,
      summary: 'Zombies · 10 ondas · Base Abandonada',
      teams: false,
      playing: false,
      members: [
        { slot: 0, name: 'Erick', team: -1, ready: true },
        { slot: 1, name: 'Bia', team: -1, ready: true },
      ],
    };
    platform.pump(3);
    const zombies: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'zombies',
      map: 'base',
      seed: 0,
      match: { timeLimitS: 0, scoreLimit: 0 },
      zombies: { waves: 10 },
      teams: [{ humans: 2, bots: [] }],
    };
    const fake = fakeSession('client', room.calls, 5);
    room.status = 'playing';
    room.match = { recipe: zombies, seed: 7, session: fake.session };
    platform.pump(1);
    await untilRunning(platform, game);
    // Os 2 humanos e os 5 do pool do host (sem o pool, seriam os 60 do PC).
    expect(game.match!.sim.view().count).toBe(7);
    game.dispose();
  }, 60_000);

  it('M5 (fase 6b): host no PC com um amigo no celular: o teto do celular (12 bots, 24 zumbis) e o resumo muda', async () => {
    const store = {
      [ONLINE.ONLINE_PROFILE_KEY]: JSON.stringify({
        format: 'boboforces/online@1',
        name: 'Erick',
        privacy: ONLINE.ONLINE_PRIVACY_VERSION,
      }),
    };
    const { platform, game, made } = await bootWithOnline(store);
    await openOnlineFromTitle(platform);
    platform.tap('Enter');
    const room = made[0]!;
    expect(room.calls).toContain('hz:30');
    const summaries = () => room.calls.filter((c) => c.startsWith('summary:'));
    const first = summaries().length;
    // O amigo no celular entra: a partida da sala (a de estreia, dentro dos 12) não muda, e o resumo não é mandado de
    // novo.
    room.view = {
      ...room.view!,
      members: [
        { slot: 0, name: 'Erick', team: -1, ready: true },
        { slot: 1, name: 'Bia', team: -1, ready: true, mobile: true },
      ],
    };
    platform.pump(2);
    expect(summaries().length).toBe(first);
    platform.tap('Enter');
    expect(room.calls).toContain('pool:24');
    expect(platform.logLines.some((l) => l.includes('até 12 bots e 24 zumbis'))).toBe(true);
    game.dispose();
  }, 60_000);

  it('sem `loadOnline` (o Switch) o título não tem o Online', async () => {
    const { platform, game } = await bootToTitle('switch');
    // M13 (D): sem o Online, o ➡ do SOFÁ vai direto à OFICINA.
    platform.tap('ArrowDown');
    platform.tap('ArrowDown');
    platform.tap('ArrowRight');
    platform.tap('Enter');
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('workshop');
    game.dispose();
  });
});

describe('M11 (fase 5, revisão): o Royale Grande nunca abre fora do PC nem com mais de uma vista', () => {
  const grande: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    name: 'Bobo Royale Grande',
    mode: 'royale.grande',
    map: 'archipelago',
    seed: 0,
    royale: { squad: 'solo' },
    teams: [{ humans: 'all', bots: [{ ref: builtinBotRef('normal'), count: 47 }] }],
  };
  /** O save de quem jogou o Grande por último (no PC, ou num backup do PC restaurado). */
  const store = { presets: JSON.stringify({ recent: [grande], saved: [], favorites: [], botFavorites: [] }) };

  it('no PC, o sofá com 3 controles não abre o Grande (o último jogado): joga a partida do sofá, sem erro', async () => {
    const { platform, game, events } = await bootToTitle('web', {}, store);
    expect(game.save.presets.recent[0]!.mode).toBe('royale.grande');
    titleTo(platform, 'couch');
    expect(game.screen).toBe('couch');
    for (const k of [1, 2]) {
      const pad = platform.rawNext.gamepads[k]!;
      pad.connected = true;
      pad.id = `controle ${k + 1}`;
      pad.buttons[PAD_BUTTON.faceDown] = 1;
      platform.pump(1);
      pad.buttons[PAD_BUTTON.faceDown] = 0;
      platform.pump(1);
    }
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    expect(platform.logLines.some((l) => l.includes('sofá: 3 jogadores'))).toBe(true);
    await untilRunning(platform, game);
    expect(platform.logLines.some((l) => l.includes('[cena] archipelago'))).toBe(false);
    expect(platform.logLines.some((l) => l.includes('perfil=pcSplit vistas=3'))).toBe(true);
    expect(events.filter((e) => e.startsWith('error'))).toEqual([]);
    game.dispose();
  }, 120_000);

  it('no celular, com o Grande de um backup do PC nos recentes, o JOGAR joga o que o aparelho roda, sem erro', async () => {
    const platform = createFakePlatform({ store });
    (platform.features as { profileHint: string }).profileHint = 'mobile';
    const events: string[] = [];
    const game = startGame({
      platform,
      createRenderer: null,
      nullRenderer: createNullRenderer,
      loadScene,
      loadEditors,
      hooks: { onError: (e) => events.push(`error ${String(e)}`) },
    });
    platform.pump(2);
    await settle();
    platform.pump(2);
    expect(game.screen).toBe('title');
    // O JOGAR (o foco abre nele) pula o Grande: a partida de estreia.
    platform.tap('Enter');
    expect(game.screen).toBe('scene');
    await untilRunning(platform, game);
    expect(platform.logLines.some((l) => l.includes('[cena] archipelago'))).toBe(false);
    expect(platform.logLines.some((l) => l.includes(`[cena] ${DEBUT_PRESET.map} (play) perfil=mobile`))).toBe(true);
    expect(events).toEqual([]);
    // O preset continua no save (o backup de volta ao PC ainda tem o Grande).
    expect(game.save.presets.recent.some((p) => p.mode === 'royale.grande')).toBe(true);
    game.dispose();
  }, 120_000);
});
