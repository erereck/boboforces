import type { LayoutResult } from '../layout.ts';
import type { StringKey } from '../strings.pt-BR.ts';
import { COLORS, SCREEN_MARGIN, uiScale, withAlpha } from '../tokens.ts';
import type { Insets, Screen, SpriteNode, TextContent, UiNode } from '../tree.ts';
import { BLOCK_LOGO_SIZE } from './logo.ts';

/**
 * Tela de título (arte-ux.md §6.3). M13 (frente D, decisão #86; mockup `local/m13/menus/proposta/p01`): a casa. O logo
 * em blocos fica; o JOGAR é uma linha de opção que anda (◀ ▶) pelas últimas partidas, com a vitrine à direita (a
 * miniatura a 3× do que o foco aponta, o nome, a categoria, a frase e os chips de mapa, jogadores e tempo); embaixo, o
 * card MODOS (o mosaico, a contagem e os ícones das categorias) e o SURPREENDA-ME (as janelinhas que giram com o foco);
 * depois SOFÁ · ONLINE · OFICINA; no canto de cima (↑ a partir do JOGAR), MEU BOBO e AJUSTES. Saem da casa da web o
 * TESTES (a Cena-vitrine vai para Ajustes › Sobre) e o resumo solto; o Switch não tem título (abre no lobby).
 *
 * As miniaturas são `SpriteNode` (`mode:<card>`, `dest:<destino>`, `icon:<categoria>`): quem desenha é a frente dos
 * sprites, com a chapa e o ícone enquanto a página não chega; aqui cada uma tem a moldura própria, para a tela não
 * pular quando ela chegar.
 */

/** M13 (D): uma das últimas partidas, já em texto (o `game` monta pelo catálogo e pela tabela). */
export interface TitleRecent {
  /** A miniatura do card do modo (`mode:<card>`). */
  readonly sprite: string;
  /** O nome em destaque: o do preset ou o do card ("Imortais", "Times", "Fortaleza: Fazenda"). */
  readonly name: string;
  /** A categoria do card: o ícone (`icon:<id>`) e o rótulo (`category.<id>`); `''` = sem linha. */
  readonly category: string;
  /** A frase do modo; `''` = sem frase (a tabela extra ainda não chegou). */
  readonly pitch: string;
  /** Os chips: mapa, jogadores e tempo (os vazios já saíram). */
  readonly chips: readonly string[];
  /** A linha embaixo do JOGAR ("Times · De boa · 4 contra 4 · Construto"). */
  readonly summary: string;
}

export interface TitleState {
  /** `version.json` → `version` (o `game` lê pelo `format`). */
  readonly version: string;
  readonly codename: string;
  /**
   * M2 (fase 4c): o que o JOGAR vai jogar, em texto. M13 (D): só sem `recent` (a linha embaixo do JOGAR vem de lá).
   */
  readonly playSummary?: string;
  /** A plataforma sabe sair: "Sair" no canto (o Switch abre no lobby; aqui só a prévia do título dele na web). */
  readonly canExit?: boolean;
  /**
   * M1: itens de teste da casca (`TITLE_ACTION_TEST_PREFIX + id`, na tela de testes). M13 (D): com eles, o TESTES no
   * canto; o `game` da web não os passa mais (a Cena-vitrine vai para Ajustes › Sobre, `TITLE_ACTION.vitrine`).
   */
  readonly extraItems?: readonly TitleExtraItem[];
  /** M5 (fase 4c): a casca tem online (só a web): o ONLINE entre o SOFÁ e a OFICINA. */
  readonly online?: boolean;
  /** M11 (fase 5, revisão): um aviso no lugar da linha do JOGAR, em vermelho ("Este modo só roda no PC."). */
  readonly note?: string;
  /** M12 (fase 3): uma tela pedida está chegando: a mesma linha diz "Abrindo…" em âmbar. */
  readonly opening?: boolean;
  /** M13 (D): as últimas partidas (até 5; a 1ª é a de estreia quando não há nenhuma). */
  readonly recent?: readonly TitleRecent[];
  /** M13 (D): a partida que o JOGAR joga (índice em `recent`; o ◀ ▶ anda, com a volta). */
  readonly recentIndex?: number;
  /** M13 (D): ainda não houve partida (a vitrine diz "Primeira partida" no lugar de "Últimas partidas · 1/1"). */
  readonly debut?: boolean;
  /** M13 (D): o foco atual (a vitrine mostra o destino com o foco; o `game` refaz a tela quando ele anda). */
  readonly focus?: string | null;
  /** M13 (D): as 4 miniaturas do mosaico do card MODOS. */
  readonly mosaic?: readonly string[];
  /** M13 (D): as miniaturas que giram no SURPREENDA-ME (e na vitrine, com o foco nele). */
  readonly pool?: readonly string[];
  /** M13 (D): o passo do giro (o `game` soma com o foco no SURPREENDA-ME; com "Reduzir efeitos", parado). */
  readonly spin?: number;
  /** M13 (D): quantos modos o aparelho tem e em quantas fileiras (o card MODOS: "17 modos" / "em 5 fileiras"). */
  readonly modeCount?: number;
  readonly modeRows?: number;
  /**
   * M13 (D, revisão): a casa não cabe inteira (`titleFits` falso: o Tamanho da interface acima de ×1, a safe area): sem
   * a vitrine e com o logo pela metade, como o título antigo cabia.
   */
  readonly compact?: boolean;
}

