import { DEFAULT_BOBO, type BoboDocument } from '@boboforces/format';
import { createRawInputState, type MenuInput } from '@boboforces/input';
import { ACTOR_KIND } from '@boboforces/render/data';
import { TABBED_ROW_PREFIX, TABBED_TAB_PREFIX } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import type { UiFrame } from '../menu.ts';
import {
  BOBO_UNDO_MAX,
  createWardrobe,
  createWardrobePuppet,
  WARDROBE,
  WARDROBE_ACTION,
  wardrobeCameraPose,
  type WardrobeCameraPose,
} from './wardrobe.ts';

describe('M12 (fase 5): o Meu Bobo vivo', () => {
  it('entidade própria, fora da 0 dos manequins congelados', () => {
    expect(WARDROBE.entity).not.toBe(0);
    // R37: e tipo bobo (o quadro dos bonecos só posa um manequim quando a chave dele muda: parado, congelava no nascer).
    expect(WARDROBE.actorKind).toBe(ACTOR_KIND.bobo);
  });

  it('cada troca liga o nascer por 0,4 s; troca no meio desliga 1 quadro antes (borda nova)', () => {
    const p = createWardrobePuppet();
    const dt = 1 / 60;
    expect(p.take(dt)).toBe(false);
    p.restart();
    let on = 0;
    for (let k = 0; k < 60; k++) if (p.take(dt)) on++;
    // 0,4 s a 60 Hz (24 quadros; o último pode passar por arredondamento).
    expect(on).toBeGreaterThanOrEqual(24);
    expect(on).toBeLessThanOrEqual(25);
    p.restart();
    for (let k = 0; k < 5; k++) expect(p.take(dt)).toBe(true);
    // Outra peça no meio do nascer: o bit cai 1 quadro e volta.
    p.restart();
    expect(p.take(dt)).toBe(false);
    expect(p.take(dt)).toBe(true);
  });
});

describe('M13 (Q3a): o Meu Bobo com Desfazer, a câmera da cabeça e o giro à mão', () => {
  const pose = (): WardrobeCameraPose => ({ name: '', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fovYDeg: 0 });

  it('a câmera: a do corpo como a de antes (16:9); a da cabeça perto e mais fechada; mais espaço com o painel largo', () => {
    const far = wardrobeCameraPose(false, 16 / 9, 0.27, pose());
    expect(far.z).toBeCloseTo(WARDROBE.z + 3.3, 5);
    expect(far.x - WARDROBE.x).toBeGreaterThan(1);
    expect(far.x - WARDROBE.x).toBeLessThan(1.7);
    const head = wardrobeCameraPose(true, 16 / 9, 0.27, pose());
    expect(head.z - WARDROBE.z).toBeLessThan(far.z - WARDROBE.z);
    // R37: a cabeça (~0,56 m de largura, a frente a 0,28 m do centro) cabe no espaço à esquerda do painel (2 × centro da
    // largura) com folga: no 1280×720, no 640×360 (o painel toma mais da tela) e no celular.
    for (const [aspect, center] of [
      [16 / 9, 0.19],
      [16 / 9, 0.154],
      [844 / 390, 0.231],
    ] as const) {
      const p = wardrobeCameraPose(true, aspect, center, pose());
      const viewW = 2 * Math.tan((p.fovYDeg / 2) * (Math.PI / 180)) * aspect * (p.z - WARDROBE.z - 0.28);
      expect(0.56 / viewW, `${aspect} ${center}`).toBeLessThanOrEqual(2 * center * 0.76);
      expect(0.56 / viewW, `${aspect} ${center}`).toBeGreaterThan(2 * center * 0.5);
    }
    expect(wardrobeCameraPose(true, 16 / 9, 0.19, pose()).z - WARDROBE.z).toBeCloseTo(1.8, 1);
    expect(head.fovYDeg).toBeLessThan(far.fovYDeg);
    expect(head.y).toBeGreaterThan(far.y);
    // O bobo projeta no centro pedido: tan(ângulo) / tan(meio campo horizontal) = 1 − 2 × centro.
    for (const [aspect, center] of [
      [16 / 9, 0.27],
      [844 / 390, 0.2],
      [4 / 3, 0.3],
    ] as const) {
      const p = wardrobeCameraPose(false, aspect, center, pose());
      const half = Math.tan((p.fovYDeg / 2) * (Math.PI / 180)) * aspect;
      const screen = 0.5 - (0.5 * ((p.x - WARDROBE.x) / (p.z - WARDROBE.z))) / half;
      expect(screen).toBeCloseTo(center, 5);
    }
  });

  it('Desfazer volta as mudanças (até 20); nas abas da cabeça a câmera chega perto; o bobo não gira sozinho', () => {
    let saved: BoboDocument = DEFAULT_BOBO;
    const turns: number[] = [];
    const w = createWardrobe({
      bobo: {
        get current() {
          return saved;
        },
        save: (doc) => {
          saved = doc;
        },
      },
      apply: () => undefined,
      turn: (deg) => turns.push(deg),
      seed: 3,
      log: () => undefined,
    });
    const ui: UiFrame = { width: 1280, height: 720, scale: 1, userScale: 1, options: {}, revision: 1 };
    const raw = createRawInputState();
    const idle = { pressed: () => false } as unknown as MenuInput;
    // Quadros parados: o giro fica em 0 (antes, 20°/s sozinho).
    for (let i = 0; i < 30; i++) w.frame(1 / 60, idle, raw, ui);
    expect(turns.every((d) => d === 0)).toBe(true);
    const farZ = w.camera.z;
    // O "Sortear um bobo" 25 vezes: o Desfazer guarda 20 (e volta um por vez até o bobo de 20 mudanças atrás).
    const docs: BoboDocument[] = [saved];
    for (let i = 0; i < 25; i++) {
      w.act(`${TABBED_ROW_PREFIX}random`);
      docs.push(saved);
    }
    expect(w.undoDepth).toBe(BOBO_UNDO_MAX);
    w.act(WARDROBE_ACTION.undo);
    expect(saved).toBe(docs[24]);
    for (let i = 0; i < 30; i++) w.act(WARDROBE_ACTION.undo);
    expect(saved).toBe(docs[5]);
    expect(w.undoDepth).toBe(0);
    // A aba Rosto (pelo RB): a câmera chega perto.
    w.frame(1 / 60, { pressed: (a: string) => a === 'tabNext' } as unknown as MenuInput, raw, ui);
    expect(w.tab).toBe(1);
    expect(w.camera.z).toBeLessThan(farZ);
    // O analógico direito gira à mão.
    const pad = raw.gamepads[0]!;
    pad.connected = true;
    pad.axes[2] = 1;
    w.frame(0.5, idle, raw, ui);
    expect(turns[turns.length - 1]).toBeCloseTo(90, 5);
    pad.axes[2] = 0;
    // Revisão: a linha Girar (as abas do corpo) gira pelo D-pad, de 45 em 45.
    w.act(`${TABBED_TAB_PREFIX}0`);
    w.act(`${TABBED_ROW_PREFIX}turn`, 1);
    w.frame(1 / 60, idle, raw, ui);
    expect(turns[turns.length - 1]).toBe(135);
    w.act(`${TABBED_ROW_PREFIX}turn`, -1);
    w.act(`${TABBED_ROW_PREFIX}turn`, -1);
    w.act(`${TABBED_ROW_PREFIX}turn`, -1);
    w.act(`${TABBED_ROW_PREFIX}turn`, -1);
    w.frame(1 / 60, idle, raw, ui);
    expect(turns[turns.length - 1]).toBe(315);
  });
});
