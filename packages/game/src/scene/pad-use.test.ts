// M13 (C1): os botões do controle na cena de verdade (NullRenderer, plataforma falsa com um controle): no Zombies, o
// toque do botão da esquerda compra a arma da parede sem recarregar, longe de tudo recarrega, segurar conserta a
// janela; a próxima arma pula o slot vazio; a faca vai para a mão; o A do "Continuar" não pula.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { createRawInputState, MELEE_SLOT, PAD_BUTTON, WEAPON_SLOT_COUNT } from '@boboforces/input';
import type { Platform } from '@boboforces/platform-api';
import {
  ENTITY_FLAG,
  entityIndex,
  PICKUP_KIND,
  pickupWeapon,
  WEAPON_NONE,
  WEAPON_SLOT,
  weaponDef,
  type SimView,
} from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import * as EDITORS from '../editors.ts';
import { startGame, type GameHandle } from '../game.ts';
import { createNullRenderer } from '../null-renderer.ts';
import { SCENE_MODULE } from './index.ts';
import { SWAP_BACK } from './use-ready.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const asset = (path: string): Uint8Array => {
  const source = RUNTIME.files[path];
  if (!source) throw new Error(`asset desconhecido: ${path}`);
  return new Uint8Array(readFileSync(join(ROOT, 'assets-src', source)));
};

/** A plataforma web falsa (a do `game.test.ts`, enxuta) com o controle 0 ligado; o teste mexe em `pad`. */
function fakePlatform() {
  const raw = createRawInputState();
  const pad = raw.gamepads[0]!;
  pad.connected = true;
  pad.id = 'controle sintético';
  pad.kind = 'standard';
  const callbacks = new Map<number, (nowMs: number) => void>();
  let now = 1000;
  let next = 1;
  const store = new Map<string, string>();
  const noop = (): (() => void) => () => {};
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
      poll(out) {
        out.surfaceWidth = 1280;
        out.surfaceHeight = 720;
        out.pixelRatio = 1;
        const dst = out.gamepads[0]!;
        dst.connected = true;
        dst.id = pad.id;
        dst.kind = pad.kind;
        dst.buttons.set(pad.buttons);
        dst.axes.set(pad.axes);
      },
      vibrate: () => {},
    },
    audio: null,
    online: null,
    now: () => now,
    requestFrame(callback) {
      const handle = next++;
      callbacks.set(handle, callback);
      return handle;
    },
    cancelFrame(handle) {
      callbacks.delete(handle);
    },
    exit() {},
  };
  const pump = (n: number): void => {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      const pending = [...callbacks.values()];
      callbacks.clear();
      for (const cb of pending) cb(now);
    }
  };
  /** Um botão do controle apertado por `frames` quadros e solto (mais 3 quadros). */
  const press = (button: number, frames = 2): void => {
    pad.buttons[button] = 1;
    pump(frames);
    pad.buttons[button] = 0;
    pump(3);
  };
  return { platform, pad, pump, press };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

async function untilRunning(pump: (n: number) => void, game: GameHandle): Promise<void> {
  for (let i = 0; i < 200 && game.scene?.phase !== 'running'; i++) {
    pump(1);
    await settle();
  }
  expect(game.scene?.phase).toBe('running');
}

const ZOMBIES: MatchRecipe = {
  format: MATCH_RECIPE_FORMAT,
  mode: 'zombies',
  map: 'base',
  seed: 0,
  match: { timeLimitS: 0, scoreLimit: 0 },
  zombies: { waves: 10 },
  teams: [{ humans: 'all', bots: [] }],
};

/** Põe o bobo `e` num ponto (a vista é o estado vivo da sim local; só no teste). */
function teleport(v: SimView, e: number, x: number, y: number, z: number): void {
  for (const a of [v.position, v.prevPosition]) {
    a[e * 3] = x;
    a[e * 3 + 1] = y;
    a[e * 3 + 2] = z;
  }
}

/** Do título até a partida `recipe` jogando, com o controle como dispositivo do P1. */
async function play(recipe: MatchRecipe) {
  const t = fakePlatform();
  const game = startGame({
    platform: t.platform,
    createRenderer: null,
    nullRenderer: createNullRenderer,
    loadScene: () => Promise.resolve({ module: SCENE_MODULE }),
    loadEditors: () => Promise.resolve(EDITORS),
    hooks: {},
  });
  t.pump(2);
  await settle();
  t.pump(2);
  expect(game.screen).toBe('title');
  // O controle vira o último dispositivo do menu (a partida nasce nele).
  t.press(PAD_BUTTON.dpadRight);
  expect(game.playForPrint?.(recipe)).toBe(true);
  await untilRunning(t.pump, game);
  const sim = game.match!.sim;
  for (let i = 0; i < 600 && sim.view().match.phase !== 'playing'; i++) t.pump(1);
  return { ...t, game, sim };
}