const OPENING = { key: 'menu.opening' } as const;

/** M1: item extra do título (o `game` recebe da casca por `GameDeps.testItems`). */
export interface TitleExtraItem {
  /** Identificador estável em inglês (`bench`, `controllers`, `keyboard`, `audio`). */
  readonly id: string;
  /** Rótulo pela tabela pt-BR. */
  readonly labelKey: StringKey;
}

/** Ações devolvidas por `navigateMenu` nesta tela. */
export const TITLE_ACTION = {
  /** M13 (D): com `delta` ±1 (◀ ▶, esquerda e direita, as setas no toque) anda pelas últimas; com 0, joga. */
  play: 'play',
  modes: 'modes',
  /** M13 (D): o card SURPREENDA-ME. */
  surprise: 'surprise',
  /** M5 (fase 4c): o Online (a casca carrega o pedaço dele ao abrir). */
  online: 'online',
  couch: 'couch',
  bobo: 'bobo',
  /** A OFICINA (o id é o de antes: o Laboratório mora nela). */
  lab: 'lab',
  settings: 'settings',
  /** Refino R3b (#79): os itens de teste numa tela própria (`testListScreen`). */
  tests: 'tests',
  quit: 'quit',
  /**
   * M13 (D, pergunta AN4): a Cena-vitrine saiu do título da web; a ação fica pronta para Ajustes › Sobre (frente E). O
   * mesmo `test:vitrine` da tela de testes.
   */
  vitrine: 'test:vitrine',
} as const;

/** M1: prefixo da ação de item extra (`test:bench`). */
export const TITLE_ACTION_TEST_PREFIX = 'test:';

/** M13 (D): as categorias dos cards (ícone `icon:<id>`, rótulo `category.<id>`), na ordem do hub. */
export const TITLE_CATEGORIES = ['classics', 'party', 'survival', 'create'] as const;

/**
 * M13 (D): as medidas da casa (px de referência). A largura útil é 1152 em todo alvo (a margem escala junto), então
 * `left + gap + vitrine` = 1152. O piso de 13 px pesa no 640×360 e no celular (o texto de 22 vira 26): as larguras
 * daqui cabem com ele (`title-home.test.ts`, atlas real).
 */
export const TITLE_HOME = {
  left: 608,
  gap: 36,
  /** A moldura da vitrine: a miniatura de 168×84 a 3× e 2 px de borda. */
  vitrine: 508,
  shot: { width: 504, height: 252 },
  /** Onde o logo começa e onde a vitrine começa (do alto da área útil). */
  top: 46,
  vitrineTop: 150,
  /** O JOGAR: altura e a área do valor (com as setas). */
  play: 88,
  playValue: 400,
  /** Os cards MODOS e SURPREENDA-ME. */
  card: 124,
  surprise: 250,
  tile: { width: 84, height: 42 },
  window: { width: 72, height: 36 },
  icon: 20,
  /** O vão entre os cards e entre os botões de baixo. */
  rowGap: 12,
  buttonGap: 10,
  /** M13 (D, revisão): a altura útil que a casa inteira pede (a vitrine termina ~590 com o piso de 13 px). */
  height: 620,
  /** M13 (D, revisão): o maior texto (px de referência) com que a casa foi medida: o piso de 13 px no 640×360. */
  textFloor: 26,
} as const;

