import { MELEE_SLOT, USE_READY } from '@boboforces/input';
import { WEAPON_BIG_BRRT, WEAPON_CODE, WEAPON_SLOT, weaponDef } from '@boboforces/sim';
import { createHudModel, HUD_DOWNED, HUD_INTERACT } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import {
  createDroppedWeapon,
  hudUseNear,
  isSwapBack,
  noteDroppedWeapon,
  reloadWouldAct,
  sharedUseMode,
  SWAP_BACK,
} from './use-ready.ts';

const REVIVE = 'segure: levantar';

describe('M13 (C1): o que usar perto e o papel do botão dividido, pela HUD', () => {
  it('a plaquinha de interagir acesa (porta, arma, janela, troca do chão) e o colega caído com a tecla', () => {
    const m = createHudModel();
    expect(hudUseNear(m, REVIVE)).toBe(false);
    for (const kind of [HUD_INTERACT.repair, HUD_INTERACT.door, HUD_INTERACT.buy, HUD_INTERACT.boxTake]) {
      m.interact = kind;
      expect(hudUseNear(m, REVIVE)).toBe(true);
    }
    m.interact = HUD_INTERACT.text;
    expect(hudUseNear(m, REVIVE)).toBe(true);
    m.interact = HUD_INTERACT.none;
    // O "segure: levantar" embaixo da mira só conta com a tecla desenhada (o texto pode ter ficado de outro quadro).
    m.reloadText = REVIVE;
    expect(hudUseNear(m, REVIVE)).toBe(false);
    m.reloadGlyph = 2;
    expect(hudUseNear(m, REVIVE)).toBe(true);
    // A cura do Royale e o "recarrega" não contam.
    m.reloadText = 'segure: curar';
    expect(hudUseNear(m, REVIVE)).toBe(false);
    // Morto ou caído, nada.
    m.interact = HUD_INTERACT.door;
    m.downed = HUD_DOWNED.bleeding;
    expect(hudUseNear(m, REVIVE)).toBe(false);
    m.downed = HUD_DOWNED.none;
    m.dead = true;
    expect(hudUseNear(m, REVIVE)).toBe(false);
  });

  it('o papel: tap com a recarga inútil, hold com ela útil; nada sem pontos ou bloqueado', () => {
    const m = createHudModel();
    m.interact = HUD_INTERACT.buy;
    m.interactAfford = true;
    expect(sharedUseMode(m, REVIVE, false, false)).toBe(USE_READY.tap);
    expect(sharedUseMode(m, REVIVE, false, true)).toBe(USE_READY.hold);
    expect(sharedUseMode(m, REVIVE, true, false)).toBe(USE_READY.none);
    // A compra sem pontos não é o que usar (o toque recarrega; segurar ainda tenta e ouve o "não dá").
    m.interactAfford = false;
    expect(sharedUseMode(m, REVIVE, false, false)).toBe(USE_READY.none);
    // O que não é compra não olha os pontos (o \`interactAfford\` fica do quadro de outra plaquinha).
    m.interact = HUD_INTERACT.repair;
    expect(sharedUseMode(m, REVIVE, false, false)).toBe(USE_READY.tap);
    m.interact = HUD_INTERACT.none;
    expect(sharedUseMode(m, REVIVE, false, false)).toBe(USE_READY.none);
  });

  it('a recarga faria algo: pente incompleto, com reserva, sem recarregar; faca, granada e Big Brrt não', () => {
    const m = createHudModel();
    const pistol = weaponDef(WEAPON_CODE.pistol)!;
    m.clip = pistol.clipSize;
    m.reserve = 30;
    expect(reloadWouldAct(m, pistol, false)).toBe(false);
    m.clip = 3;
    expect(reloadWouldAct(m, pistol, false)).toBe(true);
    expect(reloadWouldAct(m, pistol, true)).toBe(false);
    m.reserve = 0;
    expect(reloadWouldAct(m, pistol, false)).toBe(false);
    m.reserve = 30;
    expect(reloadWouldAct(m, null, false)).toBe(false);
    expect(reloadWouldAct(m, weaponDef(WEAPON_CODE.knife), false)).toBe(false);
    expect(reloadWouldAct(m, weaponDef(WEAPON_CODE.grenade), false)).toBe(false);
    expect(reloadWouldAct(m, weaponDef(WEAPON_BIG_BRRT), false)).toBe(false);
  });

  it('a troca de volta pela arma que ele largou: bloqueada até se afastar ou passar o tempo', () => {
    const d = createDroppedWeapon();
    expect(isSwapBack(d, 4, 0, 0, 0)).toBe(false);
    noteDroppedWeapon(d, 4, 10, 10, 5);
    expect(isSwapBack(d, 4, 10, 10.3, 5.5)).toBe(true);
    // Outra arma do chão, não.
    expect(isSwapBack(d, 7, 10, 10.3, 5.5)).toBe(false);
    // Passou o tempo: libera (e esquece).
    expect(isSwapBack(d, 4, 10, 10, 5 + SWAP_BACK.holdS + 0.1)).toBe(false);
    noteDroppedWeapon(d, 4, 10, 10, 5);
    // Afastou-se: libera.
    expect(isSwapBack(d, 4, 10 + SWAP_BACK.awayM + 0.1, 10, 5.2)).toBe(false);
    expect(isSwapBack(d, 4, 10, 10, 5.3)).toBe(false);
  });

  it('os slots do input são os da sim (a faca)', () => {
    expect(MELEE_SLOT).toBe(WEAPON_SLOT.melee);
  });
});
