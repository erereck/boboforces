import { BLOCK_FLAG, createBlockRegistry, createWorldGrid, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { buildLightHalos, HALO, HALO_FLOATS, haloNight } from './light-halos.ts';

/**
 * M13 (Q5): o halo das luzes à noite. Grade de 16³ células (8 m); concreto, luminária (15) e painel (14) de teste.
 */
const SOLID = BLOCK_FLAG.solid | BLOCK_FLAG.blocksSight | BLOCK_FLAG.blocksBullets;
const registry = createBlockRegistry([
  { key: 'concrete', shape: 'cube', faces: [0, 0, 0, 0, 0, 0], flags: SOLID, frames: 1, stepSound: '' },
  {
    key: 'lamp',
    shape: 'cube',
    faces: [0, 0, 0, 0, 0, 0],
    flags: SOLID | BLOCK_FLAG.emissive,
    emissive: 15,
    frames: 1,
    stepSound: '',
  },
  {
    key: 'light-panel',
    shape: 'cube',
    faces: [0, 0, 0, 0, 0, 0],
    flags: SOLID | BLOCK_FLAG.emissive,
    emissive: 14,
    frames: 1,
    stepSound: '',
  },
]);
const concrete = makeCell(registry.byKey('concrete')!.id);
const lamp = makeCell(registry.byKey('lamp')!.id);
const panel = makeCell(registry.byKey('light-panel')!.id);

function halo(data: Float32Array, k: number): number[] {
  return Array.from(data.subarray(k * HALO_FLOATS, k * HALO_FLOATS + HALO_FLOATS));
}

describe('o halo das luzes à noite (M13, Q5)', () => {
  it('sem bloco emissivo, nenhum halo', () => {
    const grid = createWorldGrid(16, 16, 16);
    grid.set(2, 2, 2, concrete);
    expect(buildLightHalos(grid, registry).count).toBe(0);
  });

  it('a luminária embutida numa laje: um halo do lado de baixo, na cor quente e com o alfa do nível', () => {
    const grid = createWorldGrid(16, 16, 16);
    // Laje de concreto em y = 8 (4 m) com a luminária no meio; ar embaixo e em cima.
    for (let x = 4; x < 12; x++) for (let z = 4; z < 12; z++) grid.set(x, 8, z, concrete);
    grid.set(8, 8, 8, lamp);
    const h = buildLightHalos(grid, registry);
    expect(h.count).toBe(1);
    const [x, y, z, radius, r, g, b, a, nx, ny, nz] = halo(h.data, 0);
    // As faces à mostra são a de baixo e a de cima: o centro fica no meio da célula (o shader puxa para a câmera).
    expect(x).toBeCloseTo(4.25);
    expect(z).toBeCloseTo(4.25);
    expect(y).toBeCloseTo(4.25);
    expect(radius).toBeGreaterThanOrEqual(HALO.radiusMin);
    expect(radius).toBeLessThanOrEqual(HALO.radiusMax);
    expect(r).toBeGreaterThan(b!);
    expect(g).toBeGreaterThan(b!);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThanOrEqual(HALO.alphaMax);
    // Dos dois lados (em cima e embaixo): sem normal, o shader mostra dos dois lados.
    expect([nx, ny, nz]).toEqual([0, 0, 0]);
  });

  it('a luminária pendurada só com a face de baixo à mostra sai abaixo da célula', () => {
    const grid = createWorldGrid(16, 16, 16);
    for (let x = 4; x < 12; x++) for (let z = 4; z < 12; z++) for (let y = 8; y < 10; y++) grid.set(x, y, z, concrete);
    grid.set(8, 8, 8, lamp);
    const [, y, , , , , , , nx, ny, nz] = halo(buildLightHalos(grid, registry).data, 0);
    expect(y).toBeLessThan(4);
    // De um lado só: a normal para baixo (o shader não a mostra nem a puxa vista de cima, através da laje).
    expect([nx, ny, nz]).toEqual([0, -1, 0]);
  });

  it('uma faixa de painéis vira um halo por balde de 2 m (o neon comprido não vira uma bola só)', () => {
    const grid = createWorldGrid(16, 16, 16);
    for (let x = 0; x < 16; x++) grid.set(x, 4, 4, panel);
    const h = buildLightHalos(grid, registry);
    expect(h.count).toBe(16 / HALO.bucketCells);
    // Mais faces, halo maior e mais forte que o de uma célula só (até o teto).
    const one = buildLightHalos(
      (() => {
        const g = createWorldGrid(16, 16, 16);
        g.set(4, 4, 4, panel);
        return g;
      })(),
      registry,
    );
    expect(halo(h.data, 0)[3]).toBeGreaterThan(halo(one.data, 0)[3]!);
    expect(halo(h.data, 0)[7]).toBeGreaterThanOrEqual(halo(one.data, 0)[7]!);
  });

  it('as fontes das props entram antes dos blocos (o teto corta os baldes), no centro da célula, e o corte é contado', () => {
    const grid = createWorldGrid(16, 16, 16);
    grid.set(2, 2, 2, lamp);
    const h = buildLightHalos(grid, registry, [{ x: 10, y: 6, z: 10, level: 12 }]);
    expect(h.count).toBe(2);
    expect(h.dropped).toBe(0);
    expect(halo(h.data, 0).slice(0, 3)).toEqual([5.25, 3.25, 5.25]);
    const many = Array.from({ length: HALO.capacity + 10 }, (_, i) => ({ x: i % 16, y: 1, z: 1, level: 15 }));
    const capped = buildLightHalos(createWorldGrid(16, 16, 16), registry, many);
    expect(capped.count).toBe(HALO.capacity);
    expect(capped.dropped).toBe(10);
  });

  it('de dia o halo nem é desenhado; à noite, cheio (a conta do BF_LIGHT_FLOOR)', () => {
    // Os céus dos presets (environment.ts): dia 0xb4cbe8 × 0,85; noite 0x4a5a80 × 0,7.
    expect(haloNight(0xb4 / 255, 0xcb / 255, 0xe8 / 255, 0.85)).toBe(0);
    expect(haloNight(0x4a / 255, 0x5a / 255, 0x80 / 255, 0.7)).toBe(1);
  });
});
