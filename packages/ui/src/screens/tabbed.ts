import { enableLayoutFill } from '../layout-fill.ts';
import { layoutTree, type LayoutOptions } from '../layout.ts';
import type { StringKey } from '../strings.pt-BR.ts';
import type { TextParams } from '../text.ts';
import { COLORS } from '../tokens.ts';
import type { ButtonVariant, UiNode } from '../tree.ts';
import { TABBED_ROW_PREFIX, TABBED_TAB_PREFIX } from './tabbed-ids.ts';

/**
 * M2 (fases 4e e 4f): o esqueleto das telas de abas com linhas (Partida personalizada, Ajustes): o título, uma linha
 * de resumo (ou o aviso, que toma o lugar dela), as abas em botões compactos (`tab:<i>`; também LB/RB e Q/E), as
 * linhas da aba numa coluna com rolagem e a fileira de botões no canto de baixo à direita. Cada linha é:
 * - `option`: linha de opção ("RÓTULO ◀ valor ▶"; ação `row:<id>`);
 * - `value`: o rótulo e um valor só para ler, sem setas (um botão remapeável; confirmar abre a captura);
 * - `action`: botão de largura inteira (ação `row:<id>`), com o rótulo literal ou pela tabela;
 * - `text`: uma linha de texto (`Sobre`, avisos), sem foco.
 */
// M9 (fase 0): os prefixos moram em `tabbed-ids.ts` (o menu da web usa só eles).
export { TABBED_ROW_PREFIX, TABBED_TAB_PREFIX };

export type TabbedRow =
  | {
      readonly kind: 'option';
      readonly id: string;
      readonly labelKey: StringKey;
      /** M9 (fase 3): os parâmetros do rótulo (as linhas de cada time do Sandbox: "Verde: vida"). */
      readonly labelParams?: TextParams;
      readonly value: string;
      /** M2 (fase 6c): quadradinho da cor (RGB) antes do valor (as cores do Meu Bobo). */
      readonly swatch?: number;
      /** M9 (fase 3): a área do valor (px de referência) mais larga que a da tela (o nome do time, de 16 letras). */
      readonly valueWidth?: number;
    }
  | { readonly kind: 'value'; readonly id: string; readonly labelKey: StringKey; readonly value: string }
  | {
      readonly kind: 'action';
      readonly id: string;
      readonly label: { readonly key: StringKey } | { readonly literal: string };
      readonly variant?: ButtonVariant;
    }
  | { readonly kind: 'text'; readonly id: string; readonly text: string; readonly dim?: boolean };

export interface TabbedButton {
  readonly id: string;
  readonly labelKey: StringKey;
  readonly variant: ButtonVariant;
  readonly autofocus?: boolean;
  /**
   * R37: "cima" vai à última linha da aba (rolando até ela), não à de baixo à vista: o Começar da Personalizada, que fica
   * embaixo da ficha à direita, fora da faixa das linhas.
   */
  readonly upToLastRow?: boolean;
}

export interface TabbedState {
  readonly titleKey: StringKey;
  readonly tabs: readonly StringKey[];
  readonly tab: number;
  readonly rows: readonly TabbedRow[];
  /** A linha embaixo do título; `''` = nenhuma. */
  readonly summary: string;
  /** Aviso de uma linha, em âmbar, no lugar do resumo; `''` = nenhum. */
  readonly note: string;
  /**
   * Refino R3c (#79): a linha de ajuda embaixo das linhas (o que a linha com o foco faz). Sem o campo, a tela não
   * reserva a linha; com `''`, reserva (a coluna não pula quando o foco passa por uma linha sem frase).
   */
  readonly help?: string;
  readonly buttons: readonly TabbedButton[];
  /**
   * M2 (fase 6c): painel à direita por cima da cena (o Meu Bobo: o bobo fica à esquerda), sem o fundo cheio, com as
   * linhas e a área do valor nas larguras de `TABBED_LAYOUT`.
   */
  readonly panel?: boolean;
}

/** Medidas (px de referência): a coluna das linhas e a altura da janela dela. */
export const TABBED_LAYOUT = {
  rowsWidth: 800,
  rowsHeight: 348,
  /**
   * M13 (Q3b): a janela usa a altura que sobra na tela (`StackNode.fill`), até este teto (8 linhas): no 1280×720 desce
   * até acima dos botões do canto (ou até o pé da tela, quando eles não cruzam as linhas); no 640×360, encolhe.
   */
  rowsMaxHeight: 560,
  /** M2 (fase 6c): no painel à direita (o Meu Bobo), as linhas e a área do valor. */
  panelRowsWidth: 640,
  panelValueWidth: 300,
} as const;

