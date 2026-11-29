import type { StringKey } from '../strings.pt-BR.ts';
import type { TextParams } from '../text.ts';
import { COLORS } from '../tokens.ts';
import type { Screen, UiNode } from '../tree.ts';
import { buildTabbed, TABBED_LAYOUT } from './tabbed.ts';
// M6 (fase 2): as ações moram em `editor-actions.ts` (o menu da web não leva a tela por causa delas).
import { CUSTOM_ACTION, CUSTOM_ROW_PREFIX, CUSTOM_SHARE_ROW, CUSTOM_TAB_PREFIX } from './editor-actions.ts';
export { CUSTOM_ACTION, CUSTOM_ROW_PREFIX, CUSTOM_SHARE_ROW, CUSTOM_TAB_PREFIX };

/**
 * M2 (fase 4e): Partida personalizada (gameplay.md §10.1 e §10.3; arte-ux.md §6.3), no esqueleto de abas com linhas
 * (`tabbed.ts`): as abas (Partida, Jogadores, Armas, Bots, Modificadores, Tela), as regras da aba em linhas de opção,
 * o resumo (ou o aviso de preset salvo) embaixo do título e, no canto, Voltar, Salvar preset e COMEÇAR (fixo, com o
 * foco). Os textos de valor vêm do `game`. M13 (Q3a): a ficha à direita das linhas (a miniatura e a frase do mapa; na
 * linha de um bot, o card dele) e a linha "Voltar ao padrão" no fim da aba.
 */

export interface CustomRowView {
  readonly id: string;
  readonly labelKey: StringKey;
  /** M9 (fase 3): os parâmetros do rótulo (o time das linhas do Sandbox) e o quadradinho da cor do time (RGB). */
  readonly labelParams?: TextParams;
  readonly swatch?: number;
  /** M9 (fase 3): a área do valor mais larga (o nome do time). */
  readonly valueWidth?: number;
  /** M9 (fase 3b): o valor só para ler (sem setas): o nome do time (o confirmar abre o teclado). */
  readonly valueOnly?: boolean;
  readonly value: string;
}

/** M13 (Q3a): a ficha à direita das linhas. */
export interface CustomSideCard {
  /** O rótulo de cima ("MAPA", "BOT"). */
  readonly label: string;
  /** A miniatura (`map:<id>`); ausente = só o texto. */
  readonly sprite?: string;
  readonly name: string;
  readonly lines: readonly string[];
  /** M13 (Q3a, revisão): a largura (px de referência; ausente = `CUSTOM_SIDE.width`): a tela apertada a estreita. */
  readonly width?: number;
}

export interface CustomMatchState {
  readonly tabs: readonly StringKey[];
  readonly tab: number;
  readonly rows: readonly CustomRowView[];
  /** O preset em uma linha ("Times · De boa · 4 contra 4 · Construto"). */
  readonly summary: string;
  /** Aviso de uma linha ("Salvo como Times De boa 4×4"); `''` = nenhum. */
  readonly note: string;
  /** Refino R4c (#79): o que a linha (ou a aba) com o foco faz, embaixo das linhas; ausente = sem a linha. */
  readonly help?: string;
  /** M5 (fase 4c): aberta pela sala do Online: o Começar vira "Usar na sala" (a partida volta para a sala). */
  readonly forRoom?: boolean;
  /** M8 (fase 1): a linha Compartilhar no fim da aba (código e link do preset; só na web). */
  readonly share?: boolean;
  /** M9 (fase 3): o Bobo Sandbox: o preset se chama Cenário ("Salvar Cenário"). */
  readonly scenario?: boolean;
  /** M13 (Q3a): a linha "Voltar ao padrão" no fim da aba (só quando a aba saiu do padrão). */
  readonly reset?: boolean;
  /** M13 (Q3a): a ficha à direita das linhas. */
  readonly side?: CustomSideCard;
  /** M13 (Q3a): editando uma partida salva (aberta pela Oficina): o Salvar grava por cima dela. */
  readonly overwrite?: boolean;
}

/** Medidas (px de referência): a coluna das linhas e a altura da janela dela. */
export const CUSTOM_LAYOUT = TABBED_LAYOUT;

/**
 * M13 (Q3a): a ficha (px de referência): cabe à direita das linhas de 800 na largura mínima de 1280 (64 + 800 + 24 +
 * 328 + 64); a miniatura de 168×84 a ~2×, a altura dela no máximo a da janela das linhas.
 */
export const CUSTOM_SIDE = { gap: 24, width: 328, imageHeight: 164 } as const;

/** O id da linha "Voltar ao padrão" (a ação é `row:reset`). */
export const CUSTOM_RESET_ROW_ID = 'reset';

