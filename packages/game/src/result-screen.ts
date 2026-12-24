import type { RawInputState } from '@boboforces/input';
import {
  COLORS,
  DRAW_FLOATS_PER_COMMAND,
  enterProgress,
  enterSlidePx,
  MOTION,
  t,
  type DrawList,
  type LayoutResult,
  type Screen,
  type StringKey,
  type UiNode,
} from '@boboforces/ui';

/** M2 (fase 2e): ações da tela de resultado (gameplay.md §2.2). */
export const RESULT_ACTION = {
  again: 'again',
  easier: 'easier',
  harder: 'harder',
  changeRules: 'changeRules',
  savePreset: 'savePreset',
  saveWorkshop: 'saveWorkshop',
  /** M2 (fase 5e): no Tryhard, "Mais difícil" vira "Abrir Laboratório" (gameplay.md §6.6). */
  lab: 'lab',
  quit: 'quit',
  /** M13 (Q4): "Outro modo" (volta aos Modos; a frente E liga ao hub novo). */
  otherMode: 'otherMode',
  /** M13 (Q4): "Calibrar mira" (o compacto do resultado da 1ª partida no controle ou no toque). */
  calibrate: 'calibrate',
} as const;

/** M13 (Q4): uma linha da tabela do resultado do sofá (um por jogador local, na ordem dos assentos), já em texto. */
export interface CouchResultRow {
  /** O assento 0..3 (o símbolo ▲ ● ■ ◆ e a cor P1–P4). */
  readonly seat: number;
  readonly name: string;
  readonly color: number;
  readonly kills: number;
  readonly deaths: number;
  /** "34%" ou "—". */
  readonly accuracy: string;
  readonly streak: number;
  /** O MVP da partida (a linha em âmbar). */
  readonly best?: boolean;
  /** M14 (T): no Gun Game, as facadas ("2 / 1": deu e levou) e a arma que mais travou, no lugar da precisão e da sequência. */
  readonly stabs?: string;
  readonly stuck?: string;
}

/** M14 (T): o Gun Game no resultado: o tempo em cada arma, em barras, e as frases já prontas. */
export interface LadderResult {
  /** Segundos em cada degrau (0 = pulou ou não chegou). */
  readonly seconds: readonly number[];
  /** O degrau mais rápido (verde) e o mais demorado (vermelho); -1 = nenhum. */
  readonly fastest: number;
  readonly slowest: number;
  /** "Mais rápida: Buzzer, 4 s · Mais demorada: Pinpoint, 41 s". */
  readonly line: string;
  /** "Facadas: deu 2, levou 1" (`''` = sem facada na partida). */
  readonly stabs: string;
}