/**
 * M13 (D, revisão): a casa inteira cabe na área útil (px de referência, com a margem e a safe area) desta tela? Com o
 * Tamanho da interface ×1,3 a largura útil de 1280×720 cai para ~856 (a coluna, o vão e a vitrine pedem 1152): aí a
 * casa fica compacta (`TitleState.compact`). `scale` é a escala final da UI (referência × tamanho escolhido).
 */
/**
 * M13 (D, revisão): o Tamanho da interface com que a casa é montada. Abaixo de ×1 o texto não encolhe junto (o piso de
 * 13 px), e a casa foi medida com o piso valendo até 26 px de referência (o 640×360 em ×1): a escala da casa não desce
 * de onde o piso passaria disso (no 640×360 e no celular, o ×0,8 fica ×1 e ×0,92). Acima de ×1, `titleFits` decide a
 * casa compacta.
 */
export function titleUserScale(width: number, height: number, userScale: number, minTextPx: number): number {
  return Math.max(userScale, minTextPx / (TITLE_HOME.textFloor * uiScale(width, height)));
}

export function titleFits(width: number, height: number, scale: number, safe?: Insets): boolean {
  const T = TITLE_HOME;
  const mx = SCREEN_MARGIN.x * scale;
  const my = SCREEN_MARGIN.y * scale;
  const w = (width - Math.max(safe?.left ?? 0, mx) - Math.max(safe?.right ?? 0, mx)) / scale;
  const h = (height - Math.max(safe?.top ?? 0, my) - Math.max(safe?.bottom ?? 0, my)) / scale;
  return w >= T.left + T.gap + T.vitrine - 0.5 && h >= T.height;
}

/** M13 (D): os destinos com miniatura (o foco num deles leva a vitrine para ele). */
const DESTS: Readonly<Record<string, readonly [sprite: string, name: StringKey, pitch: StringKey]>> = {
  couch: ['dest:sofa', 'menu.couchShort', 'title.pitch.couch'],
  online: ['dest:online', 'menu.online', 'title.pitch.online'],
  lab: ['dest:oficina', 'menu.workshop', 'title.pitch.workshop'],
  bobo: ['dest:meu-bobo', 'menu.bobo', 'title.pitch.bobo'],
};

const spacer = (height: number): UiNode => ({ kind: 'box', height });
const literal = (text: string): TextContent => ({ literal: text });
const NONE = literal('');

/** Uma miniatura com a chapa por baixo (a moldura não pula quando a página chega); o sprite é `<id>Shot`. */
function thumb(id: string, sprite: string, width: number, height: number): UiNode {
  const shot: SpriteNode = { kind: 'sprite', id: `${id}Shot`, sprite, width, height };
  return { kind: 'box', id, width, height, color: COLORS.linha, children: [shot] };
}

/** Um card focável: o botão sem texto ocupa o card (fundo, contorno, foco, toque) e o conteúdo vai por cima. */
function card(id: string, action: string, width: number, children: readonly UiNode[]): UiNode {
  const H = TITLE_HOME.card;
  return {
    kind: 'box',
    id: `card:${id}`,
    width,
    height: H,
    children: [{ kind: 'button', id, text: NONE, action, variant: 'secondary', width, height: H }, ...children],
  };
}

/** O passo `k` do giro numa lista (com a volta; lista vazia = sem miniatura). */
function pick(pool: readonly string[], k: number): string {
  return pool.length === 0 ? '' : (pool[((k % pool.length) + pool.length) % pool.length] as string);
}

