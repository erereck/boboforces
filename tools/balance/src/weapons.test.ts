import { ARSENAL, WEAPON_CODE, WEAPON_FIRE, weaponDef } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { classProblem, formatWeaponReport, runWeaponDuels, WEAPON_TABLE, weaponTheory } from './weapons.ts';

describe('robô por arma (M10)', () => {
  it('toda arma de fogo na faixa da classe dela (TTK sem errar, GDD §4.3)', () => {
    for (const w of WEAPON_TABLE) {
      if (w.pending === undefined) expect(classProblem(w.cls, weaponTheory(weaponDef(w.code)!)), w.name).toBeNull();
    }
    // As referências do GDD: fuzil 0,30 s, SMG 0,28 s, pistola 0,45 s.
    expect(weaponTheory(weaponDef(WEAPON_CODE.rifle)!).ttkBodyS).toBeCloseTo(0.3, 5);
    expect(weaponTheory(weaponDef(WEAPON_CODE.pistol)!).ttkBodyS).toBeCloseTo(0.45, 5);
    // A besta: o pente de 1 faz da recarga o intervalo.
    expect(weaponTheory(weaponDef(WEAPON_CODE.crossbow)!).intervalS).toBeCloseTo(1.5, 5);
  });

  it('M14: toda arma de fogo do arsenal está na tabela, com o nome do jogo, e nenhuma pendente', () => {
    for (const w of ARSENAL) {
      if (w.fire === WEAPON_FIRE.melee || w.fire === WEAPON_FIRE.thrown) continue;
      expect(WEAPON_TABLE.filter((x) => x.code === w.code).length, w.id).toBe(1);
    }
    expect(WEAPON_TABLE.filter((x) => x.pending !== undefined)).toEqual([]);
  });

  it('M14 (C): a conta da rajada e a da carga', () => {
    // A Hiccup: 4 balas = uma rajada inteira (2 intervalos de 1/15 s), a pausa e mais uma.
    const hiccup = weaponDef(WEAPON_CODE.burstRifle)!;
    const burst = weaponTheory(hiccup);
    expect(burst.ttkBodyS).toBeCloseTo((3 * 60) / hiccup.rpm, 5);
    expect(burst.ttkHeadS).toBeCloseTo((2 * 60) / hiccup.burstRpm, 5);
    // A Kettle: o tempo é o da carga; sem ferver, 2 na cabeça.
    const kettle = weaponTheory(weaponDef(WEAPON_CODE.chargeSniper)!);
    expect([kettle.bodyShots, kettle.tapHeadShots, kettle.ttkBodyS]).toEqual([1, 2, 0.7]);
    expect(classProblem('precision', { ...kettle, windupS: 0.2 })).not.toBeNull();
  });

  it('M14 (C): os bots matam com cada arma de jeito próprio (seguram a carga e o giro, esperam o chiclete)', () => {
    const codes = [
      WEAPON_CODE.burstRifle,
      WEAPON_CODE.ricochetRifle,
      WEAPON_CODE.minigun,
      WEAPON_CODE.airCannon,
      WEAPON_CODE.chargeSniper,
      WEAPON_CODE.stickyLauncher,
    ];
    const r = runWeaponDuels({ roundsPerWeapon: 6, seed: 42, codes });
    expect(r.ok).toBe(true);
    for (const row of r.rows) expect(row.decided, row.name).toBeGreaterThan(0);
  }, 60_000);

  it('as 5 armas novas decidem os duelos com ela (os bots matam com cada uma)', () => {
    const codes = [
      WEAPON_CODE.dmr,
      WEAPON_CODE.revolver,
      WEAPON_CODE.autoShotgun,
      WEAPON_CODE.crossbow,
      WEAPON_CODE.grenadeLauncher,
    ];
    const r = runWeaponDuels({ roundsPerWeapon: 4, seed: 42, codes });
    expect(r.rows.map((x) => x.code).sort()).toEqual([...codes].sort());
    for (const row of r.rows) {
      expect(row.decided, row.name).toBeGreaterThan(0);
      expect(row.ttkCount, row.name).toBeGreaterThan(0);
    }
    expect(r.ok).toBe(true);
    expect(formatWeaponReport(r)).toContain('Pinpoint');
  }, 60_000);
});
