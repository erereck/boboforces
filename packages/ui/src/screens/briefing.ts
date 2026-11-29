import type { StringKey } from '../strings.pt-BR.ts';
import { t } from '../text.ts';
import { BUTTON, BUTTON_COMPACT, COLORS, TYPE } from '../tokens.ts';
import type { Screen, TextContent, UiNode } from '../tree.ts';
import {
  categoryLabel,
  fitLine,
  fitSize,
  HUB,
  hubFrame,
  hubTextHeight,
  hubTextWidth,
  hintNode,
  type HubFrame,
  type HubHint,
  type HubViewport,
} from './modes-hub.ts';

/**
 * M13 (frente C, ARCHITECTURE §24.3): o briefing (mockup `p03`), o card do hub que cresce: a categoria, o nome e a frase
 * no alto; à esquerda a imagem do mapa escolhido a 3× (`map:<id>`) e a tira dos mapas do modo; à direita as linhas que
 * valem para ele (Mapa, Nível, Bots, Duração; a Partida Rápida generalizada); embaixo VOLTAR · PERSONALIZAR · ASSISTIR ·
 * COMEÇAR, com o foco no COMEÇAR. O resumo e a ajuda da linha com o foco ficam embaixo das linhas (ou da tira, quando os
 * alvos de toque de 44 px tomam a altura).
 */

export const BRIEF_ACTION = {
  back: 'brief:back',
  custom: 'brief:custom',
  watch: 'brief:watch',
  start: 'brief:start',
} as const;
/** Ação de uma linha: `brief:row:<linha>`. */
export const BRIEF_ROW_PREFIX = 'brief:row:';

/** Medidas do briefing em px de referência (1280×720). */
export const BRIEF = {
  /** A imagem do mapa: 3× a miniatura de 168×84. */
  imageW: 504,
  imageH: 252,
  imageMinH: 84,
  frame: 3,
  columnGap: 32,
  gapHeader: 16,
  gapButtons: 16,
  rowH: 60,
  rowGap: 10,
  valueWidth: 300,
  stripMaxW: 96,
  stripGap: 6,
  captionSize: 22,
  buttonGap: 14,
} as const;

/** Os rótulos das linhas e dos botões de baixo (as medidas reservam o mais largo). */
const ROW_KEYS: readonly StringKey[] = ['quick.map', 'quick.level', 'quick.size', 'quick.minutes'];
const BUTTON_KEYS: readonly StringKey[] = ['menu.back', 'brief.custom', 'brief.watch', 'quick.start'];

export interface BriefingRowView {
  /** A linha (`map`, `level`, `size`, `minutes`): a ação é `brief:row:<id>`. */
  readonly id: string;
  readonly label: TextContent;
  readonly value: string;
  /** Só para ler (sem setas): o modo de um mapa só. */
  readonly fixed?: boolean;
}

export interface BriefingState {
  /** A categoria (rótulo, ícone `icon:<categoria>` e cor), o nome e a frase. */
  readonly label: string;
  readonly icon: string;
  readonly color: number;
  readonly name: string;
  readonly line: string;
  /** A imagem grande (`map:<id>`) e as miniaturas da tira, com a escolhida. */
  readonly image: string;
  readonly strip: readonly string[];
  readonly stripIndex: number;
  readonly caption: string;
  readonly rows: readonly BriefingRowView[];
  /** O resumo da partida e a ajuda da linha com o foco. */
  readonly summary: string;
  readonly help: string;
  /** O ASSISTIR (o Aquário daquela partida; o Bobo Training não tem). */
  readonly watch: boolean;
  /** O PERSONALIZAR (o Bobo Training não tem: a Personalizada o levaria para os recentes). */
  readonly custom: boolean;
  readonly hints: readonly HubHint[];
  readonly metrics: BriefingMetrics;
  /** M13 (E): o texto do COMEÇAR (a sala do Online: "Usar na sala"; padrão "Começar"). */
  readonly startLabel?: TextContent;
}

export interface BriefingMetrics extends HubFrame {
  readonly labelH: number;
  readonly nameH: number;
  readonly lineH: number;
  readonly captionH: number;
  readonly imageW: number;
  readonly imageH: number;
  readonly stripW: number;
  readonly stripH: number;
  readonly rowH: number;
  readonly buttonH: number;
  /** Os botões de baixo compactos (os normais não cabem na largura). */
  readonly compactButtons: boolean;
  readonly rightW: number;
  /** O resumo e a ajuda embaixo das linhas (senão, embaixo da tira). */
  readonly infoRight: boolean;
}

