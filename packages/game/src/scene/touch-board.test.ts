import type { RawTouch } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import { closeTapToggle, createTapToggle, inTapArea, stepTapToggle } from './touch-board.ts';

const touch = (id: number, x: number, y: number, sx = x, sy = y): RawTouch => ({
  active: true,
  id,
  x,
  y,
  startX: sx,
  startY: sy,
});

describe('o placar no toque (M13, Q1b)', () => {
  // A plaquinha do placar: 120×30 px em (360, 12); a área de toque cresce até 44 px de altura.
  const step = (st: ReturnType<typeof createTapToggle>, ts: RawTouch[]): boolean =>
    stepTapToggle(st, ts, 360, 12, 120, 30, 44);

  it('o toque curto na plaquinha abre; outro fecha; a área tem 44 px', () => {
    // 30 px de altura viram 44: 7 px a mais em cima e embaixo.
    expect(inTapArea(400, 6, 360, 12, 120, 30, 44)).toBe(true);
    expect(inTapArea(400, 4, 360, 12, 120, 30, 44)).toBe(false);
    expect(inTapArea(400, 60, 360, 12, 120, 30, 44)).toBe(false);
    const st = createTapToggle();
    expect(step(st, [touch(1, 400, 25)])).toBe(false);
    expect(step(st, [])).toBe(true);
    step(st, [touch(2, 420, 20)]);
    expect(step(st, [])).toBe(false);
  });

  it('arrastar para fora, ou o dedo que nasceu fora (o analógico, a mira), não conta', () => {
    const st = createTapToggle();
    step(st, [touch(1, 400, 25)]);
    step(st, [touch(1, 400, 200, 400, 25)]);
    expect(step(st, [])).toBe(false);
    step(st, [touch(3, 400, 25, 100, 300)]);
    expect(step(st, [])).toBe(false);
    step(st, [touch(4, 400, 25)]);
    step(st, []);
    expect(st.open).toBe(true);
    closeTapToggle(st);
    expect(st.open).toBe(false);
  });
});
