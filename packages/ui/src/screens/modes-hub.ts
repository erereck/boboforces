import { measureText, textBoxHeight, type UiFonts } from '../font.ts';
import type { LayoutOptions } from '../layout.ts';
import { COLORS, rgba, SCREEN_MARGIN, TYPE, uiScale, type FontRole } from '../tokens.ts';
import type { Screen, TextContent, UiNode } from '../tree.ts';

/**
 * M13 (frente C, ARCHITECTURE §24.3): o hub de Modos (mockup `p02`): a vitrine no alto com o card em foco (a miniatura a
 * 2×, a categoria com o ícone, o nome grande, a frase e os chips) e as fileiras de cards com miniatura por categoria
 * numa coluna com rolagem. Cada card é um botão do tamanho dele (o foco contorna o card inteiro e a faixa do nome fica
 * âmbar), com a miniatura (`SpriteNode`, `mode:<id>`) por cima da parte de cima e a faixinha da cor da categoria. A
 * fileira que não cabe numa linha quebra em outra (toque e mouse alcançam tudo sem rolar de lado). As medidas saem do
 * alvo (`hubMetrics`): o piso de texto de 13 px do 640×360 põe 5 cards por fileira, e não 6, para "Todos contra todos"
 * caber; a vitrine encolhe quando a altura aperta (o toque com alvos de 44 px, a UI maior).
 *
 * A vitrine é uma árvore à parte (`modesHubShowcaseTree`), desenhada por cima da reserva que o hub deixa para ela: o
 * fluxo anima só ela quando o foco troca de card (`ui/src/motion.ts`).
 */

/** Ação de um card: `hub:<id da entrada>`. */
export const HUB_CARD_PREFIX = 'hub:';
export const HUB_ACTION = { back: 'back' } as const;

/** As cores das categorias (só na faixinha do card e no ícone; o resto da tela fica no tema). */
export const HUB_CATEGORY_COLORS: Readonly<Record<string, number>> = {
  continue: COLORS.texto,
  classics: COLORS.acao,
  party: rgba(0xa66bff),
  survival: rgba(0x3ddc97),
  create: rgba(0x2e8bff),
  ready: rgba(0xff7a1a),
};

/** Medidas do hub em px de referência (1280×720). */
export const HUB = {
  headerH: 48,
  gapHeader: 4,
  barW: 120,
  barH: 6,
  gapBar: 12,
  gapShowcase: 14,
  /** A miniatura da vitrine: 2× a de 168×84; 1,5× quando a altura aperta. */
  showcase: 168,
  showcaseCompact: 126,
  showcaseGap: 24,
  frame: 3,
  cardGap: 14,
  lineGap: 12,
  labelGap: 8,
  cardMinW: 180,
  maxPerRow: 7,
  cardPad: 8,
  /** A borda do botão que a miniatura deixa à vista. */
  inset: 2,
  stripe: 4,
  nameSize: 22,
  labelSize: 20,
  iconSize: 20,
  chipSize: 20,
  chipPad: 6,
  chipGap: 8,
  keySize: 18,
  titleSize: 64,
  titleMin: 36,
  lineSize: 26,
} as const;

/** O tamanho da UI do quadro (o `UiFrame` do `game` serve). */
export interface HubViewport {
  readonly width: number;
  readonly height: number;
  readonly userScale: number;
  readonly options: LayoutOptions;
}

/** O alvo em px de referência: a área útil, o piso de texto e o alvo mínimo (toque), e as fontes para medir. */
export interface HubFrame {
  readonly contentW: number;
  readonly contentH: number;
  readonly minText: number;
  readonly minTarget: number;
  readonly fonts: UiFonts | null;
}

/** A área útil como o `layoutTree` a monta (margem da tela ou safe area, a maior), em px de referência. */
export function hubFrame(v: HubViewport): HubFrame {
  const s = uiScale(v.width, v.height, v.userScale);
  const safe = v.options.safeArea ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const left = Math.round(Math.max(safe.left, SCREEN_MARGIN.x * s));
  const right = Math.round(Math.max(safe.right, SCREEN_MARGIN.x * s));
  const top = Math.round(Math.max(safe.top, SCREEN_MARGIN.y * s));
  const bottom = Math.round(Math.max(safe.bottom, SCREEN_MARGIN.y * s));
  // Para baixo, 1 px de folga: o layout arredonda cada retângulo ao pixel.
  return {
    contentW: Math.floor((v.width - left - right) / s) - 1,
    contentH: Math.floor((v.height - top - bottom) / s) - 1,
    minText: (v.options.minTextPx ?? 0) / s,
    minTarget: (v.options.minTarget ?? 0) / s,
    fonts: v.options.fonts ?? null,
  };
}

