import type { MenuMap } from './maps.ts';

/**
 * R37: o tamanho de cada mapa numa tabela só, para o loading (`mapFactsLine`, `title-home.ts`) e para a ficha da
 * Personalizada (`mapFactLines`, `map-card.ts`): antes eram duas, uma com a área jogável e a outra com a grade inteira
 * (o Construto 72 × 72 no loading e 80 × 80 na ficha). Vale a área jogável (`markers.playArea` do `.bfmap`, x × z, em
 * metros: a grade inclui a borda de fora, onde não se anda). O menu não carrega mapa; o teste confere com os `.bfmap`.
 */
export const MAP_AREA_M: Readonly<Record<MenuMap, readonly [w: number, d: number]>> = {
  construto: [72, 72],
  ringue: [36, 36],
  posto: [36, 36],
  base: [46, 48],
  airbase: [64, 64],
  island: [184, 184],
  construction: [72, 80],
  port: [88, 71.5],
  moonbase: [72, 72],
  'paint-hall': [64, 84],
  farm: [100, 100],
  archipelago: [380, 380],
};

/** R37: os mapas de noite (a hora do `.bfmap`; a Estação Lunar também), na ficha e no loading. */
export const NIGHT_MAPS: ReadonlySet<string> = new Set<MenuMap>(['base', 'moonbase', 'farm']);

/** A área jogável em metros inteiros (o Porto tem 71,5 de fundo: "88 × 72"); `null` num mapa fora da tabela. */
export function mapAreaM(map: string): { readonly w: number; readonly d: number } | null {
  const a = (MAP_AREA_M as Readonly<Record<string, readonly [number, number]>>)[map];
  return a === undefined ? null : { w: Math.round(a[0]), d: Math.round(a[1]) };
}
