import { enableLayoutFill } from '../layout-fill.ts';
import type { StringKey } from '../strings.pt-BR.ts';
import { COLORS } from '../tokens.ts';
import type { ButtonVariant, TextContent, UiNode } from '../tree.ts';

/**
 * M14 (E): a tela das armas em duas colunas, classe → arma, para quem monta (o "Trocar arma" do Treino, as armas
 * permitidas da Personalizada e do Laboratório, o Arsenal). À esquerda as classes (uma coluna só: ←/→ sai dela sem
 * passar por outra classe), no meio as armas da classe com o foco e à direita a ficha da arma. Quem monta diz o que
 * cada botão faz pela ação: `class:<id>`, `weapon:<id>`, `tool:<id>` e a dos botões de baixo.
 */
export const WEAPON_GRID_ACTION = { class: 'class:', weapon: 'weapon:', tool: 'tool:' } as const;

export interface WeaponGridItem {
  readonly id: string;
  readonly name: string;
  /** À direita do nome ("3 de 4", "Sim", "Nova"); `''` = nada, com o nome à esquerda como o das outras linhas. */
  readonly value?: string;
  /** Em destaque: a classe aberta, a arma da mão. */
  readonly selected?: boolean;
  /** O quadradinho antes do valor (ligada ou desligada). */
  readonly swatch?: number;
}

export interface WeaponGridTool {
  readonly id: string;
  readonly text: TextContent;
  /** Linha de opção ("Prontas ◀ Só fuzil ▶"). */
  readonly value?: string;
}

export interface WeaponGridCard {
  readonly name: string;
  /** Uma linha cada: o tipo, a munição, a frase já quebrada. */
  readonly lines: readonly string[];
  readonly hint: readonly string[];
  /** As barras de 0 a 1, com o nome de cada uma (sem elas, a ficha é só o texto). */
  readonly bars?: readonly { readonly name: string; readonly value: number }[];
}

export interface WeaponGridState {
  readonly titleKey: StringKey;
  /** A linha embaixo do título; em âmbar com `alert`. */
  readonly note: string;
  readonly alert?: boolean;
  readonly tools?: readonly WeaponGridTool[];
  readonly classes: readonly WeaponGridItem[];
  readonly weapons: readonly WeaponGridItem[];
  readonly card: WeaponGridCard | null;
  readonly buttons: readonly { readonly id: string; readonly labelKey: StringKey; readonly variant: ButtonVariant }[];
  /** O id do foco inicial. */
  readonly focus?: string;
  /** Por cima da cena (o véu da pausa), em vez do fundo cheio; `none` = sem fundo (o Arsenal mostra o modelo). */
  readonly back?: 'veil' | 'none';
  /** O modelo da arma aparece à direita: a ficha vai para o pé da tela. */
  readonly stage?: boolean;
  /** Tela estreita (a interface grande): a linha das ferramentas quebra em duas; no Arsenal, as colunas apertam. */
  readonly narrow?: boolean;
}

/** Medidas (px de referência): as três colunas nos 1152 úteis da tela. */
export const WEAPON_GRID = {
  classWidth: 270,
  weaponWidth: 450,
  /** Com um valor ao lado do nome (3/4, Sim), as classes alargam, e as armas e a ficha (sem barras) cedem. */
  classValue: 364,
  weaponValue: 420,
  cardValue: 320,
  /** O Arsenal: as armas ao lado do modelo; e, com a interface grande (`narrow`), tudo mais estreito. */
  weaponStage: 400,
  tight: { classes: 244, weapons: 280, gap: 14, card: 306, label: 104, bar: 150 },
  /** Largura da tela (px de referência) abaixo da qual a ficha não cabe ao lado das armas. */
  narrowBelow: 1270,
  cardWidth: 384,
  gap: 24,
  rowGap: 8,
  /** O teto da coluna das classes (as 8 e a granada, em botões compactos). */
  classesHeight: 508,
  barWidth: 200,
  barHeight: 10,
} as const;

// A coluna das classes usa a altura que sobra (no celular, rola).
enableLayoutFill();

function cardNode(card: WeaponGridCard, tight: boolean): UiNode {
  const bars = card.bars ?? [];
  const G = WEAPON_GRID;
  const width = tight ? G.tight.card : bars.length === 0 ? G.cardValue : G.cardWidth;
  const bar = tight ? G.tight.bar : G.barWidth;
  return {
    kind: 'box',
    id: 'card',
    color: COLORS.chapa,
    chamfer: true,
    padding: 20,
    width,
    children: [
      {
        kind: 'column',
        gap: 8,
        children: [
          {
            kind: 'text',
            id: 'card-name',
            text: { literal: card.name },
            style: 'body',
            color: COLORS.texto,
            maxWidth: G.cardWidth - 40,
          },
          ...card.lines.map((line, i): UiNode => ({
            kind: 'text',
            id: `card-line-${i}`,
            text: { literal: line },
            style: 'caption',
            color: COLORS.textoBaixo,
            maxWidth: G.cardWidth - 40,
          })),
          ...card.hint.map((line, i): UiNode => ({
            kind: 'text',
            id: `card-hint-${i}`,
            text: { literal: line },
            style: 'caption',
            color: COLORS.acao,
          })),
          ...bars.map((b, i): UiNode => ({
            kind: 'row',
            id: `card-bar-${i}`,
            align: 'center',
            gap: 12,
            children: [
              {
                kind: 'text',
                text: { literal: b.name },
                style: 'caption',
                color: COLORS.textoBaixo,
                width: tight ? G.tight.label : 124,
              },
              {
                kind: 'box',
                width: bar,
                height: G.barHeight,
                color: COLORS.linhaForte,
                children: [
                  {
                    kind: 'box',
                    width: Math.max(1, Math.round(bar * Math.min(1, Math.max(0, b.value)))),
                    height: G.barHeight,
                    color: COLORS.texto,
                  },
                ],
              },
            ],
          })),
        ],
      },
    ],
  };
}

