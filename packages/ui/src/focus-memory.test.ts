import type { MenuAction } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import { createFocusMemory, defaultFocus, moveFocus, type FocusMemory } from './focus.ts';
import { layoutTree, scrollLayoutBy, type LayoutResult } from './layout.ts';
import { BRIEF_ACTION, BRIEF_ROW_PREFIX, briefingMetrics, briefingTree } from './screens/briefing.ts';
import { customMatchScreen } from './screens/custom-match.ts';
import { hubMetrics, modesHubTree, type HubSectionView } from './screens/modes-hub.ts';
import { buildTabbed, TABBED_LAYOUT, type TabbedState } from './screens/tabbed.ts';
import { titleScreen } from './screens/title.ts';
import { WORKSHOP_BOT_PREFIX, workshopScreen, type WorkshopState } from './screens/workshop.ts';
import type { ButtonNode, Rect, UiNode } from './tree.ts';

/**
 * M13 (Q3b): a navegação do D-pad com árvores sintéticas: grades irregulares (o hub), a memória da coluna e do passo de
 * volta, a lista em laço, as abas e a rolagem no lugar; e a conferência de que nenhuma tela de verdade prende o foco.
 */

const viewport = { x: 0, y: 0, w: 1280, h: 720 };

const btn = (id: string, extra: Partial<ButtonNode> = {}): ButtonNode => ({
  kind: 'button',
  id,
  text: { literal: id },
  action: `act:${id}`,
  width: 160,
  height: 60,
  ...extra,
});

/** Anda pelas direções com a memória, como o controlador do menu (o foco fica na borda). */
function walk(l: LayoutResult, from: string, steps: readonly MenuAction[], memory: FocusMemory): string {
  let at = from;
  for (const s of steps) at = moveFocus(l, at, s, memory) ?? at;
  return at;
}

/** Uma grade como a do hub: fileiras com 6, 2 e 6 cards (a do meio é curta), com o rótulo entre elas. */
function irregularGrid(): UiNode {
  const line = (name: string, n: number): UiNode => ({
    kind: 'row',
    gap: 14,
    children: Array.from({ length: n }, (_, i) => btn(`${name}${i}`, { width: 180, height: 120 })),
  });
  const label = (): UiNode => ({ kind: 'box', height: 28 });
  // Como as fileiras do hub: numa coluna com rolagem.
  return {
    kind: 'box',
    children: [
      {
        kind: 'column',
        id: 'grade',
        scroll: true,
        height: 600,
        gap: 12,
        children: [label(), line('a', 6), label(), line('b', 2), label(), line('c', 6)],
      },
    ],
  };
}