/** Largura do texto em px de referência, no tamanho que o layout vai usar (o piso vale); sem fonte, a estimativa dele. */
export function hubTextWidth(f: HubFrame, role: FontRole, text: string, size: number, tracking = 0): number {
  const px = Math.max(size, f.minText);
  const font = f.fonts?.[role];
  return font ? measureText(font, text, px, tracking) : text.length * px * (0.5 + tracking);
}

/** Altura da caixa do texto (topo das maiúsculas → descendentes), em px de referência. */
export function hubTextHeight(f: HubFrame, role: FontRole, size: number): number {
  const px = Math.max(size, f.minText);
  const font = f.fonts?.[role];
  return font ? textBoxHeight(font, px) : px * 0.9;
}

/** O texto que cabe em `maxW`: inteiro, ou cortado com "…" (o nome longo de um favorito). */
export function fitLine(
  f: HubFrame,
  role: FontRole,
  text: string,
  size: number,
  tracking: number,
  maxW: number,
): string {
  if (hubTextWidth(f, role, text, size, tracking) <= maxW) return text;
  let cut = text.length;
  while (cut > 1) {
    cut--;
    const shorter = `${text.slice(0, cut).trimEnd()}…`;
    if (hubTextWidth(f, role, shorter, size, tracking) <= maxW) return shorter;
  }
  return '…';
}

/** O tamanho (de `size` a `min`) em que o texto cabe em `maxW`; `min` se nem assim (quem chama corta). */
export function fitSize(
  f: HubFrame,
  role: FontRole,
  text: string,
  size: number,
  min: number,
  tracking: number,
  maxW: number,
): number {
  const w = hubTextWidth(f, role, text, size, tracking);
  if (w <= maxW) return size;
  return Math.max(min, Math.floor((size * maxW) / w));
}

/** As medidas do hub no alvo. */
export interface HubMetrics extends HubFrame {
  readonly headerH: number;
  readonly perRow: number;
  readonly cardW: number;
  readonly thumbH: number;
  readonly bandH: number;
  readonly labelH: number;
  /** A miniatura da vitrine (sem a moldura). */
  readonly showcaseW: number;
  readonly showcaseH: number;
  /** A vitrine apertada: o título menor e sem a frase. */
  readonly compact: boolean;
  /** A janela das fileiras. */
  readonly rowsH: number;
}

/** O topo fixo (cabeçalho e barra) acima da vitrine. */
function topOf(m: { readonly headerH: number }): number {
  return m.headerH + HUB.gapHeader + HUB.barH + HUB.gapBar;
}

/**
 * As medidas no alvo: quantos cards por fileira (o nome mais largo de `names` cabe no card, no piso de texto do alvo;
 * os cards esticam até a borda), o tamanho deles e da vitrine, e a altura da janela das fileiras (pelo menos uma
 * fileira inteira e um pedaço da próxima, senão a vitrine encolhe).
 */
export function hubMetrics(v: HubViewport, names: readonly string[]): HubMetrics {
  const f = hubFrame(v);
  let widest = 0;
  for (const n of names) widest = Math.max(widest, hubTextWidth(f, 'hud', n, HUB.nameSize));
  const need = Math.max(HUB.cardMinW, Math.ceil(widest + 2 * HUB.cardPad), f.minTarget);
  const perRow = Math.max(1, Math.min(HUB.maxPerRow, Math.floor((f.contentW + HUB.cardGap) / (need + HUB.cardGap))));
  const cardW = Math.floor((f.contentW - (perRow - 1) * HUB.cardGap) / perRow);
  const thumbH = Math.round(cardW / 2);
  const bandH = Math.ceil(hubTextHeight(f, 'hud', HUB.nameSize) + 12);
  const labelH = Math.ceil(Math.max(HUB.iconSize, hubTextHeight(f, 'hud', HUB.labelSize)));
  const headerH = Math.ceil(Math.max(HUB.headerH, f.minTarget));
  const cardH = thumbH + bandH;
  const block = labelH + HUB.labelGap + cardH;
  const rowsFor = (showcase: number): number =>
    f.contentH - topOf({ headerH }) - showcase - 2 * HUB.frame - HUB.gapShowcase;
  // A janela mostra a 1ª fileira inteira e um terço da próxima (o pedaço avisa que a lista continua).
  const compact = rowsFor(HUB.showcase) < block + HUB.lineGap + cardH / 3;
  const showcaseH = compact ? HUB.showcaseCompact : HUB.showcase;
  return {
    ...f,
    headerH,
    perRow,
    cardW,
    thumbH,
    bandH,
    labelH,
    showcaseW: showcaseH * 2,
    showcaseH,
    compact,
    rowsH: Math.max(block, Math.floor(rowsFor(showcaseH))),
  };
}

