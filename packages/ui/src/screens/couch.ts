import { COLORS, PLAYER_COLORS, withAlpha } from '../tokens.ts';
import type { StringKey } from '../strings.pt-BR.ts';
import type { Screen, TextContent, UiNode } from '../tree.ts';
import { BLOCK_LOGO_SIZE } from './logo.ts';

/**
 * M3 (fase 1b): a tela "Jogar no sofá" (GDD §3.6, gameplay.md §10.6). Quatro cartões, um por assento: vago mostra
 * "Aperte A para entrar"; ocupado mostra o símbolo e a cor do jogador (P1 ▲, P2 ●, P3 ■, P4 ◆), o dispositivo e o
 * lado. O P1 escolhe a partida e começa; os outros trocam o próprio lado e saem com o voltar (a tela lê cada dispositivo).
 * M13 (frente D; mockup `local/m13/menus/proposta/p04`): a PARTIDA é um painel com a miniatura, o nome do preset e o
 * resumo, com ◀ ▶ e a posição na lista; a web ganha MODOS e PERSONALIZAR (o fluxo volta ao sofá com as mesmas pessoas
 * sentadas, frente E); o lobby do Switch troca o nome em texto pelo logo em blocos.
 */
export const COUCH_ACTION = {
  match: 'match',
  start: 'start',
  back: 'back',
  // M4 (fase 1): a LOCAL EDITION (o lobby é a casa do Switch) leva os caminhos do título. M13 (D): MODOS também na web.
  modes: 'modes',
  /** M13 (D): PERSONALIZAR (a web): a Personalizada com a partida do sofá. */
  custom: 'custom',
  surprise: 'surprise',
  bobo: 'bobo',
  lab: 'lab',
  settings: 'settings',
  tests: 'tests',
  quit: 'quit',
} as const;

/** M4 (fase 1): o lobby como a casa da LOCAL EDITION (GDD §3.6): sem Voltar, com os caminhos do título. */
export interface CouchHome {
  /** Há itens de teste da casca (o botão Testes). */
  readonly tests: boolean;
  /** O 1º aperto do Sair armou a saída: a linha embaixo do nome pede o 2º aperto (P6). */
  readonly quitArmed: boolean;
}

export interface CouchSeatView {
  /** O dispositivo ("Controle 2", "Teclado e mouse"); `null` = assento vago. */
  readonly device: string | null;
  /**
   * 0 = com o P1, 1 = contra; `null` no P1 e quando o modo não tem times. M9 (fase 3): no Sandbox com 3 ou 4 times, o
   * k-ésimo time depois do do P1, com o nome dele em `sideText` (no lugar do "Contra o P1").
   */
  readonly side: number | null;
  readonly sideText?: string;
  /** O controle do assento caiu (o assento fica guardado até ele voltar). */
  readonly disconnected: boolean;
  /** M3 (fase 1e): o ajuste do jogador ("Mira 1,2× · Y invertido"); `null` no P1 (usa os Ajustes) e nos vagos. */
  readonly tune?: string | null;
}

/** M13 (D): a partida em destaque no painel (o `game` monta pelo catálogo). */
export interface CouchMatchView {
  /** A miniatura do card do modo (`mode:<card>`). */
  readonly sprite: string;
  /** O nome do preset ("Imortais", "Sofá Zombies") ou o do card ("Times"). */
  readonly name: string;
  /** A posição na lista (0 = a 1ª) e o tamanho dela ("2/6"). */
  readonly index: number;
  readonly count: number;
}

