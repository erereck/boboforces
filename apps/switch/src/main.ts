// Casca do Switch (nx.js, application mode). O esbuild (`scripts/build.ts`) gera `romfs/main.js` com
// `__PLATFORM__ = 'switch'` e `__ONLINE__ = false`; o portcheck varre esse bundle e dá boot nele em `node:vm` com
// globais falsos do nx.js. Sem WebGL2 (applet, ou o vm do portcheck) o jogo sobe com o NullRenderer e a tela mostra
// o aviso de abrir em modo aplicativo.
//
// M1 (Teste Zero, docs/TESTE_ZERO.md): antes do renderer, as sondas de plataforma e de GL gravam linhas `[t0]` no
// runtime.log; o título ganha os itens de teste (presets do bench, controles, teclado, áudio) e o relatório do bench
// vai para o log linha a linha com `[bench] `.
import * as EDITORS from '@boboforces/game/editors';
import {
  BENCH_LOG_PREFIX,
  createNullRenderer,
  startGame,
  type GameHandle,
  type RendererRoutes,
} from '@boboforces/game';
import { SCENE_MODULE } from '@boboforces/game/scene';
import { createMsdfUiPass, createRenderer, type Renderer } from '@boboforces/render';
import type { GraphicsSurface } from '@boboforces/platform-api';
import {
  registerStringOverrides,
  registerStrings,
  STRINGS_SWITCH_BUTTONS_PT_BR,
  STRINGS_SWITCH_PT_BR,
  t,
} from '@boboforces/ui';
import { createBatteryReader } from './platform/battery.ts';
import { readWorkshopFiles } from './platform/files.ts';
import { createSwitchShell, describeBuild, describeError, SD_DIR, type SwitchShell } from './platform/index.ts';
import { readAutoBench } from './t0/auto-bench.ts';
import { captureConsole, LATE_PROBES_DELAY_MS, runBootProbes, runLateProbes } from './t0/boot.ts';
import { applyInstancingFix } from './t0/gl-probes.ts';
import { createSwitchTestItems } from './t0/items.ts';
import { errorText, ms2 } from './t0/log.ts';

declare const __PLATFORM__: string;
declare const __ONLINE__: boolean;

// Textos da casca fora da UI do jogo, pela tabela pt-BR. Sem GPU o aviso sai em Canvas 2D; com GPU (falha no boot) sai
// pelo próprio WebGL2, numa fonte bitmap mínima (o canvas já é WebGL2 e não aceita um contexto 2D). M9 (fase 0): eles e
// as telas de teste estão na tabela do Switch, registrada antes de tudo (o `t0/strings.ts` também registra, no topo).
registerStrings(STRINGS_SWITCH_PT_BR);
// M13 (Q2): as letras da Nintendo nas dicas e nos nomes dos botões, por cima de qualquer tabela.
registerStringOverrides(STRINGS_SWITCH_BUTTONS_PT_BR);
const NOTICE_NO_GPU = [t('switch.needApplicationMode'), t('switch.pressPlusToExit')];
const NOTICE_BOOT_FAILED = [t('switch.bootFailed'), t('switch.bootFailedHint')];

/** O que a casca deixa no global para depuração (nxlink) e para o portcheck, como o `MMM_SWITCH` do MMM. */
export interface SwitchDebugHandle {
  readonly shell: SwitchShell;
  readonly game: GameHandle | null;
  readonly bootError: string | null;
}

const shell = createSwitchShell();
shell.log(
  `boot BoboForces ${describeBuild(shell.build)} · ${__PLATFORM__} · online ${__ONLINE__ ? 'sim' : 'não'} · ` +
    `GPU ${shell.hasGpu ? 'WebGL2' : 'ausente (applet?)'}`,
);
// Instanciamento adiado do Eden (gl-probes.ts): a cada boot, antes das sondas e do three. No console a detecção dá
// "normal" e o contexto fica intocado.
const bootGl = shell.platform.graphics.context as WebGL2RenderingContext | null;
if (bootGl) shell.log(applyInstancingFix(bootGl));
const consoleCapture = captureConsole(shell.nx.probes?.['console'], shell.log);
const probeEnv = {
  nx: shell.nx,
  gl: shell.platform.graphics.context,
  log: shell.log,
  now: () => shell.platform.now(),
  marker: {
    fs: shell.nx.Switch,
    dir: SD_DIR,
    build: shell.build ? `${shell.build.version} ${(shell.build.files['main.js'] ?? '?').slice(0, 16)}` : null,
  },
};
const probes = runBootProbes(probeEnv);
if (!shell.hasGpu) shell.showNotice(NOTICE_NO_GPU);

