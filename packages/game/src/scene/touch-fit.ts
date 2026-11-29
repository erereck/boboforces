import { placeTouchButton, type TouchButtonRect, type TouchFit, type TouchLayout } from '@boboforces/input';

/**
 * M13 (Q1b): o encaixe dos botões de toque na tela de agora (`TouchLayout.fit`). O layout padrão foi desenhado para
 * 667×375 sem margem segura; num celular com recorte (a safe area do iPhone deitado, ~47 px de cada lado) ou numa tela
 * mais apertada (568×320), os botões iam para baixo do recorte e encavalavam (as Ordens do alto nos de baixo, a Faca
 * na metade do analógico). Aqui:
 * - cada lado ganha a margem segura dele (px de layout);
 * - a escala desce de 1 em passos de `step` até tudo caber: nenhum botão sobre outro (quadrado com quadrado, com
 *   `gapPx` de respiro: eles são desenhados quadrados), todos dentro da área segura menos a margem morta, fora da
 *   metade do analógico e os de cima longe do placar do alto (`centerKeepOut` da largura para cada lado do meio). O
 *   raio nunca desce do alvo de 44 px (`TOUCH_MIN_RADIUS`); sem escala que sirva, fica a menor.
 * Puro e sem alocar (o rascunho é do módulo); chame quando a tela, a margem segura ou o canhoto mudarem.
 */
export const TOUCH_FIT = {
  minScale: 0.6,
  step: 0.02,
  /** Respiro mínimo entre dois botões (px de layout). */
  gapPx: 8,
  /**
   * Os botões de cima ficam a esta fração da largura, para cada lado do meio, longe da plaquinha do placar (no mínimo;
   * revisão: a cena passa a meia largura de verdade da plaquinha, `keepOutPx`, que no BoboStrike e no Royale é larga).
   */
  centerKeepOut: 0.12,
} as const;

/** A margem segura da tela (px reais, como `platform.graphics.safeArea`). */
export interface TouchSafeArea {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

const placed: TouchButtonRect[] = [];
function rect(i: number): TouchButtonRect {
  while (placed.length <= i) placed.push({ control: 'fire', x: 0, y: 0, radius: 0 });
  return placed[i]!;
}

/**
 * Os botões encaixados cabem? (Lê o `layout.fit` como está.) `width`, `height` e `safe` em px reais. Os escondidos
 * também contam: o USAR aparece no meio do jogo e não pode cair em cima de ninguém.
 */
export function touchLayoutFits(
  layout: TouchLayout,
  width: number,
  height: number,
  pixelRatio: number,
  safe: TouchSafeArea,
  keepOutPx = 0,
): boolean {
  const pr = pixelRatio > 0 ? pixelRatio : 1;
  const n = layout.buttons.length;
  const m = layout.edgeMargin * pr;
  const gap = TOUCH_FIT.gapPx * pr;
  const half = width / 2;
  const keep = Math.max(TOUCH_FIT.centerKeepOut * width, keepOutPx);
  for (let i = 0; i < n; i++) {
    const b = placeTouchButton(layout, i, width, height, pr, rect(i));
    const x0 = b.x - b.radius;
    const x1 = b.x + b.radius;
    const y0 = b.y - b.radius;
    const y1 = b.y + b.radius;
    if (x0 < safe.left + m - 0.5 || x1 > width - safe.right - m + 0.5) return false;
    if (y0 < safe.top + m - 0.5 || y1 > height - safe.bottom - m + 0.5) return false;
    // Fora da metade do analógico (o dedo que nasce ali é do joystick).
    if (layout.leftHanded ? x1 > half : x0 < half) return false;
    const anchor = layout.buttons[i]!.anchor;
    if ((anchor === 'topLeft' || anchor === 'topRight') && Math.min(Math.abs(x0 - half), Math.abs(x1 - half)) < keep) {
      return false;
    }
    for (let j = 0; j < i; j++) {
      const o = placed[j]!;
      const dx = Math.abs(b.x - o.x) - b.radius - o.radius;
      const dy = Math.abs(b.y - o.y) - b.radius - o.radius;
      if (dx < gap - 0.5 && dy < gap - 0.5) return false;
    }
  }
  return true;
}

/** A tela do último encaixe (largura, altura, escala de px, as 4 margens seguras e o canhoto). */
export function createTouchFitKey(): Float64Array {
  return new Float64Array(9).fill(-1);
}

/**
 * Refaz o encaixe só quando a tela mudou (a chave guarda a última). Devolve a escala nova, ou -1 (nada mudou). Sem
 * alocar quando nada muda.
 */
export function refitTouchLayout(
  key: Float64Array,
  layout: TouchLayout,
  fit: TouchFit,
  width: number,
  height: number,
  pixelRatio: number,
  safe: TouchSafeArea,
  keepOutPx = 0,
): number {
  const left = layout.leftHanded ? 1 : 0;
  if (
    key[0] === width &&
    key[1] === height &&
    key[2] === pixelRatio &&
    key[3] === safe.top &&
    key[4] === safe.right &&
    key[5] === safe.bottom &&
    key[6] === safe.left &&
    key[7] === left &&
    key[8] === keepOutPx
  ) {
    return -1;
  }
  key[0] = width;
  key[1] = height;
  key[2] = pixelRatio;
  key[3] = safe.top;
  key[4] = safe.right;
  key[5] = safe.bottom;
  key[6] = safe.left;
  key[7] = left;
  key[8] = keepOutPx;
  return fitTouchLayout(layout, fit, width, height, pixelRatio, safe, keepOutPx);
}

/**
 * Reescreve `fit` para a tela: as margens seguras (px de layout) e a maior escala que cabe (`touchLayoutFits`). Os
 * botões escondidos ficam como estão. Devolve a escala.
 */
export function fitTouchLayout(
  layout: TouchLayout,
  fit: TouchFit,
  width: number,
  height: number,
  pixelRatio: number,
  safe: TouchSafeArea,
  keepOutPx = 0,
): number {
  const pr = pixelRatio > 0 ? pixelRatio : 1;
  fit.insetTop = safe.top / pr;
  fit.insetRight = safe.right / pr;
  fit.insetBottom = safe.bottom / pr;
  fit.insetLeft = safe.left / pr;
  const probe = layout.fit === fit ? layout : { ...layout, fit };
  const steps = Math.round((1 - TOUCH_FIT.minScale) / TOUCH_FIT.step);
  for (let s = 0; s <= steps; s++) {
    fit.scale = 1 - s * TOUCH_FIT.step;
    if (touchLayoutFits(probe, width, height, pr, safe, keepOutPx)) return fit.scale;
  }
  fit.scale = TOUCH_FIT.minScale;
  return fit.scale;
}