function modesCard(state: TitleState): UiNode {
  const T = TITLE_HOME;
  const mosaic = state.mosaic ?? [];
  const tiles = [0, 1, 2, 3].map((i) => thumb(`mosaic${i}`, mosaic[i] ?? '', T.tile.width, T.tile.height));
  const caption = (key: StringKey, n: number): UiNode => ({
    kind: 'text',
    text: { key, params: { n } },
    style: 'caption',
    color: COLORS.textoBaixo,
  });
  return card('modes', TITLE_ACTION.modes, T.left - T.rowGap - T.surprise, [
    {
      kind: 'row',
      anchor: 'left',
      x: 12,
      gap: 14,
      align: 'center',
      children: [
        {
          kind: 'column',
          gap: 4,
          children: [
            { kind: 'row', gap: 4, children: tiles.slice(0, 2) },
            { kind: 'row', gap: 4, children: tiles.slice(2) },
          ],
        },
        {
          kind: 'column',
          gap: 2,
          children: [
            { kind: 'text', id: 'modesName', text: { key: 'menu.modes' }, style: 'button', color: COLORS.texto },
            caption('title.modesCount', state.modeCount ?? 17),
            caption('title.modesRows', state.modeRows ?? 5),
            spacer(4),
            {
              kind: 'row',
              gap: 6,
              children: TITLE_CATEGORIES.map((c): UiNode => ({
                kind: 'sprite',
                sprite: `icon:${c}`,
                width: T.icon,
                height: T.icon,
              })),
            },
          ],
        },
      ],
    },
  ]);
}

function surpriseCard(state: TitleState): UiNode {
  const T = TITLE_HOME;
  const pool = state.pool ?? [];
  const spin = state.spin ?? 0;
  const W = T.window;
  // As 3 janelinhas andam juntas, cada uma num ponto da lista (as do lado não repetem a do meio).
  const windows = [0, 1, 2].map((k) => {
    const node = thumb(`window${k}`, pick(pool, spin + k * 5), W.width, W.height);
    if (k !== 1 || node.kind !== 'box') return node;
    // A do meio leva o "?" sobre um véu (o sorteio).
    return {
      ...node,
      children: [
        ...(node.children ?? []),
        { kind: 'box', width: W.width, height: W.height, color: withAlpha(COLORS.bunker, 0.55) },
        {
          kind: 'text',
          anchor: 'center',
          text: { key: 'title.surpriseMark' },
          style: 'button',
          color: COLORS.acao,
        },
      ],
    } satisfies UiNode;
  });
  return card('surprise', TITLE_ACTION.surprise, T.surprise, [
    { kind: 'row', anchor: 'top', y: 16, gap: 6, children: windows },
    {
      kind: 'text',
      id: 'surpriseName',
      anchor: 'bottom',
      y: -14,
      text: { key: 'title.surprise' },
      font: 'display',
      size: 22,
      tracking: 0,
      uppercase: true,
      color: COLORS.texto,
    },
  ]);
}

/** O que a vitrine mostra: o destino com o foco, o giro do SURPREENDA-ME ou a partida do JOGAR. */
interface Showcase {
  readonly label: TextContent;
  readonly sprite: string;
  readonly category: string;
  readonly name: TextContent;
  readonly pitch: TextContent;
  readonly chips: readonly string[];
  readonly mark: boolean;
}

function showcase(state: TitleState): Showcase {
  const focus = state.focus ?? null;
  const dest = focus !== null ? DESTS[focus] : undefined;
  if (dest !== undefined) {
    return {
      label: NONE,
      sprite: dest[0],
      category: '',
      name: { key: dest[1] },
      pitch: { key: dest[2] },
      chips: [],
      mark: false,
    };
  }
  if (focus === TITLE_ACTION.surprise) {
    return {
      label: NONE,
      sprite: pick(state.pool ?? [], state.spin ?? 0),
      category: '',
      name: { key: 'title.surprise' },
      pitch: { key: 'mode.desc.surprise' },
      chips: [],
      mark: true,
    };
  }
  const recent = state.recent ?? [];
  const i = recent.length > 0 ? Math.min(recent.length - 1, Math.max(0, state.recentIndex ?? 0)) : -1;
  const r = recent[i];
  if (r === undefined) {
    return { label: NONE, sprite: '', category: '', name: { key: 'menu.play' }, pitch: NONE, chips: [], mark: false };
  }
  return {
    label:
      state.debut === true ? { key: 'title.debut' } : { key: 'title.recent', params: { i: i + 1, n: recent.length } },
    sprite: r.sprite,
    category: r.category,
    name: literal(r.name),
    pitch: literal(r.pitch),
    chips: r.chips,
    mark: false,
  };
}

