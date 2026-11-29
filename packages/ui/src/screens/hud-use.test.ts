import { describe, expect, it } from 'vitest';
import { createDrawList, DRAW_OP } from '../draw-list.ts';
import { drawnCommands, syntheticFontPack, syntheticGlyphText } from '../test-fixtures.ts';
import { COLORS, MIN_TEXT } from '../tokens.ts';
import {
  createHudModel,
  drawHud,
  HUD_INTERACT,
  HUD_TOUCH_SIDE,
  layoutHudScreen,
  PRIMARY_LAYOUT,
  type HudModel,
  type HudRect,
} from './hud.ts';

/** M13 (Q1b): a tecla do usar na plaquinha de interagir, o nascer protegido e a legenda do seletor da arma. */

const fonts = syntheticFontPack().fonts;

function alive(): HudModel {
  const m = createHudModel();
  m.health = 100;
  m.maxHealth = 100;
  m.clip = 30;
  m.clipSize = 30;
  m.reserve = 90;
  return m;
}

const inside = (c: { x: number; y: number; w: number; h: number }, r: HudRect): boolean =>
  c.x >= r.x - 0.5 && c.y >= r.y - 0.5 && c.x + c.w <= r.x + r.width + 0.5 && c.y + c.h <= r.y + r.height + 0.5;

describe('a plaquinha de interagir com a tecla (M13, Q1b)', () => {
  const screen = layoutHudScreen(1, 1280, 720, { minTextPx: MIN_TEXT.tv });
  const view = screen.views[0]!;

  it('teclado: [E] e o texto; controle: o glifo e o "SEGURE:"; sem tecla, só o texto', () => {
    const m = alive();
    m.interact = HUD_INTERACT.door;
    m.interactCost = 750;
    m.interactKey = 'E';
    let list = createDrawList(4096);
    drawHud(list, fonts, m, view);
    const text = syntheticGlyphText(list);
    expect(text).toContain('E');
    expect(text).toContain('750');
    // O contorno âmbar da tecla.
    expect(drawnCommands(list).some((c) => c.op !== DRAW_OP.glyph && c.color === COLORS.acao)).toBe(true);

    m.interactKey = '';
    m.interactGlyph = 2;
    m.interactHold = true;
    list = createDrawList(4096);
    drawHud(list, fonts, m, view);
    expect(syntheticGlyphText(list)).toContain('SEGURE:');

    // Consertar e plantar já dizem "segure": sem o prefixo de novo; trocar a arma do chão, com ele.
    m.interact = HUD_INTERACT.repair;
    list = createDrawList(4096);
    drawHud(list, fonts, m, view);
    expect(syntheticGlyphText(list).split('SEGURE:').length).toBe(2);
    m.interact = HUD_INTERACT.text;
    m.interactName = 'SEGURE: PLANTAR';
    list = createDrawList(4096);
    drawHud(list, fonts, m, view);
    expect(syntheticGlyphText(list).split('SEGURE:').length).toBe(2);
    m.interactName = 'TROCAR POR RATTLER';
    list = createDrawList(4096);
    drawHud(list, fonts, m, view);
    expect(syntheticGlyphText(list)).toContain('SEGURE:TROCARPORRATTLER');

    // Sem tecla (a vista de um bot), a plaquinha de antes: o texto sozinho, sem contorno âmbar.
    const plain = alive();
    plain.interact = HUD_INTERACT.door;
    plain.interactCost = 750;
    list = createDrawList(4096);
    drawHud(list, fonts, plain, view);
    expect(syntheticGlyphText(list)).toContain('750');
    expect(drawnCommands(list).some((c) => c.op !== DRAW_OP.glyph && c.color === COLORS.acao)).toBe(false);
  });

  it('no celular, a plaquinha com a tecla cabe na vista (destro e canhoto)', () => {
    for (const [w, h] of [
      [844, 390],
      [667, 375],
    ] as const) {
      const s = layoutHudScreen(1, w, h, { minTextPx: MIN_TEXT.phone });
      for (const side of [HUD_TOUCH_SIDE.rightHanded, HUD_TOUCH_SIDE.leftHanded]) {
        const m = alive();
        m.touchSide = side;
        m.touchReserve = 346;
        m.interact = HUD_INTERACT.text;
        m.interactName = 'TROCAR POR DOOR KNOCKER';
        m.interactKey = 'USAR';
        const list = createDrawList(4096);
        drawHud(list, fonts, m, s.views[0]!);
        for (const c of drawnCommands(list)) expect(inside(c, s.rects[0]!), `${w}×${h}`).toBe(true);
        expect(syntheticGlyphText(list)).toContain('USAR');
        // A plaquinha (com o texto) fica fora da coluna dos botões de toque.
        const usar = drawnCommands(list).filter((c) => c.y > h * 0.5 && c.y < h * 0.8 && c.op === DRAW_OP.glyph);
        for (const c of usar) {
          if (side === HUD_TOUCH_SIDE.rightHanded) expect(c.x + c.w, `${w}×${h}`).toBeLessThanOrEqual(w - 346 + 0.5);
          else expect(c.x, `${w}×${h}`).toBeGreaterThanOrEqual(346 - 0.5);
        }
      }
    }
  });
});