/** O que a tela mostra, já em texto (o `game` resolve os nomes e as contas de `summarizeMatch`). */
export interface ResultScreenData {
  /** Título: "Vitória!", "Derrota", "Empate" ou "Normal Bob venceu" (FFA). */
  readonly title: string;
  readonly titleColor: number;
  readonly own: number;
  readonly other: number;
  /** M3 (fase 2d): no lugar do placar ("Onda 7"); ausente = o placar `own × other`. */
  readonly scoreLine?: string;
  readonly mvp: string;
  /** `''` = ninguém. */
  readonly nemesis: string;
  readonly nemesisKills: number;
  /** M8 (fase 4): a rivalidade com o Nêmesis guardado ("Na rivalidade: te pegou 12, você 4 · 3 partidas"). */
  readonly rivalry?: string;
  readonly victim: string;
  readonly victimKills: number;
  readonly kills: number;
  /** "34%" ou "—". */
  readonly accuracy: string;
  readonly bestStreak: number;
  /** "Mira torta: Normal Bob". */
  readonly prizes: readonly string[];
  /** Nível rápido dos bots adversários agora ("Normal"). */
  readonly level: string;
  readonly canEasier: boolean;
  readonly canHarder: boolean;
  /** Derrota feia: o foco começa em "Mais fácil" (GDD §3.8). */
  readonly focusEasier: boolean;
  /** M2 (fase 4e): o preset desta partida já foi salvo (o botão vira "Preset salvo", desligado). */
  readonly presetSaved?: boolean;
  /** M2 (fase 5e): o Nêmesis já foi salvo na Oficina (o botão vira "Salvo na Oficina", desligado). */
  readonly nemesisSaved?: boolean;
  /** M2 (fase 5e): no Tryhard, "Mais difícil" vira "Abrir Laboratório". */
  readonly openLab?: boolean;
  /** M2 (fase 4g): o recorde que a partida bateu (o título dos números vira "Recorde!", em âmbar). */
  readonly record?: 'kills' | 'streak' | 'both';
  /** M5 (fase 4c): partida online: embaixo, só Voltar à sala (a próxima partida é o host quem escolhe, na sala). */
  readonly online?: boolean;
  /** M13 (Q2): o amigo online volta sozinho: "Voltando à sala em 20 s" embaixo do botão; ausente = sem a linha. */
  readonly onlineReturn?: string;
  /**
   * M7 (fase 9): o Aquário só assistido: sem o Nêmesis, o Freguês e os seus números (ninguém jogou). Com `scoreLine`
   * vazio, sem a linha do placar (o FFA e o Royale, em que o "0 × 0" não diz nada).
   */
  readonly watching?: boolean;
  /** M9 (fase 3): o Bobo Sandbox: o preset é um Cenário ("Salvar Cenário", "Cenário salvo"). */
  readonly scenario?: boolean;
  /** M12 (fase 2): o MVP é você (a linha em âmbar). */
  readonly mvpIsYou?: boolean;
  /** M12 (fase 2, playtest): o placar é de times ("Seu time 10 × 14": o "10 × 14" sozinho não dizia qual era o seu). */
  readonly teamScore?: boolean;
  /**
   * M12 (fase 2): os botões travados e esmaecidos (os primeiros ~0,5 s: o pulo ou o agachar que ainda vinha da partida
   * acionava o "De novo").
   */
  readonly locked?: boolean;
  /**
   * M13 (Q4): a média das partidas de antes (o `stats.totals` antes de somar esta, da 3ª partida em diante): "Média: 3,1
   * abates · 31%", embaixo dos seus números. Ausente = sem a linha.
   */
  readonly average?: string;
  /** M13 (Q4): foi um passeio (vitória por 2× o placar e K/D ≥ 2): "Fácil demais? Mais difícil." e o foco nele. */
  readonly harderHint?: boolean;
  /** M13 (Q4): o botão "Outro modo" (fora do online e do Aquário só assistido; no Sandbox também). */
  readonly otherMode?: boolean;
  /** M13 (Q4): o "Calibrar mira" compacto ao lado dos seus números (a 1ª partida no controle ou no toque). */
  readonly calibrate?: boolean;
  /**
   * M13 (Q4): o sofá com 2 ou mais jogadores: a tabela de cada um (no lugar do Nêmesis, do Freguês e dos números do P1,
   * que eram só dele).
   */
  readonly couch?: readonly CouchResultRow[];
  /** M14 (T): a sua escada do Gun Game (com 1 jogador). */
  readonly ladder?: LadderResult;
  /**
   * M13 (Q4): a tela apertada (o toque, em que os botões compactos sobem a 44 px): sem os respiros, as linhas mais
   * juntas e no máximo 2 prêmios (com tudo, a coluna passava da altura do celular).
   */
  readonly tight?: boolean;
}

const RECORD_TITLE = {
  kills: 'result.recordKills',
  streak: 'result.recordStreak',
  both: 'result.recordBoth',
} as const satisfies Record<NonNullable<ResultScreenData['record']>, StringKey>;

function line(id: string, key: StringKey, params: Record<string, string | number>, color: number = COLORS.texto) {
  return { kind: 'text', id, text: { key, params }, style: 'body', color, textAlign: 'center' } as UiNode;
}

function button(id: string, key: StringKey, action: string, extra: Partial<UiNode> = {}, locked = false): UiNode {
  return {
    kind: 'button',
    id,
    text: { key },
    action,
    variant: 'secondary',
    ...extra,
    ...(locked ? { disabled: true, autofocus: false } : {}),
  } as UiNode;
}

/**
 * M5 (fase 4c): a fileira de baixo do resultado de uma partida online. M13 (Q2): `back` = a linha "Voltando à sala em
 * 20 s" ao lado do botão (o amigo volta sozinho).
 */
function onlineActions(locked = false, back = ''): UiNode {
  return {
    kind: 'row',
    id: 'actions',
    gap: 12,
    align: 'center',
    children: [
      button('quit', 'result.backToRoom', RESULT_ACTION.quit, { variant: 'primary', autofocus: true }, locked),
      ...(back !== ''
        ? [{ kind: 'text', id: 'backIn', text: { literal: back }, style: 'caption', color: COLORS.textoBaixo }]
        : []),
    ],
  } as UiNode;
}

/**
 * M13 (Q4): o rótulo dos seus números com a média das partidas de antes ao lado ("SEUS NÚMEROS  Média: 3,1 abates ·
 * 31%"), numa linha só (a coluna do resultado não cabia mais uma linha no celular).
 */
