// M14 (frente V, revisão): as animações das armas novas na cena de verdade (NullRenderer): a recarga interrompida pela troca
// de arma não prende a da arma nova, e a morte zera o que estava no meio.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeAudioContext } from '@boboforces/audio/testing';
import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { keyIndex, WEAPON_SLOT_COUNT, type KeyCode } from '@boboforces/input';
import type { Platform } from '@boboforces/platform-api';
import { ENTITY_FLAG, entityIndex, WEAPON_CODE } from '@boboforces/sim';
import { describe, expect, it, vi } from 'vitest';
import * as EDITORS from '../editors.ts';
import { startGame } from '../game.ts';
import { createNullRenderer } from '../null-renderer.ts';
import { SCENE_MODULE } from './index.ts';
import type { AnimM14, AnimM14Sample } from './viewmodel-anim-m14.ts';

// O que a cena entrega à animação em cada quadro (e o estado da vista), que não sai pela API do jogo.
const seen = vi.hoisted(() => ({ code: -1, reload: -1, state: null as unknown }));
vi.mock('./viewmodel-anim-m14.ts', async (original) => {
  const real = await original<typeof import('./viewmodel-anim-m14.ts')>();
  return {
    ...real,
    animM14: (a: AnimM14, s: AnimM14Sample, vm: Parameters<typeof real.animM14>[2]) => {
      seen.code = s.code;
      seen.reload = s.reload;
      seen.state = a;
      real.animM14(a, s, vm);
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

const RECIPE: MatchRecipe = {
  format: MATCH_RECIPE_FORMAT,
  mode: 'warfare.ffa',
  map: 'construto',
  seed: 3,
  match: { timeLimitS: 0, scoreLimit: 0 },
  weapons: { allowed: ['shotgun.double', 'pistol.auto'] },
  teams: [{ humans: 'all', bots: [] }],
};

/** O jogo do título à partida, com o teclado nas mãos do teste. */
async function play() {
  const down = new Set<KeyCode>();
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
    input: {
      poll: (raw) => {
        raw.keys.fill(0);
        for (const k of down) raw.keys[keyIndex(k)] = 1;
      },
      vibrate: () => {},
    },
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
  const game = startGame({
    platform,
    createRenderer: null,
    nullRenderer: createNullRenderer,
    loadScene: () => Promise.resolve({ module: SCENE_MODULE }),
    loadEditors: () => Promise.resolve(EDITORS),
  });
  pump(2);
  await settle();
  pump(2);
  expect(game.screen).toBe('title');
  expect(game.playForPrint?.(RECIPE)).toBe(true);
  for (let i = 0; i < 400 && game.scene?.phase !== 'running'; i++) {
    pump(1);
    await settle();
  }
  expect(game.scene?.phase).toBe('running');
  const sim = game.match!.sim;
  const v = sim.view();
  const e = entityIndex(sim.controllerEntity(0));
  for (let i = 0; i < 600 && v.match.phase !== 'playing'; i++) pump(1);
  pump(60);
  /** Esvazia o pente da arma na mão: a sim começa a recarregar sozinha. */
  const empty = (): void => {
    v.slotClip[e * WEAPON_SLOT_COUNT + v.slot[e]!] = 0;
  };
  const tap = (k: KeyCode): void => {
    down.add(k);
    pump(2);
    down.delete(k);
  };
  return { game, v, e, pump, empty, tap };
}

describe('M14: a animação da arma na cena', { timeout: 60_000 }, () => {
  it('trocar de arma no meio da recarga não prende a animação da nova', async () => {
    const t = await play();
    expect(seen.code).toBe(WEAPON_CODE.doubleShotgun);
    expect(seen.reload).toBe(-1);
    t.empty();
    t.pump(40);
    expect(seen.reload).toBeGreaterThan(0.1);
    expect(seen.reload).toBeLessThan(0.9);
    t.tap('Digit2');
    t.pump(20);
    expect(seen.code).toBe(WEAPON_CODE.autoPistol);
    for (let k = 0; k < 240; k++) {
      t.pump(1);
      expect(seen.reload).toBe(-1);
    }
    t.game.dispose();
  });

  it('a morte zera a animação que estava no meio', async () => {
    const t = await play();
    t.empty();
    t.pump(40);
    const state = seen.state as AnimM14;
    expect(state.code).toBe(WEAPON_CODE.doubleShotgun);
    expect(state.lastReload).toBeGreaterThan(0);
    // Cai do mapa: a morte de verdade, no meio da recarga.
    t.v.position[t.e * 3 + 1] = -200;
    for (let k = 0; k < 30 && (t.v.flags[t.e]! & ENTITY_FLAG.dead) === 0; k++) t.pump(1);
    expect(t.v.flags[t.e]! & ENTITY_FLAG.dead).not.toBe(0);
    expect(state.code).toBe(-1);
    expect(state.lastReload).toBe(-1);
    t.game.dispose();
  });
});