/** Um card na fileira. */
export interface HubCardView {
  /** O id da entrada (a ação é `hub:<id>`). */
  readonly id: string;
  readonly name: string;
  /** A miniatura (`mode:<id>` ou `map:<id>`). */
  readonly sprite: string;
  readonly color: number;
  /** A etiqueta no canto da miniatura ("Só no PC"). */
  readonly badge?: string;
}

/** Uma fileira (uma categoria). */
export interface HubSectionView {
  readonly id: string;
  readonly label: string;
  /** O ícone (`icon:<categoria>`). */
  readonly icon: string;
  readonly color: number;
  readonly cards: readonly HubCardView[];
}

/** A vitrine (o card com o foco). */
export interface HubShowcaseView {
  readonly sprite: string;
  readonly label: string;
  readonly icon: string;
  readonly color: number;
  readonly name: string;
  readonly line: string;
  readonly chips: readonly string[];
}

/** Uma dica do controle ou do teclado ("A Escolher"): as teclas em plaquinhas e o rótulo. */
export interface HubHint {
  readonly keys: readonly string[];
  readonly label: string;
}

export interface ModesHubState {
  readonly sections: readonly HubSectionView[];
  /** A entrada com o foco (o card dela fica âmbar). */
  readonly focusedId: string | null;
  readonly showcase: HubShowcaseView | null;
  readonly hints: readonly HubHint[];
  readonly metrics: HubMetrics;
  /** O título da tela (padrão "Modos"; a sala do Online pode usar o dela). */
  readonly title?: TextContent;
  /** O texto do Voltar (padrão "Voltar"). */
  readonly backLabel?: TextContent;
}

/** As teclas e o rótulo de uma dica. */
export function hintNode(hint: HubHint, id: string): UiNode {
  const keys: UiNode[] = hint.keys.map((k, i) => ({
    kind: 'box',
    id: `${id}:key${i}`,
    color: COLORS.textoBaixo,
    padding: 3,
    children: [
      {
        kind: 'text',
        text: { literal: k },
        font: 'hud',
        size: HUB.keySize,
        tracking: 0.02,
        uppercase: true,
        color: COLORS.bunker,
      },
    ],
  }));
  return {
    kind: 'row',
    id,
    gap: 6,
    align: 'center',
    children: [
      ...keys,
      {
        kind: 'text',
        text: { literal: hint.label },
        font: 'hud',
        size: HUB.labelSize,
        tracking: 0.1,
        uppercase: true,
        color: COLORS.textoBaixo,
      },
    ],
  };
}

function cardNode(card: HubCardView, m: HubMetrics, focused: boolean): UiNode {
  const id = HUB_CARD_PREFIX + card.id;
  const cardH = m.thumbH + m.bandH;
  const room = m.cardW - 2 * HUB.cardPad - HUB.stripe;
  const name = fitLine(m, 'hud', card.name, HUB.nameSize, 0, room);
  const children: UiNode[] = [
    // O botão é o card inteiro: o foco contorna tudo e a faixa do nome (a parte que a miniatura não cobre) fica âmbar.
    {
      kind: 'button',
      id,
      action: id,
      text: { literal: '' },
      variant: focused ? 'primary' : 'secondary',
      width: m.cardW,
      height: cardH,
    },
    {
      kind: 'sprite',
      id: `thumb:${card.id}`,
      sprite: card.sprite,
      x: HUB.inset,
      y: HUB.inset,
      width: m.cardW - 2 * HUB.inset,
      height: m.thumbH - HUB.inset,
    },
    {
      kind: 'box',
      anchor: 'bottomLeft',
      x: HUB.inset,
      y: -HUB.inset,
      width: HUB.stripe,
      height: m.bandH - 2 * HUB.inset,
      color: card.color,
    },
    {
      kind: 'box',
      id: `band:${card.id}`,
      anchor: 'bottomLeft',
      x: HUB.stripe,
      width: m.cardW - HUB.stripe,
      height: m.bandH,
      children: [
        {
          kind: 'text',
          id: `name:${card.id}`,
          anchor: 'center',
          text: { literal: name },
          font: 'hud',
          size: HUB.nameSize,
          tracking: 0,
          uppercase: false,
          color: focused ? COLORS.textoSobreAcao : COLORS.texto,
        },
      ],
    },
  ];
  if (card.badge !== undefined) {
    children.push({
      kind: 'box',
      id: `badge:${card.id}`,
      x: HUB.inset + 6,
      y: HUB.inset + 6,
      color: COLORS.hudFundo,
      padding: 4,
      children: [
        {
          kind: 'text',
          text: { literal: card.badge },
          font: 'hud',
          size: HUB.labelSize,
          tracking: 0.06,
          uppercase: true,
          color: COLORS.acao,
        },
      ],
    });
  }
  return { kind: 'box', id: `card:${card.id}`, width: m.cardW, height: cardH, children };
}

