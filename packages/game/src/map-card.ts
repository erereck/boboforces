import type { MatchRecipe } from '@boboforces/format';
import { t } from '@boboforces/ui';
import { MAP_WEAPON_SPOTS, mapGravity, type MenuMap } from './maps.ts';

/**
 * M13 (Q3a): a ficha do mapa (a Personalizada, ao lado da miniatura): o tamanho, até quantos bobos, a gravidade da Lua,
 * a noite e as armas no chão. Os números são os do `.bfmap` compilado (o teste confere: o menu não carrega mapa). Mora
 * no pedaço dos editores; o loading pode usar o mesmo.
 */

/** O chão de cada mapa em metros (a grade × 0,5 m), x × z. */
export const MAP_SIZE_M: Readonly<Record<MenuMap, readonly [number, number]>> = {
  construto: [80, 80],
  ringue: [48, 48],
  posto: [48, 48],
  base: [68, 68],
  airbase: [72, 72],
  island: [200, 200],
  construction: [80, 88],
  port: [96, 96],
  moonbase: [80, 80],
  'paint-hall': [72, 108],
  farm: [120, 120],
  archipelago: [400, 400],
};

/** Os mapas de noite (a luz do `.bfmap`; o Bobo Zombies e a Fortaleza). */
export const NIGHT_MAPS: ReadonlySet<string> = new Set<MenuMap>(['base', 'farm']);

/** No Bobo Zombies, até 4 humanos e bots de apoio (gameplay.md "Bobo Zombies"). */
const ZOMBIES_PLAYERS = 4;

/**
 * As linhas da ficha: "80 × 80 m · até 41 bobos" (`botCap`: o teto de bots da partida, o do mapa com o deste aparelho
 * ou o do Royale Grande, mais você; no Zombies, os 4 do time) e o que o mapa tem de diferente ("Gravidade da Lua · Armas
 * no chão").
 */
export function mapFactLines(r: MatchRecipe, botCap: number): string[] {
  const size = MAP_SIZE_M[r.map as MenuMap];
  const n = r.mode === 'zombies' ? ZOMBIES_PLAYERS : botCap + 1;
  const first =
    size !== undefined ? t('custom.card.size', { w: size[0], h: size[1], n }) : t('custom.card.players', { n });
  const extras: string[] = [];
  if (mapGravity(r.map) < 1) extras.push(t('custom.card.moon'));
  if (NIGHT_MAPS.has(r.map)) extras.push(t('custom.card.night'));
  if (MAP_WEAPON_SPOTS.has(r.map)) extras.push(t('custom.card.weapons'));
  return extras.length > 0 ? [first, extras.join(t('rule.separator'))] : [first];
}
