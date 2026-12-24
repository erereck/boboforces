import {
  BUTTON,
  BUTTON_COMPACT,
  COLORS,
  createDrawList,
  DRAW_FLOATS_PER_COMMAND,
  drawTree,
  layoutTree,
  MIN_TEXT,
  MIN_TOUCH_TARGET,
  moveFocus,
  parseFontPack,
  type ButtonNode,
  type UiNode,
} from '@boboforces/ui';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRawInputState, MOUSE_BUTTON } from '@boboforces/input';
import {
  cascadeResult,
  createHoverGate,
  RESULT_ACTION,
  resultScreen,
  resultTight,
  zombiesResultScreen,
  type ResultScreenData,
} from './result-screen.ts';

/** M2, fase 5e: os botões do resultado que levam ao Laboratório. */

describe('M13 (Q3b): a volta do resultado fica nas fileiras de botões', () => {
  it('↓ na fileira de baixo volta à de cima; os compactos de cima (Salvar na Oficina, Calibrar) ficam fora da volta', () => {
    const tree = resultScreen.build({ ...base, canHarder: true, calibrate: true });
    const l = layoutTree(tree, { x: 0, y: 0, w: 1280, h: 720 });
    expect(l.byId.has('saveWorkshop')).toBe(true);
    expect(moveFocus(l, 'quit', 'down')).toBe('harder');
    expect(moveFocus(l, 'changeRules', 'down')).toBe('again');
    for (const id of ['saveWorkshop', 'calibrate']) {
      expect(['changeRules', 'savePreset', 'quit']).not.toContain(moveFocus(l, id, 'up'));
    }
    // Sem nada acima das fileiras (o online não conta), ↑ na de cima dá a volta para a de baixo.
    const plain = layoutTree(resultScreen.build({ ...base, canHarder: true, watching: true }), {
      x: 0,
      y: 0,
      w: 1280,
      h: 720,
    });
    expect(moveFocus(plain, 'again', 'up')).toBe('changeRules');
  });
});

const base: ResultScreenData = {
  title: 'Derrota',
  titleColor: COLORS.perigo,
  own: 10,
  other: 30,
  mvp: 'Tryhard Bob',
  nemesis: 'Tryhard Bob',
  nemesisKills: 5,
  victim: '',
  victimKills: 0,
  kills: 3,
  accuracy: '20%',
  bestStreak: 1,
  prizes: [],
  level: 'Tryhard',
  canEasier: true,
  canHarder: false,
  focusEasier: true,
};

function find(node: UiNode, id: string): ButtonNode | null {
  if (node.id === id && node.kind === 'button') return node;
  const kids = 'children' in node && node.children ? node.children : [];
  for (const k of kids) {
    const hit = find(k, id);
    if (hit) return hit;
  }
  return null;
}

describe('resultado: pontes do Laboratório', () => {
  it('no Tryhard, "Mais difícil" vira "Abrir Laboratório"; o Nêmesis salva uma vez', () => {
    const plain = resultScreen.build(base);
    expect(find(plain, 'harder')).toMatchObject({ action: RESULT_ACTION.harder, disabled: true });
    expect(find(plain, 'saveWorkshop')).toMatchObject({ disabled: false, text: { key: 'result.saveWorkshop' } });
    const tryhard = resultScreen.build({ ...base, openLab: true, nemesisSaved: true });
    expect(find(tryhard, 'harder')).toMatchObject({ action: RESULT_ACTION.lab, text: { key: 'result.openLab' } });
    expect(find(tryhard, 'harder')!.disabled).toBeFalsy();
    expect(find(tryhard, 'saveWorkshop')).toMatchObject({ disabled: true, text: { key: 'result.nemesisSaved' } });
  });
});

