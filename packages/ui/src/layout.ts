import { measureText, textBoxHeight, type UiFonts } from './font.ts';
import { t } from './text.ts';
import { UI_ICON, UI_ICON_PREFIX, UI_THUMB } from './sprites.ts';
import { BUTTON, BUTTON_COMPACT, OPTION, SCREEN_MARGIN, TYPE, uiScale, type FontRole } from './tokens.ts';
import type { Anchor, ButtonNode, Insets, Rect, StackNode, TextContent, TextNode, UiNode } from './tree.ts';

/**
 * Layout em duas passadas: mede de baixo para cima (tamanho intrínseco ou fixo) e posiciona de cima para baixo
 * (âncoras em `box`, fluxo em `row`/`column`). Tudo em px reais do alvo, arredondado ao pixel.
 *
 * Roda quando a tela, o estado ou o tamanho mudam, não a cada frame: aloca mapas e listas. O desenho (`drawTree`) é
 * que roda por frame, sem alocar.
 */

export interface LayoutOptions {
  /** Fontes MSDF; sem elas, o texto é estimado (testes e NullRenderer) e não é desenhado. */
  readonly fonts?: UiFonts | null;
  /** Safe area em px reais (recorte da tela, notch, margem de TV). Soma-se à margem da tela por lado (o maior vale). */
  readonly safeArea?: Insets;
  /** Lado mínimo de um alvo focável em px reais (toque: 44 × pixelRatio). */
  readonly minTarget?: number;
  /** Piso do tamanho de fonte em px reais (arte-ux.md §6.8; `MIN_TEXT`). */
  readonly minTextPx?: number;
  /** M2 (fase 4a): foco atual, para as colunas com rolagem deixarem ele à vista. */
  readonly focusedId?: string | null;
  /**
   * M2 (fase 4a): deslocamento de cada coluna com rolagem, por id (px reais). O layout lê o anterior, mexe o mínimo
   * para o foco ficar à vista e grava de volta: quem guarda o mapa (o menu) mantém a posição entre telas.
   */
  readonly scrollState?: Map<string, number>;
}

/** M2 (fase 4a): uma coluna com rolagem resolvida (para a barrinha). */
export interface ScrollInfo {
  readonly node: StackNode;
  /** Janela da coluna (px reais), deslocamento, altura do conteúdo e da janela. */
  readonly rect: Rect;
  /** M13 (Q3b): muda no lugar quando a roda ou o dedo rolam (`scrollLayoutBy`). */
  offset: number;
  readonly total: number;
  readonly view: number;
  /** M13 (Q3b): o recorte dos filhos (o mesmo objeto de `LayoutResult.clips` de cada um deles). */
  readonly clip: Rect;
}

/** Texto já resolvido (tabela + parâmetros + caixa alta) e medido. */
export interface ResolvedText {
  readonly text: string;
  readonly font: FontRole;
  /** Tamanho da fonte (em) em px reais. */
  readonly px: number;
  /** Espaçamento entre letras, em em. */
  readonly tracking: number;
  /** Largura medida e altura da caixa (topo das maiúsculas → descendentes), em px reais. */
  readonly width: number;
  readonly height: number;
}

/** Layout resolvido (retângulos em px reais do alvo) e a lista de focáveis em ordem. */
export interface LayoutResult {
  readonly rects: ReadonlyMap<UiNode, Rect>;
  /** Botões com `id` e não desabilitados, na ordem da árvore. */
  readonly focusable: readonly ButtonNode[];
  readonly viewport: Rect;
  /** Área útil: viewport menos safe area e margem da tela. */
  readonly content: Rect;
  /** Escala final (referência 1280×720 × tamanho escolhido). */
  readonly scale: number;
  readonly fonts: UiFonts | null;
  /** Nós em ordem de desenho (pai antes dos filhos). */
  readonly order: readonly UiNode[];
  readonly texts: ReadonlyMap<UiNode, ResolvedText>;
  readonly byId: ReadonlyMap<string, UiNode>;
  /** M2 (fase 4a): o valor resolvido de cada linha de opção (`ButtonNode.value`). */
  readonly values: ReadonlyMap<UiNode, ResolvedText>;
  /** M2 (fase 4a): o recorte de cada nó dentro de uma coluna com rolagem (a janela dela, com a folga do foco). */
  readonly clips: ReadonlyMap<UiNode, Rect>;
  readonly scrolls: readonly ScrollInfo[];
  /** M13 (Q3b): o contêiner `wrap` (lista em laço) mais perto de cada botão focável que está dentro de um. */
  readonly wraps: ReadonlyMap<UiNode, UiNode>;
}