describe('M13 (Q3b): o D-pad sem saltos', () => {
  it('na grade irregular, ↓ vai à fileira curta de baixo (não pula duas seções) e lembra a coluna', () => {
    const l = layoutTree(irregularGrid(), viewport);
    // Sem memória: da coluna 5, o ↓ cai na fileira curta (o mais perto dela), não no card alinhado duas seções abaixo.
    expect(moveFocus(l, 'a5', 'down')).toBe('b1');
    const m = createFocusMemory();
    expect(walk(l, 'a5', ['down'], m)).toBe('b1');
    // Descendo de novo, a coluna lembrada volta: c5, não c1.
    expect(walk(l, 'b1', ['down'], m)).toBe('c5');
    // E o passo de volta devolve o card de onde se veio.
    const m2 = createFocusMemory();
    expect(walk(l, 'a4', ['down', 'up'], m2)).toBe('a4');
    expect(walk(l, 'c3', ['up', 'up'], createFocusMemory())).toBe('a3');
  });

  it('a memória some quando o foco sai do lugar onde o passo parou (o ponteiro, o focus())', () => {
    const l = layoutTree(irregularGrid(), viewport);
    const m = createFocusMemory();
    walk(l, 'a5', ['down'], m);
    // O foco foi parar em b0 por outro caminho: a memória de b1 não vale.
    expect(moveFocus(l, 'b0', 'up', m)).toBe('a0');
  });

  it('de lado, a fileira não dá a volta nem pula de linha', () => {
    const l = layoutTree(irregularGrid(), viewport);
    expect(moveFocus(l, 'a5', 'right')).toBeNull();
    expect(moveFocus(l, 'b0', 'left')).toBeNull();
    expect(moveFocus(l, 'b1', 'right')).toBeNull();
  });

  it('a casa: do MODOS, ↓ vai ao SOFÁ (a coluna da esquerda), mesmo vindo do JOGAR largo', () => {
    const l = layoutTree(titleScreen.build({ version: '0.0.1', codename: 'Teste' }), viewport);
    const m = createFocusMemory();
    expect(walk(l, 'play', ['down'], m)).toBe('modes');
    expect(walk(l, 'modes', ['down'], m)).toBe('couch');
    expect(walk(l, 'couch', ['up', 'up'], m)).toBe('play');
    // Do SURPREENDA-ME, ↑ ao JOGAR e ↓ de volta ao SURPREENDA-ME (o passo de volta).
    const m2 = createFocusMemory();
    expect(walk(l, 'surprise', ['up', 'down'], m2)).toBe('surprise');
    expect(walk(l, 'lab', ['up'], m2)).toBe('surprise');
  });
});

describe('M13 (Q3b): a volta do fim ao começo', () => {
  const list = (wrap: boolean): UiNode => ({
    kind: 'column',
    gap: 10,
    ...(wrap ? { wrap: true } : {}),
    children: [btn('a'), btn('b'), btn('c')],
  });

  it('na lista em laço, ↓ no último vai ao primeiro e ↑ no primeiro ao último; sem laço, fica', () => {
    const l = layoutTree(list(true), viewport);
    expect(moveFocus(l, 'c', 'down')).toBe('a');
    expect(moveFocus(l, 'a', 'up')).toBe('c');
    expect(moveFocus(l, 'a', 'left')).toBeNull();
    const plain = layoutTree(list(false), viewport);
    expect(moveFocus(plain, 'c', 'down')).toBeNull();
  });

  it('numa fileira só, o laço não anda de lado; com duas, ↓ na de baixo volta à de cima no mais perto', () => {
    const one = layoutTree({ kind: 'row', wrap: true, gap: 10, children: [btn('x'), btn('y')] }, viewport);
    expect(moveFocus(one, 'x', 'down')).toBeNull();
    const two = layoutTree(
      {
        kind: 'column',
        wrap: true,
        gap: 10,
        align: 'center',
        children: [
          { kind: 'row', gap: 10, children: [btn('t0', { width: 220 }), btn('t1', { width: 160 }), btn('t2')] },
          { kind: 'row', gap: 10, children: [btn('b0', { width: 300 }), btn('b1', { width: 260 })] },
        ],
      },
      viewport,
    );
    expect(moveFocus(two, 'b1', 'down')).toBe('t2');
    expect(moveFocus(two, 't0', 'up')).toBe('b0');
  });

  it('o laço entra na lista com rolagem: ↑ no 1º item vai ao último, fora da janela', () => {
    const items = Array.from({ length: 20 }, (_, i) => btn(`i${i}`, { width: 400 }));
    const tree: UiNode = {
      kind: 'box',
      wrap: true,
      children: [
        { kind: 'column', id: 'lista', anchor: 'topLeft', scroll: true, height: 400, gap: 10, children: items },
        btn('voltar', { anchor: 'bottomRight' }),
      ],
    };
    const l = layoutTree(tree, viewport, 1, { focusedId: 'i0', scrollState: new Map() });
    expect(moveFocus(l, 'i0', 'up')).toBe('i19');
    // Do Voltar, ↓ volta ao 1º da lista.
    expect(moveFocus(l, 'voltar', 'down')).toBe('i0');
  });
});

