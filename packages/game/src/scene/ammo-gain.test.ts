import { createHudModel } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { AMMO_GAIN, createAmmoGain, feelAmmoGain, fillAmmoGainHud, resetAmmoGain, stepAmmoGain } from './ammo-gain.ts';

/** RF (o Royale de faca): o "+N" da munição do abate (os tempos, a soma e o nome da arma fora da mão). */
const NAMES = ['Rattler', 'Pew', 'Brrt'];
const RIFLE = 0;
const PISTOL = 1;
const KNIFE = 6;

describe('o "+N" da munição do abate (RF)', () => {
  it('acende, sobe e some; a mesma arma em pouco tempo soma; outra arma começa outro', () => {
    const f = createAmmoGain();
    const m = createHudModel();
    fillAmmoGainHud(m, f, RIFLE, NAMES, false);
    expect(m.ammoGain).toBe(0);
    feelAmmoGain(f, RIFLE, 6);
    fillAmmoGainHud(m, f, RIFLE, NAMES, false);
    expect([m.ammoGain, m.ammoGainAlpha, m.ammoGainRise, m.ammoGainName]).toEqual([6, 1, 0, '']);
    stepAmmoGain(f, 0.2);
    feelAmmoGain(f, RIFLE, 6);
    fillAmmoGainHud(m, f, RIFLE, NAMES, false);
    expect(m.ammoGain).toBe(12);
    stepAmmoGain(f, 0.7);
    fillAmmoGainHud(m, f, RIFLE, NAMES, false);
    expect(m.ammoGainRise).toBeGreaterThan(0.4);
    // Outra arma: começa outro "+N".
    feelAmmoGain(f, PISTOL, 4);
    fillAmmoGainHud(m, f, PISTOL, NAMES, false);
    expect([m.ammoGain, m.ammoGainName]).toEqual([4, '']);
    // Some no fim (alfa caindo nos últimos 0,3 s) e sai.
    stepAmmoGain(f, AMMO_GAIN.showS - 0.1);
    fillAmmoGainHud(m, f, PISTOL, NAMES, false);
    expect(m.ammoGainAlpha).toBeGreaterThan(0);
    expect(m.ammoGainAlpha).toBeLessThan(1);
    stepAmmoGain(f, 0.2);
    fillAmmoGainHud(m, f, PISTOL, NAMES, false);
    expect(m.ammoGain).toBe(0);
    expect(m.ammoGainAlpha).toBe(0);
  });

  it('de faca na mão, o nome da arma que ganhou vai junto; Reduzir efeitos tira a subida; morto, nada', () => {
    const f = createAmmoGain();
    const m = createHudModel();
    feelAmmoGain(f, RIFLE, 6);
    stepAmmoGain(f, 0.5);
    fillAmmoGainHud(m, f, KNIFE, NAMES, true);
    expect([m.ammoGain, m.ammoGainName, m.ammoGainRise]).toEqual([6, 'Rattler', 0]);
    m.dead = true;
    fillAmmoGainHud(m, f, KNIFE, NAMES, false);
    expect(m.ammoGain).toBe(0);
    m.dead = false;
    resetAmmoGain(f);
    fillAmmoGainHud(m, f, KNIFE, NAMES, false);
    expect(m.ammoGain).toBe(0);
    // Nada para dar, nada na tela.
    feelAmmoGain(f, RIFLE, 0);
    expect(f.age).toBe(-1);
  });
});