/** As medidas no alvo para `rows` linhas e `maps` mapas na tira. */
export function briefingMetrics(v: HubViewport, rows: number, maps: number): BriefingMetrics {
  const f = hubFrame(v);
  // Revisão: a linha da categoria tem a altura das dicas do canto (o nome longo passava por baixo delas).
  const hintsH = Math.max(hubTextHeight(f, 'hud', HUB.keySize) + 6, hubTextHeight(f, 'hud', HUB.labelSize));
  const labelH = Math.ceil(Math.max(HUB.iconSize + 4, hubTextHeight(f, 'hud', HUB.labelSize), hintsH) + 2);
  const nameH = hubTextHeight(f, 'display', HUB.titleSize);
  const lineH = hubTextHeight(f, 'hud', HUB.lineSize);
  const captionH = hubTextHeight(f, 'hud', BRIEF.captionSize);
  const rowH = Math.max(BRIEF.rowH, f.minTarget);
  // Os 4 botões de baixo cabem na largura? Senão, os compactos (a UI maior, ×1,3, deixa 857 de referência).
  const buttonW = (key: StringKey, compact: boolean): number => {
    const st = compact ? TYPE.buttonCompact : TYPE.button;
    const w = hubTextWidth(f, st.font, t(key).toUpperCase(), st.size, st.tracking);
    return compact ? Math.ceil(w + 2 * BUTTON_COMPACT.padX) : Math.max(BUTTON.minWidth, Math.ceil(w + 2 * BUTTON.padX));
  };
  const buttonsW = (compact: boolean): number =>
    BUTTON_KEYS.reduce((sum, k) => sum + Math.max(f.minTarget, buttonW(k, compact)), 0) +
    (BUTTON_KEYS.length - 1) * BRIEF.buttonGap;
  const compactButtons = buttonsW(false) > f.contentW;
  const buttonH = Math.max(compactButtons ? BUTTON_COMPACT.height : BRIEF.rowH, f.minTarget);
  // A coluna das linhas precisa do rótulo mais largo, da folga e da área do valor (a imagem encolhe se faltar).
  let label = 0;
  for (const key of ROW_KEYS) {
    label = Math.max(label, hubTextWidth(f, 'display', t(key).toUpperCase(), TYPE.button.size, TYPE.button.tracking));
  }
  const rightNeed = Math.ceil(label + 2 * BUTTON.padX + 16 + BRIEF.valueWidth + 2);
  const header = labelH + 4 + nameH + 4 + lineH;
  const avail = f.contentH - header - BRIEF.gapHeader - BRIEF.gapButtons - buttonH;
  const rowsH = rows * rowH + Math.max(0, rows - 1) * BRIEF.rowGap;
  const info = 2 * captionH + 6;
  const infoRight = rowsH + 12 + info <= avail;
  // A tira: no máximo 96 de largura por mapa, dividindo a largura da imagem.
  const stripFor = (imageW: number): number =>
    maps > 1 ? Math.min(BRIEF.stripMaxW, Math.floor((imageW - (maps - 1) * BRIEF.stripGap) / maps)) : 0;
  const leftExtra = (imageW: number): number =>
    (maps > 1 ? 8 + Math.round(stripFor(imageW) / 2) : 0) + 8 + captionH + (infoRight ? 0 : 8 + info);
  const maxImageW = f.contentW - 2 * BRIEF.frame - BRIEF.columnGap - rightNeed;
  let imageH: number = Math.min(BRIEF.imageH, Math.floor(maxImageW / 2));
  while (imageH > BRIEF.imageMinH && imageH + 2 * BRIEF.frame + leftExtra(imageH * 2) > avail) imageH -= 6;
  const imageW = imageH * 2;
  const stripW = stripFor(imageW);
  return {
    ...f,
    labelH,
    nameH,
    lineH,
    captionH,
    imageW,
    imageH,
    stripW,
    stripH: Math.round(stripW / 2),
    rowH,
    buttonH,
    compactButtons,
    rightW: Math.floor(f.contentW - imageW - 2 * BRIEF.frame - BRIEF.columnGap),
    infoRight,
  };
}

function captionNode(id: string, text: string, color: number): UiNode {
  return {
    kind: 'text',
    id,
    text: { literal: text },
    font: 'hud',
    size: BRIEF.captionSize,
    tracking: 0.02,
    uppercase: false,
    color,
  };
}

