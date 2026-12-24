import { resolveBot, type BotRef, type MatchRecipe } from '@boboforces/format';
import { weaponCodeOf, weaponMaskBit } from './config/weapons.ts';

/**
 * As armas permitidas como máscara (o bit de cada arma: `weaponMaskBit`, M10). Mora aqui, e não na `sim.ts`, porque o
 * sorteio da primária dos bots (`botPrimaries`, na IA) faz a mesma conta antes de a sim existir.
 */

/** Máscara dos ids da lista; id desconhecido fica de fora; lista vazia ou ausente = 0 (todas). */
export function weaponMaskOf(ids: readonly string[] | undefined): number {
  let mask = 0;
  for (const id of ids ?? []) {
    const code = weaponCodeOf(id);
    if (code >= 0) mask |= weaponMaskBit(code);
  }
  return mask >>> 0;
}

/**
 * M2 (fase 4e): a lista da partida por cima da máscara `own` de alguém: a interseção das duas (se não sobrar nenhuma,
 * vale a da partida).
 */
export function withMatchWeapons(recipe: MatchRecipe, own: number): number {
  const allowed = recipe.weapons?.allowed;
  if (allowed === undefined || allowed.length === 0) return own;
  const mask = weaponMaskOf(allowed);
  const both = (own & mask) >>> 0;
  return own === 0 || both === 0 ? mask : both;
}

/** A máscara do bot `ref` no time `team`: a regra dele; sem ela, a do time (só no Sandbox); e a da partida por cima. */
export function botWeaponMask(recipe: MatchRecipe, ref: BotRef, team: number): number {
  let own = weaponMaskOf(resolveBot(recipe, ref).rules.weapons);
  if (own === 0 && recipe.mode === 'sandbox') own = weaponMaskOf(recipe.teams[team]?.weapons);
  return withMatchWeapons(recipe, own);
}
