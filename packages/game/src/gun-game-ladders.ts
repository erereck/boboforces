import type { GunGameLadder } from '@boboforces/format';

/**
 * M14 (T): as escadas fixas do Gun Game, à parte do sorteio (`gun-game.ts`), que precisa do arsenal da sim: a
 * Personalizada (no pedaço dos editores, que carrega antes da sim) mostra a lista de cada uma.
 */

/** O último degrau de toda escada. */
export const LADDER_LAST = 'knife';

/** As escadas de lista fixa (as outras saem da semente da partida). */
export type FixedLadder = Exclude<GunGameLadder, 'random' | 'full'>;

/**
 * As escadas fixas. Cada degrau lista as opções em ordem de preferência: vale a primeira que o jogo tem (com o arsenal
 * novo, a Relâmpago troca as de sempre pelas rápidas dele); sem nenhuma, o degrau sai.
 */
export const FIXED_LADDERS: Readonly<Record<FixedLadder, readonly (readonly string[])[]>> = {
  classic: [
    ['rifle'],
    ['smg'],
    ['shotgun'],
    ['lmg'],
    ['sniper.crossbow'],
    ['rifle.dmr'],
    ['rocket'],
    ['shotgun.auto'],
    ['pistol.revolver'],
    ['sniper'],
    ['pistol'],
    [LADDER_LAST],
  ],
  // Só arma que mata rápido.
  lightning: [
    ['smg.rapid', 'smg'],
    ['rifle.burst', 'rifle'],
    ['shotgun.double', 'shotgun'],
    ['lmg'],
    ['shotgun.auto'],
    ['pistol.auto', 'pistol'],
    [LADDER_LAST],
  ],
  // As esquisitas, uma de cada jeito, sem duas lentas seguidas até o fim. A Big Sneeze (80 s no degrau) vem no meio: no
  // 2º degrau, um em cada dez últimos do placar não passava dela (p10 de 14% da escada; no 7º, 50%, em 80 partidas).
  crazy: [
    ['rifle.ricochet', 'rocket'],
    ['rocket.mini'],
    ['smg.beam'],
    ['sniper.crossbow'],
    ['lmg.minigun'],
    ['rocket.sticky'],
    ['shotgun.air', 'shotgun.auto'],
    ['sniper.charge'],
    ['pistol.pocket'],
    ['rocket.grenade-launcher'],
    ['pistol.revolver'],
    ['knife.hammer'],
    ['knife.boomerang'],
    [LADDER_LAST],
  ],
};
