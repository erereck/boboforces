import { COLORS, PLAYER_COLORS, withAlpha } from '../tokens.ts';
import type { StringKey } from '../strings.pt-BR.ts';
import type { Screen, TextContent, UiNode } from '../tree.ts';

/**
 * M3 (fase 1b): a tela "Jogar no sofá" (GDD §3.6, gameplay.md §10.6). Quatro cartões, um por assento: vago mostra
 * "Aperte A para entrar"; ocupado mostra o símbolo e a cor do jogador (P1 ▲, P2 ●, P3 ■, P4 ◆), o dispositivo e o
 * lado. O P1 escolhe a partida e começa; os outros trocam o próprio lado e saem com o voltar (a tela lê cada dispositivo).
 */
export const COUCH_ACTION = {
  match: 'match',
  start: 'start',
  back: 'back',
  // M4 (fase 1): a LOCAL EDITION (o lobby é a casa do Switch) leva os caminhos do título.
  modes: 'modes',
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

export interface CouchState {
  /** Sempre 4 (os vagos com `device: null`). */
  readonly seats: readonly CouchSeatView[];
  /** A partida que o P1 escolheu (o resumo do preset). */
  readonly match: string;
  /** O teclado ainda não entrou (o cartão vago lembra do Enter). */
  readonly keyboardFree: boolean;
  /** M4 (fase 1): a casa da LOCAL EDITION; ausente = a tela "Jogar no sofá" do M3. */
  readonly home?: CouchHome;
  /**
   * M13 (Q2): um Joy-Con sozinho apertou A agora: a linha de apresentação vira o aviso "junte o par" (em vermelho),
   * por uns segundos. Ausente = a linha de sempre.
   */
  readonly note?: boolean;
}

/** M4 (fase 1): largura da coluna dos botões do lobby da casa (a dos 4 cartões). */
export const COUCH_HOME_WIDTH = 4 * 268 + 3 * 16;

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

/** Largura e altura de um cartão (px de referência): os 4 lado a lado cabem em 1280. */
export const COUCH_CARD = { width: 268, height: 290 } as const;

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
    padding: 18,
    children: [
      {
        kind: 'column',
        gap: 10,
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

export const couchScreen: Screen<CouchState> = {
  id: 'couch',
  build(state) {
    if (state.home) return homeScreen(state, state.home);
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
            { kind: 'text', id: 'heading', text: { key: 'couch.title' }, style: 'title', color: COLORS.texto },
            // M13 (Q2): o aviso do Joy-Con sozinho troca a linha de apresentação (sem empurrar os cartões).
            {
              kind: 'text',
              id: 'pitch',
              text: { key: state.note === true ? 'couch.joyConSingle' : 'couch.pitch' },
              style: 'body',
              color: state.note === true ? COLORS.perigo : COLORS.textoBaixo,
            },
            { kind: 'box', height: 6 },
            {
              kind: 'row',
              id: 'seats',
              gap: 16,
              children: state.seats.map((s, k) => seatCard(s, k, state.keyboardFree)),
            },
            { kind: 'box', height: 10 },
            {
              kind: 'column',
              id: 'actions',
              gap: 12,
              width: 760,
              align: 'stretch',
              children: [
                {
                  kind: 'button',
                  id: 'match',
                  text: { key: 'couch.match' },
                  value: { literal: state.match },
                  valueWidth: 540,
                  action: COUCH_ACTION.match,
                  variant: 'secondary',
                },
                {
                  kind: 'row',
                  gap: 16,
                  children: [
                    {
                      kind: 'button',
                      id: 'start',
                      text: { key: 'couch.start' },
                      action: COUCH_ACTION.start,
                      variant: 'primary',
                      autofocus: true,
                      width: 372,
                    },
                    {
                      kind: 'button',
                      id: 'back',
                      text: { key: 'menu.back' },
                      action: COUCH_ACTION.back,
                      variant: 'secondary',
                      width: 372,
                    },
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
 * M4 (fase 1): o lobby da LOCAL EDITION. O Switch abre direto aqui (GDD §3.6): o nome do jogo, os 4 cartões, a partida
 * (a última e as de fábrica), COMEÇAR, Modos e Surpreenda-me, e embaixo, compactos, Meu Bobo, Laboratório, Ajustes,
 * Testes (com itens da casca) e Sair do jogo. Sem Voltar: é a casa.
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
          { kind: 'text', id: 'heading', text: { key: 'title.logo' }, style: 'heading', color: COLORS.texto },
          {
            kind: 'text',
            id: 'pitch',
            // M13 (Q2): o aviso do Joy-Con sozinho também vai nesta linha (sem empurrar os cartões).
            text: {
              key: home.quitArmed ? 'lobby.quitArmed' : state.note === true ? 'couch.joyConSingle' : 'lobby.pitch',
            },
            style: 'body',
            color: home.quitArmed || state.note === true ? COLORS.perigo : COLORS.textoBaixo,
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
              {
                kind: 'button',
                id: 'match',
                text: { key: 'couch.match' },
                value: { literal: state.match },
                valueWidth: 800,
                action: COUCH_ACTION.match,
                variant: 'secondary',
              },
              ...homeButtons(home),
            ],
          },
        ],
      },
    ],
  };
}
