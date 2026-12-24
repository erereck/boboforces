import type { MatchRecipe } from '@boboforces/format';
import { t } from '@boboforces/ui';
import { mapAreaM, NIGHT_MAPS } from './map-facts.ts';
import { MAP_WEAPON_SPOTS, mapGravity } from './maps.ts';

/**
 * M13 (Q3a): a ficha do mapa (a Personalizada, ao lado da miniatura): o tamanho, até quantos bobos, a gravidade da Lua,
 * a noite e as armas no chão. Mora no pedaço dos editores. R37: o tamanho e a noite vêm da tabela única do
 * `map-facts.ts` (a área jogável, a mesma do loading; conferida com o `.bfmap` no teste).
 */

/** No Bobo Zombies, até 4 humanos e bots de apoio (gameplay.md "Bobo Zombies"). */
const ZOMBIES_PLAYERS = 4;

/**
 * As linhas da ficha: "72 × 72 m · até 41 bobos" (`botCap`: o teto de bots da partida, o do mapa com o deste aparelho
 * ou o do Royale Grande, mais você; no Zombies, os 4 do time) e o que o mapa tem de diferente ("Gravidade da Lua · À
 * noite · Armas no chão").
 */
export function mapFactLines(r: MatchRecipe, botCap: number): string[] {
  const size = mapAreaM(r.map);
  const n = r.mode === 'zombies' ? ZOMBIES_PLAYERS : botCap + 1;
  const first = size !== null ? t('custom.card.size', { w: size.w, h: size.d, n }) : t('custom.card.players', { n });
  const extras: string[] = [];
  if (mapGravity(r.map) < 1) extras.push(t('custom.card.moon'));
  if (NIGHT_MAPS.has(r.map)) extras.push(t('custom.card.night'));
  // M14 (T): no Gun Game a escada dá a arma; as do chão não valem.
  if (MAP_WEAPON_SPOTS.has(r.map) && r.weapons?.ladder === undefined) extras.push(t('custom.card.weapons'));
  return extras.length > 0 ? [first, extras.join(t('rule.separator'))] : [first];
}
