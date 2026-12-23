// M14 (frente S, revisão): os laços das armas novas na cena de verdade (NullRenderer, contexto de áudio falso). Quem
// para um laço é o `frame()`; quando a plataforma para os frames (a aba trocada, o celular em pé, a tela de erro), a
// pausa tem de calá-lo, mesmo com a partida já pausada ou no resultado.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeAudioContext } from '@boboforces/audio/testing';
import { M14_SYNTH_RATE } from '@boboforces/audio';
import { builtinBotRef, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import type { Platform } from '@boboforces/platform-api';
import type { Renderer } from '@boboforces/render/data';
import { describe, expect, it, vi } from 'vitest';
import * as EDITORS from '../editors.ts';
import { startGame } from '../game.ts';
import { createNullRenderer } from '../null-renderer.ts';
import { SCENE_MODULE } from './index.ts';
import { HUM, type ArsenalSound } from './sound-m14.ts';

// A voz das armas que a cena criou (ela não sai pela API do jogo) e o relógio que a cena passa a ela.
const made = vi.hoisted(() => ({ last: null as unknown, nowS: 0 }));
vi.mock('./sound-m14.ts', async (original) => {
  const real = await original<typeof import('./sound-m14.ts')>();
  return {
    ...real,
    createArsenalSound: (port: Parameters<typeof real.createArsenalSound>[0]) => {
      const a = real.createArsenalSound(port);
      const spied: ArsenalSound = {
        ...a,
        frame(v, dt, nowS) {
          made.nowS = nowS;
          a.frame(v, dt, nowS);
        },
      };
      made.last = spied;
      return spied;
    },
  };
});

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const asset = (path: string): Uint8Array => {
  const source = RUNTIME.files[path];
  if (!source) throw new Error(`asset desconhecido: ${path}`);
  return new Uint8Array(readFileSync(join(ROOT, 'assets-src', source)));
};
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

const DUEL: MatchRecipe = {
  format: MATCH_RECIPE_FORMAT,
  mode: 'warfare.tdm',
  map: 'construto',
  seed: 3,
  match: { timeLimitS: 180, scoreLimit: 1 },
  teams: [
    { humans: 'all', bots: [] },
    { humans: 0, bots: [{ ref: builtinBotRef('tryhard'), count: 4 }] },
  ],
};

/** O jogo do título à partida, com áudio falso; `broken.now` faz o desenho da UI quebrar no quadro seguinte. */
async function play() {
  const ctx = createFakeAudioContext();
  const callbacks = new Map<number, (nowMs: number) => void>();
  const store = new Map<string, string>();
  const noop = (): (() => void) => () => {};
  let now = 1000;
  let next = 1;
  const platform: Platform = {
    id: 'web',
    features: { profileHint: 'pc', touch: false, keyboardMouse: true, reducedMotion: false, canExit: false },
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
      loadBytes: async (path) => asset(path),
      loadText: async (path) => new TextDecoder().decode(asset(path)),
    },
    files: null,
    textInput: { available: false, open: () => null },
    lifecycle: { onPause: noop, onResume: noop, onVisibility: noop, setInMatch: () => {} },
    diagnostics: {
      collectReport: async () => ({
        platform: 'web',
        system: 'teste',
        screen: { width: 1280, height: 720, pixelRatio: 1 },
        gpu: 'nenhuma',
        glLimits: {},
        storagePersisted: null,
        extra: {},
      }),
      appendLog: () => {},
    },
    input: { poll: () => {}, vibrate: () => {} },
    audio: { context: ctx, unlocked: true, onUnlock: noop },
    online: null,
    now: () => now,
    requestFrame(callback) {
      const handle = next++;
      callbacks.set(handle, callback);
      return handle;
    },
    cancelFrame: (handle) => void callbacks.delete(handle),
    exit() {},
  };
  const pump = (n: number, each?: () => void): void => {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      ctx.currentTime = now / 1000;
      each?.();
      const pending = [...callbacks.values()];
      callbacks.clear();
      for (const cb of pending) cb(now);
    }
  };
  const broken = { now: false };
  const errors: unknown[] = [];
  const game = startGame({
    platform,
    createRenderer: null,
    nullRenderer: (): Renderer => {
      const r = createNullRenderer();
      const drawUi = r.drawUi.bind(r);
      r.drawUi = (list) => {
        if (broken.now) throw new Error('contexto perdido (teste)');
        drawUi(list);
      };
      return r;
    },
    loadScene: () => Promise.resolve({ module: SCENE_MODULE }),
    loadEditors: () => Promise.resolve(EDITORS),
    hooks: { onError: (e) => errors.push(e) },
  });
  pump(2);
  await settle();
  pump(2);
  expect(game.screen).toBe('title');
  expect(game.playForPrint?.(DUEL)).toBe(true);
  for (let i = 0; i < 400 && game.scene?.phase !== 'running'; i++) {
    pump(1);
    await settle();
  }
  expect(game.scene?.phase).toBe('running');
  const arsenal = made.last as ArsenalSound;
  const sim = game.match!.sim;
  const v = sim.view();
  const me = sim.controllerEntity(0);
  return {
    game,
    v,
    pump,
    broken,
    errors,
    /** Roda `n` quadros com o motor do Blender girando na sua mão. */
    spin: (n: number) => pump(n, () => arsenal.hum(HUM.spin, v, me, 1, made.nowS)),
    /** Os laços das armas novas tocando (os do vento e dos grilos são de outra taxa). */
    loops: () => ctx.sources.filter((s) => s.loop && !s.stopped && s.buffer?.sampleRate === M14_SYNTH_RATE).length,
  };
}

describe('M14: a pausa cala os laços das armas novas', { timeout: 60_000 }, () => {
  it('no meio da partida', async () => {
    const t = await play();
    for (let i = 0; i < 600 && t.v.match.phase !== 'playing'; i++) t.pump(1);
    t.spin(20);
    expect(t.loops()).toBe(1);
    t.game.scene!.pause();
    expect(t.game.scene!.paused).toBe(true);
    expect(t.loops()).toBe(0);
    t.game.dispose();
  });

  it('no resultado: a pausa não abre, mas os laços param', async () => {
    const t = await play();
    for (let i = 0; i < 7200 && t.v.match.phase !== 'ended'; i++) t.pump(1);
    expect(t.v.match.phase).toBe('ended');
    t.pump(600);
    const me = t.game.match!.sim.controllerEntity(0) & 0xffff;
    t.v.alive[me] = 1;
    t.v.flags[me] = 0;
    t.spin(20);
    expect(t.loops()).toBe(1);
    t.game.scene!.pause();
    expect(t.game.scene!.paused).toBe(false);
    expect(t.loops()).toBe(0);
    t.game.dispose();
  });

  it('na tela de erro', async () => {
    const t = await play();
    for (let i = 0; i < 600 && t.v.match.phase !== 'playing'; i++) t.pump(1);
    t.spin(20);
    expect(t.loops()).toBe(1);
    t.broken.now = true;
    t.pump(1);
    expect(t.game.screen).toBe('error');
    expect(t.errors).toHaveLength(1);
    expect(t.loops()).toBe(0);
    t.game.dispose();
  });
});