interface Size {
  w: number;
  h: number;
}

interface Ctx {
  readonly scale: number;
  readonly fonts: UiFonts | null;
  readonly minTarget: number;
  readonly minTextPx: number;
  readonly sizes: Map<UiNode, Size>;
  readonly rects: Map<UiNode, Rect>;
  readonly texts: Map<UiNode, ResolvedText>;
  readonly order: UiNode[];
  readonly focusable: ButtonNode[];
  readonly byId: Map<string, UiNode>;
  readonly values: Map<UiNode, ResolvedText>;
  readonly clips: Map<UiNode, Rect>;
  readonly scrolls: ScrollInfo[];
  readonly focusedId: string | null;
  readonly scrollState: Map<string, number> | null;
  readonly wraps: Map<UiNode, UiNode>;
  /** M13 (Q3b): as colunas `fill` achadas na medida, o pai de cada nó (só com elas) e as alturas da 2ª passada. */
  readonly fills: StackNode[];
  parents: Map<UiNode, UiNode> | null;
  readonly heights: ReadonlyMap<UiNode, number> | null;
  /** M13 (Q3b): grava o deslocamento no `scrollState` (a 1ª passada das colunas `fill` só lê). */
  writeScroll: boolean;
}

function resolveString(content: TextContent): string {
  return 'key' in content ? t(content.key, content.params) : content.literal;
}

function resolveText(
  ctx: Ctx,
  content: TextContent,
  font: FontRole,
  sizeRef: number,
  tracking: number,
  uppercase: boolean,
): ResolvedText {
  const raw = resolveString(content);
  const text = uppercase ? raw.toUpperCase() : raw;
  const px = Math.max(sizeRef * ctx.scale, ctx.minTextPx);
  const f = ctx.fonts?.[font];
  // Sem fonte: estimativa de condensada (meio em por letra), suficiente para testes e para o NullRenderer.
  const width = f ? measureText(f, text, px, tracking) : text.length * px * (0.5 + tracking);
  const height = f ? textBoxHeight(f, px) : px * 0.9;
  return { text, font, px, tracking, width, height };
}

/**
 * M13 (D): o texto que passa de `maxW` (px reais) vira o maior começo dele que cabe com "…" (busca binária pela largura
 * medida). Roda no layout (quando a árvore ou o tamanho mudam), não por quadro.
 */
function fitWidth(ctx: Ctx, r: ResolvedText, maxW: number): ResolvedText {
  if (r.width <= maxW + 0.01) return r;
  const f = ctx.fonts?.[r.font];
  const measureOf = (s: string): number =>
    f ? measureText(f, s, r.px, r.tracking) : s.length * r.px * (0.5 + r.tracking);
  const chars = Array.from(r.text);
  const cut = (n: number): string => `${chars.slice(0, n).join('').trimEnd()}…`;
  let lo = 0;
  let hi = chars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measureOf(cut(mid)) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  const text = cut(lo);
  return { ...r, text, width: measureOf(text) };
}

function textNodeStyle(node: TextNode): { font: FontRole; size: number; tracking: number; uppercase: boolean } {
  const base = TYPE[node.style ?? 'body'];
  return {
    font: node.font ?? base.font,
    size: node.size ?? base.size,
    tracking: node.tracking ?? base.tracking,
    uppercase: node.uppercase ?? base.uppercase,
  };
}

function childrenOf(node: UiNode): readonly UiNode[] {
  if (node.kind === 'box') return node.children ?? [];
  if (node.kind === 'row' || node.kind === 'column') return node.children;
  return [];
}

