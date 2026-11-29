import { createRawInputState, type MenuInput } from '@boboforces/input';
import { titleScreen, uiScale } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { createMenuController, setMenuSoundSink, tickMenuFrame, type MenuSound, type UiFrame } from './menu.ts';

function frame(width: number, height: number, userScale = 1): UiFrame {
  return { width, height, scale: uiScale(width, height, userScale), userScale, options: {}, revision: 1 };
}

const IDLE = { pressed: () => false } as unknown as MenuInput;

describe('menu', () => {
  it('aplica a escala da referência uma vez só (celular em paisagem, 667×375)', () => {
    const menu = createMenuController();
    menu.setRoot(titleScreen.build({ version: '0.0.1', codename: 'teste' }));
    const ui = frame(667, 375);
    menu.update(IDLE, createRawInputState(), ui);
    expect(menu.layout?.scale).toBeCloseTo(ui.scale, 6);
  });

  it('o tamanho escolhido pelo jogador multiplica a escala', () => {
    const menu = createMenuController();
    menu.setRoot(titleScreen.build({ version: '0.0.1', codename: 'teste' }));
    const ui = frame(1280, 720, 1.25);
    menu.update(IDLE, createRawInputState(), ui);
    expect(menu.layout?.scale).toBeCloseTo(1.25, 6);
  });
});

describe('menu: peças da fase 4a', () => {
  const press = (action: string): MenuInput => ({ pressed: (a: string) => a === action }) as unknown as MenuInput;
  const items = Array.from({ length: 20 }, (_, i) => ({
    kind: 'button' as const,
    id: `i${i}`,
    text: { literal: `item ${i}` },
    action: `act:${i}`,
    width: 400,
    height: 60,
  }));

  it('abas pedem a troca; a coluna com rolagem acompanha o foco descendo pelo D-pad', () => {
    const menu = createMenuController();
    menu.setRoot({
      kind: 'box',
      children: [{ kind: 'column', id: 'lista', scroll: true, height: 400, gap: 10, children: items }],
    });
    const ui = frame(1280, 720);
    const raw = createRawInputState();
    expect(menu.update(press('tabNext'), raw, ui).tab).toBe(1);
    for (let i = 0; i < 12; i++) menu.update(press('down'), raw, ui);
    expect(menu.focusedId).toBe('i12');
    menu.update(IDLE, raw, ui);
    const l = menu.layout!;
    const win = l.scrolls[0]!.rect;
    const r = l.rects.get(l.byId.get('i12')!)!;
    expect(r.y).toBeGreaterThanOrEqual(win.y);
    expect(r.y + r.h).toBeLessThanOrEqual(win.y + win.h);
  });

  it('o clique na seta de uma linha de opção muda o valor (delta), no rótulo só confirma', () => {
    const menu = createMenuController();
    menu.setRoot({
      kind: 'box',
      children: [
        {
          kind: 'button',
          id: 'nivel',
          text: { literal: 'Nível' },
          action: 'nivel',
          value: { literal: 'Normal' },
          width: 640,
        },
      ],
    });
    const ui = frame(1280, 720);
    const raw = createRawInputState();
    menu.update(IDLE, raw, ui);
    const l = menu.layout!;
    const r = l.rects.get(l.byId.get('nivel')!)!;
    const click = (x: number): { activated: string | null; delta: number } => {
      raw.pointerInside = true;
      raw.pointerX = x;
      raw.pointerY = r.y + r.h / 2;
      raw.mouseButtons = 1;
      menu.update(IDLE, raw, ui);
      raw.mouseButtons = 0;
      const nav = menu.update(IDLE, raw, ui);
      return { activated: nav.activated, delta: nav.delta };
    };
    expect(click(r.x + r.w - 20)).toEqual({ activated: 'nivel', delta: 1 });
    expect(click(r.x + 20)).toEqual({ activated: 'nivel', delta: 0 });
  });
});

