import { ENTITY_FLAG, ENTITY_KIND, FORTRESS, type SimView } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { generatorRepairNear, royaleHealAvailable, USE_NEAR, useButtonState } from './use-near.ts';

/** Uma view de mentira com 1 bobo e o gerador da Fortaleza em (10, 0, 10). */
function fakeView(x: number, z: number, hp = 1000) {
  return {
    count: 1,
    alive: new Uint8Array([1]),
    kind: new Uint8Array([ENTITY_KIND.bobo]),
    team: new Uint8Array([0]),
    flags: new Uint32Array(1),
    position: new Float32Array([x, 0, z]),
    heals: new Uint8Array([1]),
    healTicks: new Int32Array(1),
    fortress: { x: 10, y: 0, z: 10, maxHp: 4000, hp: new Float32Array([hp]) },
  } as unknown as SimView & { flags: Uint32Array; team: Uint8Array; healTicks: Int32Array };
}

describe('o que o usar faz perto sem aviso (M13, Q1b, revisão)', () => {
  it('o gerador da Fortaleza: perto, do time 0, de pé e com o gerador gasto', () => {
    const r = FORTRESS.repairReachM;
    expect(generatorRepairNear(fakeView(10 + r - 0.1, 10), 0)).toBe(true);
    expect(generatorRepairNear(fakeView(10 + r + 0.1, 10), 0)).toBe(false);
    expect(generatorRepairNear(fakeView(11, 10, 4000), 0)).toBe(false);
    const down = fakeView(11, 10);
    down.flags[0] = ENTITY_FLAG.downed;
    expect(generatorRepairNear(down, 0)).toBe(false);
    const other = fakeView(11, 10);
    other.team[0] = 1;
    expect(generatorRepairNear(other, 0)).toBe(false);
    expect(generatorRepairNear({ ...fakeView(11, 10), fortress: null } as unknown as SimView, 0)).toBe(false);
  });

  it('o kit do Royale: com kit e abaixo da vida máxima (não só abaixo de 70%), fora da cura em curso', () => {
    const v = fakeView(0, 0);
    expect(royaleHealAvailable(v, 0, 90, 100)).toBe(true);
    expect(royaleHealAvailable(v, 0, 100, 100)).toBe(false);
    v.healTicks[0] = 5;
    expect(royaleHealAvailable(v, 0, 50, 100)).toBe(false);
  });

  it('o USAR: à mostra com o que usar ou segurado; apagado um pouco depois; depois escondido', () => {
    expect(useButtonState(true, false, 0)).toBe(0);
    expect(useButtonState(false, true, 5)).toBe(0);
    expect(useButtonState(false, false, USE_NEAR.ghostS / 2)).toBe(2);
    expect(useButtonState(false, false, USE_NEAR.ghostS + 0.01)).toBe(1);
  });
});