export function weaponGridScreen(state: WeaponGridState): UiNode {
  const A = WEAPON_GRID_ACTION;
  const G = WEAPON_GRID;
  const open = state.classes.find((c) => c.selected === true) ?? state.classes[0];
  const shown = state.weapons.find((w) => w.selected === true) ?? state.weapons[0];
  const autofocus = state.focus ?? (shown !== undefined ? A.weapon + shown.id : undefined);
  const counted = state.classes.some((c) => c.value !== undefined);
  const tight = state.stage === true && state.narrow === true;
  const classWidth = tight ? G.tight.classes : counted ? G.classValue : G.classWidth;
  const wide = tight ? G.tight.weapons : state.stage ? G.weaponStage : counted ? G.weaponValue : G.weaponWidth;
  const item = (prefix: string, it: WeaponGridItem, width: number, compact: boolean): UiNode => {
    const id = prefix + it.id;
    const across =
      prefix === A.class
        ? shown !== undefined
          ? { right: A.weapon + shown.id }
          : {}
        : {
            ...(open !== undefined ? { left: A.class + open.id } : {}),
            // No Arsenal, a → da arma é o Testar (o último botão).
            ...(state.stage === true ? { right: state.buttons[state.buttons.length - 1]!.id } : {}),
          };
    return {
      kind: 'button',
      id,
      text: { literal: it.name },
      action: id,
      width,
      ...(compact ? { compact: true } : {}),
      ...(it.value !== undefined
        ? { value: { literal: it.value }, valueOnly: true, valueWidth: it.swatch !== undefined ? 96 : 74 }
        : {}),
      ...(it.swatch !== undefined ? { swatch: it.swatch } : {}),
      variant: it.selected === true ? 'primary' : 'secondary',
      ...(id === autofocus ? { autofocus: true } : {}),
      focusOverride: across,
    };
  };
  const toolNode = (x: WeaponGridTool): UiNode => ({
    kind: 'button',
    id: A.tool + x.id,
    text: x.text,
    action: A.tool + x.id,
    variant: 'secondary',
    compact: true,
    ...(x.value !== undefined ? { value: { literal: x.value }, valueWidth: 330, width: 540 } : {}),
  });
  const tools = state.tools ?? [];
  // Apertada (o Tamanho da interface maior), a linha de opção desce para baixo dos botões.
  const toolRows = (
    state.narrow === true
      ? [tools.filter((x) => x.value === undefined), tools.filter((x) => x.value !== undefined)]
      : [tools]
  ).filter((row) => row.length > 0);
  const main: UiNode = {
    kind: 'column',
    id: 'main',
    anchor: 'topLeft',
    children: [
      { kind: 'text', id: 'heading', text: { key: state.titleKey }, style: 'heading', color: COLORS.texto },
      { kind: 'box', height: 4 },
      {
        kind: 'text',
        id: 'note',
        text: { literal: state.note },
        style: 'caption',
        color: state.alert === true ? COLORS.acao : COLORS.textoBaixo,
      },
      { kind: 'box', height: 12 },
      ...toolRows.flatMap((row, i): UiNode[] => [
        { kind: 'row', id: i === 0 ? 'tools' : `tools-${i}`, gap: 10, children: row.map(toolNode) },
        { kind: 'box', height: i === toolRows.length - 1 ? 14 : 8 },
      ]),
      {
        kind: 'row',
        id: 'columns',
        gap: tight ? G.tight.gap : G.gap,
        children: [
          {
            kind: 'column',
            id: 'classes',
            scroll: true,
            gap: G.rowGap,
            width: classWidth,
            height: 380,
            fill: G.classesHeight,
            children: state.classes.map((c) => item(A.class, c, classWidth, true)),
          },
          {
            kind: 'column',
            id: 'weapons',
            gap: G.rowGap,
            width: wide,
            children: state.weapons.map((w) => item(A.weapon, w, wide, state.stage === true || counted)),
          },
          ...(state.card !== null && state.stage !== true ? [cardNode(state.card, false)] : []),
        ],
      },
    ],
  };
  return {
    kind: 'box',
    id: 'root',
    ...(state.back === 'none' ? {} : { color: state.back === 'veil' ? COLORS.veu : COLORS.bunker }),
    children: [
      main,
      ...(state.card !== null && state.stage === true
        ? [{ kind: 'box', id: 'stage-card', anchor: 'topRight', children: [cardNode(state.card, tight)] } as const]
        : []),
      {
        kind: 'row',
        id: 'buttons',
        anchor: 'bottomRight',
        gap: 14,
        children: state.buttons.map((b): UiNode => ({
          kind: 'button',
          id: b.id,
          text: { key: b.labelKey },
          action: b.id,
          variant: b.variant,
          ...(shown !== undefined
            ? {
                focusOverride: {
                  up: A.weapon + (state.stage === true ? shown : state.weapons[state.weapons.length - 1]!).id,
                },
              }
            : {}),
        })),
      },
    ],
  };
}

/** Quebra um texto em linhas de até `chars` letras (a ficha não quebra sozinha). */
export function wrapChars(text: string, chars: number): string[] {
  if (text === '') return [];
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (line !== '' && line.length + 1 + w.length > chars) {
      out.push(line);
      line = w;
    } else line = line === '' ? w : `${line} ${w}`;
  }
  out.push(line);
  return out;
}
