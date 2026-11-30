import { describe, expect, it } from 'vitest';
import { createDrawList, DRAW_OP } from '../draw-list.ts';
import { drawnCommands, syntheticFontPack, syntheticGlyphText, type DrawnCommand } from '../test-fixtures.ts';
import { COLORS, MIN_TEXT, withAlpha } from '../tokens.ts';
import { createHudModel, drawHud, HUD_TOUCH_SIDE, layoutHudScreen, type HudModel } from './hud.ts';

/** RF (o Royale de faca): o "+N" da munição do abate, em cima da munição (à esquerda do nome da arma). */

const fonts = syntheticFontPack().fonts;

function model(): HudModel {
  const m = createHudModel();
  m.health = 100;
  m.clip = 30;
  m.clipSize = 30;
  m.reserve = 36;
  m.weaponName = 'Rattler';
  m.weaponCategory = 'Fuzil';
  return m;
}

function draw(m: HudModel, w = 1280, h = 720, minTextPx: number = MIN_TEXT.tv): DrawnCommand[] {
  const view = layoutHudScreen(1, w, h, { minTextPx }).views[0]!;
  const list = createDrawList(4096);
  drawHud(list, fonts, m, view);
  return drawnCommands(list);
}

function text(m: HudModel, w = 1280, h = 720): string {
  const view = layoutHudScreen(1, w, h, { minTextPx: MIN_TEXT.tv }).views[0]!;
  const list = createDrawList(4096);
  drawHud(list, fonts, m, view);
  return syntheticGlyphText(list);
}

const amber = (c: DrawnCommand): boolean => c.op === DRAW_OP.glyph && c.color === COLORS.acao;

describe('HUD: o "+N" da munição do abate (RF)', () => {
  it('sem o campo, nada; com ele, "+6" em âmbar, na fileira de cima da munição, à esquerda do nome da arma', () => {
    expect(text(model())).not.toContain('+6');
    const m = model();
    m.ammoGain = 6;
    m.ammoGainAlpha = 1;
    m.ammoGainRise = 0;
    m.ammoGainName = '';
    expect(text(m)).toContain('+6');
    const all = draw(m);
    const gain = all.filter(amber);
    expect(gain.length).toBeGreaterThanOrEqual(2);
    // O nome da arma (texto claro em baixo) fica à direita do "+N", na mesma fileira.
    const name = all.filter((c) => c.op === DRAW_OP.glyph && c.color === COLORS.texto && c.y > 600);
    const gainRight = Math.max(...gain.map((c) => c.x + c.w));
    const gainTop = Math.min(...gain.map((c) => c.y));
    const nameRow = name.filter((c) => Math.abs(c.y - gainTop) < 6);
    expect(nameRow.length).toBeGreaterThan(0);
    expect(Math.min(...nameRow.map((c) => c.x))).toBeGreaterThan(gainRight);
    // Acima da munição ("30/36", a fileira de baixo).
    const ammo = all.filter((c) => c.op === DRAW_OP.glyph && c.y > gainTop + 10 && c.x > 1000);
    expect(ammo.length).toBeGreaterThan(0);
  });

  it('com a arma fora da mão, o nome dela depois do número; sumindo, sem "+N"; morto, nada', () => {
    const m = model();
    m.weaponName = 'Faca';
    m.weaponCategory = 'Faca';
    m.ammoMode = 0;
    m.ammoGain = 6;
    m.ammoGainAlpha = 1;
    m.ammoGainName = 'Rattler';
    expect(text(m)).toContain('+6Rattler');
    m.ammoGainAlpha = 0;
    expect(text(m)).not.toContain('+6');
    m.ammoGainAlpha = 0.5;
    const faded = draw(m).filter((c) => c.op === DRAW_OP.glyph && c.color === withAlpha(COLORS.acao, 0.5));
    expect(faded.length).toBeGreaterThan(0);
    m.ammoGainAlpha = 1;
    m.dead = true;
    m.respawnS = 0;
    expect(text(m)).not.toContain('+6');
  });

  it('sobe com a subida (0 com Reduzir efeitos: parado)', () => {
    const m = model();
    m.ammoGain = 4;
    m.ammoGainAlpha = 1;
    m.ammoGainRise = 0;
    const y0 = Math.min(
      ...draw(m)
        .filter(amber)
        .map((c) => c.y),
    );
    m.ammoGainRise = 1;
    const y1 = Math.min(
      ...draw(m)
        .filter(amber)
        .map((c) => c.y),
    );
    expect(y1).toBeLessThan(y0);
  });

  it('no toque (destro e canhoto) e no 3–4P o "+N" também aparece', () => {
    for (const side of [HUD_TOUCH_SIDE.rightHanded, HUD_TOUCH_SIDE.leftHanded]) {
      const m = model();
      m.touchSide = side;
      m.touchReserve = 360;
      m.ammoGain = 8;
      m.ammoGainAlpha = 1;
      const view = layoutHudScreen(1, 844, 390, { minTextPx: MIN_TEXT.phone }).views[0]!;
      const list = createDrawList(4096);
      drawHud(list, fonts, m, view);
      expect(syntheticGlyphText(list)).toContain('+8');
      // Dentro da vista.
      for (const c of drawnCommands(list).filter(amber)) {
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.x + c.w).toBeLessThanOrEqual(844);
      }
    }
    const m = model();
    m.ammoGain = 2;
    m.ammoGainAlpha = 1;
    const view = layoutHudScreen(4, 1280, 720, { minTextPx: MIN_TEXT.tv }).views[3]!;
    const list = createDrawList(4096);
    drawHud(list, fonts, m, view);
    expect(syntheticGlyphText(list)).toContain('+2');
  });
});