export interface CouchState {
  /** Sempre 4 (os vagos com `device: null`). */
  readonly seats: readonly CouchSeatView[];
  /** A partida que o P1 escolheu: o resumo (M13: a linha de baixo do painel; o Training diz "1 jogador"). */
  readonly match: string;
  /** M13 (D): a miniatura, o nome e a posição da partida; ausente = só o resumo. */
  readonly matchView?: CouchMatchView;
  /** O teclado ainda não entrou (o cartão vago lembra do Enter). */
  readonly keyboardFree: boolean;
  /** M4 (fase 1): a casa da LOCAL EDITION; ausente = a tela "Jogar no sofá" do M3. */
  readonly home?: CouchHome;
  /**
   * M13 (Q2): um Joy-Con sozinho apertou A agora: a linha de apresentação vira o aviso "junte o par" (em vermelho),
   * por uns segundos. Ausente = a linha de sempre.
   */
  readonly note?: boolean;
  /**
   * M13 (E): a tela pedida (os Modos, a Personalizada) está chegando com o pedaço dos editores: a linha de apresentação
   * diz "Abrindo…" em âmbar, como a casa, até ela abrir.
   */
  readonly opening?: boolean;
}

/** M4 (fase 1): largura da coluna dos botões (a dos 4 cartões). M13 (D): a do sofá da web também. */
export const COUCH_HOME_WIDTH = 4 * 268 + 3 * 16;

/**
 * Largura e altura de um cartão (px de referência): os 4 lado a lado cabem em 1280. M13 (D): 290 → 246 (o painel da
 * partida com a miniatura entrou embaixo; o pior cartão, o P2 com lado, mira e as 3 ajudas, cabe com o piso da TV).
 */
export const COUCH_CARD = { width: 268, height: 246 } as const;

/** M13 (D): o painel da PARTIDA (px de referência): a miniatura a 4/3× (224×112), a área do ◀ n/N ▶. */
export const COUCH_MATCH = { height: 128, shot: { width: 224, height: 112 }, value: 150 } as const;
/**
 * M13 (D, revisão): a largura do texto do painel (o nome e o resumo), até antes do ◀: o painel menos o recuo, a
 * miniatura, o vão, a área do valor (com o respiro do botão) e uma folga. Com o piso da TV no 4:3, o resumo longo passava
 * por baixo da seta; agora o layout corta com "…".
 */
const COUCH_MATCH_TEXT = COUCH_HOME_WIDTH - 8 - COUCH_MATCH.shot.width - 20 - COUCH_MATCH.value - 14 - 12;

function homeButtons(home: CouchHome): UiNode[] {
  const wide = (id: string, key: 'couch.start' | 'menu.modes' | 'title.surprise', primary = false): UiNode => ({
    kind: 'button',
    id,
    text: { key },
    action: id,
    variant: primary ? 'primary' : 'secondary',
    ...(primary ? { autofocus: true } : {}),
    width: (COUCH_HOME_WIDTH - 2 * 16) / 3,
  });
  const small = (id: string, key: StringKey, danger = false): UiNode => ({
    kind: 'button',
    id,
    text: { key },
    action: id,
    variant: danger ? 'danger' : 'secondary',
    compact: true,
  });
  return [
    {
      kind: 'row',
      gap: 16,
      children: [wide('start', 'couch.start', true), wide('modes', 'menu.modes'), wide('surprise', 'title.surprise')],
    },
    {
      kind: 'row',
      id: 'more',
      gap: 12,
      children: [
        small('bobo', 'menu.bobo'),
        small('lab', 'menu.workshop'),
        small('settings', 'menu.settings'),
        ...(home.tests ? [small('tests', 'title.tests')] : []),
        // "Sair" curto: no 4:3 com o piso da TV, "Sair do jogo" passava da borda. A confirmação vai na linha de cima.
        small('quit', 'menu.quit', true),
      ],
    },
  ];
}