function vitrine(state: TitleState): UiNode {
  const T = TITLE_HOME;
  const s = showcase(state);
  const shot: UiNode[] = [{ kind: 'sprite', id: 'shot', sprite: s.sprite, width: T.shot.width, height: T.shot.height }];
  if (s.mark) {
    shot.push(
      { kind: 'box', width: T.shot.width, height: T.shot.height, color: withAlpha(COLORS.bunker, 0.45) },
      {
        kind: 'text',
        anchor: 'center',
        text: { key: 'title.surpriseMark' },
        style: 'title',
        size: 120,
        color: COLORS.acao,
      },
    );
  }
  // M13 (D, revisão): todo texto da vitrine tem a largura dela por teto (o "…" do layout); os chips, menos vão e respiro.
  const W = T.vitrine;
  return {
    kind: 'column',
    id: 'vitrine',
    anchor: 'topRight',
    y: T.vitrineTop,
    width: W,
    children: [
      { kind: 'text', id: 'vitrineLabel', text: s.label, style: 'label', color: COLORS.textoBaixo, maxWidth: W },
      spacer(8),
      {
        kind: 'box',
        id: 'vitrineFrame',
        width: T.vitrine,
        height: T.shot.height + 4,
        padding: 2,
        color: COLORS.chapa,
        borderColor: COLORS.linhaForte,
        border: 2,
        children: shot,
      },
      spacer(12),
      // A categoria em cima do nome (o nome mais longo ocupa a largura toda); vazia, a linha fica (a tela não pula).
      {
        kind: 'row',
        id: 'vitrineCategory',
        gap: 8,
        align: 'center',
        children: [
          ...(s.category !== ''
            ? [{ kind: 'sprite', sprite: `icon:${s.category}`, width: 18, height: 18 } as const]
            : []),
          {
            kind: 'text',
            text: s.category !== '' ? { key: `category.${s.category}` as StringKey } : NONE,
            style: 'label',
            color: COLORS.acao,
            maxWidth: W - 26,
          },
        ],
      },
      spacer(2),
      {
        kind: 'text',
        id: 'vitrineName',
        text: s.name,
        style: 'heading',
        size: 36,
        color: COLORS.texto,
        maxWidth: W,
      },
      spacer(4),
      { kind: 'text', id: 'vitrinePitch', text: s.pitch, style: 'body', color: COLORS.textoBaixo, maxWidth: W },
      spacer(12),
      {
        kind: 'row',
        id: 'vitrineChips',
        gap: 6,
        children: s.chips.map((c): UiNode => ({
          kind: 'box',
          color: COLORS.chapaAlta,
          padding: 5,
          children: [
            { kind: 'text', text: literal(c), style: 'caption', tracking: 0, color: COLORS.texto, maxWidth: 240 },
          ],
        })),
      },
    ],
  };
}

function cornerButton(id: keyof typeof TITLE_ACTION, key: StringKey, down: string, danger = false): UiNode {
  return {
    kind: 'button',
    id,
    text: { key },
    action: TITLE_ACTION[id],
    variant: danger ? 'danger' : 'secondary',
    compact: true,
    focusOverride: { down },
  };
}

/**
 * O canto: MEU BOBO e AJUSTES; com os itens da casca ou o Sair (só a prévia do título do Switch na web, sem toque), uma
 * 2ª linha embaixo (numa linha só, com o piso da TV, eles passavam por cima do logo). ↓ desce de linha e, da última,
 * volta ao JOGAR.
 */
function corner(state: TitleState): UiNode[] {
  const extra: UiNode[] = [];
  const tests = (state.extraItems ?? []).length > 0;
  if (tests) extra.push(cornerButton('tests', 'title.tests', 'play'));
  if (state.canExit === true) extra.push(cornerButton('quit', 'menu.quit', 'play', true));
  const down = extra.length > 0 ? (tests ? 'tests' : 'quit') : 'play';
  const gap = TITLE_HOME.buttonGap;
  return [
    {
      kind: 'row',
      id: 'corner',
      anchor: 'topRight',
      gap,
      children: [cornerButton('bobo', 'menu.bobo', down), cornerButton('settings', 'menu.settings', down)],
    },
    ...(extra.length > 0
      ? [{ kind: 'row', id: 'corner2', anchor: 'topRight', y: 48 + gap, gap, children: extra } as const]
      : []),
  ];
}

function destButton(id: keyof typeof TITLE_ACTION, key: StringKey, width: number): UiNode {
  return { kind: 'button', id, text: { key }, action: TITLE_ACTION[id], variant: 'secondary', width };
}

