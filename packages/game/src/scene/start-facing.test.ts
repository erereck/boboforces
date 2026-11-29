import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeMap, decodeModelPack, parseLayerManifest } from '@boboforces/format';
import { METRICS, SPAWN_FACING, startYawAwayFromMates, type SimMap } from '@boboforces/sim';
import { BLOCK_FLAG, createRayHit, parseBlockDefs, raycastGrid } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { buildMapWorld, buildSimMap } from './world.ts';

/**
 * M13 (Q5, revisão): o rumo da largada dos humanos (`startYawAwayFromMates`) nos 12 mapas de verdade. Pior caso: todos
 * os outros pontos do time ocupados. A vista do cenário no rumo final (o pior de 3 rumos a ±22,5°, até `keepM`) nunca é
 * pior que a do rumo do ponto (o da 7b); e no Construto o humano do time A deixa de nascer de cara para o aliado.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const asset = (logical: string): Uint8Array =>
  new Uint8Array(readFileSync(join(ROOT, 'assets-src', RUNTIME.files[logical] as string)));
const text = (logical: string): string => new TextDecoder().decode(asset(logical));
const MAPS = Object.keys(RUNTIME.files)
  .filter((k) => k.startsWith('maps/') && k.endsWith('.bfmap'))
  .map((k) => k.slice(5, -6));

const hit = createRayHit();
const step = (Math.PI * 2) / SPAWN_FACING.directions;

/** A vista do cenário (sem aliado) no leque de ±22,5° do rumo, limitada a `keepM` (a mesma régua do `spawn-facing`). */
function sceneView(map: SimMap, x: number, y: number, z: number, yaw: number): number {
  let worst = Infinity;
  for (const a of [yaw - step, yaw, yaw + step]) {
    const dx = -Math.sin(a);
    const dz = -Math.cos(a);
    const area = map.playArea!;
    let range: number = SPAWN_FACING.rangeM;
    if (dx > 1e-9) range = Math.min(range, (area.maxX - x) / dx);
    else if (dx < -1e-9) range = Math.min(range, (area.minX - x) / dx);
    if (dz > 1e-9) range = Math.min(range, (area.maxZ - z) / dz);
    else if (dz < -1e-9) range = Math.min(range, (area.minZ - z) / dz);
    range = Math.max(0, range);
    const eye = y + METRICS.eyeHeight;
    const d = raycastGrid(
      map.grid,
      map.blocks,
      x,
      eye,
      z,
      dx,
      0,
      dz,
      range,
      BLOCK_FLAG.blocksSight,
      hit,
      map.colliders ?? null,
    )
      ? hit.distance
      : range;
    worst = Math.min(worst, d);
  }
  return Math.min(SPAWN_FACING.keepM, worst);
}

function loadMap(id: string): SimMap {
  const manifest = parseLayerManifest(JSON.parse(text('textures/blocos16.json')) as unknown);
  const layers = new Map(manifest.layers.map((l, i) => [l.name, i] as const));
  const world = buildMapWorld({
    map: decodeMap(asset(`maps/${id}.bfmap`)),
    blockDefs: parseBlockDefs(JSON.parse(text('blocks/blocks.json')) as unknown),
    blockLayer: (name) => layers.get(name),
    models: decodeModelPack(asset('models/modelos.bfmodel')).models,
  });
  return buildSimMap(world, null);
}

describe('o rumo da largada dos humanos (M13, Q5)', () => {
  it('nos 12 mapas, a vista do cenário no rumo final nunca é pior que a do rumo do ponto', () => {
    expect(MAPS.length).toBe(12);
    let teamPoints = 0;
    let turned = 0;
    for (const id of MAPS) {
      if (!decodeMap(asset(`maps/${id}.bfmap`)).markers.spawns.some((s) => s.team >= 0)) continue;
      const map = loadMap(id);
      map.spawns.forEach((sp, i) => {
        if (sp.team < 0) return;
        teamPoints++;
        const mates = map.spawns.filter((o, j) => j !== i && o.team === sp.team);
        const area = map.playArea ?? null;
        const yaw = startYawAwayFromMates(
          map.grid,
          map.blocks,
          map.colliders ?? null,
          area,
          sp.x,
          sp.y,
          sp.z,
          sp.yaw,
          mates,
        );
        if (yaw !== sp.yaw) turned++;
        const before = sceneView(map, sp.x, sp.y, sp.z, sp.yaw);
        const after = sceneView(map, sp.x, sp.y, sp.z, yaw);
        expect(after, `${id} #${i}: vista ${after.toFixed(2)} m < ${before.toFixed(2)} m`).toBeGreaterThanOrEqual(
          before - 1e-6,
        );
      });
    }
    expect(teamPoints).toBeGreaterThan(80);
    expect(turned).toBeGreaterThan(0);
  }, 120_000);

  it('no Construto, o humano do time A (o 1º ponto) não nasce mais de cara para o aliado do 2º ponto', () => {
    const map = loadMap('construto');
    const team = map.spawns.filter((s) => s.team === 0);
    const [me, ...rest] = team.slice(0, 4);
    const mates = rest.map((s) => ({ x: s.x, y: s.y, z: s.z }));
    const ahead = (yaw: number): number => {
      let near = Infinity;
      for (const m of mates) {
        const dx = m.x - me!.x;
        const dz = m.z - me!.z;
        const d = Math.hypot(dx, dz);
        if ((dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > Math.cos(Math.PI / 6)) near = Math.min(near, d);
      }
      return near;
    };
    // O rumo do ponto (o da 7b) olha o aliado a 3,2 m, quase no centro da mira; o da largada, ninguém a ±30°.
    expect(ahead(me!.yaw)).toBeLessThan(SPAWN_FACING.keepM);
    const yaw = startYawAwayFromMates(
      map.grid,
      map.blocks,
      map.colliders ?? null,
      map.playArea ?? null,
      me!.x,
      me!.y,
      me!.z,
      me!.yaw,
      mates,
    );
    expect(ahead(yaw)).toBe(Infinity);
  }, 60_000);
});