describe('M3 (fase 6a): resultado do Bobo Zombies', () => {
  it('tabela por bobo, sem Nêmesis nem nível; o preset salva uma vez', () => {
    const data = {
      title: 'Caíram na onda 7',
      titleColor: COLORS.perigo,
      config: 'Base Abandonada · 10 ondas · 2 jogadores',
      record: 'Novo recorde! Antes: onda 5',
      newRecord: true,
      rows: [
        { name: 'P1', color: COLORS.acao, points: 4210, kills: 38, headKills: 12, downs: 1, revives: 2 },
        { name: 'P2', color: COLORS.texto, points: 3100, kills: 30, headKills: 5, downs: 2, revives: 1 },
      ],
    };
    const root = zombiesResultScreen.build(data);
    const text = JSON.stringify(root);
    expect(text).toContain('4210');
    expect(text).toContain('Levantou');
    expect(find(root, 'saveWorkshop')).toBeNull();
    expect(find(root, 'harder')).toBeNull();
    expect(find(root, 'again')).toMatchObject({ action: RESULT_ACTION.again, autofocus: true });
    expect(find(root, 'changeRules')).toMatchObject({ action: RESULT_ACTION.changeRules });
    const saved = zombiesResultScreen.build({ ...data, presetSaved: true });
    expect(find(saved, 'savePreset')).toMatchObject({ disabled: true, text: { key: 'result.presetSaved' } });
  });
});

describe('M5 (fase 4c): resultado de uma partida online', () => {
  it('só Voltar à sala (a próxima partida o host escolhe na sala), no Warfare e no Bobo Zombies', () => {
    for (const tree of [
      resultScreen.build({ ...base, online: true }),
      zombiesResultScreen.build({
        title: 'Caíram na onda 7',
        titleColor: COLORS.perigo,
        config: 'Base · 10 ondas · 2 jogadores',
        record: 'Primeira partida nesta configuração',
        newRecord: false,
        rows: [],
        online: true,
      }),
    ]) {
      expect(find(tree, 'quit')).toMatchObject({ action: RESULT_ACTION.quit, text: { key: 'result.backToRoom' } });
      for (const id of ['again', 'easier', 'harder', 'changeRules', 'savePreset']) expect(find(tree, id)).toBeNull();
    }
  });
});

describe('M7 (fase 9): o resultado do Aquário só assistido', () => {
  const ids = (node: UiNode, out: string[] = []): string[] => {
    if (node.id !== undefined) out.push(node.id);
    const kids = 'children' in node && node.children ? node.children : [];
    for (const k of kids) ids(k, out);
    return out;
  };

  it('sem Nêmesis, Freguês e os seus números; com o placar vazio, sem a linha do placar', () => {
    const watched = ids(resultScreen.build({ ...base, title: 'Vitória do time Azul', watching: true }));
    expect(watched).toContain('score');
    expect(watched).toContain('mvp');
    for (const id of ['nemesis', 'nemesisRow', 'victim', 'numbersTitle', 'numbers']) expect(watched).not.toContain(id);
    const ffa = ids(resultScreen.build({ ...base, watching: true, scoreLine: '' }));
    expect(ffa).not.toContain('score');
    // Jogando, tudo como antes.
    const played = ids(resultScreen.build(base));
    for (const id of ['score', 'nemesisRow', 'victim', 'numbers']) expect(played).toContain(id);
  });
});

describe('M8 (fase 4): a rivalidade no resultado', () => {
  it('embaixo do Nêmesis, quando ele é o rival guardado', () => {
    const find = (node: UiNode, id: string): UiNode | null => {
      if (node.id === id) return node;
      const kids = 'children' in node && node.children ? node.children : [];
      for (const k of kids) {
        const hit = find(k, id);
        if (hit) return hit;
      }
      return null;
    };
    const tree = resultScreen.build({ ...base, rivalry: 'Na rivalidade: te pegou 12, você 4 · 3 partidas' });
    expect(find(tree, 'rivalry')).toMatchObject({
      text: { literal: 'Na rivalidade: te pegou 12, você 4 · 3 partidas' },
    });
    expect(find(resultScreen.build(base), 'rivalry')).toBeNull();
  });
});