function seatCard(seat: CouchSeatView, k: number, keyboardFree: boolean): UiNode {
  const color = PLAYER_COLORS[k] as number;
  const joined = seat.device !== null;
  const lines: UiNode[] = [];
  const line = (id: string, text: TextContent, c: number): void => {
    lines.push({ kind: 'text', id: `seat${k}${id}`, text, style: 'body', color: c });
  };
  if (joined) {
    line('Device', { literal: seat.device }, COLORS.texto);
    if (seat.disconnected) line('Lost', { key: 'couch.disconnected' }, COLORS.perigo);
    else if (k === 0) line('Role', { key: 'couch.p1' }, COLORS.textoBaixo);
    else if (seat.side !== null) {
      const side: TextContent =
        seat.side > 0 && seat.sideText !== undefined
          ? { literal: seat.sideText }
          : { key: seat.side === 0 ? 'couch.side.with' : 'couch.side.against' };
      line('Side', side, COLORS.acao);
    }
    if (seat.tune) line('Tune', { literal: seat.tune }, COLORS.texto);
    if (k > 0 && seat.side !== null) line('HintSide', { key: 'couch.hint.side' }, COLORS.textoBaixo);
    if (k > 0 && seat.tune) line('HintTune', { key: 'couch.hint.tune' }, COLORS.textoBaixo);
    if (k > 0) line('HintLeave', { key: 'couch.hint.leave' }, COLORS.textoBaixo);
  } else {
    line('Join', { key: 'couch.join' }, COLORS.texto);
    if (keyboardFree) line('Keys', { key: 'couch.joinKeys' }, COLORS.textoBaixo);
  }
  return {
    kind: 'box',
    id: `seat${k}`,
    width: COUCH_CARD.width,
    height: COUCH_CARD.height,
    color: joined ? COLORS.chapa : COLORS.bunker,
    borderColor: joined ? color : COLORS.linha,
    border: joined ? 3 : 1,
    chamfer: true,
    padding: 16,
    children: [
      {
        kind: 'column',
        gap: 6,
        children: [
          {
            kind: 'row',
            gap: 12,
            align: 'center',
            children: [
              {
                kind: 'box',
                id: `seat${k}Icon`,
                width: 34,
                height: 34,
                icon: k,
                iconColor: joined ? color : withAlpha(color, 0.35),
                children: [],
              },
              {
                kind: 'text',
                id: `seat${k}Name`,
                text: { key: 'couch.player', params: { n: k + 1 } },
                style: 'heading',
                color: joined ? color : COLORS.textoBaixo,
              },
            ],
          },
          ...lines,
        ],
      },
    ],
  };
}

/**
 * M13 (D): o painel da PARTIDA: um botão-linha de opção do tamanho do painel (esquerda e direita trocam, as setas no
 * toque; o valor é a posição "2/6") e, por cima, a miniatura, o rótulo PARTIDA, o nome e o resumo. Sem `matchView`, o
 * nome fica de fora e o resumo sobe.
 */
function matchPanel(state: CouchState): UiNode {
  const M = COUCH_MATCH;
  const view = state.matchView;
  return {
    kind: 'box',
    id: 'card:match',
    width: COUCH_HOME_WIDTH,
    height: M.height,
    children: [
      {
        kind: 'button',
        id: 'match',
        text: { literal: '' },
        value:
          view !== undefined && view.count > 0
            ? { key: 'couch.count', params: { i: view.index + 1, n: view.count } }
            : { literal: '' },
        valueWidth: M.value,
        action: COUCH_ACTION.match,
        variant: 'secondary',
        width: COUCH_HOME_WIDTH,
        height: M.height,
      },
      {
        kind: 'row',
        anchor: 'left',
        x: 8,
        gap: 20,
        align: 'center',
        children: [
          {
            kind: 'box',
            id: 'matchShot',
            width: M.shot.width,
            height: M.shot.height,
            color: COLORS.linha,
            children: [{ kind: 'sprite', sprite: view?.sprite ?? '', width: M.shot.width, height: M.shot.height }],
          },
          {
            kind: 'column',
            gap: 4,
            children: [
              {
                kind: 'text',
                id: 'matchLabel',
                text: { key: 'couch.match' },
                style: 'label',
                color: COLORS.textoBaixo,
              },
              ...(view !== undefined
                ? [
                    {
                      kind: 'text',
                      id: 'matchName',
                      text: { literal: view.name },
                      style: 'heading',
                      color: COLORS.texto,
                      maxWidth: COUCH_MATCH_TEXT,
                    } as const,
                  ]
                : []),
              {
                kind: 'text',
                id: 'matchSummary',
                text: { literal: state.match },
                style: 'body',
                color: COLORS.textoBaixo,
                maxWidth: COUCH_MATCH_TEXT,
              },
            ],
          },
        ],
      },
    ],
  };
}

