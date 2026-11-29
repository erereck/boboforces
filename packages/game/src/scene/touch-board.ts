import type { RawTouch } from '@boboforces/input';

/**
 * M13 (Q1b): o placar (o Tab) no toque: tocar na plaquinha do placar do alto abre a tabela; tocar de novo fecha. Vale o
 * toque curto que começa E termina na plaquinha (arrastar para fora não conta, como os botões da tela de morte). A área
 * de toque tem pelo menos `minPx` de cada lado (o alvo de 44 px), centrada na plaquinha. Sem alocar.
 */
export interface TapToggle {
  open: boolean;
  /** O dedo que começou na plaquinha (-1 = nenhum) e se ele está dentro dela agora. */
  tapId: number;
  inside: boolean;
}

export function createTapToggle(): TapToggle {
  return { open: false, tapId: -1, inside: false };
}

/** O ponto (px) está no retângulo (x, y, w, h) aumentado até `minPx` de cada lado? */
export function inTapArea(px: number, py: number, x: number, y: number, w: number, h: number, minPx: number): boolean {
  if (w <= 0 || h <= 0) return false;
  const gw = Math.max(0, (minPx - w) / 2);
  const gh = Math.max(0, (minPx - h) / 2);
  return px >= x - gw && px <= x + w + gw && py >= y - gh && py <= y + h + gh;
}

/** Um quadro (com os toques de agora e a plaquinha do quadro anterior). Devolve `open`. */
export function stepTapToggle(
  st: TapToggle,
  touches: readonly RawTouch[],
  x: number,
  y: number,
  w: number,
  h: number,
  minPx: number,
): boolean {
  let still = false;
  for (let k = 0; k < touches.length; k++) {
    const t = touches[k]!;
    if (!t.active) continue;
    if (st.tapId < 0 && inTapArea(t.startX, t.startY, x, y, w, h, minPx) && inTapArea(t.x, t.y, x, y, w, h, minPx)) {
      st.tapId = t.id;
    }
    if (t.id === st.tapId) {
      still = true;
      st.inside = inTapArea(t.x, t.y, x, y, w, h, minPx);
    }
  }
  if (st.tapId >= 0 && !still) {
    if (st.inside) st.open = !st.open;
    st.tapId = -1;
    st.inside = false;
  }
  return st.open;
}

/** Fecha (a pausa, a morte do placar, o fim da partida) e esquece o dedo. */
export function closeTapToggle(st: TapToggle): void {
  st.open = false;
  st.tapId = -1;
  st.inside = false;
}
