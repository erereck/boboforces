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

  it('a luminária embutida numa laje: um halo de cada lado (R37), na cor quente e com o alfa do nível', () => {
    const grid = createWorldGrid(16, 16, 16);
    // Laje de concreto em y = 8 (4 m) com a luminária no meio; ar embaixo e em cima.
    for (let x = 4; x < 12; x++) for (let z = 4; z < 12; z++) grid.set(x, 8, z, concrete);
    grid.set(8, 8, 8, lamp);
    const h = buildLightHalos(grid, registry);
    // R37: faces só em cima e embaixo (dois lados opostos): um halo de cada lado, cada um com a normal dele (o shader
    // só o mostra e só o puxa do lado de onde ele sai). Antes, um só no meio da laje, sem normal.
    expect(h.count).toBe(2);
    const sides = [halo(h.data, 0), halo(h.data, 1)].sort((p, q) => p[1]! - q[1]!);
    for (const [k, [x, y, z, radius, r, g, b, a, nx, ny, nz]] of sides.entries()) {
      expect(x).toBeCloseTo(4.25);
      expect(z).toBeCloseTo(4.25);
      // O centro da face de baixo (4 m − 2,5 cm) e o da de cima (4,5 m + 2,5 cm).
      expect(y).toBeCloseTo(k === 0 ? 3.975 : 4.525);
      expect(radius).toBeGreaterThanOrEqual(HALO.radiusMin);
      expect(radius).toBeLessThanOrEqual(HALO.radiusMax);
      expect(r).toBeGreaterThan(b!);
      expect(g).toBeGreaterThan(b!);
      expect(a).toBeGreaterThan(0);
      expect(a).toBeLessThanOrEqual(HALO.alphaMax);
      expect([nx, ny, nz]).toEqual([0, k === 0 ? -1 : 1, 0]);
    }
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
    /** Uma parede de 2 células (z = 3 e 4) com a faixa de painéis na face de fora (z = 4, de x0 a x1). */
    const wall = (x0: number, x1: number): ReturnType<typeof createWorldGrid> => {
      const g = createWorldGrid(16, 16, 16);
      for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) for (const z of [3, 4]) g.set(x, y, z, concrete);
      for (let x = x0; x < x1; x++) g.set(x, 4, 4, panel);
      return g;
    };
    const h = buildLightHalos(wall(0, 16), registry);
    expect(h.count).toBe(16 / HALO.bucketCells);
    // Mais faces, halo maior e mais forte que o de uma célula só (até o teto).
    const one = buildLightHalos(wall(4, 5), registry);
    expect(halo(h.data, 0)[3]).toBeGreaterThan(halo(one.data, 0)[3]!);
    expect(halo(h.data, 0)[7]).toBeGreaterThanOrEqual(halo(one.data, 0)[7]!);
  });

  it('R37: a faixa que dá a volta num pilar vira um halo por lado; a luz solta, um halo só para todo lado', () => {
    const grid = createWorldGrid(16, 16, 16);
    // Um pilar de 2 × 2 células (x, z = 4..5) com a faixa em y = 6, nas 4 faces dele.
    for (let y = 0; y < 16; y++) for (const x of [4, 5]) for (const z of [4, 5]) grid.set(x, y, z, concrete);
    for (const x of [4, 5]) for (const z of [4, 5]) grid.set(x, 6, z, panel);
    const h = buildLightHalos(grid, registry);
    expect(h.count).toBe(4);
    const normals = Array.from({ length: 4 }, (_, k) => halo(h.data, k).slice(8).join(',')).sort();
    expect(normals).toEqual(['-1,0,0', '0,0,-1', '0,0,1', '1,0,0']);
    // O centro de cada um fica do lado de fora da face dele (não no meio do pilar).
    for (let k = 0; k < 4; k++) {
      const [x, , z, , , , , , nx, , nz] = halo(h.data, k);
      expect((x! - 2.5) * nx! + (z! - 2.5) * nz!).toBeGreaterThan(0.5);
    }
    // A luminária solta (6 lados à mostra): um halo só, sem normal.
    const lone = createWorldGrid(16, 16, 16);
    lone.set(8, 8, 8, lamp);
    const l = buildLightHalos(lone, registry);
    expect(l.count).toBe(1);
    expect(halo(l.data, 0).slice(8)).toEqual([0, 0, 0]);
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

  it('R37: o halo de um lado só não passa do pilar ou da laje na frente da luz (a parede de trás não conta)', () => {
    /** Parede de 2 células (x = 3 e 4) com um painel em (4, 6, 8): só a face +x à mostra; `pillarZ` = um pilar na frente. */
    const wall = (pillarZ: number | null): number => {
      const grid = createWorldGrid(16, 16, 16);
      for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (const x of [3, 4]) grid.set(x, y, z, concrete);
      grid.set(4, 6, 8, panel);
      if (pillarZ !== null) for (let y = 0; y < 16; y++) for (const x of [5, 6]) grid.set(x, y, pillarZ, concrete);
      const h = buildLightHalos(grid, registry);
      expect(h.count).toBe(1);
      expect(halo(h.data, 0).slice(8)).toEqual([1, 0, 0]);
      return halo(h.data, 0)[3]!;
    };
    const free = wall(null);
    // A parede em volta da luz (atrás do plano da face) não encolhe o halo.
    expect(free).toBeCloseTo(Math.max(HALO.radiusMin, HALO.radiusBase + HALO.radiusPerFace), 6);
    // O pilar a 0,75 m do centro (a face dele em z = 5 m; o centro em z = 4,25): o raio para nele.
    expect(wall(10)).toBeCloseTo(0.75, 6);
    // Colado na luz: a meia célula.
    expect(wall(9)).toBeCloseTo(0.25, 6);
    // Longe (mais que o raio): nada muda.
    expect(wall(14)).toBeCloseTo(free, 6);
  });

  it('R37: a laje logo acima de uma faixa na parede também limita (o canto do teto)', () => {
    const grid = createWorldGrid(16, 16, 16);
    for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (const x of [3, 4]) grid.set(x, y, z, concrete);
    // 4 painéis numa faixa (um balde de 2 m) em y = 6, e o teto em y = 7 avançando 2 m para a frente da parede.
    for (let z = 8; z < 12; z++) grid.set(4, 6, z, panel);
    for (let x = 5; x < 9; x++) for (let z = 0; z < 16; z++) grid.set(x, 7, z, concrete);
    const h = buildLightHalos(grid, registry);
    expect(h.count).toBe(1);
    // O centro em y = 3,25 m; a laje começa em 3,5: o raio para a 0,25 m.
    expect(halo(h.data, 0)[3]).toBeCloseTo(0.25, 6);
  });

  it('de dia o halo nem é desenhado; à noite, cheio (a conta do BF_LIGHT_FLOOR)', () => {
    // Os céus dos presets (environment.ts): dia 0xb4cbe8 × 0,85; noite 0x4a5a80 × 0,7.
    expect(haloNight(0xb4 / 255, 0xcb / 255, 0xe8 / 255, 0.85)).toBe(0);
    expect(haloNight(0x4a / 255, 0x5a / 255, 0x80 / 255, 0.7)).toBe(1);
  });
});