describe('o nascer protegido (M13, Q1b)', () => {
  it('"PROTEGIDO 1,2" em cima da vida enquanto dura; some sem proteção e morto', () => {
    const screen = layoutHudScreen(1, 1280, 720, { minTextPx: MIN_TEXT.tv });
    const m = alive();
    m.protectS = 1.2;
    m.protectFrac = 0.8;
    let list = createDrawList(4096);
    drawHud(list, fonts, m, screen.views[0]!);
    expect(syntheticGlyphText(list)).toContain('PROTEGIDO1,2');
    for (const c of drawnCommands(list)) expect(inside(c, screen.rects[0]!)).toBe(true);
    m.protectS = 0;
    list = createDrawList(4096);
    drawHud(list, fonts, m, screen.views[0]!);
    expect(syntheticGlyphText(list)).not.toContain('PROTEGIDO');
    m.protectS = 1;
    m.dead = true;
    list = createDrawList(4096);
    drawHud(list, fonts, m, screen.views[0]!);
    expect(syntheticGlyphText(list)).not.toContain('PROTEGIDO');
  });
});

describe('o seletor da arma com o tipo e a munição (M13, Q1b)', () => {
  const names = ['Rattler', 'Pinpoint', 'Buzzer', 'Door Knocker', 'Leafblower', 'Peekaboo', 'Twang', 'Kaboomer'];
  const dead = (touch: number): HudModel => {
    const m = alive();
    m.dead = true;
    m.respawnS = 2.5;
    m.deathLabel = 'ABATIDO POR';
    m.deathName = 'Chill Bob';
    m.primaryNames = [...names, 'Bloop', 'Lawnmower'];
    m.primaryCategories = m.primaryNames.map(() => 'Fuzil · 30/90');
    m.touchSide = touch;
    m.touchReserve = touch === HUD_TOUCH_SIDE.none ? 0 : 360;
    return m;
  };

  it('a legenda aparece embaixo do nome onde cabe, sem descer do piso do texto', () => {
    for (const [w, h, min, touch] of [
      [1280, 720, MIN_TEXT.tv, HUD_TOUCH_SIDE.none],
      [1920, 1080, MIN_TEXT.tv, HUD_TOUCH_SIDE.none],
      [844, 390, MIN_TEXT.phone, HUD_TOUCH_SIDE.rightHanded],
    ] as const) {
      const s = layoutHudScreen(1, w, h, { minTextPx: min });
      const m = dead(touch);
      const list = createDrawList(8192);
      drawHud(list, fonts, m, s.views[0]!);
      const tag = `${w}×${h}`;
      expect(m.primaryHit.layout, tag).toBe(PRIMARY_LAYOUT.row);
      expect(m.primaryHit.count, tag).toBe(10);
      expect(syntheticGlyphText(list), tag).toContain('Fuzil·30/90');
      for (const g of drawnCommands(list).filter((c) => c.op === DRAW_OP.glyph)) {
        // O rótulo pequeno da faixa ("ABATIDO POR") é a exceção de sempre (0,8 do rótulo).
        if (g.color === COLORS.textoBaixo && g.h < min) continue;
        expect(g.h, tag).toBeGreaterThanOrEqual(min - 1e-6);
      }
      for (const c of drawnCommands(list)) expect(inside(c, s.rects[0]!), tag).toBe(true);
    }
  });

  it('revisão: no anel redondo (até 8), só o tipo (`primaryShort`): a legenda inteira encavalava as vizinhas', () => {
    const s = layoutHudScreen(1, 1280, 720, { minTextPx: MIN_TEXT.tv });
    const m = dead(HUD_TOUCH_SIDE.none);
    m.primaryNames = names.slice(0, 6);
    m.primaryCategories = m.primaryNames.map(() => 'Fuzil · 30/90');
    m.primaryShort = m.primaryNames.map(() => 'Fuzil');
    const list = createDrawList(8192);
    drawHud(list, fonts, m, s.views[0]!);
    expect(m.primaryHit.layout).toBe(PRIMARY_LAYOUT.ring);
    const text = syntheticGlyphText(list);
    expect(text).toContain('Fuzil');
    expect(text).not.toContain('30/90');
  });

  it('sem altura para a legenda (640×360), a fileira só com o nome, como antes', () => {
    const s = layoutHudScreen(1, 640, 360, { minTextPx: MIN_TEXT.switchSplit });
    const m = dead(HUD_TOUCH_SIDE.none);
    const list = createDrawList(8192);
    drawHud(list, fonts, m, s.views[0]!);
    expect(m.primaryHit.layout).toBe(PRIMARY_LAYOUT.row);
    expect(m.primaryHit.count).toBe(10);
  });
});