/** O rótulo da categoria com o ícone. */
export function categoryLabel(
  id: string,
  icon: string,
  label: string,
  color: number,
  iconSize: number = HUB.iconSize,
): UiNode {
  return {
    kind: 'row',
    id,
    gap: 8,
    align: 'center',
    children: [
      { kind: 'sprite', id: `${id}:icon`, sprite: icon, width: iconSize, height: iconSize },
      {
        kind: 'text',
        text: { literal: label },
        font: 'hud',
        size: HUB.labelSize,
        tracking: 0.14,
        uppercase: true,
        color,
      },
    ],
  };
}

/** As fileiras: cada categoria abre com o rótulo e a 1ª linha juntos (a rolagem mostra os dois); as outras linhas à parte. */
function sectionNodes(state: ModesHubState): UiNode[] {
  const m = state.metrics;
  const out: UiNode[] = [];
  for (const sec of state.sections) {
    if (sec.cards.length === 0) continue;
    const lines: UiNode[] = [];
    for (let i = 0; i < sec.cards.length; i += m.perRow) {
      lines.push({
        kind: 'row',
        id: `line:${sec.id}:${i / m.perRow}`,
        gap: HUB.cardGap,
        children: sec.cards
          .slice(i, i + m.perRow)
          .map((c) => cardNode(c, m, state.focusedId !== null && c.id === state.focusedId)),
      });
    }
    out.push({
      kind: 'column',
      id: `cat:${sec.id}`,
      gap: HUB.labelGap,
      children: [categoryLabel(`label:${sec.id}`, sec.icon, sec.label, sec.color), lines[0]!],
    });
    out.push(...lines.slice(1));
  }
  return out;
}

/** O cabeçalho: o título à esquerda; as dicas e o Voltar à direita (o Voltar é o caminho do toque e do mouse). */
export function hubHeader(
  m: HubFrame & { readonly headerH: number },
  title: TextContent,
  hints: readonly HubHint[],
  back: UiNode | null,
): UiNode {
  return {
    kind: 'box',
    id: 'header',
    width: m.contentW,
    height: m.headerH,
    children: [
      {
        kind: 'text',
        id: 'heading',
        anchor: 'left',
        text: title,
        style: 'heading',
        color: COLORS.texto,
      },
      {
        kind: 'row',
        id: 'hints',
        anchor: 'right',
        gap: 18,
        align: 'center',
        children: [...hints.map((h, i) => hintNode(h, `hint${i}`)), ...(back !== null ? [back] : [])],
      },
    ],
  };
}

/** A árvore do hub (com a reserva da vitrine, que vem por cima em `modesHubShowcaseTree`). */
export function modesHubTree(state: ModesHubState): UiNode {
  const m = state.metrics;
  const back: UiNode = {
    kind: 'button',
    id: 'back',
    text: state.backLabel ?? { key: 'menu.back' },
    action: HUB_ACTION.back,
    variant: 'secondary',
    compact: true,
  };
  return {
    kind: 'box',
    id: 'root',
    color: COLORS.bunker,
    children: [
      {
        kind: 'column',
        id: 'hub',
        anchor: 'topLeft',
        children: [
          hubHeader(m, state.title ?? { key: 'modes.title' }, state.hints, back),
          { kind: 'box', height: HUB.gapHeader },
          { kind: 'box', id: 'headingBar', width: HUB.barW, height: HUB.barH, color: COLORS.acao, chamfer: true },
          { kind: 'box', height: HUB.gapBar },
          { kind: 'box', id: 'showcaseSlot', height: m.showcaseH + 2 * HUB.frame },
          { kind: 'box', height: HUB.gapShowcase },
          {
            kind: 'column',
            id: 'hubRows',
            scroll: true,
            gap: HUB.lineGap,
            width: m.contentW,
            height: m.rowsH,
            children: sectionNodes(state),
          },
        ],
      },
    ],
  };
}