export function briefingTree(state: BriefingState): UiNode {
  const m = state.metrics;
  const full = state.name.toUpperCase();
  const nameSize = fitSize(m, 'display', full, HUB.titleSize, HUB.titleMin, TYPE.title.tracking, m.contentW);
  const name = fitLine(m, 'display', full, nameSize, TYPE.title.tracking, m.contentW);
  const leftW = m.imageW + 2 * BRIEF.frame;
  const infoW = m.infoRight ? m.rightW : leftW;
  const info: UiNode[] = [
    captionNode('summary', fitLine(m, 'hud', state.summary, BRIEF.captionSize, 0.02, infoW), COLORS.texto),
    captionNode('help', fitLine(m, 'hud', state.help, BRIEF.captionSize, 0.02, infoW), COLORS.textoBaixo),
  ];
  const strip: UiNode[] = state.strip.map((sprite, i) => ({
    kind: 'box',
    id: `strip${i}`,
    color: i === state.stripIndex ? COLORS.acao : COLORS.linha,
    padding: 2,
    children: [{ kind: 'sprite', sprite, width: m.stripW - 4, height: m.stripH - 4 }],
  }));
  const left: UiNode[] = [
    {
      kind: 'box',
      id: 'imageFrame',
      color: COLORS.linha,
      chamfer: true,
      padding: BRIEF.frame,
      children: [{ kind: 'sprite', id: 'image', sprite: state.image, width: m.imageW, height: m.imageH }],
    },
    ...(strip.length > 1 ? ([{ kind: 'row', id: 'strip', gap: BRIEF.stripGap, children: strip }] as UiNode[]) : []),
    captionNode('caption', fitLine(m, 'hud', state.caption, BRIEF.captionSize, 0.02, leftW), COLORS.textoBaixo),
    ...(m.infoRight ? [] : info),
  ];
  const rows: UiNode[] = state.rows.map((r, i) => ({
    kind: 'button',
    id: BRIEF_ROW_PREFIX + r.id,
    text: r.label,
    action: BRIEF_ROW_PREFIX + r.id,
    value: { literal: r.value },
    ...(r.fixed === true ? { valueOnly: true } : {}),
    variant: 'secondary',
    width: m.rightW,
    valueWidth: BRIEF.valueWidth,
    // M13 (Q3b): descer da última linha vai ao COMEÇAR (o botão da tela), não ao vizinho de baixo (o ASSISTIR).
    ...(i === state.rows.length - 1 ? { focusOverride: { down: BRIEF_ACTION.start } } : {}),
  }));
  const right: UiNode[] = [
    { kind: 'column', id: 'rows', gap: BRIEF.rowGap, children: rows },
    ...(m.infoRight ? ([{ kind: 'box', height: 4 }, ...info] as UiNode[]) : []),
  ];
  const button = (id: string, text: TextContent, primary = false): UiNode => ({
    kind: 'button',
    id,
    text,
    action: id,
    variant: primary ? 'primary' : 'secondary',
    ...(primary ? { autofocus: true } : {}),
    ...(m.compactButtons ? { compact: true } : {}),
  });
  return {
    kind: 'box',
    id: 'root',
    color: COLORS.bunker,
    children: [
      {
        kind: 'column',
        id: 'briefing',
        anchor: 'topLeft',
        gap: 4,
        children: [
          {
            kind: 'box',
            id: 'briefLabelRow',
            height: m.labelH,
            children: [
              {
                ...categoryLabel('briefLabel', state.icon, state.label, state.color, HUB.iconSize + 4),
                anchor: 'left',
              },
            ],
          },
          {
            kind: 'text',
            id: 'briefName',
            text: { literal: name },
            font: 'display',
            size: nameSize,
            tracking: TYPE.title.tracking,
            uppercase: false,
            color: COLORS.texto,
          },
          {
            kind: 'text',
            id: 'briefLine',
            text: { literal: fitLine(m, 'hud', state.line, HUB.lineSize, 0, m.contentW) },
            font: 'hud',
            size: HUB.lineSize,
            tracking: 0,
            uppercase: false,
            color: COLORS.textoBaixo,
          },
          { kind: 'box', height: BRIEF.gapHeader - 4 },
          {
            kind: 'row',
            id: 'body',
            gap: BRIEF.columnGap,
            children: [
              { kind: 'column', id: 'left', gap: 8, children: left },
              { kind: 'column', id: 'right', gap: 8, children: right },
            ],
          },
        ],
      },
      {
        kind: 'row',
        id: 'briefHints',
        anchor: 'topRight',
        gap: 18,
        align: 'center',
        children: state.hints.map((h, i) => hintNode(h, `briefHint${i}`)),
      },
      {
        kind: 'row',
        id: 'buttons',
        anchor: 'bottomRight',
        gap: BRIEF.buttonGap,
        children: [
          button(BRIEF_ACTION.back, { key: 'menu.back' }),
          ...(state.custom ? [button(BRIEF_ACTION.custom, { key: 'brief.custom' })] : []),
          ...(state.watch ? [button(BRIEF_ACTION.watch, { key: 'brief.watch' })] : []),
          button(BRIEF_ACTION.start, state.startLabel ?? { key: 'quick.start' }, true),
        ],
      },
    ],
  };
}

export const briefingScreen: Screen<BriefingState> = { id: 'briefing', build: briefingTree };