describe('M13 (Q3b): as telas de abas', () => {
  const state = (rows: number, buttons: TabbedState['buttons']): TabbedState => ({
    titleKey: 'menu.settings',
    tabs: ['menu.settings', 'menu.settings', 'menu.settings'],
    tab: 1,
    rows: Array.from({ length: rows }, (_, i) => ({
      kind: 'option' as const,
      id: `r${i}`,
      labelKey: 'menu.settings' as const,
      value: 'x',
    })),
    summary: '',
    note: '',
    help: '',
    buttons,
  });

  it('↑ nas abas vai ao último botão do canto; ↓ nos botões volta à aba escolhida; do Voltar, ↑ é a última linha', () => {
    const tree = buildTabbed(state(3, [{ id: 'back', labelKey: 'menu.back', variant: 'secondary' }]));
    const l = layoutTree(tree, viewport, 1, { scrollState: new Map() });
    expect(moveFocus(l, 'tab:0', 'up')).toBe('back');
    expect(moveFocus(l, 'back', 'down')).toBe('tab:1');
    expect(moveFocus(l, 'back', 'up')).toBe('row:r2');
    expect(moveFocus(l, 'tab:2', 'down')).toBe('row:r0');
  });

  it('revisão: a memória respeita a volta (aba ↑ volta ao botão) e não leva a um item escondido da tela refeita', () => {
    const buttons: TabbedState['buttons'] = [
      { id: 'back', labelKey: 'menu.back', variant: 'secondary' },
      { id: 'start', labelKey: 'menu.back', variant: 'primary', autofocus: true },
    ];
    const l = layoutTree(buildTabbed(state(12, buttons)), viewport, 1, { scrollState: new Map() });
    const m = createFocusMemory();
    // Do Voltar, ↓ dá a volta para a aba; ↑ volta ao Voltar (não ao Começar, o último botão da exceção).
    expect(walk(l, 'back', ['down', 'up'], m)).toBe('back');
    // A tela refeita (outra aba) com a memória de um item que ficou fora da janela, lá embaixo: ↑ vai à linha à vista.
    const stale = createFocusMemory();
    stale.at = 'back';
    stale.from = 'row:r11';
    stale.dir = 'down';
    expect(moveFocus(l, 'back', 'up', stale)).not.toBe('row:r11');
  });

  it('a janela das linhas usa a altura que sobra: maior que a fixa no 1280×720, sem passar do pé nem dos botões', () => {
    const buttons: TabbedState['buttons'] = [
      { id: 'back', labelKey: 'menu.back', variant: 'secondary' },
      { id: 'save', labelKey: 'menu.back', variant: 'secondary' },
      { id: 'watch', labelKey: 'menu.back', variant: 'secondary' },
      { id: 'start', labelKey: 'menu.back', variant: 'primary', autofocus: true },
    ];
    for (const [w, h, minText] of [
      [1280, 720, 0],
      [1920, 1080, 0],
      [640, 360, 13],
      [960, 720, 0],
      [844, 390, 13],
    ] as const) {
      const vp = { x: 0, y: 0, w, h };
      const l = layoutTree(buildTabbed(state(12, buttons)), vp, 1, {
        scrollState: new Map(),
        minTextPx: minText,
        ...(w === 844 ? { minTarget: 44 } : {}),
      });
      const win = l.scrolls[0]!.rect;
      const help = l.rects.get(l.byId.get('help')!)!;
      const corner = l.rects.get(l.byId.get('buttons')!)!;
      expect(help.y + help.h, `${w}×${h}: a ajuda acima dos botões`).toBeLessThanOrEqual(corner.y);
      expect(win.y + win.h, `${w}×${h}`).toBeLessThanOrEqual(l.content.y + l.content.h);
      expect(win.h, `${w}×${h}: teto`).toBeLessThanOrEqual(Math.ceil(TABBED_LAYOUT.rowsMaxHeight * l.scale));
      // Com os 4 botões da Personalizada cruzando as linhas, no 1280×720 cabem as 5 linhas de antes, inteiras.
      if (w === 1280) expect(win.h).toBe(TABBED_LAYOUT.rowsHeight);
    }
    // Só com o Voltar no canto (os Ajustes), as linhas descem: 6 linhas inteiras no 1280×720.
    const l = layoutTree(
      buildTabbed(state(12, [{ id: 'back', labelKey: 'menu.back', variant: 'secondary' }])),
      viewport,
      1,
      { scrollState: new Map() },
    );
    expect(l.scrolls[0]!.rect.h).toBe(6 * 60 + 5 * 12);
  });
});