describe('menu: a navegação (M13, Q3b)', () => {
  const press = (action: string): MenuInput => ({ pressed: (a: string) => a === action }) as unknown as MenuInput;
  const ui = frame(1280, 720);
  const items = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      kind: 'button' as const,
      id: `i${i}`,
      text: { literal: `item ${i}` },
      action: `act:${i}`,
      width: 400,
      height: 60,
    }));
  const listTree = (n: number) =>
    ({
      kind: 'box',
      children: [
        { kind: 'column', id: 'lista', anchor: 'topLeft', scroll: true, height: 400, gap: 10, children: items(n) },
      ],
    }) as const;
  const center = (menu: ReturnType<typeof createMenuController>, id: string): [number, number] => {
    const l = menu.layout!;
    const r = l.rects.get(l.byId.get(id)!)!;
    return [r.x + r.w / 2, r.y + r.h / 2];
  };

  it('o hover não rouba o foco com o ponteiro parado (tela nova, depois do D-pad, tremidinha); andando, rouba', () => {
    const menu = createMenuController();
    menu.setRoot(listTree(4));
    const raw = createRawInputState();
    menu.update(IDLE, raw, ui);
    // O ponteiro parado em cima do i2 quando a tela abre: o foco fica no inicial.
    const [x2, y2] = center(menu, 'i2');
    raw.pointerInside = true;
    raw.pointerX = x2;
    raw.pointerY = y2;
    menu.update(IDLE, raw, ui);
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i0');
    // Uma tremidinha (menos que o limiar) também não.
    raw.pointerX = x2 + 3;
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i0');
    // Andou de verdade: o hover volta.
    raw.pointerX = x2 + 20;
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i2');
    // O D-pad anda: o ponteiro parado (e a tremidinha) não puxa de volta.
    menu.update(press('down'), raw, ui);
    expect(menu.focusedId).toBe('i3');
    raw.pointerX = x2 + 22;
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i3');
    // Preso (pointer lock) e solto de novo no mesmo lugar: nada; o clique continua valendo na hora.
    raw.pointerLocked = true;
    menu.update(IDLE, raw, ui);
    raw.pointerLocked = false;
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i3');
    raw.mouseButtons = 1;
    menu.update(IDLE, raw, ui);
    raw.mouseButtons = 0;
    expect(menu.update(IDLE, raw, ui).activated).toBe('act:2');
  });

  it('a tela que volta (outro controlador andou no meio) fecha o portão do hover', () => {
    const a = createMenuController();
    const b = createMenuController();
    a.setRoot(listTree(4));
    b.setRoot(listTree(4));
    const raw = createRawInputState();
    raw.pointerInside = true;
    a.update(IDLE, raw, ui);
    const [x1, y1] = center(a, 'i1');
    raw.pointerX = x1 - 40;
    raw.pointerY = y1;
    a.update(IDLE, raw, ui);
    raw.pointerX = x1;
    a.update(IDLE, raw, ui);
    expect(a.focusedId).toBe('i1');
    a.focus('i0');
    a.update(IDLE, raw, ui);
    // Outra tela; o mouse anda nela e para em cima do i3 de A.
    const [x3, y3] = center(a, 'i3');
    raw.pointerX = x3;
    raw.pointerY = y3;
    b.update(IDLE, raw, ui);
    b.update(IDLE, raw, ui);
    a.update(IDLE, raw, ui);
    expect(a.focusedId).toBe('i0');
  });

  it('a roda rola a lista sem mexer no foco; o D-pad traz a rolagem de volta ao foco', () => {
    const menu = createMenuController();
    menu.setRoot(listTree(20));
    const raw = createRawInputState();
    menu.update(IDLE, raw, ui);
    const [x, y] = center(menu, 'i1');
    raw.pointerInside = true;
    raw.pointerX = x;
    raw.pointerY = y;
    menu.update(IDLE, raw, ui);
    raw.wheel = 3;
    menu.update(IDLE, raw, ui);
    raw.wheel = 0;
    menu.update(IDLE, raw, ui);
    const sc = menu.layout!.scrolls[0]!;
    expect(sc.offset).toBe(3 * 68);
    expect(menu.focusedId).toBe('i0');
    // A tela refeita (o mesmo foco) não puxa a lista de volta.
    menu.setRoot(listTree(20));
    menu.update(IDLE, raw, ui);
    expect(menu.layout!.scrolls[0]!.offset).toBe(3 * 68);
    // O D-pad: o 1º aperto traz o foco escondido à vista (revisão); o 2º anda, e a janela vai até ele.
    menu.update(press('down'), raw, ui);
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i0');
    menu.update(press('down'), raw, ui);
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i1');
    const l = menu.layout!;
    const r = l.rects.get(l.byId.get('i1')!)!;
    expect(r.y).toBeGreaterThanOrEqual(l.scrolls[0]!.rect.y);
  });

  it('o dedo arrasta a lista (e não confirma); o toque curto confirma', () => {
    const menu = createMenuController();
    menu.setRoot(listTree(20));
    const raw = createRawInputState();
    menu.update(IDLE, raw, ui);
    const [x, y] = center(menu, 'i3');
    const t = raw.touches[0]!;
    const touch = (ty: number, active = true): ReturnType<typeof menu.update> => {
      t.active = active;
      t.x = x;
      t.y = ty;
      return menu.update(IDLE, raw, ui);
    };
    t.id = 7;
    t.startX = x;
    t.startY = y;
    touch(y);
    touch(y - 6);
    expect(menu.layout!.scrolls[0]!.offset).toBe(0);
    touch(y - 150);
    expect(menu.layout!.scrolls[0]!.offset).toBe(150);
    expect(touch(y - 150, false).activated).toBeNull();
    expect(menu.focusedId).toBe('i0');
    // O toque curto: confirma o item debaixo do dedo.
    const [tx, ty] = center(menu, 'i5');
    t.id = 8;
    t.startX = tx;
    t.startY = ty;
    t.x = tx;
    touch(ty);
    expect(touch(ty + 2, false).activated).toBe('act:5');
  });

  it('revisão: a volta do laço só num aperto novo (segurado, para na ponta)', () => {
    const menu = createMenuController();
    menu.setRoot({ kind: 'box', children: [{ kind: 'column', wrap: true, gap: 10, children: items(3) }] });
    const raw = createRawInputState();
    menu.update(IDLE, raw, ui);
    menu.focus('i2');
    menu.update(IDLE, raw, ui);
    menu.update(press('down'), raw, ui);
    expect(menu.focusedId).toBe('i0');
    // A auto-repetição (apertos sem pausa): desce até a ponta e para nela.
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 5; k++) menu.update(IDLE, raw, ui);
      menu.update(press('down'), raw, ui);
    }
    expect(menu.focusedId).toBe('i2');
    // Solto um tempo, o aperto novo dá a volta.
    for (let k = 0; k < 61; k++) menu.update(IDLE, raw, ui);
    menu.update(press('down'), raw, ui);
    expect(menu.focusedId).toBe('i0');
  });

  it('revisão: depois da roda, o 1º aperto traz o foco escondido à vista em vez de agir nele', () => {
    const menu = createMenuController();
    menu.setRoot(listTree(20));
    const raw = createRawInputState();
    menu.update(IDLE, raw, ui);
    const [x, y] = center(menu, 'i2');
    raw.pointerInside = true;
    raw.pointerX = x;
    raw.pointerY = y;
    menu.update(IDLE, raw, ui);
    raw.wheel = 6;
    menu.update(IDLE, raw, ui);
    raw.wheel = 0;
    // O portão do hover fechado (o mouse não andou): o foco fica no i0, agora fora da janela.
    expect(menu.focusedId).toBe('i0');
    expect(menu.update(press('confirm'), raw, ui).activated).toBeNull();
    menu.update(IDLE, raw, ui);
    const l = menu.layout!;
    const r = l.rects.get(l.byId.get('i0')!)!;
    expect(r.y).toBeGreaterThanOrEqual(l.scrolls[0]!.rect.y);
    expect(menu.update(press('confirm'), raw, ui).activated).toBe('act:0');
    // Com o mouse mandando (andou), a roda leva o foco ao item que fica debaixo dele.
    raw.pointerX = x + 10;
    menu.update(IDLE, raw, ui);
    raw.pointerX = x + 30;
    menu.update(IDLE, raw, ui);
    raw.wheel = 2;
    menu.update(IDLE, raw, ui);
    raw.wheel = 0;
    const l2 = menu.layout!;
    const under = l2.rects.get(l2.byId.get(menu.focusedId!)!)!;
    expect(y).toBeGreaterThanOrEqual(under.y);
    expect(y).toBeLessThan(under.y + under.h);
  });

  it('revisão: o arrasto lento não perde movimento; o toque mostra o aperto e o arrasto devolve o foco', () => {
    const menu = createMenuController();
    menu.setRoot(listTree(20));
    const raw = createRawInputState();
    menu.update(IDLE, raw, ui);
    const [x, y] = center(menu, 'i3');
    const t = raw.touches[0]!;
    t.id = 3;
    t.active = true;
    t.x = t.startX = x;
    t.y = t.startY = y;
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i3');
    // 0,4 px por quadro: 200 quadros, 80 px.
    for (let k = 1; k <= 200; k++) {
      t.y = y - k * 0.4;
      menu.update(IDLE, raw, ui);
    }
    expect(menu.focusedId).toBe('i0');
    expect(Math.abs(menu.layout!.scrolls[0]!.offset - 80)).toBeLessThanOrEqual(1);
    t.active = false;
    expect(menu.update(IDLE, raw, ui).activated).toBeNull();
  });

  it('revisão: a tela que reabre depois de quadros sem ela (a pausa) fecha o portão do hover', () => {
    const menu = createMenuController();
    menu.setRoot(listTree(4));
    const raw = createRawInputState();
    raw.pointerInside = true;
    menu.update(IDLE, raw, ui);
    const [x1, y1] = center(menu, 'i1');
    raw.pointerX = x1 - 40;
    raw.pointerY = y1;
    menu.update(IDLE, raw, ui);
    raw.pointerX = x1;
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i1');
    menu.focus('i0');
    menu.update(IDLE, raw, ui);
    // A partida roda uns quadros (sem esta tela) e o mouse para em cima do i3.
    for (let k = 0; k < 3; k++) tickMenuFrame();
    const [x3, y3] = center(menu, 'i3');
    raw.pointerX = x3;
    raw.pointerY = y3;
    menu.update(IDLE, raw, ui);
    expect(menu.focusedId).toBe('i0');
  });

  it('a memória do D-pad: da fileira curta, ↑ volta ao card de onde se desceu', () => {
    const card = (id: string) => ({
      kind: 'button' as const,
      id,
      text: { literal: id },
      action: id,
      width: 180,
      height: 120,
    });
    const menu = createMenuController();
    // As fileiras do hub: numa coluna com rolagem.
    menu.setRoot({
      kind: 'box',
      children: [
        {
          kind: 'column',
          id: 'fileiras',
          scroll: true,
          height: 600,
          gap: 40,
          children: [
            { kind: 'row', gap: 14, children: [0, 1, 2, 3, 4, 5].map((i) => card(`a${i}`)) },
            { kind: 'row', gap: 14, children: [card('b0'), card('b1')] },
            { kind: 'row', gap: 14, children: [0, 1, 2, 3, 4, 5].map((i) => card(`c${i}`)) },
          ],
        },
      ],
    });
    const raw = createRawInputState();
    menu.update(IDLE, raw, ui);
    menu.focus('a4');
    menu.update(IDLE, raw, ui);
    menu.update(press('down'), raw, ui);
    expect(menu.focusedId).toBe('b1');
    menu.update(press('down'), raw, ui);
    expect(menu.focusedId).toBe('c4');
    menu.update(press('up'), raw, ui);
    menu.update(press('up'), raw, ui);
    expect(menu.focusedId).toBe('a4');
  });
});