function numbersTitleRow(d: Readonly<ResultScreenData>): UiNode {
  const title = {
    kind: 'text',
    id: 'numbersTitle',
    text: { key: d.record ? RECORD_TITLE[d.record] : 'result.numbersTitle' },
    style: 'label',
    color: d.record ? COLORS.acao : COLORS.textoBaixo,
  } as UiNode;
  if (d.average === undefined) return title;
  return {
    kind: 'row',
    id: 'numbersTitleRow',
    align: 'center',
    gap: 12,
    children: [
      title,
      { kind: 'text', id: 'average', text: { literal: d.average }, style: 'caption', color: COLORS.textoBaixo },
    ],
  } as UiNode;
}

/**
 * M13 (Q4): os prêmios bobos: o rótulo à esquerda e as linhas (âmbar) numa coluna ao lado, em vez de uma linha a mais
 * para o rótulo. Apertado (o toque, com os botões de 44 px), no máximo 2 (1 com o "Calibrar mira", que também é um
 * botão de 44 px).
 */
function prizesRow(d: Readonly<ResultScreenData>): UiNode[] {
  if (d.prizes.length === 0) return [];
  // M14 (T): a escada do Gun Game fica no lugar de um prêmio.
  const room = (d.tight !== true ? 3 : d.calibrate === true ? 1 : 2) - (d.ladder !== undefined ? 1 : 0);
  if (room <= 0) return [];
  const prizes = d.prizes.slice(0, room);
  return [
    {
      kind: 'row',
      id: 'prizesRow',
      align: 'start',
      gap: 14,
      children: [
        {
          kind: 'text',
          id: 'prizesTitle',
          text: { key: 'result.prizesTitle' },
          style: 'label',
          color: COLORS.textoBaixo,
        },
        {
          kind: 'column',
          id: 'prizes',
          gap: 2,
          children: prizes.map(
            (p, i) =>
              ({ kind: 'text', id: `prize${i}`, text: { literal: p }, style: 'body', color: COLORS.acao }) as UiNode,
          ),
        },
      ],
    } as UiNode,
  ];
}

/**
 * M13 (Q4): a linha dos seus números; na 1ª partida no controle ou no toque, com o "Calibrar mira" compacto ao lado
 * (como o "Salvar na Oficina" ao lado do Nêmesis).
 */
function numbersRow(d: Readonly<ResultScreenData>, lock: boolean): UiNode {
  const numbers = line('numbers', 'result.numbers', { kills: d.kills, accuracy: d.accuracy, streak: d.bestStreak });
  if (d.calibrate !== true || d.online === true) return numbers;
  return {
    kind: 'row',
    id: 'numbersRow',
    align: 'center',
    gap: 12,
    children: [numbers, button('calibrate', 'result.calibrate', RESULT_ACTION.calibrate, { compact: true }, lock)],
  } as UiNode;
}

/** M14 (T): a altura da barra mais alta e a largura da fileira de barras (px de referência; apertado, mais baixa). */
const LADDER_BARS = { height: 34, tightHeight: 22, width: 460, gap: 3, floor: 3 } as const;

/** M14 (T): a escada do Gun Game: uma barra por arma (o tempo nela), a mais rápida e a que mais travou, e as facadas. */
function ladderSection(l: LadderResult, tight: boolean): UiNode[] {
  const n = l.seconds.length;
  const top = Math.max(1, ...l.seconds);
  const tall = tight ? LADDER_BARS.tightHeight : LADDER_BARS.height;
  const w = Math.min(24, Math.floor((LADDER_BARS.width - (n - 1) * LADDER_BARS.gap) / n));
  const text = (id: string, literal: string, style: 'label' | 'caption' | 'body', color: number): UiNode =>
    ({ kind: 'text', id, text: { literal }, style, color, textAlign: 'center' }) as UiNode;
  return [
    {
      kind: 'row',
      id: 'ladderTitleRow',
      align: 'center',
      gap: 12,
      children: [
        text('ladderTitle', t('result.gg.title' as StringKey), 'label', COLORS.textoBaixo),
        ...(l.stabs !== '' ? [text('ladderStabs', l.stabs, 'caption', COLORS.texto)] : []),
      ],
    } as UiNode,
    {
      kind: 'row',
      id: 'ladderBars',
      align: 'end',
      gap: LADDER_BARS.gap,
      height: tall,
      children: l.seconds.map(
        (s, i) =>
          ({
            kind: 'box',
            id: `rung${i}`,
            width: w,
            height: Math.max(LADDER_BARS.floor, Math.round((tall * s) / top)),
            color:
              s <= 0
                ? COLORS.linhaForte
                : i === l.fastest
                  ? COLORS.ok
                  : i === l.slowest
                    ? COLORS.perigo
                    : COLORS.textoBaixo,
          }) as UiNode,
      ),
    } as UiNode,
    ...(l.line !== '' ? [text('ladderLine', l.line, 'body', COLORS.texto)] : []),
  ];
}