const ROYALE: MatchRecipe = {
  format: MATCH_RECIPE_FORMAT,
  mode: 'royale.mini',
  map: 'island',
  seed: 7,
  royale: { squad: 'solo' },
  teams: [{ humans: 'all', bots: [{ ref: 'builtin:normal-bob', count: 3 }] }],
};

describe('M13 (C1): os botões do controle na partida', () => {
  it('Zombies: o toque recarrega ou compra (nunca os dois); segurar compra e conserta; Y, LB, Continuar', async () => {
    const { pad, pump, press, game, sim } = await play(ZOMBIES);
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(0));
    const k = e * WEAPON_SLOT_COUNT;
    const mo = v.mapObjects!;
    const pistol = k + WEAPON_SLOT.secondary;
    const reloading = (): boolean => (v.flags[e]! & ENTITY_FLAG.reloading) !== 0;
    expect(v.loadout[k + WEAPON_SLOT.primary]).toBe(255);

    // A próxima arma (Y) pula a primária vazia: pistola → faca → granada → pistola.
    const slots: number[] = [];
    for (let i = 0; i < 3; i++) {
      press(PAD_BUTTON.faceUp);
      pump(40);
      slots.push(v.slot[e]!);
    }
    expect(slots).toEqual([WEAPON_SLOT.melee, WEAPON_SLOT.throwable, WEAPON_SLOT.secondary]);
    // O LB põe a faca na mão e, de novo, volta para a pistola.
    press(PAD_BUTTON.bumperLeft);
    pump(40);
    expect(v.slot[e]).toBe(MELEE_SLOT);
    press(PAD_BUTTON.bumperLeft);
    pump(40);
    expect(v.slot[e]).toBe(WEAPON_SLOT.secondary);

    // Na frente da arma da parede 0, com pontos e a pistola pela metade: o toque recarrega e não compra.
    const wallAt = (w: number): void =>
      teleport(v, e, mo.wbx[w]! + mo.wbnx[w]! * 0.8, mo.wby[w]!, mo.wbz[w]! + mo.wbnz[w]! * 0.8);
    v.points[e] = 5000;
    v.slotClip[pistol] = 3;
    wallAt(0);
    pump(3);
    press(PAD_BUTTON.faceLeft);
    expect(reloading()).toBe(true);
    expect(v.loadout[k + WEAPON_SLOT.primary]).toBe(255);
    expect(v.points[e]).toBe(5000);
    // Longe de tudo, o toque recarrega como sempre.
    pump(150);
    v.slotClip[pistol] = 3;
    teleport(v, e, 30, 1, 34);
    pump(3);
    press(PAD_BUTTON.faceLeft);
    expect(reloading()).toBe(true);
    pump(150);
    // Pela metade de novo, na parede: segurar compra, e a recarga não começa em nenhum quadro.
    v.slotClip[pistol] = 3;
    wallAt(0);
    pump(3);
    pad.buttons[PAD_BUTTON.faceLeft] = 1;
    let reloaded = false;
    for (let i = 0; i < 30; i++) {
      pump(1);
      reloaded ||= reloading();
    }
    pad.buttons[PAD_BUTTON.faceLeft] = 0;
    pump(3);
    expect(v.loadout[k + WEAPON_SLOT.primary]).toBe(mo.wbWeapon[0]);
    expect(v.points[e]).toBe(5000 - mo.wbCost[0]!);
    expect(reloaded || reloading()).toBe(false);
    expect(v.slotClip[pistol]).toBe(3);
    // A arma da parede 1, com a da mão cheia (a recarga não faria nada): o toque compra.
    expect(v.slotClip[k + WEAPON_SLOT.primary]).toBeGreaterThan(0);
    wallAt(1);
    pump(3);
    const points = v.points[e]!;
    press(PAD_BUTTON.faceLeft);
    pump(2);
    expect(v.points[e]).toBe(points - mo.wbCost[1]!);
    expect(reloading()).toBe(false);

    // Dentro da janela 0 com 2 tábuas: segurar conserta (uma por segundo, 10 pontos cada).
    mo.planks[0] = 2;
    teleport(v, e, mo.bx[0]! - mo.bnx[0]! * 0.8, mo.by[0]!, mo.bz[0]! - mo.bnz[0]! * 0.8);
    pump(3);
    const before = v.points[e]!;
    // O conserto começa no aperto (sem os 0,3 s do segurar: a tábua sai em 1,1 s); um zumbi na janela pode arrancar
    // uma de volta (por isso o máximo).
    pad.buttons[PAD_BUTTON.faceLeft] = 1;
    let most = 0;
    for (let i = 0; i < 66; i++) {
      pump(1);
      most = Math.max(most, mo.planks[0]!);
    }
    pad.buttons[PAD_BUTTON.faceLeft] = 0;
    pump(3);
    expect(most).toBeGreaterThanOrEqual(3);
    expect(v.points[e]).toBeGreaterThan(before);

    // A pausa (+) e o "Continuar" com o A (o confirmar da web, que também é o pulo): o bobo não pula.
    teleport(v, e, 30, 1, 34);
    pump(30);
    press(PAD_BUTTON.start);
    expect(game.paused).toBe(true);
    const y0 = v.position[e * 3 + 1]!;
    pad.buttons[PAD_BUTTON.faceDown] = 1;
    pump(1);
    expect(game.paused).toBe(false);
    let top = y0;
    for (let i = 0; i < 30; i++) {
      pump(1);
      top = Math.max(top, v.position[e * 3 + 1]!);
    }
    pad.buttons[PAD_BUTTON.faceDown] = 0;
    pump(3);
    expect(top - y0).toBeLessThan(0.05);
    // Solto, o A pula de novo.
    pad.buttons[PAD_BUTTON.faceDown] = 1;
    for (let i = 0; i < 20; i++) {
      pump(1);
      top = Math.max(top, v.position[e * 3 + 1]!);
    }
    pad.buttons[PAD_BUTTON.faceDown] = 0;
    expect(top - y0).toBeGreaterThan(0.3);
    game.dispose();
  }, 120_000);

  it('Royale: o toque troca a arma do chão; o toque seguinte, no mesmo lugar, não destroca', async () => {
    const { pump, press, game, sim } = await play(ROYALE);
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(0));
    const primary = e * WEAPON_SLOT_COUNT + WEAPON_SLOT.primary;
    expect(v.loadout[primary]).toBe(WEAPON_NONE);
    // Duas armas primárias diferentes no chão.
    const p = v.pickups;
    const found: number[] = [];
    for (let i = 0; i < p.count && found.length < 2; i++) {
      if (p.alive[i] !== 1 || p.kind[i]! < PICKUP_KIND.weaponBase) continue;
      const def = weaponDef(pickupWeapon(p.kind[i]!));
      if (def === null || def.slot !== WEAPON_SLOT.primary) continue;
      if (found.length === 1 && pickupWeapon(p.kind[found[0]!]!) === def.code) continue;
      found.push(i);
    }
    expect(found.length).toBe(2);
    const onPickup = (i: number): void =>
      teleport(v, e, p.position[i * 3]!, p.position[i * 3 + 1]!, p.position[i * 3 + 2]! + 0.3);
    const a = pickupWeapon(p.kind[found[0]!]!);
    const b = pickupWeapon(p.kind[found[1]!]!);
    // A primeira entra passando por cima (a primária vazia).
    onPickup(found[0]!);
    pump(5);
    expect(v.loadout[primary]).toBe(a);
    // Cheia e sem reserva (a recarga não faria nada): o toque troca.
    const full = (): void => {
      v.slotClip[primary] = weaponDef(v.loadout[primary]!)!.clipSize;
      v.slotReserve[primary] = 0;
    };
    full();
    onPickup(found[1]!);
    pump(3);
    press(PAD_BUTTON.faceLeft);
    pump(2);
    expect(v.loadout[primary]).toBe(b);
    // A arma velha caiu aqui e a plaquinha acende de novo: o toque não destroca.
    full();
    pump(3);
    press(PAD_BUTTON.faceLeft);
    pump(2);
    expect(v.loadout[primary]).toBe(b);
    // Passado o tempo, a troca por ela volta a valer no toque.
    pump(Math.ceil(SWAP_BACK.holdS * 60) + 5);
    full();
    press(PAD_BUTTON.faceLeft);
    pump(2);
    expect(v.loadout[primary]).toBe(a);
    game.dispose();
  }, 120_000);
});
