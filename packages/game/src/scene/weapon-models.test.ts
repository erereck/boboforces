import {
  ARSENAL,
  WEAPON_CODE,
  WEAPON_DESMONTADOR,
  weaponDef,
  weaponFamily,
  ZOMBIE_PERKS,
  type WeaponDef,
} from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { VIEW_KICK, viewKick } from './view-feel.ts';
import { FEEL_M14 } from './view-feel-m14.ts';
import { buildWeaponModels, hasScope, PROJECTILE_LOOK, projectileLook, reloadSeconds } from './weapon-models.ts';

const NONE = 255;
const BASE = ['pistol', 'smg', 'rifle', 'shotgun', 'sniper', 'rocket', 'lmg', 'knife', 'grenade', 'rocket-shell'];
const index = (...ids: string[]): Map<string, number> => new Map(ids.map((id, i) => [id, i]));

describe('modelos das armas com a reserva pela arma-base (M14)', () => {
  it('sem modelo próprio, toda arma aparece com o da família e o ajuste dela; nenhuma some', () => {
    const map = index(...BASE);
    const m = buildWeaponModels(map, NONE);
    for (const w of ARSENAL) {
      const family = weaponFamily(w.code);
      expect(m.model[w.code], w.id).toBe(map.get(weaponDef(family)!.id));
      expect(m.tweak[w.code], w.id).toBe(family);
    }
    expect(m.model[WEAPON_CODE.hammer]).toBe(map.get('knife'));
    expect(m.model[WEAPON_CODE.pocketShotgun]).toBe(map.get('pistol'));
  });

  it('com o modelo no pacote, a reserva se desliga sozinha (modelo e ajuste próprios)', () => {
    const map = index(...BASE, 'rifle.burst', 'bottle-rocket', 'gumdrop', 'knife.boomerang', 'grenade-launcher-shell');
    const m = buildWeaponModels(map, NONE);
    expect(m.model[WEAPON_CODE.burstRifle]).toBe(map.get('rifle.burst'));
    expect(m.tweak[WEAPON_CODE.burstRifle]).toBe(WEAPON_CODE.burstRifle);
    expect(m.projectile[WEAPON_CODE.miniRocket]).toBe(map.get('bottle-rocket'));
    expect(m.projectile[WEAPON_CODE.stickyLauncher]).toBe(map.get('gumdrop'));
    expect(m.projectile[WEAPON_CODE.boomerang]).toBe(map.get('knife.boomerang'));
    // O bumerangue deitado (o de voo) ganha do da mão.
    const flat = index(...BASE, 'knife.boomerang', 'boomerang');
    expect(buildWeaponModels(flat, NONE).projectile[WEAPON_CODE.boomerang]).toBe(flat.get('boomerang'));
  });

  it('o projétil sem modelo próprio voa com o da família, nunca com a arma que o atirou', () => {
    const map = index(...BASE, 'grenade-launcher-shell', 'crossbow-bolt', 'rocket.mini', 'rocket.sticky');
    const m = buildWeaponModels(map, NONE);
    expect(m.projectile[WEAPON_CODE.rocket]).toBe(map.get('rocket-shell'));
    expect(m.projectile[WEAPON_CODE.miniRocket]).toBe(map.get('rocket-shell'));
    expect(m.projectile[WEAPON_CODE.stickyLauncher]).toBe(map.get('grenade-launcher-shell'));
    expect(m.projectile[WEAPON_CODE.crossbow]).toBe(map.get('crossbow-bolt'));
    expect(m.projectile[WEAPON_CODE.rifle]).toBe(NONE);
  });

  it('o foguetinho aponta e solta rastro como o foguete; o virote só aponta; o bumerangue gira; o resto rola', () => {
    expect(projectileLook(WEAPON_CODE.boomerang)).toBe(PROJECTILE_LOOK.spin);
    expect(projectileLook(WEAPON_CODE.rocket)).toBe(PROJECTILE_LOOK.rocket);
    expect(projectileLook(WEAPON_CODE.miniRocket)).toBe(PROJECTILE_LOOK.rocket);
    expect(projectileLook(WEAPON_CODE.crossbow)).toBe(PROJECTILE_LOOK.bolt);
    for (const c of [
      WEAPON_CODE.grenade,
      WEAPON_CODE.grenadeLauncher,
      WEAPON_CODE.stickyLauncher,
      WEAPON_DESMONTADOR,
    ]) {
      expect(projectileLook(c), String(c)).toBe(PROJECTILE_LOOK.tumble);
    }
  });

  it('a luneta: a Kettle entra, e nas de antes nada muda (a sniper, as raras, a de tinta e o DMR)', () => {
    const before = (d: WeaponDef): boolean => d.adsZoom >= 3 || d.code === WEAPON_CODE.dmr;
    let scoped = 0;
    for (let c = 0; c < 48; c++) {
      const d = weaponDef(c);
      if (d === null) continue;
      expect(hasScope(d), d.id).toBe(before(d) || c === WEAPON_CODE.chargeSniper);
      if (hasScope(d)) scoped++;
    }
    expect(scoped).toBeGreaterThan(3);
    expect(hasScope(weaponDef(WEAPON_CODE.crossbow)!)).toBe(false);
  });

  it('a recarga na tela dura a da sim: por cartucho, por pente e na metade com a Speedy', () => {
    const rifle = weaponDef(WEAPON_CODE.rifle)!;
    const pump = weaponDef(WEAPON_CODE.shotgun)!;
    expect(pump.reloadPerRoundS).toBeGreaterThan(0);
    expect(reloadSeconds(rifle, false)).toBe(rifle.reloadS);
    expect(reloadSeconds(pump, false)).toBe(pump.reloadPerRoundS);
    expect(reloadSeconds(rifle, true)).toBe(rifle.reloadS * ZOMBIE_PERKS.speedyReloadMul);
    expect(reloadSeconds(null, false)).toBe(2);
  });

  it('o coice da mão: a linha da arma, ou a da categoria', () => {
    for (const w of ARSENAL) expect(viewKick(w), w.id).toBe(FEEL_M14[w.code] ?? VIEW_KICK[w.category]);
  });
});