function rowNode(row: TabbedRow, width: number, valueWidth: number | null): UiNode {
  switch (row.kind) {
    case 'option':
    case 'value':
      return {
        kind: 'button',
        id: `${TABBED_ROW_PREFIX}${row.id}`,
        text:
          row.kind === 'option' && row.labelParams !== undefined
            ? { key: row.labelKey, params: row.labelParams }
            : { key: row.labelKey },
        action: `${TABBED_ROW_PREFIX}${row.id}`,
        value: { literal: row.value },
        ...(row.kind === 'value' ? { valueOnly: true } : {}),
        ...(row.kind === 'option' && row.swatch !== undefined ? { swatch: row.swatch } : {}),
        variant: 'secondary',
        width,
        ...(row.kind === 'option' && row.valueWidth !== undefined
          ? { valueWidth: row.valueWidth }
          : valueWidth !== null
            ? { valueWidth }
            : {}),
      };
    case 'action':
      return {
        kind: 'button',
        id: `${TABBED_ROW_PREFIX}${row.id}`,
        text: row.label,
        action: `${TABBED_ROW_PREFIX}${row.id}`,
        variant: row.variant ?? 'secondary',
        width,
      };
    case 'text':
      return {
        kind: 'text',
        id: `text:${row.id}`,
        text: { literal: row.text },
        style: 'body',
        color: row.dim ? COLORS.textoBaixo : COLORS.texto,
      };
  }
}

// M13 (Q3b): as linhas usam a altura que sobra (`fill`): o cálculo liga uma vez, quando o pedaço destas telas carrega.
enableLayoutFill();

/** R37: o passo com que o Tamanho da interface desce até a fileira de abas caber (`tabbedUserScale`). */
const TABS_FIT_STEP = 0.05;

/**
 * R37: o Tamanho da interface que a fileira de abas aguenta nesta tela: o pedido (`userScale`) ou o maior abaixo dele,
 * de 0,05 em 0,05, em que as abas e a fileira de botões do canto (`buttons`, os rótulos) cabem inteiras na área útil
 * (com as 7 abas dos Ajustes, o ×1,3 passava da tela e o "SOBRE" virava "SC"; na Personalizada, o Voltar saía pela
 * esquerda). Nunca abaixo de 1 (no ×1 elas cabem em todo alvo; o celular de 640×360 foi o molde) nem acima do pedido.
 * Mede as fileiras como o `buildTabbed` as monta (a mesma fonte, o piso do texto e a safe area).
 */
export function tabbedUserScale(
  tabs: readonly StringKey[],
  width: number,
  height: number,
  userScale: number,
  options: LayoutOptions,
  buttons: readonly StringKey[] = [],
): number {
  const button = (id: string, key: StringKey, extra: Partial<UiNode>): UiNode =>
    ({ kind: 'button', id, text: { key }, action: id, variant: 'secondary', ...extra }) as UiNode;
  const rows: UiNode = {
    kind: 'box',
    children: [
      {
        kind: 'row',
        id: 'tabs',
        anchor: 'topLeft',
        gap: 6,
        children: tabs.map((key, i) => button(`${TABBED_TAB_PREFIX}${i}`, key, { variant: 'tab', compact: true })),
      },
      {
        kind: 'row',
        id: 'buttons',
        anchor: 'bottomRight',
        gap: 14,
        children: buttons.map((k, i) => button(`b${i}`, k, {})),
      },
    ],
  };
  const viewport = { x: 0, y: 0, w: width, h: height };
  let s = userScale;
  for (;;) {
    const l = layoutTree(rows, viewport, s, options);
    const t = l.rects.get(l.byId.get('tabs')!)!;
    const b = l.rects.get(l.byId.get('buttons')!)!;
    const fits = t.x + t.w <= l.content.x + l.content.w + 0.5 && b.x >= l.content.x - 0.5;
    if (fits || s - TABS_FIT_STEP < 1 - 1e-9) return s;
    s = Math.round((s - TABS_FIT_STEP) * 100) / 100;
  }
}

