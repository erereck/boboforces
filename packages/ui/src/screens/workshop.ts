import { enableLayoutFill } from '../layout-fill.ts';
import type { StringKey } from '../strings.pt-BR.ts';
import { COLORS } from '../tokens.ts';
import type { Screen, UiNode } from '../tree.ts';

/**
 * M2 (fase 5a): a Oficina (gameplay.md §6.7), a entrada do Laboratório: à esquerda, a biblioteca numa coluna com
 * rolagem (favoritos, os seus e os de fábrica; o escolhido em âmbar); à direita, o card do bot escolhido com toda regra
 * ativa à vista (§6.5) e as ações. Todo texto vem montado do `game`.
 */
// M6 (fase 2): as ações moram em `editor-actions.ts` (o menu da web não leva a tela por causa delas).
import { WORKSHOP_ACTION, WORKSHOP_BOT_PREFIX } from './editor-actions.ts';
export { WORKSHOP_ACTION, WORKSHOP_BOT_PREFIX };

export interface WorkshopGroup {
  readonly id: string;
  readonly titleKey: StringKey;
  readonly items: readonly { readonly id: string; readonly label: string }[];
  /** Texto quando o grupo está vazio (`''` = o grupo some). */
  readonly empty: string;
}

export interface WorkshopState {
  readonly groups: readonly WorkshopGroup[];
  /** O bot escolhido (id); o card mostra ele. */
  readonly selected: string;
  readonly name: string;
  readonly lines: readonly string[];
  /** Aviso de uma linha em âmbar (`''` = nenhum). */
  readonly note: string;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
  readonly favorite: boolean;
  /** Apagar pede confirmação: o botão vira "Confirmar". */
  readonly confirmDelete: boolean;
  /** M8 (fase 1): o botão Compartilhar (código e link; só na web). */
  readonly share?: boolean;
  /** M8 (fase 2): o escolhido é um esquadrão (sem o Favoritar). */
  readonly squad?: boolean;
  /**
   * M13 (Q3a): as ações do card em fileiras de até 2 (a partida salva tem outras: Jogar, Renomear); ausente = as de
   * sempre, pelos campos acima.
   */
  readonly actions?: readonly (readonly WorkshopActionView[])[];
  /** M13 (Q3a): o botão "Colar código" ao lado do Voltar (só na web). */
  readonly paste?: boolean;
}

/** M13 (Q3a): uma ação do card: o id (o do botão e a ação), o texto e se é perigosa (o Apagar). */
export interface WorkshopActionView {
  readonly id: string;
  readonly key: StringKey;
  readonly danger?: boolean;
}

/** Medidas (px de referência): a lista e o card. */
export const WORKSHOP_LAYOUT = {
  listWidth: 480,
  listHeight: 470,
  cardWidth: 600,
  cardHeight: 520,
  actionWidth: 280,
  /**
   * M13 (Q3b): a lista e o card usam a altura que sobra (`StackNode.fill`) até estes tetos: a lista desce até o pé da
   * tela (os botões ficam à direita), o card até acima deles; no 640×360 e no celular, os dois encolhem.
   */
  listMaxHeight: 640,
  cardMaxHeight: 640,
} as const;

/** O id do botão do escolhido na lista (a primeira vez que ele aparece: nos favoritos, se estiver lá). */
function selectedNodeId(state: WorkshopState): string | null {
  for (const g of state.groups) {
    if (g.items.some((i) => i.id === state.selected)) return `${WORKSHOP_BOT_PREFIX}${g.id}:${state.selected}`;
  }
  return null;
}

function list(state: WorkshopState): UiNode[] {
  // Da lista, a direita entra no card pela primeira ação (sem depender da altura do bot na lista).
  const firstAction = state.actions?.[0]?.[0]?.id ?? (state.canEdit ? 'edit' : 'duplicate');
  const nodes: UiNode[] = [];
  for (const g of state.groups) {
    if (g.items.length === 0 && g.empty === '') continue;
    nodes.push({
      kind: 'text',
      id: `group:${g.id}`,
      text: { key: g.titleKey },
      style: 'label',
      color: COLORS.textoBaixo,
    });
    if (g.items.length === 0) {
      nodes.push({
        kind: 'text',
        id: `empty:${g.id}`,
        text: { literal: g.empty },
        style: 'caption',
        color: COLORS.textoBaixo,
      });
    }
    for (const item of g.items) {
      const id = `${WORKSHOP_BOT_PREFIX}${g.id}:${item.id}`;
      nodes.push({
        kind: 'button',
        id,
        text: { literal: item.label },
        action: id,
        variant: item.id === state.selected ? 'primary' : 'secondary',
        width: WORKSHOP_LAYOUT.listWidth,
        // Compacto: o nome do bot (até 24 letras, em caixa alta) cabe na lista.
        compact: true,
        focusOverride: { right: firstAction },
        ...(item.id === state.selected ? { autofocus: true } : {}),
      });
    }
  }
  return nodes;
}

// M13 (Q3b): a lista e o card usam a altura que sobra (`fill`): o cálculo liga uma vez, quando o pedaço carrega.
enableLayoutFill();

