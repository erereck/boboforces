import { createRng } from '@boboforces/shared';
import { FixedStep } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { createPrintFreeze } from './print-freeze.ts';

/** Anda frames de duração sorteada pela `FixedStep` de verdade até o pedido resolver. */
async function runTo(
  target: number,
  speed: number,
  seed: number,
  startTick = 0,
): Promise<{ tick: number; got: number }> {
  const freeze = createPrintFreeze();
  const step = new FixedStep(60);
  const rng = createRng(seed);
  let tick = startTick;
  const promise = freeze.request(target, speed, tick);
  for (let frame = 0; frame < 100_000 && freeze.active; frame++) {
    const dt = 0.004 + rng.next() * 0.09;
    tick += step.advance(freeze.frameSeconds(tick, dt, 60));
    freeze.settle(tick);
  }
  return { tick, got: await promise };
}

describe('congelar no tick (miniaturas)', () => {
  it('para exatamente no tick pedido, com qualquer ritmo de frames e aceleração', async () => {
    for (const [target, speed, seed] of [
      [1, 1, 1],
      [600, 1, 2],
      [1800, 4, 3],
      [2400, 16, 4],
      [77, 3, 5],
    ] as const) {
      const r = await runTo(target, speed, seed);
      expect(r, `${target} a ${speed}×`).toEqual({ tick: target, got: target });
    }
  });

  it('o tick que já passou congela onde está; o pedido novo resolve o velho com −1', async () => {
    expect(await runTo(10, 1, 7, 50)).toEqual({ tick: 50, got: 50 });
    const freeze = createPrintFreeze();
    const first = freeze.request(100, 1, 0);
    const second = freeze.request(200, 2, 0);
    expect(await first).toBe(-1);
    expect(freeze.frameSeconds(199, 1 / 60, 60)).toBeCloseTo(1 / 60, 9);
    expect(freeze.frameSeconds(0, 1 / 60, 60)).toBeCloseTo(2 / 60, 9);
    expect(freeze.settle(199)).toBe(false);
    expect(freeze.settle(200)).toBe(true);
    expect(await second).toBe(200);
    expect(freeze.active).toBe(false);
    // Sem pedido: o passo de sempre.
    expect(freeze.frameSeconds(0, 0.02, 60)).toBe(0.02);
    const third = freeze.request(300, Number.NaN, 0);
    freeze.cancel();
    expect(await third).toBe(-1);
  });
});
