import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEBUT_PRESET, decodeMap } from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { mapFactLines } from './map-card.ts';
import { MAP_AREA_M, mapAreaM, NIGHT_MAPS } from './map-facts.ts';
import { MENU_MAPS } from './maps.ts';
import { mapFactsLine } from './title-home.ts';

/** M13 (Q3a): a ficha do mapa da Personalizada. R37: e a tabela única do tamanho (a do loading também). */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('a ficha do mapa (M13, Q3a)', () => {
  it('R37: o tamanho de cada mapa é a área jogável do .bfmap compilado, e a noite é a hora dele', () => {
    expect(Object.keys(MAP_AREA_M).sort()).toEqual([...MENU_MAPS].sort());
    for (const id of MENU_MAPS) {
      const bytes = new Uint8Array(readFileSync(join(ROOT, 'assets-src', 'maps', 'generated', `${id}.bfmap`)));
      const map = decodeMap(bytes);
      const a = map.markers.playArea;
      expect(MAP_AREA_M[id], id).toEqual([a.maxX - a.minX, a.maxZ - a.minZ]);
      expect(NIGHT_MAPS.has(id), id).toBe(map.light.timeOfDay === 'night');
    }
  });

  it('R37: o loading e a ficha da Personalizada dão o mesmo tamanho (em metros inteiros)', () => {
    for (const id of MENU_MAPS) {
      const a = mapAreaM(id)!;
      const size = `${a.w} × ${a.d} m`;
      expect(mapFactsLine(id).startsWith(size), id).toBe(true);
      expect(mapFactLines({ ...DEBUT_PRESET, map: id }, 7)[0]!.startsWith(size), id).toBe(true);
    }
    // O Porto tem 71,5 m de fundo.
    expect(mapFactsLine('port')).toBe('88 × 72 m');
    expect(mapAreaM('nenhum')).toBeNull();
  });

  it('o tamanho, até quantos bobos (o teto do mapa e do aparelho, mais você) e o que o mapa tem', () => {
    expect(mapFactLines(DEBUT_PRESET, 12)).toEqual(['72 × 72 m · até 13 bobos', 'Armas no chão']);
    // O Ringue leva 7 bots; a Lua, a gravidade de série.
    expect(mapFactLines({ ...DEBUT_PRESET, map: 'ringue' }, 7)[0]).toBe('36 × 36 m · até 8 bobos');
    // O Royale Grande: os 48 do Arquipélago no PC (o teto dele, não o dos bots do aparelho).
    expect(mapFactLines({ ...DEBUT_PRESET, mode: 'royale.grande', map: 'archipelago' }, 47)[0]).toBe(
      '380 × 380 m · até 48 bobos',
    );
    // R37: a Lua é de noite (a hora do .bfmap), como no loading.
    expect(mapFactLines({ ...DEBUT_PRESET, map: 'moonbase' }, 40)[1]).toBe(
      'Gravidade da Lua · À noite · Armas no chão',
    );
    // O Zombies: os 4 do time, à noite.
    expect(mapFactLines({ ...DEBUT_PRESET, mode: 'zombies', map: 'base' }, 40)).toEqual([
      '46 × 48 m · até 4 bobos',
      'À noite',
    ]);
  });
});