/** Mede o nó (com `deep`, os filhos antes; sem, usa o tamanho já medido deles: a 2ª passada das colunas `fill`). */
function measure(node: UiNode, ctx: Ctx, deep = true): Size {
  const s = ctx.scale;
  const pad = (node.padding ?? 0) * s;
  const gap = (node.gap ?? 0) * s;
  let w = 0;
  let h = 0;
  switch (node.kind) {
    case 'text': {
      const st = textNodeStyle(node);
      let resolved = resolveText(ctx, node.text, st.font, st.size, st.tracking, st.uppercase);
      if (node.maxWidth !== undefined) resolved = fitWidth(ctx, resolved, node.maxWidth * s);
      ctx.texts.set(node, resolved);
      w = resolved.width + pad * 2;
      h = resolved.height + pad * 2;
      break;
    }
    case 'button': {
      const st = node.compact ? TYPE.buttonCompact : TYPE.button;
      const resolved = resolveText(ctx, node.text, st.font, st.size, st.tracking, st.uppercase);
      ctx.texts.set(node, resolved);
      // Para cima: o arredondamento do retângulo não pode cortar o texto (M2, fase 4d: 135,45 px virava 135).
      if (node.compact) {
        w = Math.ceil(resolved.width + BUTTON_COMPACT.padX * s * 2);
        h = BUTTON_COMPACT.height * s;
      } else {
        w = Math.ceil(Math.max(resolved.width + BUTTON.padX * s * 2, BUTTON.minWidth * s));
        h = BUTTON.height * s;
      }
      if (node.value !== undefined) {
        // Linha de opção: rótulo, folga e a área do valor (com as setas) à direita.
        const v = OPTION.value;
        // M13 (D): o valor que não cabe entre as setas (ou na área toda, só leitura) é cortado com "…".
        const valueW = node.valueWidth ?? OPTION.valueWidth;
        const room = (node.valueOnly ? valueW : valueW - 2 * OPTION.arrow) * s;
        ctx.values.set(
          node,
          fitWidth(ctx, resolveText(ctx, node.value, v.font, v.size, v.tracking, v.uppercase), room),
        );
        w = Math.max(w, resolved.width + (BUTTON.padX * 2 + 16 + valueW) * s);
      }
      break;
    }
    case 'sprite': {
      // M13 (frente A): o tamanho nunca depende de a miniatura ter chegado (a tela não pula); com um lado só, o outro
      // segue a proporção (2:1 da miniatura, 1:1 do ícone).
      const icon = node.sprite.startsWith(UI_ICON_PREFIX);
      const iw = icon ? UI_ICON : UI_THUMB.width;
      const ih = icon ? UI_ICON : UI_THUMB.height;
      const k = node.width !== undefined ? node.width / iw : node.height !== undefined ? node.height / ih : 1;
      w = iw * k * s;
      h = ih * k * s;
      break;
    }
    case 'box': {
      for (const child of childrenOf(node)) {
        const c = deep ? measure(child, ctx) : (ctx.sizes.get(child) as Size);
        w = Math.max(w, c.w + Math.abs(child.x ?? 0) * s);
        h = Math.max(h, c.h + Math.abs(child.y ?? 0) * s);
      }
      w += pad * 2;
      h += pad * 2;
      break;
    }
    case 'row':
    case 'column': {
      const children = node.children;
      const row = node.kind === 'row';
      for (const child of children) {
        const c = deep ? measure(child, ctx) : (ctx.sizes.get(child) as Size);
        if (row) {
          w += c.w;
          h = Math.max(h, c.h);
        } else {
          h += c.h;
          w = Math.max(w, c.w);
        }
      }
      const gaps = Math.max(0, children.length - 1) * gap;
      if (row) w += gaps;
      else h += gaps;
      w += pad * 2;
      h += pad * 2;
      break;
    }
  }
  if (node.width !== undefined) w = node.width * s;
  if (node.height !== undefined) h = node.height * s;
  if (node.kind === 'column' && node.fill !== undefined && node.scroll === true) {
    // M13 (Q3b): a 2ª passada traz a altura que sobra (px reais).
    const forced = ctx.heights?.get(node);
    if (forced !== undefined) h = forced;
    else ctx.fills.push(node);
  }
  if (node.kind === 'button') {
    w = Math.max(w, ctx.minTarget);
    h = Math.max(h, ctx.minTarget);
  }
  const size = { w, h };
  ctx.sizes.set(node, size);
  return size;
}