/** Renderer com o item 3 do T0: o three sobe com o shim? Quantos avisos de console saíram na criação? */
function createSwitchRenderer(surface: GraphicsSurface, routes?: RendererRoutes): Renderer {
  const before = consoleCapture.count();
  const t0 = shell.platform.now();
  try {
    // Switch: 720p fixo, sem AA e DPR 1 (tecnico.md §6.10). Nada de `setAnimationLoop` (o nx.js não declara `self`):
    // o laço é o `platform.requestFrame` do game.
    // M4 (fase 5c, P4): só array + atributo inteiro no Switch. O plano B (atlas + float) derrubou o console no Teste
    // Zero; um `bench.json` que ainda o peça fica no padrão (com a linha no log).
    if (routes && (routes.textureMode !== 'array' || routes.vertexAttributes !== 'int')) {
      shell.log(`[render] rota ${routes.textureMode} + ${routes.vertexAttributes} pedida: no Switch só array + int`);
    }
    const renderer = createRenderer(surface, { antialias: false, maxPixelRatio: 1 }, (three) =>
      createMsdfUiPass(three),
    );
    let three = '-';
    let threeWarnings = -1;
    try {
      three = renderer.info.threeRevision;
      threeWarnings = renderer.info.warnings.length;
    } catch {
      // `info` ainda é stub de outra frente: o item 3 sai sem esses campos
    }
    probes.t0(3, 'ok', {
      fonte: 'casca',
      ms: ms2(shell.platform.now() - t0),
      three,
      avisos_three: threeWarnings,
      avisos_console: consoleCapture.count() - before,
    });
    return renderer;
  } catch (error) {
    probes.t0(3, 'falha', { fonte: 'casca', erro: errorText(error), avisos_console: consoleCapture.count() - before });
    throw error;
  }
}

// `sdmc:/switch/boboforces/bench.json` (one-shot) começa direto no bench: Eden sem controle, rodadas repetidas.
const autoBench = shell.hasGpu ? readAutoBench(shell.nx.Switch, SD_DIR, shell.log) : undefined;

const battery = createBatteryReader(
  shell.nx.navigator.getBattery ? () => shell.nx.navigator.getBattery!() : undefined,
  () => shell.platform.now(),
  shell.log,
);
let game: GameHandle | null = null;
let bootError: string | null = null;
let lateProbesStarted = false;
try {
  game = startGame({
    platform: shell.platform,
    createRenderer: shell.hasGpu ? createSwitchRenderer : null,
    nullRenderer: createNullRenderer,
    testItems: createSwitchTestItems(),
    // M4 (fase 1): a LOCAL EDITION abre direto no lobby "aperte A" (GDD §3.6).
    localEdition: true,
    // M4 (fase 2c): bots e presets feitos no PC, pela pasta oficina/ do cartão.
    workshopFiles: () => readWorkshopFiles(shell.nx.Switch, SD_DIR, shell.log),
    // M4 (fase 3): a bateria na pausa e o aviso de 20% (P5).
    battery: () => battery.read(),
    // Um arquivo só (esbuild): a cena já está no bundle.
    loadScene: () => Promise.resolve({ module: SCENE_MODULE }),
    loadEditors: () => Promise.resolve(EDITORS),
    ...(autoBench ? { bench: autoBench } : {}),
    hooks: {
      onError: (error) => {
        // O game já gravou o erro no runtime.log; sem GPU o aviso de boot já está na tela.
        if (shell.hasGpu) shell.showNotice(NOTICE_BOOT_FAILED);
        bootError ??= describeError(error);
      },
      onBenchReport: (text) => {
        for (const line of text.split('\n')) shell.log(`${BENCH_LOG_PREFIX}${line}`);
        if (autoBench) startLateProbes();
      },
    },
  });
} catch (error) {
  bootError = describeError(error);
  shell.log(`FALHA NO BOOT ${bootError}`);
  shell.showNotice(NOTICE_BOOT_FAILED);
}

/**
 * Sondas tardias (8, 19 em silêncio, 20, 21). Sem bench automático, com o menu já na tela. Com o `bench.json`, só
 * depois do relatório: no meio do loading do Construto elas inflavam o `loading_ms` (0,2–0,5 s no Eden) e o
 * `decode_ms` do item 19 (verificação do M1).
 */
function startLateProbes(): void {
  if (lateProbesStarted) return;
  lateProbesStarted = true;
  runLateProbes(probeEnv, probes.t0, shell.platform).catch((error: unknown) =>
    shell.log(`[t0] sondas tardias: ${describeError(error)}`),
  );
}
if (!autoBench) shell.nx.setTimeout(startLateProbes, LATE_PROBES_DELAY_MS);

const debug: SwitchDebugHandle = {
  shell,
  get game() {
    return game;
  },
  get bootError() {
    return bootError;
  },
};
(globalThis as { BOBOFORCES_SWITCH?: SwitchDebugHandle }).BOBOFORCES_SWITCH = debug;
