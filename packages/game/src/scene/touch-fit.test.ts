import { createTouchFit, DEFAULT_TOUCH_LAYOUT, layoutTouchButtons, TOUCH_CONTROLS } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import {
  createTouchFitKey,
  fitTouchLayout,
  refitTouchLayout,
  TOUCH_FIT,
  touchLayoutFits,
  type TouchSafeArea,
} from './touch-fit.ts';

const NONE: TouchSafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
/** O recorte do iPhone deitado (px de CSS), dos dois lados. */
const NOTCH: TouchSafeArea = { top: 0, right: 47, bottom: 21, left: 47 };

function fitted(leftHanded: boolean) {
  const fit = createTouchFit();
  return { fit, layout: { ...DEFAULT_TOUCH_LAYOUT, leftHanded, fit } };
}

describe('encaixe dos botões de toque (M13, Q1b)', () => {
  const screens: [number, number][] = [
    [844, 390],
    [740, 360],
    [667, 375],
    [1280, 720],
    [1024, 768],
    [568, 320],
  ];
  for (const [w, h] of screens) {
    for (const pr of [1, 2, 3]) {
      // O recorte só existe nos celulares compridos (o de 568×320, o iPhone SE antigo, não tem).
      for (const safe of w >= 800 ? [NONE, NOTCH] : [NONE]) {
        for (const left of [false, true]) {
          it(`${w}×${h} ×${pr}${safe === NOTCH ? ' com recorte' : ''}${left ? ' canhoto' : ''}: nada encavala`, () => {
            const { fit, layout } = fitted(left);
            const s: TouchSafeArea = {
              top: safe.top * pr,
              right: safe.right * pr,
              bottom: safe.bottom * pr,
              left: safe.left * pr,
            };
            const k = fitTouchLayout(layout, fit, w * pr, h * pr, pr, s);
            expect(touchLayoutFits(layout, w * pr, h * pr, pr, s)).toBe(true);
            // As telas de sempre ficam no tamanho de sempre.
            if (safe === NONE && h >= 360 && w >= 667) expect(k).toBe(1);
            const rects = layoutTouchButtons(layout, w * pr, h * pr, pr);
            for (const r of rects) expect(r.radius * 2, r.control).toBeGreaterThanOrEqual(44 * pr - 1e-9);
            // As Ordens e a Faca (o par do levantamento) com respiro.
            const orders = rects.find((r) => r.control === 'orders')!;
            const melee = rects.find((r) => r.control === 'melee')!;
            const apart = Math.max(
              Math.abs(orders.x - melee.x) - orders.radius - melee.radius,
              Math.abs(orders.y - melee.y) - orders.radius - melee.radius,
            );
            expect(apart).toBeGreaterThanOrEqual(TOUCH_FIT.gapPx * pr - 0.5);
          });
        }
      }
    }
  }

  it('sem recorte e na tela de referência, o encaixe não muda nada', () => {
    const { fit, layout } = fitted(false);
    fitTouchLayout(layout, fit, 844, 390, 1, NONE);
    expect(layoutTouchButtons(layout, 844, 390, 1)).toEqual(layoutTouchButtons(DEFAULT_TOUCH_LAYOUT, 844, 390, 1));
  });

  it('o recorte empurra os botões para dentro da área segura', () => {
    const { fit, layout } = fitted(false);
    fitTouchLayout(layout, fit, 844, 390, 1, NOTCH);
    for (const r of layoutTouchButtons(layout, 844, 390, 1)) {
      expect(r.x + r.radius, r.control).toBeLessThanOrEqual(844 - 47 - 24 + 0.5);
      expect(r.y + r.radius, r.control).toBeLessThanOrEqual(390 - 21 - 24 + 0.5);
    }
  });

  it('o refazer só roda quando a tela, a margem ou o canhoto mudam', () => {
    const { fit, layout } = fitted(false);
    const key = createTouchFitKey();
    expect(refitTouchLayout(key, layout, fit, 844, 390, 1, NONE)).toBe(1);
    expect(refitTouchLayout(key, layout, fit, 844, 390, 1, NONE)).toBe(-1);
    expect(refitTouchLayout(key, layout, fit, 844, 390, 1, NOTCH)).toBeGreaterThan(0);
    expect(refitTouchLayout(key, { ...layout, leftHanded: true }, fit, 844, 390, 1, NOTCH)).toBeGreaterThan(0);
  });

  it('revisão: a plaquinha larga do placar (BoboStrike, Royale) empurra os botões de cima para fora dela', () => {
    const { fit, layout } = fitted(false);
    // A plaquinha com 230 px de meia largura em 844: as Ordens (que começam em 620) a encostariam.
    const keep = 230;
    fitTouchLayout(layout, fit, 844, 390, 1, NONE, keep);
    expect(fit.scale).toBeLessThan(1);
    for (const r of layoutTouchButtons(layout, 844, 390, 1)) {
      if (r.control === 'pause' || r.control === 'camera' || r.control === 'orders') {
        expect(r.x - r.radius, r.control).toBeGreaterThanOrEqual(422 + keep - 0.5);
      }
    }
    // A estreita (a dos Times) não muda nada.
    expect(fitTouchLayout(layout, fit, 844, 390, 1, NONE, 75)).toBe(1);
  });

  it('o escondido continua de fora do encaixe (o USAR aparece sem mexer em ninguém)', () => {
    const { fit, layout } = fitted(false);
    fit.hidden[TOUCH_CONTROLS.indexOf('use')] = 1;
    fitTouchLayout(layout, fit, 844, 390, 1, NONE);
    expect(fit.hidden[TOUCH_CONTROLS.indexOf('use')]).toBe(1);
    expect(fit.scale).toBe(1);
  });
});
