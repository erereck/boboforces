import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import type { SimContext } from '../context.ts';

/**
 * RF (o vai-e-volta do online, revisão da RF): a troca de arma que a SIM faz por conta própria. O pedido de arma do
 * humano (`InputFrame.weapon`) vale em todo tick; quando a sim põe outra arma na mão (o loot e a arma do mapa, a
 * compra, o dono, o renascer), o pedido que o humano manda nos ticks seguintes ainda é o de antes (o amigo online só
 * fica sabendo da troca ~RTT depois, pelo evento), e o host voltava a mão para a arma antiga; o amigo seguia esse
 * evento e o ciclo não parava. Agora o pedido daquele momento fica travado (`SimState.staleWeapon`): repetido, é
 * "fica na que está" (`KEEP_HAND`); mudou, vale e solta a trava. Só para quadros de humano (`FRAME_HUMAN`): os bots
 * pedem a arma de novo a cada tick e não mudam (os goldens também não).
 */

/** Sem trava. */
export const NO_STALE = -1;
/** O pedido "fica na que está" (≥ `WEAPON_SLOT_COUNT`: o sistema de armas mantém a mão). */
export const KEEP_HAND = 255;

/** A sim pôs na mão de `e` a arma do slot `slot`: o pedido de agora do humano fica velho (ignorado até mudar). */
export function lockStaleRequest(ctx: SimContext, e: number, slot: number): void {
  const s = ctx.s;
  const w = s.inWeapon[e]!;
  if (w < WEAPON_SLOT_COUNT && w !== slot) s.staleWeapon[e] = w;
}

/** O pedido de arma `weapon` do quadro (de humano: `human`) de `e`, com a trava (no passo 1, `applyInput`). */
export function requestWeapon(ctx: SimContext, e: number, weapon: number, human: boolean): void {
  const s = ctx.s;
  if (human && weapon === s.staleWeapon[e]) {
    s.inWeapon[e] = KEEP_HAND;
    return;
  }
  s.inWeapon[e] = weapon;
  s.staleWeapon[e] = NO_STALE;
}
