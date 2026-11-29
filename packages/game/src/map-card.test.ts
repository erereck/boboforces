import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEBUT_PRESET, decodeMap } from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { MAP_SIZE_M, mapFactLines } from './map-card.ts';
import { MENU_MAPS } from './maps.ts';

/** M13 (Q3a): a ficha do mapa da Personalizada. */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('a ficha do mapa (M13, Q3a)', () => {
  it('o tamanho de cada mapa é o do .bfmap compilado (a grade × 0,5 m)', () => {
    for (const id of MENU_MAPS) {
      const bytes = new Uint8Array(readFileSync(join(ROOT, 'assets-src', 'maps', 'generated', `${id}.bfmap`)));
      const map = decodeMap(bytes);
      expect(MAP_SIZE_M[id], id).toEqual([map.grid.sizeX / 2, map.grid.sizeZ / 2]);
    }
  });

  it('o tamanho, até quantos bobos (o teto do mapa e do aparelho, mais você) e o que o mapa tem', () => {
    expect(mapFactLines(DEBUT_PRESET, 12)).toEqual(['80 × 80 m · até 13 bobos', 'Armas no chão']);
    // O Ringue leva 7 bots; a Lua, a gravidade de série.
    expect(mapFactLines({ ...DEBUT_PRESET, map: 'ringue' }, 7)[0]).toBe('48 × 48 m · até 8 bobos');
    // O Royale Grande: os 48 do Arquipélago no PC (o teto dele, não o dos bots do aparelho).
    expect(mapFactLines({ ...DEBUT_PRESET, mode: 'royale.grande', map: 'archipelago' }, 47)[0]).toBe(
      '400 × 400 m · até 48 bobos',
    );
    expect(mapFactLines({ ...DEBUT_PRESET, map: 'moonbase' }, 40)[1]).toBe('Gravidade da Lua · Armas no chão');
    // O Zombies: os 4 do time, à noite.
    expect(mapFactLines({ ...DEBUT_PRESET, mode: 'zombies', map: 'base' }, 40)).toEqual([
      '68 × 68 m · até 4 bobos',
      'À noite',
    ]);
  });
});