function anchorFactors(anchor: Anchor): [number, number] {
  switch (anchor) {
    case 'topLeft':
      return [0, 0];
    case 'top':
      return [0.5, 0];
    case 'topRight':
      return [1, 0];
    case 'left':
      return [0, 0.5];
    case 'center':
      return [0.5, 0.5];
    case 'right':
      return [1, 0.5];
    case 'bottomLeft':
      return [0, 1];
    case 'bottom':
      return [0.5, 1];
    case 'bottomRight':
      return [1, 1];
  }
}

/** O nó ou algum descendente tem o id? */
function containsId(node: UiNode, id: string): boolean {
  if (node.id === id) return true;
  for (const child of childrenOf(node)) if (containsId(child, id)) return true;
  return false;
}

function place(
  node: UiNode,
  x: number,
  y: number,
  w: number,
  h: number,
  ctx: Ctx,
  content?: Rect,
  clip?: Rect,
  wrap?: UiNode,
): void {
  const rect: Rect = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
  ctx.rects.set(node, rect);
  if (clip) ctx.clips.set(node, clip);
  ctx.order.push(node);
  if (node.id !== undefined && !ctx.byId.has(node.id)) ctx.byId.set(node.id, node);
  if (node.kind === 'button' && node.id !== undefined && !node.disabled) {
    ctx.focusable.push(node);
    if (wrap !== undefined) ctx.wraps.set(node, wrap);
  }

  const s = ctx.scale;
  const pad = (node.padding ?? 0) * s;
  const inner = content ?? { x: rect.x + pad, y: rect.y + pad, w: rect.w - pad * 2, h: rect.h - pad * 2 };
  const childWrap = (node.kind === 'box' || node.kind === 'row' || node.kind === 'column') && node.wrap ? node : wrap;

  if (node.kind === 'box') {
    for (const child of childrenOf(node)) {
      const size = ctx.sizes.get(child) as Size;
      const [fx, fy] = anchorFactors(child.anchor ?? 'topLeft');
      const cx = inner.x + (inner.w - size.w) * fx + (child.x ?? 0) * s;
      const cy = inner.y + (inner.h - size.h) * fy + (child.y ?? 0) * s;
      ctx.parents?.set(child, node);
      place(child, cx, cy, size.w, size.h, ctx, undefined, clip, childWrap);
    }
    return;
  }
  if (node.kind === 'row' || node.kind === 'column') {
    const row = node.kind === 'row';
    const gap = (node.gap ?? 0) * s;
    const align = node.align ?? 'start';
    let cursor = row ? inner.x : inner.y;
    let childClip = clip;
    if (!row && node.scroll === true && clip === undefined) {
      // A folga do contorno de foco fica dentro do recorte (o anel não é cortado nas bordas da janela).
      const ring = Math.round((BUTTON.focusGap + BUTTON.focusStroke) * s);
      childClip = { x: inner.x - ring, y: inner.y - ring, w: inner.w + ring * 2, h: inner.h + ring * 2 };
      cursor -= scrollOffset(node, inner, gap, ctx, childClip);
    }
    for (const child of node.children) {
      const size = ctx.sizes.get(child) as Size;
      const crossSpace = row ? inner.h : inner.w;
      const explicitCross = row ? child.height !== undefined : child.width !== undefined;
      let cross = row ? size.h : size.w;
      if (align === 'stretch' && !explicitCross) cross = crossSpace;
      const factor = align === 'center' ? 0.5 : align === 'end' ? 1 : 0;
      const crossPos = (row ? inner.y : inner.x) + (crossSpace - cross) * factor;
      ctx.parents?.set(child, node);
      if (row) place(child, cursor, crossPos, size.w, cross, ctx, undefined, childClip, childWrap);
      else place(child, crossPos, cursor, cross, size.h, ctx, undefined, childClip, childWrap);
      cursor += (row ? size.w : size.h) + gap;
    }
  }
}