/** M13 (Q4): as colunas da tabela do sofá: largura (px de referência) e o título. */
const COUCH_COLUMNS = [
  { id: 'name', width: 220, key: 'result.couch.col.player' },
  { id: 'kills', width: 96, key: 'result.zombies.col.kills' },
  { id: 'deaths', width: 96, key: 'result.couch.col.deaths' },
  { id: 'accuracy', width: 120, key: 'result.couch.col.accuracy' },
  { id: 'streak', width: 120, key: 'result.couch.col.streak' },
] as const satisfies readonly { id: string; width: number; key: StringKey }[];

/** O símbolo do jogador (▲ ● ■ ◆) antes do nome, do tamanho da linha. */
const COUCH_ICON = 22;

/**
 * M13 (Q4): o resultado do sofá por jogador: uma linha por assento (o símbolo e o nome na cor dele, abates, mortes,
 * precisão e a maior sequência); o MVP em âmbar.
 */
function couchTable(rows: readonly CouchResultRow[]): UiNode[] {
  // M14 (T): no Gun Game, as facadas e a arma que mais travou dizem mais que a precisão e a sequência.
  const ladder = rows.some((r) => r.stuck !== undefined);
  const heads: readonly StringKey[] = ladder
    ? [
        ...COUCH_COLUMNS.slice(0, 3).map((c) => c.key),
        'result.gg.col.stabs' as StringKey,
        'result.gg.col.stuck' as StringKey,
      ]
    : COUCH_COLUMNS.map((c) => c.key);
  const lastW = ladder ? 200 : COUCH_COLUMNS[4].width;
  const head: UiNode = {
    kind: 'row',
    id: 'couchHead',
    gap: 4,
    align: 'center',
    children: [
      { kind: 'box', width: COUCH_ICON, height: COUCH_ICON } as UiNode,
      ...COUCH_COLUMNS.map((c, i) =>
        cell(`ch-${c.id}`, i === 4 ? lastW : c.width, t(heads[i]!), COLORS.textoBaixo, i === 0),
      ),
    ],
  } as UiNode;
  return [
    head,
    ...rows.slice(0, 4).map(
      (r, k) =>
        ({
          kind: 'row',
          id: `couch${k}`,
          gap: 4,
          align: 'center',
          children: [
            { kind: 'box', width: COUCH_ICON, height: COUCH_ICON, icon: r.seat, iconColor: r.color } as UiNode,
            cell(`c${k}-name`, COUCH_COLUMNS[0].width, r.name, r.color, true),
            cell(`c${k}-kills`, COUCH_COLUMNS[1].width, String(r.kills), r.best ? COLORS.acao : COLORS.texto, false),
            cell(`c${k}-deaths`, COUCH_COLUMNS[2].width, String(r.deaths), COLORS.texto, false),
            cell(`c${k}-accuracy`, COUCH_COLUMNS[3].width, r.stabs ?? r.accuracy, COLORS.texto, false),
            cell(`c${k}-streak`, lastW, r.stuck ?? String(r.streak), COLORS.texto, false),
          ],
        }) as UiNode,
    ),
  ];
}

/**
 * Resultado, para ler em até 10 s: vencedor e placar, MVP, Nêmesis (com "Salvar na Oficina", desligado até a fase 5),
 * Freguês, os 3 números e até 3 prêmios bobos; embaixo, De novo · Mais fácil · Mais difícil e Mudar regras · Salvar
 * preset (desligados até a fase 4) · Sair. Tudo navegável no D-pad.
 */