describe('M12 (fase 2): o resultado com respiro', () => {
  const buttons = (node: UiNode, out: ButtonNode[] = []): ButtonNode[] => {
    if (node.kind === 'button') out.push(node);
    const kids = 'children' in node && node.children ? node.children : [];
    for (const k of kids) buttons(k, out);
    return out;
  };

  it('travado: todos os botões desligados (e sem foco inicial); destravado, como antes', () => {
    for (const tree of [
      resultScreen.build({ ...base, locked: true }),
      resultScreen.build({ ...base, locked: true, online: true }),
      zombiesResultScreen.build({
        title: 'x',
        titleColor: COLORS.texto,
        config: '',
        record: '',
        newRecord: false,
        rows: [],
        locked: true,
      }),
    ]) {
      const bs = buttons(tree);
      expect(bs.length).toBeGreaterThan(0);
      for (const b of bs) expect([b.id, b.disabled, b.autofocus]).toEqual([b.id, true, false]);
    }
    expect(find(resultScreen.build(base), 'again')!.disabled).toBeFalsy();
  });

  it('o MVP em âmbar quando é você; o placar de times diz qual é o seu; o Salvar na Oficina compacto ao lado do Nêmesis', () => {
    const tree = resultScreen.build({ ...base, mvpIsYou: true, teamScore: true });
    const json = JSON.stringify(tree);
    expect(json).toContain(
      `"id":"mvp","text":{"key":"result.mvp","params":{"name":"Tryhard Bob"}},"style":"body","color":${COLORS.acao}`,
    );
    expect(json).toContain('"key":"result.scoreTeam"');
    const kidsOf = (n: UiNode): readonly UiNode[] => ('children' in n && n.children ? n.children : []);
    const row = kidsOf(kidsOf(tree)[0]!).find((c) => c.id === 'nemesisRow')!;
    expect(find(row, 'saveWorkshop')).toMatchObject({ compact: true });
    expect(find(resultScreen.build({ ...base, watching: true }), 'saveWorkshop')).toBeNull();
  });

  it('cascata: no começo tudo apagado; aos 100 ms as linhas de cima já entram e as de baixo não; com Reduzir, nada muda', () => {
    const root = resultScreen.build(base);
    const layout = layoutTree(root, { x: 0, y: 0, w: 1280, h: 720 });
    const draw = (ageMs: number, reduce: boolean) => {
      const list = createDrawList();
      list.width = 1280;
      list.height = 720;
      drawTree(layout, null, list);
      cascadeResult(list, 0, layout, ageMs, 1, reduce);
      return list;
    };
    const alphaAt = (list: ReturnType<typeof createDrawList>, i: number): number => list.colors[i]! & 0xff;
    const start = draw(0, false);
    for (let i = 0; i < start.count; i++) expect(alphaAt(start, i)).toBe(0);
    const mid = draw(100, false);
    const full = draw(100, true);
    // O véu (o 1º comando, do tamanho da tela) já entrou; o último botão (lá embaixo) ainda não.
    expect(alphaAt(mid, 0)).toBeGreaterThan(0);
    let lowest = 0;
    for (let i = 1; i < mid.count; i++)
      if (mid.geom[i * DRAW_FLOATS_PER_COMMAND + 1]! > mid.geom[lowest * DRAW_FLOATS_PER_COMMAND + 1]!) lowest = i;
    expect(alphaAt(mid, lowest)).toBe(0);
    for (let i = 0; i < full.count; i++) expect(full.colors[i]).toBe(draw(10_000, false).colors[i]);
  });
});

