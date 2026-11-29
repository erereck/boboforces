import { setFillResolver, type FillPass } from './layout.ts';
import { BUTTON, OPTION } from './tokens.ts';
import type { Anchor, Rect, UiNode } from './tree.ts';

/**
 * M13 (Q3b): as colunas com rolagem que usam a altura que sobra na tela (`StackNode.fill`: as linhas dos Ajustes e da
 * Personalizada, a lista e o card da Oficina). Mora fora do `layout.ts` (o menu da web não tem tela com `fill`): os
 * módulos das telas que usam ligam com `enableLayoutFill()` uma vez, ao carregar.
 */

/** A folga entre o pé de uma coluna `fill` (ou do que vem embaixo dela) e os botões do canto (px de referência). */
const FILL_GAP = 16;

const BOTTOM_ANCHORS: ReadonlySet<Anchor> = new Set(['bottomLeft', 'bottom', 'bottomRight']);
const TOP_ANCHORS: ReadonlySet<Anchor> = new Set(['topLeft', 'top', 'topRight']);

/**
 * A altura de cada coluna `fill` depois da 1ª passada (px reais): sobe a árvore até o filho da raiz que a contém
 * (ancorado em cima), juntando a faixa horizontal dela e do que vem embaixo dela nas colunas do caminho (a ajuda dos
 * Ajustes); o limite é o fim da área útil, ou o topo de um irmão ancorado embaixo que cruza essa faixa (os botões do
 * canto), com a folga. A coluna cresce ou encolhe o que falta para o filho da raiz encostar no limite, entre o filho
 * mais alto dela (um item inteiro à vista) e o teto `fill`; com filhos da mesma altura, em linhas inteiras.
 */
export function fillHeights(root: UiNode, pass: FillPass, content: Rect): Map<UiNode, number> {
  const out = new Map<UiNode, number>();
  const s = pass.scale;
  const rootChildren = root.kind === 'box' ? (root.children ?? []) : [];
  for (const col of pass.fills) {
    const r = pass.rects.get(col);
    const cap = (col.fill ?? 0) * s;
    if (r === undefined) continue;
    let lo = r.x;
    let hi = r.x + r.w;
    let node: UiNode = col;
    let parent = pass.parents.get(node);
    while (parent !== undefined && parent !== root) {
      if (parent.kind === 'column') {
        let after = false;
        for (const sib of parent.children) {
          const sr = pass.rects.get(sib) as Rect;
          if (after && sr.w > 0 && sr.h > 0) {
            lo = Math.min(lo, sr.x);
            hi = Math.max(hi, sr.x + sr.w);
          }
          if (sib === node) after = true;
        }
      }
      node = parent;
      parent = pass.parents.get(node);
    }
    if (parent !== root || !TOP_ANCHORS.has(node.anchor ?? 'topLeft')) continue;
    const top = pass.rects.get(node) as Rect;
    let limit = content.y + content.h;
    for (const other of rootChildren) {
      if (other === node || !BOTTOM_ANCHORS.has(other.anchor ?? 'topLeft')) continue;
      const or = pass.rects.get(other) as Rect;
      if (or.w > 0 && or.h > 0 && or.x < hi && lo < or.x + or.w) limit = Math.min(limit, or.y - FILL_GAP * s);
    }
    let tallest = 0;
    let uniform = true;
    for (const child of col.children) {
      const ch = pass.sizes.get(child)!.h;
      if (tallest > 0 && ch !== tallest) uniform = false;
      tallest = Math.max(tallest, ch);
    }
    const margin = (OPTION.scrollMargin + BUTTON.focusGap + BUTTON.focusStroke) * s;
    let want = Math.min(cap, r.h + (limit - (top.y + top.h)));
    // Linhas da mesma altura (as dos Ajustes): a janela mostra linhas inteiras, como os 348 de antes (5 linhas).
    const gap = (col.gap ?? 0) * s;
    if (uniform && tallest > 0) want = Math.floor((want + gap) / (tallest + gap)) * (tallest + gap) - gap;
    out.set(col, Math.floor(Math.max(Math.min(tallest + 2 * margin, cap), want)));
  }
  return out;
}

/** Liga o cálculo das colunas `fill` no `layoutTree` (os módulos das telas que as usam chamam ao carregar). */
export function enableLayoutFill(): void {
  setFillResolver(fillHeights);
}