export function buildTabbed(state: TabbedState): UiNode {
  // M2 (fase 5b): de qualquer aba, "baixo" vai para a primeira linha (a fileira de abas pode passar da largura das
  // linhas, e a aba da ponta cairia nos botões do canto). M13 (Q3b): a volta do fim ao começo: "cima" nas abas vai ao
  // último botão do canto (o Voltar dos Ajustes, o Começar da Personalizada) e "baixo" nos botões, à aba escolhida.
  const first = state.rows.find((r) => r.kind !== 'text');
  let lastRow: TabbedRow | undefined;
  for (const r of state.rows) if (r.kind !== 'text') lastRow = r;
  const last = state.buttons[state.buttons.length - 1];
  const tabOverride = {
    ...(first ? { down: `${TABBED_ROW_PREFIX}${first.id}` } : {}),
    ...(last ? { up: last.id } : {}),
  };
  const tabs: UiNode[] = state.tabs.map((key, i) => ({
    kind: 'button',
    id: `${TABBED_TAB_PREFIX}${i}`,
    text: { key },
    action: `${TABBED_TAB_PREFIX}${i}`,
    variant: 'tab',
    compact: true,
    selected: i === state.tab,
    focusOverride: tabOverride,
  }));
  const line = state.note !== '' ? state.note : state.summary;
  const panel = state.panel === true;
  const width = panel ? TABBED_LAYOUT.panelRowsWidth : TABBED_LAYOUT.rowsWidth;
  const main: UiNode = {
    kind: 'column',
    id: 'main',
    anchor: 'topLeft',
    children: [
      { kind: 'text', id: 'heading', text: { key: state.titleKey }, style: 'heading', color: COLORS.texto },
      { kind: 'box', height: 4 },
      // O resumo embaixo do título; o aviso toma o lugar dele enquanto vale.
      {
        kind: 'text',
        id: state.note !== '' ? 'note' : 'summary',
        text: { literal: line },
        style: 'caption',
        color: state.note !== '' ? COLORS.acao : COLORS.textoBaixo,
      },
      { kind: 'box', height: 10 },
      // Refino R3c: folga 8 → 6 (com o `padX` menor), para as 7 abas dos Ajustes caberem no celular de 640×360.
      { kind: 'row', id: 'tabs', gap: 6, children: tabs },
      { kind: 'box', height: 16 },
      {
        kind: 'column',
        id: 'rows',
        scroll: true,
        gap: 12,
        width,
        height: TABBED_LAYOUT.rowsHeight,
        fill: TABBED_LAYOUT.rowsMaxHeight,
        children: state.rows.map((r) => {
          const node = rowNode(r, width, panel ? TABBED_LAYOUT.panelValueWidth : null);
          // M13 (Q3b): da 1ª linha, "cima" volta à aba escolhida (não à aba que estiver mais perto do meio das linhas).
          return r === first && node.kind === 'button' && state.tabs.length > 0
            ? { ...node, focusOverride: { up: `${TABBED_TAB_PREFIX}${state.tab}` } }
            : node;
        }),
      },
      ...(state.help !== undefined
        ? ([
            { kind: 'box', height: 14 },
            { kind: 'text', id: 'help', text: { literal: state.help }, style: 'caption', color: COLORS.texto },
          ] as const)
        : []),
    ],
  };
  return {
    kind: 'box',
    id: 'root',
    ...(panel ? {} : { color: COLORS.bunker }),
    children: [
      // No painel, a coluna vai num cartão à direita (o fundo da HUD) e a cena aparece em volta.
      panel
        ? { kind: 'box', id: 'panel', anchor: 'topRight', color: COLORS.hudFundo, padding: 20, children: [main] }
        : main,
      {
        kind: 'row',
        id: 'buttons',
        anchor: 'bottomRight',
        gap: 14,
        children: state.buttons.map((b) => ({
          kind: 'button',
          id: b.id,
          text: { key: b.labelKey },
          action: b.id,
          variant: b.variant,
          ...(b.autofocus ? { autofocus: true } : {}),
          // M13 (Q3b): "cima" entra nas linhas pela de baixo à vista (não pula para uma aba alinhada lá em cima).
          focusOverride: {
            up: b.upToLastRow === true && lastRow !== undefined ? `${TABBED_ROW_PREFIX}${lastRow.id}` : 'rows',
            ...(state.tabs.length > 0 ? { down: `${TABBED_TAB_PREFIX}${state.tab}` } : {}),
          },
        })),
      },
    ],
  };
}