describe('M13 (Q4): a primeira hora no resultado', () => {
  const ids = (node: UiNode, out: string[] = []): string[] => {
    if (node.id !== undefined) out.push(node.id);
    const kids = 'children' in node && node.children ? node.children : [];
    for (const k of kids) ids(k, out);
    return out;
  };
  const win: ResultScreenData = { ...base, title: 'Vitória!', canHarder: true, focusEasier: false };

  it('o passeio: o convite e o foco no Mais difícil (não no Tryhard, que é o Abrir Oficina, nem no online)', () => {
    const tree = resultScreen.build({ ...win, harderHint: true });
    expect(ids(tree)).toContain('harderHint');
    expect(find(tree, 'harder')).toMatchObject({ autofocus: true });
    expect(find(tree, 'again')!.autofocus).toBe(false);
    // Revisão: com a dica da derrota feia de antes (focusEasier) e o passeio no fim, um foco só (o Mais difícil).
    const both = resultScreen.build({ ...win, harderHint: true, focusEasier: true });
    expect([find(both, 'easier')!.autofocus, find(both, 'harder')!.autofocus]).toEqual([false, true]);
    const lab = resultScreen.build({ ...win, harderHint: true, openLab: true });
    expect(ids(lab)).not.toContain('harderHint');
    expect(find(lab, 'again')!.autofocus).toBe(true);
    expect(ids(resultScreen.build({ ...win, harderHint: true, online: true }))).not.toContain('harderHint');
  });

  it('o Outro modo na fileira de cima; o Calibrar mira compacto ao lado dos números; a média ao lado do rótulo', () => {
    const tree = resultScreen.build({ ...win, otherMode: true, calibrate: true, average: 'Média: 3,1 abates · 31%' });
    const kidsOf = (n: UiNode): readonly UiNode[] => ('children' in n && n.children ? n.children : []);
    const main = kidsOf(tree)[0]!;
    // M13 (Q3b): as fileiras de botões ficam numa coluna em laço dentro da `main`.
    const actions = kidsOf(kidsOf(main).find((c) => c.id === 'buttonRows')!).find((c) => c.id === 'actions')!;
    expect(find(actions, 'otherMode')).toMatchObject({ action: RESULT_ACTION.otherMode });
    expect(find(tree, 'calibrate')).toMatchObject({ action: RESULT_ACTION.calibrate, compact: true });
    expect(ids(tree)).toContain('average');
    // Sem pedir, nada disso; no online, nunca o Calibrar.
    const plain = ids(resultScreen.build(win));
    for (const id of ['otherMode', 'calibrate', 'average', 'harderHint']) expect(plain).not.toContain(id);
    expect(find(resultScreen.build({ ...win, calibrate: true, online: true }), 'calibrate')).toBeNull();
  });

  it('o sofá: uma linha por jogador (símbolo, nome, abates, mortes, precisão, sequência) no lugar dos números do P1', () => {
    const rows = [0, 1, 2].map((seat) => ({
      seat,
      name: `P${seat + 1}`,
      color: COLORS.acao,
      kills: 10 - seat,
      deaths: seat,
      accuracy: `${30 + seat}%`,
      streak: 3,
      ...(seat === 0 ? { best: true } : {}),
    }));
    const tree = resultScreen.build({ ...win, couch: rows });
    const all = ids(tree);
    for (const id of ['couchHead', 'couch0', 'couch1', 'couch2', 'c1-name', 'c2-accuracy']) expect(all).toContain(id);
    for (const id of ['nemesisRow', 'victim', 'numbers']) expect(all).not.toContain(id);
    expect(JSON.stringify(tree)).toContain('"icon":2');
    // Com 1 jogador só, o resultado de sempre.
    expect(ids(resultScreen.build({ ...win, couch: rows.slice(0, 1) }))).toContain('numbers');
  });

  it('o portão do hover: o ponteiro parado não rouba o foco; andar ou um aperto novo abre', () => {
    const gate = createHoverGate();
    const raw = createRawInputState();
    raw.pointerX = 640;
    raw.pointerY = 400;
    raw.pointerInside = true;
    expect(gate.filter(raw)).toBe(raw);
    // O tiro que vinha da partida, segurado: continua fechado; soltou e apertou de novo: abre.
    raw.mouseButtons = MOUSE_BUTTON.left;
    gate.arm();
    expect(gate.filter(raw).pointerInside).toBe(false);
    expect(gate.filter(raw).pointerInside).toBe(false);
    raw.mouseButtons = 0;
    expect(gate.filter(raw).pointerInside).toBe(false);
    raw.mouseButtons = MOUSE_BUTTON.left;
    expect(gate.filter(raw)).toBe(raw);
    raw.mouseButtons = 0;
    gate.arm();
    expect(gate.filter(raw).pointerInside).toBe(false);
    raw.pointerX = 641;
    expect(gate.filter(raw)).toBe(raw);
  });
});