export const workshopScreen: Screen<WorkshopState> = {
  id: 'workshop',
  build(state) {
    // Duas fileiras compactas (cabem no card do 640×360): Editar e Duplicar; Favoritar e Apagar.
    // A esquerda das ações da ponta volta ao bot escolhido na lista.
    const back = selectedNodeId(state);
    const button = (id: string, key: StringKey, action: string, danger = false, leftmost = false): UiNode => ({
      kind: 'button',
      id,
      text: { key },
      action,
      variant: danger ? 'danger' : 'secondary',
      compact: true,
      width: WORKSHOP_LAYOUT.actionWidth,
      ...(leftmost && back !== null ? { focusOverride: { left: back } } : {}),
    });
    const top: UiNode[] = [
      ...(state.canEdit ? [button('edit', 'workshop.edit', WORKSHOP_ACTION.edit, false, true)] : []),
      button('duplicate', 'workshop.duplicate', WORKSHOP_ACTION.duplicate, false, !state.canEdit),
    ];
    const bottom: UiNode[] = [
      ...(state.squad === true
        ? []
        : [
            button(
              'favorite',
              state.favorite ? 'workshop.unfavorite' : 'workshop.favorite',
              WORKSHOP_ACTION.favorite,
              false,
              true,
            ),
          ]),
      ...(state.canDelete
        ? [
            button(
              'delete',
              state.confirmDelete ? 'workshop.confirmDelete' : 'workshop.delete',
              WORKSHOP_ACTION.delete,
              true,
            ),
          ]
        : []),
    ];
    // M13 (Q3a): as ações montadas pela Oficina (a partida salva, o Jogar contra).
    const actionRows: UiNode[] =
      state.actions !== undefined
        ? state.actions.map((row, r): UiNode => ({
            kind: 'row',
            id: `actions${r}`,
            gap: 12,
            children: row.map((a, i) => button(a.id, a.key, a.id, a.danger === true, i === 0)),
          }))
        : [
            { kind: 'row', id: 'actionsTop', gap: 12, children: top },
            { kind: 'row', id: 'actionsBottom', gap: 12, children: bottom },
            ...(state.share === true
              ? [
                  {
                    kind: 'row',
                    id: 'actionsShare',
                    gap: 12,
                    children: [button('share', 'workshop.share', WORKSHOP_ACTION.share, false, true)],
                  } as UiNode,
                ]
              : []),
          ];
    return {
      kind: 'box',
      id: 'root',
      color: COLORS.bunker,
      // M13 (Q3b): ↓ no fim volta ao começo (do Voltar, ao 1º da lista) e ↑ no 1º da lista vai ao último.
      wrap: true,
      children: [
        {
          kind: 'column',
          id: 'main',
          anchor: 'topLeft',
          children: [
            { kind: 'text', id: 'heading', text: { key: 'workshop.title' }, style: 'heading', color: COLORS.texto },
            { kind: 'box', height: 12 },
            { kind: 'box', id: 'headingBar', width: 120, height: 8, color: COLORS.acao, chamfer: true },
            { kind: 'box', height: 16 },
            {
              kind: 'column',
              id: 'bots',
              scroll: true,
              gap: 8,
              width: WORKSHOP_LAYOUT.listWidth,
              height: WORKSHOP_LAYOUT.listHeight,
              fill: WORKSHOP_LAYOUT.listMaxHeight,
              children: list(state),
            },
          ],
        },
        {
          kind: 'column',
          id: 'card',
          anchor: 'topRight',
          // Com rolagem: nas telas pequenas (toque) o card mais cheio não desce até o Voltar.
          scroll: true,
          gap: 8,
          width: WORKSHOP_LAYOUT.cardWidth,
          height: WORKSHOP_LAYOUT.cardHeight,
          fill: WORKSHOP_LAYOUT.cardMaxHeight,
          children: [
            // O nome como o jogador escreveu, na fonte do HUD (a display só tem maiúsculas no atlas): 24 letras cabem.
            {
              kind: 'text',
              id: 'cardName',
              text: { literal: state.name },
              style: 'heading',
              font: 'hud',
              size: 44,
              uppercase: false,
              color: COLORS.texto,
            },
            ...state.lines.map(
              (line, i) =>
                ({
                  kind: 'text',
                  id: `cardLine${i}`,
                  text: { literal: line },
                  style: 'body',
                  color: COLORS.texto,
                }) as UiNode,
            ),
            {
              kind: 'text',
              id: 'note',
              text: { literal: state.note },
              style: 'caption',
              color: COLORS.acao,
            },
            { kind: 'box', height: 8 },
            {
              kind: 'column',
              id: 'actions',
              gap: 10,
              children: actionRows,
            },
          ],
        },
        {
          kind: 'row',
          id: 'buttons',
          anchor: 'bottomRight',
          gap: 14,
          children: [
            // M13 (Q3a): colar o código de um bot, esquadrão ou partida (a web).
            ...(state.paste === true
              ? [
                  {
                    kind: 'button',
                    id: 'paste',
                    text: { key: 'workshop.paste' },
                    action: WORKSHOP_ACTION.paste,
                    variant: 'secondary',
                  } as UiNode,
                ]
              : []),
            {
              kind: 'button',
              id: 'back',
              text: { key: 'menu.back' },
              action: WORKSHOP_ACTION.back,
              variant: 'secondary',
            },
          ],
        },
      ],
    };
  },
};