describe('menu: sons (M2, fase 7c)', () => {
  it('andar toca "move", confirmar "confirm", voltar "back"; sem ligação, mudo', () => {
    const heard: MenuSound[] = [];
    setMenuSoundSink((k) => heard.push(k));
    try {
      const menu = createMenuController();
      menu.setRoot(titleScreen.build({ version: '0.0.1', codename: 'teste' }));
      const ui = frame(1280, 720);
      const press = (action: string): MenuInput => ({ pressed: (x: string) => x === action }) as unknown as MenuInput;
      menu.update(IDLE, createRawInputState(), ui);
      menu.update(press('down'), createRawInputState(), ui);
      menu.update(press('confirm'), createRawInputState(), ui);
      menu.update(press('back'), createRawInputState(), ui);
      menu.update(IDLE, createRawInputState(), ui);
      expect(heard).toEqual(['move', 'confirm', 'back']);
    } finally {
      setMenuSoundSink(null);
    }
  });

  it('M12 (fase 3): o D-pad que bate na borda toca "edge" (o foco fica)', () => {
    const heard: MenuSound[] = [];
    setMenuSoundSink((k) => heard.push(k));
    try {
      const menu = createMenuController();
      menu.setRoot(titleScreen.build({ version: '0.0.1', codename: 'teste' }));
      const ui = frame(1280, 720);
      const press = (action: string): MenuInput => ({ pressed: (x: string) => x === action }) as unknown as MenuInput;
      menu.update(IDLE, createRawInputState(), ui);
      // M13 (D): na casa, o SOFÁ é o de baixo à esquerda: para a esquerda não tem para onde ir.
      menu.focus('couch');
      menu.update(IDLE, createRawInputState(), ui);
      menu.update(press('left'), createRawInputState(), ui);
      expect(menu.focusedId).toBe('couch');
      // Revisão: segurado (a auto-repetição), não toca de novo; solto por 1 s, o aperto novo toca.
      for (let i = 0; i < 5; i++) {
        menu.update(IDLE, createRawInputState(), ui);
        menu.update(press('left'), createRawInputState(), ui);
      }
      expect(heard).toEqual(['edge']);
      for (let i = 0; i < 61; i++) menu.update(IDLE, createRawInputState(), ui);
      menu.update(press('left'), createRawInputState(), ui);
      menu.update(press('right'), createRawInputState(), ui);
      expect(heard).toEqual(['edge', 'edge', 'move']);
    } finally {
      setMenuSoundSink(null);
    }
  });
});
