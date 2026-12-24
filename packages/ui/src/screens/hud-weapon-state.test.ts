import { describe, expect, it } from 'vitest';
import { createDrawList, DRAW_OP, resetDrawList } from '../draw-list.ts';
import { drawnCommands, syntheticFontPack, syntheticGlyphText, type DrawnCommand } from '../test-fixtures.ts';
import { COLORS, MIN_TEXT, withAlpha } from '../tokens.ts';
import { createHudModel, drawHud, layoutHudScreen, type HudModel, type HudRect } from './hud.ts';

/** M14 (C): a barra do calor no lugar do número do pente e o anel da carga, na tela cheia e no sofá. */

const fonts = syntheticFontPack().fonts;
const SIZES = [
  { width: 640, height: 360, minTextPx: MIN_TEXT.switchSplit },
  { width: 667, height: 375, minTextPx: MIN_TEXT.phone },
  { width: 1280, height: 720, minTextPx: MIN_TEXT.tv },
  { width: 1920, height: 1080, minTextPx: MIN_TEXT.tv },
] as const;

function paint(size: (typeof SIZES)[number], count: number, set: (m: HudModel) => void) {
  const screen = layoutHudScreen(count, size.width, size.height, {
    minTextPx: count >= 3 ? MIN_TEXT.switchSplit : size.minTextPx,
  });
  return screen.views.map((view, i) => {
    const list = createDrawList(4096);
    resetDrawList(list, size.width, size.height);
    const m = createHudModel();
    m.clip = 73;
    m.clipSize = 100;
    m.reserve = 200;
    m.weaponName = 'Blender';
    m.weaponCategory = 'Giratória';
    set(m);
    drawHud(list, fonts, m, view);
    return { list, rect: screen.rects[i] as HudRect, commands: drawnCommands(list) };
  });
}

const rects = (cs: readonly DrawnCommand[], color: number): DrawnCommand[] =>
  cs.filter((c) => c.op === DRAW_OP.rect && c.color === color);
const inside = (c: DrawnCommand, r: HudRect): boolean =>
  c.x >= r.x - 0.5 && c.y >= r.y - 0.5 && c.x + c.w <= r.x + r.width + 0.5 && c.y + c.h <= r.y + r.height + 0.5;

describe('M14 (C): o anel da carga', () => {
  it('fica fora da retícula em qualquer tamanho e abertura, cabe na vista, e o nome da vítima começa embaixo dele', () => {
    for (const size of SIZES) {
      for (const count of [1, 2, 4]) {
        for (const spread of [0, 1]) {
          for (const scale of [1, 2]) {
            const tag = `${size.width}/${count}/${spread}/${scale}`;
            const base = (m: HudModel): void => {
              m.spread = spread;
              m.crosshairScale = scale;
            };
            const key = (c: DrawnCommand): string => [c.op, c.x, c.y, c.w, c.h, c.color].join();
            const extra = (set: (m: HudModel) => void): { cs: DrawnCommand[]; r: HudRect; all: DrawnCommand[] } => {
              const plain = new Set(paint(size, count, base)[0]!.commands.map(key));
              const v = paint(size, count, (m) => {
                base(m);
                set(m);
              })[0]!;
              return { cs: v.commands.filter((c) => !plain.has(key(c))), r: v.rect, all: v.commands };
            };
            const ring = extra((m) => (m.charge = 1));
            const cx = ring.r.x + ring.r.width / 2;
            const cy = ring.r.y + ring.r.height / 2;
            // O braço de baixo da retícula acaba antes do ponto de baixo do anel.
            const under = ring.cs.filter((c) => Math.abs(c.x + c.w / 2 - cx) < 3 && c.y > cy);
            const arm = Math.max(
              ...paint(size, count, base)[0]!
                .commands.filter((c) => Math.abs(c.x + c.w / 2 - cx) < 2 && c.y > cy && c.y < cy + size.height / 6)
                .map((c) => c.y + c.h),
            );
            expect(under.length, tag).toBeGreaterThan(0);
            expect(Math.min(...under.map((c) => c.y)), tag).toBeGreaterThanOrEqual(arm);
            for (const c of ring.cs) expect(inside(c, ring.r), tag).toBe(true);
            const bottom = Math.max(...ring.cs.map((c) => c.y + c.h));
            const both = extra((m) => {
              m.charge = 1;
              m.killName = 'Jorge';
              m.killNameAlpha = 1;
            });
            const ringKeys = new Set(ring.cs.map(key));
            const name = both.cs.filter((c) => !ringKeys.has(key(c)));
            // Na vista mais baixa o nome pode não caber (fica só o X).
            if (name.length > 0) expect(Math.min(...name.map((c) => c.y)), tag).toBeGreaterThanOrEqual(bottom);
          }
        }
      }
    }
  });
});