export const titleScreen: Screen<TitleState> = {
  id: 'title',
  build(state) {
    const T = TITLE_HOME;
    const recent = state.recent ?? [];
    const current = recent[Math.min(recent.length - 1, Math.max(0, state.recentIndex ?? 0))];
    const summary = current?.summary ?? state.playSummary ?? '';
    const dests = state.online === true ? 3 : 2;
    const destWidth = (T.left - (dests - 1) * T.buttonGap) / dests;
    // M13 (D, revisão): compacta (o Tamanho da interface acima de ×1), sem a vitrine e com o logo pela metade.
    const compact = state.compact === true;
    const logo = compact ? 2 : 1;
    return {
      kind: 'box',
      id: 'root',
      color: COLORS.bunker,
      children: [
        {
          kind: 'column',
          id: 'main',
          anchor: 'topLeft',
          y: compact ? 0 : T.top,
          width: T.left,
          children: [
            // M12 (fase 3, #43): a caixa do logo em blocos (o `game` desenha as letras nela: `drawTitleLogo`).
            { kind: 'box', id: 'logo', width: BLOCK_LOGO_SIZE.width / logo, height: BLOCK_LOGO_SIZE.height / logo },
            spacer(14),
            { kind: 'box', id: 'logoBar', width: 176 / logo, height: 10, color: COLORS.acao, chamfer: true },
            spacer(24),
            {
              kind: 'button',
              id: 'play',
              text: { key: 'menu.play' },
              value: current !== undefined ? literal(current.name.toUpperCase()) : NONE,
              // M13 (D, revisão): com uma partida só, sem setas (e sem o som de troca: esquerda e direita andam o foco).
              ...(recent.length <= 1 ? { valueOnly: true } : {}),
              valueWidth: T.playValue,
              action: TITLE_ACTION.play,
              variant: 'primary',
              autofocus: true,
              width: T.left,
              height: T.play,
              focusOverride: { up: 'bobo' },
            },
            // O contorno do foco fica 7 px fora do JOGAR: a linha começa depois dele.
            spacer(10),
            {
              kind: 'text',
              id: 'playSummary',
              // M12 (fase 3): o aviso (vermelho) passa na frente do "Abrindo…" (âmbar), que passa do resumo. Vazia, a
              // linha fica (os cards não pulam).
              text: state.note || !state.opening ? literal(state.note || summary) : OPENING,
              style: 'caption',
              color: state.note ? COLORS.perigo : state.opening ? COLORS.acao : COLORS.textoBaixo,
              // M13 (D, revisão): o resumo longo (Diretor, armas no mapa) não passa para baixo da vitrine.
              maxWidth: T.left,
            },
            spacer(12),
            { kind: 'row', id: 'cards', gap: T.rowGap, children: [modesCard(state), surpriseCard(state)] },
            spacer(T.rowGap),
            {
              kind: 'row',
              id: 'dests',
              gap: T.buttonGap,
              children: [
                destButton('couch', 'menu.couchShort', destWidth),
                ...(state.online === true ? [destButton('online', 'menu.online', destWidth)] : []),
                destButton('lab', 'menu.workshop', destWidth),
              ],
            },
          ],
        },
        ...corner(state),
        {
          kind: 'text',
          id: 'credit',
          anchor: 'bottomLeft',
          text: { key: 'title.credit' },
          style: 'caption',
          color: COLORS.textoBaixo,
        },
        {
          kind: 'text',
          id: 'version',
          anchor: 'bottomRight',
          text: { key: 'title.version', params: { version: state.version, codename: state.codename } },
          style: 'caption',
          color: COLORS.textoBaixo,
        },
        // Por último: a vitrine é a cauda da DrawList (o `game` faz a entrada dela quando o que ela mostra muda).
        ...(compact ? [] : [vitrine(state)]),
      ],
    };
  },
};

/** Um nó de miniatura já montado, com o id trocável no lugar (o giro não refaz a árvore). */
type SpinSprite = { -readonly [K in keyof SpriteNode]: SpriteNode[K] };

/**
 * M13 (D, revisão): um passo do giro do SURPREENDA-ME sem refazer a árvore nem o layout (antes, a cada 140 ms): troca
 * só o id da miniatura nas 3 janelinhas e, com o foco no SURPREENDA-ME, na vitrine. Os nós são os do layout atual (os
 * tamanhos não mudam); sem alocação.
 */
