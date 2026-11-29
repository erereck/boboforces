// Gancho de depuração da casca web (`window.__bfDebug`). Só a casca toca no `window`: o teste de fumaça, os prints
// automáticos (`scripts/prints.ts`), o bench do PC (`scripts/bench.ts`) e o console leem o estado do jogo por aqui,
// sem tocar no código compartilhado. Nada disso existe no Switch.
import type { MatchRecipe } from '@boboforces/format';
import type { BenchConfig, GameDebugApi, GameHandle } from '@boboforces/game';
import type { MemoryUsage } from '@boboforces/platform-api';
import type { BenchReportSink, ReportDelivery } from './bench/report.ts';

export interface WebDebugHook {
  readonly screen: string;
  readonly paused: boolean;
  readonly frames: number;
  readonly simTick: number;
  /** Estatísticas do último frame (`programs` ≤ 7, regra 8; `views` por vista no M1). */
  readonly stats: GameHandle['renderer']['stats'];
  /**
   * M1: gancho dos prints (`GameHandle.debug`, contrato `GameDebugApi`): câmera nomeada, hora do dia, dose, cinza,
   * filtro de mip, HUD, viewmodel, congelar, folha das fontes em uso, `readyForPrint` e `whenReady`. `null` até o
   * Construto carregar.
   */
  readonly print: GameDebugApi | null;
  /** M1: bench lido da URL (`null` sem `?bench`) e os avisos da leitura (parâmetro desconhecido, valor limitado). */
  readonly bench: BenchConfig | null;
  readonly benchWarnings: readonly string[];
  /** M1: texto do relatório (`formatBenchReport`) quando o bench termina; `null` antes. */
  readonly benchReport: string | null;
  /** Como o relatório saiu da última vez (`null` = ainda não saiu ou esperando um gesto). */
  readonly benchDelivery: ReportDelivery | null;
  /** Copia o relatório de novo (dentro de um gesto o clipboard aceita; senão cai no download do .txt). */
  copyBenchReport(): Promise<ReportDelivery>;
  /** Heap do JS agora (Chromium); `null` nos outros navegadores. */
  memory(): MemoryUsage | null;
  /** M2 (fase 7b): contadores do mixer (vozes, tocados, roubados, perdidos) e o estado do contexto de áudio. */
  readonly audio: GameHandle['audio'];
  /** Últimas linhas do log da plataforma (`[boot]`, `[bench]`, `[t0]`, avisos). */
  log(maxLines?: number): readonly string[];
  /** M5 (fase 4e): a sala do Online aberta agora (o teste das duas abas, `npm run online:web`); `null` fora dela. */
  readonly online: WebOnlineState | null;
  /**
   * M13 (frente B, as miniaturas da UI): joga uma receita do título (`GameHandle.playForPrint`), com a semente dada e,
   * com `spectate`, no Aquário; o `scripts/miniaturas.ts` espera o `print` ficar pronto, congela no tick
   * (`print.freezeAtTick`), põe a câmera (`print.setCameraPose`) e tira o print. `false` fora do título.
   */
  playForPrint(recipe: MatchRecipe, options?: { readonly spectate?: boolean; readonly seed?: number }): boolean;
  /**
   * M13 (frente B): os bobos e zumbis vivos agora na sim (pés em metros, yaw, time, tipo e vida), para o roteiro das
   * miniaturas achar onde está a ação no tick congelado. Vazio fora da partida.
   */
  actors(): readonly WebActor[];
}

/** Um bobo ou zumbi vivo (`WebDebugHook.actors`). */
export interface WebActor {
  readonly index: number;
  /** `ENTITY_KIND` da sim (1 = bobo, 6 = zumbi…). */
  readonly kind: number;
  readonly team: number;
  readonly controller: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly health: number;
  /** Bits de `ENTITY_FLAG` (morto = 128, atirando = 32…). */
  readonly flags: number;
}

/** O estado da sala que o teste das duas abas lê. */
export interface WebOnlineState {
  readonly code: string;
  readonly role: string;
  readonly status: string;
  readonly end: string | null;
  readonly mySlot: number;
  readonly members: number;
}

export interface DebugHookSources {
  readonly game: GameHandle;
  readonly bench: BenchConfig | null;
  readonly benchWarnings: readonly string[];
  /** Só no bench (`null` fora dele). */
  readonly report: BenchReportSink | null;
  readonly memory: () => MemoryUsage | null;
  readonly recentLog: (maxLines: number) => readonly string[];
}

/** Monta o gancho com getters (tudo lido na hora: o `print` só deixa de ser `null` quando o Construto carrega). */
export function createDebugHook(sources: DebugHookSources): WebDebugHook {
  const { game, report } = sources;
  return {
    get screen() {
      return game.screen;
    },
    get paused() {
      return game.paused;
    },
    get frames() {
      return game.frames;
    },
    get simTick() {
      return game.match?.sim.tick ?? -1;
    },
    get stats() {
      return game.renderer.stats;
    },
    get print() {
      return game.debug;
    },
    bench: sources.bench,
    benchWarnings: sources.benchWarnings,
    get benchReport() {
      return report?.text ?? null;
    },
    get benchDelivery() {
      return report?.delivery ?? null;
    },
    copyBenchReport: () => (report ? report.copy() : Promise.resolve('falhou')),
    memory: () => sources.memory(),
    get audio() {
      return game.audio;
    },
    log: (maxLines = 200) => sources.recentLog(maxLines),
    get online() {
      const room = game.onlineRoom;
      if (room === null) return null;
      return {
        code: room.code,
        role: room.role,
        status: room.status,
        end: room.end,
        mySlot: room.mySlot,
        members: room.view?.members.length ?? 0,
      };
    },
    playForPrint: (recipe, options) => game.playForPrint?.(recipe, options) ?? false,
    actors() {
      const v = game.match?.sim.view();
      if (!v) return [];
      const out: WebActor[] = [];
      for (let i = 0; i < v.count; i++) {
        // Só bobos e zumbis (projéteis, portas, gatilhos e coletáveis ficam de fora).
        if (v.alive[i] !== 1 || (v.kind[i] !== 1 && v.kind[i] !== 6)) continue;
        out.push({
          index: i,
          kind: v.kind[i]!,
          team: v.team[i]!,
          controller: v.controller[i]!,
          x: v.position[i * 3]!,
          y: v.position[i * 3 + 1]!,
          z: v.position[i * 3 + 2]!,
          yaw: v.yaw[i]!,
          health: v.health[i]!,
          flags: v.flags[i]!,
        });
      }
      return out;
    },
  };
}
