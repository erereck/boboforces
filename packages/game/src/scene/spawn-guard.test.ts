import { ENTITY_FLAG, type SimView } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { createSpawnGuard, protectGlow, protectLeftS, SPAWN_GUARD, trackSpawnGuard } from './spawn-guard.ts';

/** Uma view de mentira com 2 bobos (só o que o módulo lê). */
function fakeView() {
  return {
    count: 2,
    capacity: 4,
    tick: 0,
    alive: new Uint8Array([1, 1, 0, 0]),
    flags: new Uint32Array(4),
  };
}

describe('o nascer protegido à vista (M13, Q1b)', () => {
  it('conta da borda de subida da bandeira; some quando ela cai (atirou) e recomeça no próximo nascer', () => {
    const v = fakeView();
    const g = createSpawnGuard(2);
    v.tick = 100;
    v.flags[0] = ENTITY_FLAG.spawnProtected;
    trackSpawnGuard(g, v as unknown as SimView);
    expect(protectLeftS(g, v as unknown as SimView, 0, 1.5, 60)).toBeCloseTo(1.5, 6);
    expect(protectLeftS(g, v as unknown as SimView, 1, 1.5, 60)).toBe(0);
    v.tick = 130;
    trackSpawnGuard(g, v as unknown as SimView);
    expect(protectLeftS(g, v as unknown as SimView, 0, 1.5, 60)).toBeCloseTo(1, 6);
    // Atirou: a sim tira a bandeira.
    v.flags[0] = 0;
    v.tick = 131;
    trackSpawnGuard(g, v as unknown as SimView);
    expect(protectLeftS(g, v as unknown as SimView, 0, 1.5, 60)).toBe(0);
    // Nasceu de novo.
    v.tick = 400;
    v.flags[0] = ENTITY_FLAG.spawnProtected;
    trackSpawnGuard(g, v as unknown as SimView);
    expect(protectLeftS(g, v as unknown as SimView, 0, 1.5, 60)).toBeCloseTo(1.5, 6);
    // O morto com a bandeira (nunca acontece, mas não conta) e a capacidade que cresce.
    v.flags[1] = ENTITY_FLAG.spawnProtected | ENTITY_FLAG.dead;
    v.count = 3;
    v.alive[2] = 1;
    v.flags[2] = ENTITY_FLAG.spawnProtected;
    trackSpawnGuard(g, v as unknown as SimView);
    expect(protectLeftS(g, v as unknown as SimView, 1, 1.5, 60)).toBe(0);
    expect(protectLeftS(g, v as unknown as SimView, 2, 1.5, 60)).toBeCloseTo(1.5, 6);
  });

  it('o brilho fica abaixo do limiar do encolher (0,3) e parado com Reduzir efeitos', () => {
    for (let t = 0; t < 2; t += 0.01) {
      const g = protectGlow(t, false);
      expect(g).toBeGreaterThanOrEqual(SPAWN_GUARD.glowLow - 1e-9);
      expect(g).toBeLessThan(0.3);
    }
    expect(protectGlow(0.1, true)).toBe(protectGlow(0.7, true));
    expect(SPAWN_GUARD.glowHz).toBeLessThanOrEqual(3);
  });
});