export const resultScreen: Screen<ResultScreenData> = {
  id: 'result',
  build(d) {
    const lock = d.locked === true;
    /** M13 (Q4): o convite do passeio vale só com o Mais difícil de verdade (no Tryhard ele é o Abrir Oficina). */
    const harder = d.harderHint === true && d.canHarder && d.openLab !== true && d.online !== true;
    const nemesis: UiNode[] =
      d.nemesis !== ''
        ? [
            {
              kind: 'row',
              id: 'nemesisRow',
              align: 'center',
              gap: 12,
              // M12 (fase 2, revisão): o "Salvar na Oficina" compacto ao lado da linha (na fileira de baixo, os 4 botões
              // passavam da tela; e vale também no online).
              children: [
                line('nemesis', 'result.nemesis', { name: d.nemesis, n: d.nemesisKills }),
                button(
                  'saveWorkshop',
                  d.nemesisSaved ? 'result.nemesisSaved' : 'result.saveWorkshop',
                  RESULT_ACTION.saveWorkshop,
                  { disabled: d.nemesisSaved === true, compact: true },
                  lock,
                ),
              ],
            } as UiNode,
            ...(d.rivalry !== undefined && !(d.tight === true && d.ladder !== undefined)
              ? [
                  {
                    kind: 'text',
                    id: 'rivalry',
                    text: { literal: d.rivalry },
                    style: 'caption',
                    color: COLORS.acao,
                    textAlign: 'center',
                  } as UiNode,
                ]
              : []),
          ]
        : [line('nemesis', 'result.noNemesis', {}, COLORS.textoBaixo)];
    // M13 (Q4): apertado (o toque: os botões compactos sobem a 44 px), sem os respiros e com as linhas mais juntas.
    const tight = d.tight === true;
    const spacer: UiNode[] = tight ? [] : [{ kind: 'box', height: 6 } as UiNode];
    // M14 (T): em volta da escada e entre o convite para subir e os botões, um respiro mesmo na tela apertada.
    const breath: UiNode[] = tight ? [{ kind: 'box', height: 3 } as UiNode] : [];
    // (com o "Calibrar mira" da 1ª partida, a coluna apertada não tem altura para o da escada)
    const around = d.calibrate === true ? [] : breath;
    return {
      kind: 'box',
      id: 'root',
      color: COLORS.veu,
      children: [
        {
          kind: 'column',
          id: 'main',
          anchor: 'center',
          align: 'center',
          width: 760,
          gap: tight ? 4 : 8,
          children: [
            { kind: 'text', id: 'title', text: { literal: d.title }, style: 'title', color: d.titleColor },
            ...(d.scoreLine === ''
              ? []
              : [
                  {
                    kind: 'text',
                    id: 'score',
                    text:
                      d.scoreLine !== undefined
                        ? { literal: d.scoreLine }
                        : {
                            key: d.teamScore === true ? 'result.scoreTeam' : 'result.score',
                            params: { own: d.own, other: d.other },
                          },
                    style: 'heading',
                    color: COLORS.texto,
                  } as UiNode,
                ]),
            // M14 (T): no Gun Game, sem o nível dos bots ("nível" ali é a escada, e a altura é das barras).
            ...(d.ladder !== undefined ? [] : [line('level', 'result.level', { level: d.level }, COLORS.textoBaixo)]),
            ...spacer,
            d.mvp !== ''
              ? line('mvp', 'result.mvp', { name: d.mvp }, d.mvpIsYou === true ? COLORS.acao : COLORS.texto)
              : line('mvp', 'result.noMvp', {}, COLORS.textoBaixo),
            ...(d.watching === true
              ? []
              : d.couch !== undefined && d.couch.length > 1
                ? [...spacer, ...couchTable(d.couch)]
                : [
                    ...nemesis,
                    // M14 (T): no Gun Game, a escada no lugar do Freguês.
                    ...(d.ladder !== undefined
                      ? [...around, ...ladderSection(d.ladder, tight), ...around]
                      : [
                          d.victim !== ''
                            ? line('victim', 'result.victim', { name: d.victim, n: d.victimKills })
                            : line('victim', 'result.noVictim', {}, COLORS.textoBaixo),
                        ]),
                    ...spacer,
                    // M13 (Q4): a média das partidas de antes ao lado do rótulo (da 3ª partida em diante).
                    numbersTitleRow(d),
                    numbersRow(d, lock),
                  ]),
            ...prizesRow(d),
            // M13 (Q4): depois de um passeio, o convite para subir (e o foco vai para o Mais difícil).
            ...(harder
              ? [
                  {
                    kind: 'text',
                    id: 'harderHint',
                    text: { key: 'result.harderHint' },
                    style: 'caption',
                    color: COLORS.acao,
                    textAlign: 'center',
                  } as UiNode,
                  ...breath,
                ]
              : tight
                ? []
                : [{ kind: 'box', height: 10 } as UiNode]),
            ...(d.online === true
              ? [onlineActions(lock, d.onlineReturn)]
              : [
                  // M13 (Q3b): as duas fileiras de botões num laço: ↓ na de baixo volta à de cima (o Jogar de novo), ↑ na
                  // de cima vai à de baixo (o Salvar na Oficina e o Calibrar mira, mais em cima, ficam fora da volta).
                  {
                    kind: 'column',
                    id: 'buttonRows',
                    align: 'center',
                    gap: tight ? 4 : 8,
                    wrap: true,
                    children: [
                      {
                        kind: 'row',
                        id: 'actions',
                        gap: 12,
                        children: [
                          button(
                            'again',
                            'result.again',
                            RESULT_ACTION.again,
                            { variant: 'primary', autofocus: !d.focusEasier && !harder },
                            lock,
                          ),
                          button(
                            'easier',
                            'result.easier',
                            RESULT_ACTION.easier,
                            // M13 (Q4, revisão): um foco só (o passeio ganha da dica da derrota feia de antes).
                            { disabled: !d.canEasier, autofocus: d.focusEasier && d.canEasier && !harder },
                            lock,
                          ),
                          d.openLab
                            ? button('harder', 'result.openLab', RESULT_ACTION.lab, {}, lock)
                            : button(
                                'harder',
                                'result.harder',
                                RESULT_ACTION.harder,
                                { disabled: !d.canHarder, autofocus: harder },
                                lock,
                              ),
                          // M13 (Q4): outro modo sem passar pelo título (a frente E liga ao hub de Modos). Na fileira de
                          // cima, a de jogar de novo: na de baixo, com 4 botões, passava da tela.
                          ...(d.otherMode === true
                            ? [button('otherMode', 'result.otherMode', RESULT_ACTION.otherMode, {}, lock)]
                            : []),
                        ],
                      } as UiNode,
                      {
                        kind: 'row',
                        id: 'more',
                        gap: 12,
                        children: [
                          button('changeRules', 'result.changeRules', RESULT_ACTION.changeRules, {}, lock),
                          d.presetSaved
                            ? button(
                                'savePreset',
                                d.scenario === true ? 'result.scenarioSaved' : 'result.presetSaved',
                                RESULT_ACTION.savePreset,
                                { disabled: true },
                              )
                            : button(
                                'savePreset',
                                d.scenario === true ? 'result.saveScenario' : 'result.savePreset',
                                RESULT_ACTION.savePreset,
                                {},
                                lock,
                              ),
                          button('quit', 'result.quit', RESULT_ACTION.quit, { variant: 'danger' }, lock),
                        ],
                      } as UiNode,
                    ],
                  } as UiNode,
                ]),
          ],
        },
      ],
    };
  },
};