/**
 * M2 (fase 4a): o deslocamento de uma coluna com rolagem: o anterior (`scrollState`), mexido o mínimo para o filho
 * com o foco ficar inteiro na janela (com a folga `OPTION.scrollMargin` e a do anel de foco), preso ao conteúdo.
 */
function scrollOffset(node: StackNode, inner: Rect, gap: number, ctx: Ctx, clip: Rect): number {
  const s = ctx.scale;
  let total = 0;
  for (const child of node.children) total += (ctx.sizes.get(child) as Size).h;
  total += Math.max(0, node.children.length - 1) * gap;
  const key = node.id ?? '';
  let offset = ctx.scrollState?.get(key) ?? 0;
  const fid = ctx.focusedId;
  if (fid !== null) {
    // R37: com os filhos da mesma altura (as linhas das abas), o foco rola de linha em linha: a janela para com uma
    // linha inteira na borda (com a folga, as de cima e de baixo ficavam cortadas); o anel do foco cabe no recorte.
    const h0 = node.children.length > 0 ? (ctx.sizes.get(node.children[0]!) as Size).h : 0;
    let uniform = node.children.length > 1;
    for (const child of node.children) if ((ctx.sizes.get(child) as Size).h !== h0) uniform = false;
    const margin = uniform ? 0 : (OPTION.scrollMargin + BUTTON.focusGap + BUTTON.focusStroke) * s;
    let y = 0;
    for (const child of node.children) {
      const ch = (ctx.sizes.get(child) as Size).h;
      if (containsId(child, fid)) {
        if (y - margin < offset) offset = y - margin;
        if (y + ch + margin > offset + inner.h) {
          offset = y + ch + margin - inner.h;
          // A janela do `fill` tem linhas inteiras, arredondadas para baixo no px: 2 px de folga (senão pula 2 linhas).
          if (uniform) offset = Math.ceil((offset - 2) / (h0 + gap)) * (h0 + gap);
        }
        break;
      }
      y += ch + gap;
    }
  }
  offset = Math.round(Math.max(0, Math.min(offset, total - inner.h)));
  if (ctx.writeScroll) ctx.scrollState?.set(key, offset);
  ctx.scrolls.push({ node, rect: { ...inner }, offset, total, view: inner.h, clip });
  return offset;
}

/**
 * M13 (Q3b): rola uma coluna do layout já feito, no lugar (a roda do mouse e o arrasto do dedo, que andam a cada
 * quadro): desloca os retângulos dos filhos dela, preso ao conteúdo, e grava em `scrollState`. Sem alocação. Devolve o
 * quanto andou (px reais).
 */
export function scrollLayoutBy(
  layout: LayoutResult,
  info: ScrollInfo,
  delta: number,
  scrollState: Map<string, number> | null = null,
): number {
  const max = Math.max(0, info.total - info.view);
  const next = Math.round(Math.max(0, Math.min(max, info.offset + delta)));
  const moved = next - info.offset;
  if (moved === 0) return 0;
  info.offset = next;
  const order = layout.order;
  for (let i = 0; i < order.length; i++) {
    const node = order[i]!;
    if (layout.clips.get(node) !== info.clip) continue;
    // Os retângulos do layout são objetos próprios de cada nó (mutáveis); o recorte (a janela) fica.
    (layout.rects.get(node) as Rect).y -= moved;
  }
  scrollState?.set(info.node.id ?? '', next);
  return moved;
}

/** M13 (Q3b): a coluna com rolagem sob o ponto (px reais; a barrinha à direita conta), ou `null`. */
export function scrollAt(layout: LayoutResult, x: number, y: number): ScrollInfo | null {
  const bar = (OPTION.scrollBarGap + OPTION.scrollBar * 2) * layout.scale;
  for (let i = layout.scrolls.length - 1; i >= 0; i--) {
    const sc = layout.scrolls[i]!;
    const r = sc.rect;
    if (x >= r.x && x < r.x + r.w + bar && y >= r.y && y < r.y + r.h) return sc;
  }
  return null;
}

/**
 * Resolve o layout da árvore dentro do `viewport` (px reais), com escala `min(w/1280, h/720) × scale` e safe area.
 * A raiz ocupa a viewport inteira (o fundo dela cobre tudo); os filhos ficam na área útil (`content`).
 */
