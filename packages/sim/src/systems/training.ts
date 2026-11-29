import { isPrimaryWeapon, WEAPON_SLOT } from '../config/weapons.ts';
import { BOT_CONTROLLER_BASE } from '../constants.ts';
import type { SimContext } from '../context.ts';
import { ENTITY_FLAG } from '../entity.ts';
import { givePrimary } from './owner.ts';

/**
 * M13 (Q1b): o "Trocar arma" do Bobo Training. Fora do Treino a primária pedida (`InputFrame.primary`) vale no próximo
 * nascer (e continua assim: nada muda nos outros modos, nem nos goldens). No Treino, na BORDA do pedido do HUMANO vivo
 * (o valor mudou desde o último quadro, `lastPrimary`, como a compra do BoboStrike), a primária vai para a mão na hora,
 * cheia (a mesma troca do `giveWeapon` do dono), também a mesma que já estava (enche de novo). O pedido de mão no mesmo
 * quadro (`inWeapon`) vira o slot da primária: a pistola que estava na mão não volta no `weaponSystem`. A cena manda 0
 * por um quadro antes de pedir a mesma arma de novo (a borda). Parado na contagem, o pedido espera ela acabar. Os bots
 * (os alvos) não trocam.
 */
export function trainingPrimary(ctx: SimContext, e: number, primary: number, frozen: boolean): void {
  if (!ctx.training || frozen) return;
  const s = ctx.s;
  const prev = s.lastPrimary[e]!;
  s.lastPrimary[e] = primary;
  if (primary === prev) return;
  const code = primary - 1;
  if (code < 0 || !isPrimaryWeapon(code)) return;
  if (s.controller[e]! < 0 || s.controller[e]! >= BOT_CONTROLLER_BASE) return;
  if ((s.flags[e]! & (ENTITY_FLAG.dead | ENTITY_FLAG.downed)) !== 0) return;
  givePrimary(ctx, e, code);
  s.inWeapon[e] = WEAPON_SLOT.primary;
}