/** M3 (fase 6a): uma linha da tabela do resultado do Bobo Zombies, já em texto. */
export interface ZombiesResultRow {
  readonly name: string;
  readonly color: number;
  readonly points: number;
  readonly kills: number;
  readonly headKills: number;
  readonly downs: number;
  readonly revives: number;
}

/** M3 (fase 6a): o que o resultado do Bobo Zombies mostra. */
export interface ZombiesResultData {
  /** "Sobreviveram às 10 ondas!" ou "Caíram na onda 7". */
  readonly title: string;
  readonly titleColor: number;
  /** "Base Abandonada · 10 ondas · 2 jogadores". */
  readonly config: string;
  /** "Recorde nesta configuração: onda 9", "Novo recorde! Antes: onda 6" ou "Primeira partida nesta configuração". */
  readonly record: string;
  /** O recorde caiu agora (a linha fica em âmbar). */
  readonly newRecord: boolean;
  readonly rows: readonly ZombiesResultRow[];
  readonly presetSaved?: boolean;
  /** M5 (fase 4c): partida online: só Voltar à sala. */
  readonly online?: boolean;
  /** M13 (Q2): ver `ResultScreenData.onlineReturn`. */
  readonly onlineReturn?: string;
  /** M12 (fase 2): os botões travados e esmaecidos nos primeiros ~0,5 s (como no `ResultScreenData`). */
  readonly locked?: boolean;
}

/** As colunas da tabela: largura (px de referência) e o título. */
const ZOMBIES_COLUMNS = [
  { id: 'name', width: 230, key: 'result.zombies.col.name' },
  { id: 'points', width: 100, key: 'result.zombies.col.points' },
  { id: 'kills', width: 90, key: 'result.zombies.col.kills' },
  { id: 'heads', width: 110, key: 'result.zombies.col.heads' },
  { id: 'downs', width: 80, key: 'result.zombies.col.downs' },
  { id: 'revives', width: 100, key: 'result.zombies.col.revives' },
] as const satisfies readonly { id: string; width: number; key: StringKey }[];

function cell(id: string, width: number, text: string, color: number, left: boolean): UiNode {
  return {
    kind: 'text',
    id,
    width,
    text: { literal: text },
    style: 'body',
    color,
    textAlign: left ? 'left' : 'center',
  } as UiNode;
}

/**
 * M3 (fase 6a): o resultado do Bobo Zombies (gameplay.md "Bobo Zombies": recorde de onda por mapa e configuração): a
 * onda, a configuração, o recorde e uma linha por bobo do time (pontos, abates, na cabeça, caídas, quantos levantou);
 * embaixo, De novo · Mudar regras · Salvar preset · Sair. Sem Nêmesis, prêmios nem nível (não há bot adversário).
 */