describe('M12 (fase 2, revisão): o resultado cabe na tela com o atlas real', () => {
  const ROOT = resolve(import.meta.dirname, '..', '..', '..');
  const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
    files: Record<string, string>;
  };
  const fonts = parseFontPack(
    JSON.parse(readFileSync(join(ROOT, 'assets-src', RUNTIME.files['fonts/ui-fonts.json'] as string), 'utf8')),
  ).fonts;
  const TARGETS = [
    ['web 1280×720', 1280, 720, MIN_TEXT.phone, 0],
    ['web 640×360', 640, 360, MIN_TEXT.phone, 0],
    ['toque 640×360', 640, 360, MIN_TEXT.phone, MIN_TOUCH_TARGET],
    ['celular 1334×750 (DPR 2)', 1334, 750, MIN_TEXT.phone * 2, MIN_TOUCH_TARGET * 2],
    ['4:3 1024×768', 1024, 768, MIN_TEXT.phone, 0],
    ['Switch 1280×720', 1280, 720, MIN_TEXT.tv, 0],
    ['Switch 4:3 960×720', 960, 720, MIN_TEXT.tv, 0],
  ] as const;
  const full: ResultScreenData = {
    ...base,
    title: 'Vitória!',
    nemesis: 'Jorge the Immortal',
    victim: 'Bob Sniper',
    victimKills: 6,
    mvp: 'Tryhard Bob',
    teamScore: true,
  };
  /**
   * M13 (Q4): da 3ª partida em diante, com tudo o que cabe junto: a média, a rivalidade, o convite do passeio, o Outro
   * modo e 3 prêmios. O "Calibrar mira" é só da 1ª partida (sem média nem rivalidade): `m13First`.
   */
  const m13Full: ResultScreenData = {
    ...full,
    canHarder: true,
    focusEasier: false,
    otherMode: true,
    harderHint: true,
    average: 'Média: 3,1 abates · 31%',
    rivalry: 'Rivalidade com Jorge the Immortal: te pegou 12, você 4 · 3 partidas',
    prizes: ['Mira torta: Sergeant Pickles', 'Garçom das assistências: Captain Waffle', 'Kamikaze: Agent Nugget'],
  };
  const { average: _average, rivalry: _rivalry, ...m13Rest } = m13Full;
  const m13First: ResultScreenData = { ...m13Rest, calibrate: true };
  const COUCH_ROWS = [0, 1, 2, 3].map((seat) => ({
    seat,
    name: `Sergeant Sprinkles ${seat}`,
    color: COLORS.acao,
    kills: 23,
    deaths: 14,
    accuracy: '34%',
    streak: 7,
  }));

  /** M14 (T): o Gun Game, com a escada mais longa e os nomes compridos. */
  const LADDER = {
    seconds: Array.from({ length: 29 }, (_, i) => (i * 7) % 40),
    fastest: 1,
    slowest: 17,
    line: 'Mais rápida: Sewing Machine, 14 s · Mais demorada: Party Popper, 139 s',
    stabs: 'Facadas: deu 12, levou 10',
  };
  const nodesOf = (n: UiNode): UiNode[] => [n, ...('children' in n && n.children ? n.children.flatMap(nodesOf) : [])];
  const nodeOf = (root: UiNode, id: string): UiNode | undefined => nodesOf(root).find((n) => n.id === id);
  const ids = (root: UiNode): (string | undefined)[] => nodesOf(root).map((n) => n.id);
  const LADDER_COUCH = COUCH_ROWS.map((r) => ({ ...r, stabs: '12 / 10', stuck: 'Sewing Machine' }));

  it('M14 (T): a escada do Gun Game: uma barra por arma no lugar do Freguês; no sofá, as facadas e a que travou', () => {
    const one = ids(resultScreen.build({ ...m13Full, ladder: LADDER }));
    for (const id of ['ladderTitle', 'ladderStabs', 'rung0', 'rung28', 'ladderLine']) expect(one).toContain(id);
    expect(one).not.toContain('victim');
    expect(ids(resultScreen.build(m13Full))).not.toContain('ladderBars');
    const bar = nodeOf(resultScreen.build({ ...m13Full, ladder: LADDER }), 'rung17');
    expect(bar).toMatchObject({ color: COLORS.perigo });
    const couch = resultScreen.build({ ...m13Full, couch: LADDER_COUCH });
    expect(nodeOf(couch, 'c0-streak')).toMatchObject({ text: { literal: 'Sewing Machine' } });
    expect(nodeOf(couch, 'c0-accuracy')).toMatchObject({ text: { literal: '12 / 10' } });
  });

  it('a coluna inteira cabe na tela, com tudo junto (M13: no toque, apertada) e no sofá', () => {
    for (const [name, w, h, minTextPx, minTarget] of TARGETS) {
      const tight = resultTight(h, minTarget);
      for (const d of [
        { ...m13Full, tight },
        { ...m13First, tight },
        { ...m13Full, couch: COUCH_ROWS, tight },
        { ...m13Full, ladder: LADDER, tight },
        { ...m13First, ladder: LADDER, tight },
        { ...m13Full, couch: LADDER_COUCH, ladder: LADDER, tight },
      ]) {
        const l = layoutTree(resultScreen.build(d), { x: 0, y: 0, w, h }, 1, { fonts, minTextPx, minTarget });
        const main = l.byId.get('main')!;
        const r = l.rects.get(main)!;
        // A coluna inteira dentro da área útil (a tela menos a margem).
        const c = l.content;
        expect(r.y >= c.y - 1 && r.y + r.h <= c.y + c.h + 1, `${name}: coluna y=${r.y} h=${r.h}`).toBe(true);
        // M14 (T): o convite para subir não encosta nos botões.
        const hint = l.rects.get(l.byId.get('harderHint')!)!;
        const row = l.rects.get(l.byId.get('actions')!)!;
        expect(row.y - hint.y - hint.h, `${name}: convite`).toBeGreaterThanOrEqual(4);
        for (const node of l.order) {
          if (node.kind !== 'text') continue;
          const t = l.rects.get(node)!;
          expect(t.x >= -0.5 && t.x + t.w <= w + 0.5, `${name}: ${node.id} (${t.x}, ${t.w})`).toBe(true);
        }
      }
    }
  });

  it('nenhum botão sai da área útil e todo texto de botão cabe nele (normal, Tryhard, Cenário, online, travado)', () => {
    for (const [name, w, h, minTextPx, minTarget] of TARGETS) {
      for (const [variant, d] of [
        ['normal', full],
        ['Tryhard', { ...full, openLab: true }],
        ['Cenário', { ...full, scenario: true }],
        ['online', { ...full, online: true }],
        ['travado', { ...full, locked: true, nemesisSaved: true }],
        // M13 (Q4): o Outro modo, o Calibrar mira, a média, o convite do passeio, a rivalidade e 2 prêmios juntos.
        ['M13 cheio', m13Full],
        ['M13 1ª partida', m13First],
        ['M13 sofá', { ...m13Full, couch: COUCH_ROWS }],
        ['M13 Cenário', { ...m13Full, scenario: true }],
      ] as const) {
        // M13 (Q4): a cena aperta a tela pequena e o toque (`resultTight`).
        const dd = { ...d, tight: resultTight(h, minTarget) };
        const l = layoutTree(resultScreen.build(dd), { x: 0, y: 0, w, h }, 1, { fonts, minTextPx, minTarget });
        const c = l.content;
        const tag = `${name} [${variant}]`;
        for (const node of l.order) {
          if (node.kind !== 'button') continue;
          const r = l.rects.get(node)!;
          expect(r.x >= c.x - 1 && r.x + r.w <= c.x + c.w + 1, `${tag}: ${node.id} (${r.x}, ${r.w})`).toBe(true);
          expect(r.y >= c.y - 1 && r.y + r.h <= c.y + c.h + 1, `${tag}: ${node.id} (${r.y}, ${r.h})`).toBe(true);
          const text = l.texts.get(node);
          const padX = node.compact ? BUTTON_COMPACT.padX : BUTTON.padX;
          if (text) expect(text.width, `${tag}: ${node.id}`).toBeLessThanOrEqual(r.w - 2 * padX * l.scale + 0.01);
        }
      }
    }
  });

  it('o online com Nêmesis também tem o "Salvar na Oficina"', () => {
    expect(find(resultScreen.build({ ...full, online: true }), 'saveWorkshop')).not.toBeNull();
  });
});
