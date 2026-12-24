import { loadoutWeapon, NO_WEAPON_CHOICE, WEAPON_SLOT, weaponSlotOf } from '../config/weapons.ts';
import type { SimContext } from '../context.ts';

/**
 * M14 (A0): a escolha do jogador em cada slot do loadout. O pedido viaja no `InputFrame.primary` (código da arma + 1; 0 =
 * manter) e o SLOT DA ARMA diz o que ele troca: um código de primária troca a primária, um de secundária (o revólver, a
 * Party Popper) a secundária, um de corpo a corpo (a marreta) a faca, no próximo renascer. As três escolhas convivem: um
 * pedido não mexe nas outras. A faixa das compras do BoboStrike (`STRIKE_BUY_BASE`, 200) fica longe dos códigos.
 */
export function chooseWeapon(ctx: SimContext, e: number, code: number): void {
  const s = ctx.s;
  switch (weaponSlotOf(code)) {
    case WEAPON_SLOT.primary:
      s.primaryChoice[e] = code;
      return;
    case WEAPON_SLOT.secondary:
      s.secondaryChoice[e] = code;
      return;
    case WEAPON_SLOT.melee:
      s.meleeChoice[e] = code;
      return;
  }
}

/** M14 (E): a secundária e o corpo a corpo do 1º spawn (`SimConfig.secondaries` e `melees`); um código de outro slot não vale. */
export function startSideChoices(
  ctx: SimContext,
  e: number,
  secondary: number | undefined,
  melee: number | undefined,
): void {
  if (secondary !== undefined && weaponSlotOf(secondary) === WEAPON_SLOT.secondary) chooseWeapon(ctx, e, secondary);
  if (melee !== undefined && weaponSlotOf(melee) === WEAPON_SLOT.melee) chooseWeapon(ctx, e, melee);
}

/** A escolha guardada do slot (`NO_WEAPON_CHOICE` = nenhuma: vale a arma de sempre). */
export function weaponChoice(ctx: SimContext, e: number, slot: number): number {
  const s = ctx.s;
  return slot === WEAPON_SLOT.primary
    ? s.primaryChoice[e]!
    : slot === WEAPON_SLOT.secondary
      ? s.secondaryChoice[e]!
      : slot === WEAPON_SLOT.melee
        ? s.meleeChoice[e]!
        : NO_WEAPON_CHOICE;
}

/**
 * A secundária ou o corpo a corpo com que `e` renasce (`loadoutWeapon`, com a máscara das armas liberadas dele). Nos modos
 * em que a arma se compra ou se acha (Bobo Zombies, BoboStrike e Royale), a escolha não vale: a pistola e a faca de
 * sempre são o começo da economia deles.
 */
export function sideWeapon(ctx: SimContext, e: number, slot: number, mask: number): number {
  const economy = ctx.zombiesMode || ctx.strike !== null || ctx.royale !== null;
  return loadoutWeapon(slot, mask, economy ? NO_WEAPON_CHOICE : weaponChoice(ctx, e, slot));
}
