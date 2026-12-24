import type { SimView } from '@boboforces/sim';
import { BLOCK_FLAG, createRayHit, raycastGrid } from '@boboforces/world';

const rayHit = createRayHit();

/** M14 (T): nada do mundo tapa a vista de (x, y, z) até `d` metros na direção (dx, dy, dz), unitária? Sem alocar. */
export function seesThrough(
  v: SimView,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  d: number,
): boolean {
  return !raycastGrid(v.world, v.blocks, x, y, z, dx, dy, dz, d, BLOCK_FLAG.blocksSight, rayHit, v.colliders);
}