export const zombiesResultScreen: Screen<ZombiesResultData> = {
  id: 'result-zombies',
  build(d) {
    const lock = d.locked === true;
    const header: UiNode = {
      kind: 'row',
      id: 'tableHead',
      gap: 4,
      children: ZOMBIES_COLUMNS.map((c, i) => cell(`h-${c.id}`, c.width, t(c.key), COLORS.textoBaixo, i === 0)),
    } as UiNode;
    const rows: UiNode[] = d.rows.map(
      (r, k) =>
        ({
          kind: 'row',
          id: `row${k}`,
          gap: 4,
          children: [
            cell(`r${k}-name`, ZOMBIES_COLUMNS[0].width, r.name, r.color, true),
            cell(`r${k}-points`, ZOMBIES_COLUMNS[1].width, String(r.points), COLORS.acao, false),
            cell(`r${k}-kills`, ZOMBIES_COLUMNS[2].width, String(r.kills), COLORS.texto, false),
            cell(`r${k}-heads`, ZOMBIES_COLUMNS[3].width, String(r.headKills), COLORS.texto, false),
            cell(`r${k}-downs`, ZOMBIES_COLUMNS[4].width, String(r.downs), COLORS.texto, false),
            cell(`r${k}-revives`, ZOMBIES_COLUMNS[5].width, String(r.revives), COLORS.texto, false),
          ],
        }) as UiNode,
    );
    return {
      kind: 'box',
      id: 'root',
      color: COLORS.veu,
      children: [
        {
          kind: 'column',
          id: 'main',
          anchor: 'center',
          align: 'center',
          width: 760,
          gap: 10,
          children: [
            { kind: 'text', id: 'title', text: { literal: d.title }, style: 'title', color: d.titleColor },
            {
              kind: 'text',
              id: 'config',
              text: { literal: d.config },
              style: 'body',
              color: COLORS.textoBaixo,
              textAlign: 'center',
            },
            {
              kind: 'text',
              id: 'record',
              text: { literal: d.record },
              // Grande só quando o recorde cai agora.
              style: d.newRecord ? 'heading' : 'body',
              color: d.newRecord ? COLORS.acao : COLORS.texto,
              textAlign: 'center',
            },
            { kind: 'box', height: 6 },
            header,
            ...rows,
            { kind: 'box', height: 10 },
            d.online === true
              ? onlineActions(lock, d.onlineReturn)
              : {
                  kind: 'row',
                  id: 'actions',
                  gap: 12,
                  children: [
                    button('again', 'result.again', RESULT_ACTION.again, { variant: 'primary', autofocus: true }, lock),
                    button('changeRules', 'result.changeRules', RESULT_ACTION.changeRules, {}, lock),
                    d.presetSaved
                      ? button('savePreset', 'result.presetSaved', RESULT_ACTION.savePreset, { disabled: true })
                      : button('savePreset', 'result.savePreset', RESULT_ACTION.savePreset, {}, lock),
                    button('quit', 'result.quit', RESULT_ACTION.quit, { variant: 'danger' }, lock),
                  ],
                },
          ],
        },
      ],
    };
  },
};

/** "Mira torta: Normal Bob" (montado uma vez, no fim da partida). */
export function prizeLine(prize: string, name: string): string {
  return t('result.prizeLine', { prize: t(`prize.${prize}` as StringKey), name });
}

/** M13 (Q4): o que a cena sabe da partida para as linhas novas do resultado. */
export interface ResultExtrasInput {
  /** A linha da média (`averageLine`), ou `null` (antes da 3ª partida, no sofá, sem gravar). */
  readonly average: string | null;
  /** Foi um passeio (`MatchSummary.stomp`). */
  readonly stomp: boolean;
  /** Fora do online e do Aquário só assistido. */
  readonly offline: boolean;
  /** A 1ª partida terminada do aparelho, com 1 jogador. */
  readonly firstMatch: boolean;
  /** Jogando no controle ou no toque (a mira que mais pede calibração). */
  readonly aimDevice: boolean;
  /** As linhas do sofá (2 ou mais jogadores locais). */
  readonly couch: readonly CouchResultRow[] | undefined;
}

/** M13 (Q4): os campos novos do `ResultScreenData` (só os que valem). */
export function resultExtras(o: ResultExtrasInput): Partial<ResultScreenData> {
  return {
    ...(o.average !== null ? { average: o.average } : {}),
    ...(o.stomp && o.offline ? { harderHint: true } : {}),
    ...(o.offline ? { otherMode: true } : {}),
    ...(o.offline && o.firstMatch && o.aimDevice ? { calibrate: true } : {}),
    ...(o.couch !== undefined && o.couch.length > 1 ? { couch: o.couch } : {}),
  };
}

