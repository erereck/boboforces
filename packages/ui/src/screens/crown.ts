import { pushRect, type DrawList } from '../draw-list.ts';
import { COLORS, rgba, withAlpha } from '../tokens.ts';

/**
 * M14 (T): a coroa do líder do Gun Game, na tira, no placar e em cima do bobo. À parte do `gun-game.ts`: a partida usa
 * esta, e a tira só chega com as telas de edição.
 */

/** O dourado do último degrau, da coroa e da faca (mais claro que o âmbar da ação). */
export const LADDER_GOLD = rgba(0xffe066);

/** A coroa em pixels de 7×5: [x, y, largura, altura]. */
const CROWN: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 1, 2],
  [3, 0, 1, 1],
  [6, 0, 1, 2],
  [2, 1, 3, 1],
  [0, 2, 7, 3],
];

/** A coroa do líder com o canto em (x, y), em pixels de lado `u`; `shadow` = com a borda escura (no mundo). */
export function paintCrown(out: DrawList, x: number, y: number, u: number, color: number, shadow = false): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  if (shadow) {
    const dark = withAlpha(COLORS.bunker, 0.7);
    const b = Math.max(1, Math.round(u / 2));
    for (const [cx, cy, w, h] of CROWN)
      pushRect(out, x0 + cx * u - b, y0 + cy * u - b, w * u + b * 2, h * u + b * 2, dark);
  }
  for (const [cx, cy, w, h] of CROWN) pushRect(out, x0 + cx * u, y0 + cy * u, w * u, h * u, color);
}