describe('R37: a rolagem pelo foco para em linha inteira', () => {
  it('descendo e subindo pelas linhas das abas, nenhuma linha fica cortada na janela', () => {
    for (const [w, h, minText] of [
      [1280, 720, 0],
      [640, 360, 13],
    ] as const) {
      const vp = { x: 0, y: 0, w, h };
      const rows = Array.from({ length: 14 }, (_, i) => ({
        kind: 'option' as const,
        id: `r${i}`,
        labelKey: 'menu.settings' as const,
        value: 'x',
      }));
      const tree = buildTabbed({
        titleKey: 'menu.settings',
        tabs: ['menu.settings', 'menu.settings'],
        tab: 0,
        rows,
        summary: '',
        note: '',
        help: '',
        buttons: [{ id: 'back', labelKey: 'menu.back', variant: 'secondary' }],
      });
      const scrollState = new Map<string, number>();
      const order = [...rows.keys(), ...[...rows.keys()].reverse()];
      for (const i of order) {
        const l = layoutTree(tree, vp, 1, { scrollState, minTextPx: minText, focusedId: `row:r${i}` });
        const win = l.scrolls[0]!.rect;
        for (const row of rows) {
          const r = l.rects.get(l.byId.get(`row:${row.id}`)!)!;
          const inside = r.y >= win.y - 1 && r.y + r.h <= win.y + win.h + 1;
          const outside = r.y + r.h <= win.y + 1 || r.y >= win.y + win.h - 1;
          expect(inside || outside, `${w}×${h}: foco r${i}, linha ${row.id} cortada`).toBe(true);
        }
        // E a linha com o foco à vista, inteira.
        const f = l.rects.get(l.byId.get(`row:r${i}`)!)!;
        expect(f.y >= win.y - 1 && f.y + f.h <= win.y + win.h + 1, `${w}×${h}: r${i}`).toBe(true);
      }
    }
  });
});

describe('R37: subir e descer pelas linhas roladas', () => {
  it('da aba, ↓ até o fim e ↑ de volta passam por todas as linhas, uma por vez (o ↑ não pula para a aba no meio)', () => {
    for (const scale of [1, 1.15]) {
      const rows = Array.from({ length: 12 }, (_, i) => ({
        kind: 'option' as const,
        id: `r${i}`,
        labelKey: 'menu.settings' as const,
        value: 'x',
      }));
      const tree = buildTabbed({
        titleKey: 'menu.settings',
        // A aba estreita à esquerda (a faixa dela não pode ficar nas linhas largas).
        tabs: ['menu.back', 'menu.settings'],
        tab: 0,
        rows,
        summary: '',
        note: '',
        help: '',
        buttons: [{ id: 'back', labelKey: 'menu.back', variant: 'secondary' }],
      });
      const scrollState = new Map<string, number>();
      const memory = createFocusMemory();
      let at = 'tab:0';
      const path: string[] = [];
      for (let k = 0; k < 24; k++) {
        const l = layoutTree(tree, viewport, scale, { scrollState, focusedId: at });
        at = moveFocus(l, at, k < 12 ? 'down' : 'up', memory) ?? at;
        path.push(at);
      }
      const ids = rows.map((r) => `row:${r.id}`);
      expect(path, `×${scale}`).toEqual([...ids, ...ids.slice(0, 11).reverse(), 'tab:0']);
    }
  });
});