/**
 * M9 (fase 3): a área do valor das linhas com o nome de um time (o nome e o seu time, com o quadradinho da cor): 15
 * letras largas não cabem nos 320 de sempre; o rótulo dessas linhas é curto ("Time Laranja", "Seu time").
 */
export const CUSTOM_NAME_VALUE_WIDTH = 480;

function sideNode(side: CustomSideCard): UiNode {
  const width = side.width ?? CUSTOM_SIDE.width;
  return {
    kind: 'column',
    id: 'side',
    width,
    gap: 6,
    children: [
      { kind: 'text', id: 'sideLabel', text: { literal: side.label }, style: 'label', color: COLORS.textoBaixo },
      ...(side.sprite !== undefined
        ? [
            {
              kind: 'sprite',
              id: 'sideImage',
              sprite: side.sprite,
              width,
              height: Math.round((width * CUSTOM_SIDE.imageHeight) / CUSTOM_SIDE.width),
            } as UiNode,
          ]
        : []),
      // O nome na fonte de leitura (o do bot vem como o jogador escreveu; a display só tem maiúsculas no atlas).
      {
        kind: 'text',
        id: 'sideName',
        text: { literal: side.name },
        style: 'heading',
        font: 'hud',
        // 24 letras do nome de um bot cabem nos 328.
        size: 28,
        uppercase: false,
        color: COLORS.texto,
      },
      ...side.lines.map(
        (line, i) =>
          ({
            kind: 'text',
            id: `sideLine${i}`,
            text: { literal: line },
            style: 'caption',
            color: COLORS.textoBaixo,
          }) as UiNode,
      ),
    ],
  };
}

/**
 * Põe a ficha ao lado da coluna das linhas (`rows`), sem mexer no esqueleto das telas de abas: a coluna e a ficha numa
 * linha, no mesmo lugar da coluna.
 */
function withSide(root: UiNode, side: CustomSideCard): UiNode {
  if (root.kind !== 'box' || root.children === undefined) return root;
  const wrap = (node: UiNode): UiNode => {
    if (node.kind !== 'column' || node.id !== 'main') return node;
    return {
      ...node,
      children: node.children.map((c) =>
        c.id === 'rows' ? { kind: 'row', id: 'rowsAndSide', gap: CUSTOM_SIDE.gap, children: [c, sideNode(side)] } : c,
      ),
    };
  };
  return { ...root, children: root.children.map(wrap) };
}

export const customMatchScreen: Screen<CustomMatchState> = {
  id: 'customMatch',
  build(state) {
    const root = buildTabbed({
      titleKey: 'custom.title',
      tabs: state.tabs,
      tab: state.tab,
      rows: [
        ...state.rows.map((r) => ({
          kind: 'option' as const,
          id: r.id,
          labelKey: r.labelKey,
          ...(r.labelParams !== undefined ? { labelParams: r.labelParams } : {}),
          ...(r.swatch !== undefined ? { swatch: r.swatch } : {}),
          ...(r.valueWidth !== undefined ? { valueWidth: r.valueWidth } : {}),
          ...(r.valueOnly === true ? { valueOnly: true } : {}),
          value: r.value,
        })),
        ...(state.reset === true
          ? [{ kind: 'action' as const, id: CUSTOM_RESET_ROW_ID, label: { key: 'custom.reset' as const } }]
          : []),
        ...(state.share === true
          ? [{ kind: 'action' as const, id: CUSTOM_SHARE_ROW, label: { key: 'custom.share' as const } }]
          : []),
      ],
      summary: state.summary,
      note: state.note,
      ...(state.help !== undefined ? { help: state.help } : {}),
      buttons: [
        { id: CUSTOM_ACTION.back, labelKey: 'menu.back', variant: 'secondary' },
        {
          id: CUSTOM_ACTION.save,
          labelKey:
            state.overwrite === true
              ? 'custom.overwrite'
              : state.scenario === true
                ? 'custom.saveScenario'
                : 'custom.save',
          variant: 'secondary',
        },
        // M7 (fase 9): o Aquário (a mesma partida só com bots, para assistir); da sala do Online, não.
        ...(state.forRoom === true
          ? []
          : [{ id: CUSTOM_ACTION.watch, labelKey: 'custom.watch' as const, variant: 'secondary' as const }]),
        {
          id: CUSTOM_ACTION.start,
          labelKey: state.forRoom === true ? 'custom.useInRoom' : 'quick.start',
          variant: 'primary',
          autofocus: true,
          // R37: embaixo da ficha, fora da faixa das linhas: "cima" vai à última linha da aba.
          upToLastRow: true,
        },
      ],
    });
    return state.side !== undefined ? withSide(root, state.side) : root;
  },
};
