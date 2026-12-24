import { BUTTON, OPTION, optionArrows, type ButtonNode, type LayoutResult } from '@boboforces/ui';

/** M14 (E): só dos testes: as medidas de uma linha com valor, a mesma conta do desenho (`ui/src/draw.ts`). */
const arrows = new Float64Array(3);

/** A folga (px) entre o fim do nome e o começo do valor (com o quadradinho) ou da seta; sem valor, até as bordas. */
export function nameGap(layout: LayoutResult, node: ButtonNode): number {
  const r = layout.rects.get(node)!;
  const text = layout.texts.get(node)!;
  const value = layout.values.get(node);
  if (value === undefined) return (r.w - text.width) / 2;
  const end = r.x + BUTTON.padX * layout.scale + text.width;
  optionArrows(layout, node, r, arrows);
  if (node.valueOnly !== true) return arrows[0]! + arrows[2]! * 0.25 - end;
  const swatch = node.swatch !== undefined ? r.h * 0.4 + OPTION.swatchGap * layout.scale : 0;
  return (arrows[0]! + arrows[1]! + arrows[2]! - value.width - swatch) / 2 - end;
}