export function spinTitle(layout: LayoutResult, pool: readonly string[], spin: number, focus: string | null): void {
  for (let k = 0; k < 3; k++) {
    const node = layout.byId.get(`window${k}Shot`);
    if (node?.kind === 'sprite') (node as SpinSprite).sprite = pick(pool, spin + k * 5);
  }
  const shot = focus === TITLE_ACTION.surprise ? layout.byId.get('shot') : undefined;
  if (shot?.kind === 'sprite') (shot as SpinSprite).sprite = pick(pool, spin);
}

/**
 * M13 (D): a chave do que a vitrine mostra (o `game` compara por valor e refaz a entrada de 150 ms quando muda: o ◀ ▶
 * no JOGAR, o foco que vai a um destino). O giro do SURPREENDA-ME não muda a chave (as janelinhas só trocam).
 */
export function titleShowcaseKey(state: TitleState): string {
  const focus = state.focus ?? null;
  if (focus !== null && (DESTS[focus] !== undefined || focus === TITLE_ACTION.surprise)) return focus;
  return `play:${state.recentIndex ?? 0}`;
}

/**
 * Medidas dos itens de teste (px de referência): botões secundários mais baixos que os do menu (48 ≥ 44), coluna de
 * 330 (o rótulo mais longo da web, CENA-VITRINE, tinha 3 px de folga em 300 com a Russo One). Com mais de
 * `maxColumnItems` itens, eles viram uma grade de `gridColumns` colunas (decisão #54).
 */
export const TITLE_TESTS = {
  width: 330,
  buttonHeight: 48,
  gap: 10,
  maxColumnItems: 4,
  gridColumns: 2,
  gridBottom: -44,
} as const;

function testButton(item: TitleExtraItem): UiNode {
  return {
    kind: 'button',
    id: TITLE_ACTION_TEST_PREFIX + item.id,
    text: { key: item.labelKey },
    action: TITLE_ACTION_TEST_PREFIX + item.id,
    variant: 'secondary',
    width: TITLE_TESTS.width,
    height: TITLE_TESTS.buttonHeight,
  };
}

/** Refino R3b (#79): estado da tela de testes (os mesmos itens extras da casca). */
export interface TestListState {
  readonly items: readonly TitleExtraItem[];
}

/** Ação de voltar da tela de testes (os itens devolvem `test:<id>`). */
export const TEST_LIST_ACTION = { back: 'back' } as const;

/**
 * Refino R3b (#79): os itens extras de teste (Switch: presets do bench, Controles, Teclado, Áudio) numa tela própria,
 * aberta pelo TESTES do lobby do Switch: até `maxColumnItems` numa coluna, acima disso numa grade de `gridColumns`
 * colunas. Ids `test:<id>`. Rótulos curtos (`test.item.*`): o botão não tem quebra de linha.
 */
export const testListScreen: Screen<TestListState> = {
  id: 'testList',
  build(state) {
    const items = state.items;
    const buttons = items.map(
      (item, i) => (i === 0 ? { ...testButton(item), autofocus: true } : testButton(item)) as UiNode,
    );
    const rows: UiNode[] = [];
    if (items.length <= TITLE_TESTS.maxColumnItems) rows.push(...buttons);
    else {
      for (let i = 0; i < buttons.length; i += TITLE_TESTS.gridColumns) {
        rows.push({ kind: 'row', gap: TITLE_TESTS.gap, children: buttons.slice(i, i + TITLE_TESTS.gridColumns) });
      }
    }
    return {
      kind: 'box',
      id: 'root',
      color: COLORS.bunker,
      children: [
        {
          kind: 'column',
          id: 'main',
          anchor: 'left',
          gap: TITLE_TESTS.gap,
          children: [
            { kind: 'text', id: 'heading', text: { key: 'title.tests' }, style: 'title', color: COLORS.texto },
            spacer(8),
            { kind: 'column', id: 'tests', gap: TITLE_TESTS.gap, children: rows },
            spacer(8),
            {
              kind: 'button',
              id: 'back',
              text: { key: 'menu.back' },
              action: TEST_LIST_ACTION.back,
              variant: 'secondary',
              ...(items.length === 0 ? { autofocus: true } : {}),
            },
          ],
        },
      ],
    };
  },
};
