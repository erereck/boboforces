import { USE_READY, WEAPON_SLOT_COUNT, type UseReadyMode } from '@boboforces/input';
import { ROYALE, WEAPON_FIRE, weaponDef, type SimView, type WeaponDef } from '@boboforces/sim';
import { HUD_DOWNED, HUD_INTERACT, type HudModel } from '@boboforces/ui';

/**
 * M13 (C1): há o que usar perto nesta vista, lido da HUD que acabou de ser preenchida (a mesma conta que acende a
 * plaquinha de interagir e o "SEGURE [botão] LEVANTAR"): a arma do chão ou da parede, a porta, a caixa, a máquina, a
 * janela, o gerador, plantar e desarmar a Boom Box, e o colega caído ao alcance. A cura do Royale fica de fora (é
 * segurar longe de tudo). O toque usa isto para mostrar o USAR (lá o usar tem botão próprio); o controle, pelo
 * `sharedUseMode`. `revivePrompt` = o texto do "segure: levantar" (o `reloadText` que o `game` põe embaixo da mira).
 */
export function hudUseNear(m: Readonly<HudModel>, revivePrompt: string): boolean {
  if (m.dead || m.downed !== HUD_DOWNED.none) return false;
  if (m.interact !== HUD_INTERACT.none) return true;
  return m.reloadText === revivePrompt && ((m.reloadKey ?? '') !== '' || (m.reloadGlyph ?? -1) >= 0);
}

/**
 * O botão de recarregar faria algo agora (a conta da sim, `weapons.ts`): uma arma de pente na mão (não a faca, a
 * granada nem a de calor, que esfria sozinha: a Big Brrt, a Hair Dryer, a Blender), com o pente incompleto, reserva e sem recarregar já. `m.clip` e
 * `m.reserve` são os da arma da mão.
 */
export function reloadWouldAct(m: Readonly<HudModel>, held: WeaponDef | null, reloading: boolean): boolean {
  if (held === null || reloading || held.clipSize <= 0 || held.heatPerShot > 0) return false;
  if (held.fire === WEAPON_FIRE.thrown || held.fire === WEAPON_FIRE.melee) return false;
  return m.reserve > 0 && m.clip < held.clipSize;
}

/** As plaquinhas de compra (porta, arma e munição da parede, máquina, caixa): sem pontos, nada a usar. */
function isPurchase(kind: number): boolean {
  return (
    kind === HUD_INTERACT.door ||
    kind === HUD_INTERACT.buy ||
    kind === HUD_INTERACT.buyAmmo ||
    kind === HUD_INTERACT.box
  );
}

/**
 * O papel do botão do controle que divide o usar com a recarga (`InputMapper.setUseReady`), e a plaquinha diz o mesmo
 * (o "SEGURE:" só fora do `tap`):
 * - `none`: nada para usar (ou a compra sem pontos, ou o que o `game` bloqueia: a munição já cheia, a arma que o
 *   próprio jogador acabou de largar): recarrega no aperto e usa segurando, como sempre;
 * - `tap`: há o que usar e recarregar não faria nada (`reloadWouldAct`): o toque usa (pega, compra, troca) e segurar
 *   usa desde o aperto (conserta, levanta);
 * - `hold`: há o que usar e a recarga faria algo: o toque recarrega (ao soltar) e segurar usa; nunca os dois.
 */
export function sharedUseMode(
  m: Readonly<HudModel>,
  revivePrompt: string,
  blocked: boolean,
  reloadActs: boolean,
): UseReadyMode {
  if (blocked || !hudUseNear(m, revivePrompt)) return USE_READY.none;
  if (isPurchase(m.interact) && !m.interactAfford) return USE_READY.none;
  return reloadActs ? USE_READY.hold : USE_READY.tap;
}

/**
 * A munição da parede (`buyAmmo`) com a arma `code` já cheia (pente e reserva): a sim não faz nada (`shop.ts`), e o
 * toque não vira o usar.
 */
export function wallAmmoFull(v: SimView, e: number, code: number): boolean {
  const def = weaponDef(code);
  if (def === null) return false;
  for (let s = 0; s < WEAPON_SLOT_COUNT; s++) {
    const k = e * WEAPON_SLOT_COUNT + s;
    if (v.loadout[k] === code) return v.slotClip[k]! >= def.clipSize && v.slotReserve[k]! >= def.reserve;
  }
  return false;
}

/**
 * A arma que o jogador acabou de largar na troca do Royale (ela cai no mesmo lugar e a plaquinha acende de novo): a
 * troca de volta por ela não vale no toque até ele se afastar (`awayM`) ou passar `holdS`.
 */
export const SWAP_BACK = { holdS: 2, awayM: ROYALE.swapReachM + 0.5 } as const;

export interface DroppedWeapon {
  /** O índice do item no chão (`SimView.pickups`); -1 = nenhum. */
  index: number;
  x: number;
  z: number;
  atS: number;
}

export function createDroppedWeapon(): DroppedWeapon {
  return { index: -1, x: 0, z: 0, atS: 0 };
}

/** O evento `pickup` `drop` de quem é a vista (a troca solta a arma velha onde estava a nova). */
export function noteDroppedWeapon(d: DroppedWeapon, index: number, x: number, z: number, nowS: number): void {
  d.index = index;
  d.x = x;
  d.z = z;
  d.atS = nowS;
}

/** A troca pelo item `index` com o jogador em (`x`, `z`) é a de volta pela arma que ele largou (e ainda vale)? */
export function isSwapBack(d: DroppedWeapon, index: number, x: number, z: number, nowS: number): boolean {
  if (d.index < 0) return false;
  const dx = x - d.x;
  const dz = z - d.z;
  if (nowS - d.atS > SWAP_BACK.holdS || dx * dx + dz * dz > SWAP_BACK.awayM * SWAP_BACK.awayM) {
    d.index = -1;
    return false;
  }
  return index === d.index;
}
