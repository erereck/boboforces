import { botLevelFromRef, LEVEL_ORDER, resolveBot, type BotRef, type MatchRecipe } from '@boboforces/format';
import { hashCombine } from '@boboforces/shared';
import {
  ARSENAL,
  botWeaponMask,
  DEFAULT_PRIMARY,
  expandRecipe,
  isPrimaryWeapon,
  MAX_CONTROLLERS,
  ownerReserveSlots,
  WEAPON_CODE,
  weaponMaskBit,
  type WeaponCode,
} from '@boboforces/sim';

/**
 * Primária de cada bot (M2, fase 1d; gameplay.md §4.3: "nenhuma arma entra sem o bot saber quando usá-la"). Sorteio
 * determinístico pela semente da receita e pelo controlador, com os pesos abaixo (somam 100). Os bots de fábrica com
 * arma favorita (Jorge com a escopeta, Camper Carl com a sniper) e a primária do Laboratório chegam na fase 3; até lá,
 * todo bot sorteia.
 *
 * M14 (B): 40% dos bots vêm com uma das primárias novas: as de antes ficam com 60, na proporção de sempre; a família de
 * cada nova é a que cede o lugar (os papéis da partida seguem os mesmos), e as malucas pesam 1 a 3.
 */
export const BOT_PRIMARY_WEIGHTS: readonly { readonly code: WeaponCode; readonly weight: number }[] = [
  { code: WEAPON_CODE.rifle, weight: 18 },
  { code: WEAPON_CODE.smg, weight: 12 },
  { code: WEAPON_CODE.shotgun, weight: 9 },
  { code: WEAPON_CODE.lmg, weight: 8 },
  { code: WEAPON_CODE.sniper, weight: 7 },
  { code: WEAPON_CODE.rocket, weight: 6 },
  { code: WEAPON_CODE.burstRifle, weight: 5 },
  { code: WEAPON_CODE.heavyRifle, weight: 4 },
  { code: WEAPON_CODE.ricochetRifle, weight: 4 },
  { code: WEAPON_CODE.rapidSmg, weight: 4 },
  { code: WEAPON_CODE.drumSmg, weight: 3 },
  { code: WEAPON_CODE.beamSmg, weight: 3 },
  { code: WEAPON_CODE.doubleShotgun, weight: 4 },
  { code: WEAPON_CODE.airCannon, weight: 1 },
  { code: WEAPON_CODE.minigun, weight: 3 },
  { code: WEAPON_CODE.chargeSniper, weight: 3 },
  { code: WEAPON_CODE.miniRocket, weight: 3 },
  { code: WEAPON_CODE.stickyLauncher, weight: 3 },
];

/**
 * M12 (fase 7a): os pesos do Pela vibe e do De boa (os níveis fáceis de verdade): sem foguete (mirava no pé e o erro
 * do Pela vibe caía dentro da explosão) e só 5% de sniper; os outros quatro na proporção de antes (somam 100). M14 (B): com
 * 40% das novas também, sem as de explosão e sem a chaleira.
 */
export const BOT_PRIMARY_WEIGHTS_EASY: readonly { readonly code: WeaponCode; readonly weight: number }[] = [
  { code: WEAPON_CODE.rifle, weight: 21 },
  { code: WEAPON_CODE.smg, weight: 14 },
  { code: WEAPON_CODE.shotgun, weight: 11 },
  { code: WEAPON_CODE.lmg, weight: 9 },
  { code: WEAPON_CODE.sniper, weight: 5 },
  { code: WEAPON_CODE.burstRifle, weight: 6 },
  { code: WEAPON_CODE.heavyRifle, weight: 5 },
  { code: WEAPON_CODE.ricochetRifle, weight: 5 },
  { code: WEAPON_CODE.rapidSmg, weight: 5 },
  { code: WEAPON_CODE.drumSmg, weight: 4 },
  { code: WEAPON_CODE.beamSmg, weight: 4 },
  { code: WEAPON_CODE.doubleShotgun, weight: 5 },
  { code: WEAPON_CODE.airCannon, weight: 2 },
  { code: WEAPON_CODE.minigun, weight: 4 },
];

/** Sal do sorteio da primária (fixo: mudar muda o golden). */
const PRIMARY_SALT = 0x5052494d;

/**
 * Primária do bot do controlador `controller` numa partida de semente `seed` (`easy`: os pesos dos níveis fáceis). M14 (B,
 * revisão): `mask` são as armas que ele pode ter (`botWeaponMask`; 0 = todas): sorteia só entre elas, com os mesmos pesos
 * (antes, toda proibida virava a 1ª permitida no spawn, e com uma lista a maioria dos bots vinha com a mesma arma). Se
 * nenhuma da tabela pode (as do M10, ou só explosivo num nível fácil), qualquer primária permitida, com a mesma chance.
 */
export function botPrimary(seed: number, controller: number, easy = false, mask = 0): number {
  const can = (w: { readonly code: number }): boolean => mask === 0 || (mask & weaponMaskBit(w.code)) !== 0;
  let pool: readonly { readonly code: number; readonly weight: number }[] = (
    easy ? BOT_PRIMARY_WEIGHTS_EASY : BOT_PRIMARY_WEIGHTS
  ).filter(can);
  if (pool.length === 0)
    pool = ARSENAL.filter((w) => isPrimaryWeapon(w.code) && can(w)).map((w) => ({ code: w.code, weight: 1 }));
  const total = pool.reduce((a, w) => a + w.weight, 0);
  let roll = hashCombine(seed >>> 0, (PRIMARY_SALT ^ controller) >>> 0) % Math.max(1, total);
  for (const w of pool) {
    if (roll < w.weight) return w.code;
    roll -= w.weight;
  }
  return DEFAULT_PRIMARY;
}

/**
 * M12 (fase 7a): o bot da ref é dos níveis fáceis (Pela vibe ou De boa)? O nível rápido da ref ou, nos especiais e
 * embutidos, o da inteligência (a mesma conta do diretor).
 */
export function easyBotRef(recipe: MatchRecipe, ref: BotRef): boolean {
  const level = botLevelFromRef(ref) ?? LEVEL_ORDER[resolveBot(recipe, ref).intelligence.level] ?? 'normal';
  return level === 'vibe' || level === 'chill';
}

/**
 * Primária de cada controlador da receita (índice = controlador, `MAX_CONTROLLERS` posições) para o
 * `SimConfig.primaries`: bots pelo sorteio, humanos com a padrão (o menu radial da fase 2 escolhe a deles pelo
 * `InputFrame.primary`). M9 (fase 4): com a reserva do dono (`ownerReserve` bots), ela sorteia também. M12 (fase 7a):
 * os níveis fáceis sorteiam pelos pesos deles. M14 (B, revisão): só entre as armas que a regra do bot, a do time e a da
 * partida deixam.
 */
export function botPrimaries(recipe: MatchRecipe, humans: number, ownerReserve = 0): number[] {
  const out: number[] = new Array<number>(MAX_CONTROLLERS).fill(DEFAULT_PRIMARY);
  for (const slot of [...expandRecipe(recipe, humans), ...ownerReserveSlots(recipe, humans, ownerReserve)]) {
    if (slot.bot === null) continue;
    const mask = botWeaponMask(recipe, slot.bot, slot.team);
    out[slot.controller] = botPrimary(recipe.seed, slot.controller, easyBotRef(recipe, slot.bot), mask);
  }
  return out;
}