describe('R37: a Personalizada', () => {
  it('do COMEÇAR (embaixo da ficha, fora da faixa das linhas), ↑ vai à última linha da aba, e ↓ volta', () => {
    for (const vp of [viewport, { x: 0, y: 0, w: 640, h: 360 }]) {
      const opts = { minTextPx: vp.w < 900 ? 13 : 0, scrollState: new Map<string, number>() };
      const tree = customMatchScreen.build({
        tabs: ['menu.settings', 'menu.settings', 'menu.settings'],
        tab: 0,
        rows: ['mode', 'map', 'level', 'time', 'score'].map((id) => ({ id, labelKey: 'menu.settings', value: 'x' })),
        summary: '',
        note: '',
        help: '',
        reset: true,
        share: true,
        side: { label: 'MAPA', sprite: 'map:port', name: 'Porto', lines: ['88 × 72 m · até 41 bobos'] },
      });
      const start = defaultFocus(layoutTree(tree, vp, 1, opts));
      expect(start).toBe('start');
      const memory = createFocusMemory();
      const l = layoutTree(tree, vp, 1, { ...opts, focusedId: start });
      const up = moveFocus(l, start, 'up', memory);
      expect(up, `${vp.w}×${vp.h}`).toBe('row:share');
      // Na tela refeita com o foco lá (a lista rolou até ela), ↓ volta ao COMEÇAR.
      const l2 = layoutTree(tree, vp, 1, { ...opts, focusedId: up });
      expect(moveFocus(l2, up, 'down', memory)).toBe('start');
    }
  });
});

describe('M13 (Q3b): o briefing', () => {
  it('descer da última linha vai ao COMEÇAR (não ao ASSISTIR do lado)', () => {
    const metrics = briefingMetrics({ width: 1280, height: 720, userScale: 1, options: {} }, 4, 3);
    const l = layoutTree(
      briefingTree({
        label: 'Clássicos',
        icon: 'icon:classics',
        color: 0xffffffff,
        name: 'Times',
        line: 'Dois times.',
        image: 'map:construto',
        strip: ['map:construto', 'map:base', 'map:port'],
        stripIndex: 0,
        caption: 'Mapa 1 de 3',
        rows: ['map', 'level', 'size', 'minutes'].map((id) => ({ id, label: { literal: id }, value: 'x' })),
        summary: '',
        help: '',
        watch: true,
        custom: true,
        hints: [],
        metrics,
      }),
      viewport,
    );
    const m = createFocusMemory();
    expect(walk(l, `${BRIEF_ROW_PREFIX}minutes`, ['down'], m)).toBe(BRIEF_ACTION.start);
    expect(walk(l, BRIEF_ACTION.start, ['up'], m)).toBe(`${BRIEF_ROW_PREFIX}minutes`);
  });
});