/** A altura de um chip (o texto e a folga). */
function chipH(f: HubFrame): number {
  return hubTextHeight(f, 'hud', HUB.chipSize) + 2 * HUB.chipPad;
}

/**
 * A vitrine sozinha, no mesmo lugar da reserva do hub: a miniatura a 2× (ou 1,5×) na moldura, a categoria com o ícone,
 * o nome (encolhe até caber), a frase (cortada com "…" se precisar; some na vitrine apertada) e os chips que cabem.
 */
export function modesHubShowcaseTree(state: ModesHubState): UiNode {
  const m = state.metrics;
  const v = state.showcase;
  const children: UiNode[] = [{ kind: 'box', height: topOf(m) }];
  if (v !== null) {
    const textW = m.contentW - m.showcaseW - 2 * HUB.frame - HUB.showcaseGap;
    const titleSize = m.compact ? 44 : HUB.titleSize;
    const full = v.name.toUpperCase();
    const size = fitSize(m, 'display', full, titleSize, HUB.titleMin, TYPE.title.tracking, textW);
    // Revisão: no tamanho mínimo, o nome longo (um favorito) ainda é cortado com "…".
    const name = fitLine(m, 'display', full, size, TYPE.title.tracking, textW);
    const chips: UiNode[] = [];
    let used = 0;
    for (let i = 0; i < v.chips.length; i++) {
      const text = v.chips[i]!.toUpperCase();
      const w = hubTextWidth(m, 'hud', text, HUB.chipSize, 0.06) + 2 * HUB.chipPad;
      if (used + w > textW) break;
      used += w + HUB.chipGap;
      chips.push({
        kind: 'box',
        id: `chip${i}`,
        color: COLORS.chapaAlta,
        padding: HUB.chipPad,
        children: [
          {
            kind: 'text',
            text: { literal: text },
            font: 'hud',
            size: HUB.chipSize,
            tracking: 0.06,
            uppercase: false,
            color: COLORS.texto,
          },
        ],
      });
    }
    // A frase só entra se a coluna (rótulo, nome, frase e chips) couber na altura da miniatura.
    const labelH = Math.max(HUB.iconSize + 4, hubTextHeight(m, 'hud', HUB.labelSize));
    const nameH = hubTextHeight(m, 'display', size);
    const lineH = hubTextHeight(m, 'hud', HUB.lineSize);
    const box = m.showcaseH + 2 * HUB.frame;
    const withLine = labelH + 4 + nameH + 6 + lineH + 8 + chipH(m) <= box;
    const info: UiNode[] = [
      categoryLabel('showcaseLabel', v.icon, v.label, v.color, HUB.iconSize + 4),
      {
        kind: 'text',
        id: 'showcaseName',
        text: { literal: name },
        font: 'display',
        size,
        tracking: TYPE.title.tracking,
        uppercase: false,
        color: COLORS.texto,
      },
    ];
    if (withLine) {
      info.push({
        kind: 'text',
        id: 'showcaseLine',
        text: { literal: fitLine(m, 'hud', v.line, HUB.lineSize, 0, textW) },
        font: 'hud',
        size: HUB.lineSize,
        tracking: 0,
        uppercase: false,
        color: COLORS.textoBaixo,
      });
    }
    info.push({ kind: 'box', height: 2 }, { kind: 'row', id: 'chips', gap: HUB.chipGap, children: chips });
    children.push({
      kind: 'row',
      id: 'showcase',
      gap: HUB.showcaseGap,
      children: [
        {
          kind: 'box',
          id: 'showcaseFrame',
          color: COLORS.linha,
          chamfer: true,
          padding: HUB.frame,
          children: [
            { kind: 'sprite', id: 'showcaseThumb', sprite: v.sprite, width: m.showcaseW, height: m.showcaseH },
          ],
        },
        { kind: 'column', id: 'showcaseInfo', gap: 4, width: textW, children: info },
      ],
    });
  }
  return { kind: 'box', id: 'showcaseRoot', children: [{ kind: 'column', anchor: 'topLeft', children }] };
}

export const modesHubScreen: Screen<ModesHubState> = { id: 'modesHub', build: modesHubTree };
export const modesHubShowcaseScreen: Screen<ModesHubState> = { id: 'modesHubShowcase', build: modesHubShowcaseTree };