export function layoutTree(root: UiNode, viewport: Rect, scale = 1, options: LayoutOptions = {}): LayoutResult {
  const s = uiScale(viewport.w, viewport.h, scale);
  const pass = (heights: ReadonlyMap<UiNode, number> | null, writeScroll: boolean, measured: Ctx | null): Ctx => ({
    scale: s,
    fonts: options.fonts ?? null,
    minTarget: options.minTarget ?? 0,
    minTextPx: options.minTextPx ?? 0,
    // A 2ª passada reaproveita as medidas da 1ª (os textos não são medidos de novo).
    sizes: measured?.sizes ?? new Map(),
    rects: new Map(),
    texts: measured?.texts ?? new Map(),
    order: [],
    focusable: [],
    byId: new Map(),
    values: measured?.values ?? new Map(),
    clips: new Map(),
    scrolls: [],
    focusedId: options.focusedId ?? null,
    scrollState: options.scrollState ?? null,
    wraps: new Map(),
    fills: [],
    parents: null,
    heights,
    writeScroll,
  });
  let ctx = pass(null, true, null);
  measure(root, ctx);
  const safe = options.safeArea ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const padX = root.padding ?? SCREEN_MARGIN.x;
  const padY = root.padding ?? SCREEN_MARGIN.y;
  const left = Math.round(Math.max(safe.left, padX * s));
  const right = Math.round(Math.max(safe.right, padX * s));
  const top = Math.round(Math.max(safe.top, padY * s));
  const bottom = Math.round(Math.max(safe.bottom, padY * s));
  const content: Rect = {
    x: viewport.x + left,
    y: viewport.y + top,
    w: Math.max(0, viewport.w - left - right),
    h: Math.max(0, viewport.h - top - bottom),
  };
  if (ctx.fills.length > 0 && fillResolver !== null) {
    // M13 (Q3b): a 1ª passada só mede onde as colunas `fill` caem (sem gravar a rolagem); a 2ª usa as alturas.
    const parents = new Map<UiNode, UiNode>();
    ctx.writeScroll = false;
    ctx.parents = parents;
    place(root, viewport.x, viewport.y, viewport.w, viewport.h, ctx, content);
    const first = { scale: s, fills: ctx.fills, parents, rects: ctx.rects, sizes: ctx.sizes };
    const heights = fillResolver(root, first, content);
    ctx = pass(heights, true, ctx);
    // Revisão (o custo): só a coluna e os pais dela são medidos de novo, sem descer aos filhos.
    for (const col of heights.keys()) {
      for (let n: UiNode | undefined = col; n !== undefined && n !== root; n = parents.get(n)) measure(n, ctx, false);
    }
  }
  place(root, viewport.x, viewport.y, viewport.w, viewport.h, ctx, content);
  return {
    rects: ctx.rects,
    focusable: ctx.focusable,
    viewport: { ...viewport },
    content,
    scale: s,
    fonts: ctx.fonts,
    order: ctx.order,
    texts: ctx.texts,
    byId: ctx.byId,
    values: ctx.values,
    clips: ctx.clips,
    scrolls: ctx.scrolls,
    wraps: ctx.wraps,
  };
}

/** M13 (Q3b): o que o cálculo das colunas `fill` (`layout-fill.ts`) lê da 1ª passada (px reais). */
export interface FillPass {
  readonly scale: number;
  readonly fills: readonly StackNode[];
  readonly parents: ReadonlyMap<UiNode, UiNode>;
  readonly rects: ReadonlyMap<UiNode, Rect>;
  readonly sizes: ReadonlyMap<UiNode, { readonly w: number; readonly h: number }>;
}

export type FillResolver = (root: UiNode, pass: FillPass, content: Rect) => ReadonlyMap<UiNode, number>;

/**
 * M13 (Q3b): o cálculo das colunas `fill` mora em `layout-fill.ts` e é ligado pelas telas que as usam (as de abas, a
 * Oficina: `enableLayoutFill`), fora do pedaço do menu da web. Sem ele, a coluna fica no `height`.
 */
let fillResolver: FillResolver | null = null;

export function setFillResolver(resolver: FillResolver | null): void {
  fillResolver = resolver;
}