describe('M13 (Q3b): a Oficina usa a altura da tela', () => {
  const state: WorkshopState = {
    groups: [
      {
        id: 'factory',
        titleKey: 'menu.workshop',
        items: Array.from({ length: 14 }, (_, i) => ({ id: `b${i}`, label: `BOT ${i}` })),
        empty: '',
      },
    ],
    selected: 'b0',
    name: 'BOT 0',
    lines: ['a', 'b'],
    note: '',
    canEdit: false,
    canDelete: false,
    favorite: false,
    confirmDelete: false,
  };

  it('do Colar código, ↓ dá a volta ao 1º da lista (não cai no pé dela); do Voltar, ↑ vai às ações em cima', () => {
    const l = layoutTree(
      workshopScreen.build({ ...state, canEdit: true, canDelete: true, share: true, paste: true }),
      viewport,
      1,
      { scrollState: new Map(), focusedId: `${WORKSHOP_BOT_PREFIX}factory:b0` },
    );
    expect(moveFocus(l, 'paste', 'down')).toBe(`${WORKSHOP_BOT_PREFIX}factory:b0`);
    expect(['duplicate', 'delete']).toContain(moveFocus(l, 'back', 'up'));
    expect(moveFocus(l, `${WORKSHOP_BOT_PREFIX}factory:b0`, 'up')).toBe(`${WORKSHOP_BOT_PREFIX}factory:b13`);
    // Revisão: do Editar (no card), ↑ entra na lista pelo item à vista ao lado, não dá a volta para o fim dela.
    const up = moveFocus(l, 'edit', 'up')!;
    const node = l.byId.get(up)!;
    const r = l.rects.get(node)!;
    const clip = l.clips.get(node)!;
    expect(up.startsWith(WORKSHOP_BOT_PREFIX)).toBe(true);
    expect(r.y >= clip.y && r.y + r.h <= clip.y + clip.h).toBe(true);
  });

  it('a lista desce até o pé da tela (os botões ficam à direita) e encolhe no 640×360', () => {
    const big = layoutTree(workshopScreen.build(state), viewport, 1, { scrollState: new Map() });
    const list = big.scrolls.find((s) => s.node.id === 'bots')!;
    expect(list.rect.h).toBeGreaterThan(470);
    expect(list.rect.y + list.rect.h).toBeLessThanOrEqual(big.content.y + big.content.h);
    const small = layoutTree(workshopScreen.build(state), { x: 0, y: 0, w: 640, h: 360 }, 1, {
      scrollState: new Map(),
      minTextPx: 13,
    });
    for (const sc of small.scrolls)
      expect(sc.rect.y + sc.rect.h).toBeLessThanOrEqual(small.content.y + small.content.h);
    const card = small.scrolls.find((s) => s.node.id === 'card')!;
    const back = small.rects.get(small.byId.get('back')!)!;
    expect(card.rect.y + card.rect.h).toBeLessThanOrEqual(back.y);
  });
});

describe('M13 (Q3b): a rolagem no lugar (roda e dedo)', () => {
  it('desloca os filhos da coluna, presa ao conteúdo, e grava no estado', () => {
    const items = Array.from({ length: 20 }, (_, i) => btn(`i${i}`, { width: 400 }));
    const state = new Map<string, number>();
    const l = layoutTree(
      { kind: 'box', children: [{ kind: 'column', id: 'lista', scroll: true, height: 400, gap: 10, children: items }] },
      viewport,
      1,
      { scrollState: state },
    );
    const sc = l.scrolls[0]!;
    const first = l.rects.get(l.byId.get('i0')!)!;
    const y0 = first.y;
    expect(scrollLayoutBy(l, sc, 100, state)).toBe(100);
    expect(first.y).toBe(y0 - 100);
    expect(state.get('lista')).toBe(100);
    expect(scrollLayoutBy(l, sc, 1e6, state)).toBe(sc.total - sc.view - 100);
    expect(scrollLayoutBy(l, sc, 10, state)).toBe(0);
    expect(scrollLayoutBy(l, sc, -1e6, state)).toBe(-(sc.total - sc.view));
    expect(first.y).toBe(y0);
  });
});