describe('M14 (C): o calor na HUD', () => {
  it('a barra entra no lugar do número (sem a reserva), cresce com o calor, e cabe em toda vista', () => {
    for (const size of SIZES) {
      for (const count of [1, 2, 4]) {
        let last = 0;
        for (const heat of [0.25, 0.5, 1]) {
          for (const v of paint(size, count, (m) => {
            m.heat = heat;
            m.heatWarm = heat >= 0.6;
          })) {
            const tag = `${size.width}/${count}/${heat}`;
            const text = syntheticGlyphText(v.list);
            expect(text, tag).not.toContain('73');
            expect(text, tag).not.toContain('200');
            for (const c of v.commands) expect(inside(c, v.rect), tag).toBe(true);
            const bar = rects(v.commands, heat >= 0.6 ? COLORS.acao : COLORS.texto)
              .filter((c) => c.x > v.rect.x + v.rect.width * 0.6 && c.y > v.rect.y + v.rect.height * 0.6)
              .sort((a, b) => b.w - a.w)[0];
            expect(bar, tag).toBeDefined();
            last = Math.max(last, bar!.w);
          }
        }
        expect(last).toBeGreaterThan(8);
      }
    }
  });

  it('travada fica vermelha, e o pisca só apaga', () => {
    const [a] = paint(SIZES[2], 1, (m) => {
      m.heat = 0.8;
      m.heatLocked = true;
    });
    expect(rects(a!.commands, COLORS.perigo).length).toBeGreaterThanOrEqual(1);
    const [b] = paint(SIZES[2], 1, (m) => {
      m.heat = 0.8;
      m.heatLocked = true;
      m.heatDim = true;
    });
    expect(rects(b!.commands, withAlpha(COLORS.perigo, 0.45)).length).toBeGreaterThanOrEqual(1);
  });

  it('sem calor, o número de sempre', () => {
    const [a] = paint(SIZES[2], 1, () => undefined);
    expect(syntheticGlyphText(a!.list)).toContain('73');
  });
});

describe('M14 (C): a carga em volta da mira', () => {
  it('12 pontos num anel no centro da vista: acendem com a carga, e cheia ficam maiores', () => {
    for (const size of SIZES) {
      for (const count of [1, 2, 4]) {
        const lit = (charge: number) =>
          paint(size, count, (m) => (m.charge = charge)).map((v) => {
            const cx = v.rect.x + v.rect.width / 2;
            const cy = v.rect.y + v.rect.height / 2;
            const dots = rects(v.commands, COLORS.acao).filter(
              (c) => Math.hypot(c.x + c.w / 2 - cx, c.y + c.h / 2 - cy) < v.rect.height * 0.25,
            );
            for (const c of v.commands) expect(inside(c, v.rect)).toBe(true);
            return { n: dots.length, w: dots[0]?.w ?? 0 };
          });
        const tag = `${size.width}/${count}`;
        expect(
          lit(-1).every((d) => d.n === 0),
          tag,
        ).toBe(true);
        expect(
          lit(0.5).every((d) => d.n === 6),
          tag,
        ).toBe(true);
        const full = lit(1);
        expect(
          full.every((d) => d.n === 12),
          tag,
        ).toBe(true);
        expect(full[0]!.w, tag).toBeGreaterThanOrEqual(lit(0.5)[0]!.w);
      }
    }
  });
});
