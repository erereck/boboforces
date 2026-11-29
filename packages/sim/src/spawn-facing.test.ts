import { angleDelta } from '@boboforces/shared';
import { cellCenter, createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { openSpawnYaw, startYawAwayFromMates } from './spawn-facing.ts';

/**
 * M12 (fase 7b): o nascido olha para o lado aberto. Chão de 40 × 40 m (piso a 0,5 m); o ponto em (10, 20) olhando
 * para +X (yaw −π/2).
 */

const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);
const AREA = { minX: 0, maxX: 40, minZ: 0, maxZ: 40 };
const EAST = -Math.PI / 2;
const X = cellCenter(20);
const Z = cellCenter(40);

function field(build?: (grid: ReturnType<typeof createWorldGrid>) => void) {
  const grid = createWorldGrid(80, 16, 80);
  fillBox(grid, 0, 0, 0, 79, 0, 79, concrete);
  build?.(grid);
  return grid;
}

describe('o yaw de nascimento (M12, fase 7b)', () => {
  it('com a vista livre à frente, fica o do marcador', () => {
    const grid = field();
    expect(openSpawnYaw(grid, blocks, null, AREA, X, 0.5, Z, EAST)).toBe(EAST);
  });

  it('de cara para uma parede a 2 m, vira para o lado aberto mais perto do rumo do marcador', () => {
    // Parede de 3 m em x = 12 m, de z = 10 a 30 m (o abrigo do Ringue); o lado de cá (x < 12) é livre.
    const grid = field((g) => fillBox(g, 24, 1, 20, 24, 6, 59, concrete));
    const yaw = openSpawnYaw(grid, blocks, null, AREA, X, 0.5, Z, EAST);
    // Não olha mais para a parede (±60° do leste)...
    expect(Math.abs(angleDelta(yaw, EAST))).toBeGreaterThan(Math.PI / 3);
    // ...nem para trás (o oeste, a 10 m da borda da área, é mais curto que o corredor ao norte e ao sul).
    expect(Math.abs(angleDelta(yaw, Math.PI / 2))).toBeGreaterThan(Math.PI / 4);
  });

  it('num nicho de 3 lados, olha para a saída', () => {
    // Nicho de 2 m: paredes ao leste (x = 11), ao norte (z = 19) e ao sul (z = 21); aberto para o oeste.
    const grid = field((g) => {
      fillBox(g, 22, 1, 37, 22, 6, 43, concrete);
      fillBox(g, 16, 1, 37, 22, 6, 37, concrete);
      fillBox(g, 16, 1, 43, 22, 6, 43, concrete);
    });
    const yaw = openSpawnYaw(grid, blocks, null, AREA, X, 0.5, Z, EAST);
    expect(Math.abs(angleDelta(yaw, Math.PI / 2))).toBeLessThan(0.01);
  });

  it('M13 (Q5): na largada, o humano não nasce de cara para a nuca do aliado posto à frente', () => {
    const grid = field();
    // Sem aliado, campo aberto: o rumo do ponto.
    expect(startYawAwayFromMates(grid, blocks, null, AREA, X, 0.5, Z, EAST, [])).toBe(EAST);
    // O aliado a 3 m bem na frente (leste) e o outro a 2 m, a 20°: o rumo sai de cima dos dois.
    const mates = [
      { x: X + 3, y: 0.5, z: Z },
      { x: X + 2 * Math.cos(0.35), y: 0.5, z: Z - 2 * Math.sin(0.35) },
    ];
    const yaw = startYawAwayFromMates(grid, blocks, null, AREA, X, 0.5, Z, EAST, mates);
    expect(Math.abs(angleDelta(yaw, EAST))).toBeGreaterThan(Math.PI / 6);
    for (const m of mates) {
      const dx = m.x - X;
      const dz = m.z - Z;
      const cos = (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / Math.hypot(dx, dz);
      expect(cos).toBeLessThan(Math.cos(Math.PI / 6));
    }
    // O de outro andar (2 m acima) não conta; o que está a mais de 4 m também não.
    expect(startYawAwayFromMates(grid, blocks, null, AREA, X, 0.5, Z, EAST, [{ x: X + 3, y: 2.5, z: Z }])).toBe(EAST);
    expect(startYawAwayFromMates(grid, blocks, null, AREA, X, 0.5, Z, EAST, [{ x: X + 5, y: 0.5, z: Z }])).toBe(EAST);
  });

  it('M13 (Q5, revisão): o aliado nunca leva o rumo para uma vista do cenário pior (a coluna atrás do abrigo)', () => {
    // O abrigo do Ringue: parede de 3 m a 2,5 m a leste e a borda da área a 2 m a oeste; o único corredor aberto (norte e
    // sul) tem aliados em coluna a 3 m. Nenhum rumo com a vista tão boa quanto a do corredor fica livre de aliado: fica
    // o rumo de partida (o da 7b), em vez de virar para a parede.
    const grid = field((g) => fillBox(g, 25, 1, 0, 25, 6, 79, concrete));
    const area = { minX: X - 2, maxX: 40, minZ: 0, maxZ: 40 };
    const NORTH = 0;
    const column = [
      { x: X, y: 0.5, z: Z - 3 },
      { x: X, y: 0.5, z: Z + 3 },
    ];
    expect(startYawAwayFromMates(grid, blocks, null, area, X, 0.5, Z, NORTH, column)).toBe(NORTH);
  });

  it('determinístico e no intervalo (−π, π]', () => {
    const grid = field((g) => fillBox(g, 24, 1, 20, 24, 6, 59, concrete));
    const a = openSpawnYaw(grid, blocks, null, AREA, X, 0.5, Z, EAST);
    const b = openSpawnYaw(grid, blocks, null, AREA, X, 0.5, Z, EAST);
    expect(b).toBe(a);
    expect(a).toBeGreaterThan(-Math.PI);
    expect(a).toBeLessThanOrEqual(Math.PI);
  });
});