export const couchScreen: Screen<CouchState> = {
  id: 'couch',
  build(state) {
    if (state.home) return homeScreen(state, state.home);
    const button = (id: keyof typeof COUCH_ACTION, key: StringKey, width: number, primary = false): UiNode => ({
      kind: 'button',
      id,
      text: { key },
      action: COUCH_ACTION[id],
      variant: primary ? 'primary' : 'secondary',
      ...(primary ? { autofocus: true } : {}),
      width,
    });
    return {
      kind: 'box',
      id: 'root',
      color: COLORS.bunker,
      children: [
        {
          kind: 'column',
          id: 'main',
          anchor: 'center',
          gap: 12,
          children: [
            { kind: 'text', id: 'heading', text: { key: 'couch.title' }, style: 'heading', color: COLORS.texto },
            // M13 (Q2): o aviso do Joy-Con sozinho troca a linha de apresentação (sem empurrar os cartões).
            {
              kind: 'text',
              id: 'pitch',
              text: {
                key:
                  state.note === true ? 'couch.joyConSingle' : state.opening === true ? 'menu.opening' : 'couch.pitch',
              },
              style: 'body',
              color: state.note === true ? COLORS.perigo : state.opening === true ? COLORS.acao : COLORS.textoBaixo,
            },
            {
              kind: 'row',
              id: 'seats',
              gap: 16,
              children: state.seats.map((s, k) => seatCard(s, k, state.keyboardFree)),
            },
            {
              kind: 'column',
              id: 'actions',
              gap: 12,
              width: COUCH_HOME_WIDTH,
              align: 'stretch',
              children: [
                matchPanel(state),
                {
                  kind: 'row',
                  gap: 16,
                  // M13 (D): COMEÇAR · MODOS · PERSONALIZAR · VOLTAR (o PERSONALIZAR é o mais largo).
                  children: [
                    button('start', 'couch.start', 280, true),
                    button('modes', 'menu.modes', 244),
                    button('custom', 'couch.customize', 324),
                    button('back', 'menu.back', 224),
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
  },
};

/**
 * M4 (fase 1): o lobby da LOCAL EDITION. O Switch abre direto aqui (GDD §3.6): o logo, os 4 cartões, a partida (a
 * última e as de fábrica), COMEÇAR, Modos e Surpreenda-me, e embaixo, compactos, Meu Bobo, Oficina, Ajustes, Testes
 * (com itens da casca) e Sair. Sem Voltar: é a casa. M13 (D): o logo em blocos pela metade (o `game` desenha as letras
 * na caixa `logo`, como no título) no lugar do nome em texto.
 */
function homeScreen(state: CouchState, home: CouchHome): UiNode {
  return {
    kind: 'box',
    id: 'root',
    color: COLORS.bunker,
    children: [
      {
        kind: 'column',
        id: 'main',
        anchor: 'center',
        gap: 12,
        children: [
          { kind: 'box', id: 'logo', width: BLOCK_LOGO_SIZE.width / 2, height: BLOCK_LOGO_SIZE.height / 2 },
          {
            kind: 'text',
            id: 'pitch',
            // M13 (Q2): o aviso do Joy-Con sozinho também vai nesta linha (sem empurrar os cartões).
            text: {
              key: home.quitArmed
                ? 'lobby.quitArmed'
                : state.note === true
                  ? 'couch.joyConSingle'
                  : state.opening === true
                    ? 'menu.opening'
                    : 'lobby.pitch',
            },
            style: 'body',
            color:
              home.quitArmed || state.note === true
                ? COLORS.perigo
                : state.opening === true
                  ? COLORS.acao
                  : COLORS.textoBaixo,
          },
          {
            kind: 'row',
            id: 'seats',
            gap: 16,
            children: state.seats.map((s, k) => seatCard(s, k, state.keyboardFree)),
          },
          {
            kind: 'column',
            id: 'actions',
            gap: 12,
            width: COUCH_HOME_WIDTH,
            align: 'stretch',
            children: [matchPanel(state), ...homeButtons(home)],
          },
        ],
      },
    ],
  };
}
