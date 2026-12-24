import { hashCombine } from '@boboforces/shared';
import { WEAPON_CODE, WEAPON_DESMONTADOR, WEAPON_SLOT, WEAPONS } from './weapons.ts';
import { ZOMBIE_WONDER_WEIGHT } from './zombie.ts';

/**
 * M14 (B): em que modos as armas novas aparecem sozinhas, e com que raridade (#91). O critério é um só: as de sempre
 * continuam sendo a maior parte; as novas "sérias" (os fuzis, as SMGs, a Toaster, a Chatterbox) são comuns; as malucas
 * (a chaleira, o chiclete, o canhão de ar, o bumerangue…) são a surpresa. Números meus, revisáveis.
 */
export interface PoolEntry {
  readonly code: number;
  readonly weight: number;
}

const C = WEAPON_CODE;
const each = (weight: number, codes: readonly number[]): PoolEntry[] => codes.map((code) => ({ code, weight }));

/** As novas sérias, as malucas, as secundárias e as de corpo a corpo. */
const SERIOUS = [C.burstRifle, C.heavyRifle, C.ricochetRifle, C.rapidSmg, C.drumSmg, C.doubleShotgun];
const CRAZY = [C.chargeSniper, C.miniRocket, C.stickyLauncher, C.airCannon];
const SIDES = [C.autoPistol, C.pocketShotgun];
const HANDS = [C.hammer, C.boomerang];

/**
 * O loot do Bobo Royale (Mini e Grande): as 5 de antes pesam 4 cada (65% das armas do chão; só elas têm rara e épica), as
 * novas sérias 1 (26%) e as malucas 0,5 (10%). A marreta e o bumerangue vão no lugar da faca. Ficam de fora as duas de
 * calor (a Hair Dryer e a Blender): elas não gastam bala, e no Royale a bala é o jogo (#88).
 */
export const ROYALE_LOOT: readonly PoolEntry[] = [
  ...each(4, [C.smg, C.shotgun, C.rifle, C.sniper, C.pistol]),
  ...each(1, [...SERIOUS, ...SIDES]),
  ...each(0.5, [...CRAZY, ...HANDS]),
];

/**
 * A Caixa Misteriosa do Bobo Zombies: as primárias do M2 (1 cada), as novas sérias (0,5), as malucas e as que não são
 * primárias (0,25) e o Desmontador, com o peso acertado para sair tanto quanto antes (~5% dos giros).
 */
export const BOX_POOL: readonly PoolEntry[] = [
  ...each(
    1,
    WEAPONS.filter((w) => w.slot === WEAPON_SLOT.primary).map((w) => w.code),
  ),
  ...each(0.5, SERIOUS),
  ...each(0.25, [C.beamSmg, C.minigun, ...CRAZY, ...SIDES, ...HANDS]),
  { code: WEAPON_DESMONTADOR, weight: ZOMBIE_WONDER_WEIGHT },
];

/** As primas novas de cada arma dos pontos dos mapas (`weapons.pickups`). */
const SPOT_COUSINS: Readonly<Partial<Record<number, readonly number[]>>> = {
  [C.rifle]: [C.burstRifle, C.heavyRifle, C.ricochetRifle],
  [C.dmr]: [C.heavyRifle, C.chargeSniper],
  [C.smg]: [C.rapidSmg, C.drumSmg, C.beamSmg],
  [C.shotgun]: [C.doubleShotgun, C.airCannon],
  [C.autoShotgun]: [C.doubleShotgun, C.airCannon],
  [C.lmg]: [C.minigun],
  [C.sniper]: [C.chargeSniper],
  [C.crossbow]: [C.chargeSniper],
  [C.rocket]: [C.miniRocket],
  [C.grenadeLauncher]: [C.stickyLauncher],
};
/** A chance (%) de um tipo de arma do mapa virar uma prima nova na partida. */
export const SPOT_COUSIN_CHANCE = 40;
const SPOT_SALT = 0x53504f54;

/**
 * A arma que os pontos de `code` têm na partida de semente `seed`: a do mapa ou uma prima nova. O sorteio é por TIPO, não
 * por ponto: os dois fuzis de um mapa espelhado viram a mesma arma, e nenhum time ganha uma melhor.
 */
export function spotWeaponFor(seed: number, code: number): number {
  const cousins = SPOT_COUSINS[code];
  if (cousins === undefined) return code;
  const roll = hashCombine(seed >>> 0, (SPOT_SALT ^ code) >>> 0);
  if (roll % 100 >= SPOT_COUSIN_CHANCE) return code;
  return cousins[Math.floor(roll / 100) % cousins.length]!;
}