/**
 * M13 (Q4): a tela do resultado fica apertada (`ResultScreenData.tight`) no toque (os botões compactos sobem ao alvo de
 * 44 px) e na tela baixa (até 540 px reais: o piso do texto engorda as linhas pequenas).
 */
export function resultTight(heightPx: number, minTarget: number): boolean {
  return minTarget > 0 || heightPx <= 540;
}

/**
 * M13 (Q4, defeito do playtest): o foco do resultado abria no "Salvar na Oficina" em vez do "De novo". O controlador do
 * menu (`menu.ts`) começa com o ponteiro "em lugar nenhum" (`NaN`): no 1º quadro qualquer posição conta como movimento,
 * e o hover põe o foco no botão que estiver debaixo do ponteiro parado (no meio da tela, onde o mouse ficou na partida
 * jogada no controle ou no teclado). O título tem a mesma causa. Este portão esconde o ponteiro do menu (o
 * `pointerInside` falso) até ele andar de verdade, ou um botão do mouse descer, a partir de onde estava quando a tela
 * abriu. Sem alocar depois do 1º quadro (um rascunho reaproveitado).
 */
export interface HoverGate {
  /** Fecha o portão (a tela abriu agora). */
  arm(): void;
  /** O estado cru que o menu deve ver neste quadro: o mesmo `raw` com o portão aberto, ou o rascunho sem o ponteiro. */
  filter(raw: Readonly<RawInputState>): Readonly<RawInputState>;
}

export function createHoverGate(): HoverGate {
  let armed = false;
  let anchorX = Number.NaN;
  let anchorY = Number.NaN;
  // Começa "apertado": o tiro que vinha da partida, ainda segurado, não abre o portão (só um aperto novo).
  let wasDown = true;
  let scratch: RawInputState | null = null;
  return {
    arm(): void {
      armed = true;
      anchorX = Number.NaN;
      anchorY = Number.NaN;
      wasDown = true;
    },
    filter(raw: Readonly<RawInputState>): Readonly<RawInputState> {
      if (!armed) return raw;
      if (Number.isNaN(anchorX)) {
        anchorX = raw.pointerX;
        anchorY = raw.pointerY;
      }
      const down = raw.mouseButtons !== 0;
      if (raw.pointerX !== anchorX || raw.pointerY !== anchorY || (down && !wasDown)) {
        armed = false;
        return raw;
      }
      wasDown = down;
      if (scratch === null) scratch = { ...raw };
      else Object.assign(scratch, raw);
      scratch.pointerInside = false;
      return scratch;
    },
  };
}

/** M12 (fase 2): cada linha do resultado entra este tanto depois da de cima (ms). */
export const RESULT_ROW_MS = 40;

/**
 * M12 (fase 2): a entrada em cascata do resultado: cada filho da coluna `main` (o título, o placar, o MVP…, os botões)
 * entra `RESULT_ROW_MS` depois do de cima, em 150 ms e 8 px de baixo para cima (o véu do fundo vem com o 1º). Mexe nos
 * comandos já desenhados `[from, list.count)`, pelo meio de cada um; com `reduce`, nada (entrada instantânea). Sem
 * alocar.
 */
export function cascadeResult(
  list: DrawList,
  from: number,
  layout: LayoutResult | null,
  ageMs: number,
  scale: number,
  reduce: boolean,
): void {
  if (reduce || layout === null) return;
  const main = layout.byId.get('main');
  if (main === undefined || main.kind !== 'column') return;
  const kids = main.children;
  if (ageMs >= (kids.length - 1) * RESULT_ROW_MS + MOTION.enterMs) return;
  for (let i = from < 0 ? 0 : from; i < list.count; i++) {
    const g = i * DRAW_FLOATS_PER_COMMAND;
    const h = list.geom[g + 3] ?? 0;
    const mid = (list.geom[g + 1] ?? 0) + h / 2;
    // O véu (do tamanho da tela) entra com a 1ª linha; o resto, com a linha em que está o meio dele.
    let k = 0;
    if (h < list.height * 0.5) {
      for (let c = 0; c < kids.length; c++) {
        const r = layout.rects.get(kids[c]!);
        if (r === undefined) continue;
        if (mid >= r.y) k = c;
        if (mid <= r.y + r.h) break;
      }
    }
    const p = enterProgress(ageMs - k * RESULT_ROW_MS, MOTION.enterMs, false);
    if (p >= 1) continue;
    const c = list.colors[i] ?? 0;
    list.colors[i] = ((c & 0xffffff00) | Math.round((c & 0xff) * p)) >>> 0;
    list.geom[g + 1] = (list.geom[g + 1] ?? 0) + enterSlidePx(p) * scale;
  }
}