/** Todos os focáveis alcançáveis de qualquer um só com as 4 direções (sem memória): o foco nunca fica preso. */
function unreachable(l: LayoutResult): string[] {
  const ids = l.focusable.map((b) => b.id as string);
  const bad: string[] = [];
  for (const start of ids) {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length > 0) {
      const at = queue.shift()!;
      for (const d of ['up', 'down', 'left', 'right'] as const) {
        const next = moveFocus(l, at, d);
        if (next !== null && !seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    for (const id of ids) if (!seen.has(id)) bad.push(`${start} → ${id}`);
  }
  return bad;
}

describe('M13 (Q3b): nenhuma tela prende o foco', () => {
  const sizes: readonly Rect[] = [viewport, { x: 0, y: 0, w: 640, h: 360 }, { x: 0, y: 0, w: 844, h: 390 }];

  it('a casa, as abas, a Oficina e o hub: de qualquer botão se chega a qualquer outro', () => {
    const names = ['Todos contra todos', 'Times', 'Domination', 'Gun Game', 'Infection', 'Juggernaut'];
    const sections: HubSectionView[] = [
      { id: 'continue', label: 'Continuar', icon: 'icon:continue', color: 0xffffffff, cards: [] },
      { id: 'classics', label: 'Clássicos', icon: 'icon:classics', color: 0xffffffff, cards: [] },
      { id: 'party', label: 'Festa', icon: 'icon:party', color: 0xffffffff, cards: [] },
    ];
    const card = (id: string): HubSectionView['cards'][number] => ({ id, name: id, sprite: `mode:${id}`, color: 0 });
    const filled: HubSectionView[] = [
      { ...sections[0]!, cards: [card('r0'), card('r1')] },
      { ...sections[1]!, cards: names.map((n, i) => card(`c${i}${n.length}`)) },
      { ...sections[2]!, cards: [...names, 'Chaos', 'Paintball'].map((n, i) => card(`p${i}${n.length}`)) },
    ];
    for (const vp of sizes) {
      const opts = { minTextPx: vp.w < 900 ? 13 : 0, scrollState: new Map<string, number>() };
      const screens: UiNode[] = [
        titleScreen.build({ version: '0.0.1', codename: 'Teste' }),
        buildTabbed({
          titleKey: 'menu.settings',
          tabs: ['menu.settings', 'menu.settings'],
          tab: 0,
          rows: [
            { kind: 'option', id: 'a', labelKey: 'menu.settings', value: 'x' },
            { kind: 'action', id: 'b', label: { key: 'menu.settings' } },
          ],
          summary: '',
          note: '',
          buttons: [{ id: 'back', labelKey: 'menu.back', variant: 'secondary' }],
        }),
        workshopScreen.build({
          groups: [{ id: 'factory', titleKey: 'menu.workshop', items: [{ id: 'b0', label: 'B0' }], empty: '' }],
          selected: 'b0',
          name: 'B0',
          lines: [],
          note: '',
          canEdit: true,
          canDelete: true,
          favorite: false,
          confirmDelete: false,
          share: true,
          paste: true,
        }),
        modesHubTree({
          sections: filled,
          focusedId: null,
          showcase: null,
          hints: [],
          metrics: hubMetrics({ width: vp.w, height: vp.h, userScale: 1, options: opts }, names),
        }),
        briefingTree({
          label: 'Clássicos',
          icon: 'icon:classics',
          color: 0xffffffff,
          name: 'Times',
          line: 'Dois times.',
          image: 'map:construto',
          strip: ['map:construto', 'map:base', 'map:port'],
          stripIndex: 0,
          caption: 'Mapa 1 de 3',
          rows: ['map', 'level', 'size', 'minutes'].map((id) => ({ id, label: { literal: id }, value: 'x' })),
          summary: '',
          help: '',
          watch: true,
          custom: true,
          hints: [],
          metrics: briefingMetrics({ width: vp.w, height: vp.h, userScale: 1, options: opts }, 4, 3),
        }),
        customMatchScreen.build({
          tabs: ['menu.settings', 'menu.settings', 'menu.settings'],
          tab: 0,
          rows: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id, labelKey: 'menu.settings', value: 'x' })),
          summary: '',
          note: '',
          help: '',
          reset: true,
          side: { label: 'MAPA', sprite: 'map:construto', name: 'Construto', lines: ['80 × 80 m'] },
        }),
      ];
      for (const tree of screens) {
        const l = layoutTree(tree, vp, 1, { ...opts, focusedId: defaultFocus(layoutTree(tree, vp, 1, opts)) });
        expect(unreachable(l), `${vp.w}×${vp.h}`).toEqual([]);
      }
    }
  });
});
