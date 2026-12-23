import { WEAPON_CODE, weaponDef, WEAPONS_M14 } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { cyclesAfterShot, foleyPitch } from './sound-feel.ts';
import { FEEL_M14, feelM14 } from './view-feel-m14.ts';
import {
  createFeelFrameSample,
  createFeelOutput,
  createViewFeel,
  feelFrame,
  feelShot,
  VIEW_KICK,
  viewKick,
} from './view-feel.ts';

/** M14 (frente S): o coice, a vibração, a cápsula, o ferrolho e o foley de cada arma nova. */

const codes = WEAPONS_M14.map((w) => w.code);

/** Atira `rps` vezes por segundo por 2 s e devolve o maior deslocamento da arma para trás e o maior "FOV punch". */
function fire(force: number, punch: boolean, rps: number, reduced: boolean): { back: number; punch: number } {
  const f = createViewFeel();
  const s = createFeelFrameSample();
  s.dt = 1 / 240;
  s.reduced = reduced;
  const base = createFeelOutput();
  feelFrame(f, s, 0, base);
  const out = createFeelOutput();
  let back = 0;
  let wide = 0;
  let next = 0;
  for (let t = 0; t < 2; t += s.dt) {
    if (t >= next) {
      feelShot(f, force, punch);
      next += 1 / rps;
    }
    feelFrame(f, s, 0, out);
    back = Math.max(back, Math.abs(out.vmZ - base.vmZ));
    wide = Math.max(wide, Math.abs(out.fovMul - base.fovMul));
  }
  return { back, punch: wide };
}

describe('a sensação das armas novas (M14)', () => {
  it('as 16 têm a sua, por código; as de antes seguem a categoria', () => {
    expect(codes).toHaveLength(16);
    expect([...codes].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => 32 + i));
    for (const c of codes) {
      expect(FEEL_M14[c], String(c)).toBeDefined();
      // A categoria errada de propósito: o código manda.
      expect(viewKick({ code: c, category: 'sniper' })).toBe(FEEL_M14[c]);
    }
    for (const code of Object.values(WEAPON_CODE)) {
      if (code >= 32) continue;
      const def = weaponDef(code);
      if (!def) continue;
      expect(feelM14(code)).toBeUndefined();
      expect(viewKick(def)).toBe(VIEW_KICK[def.category]);
    }
  });

  it('números dentro da escala: coice até o da sniper, vibração 0 a 1 e curta, foley sem virar outro som', () => {
    for (const c of codes) {
      const k = FEEL_M14[c]!;
      expect(k.force, String(c)).toBeGreaterThanOrEqual(0);
      expect(k.force, String(c)).toBeLessThanOrEqual(VIEW_KICK.sniper.force);
      expect(k.rumble, String(c)).toBeGreaterThan(0);
      expect(k.rumble, String(c)).toBeLessThanOrEqual(0.7);
      expect(k.ms, String(c)).toBeGreaterThanOrEqual(30);
      expect(k.ms, String(c)).toBeLessThanOrEqual(120);
      expect(k.foley, String(c)).toBeGreaterThanOrEqual(0.7);
      expect(k.foley, String(c)).toBeLessThanOrEqual(1.4);
      // O tranco do FOV é só dos canhões.
      expect(k.punch, String(c)).toBe(k.force >= 2);
    }
  });

  it('o coice acumulado das automáticas fica no nível das de antes; o Woodpecker é o mais bravo delas', () => {
    const rps = {
      [WEAPON_CODE.burstRifle]: 435 / 60,
      [WEAPON_CODE.ricochetRifle]: 480 / 60,
      [WEAPON_CODE.rapidSmg]: 1100 / 60,
      [WEAPON_CODE.drumSmg]: 520 / 60,
      [WEAPON_CODE.beamSmg]: 900 / 60,
      [WEAPON_CODE.autoPistol]: 900 / 60,
      [WEAPON_CODE.minigun]: 1000 / 60,
    };
    const classic = fire(VIEW_KICK.rifle.force, false, 10, false).back;
    for (const [code, n] of Object.entries(rps)) {
      const back = fire(FEEL_M14[Number(code)]!.force, false, n, false).back;
      expect(back, code).toBeLessThan(classic * 1.25);
    }
    const woodpecker = fire(FEEL_M14[WEAPON_CODE.heavyRifle]!.force, false, 380 / 60, false).back;
    expect(woodpecker).toBeGreaterThan(classic);
    expect(woodpecker).toBeLessThan(fire(VIEW_KICK.shotgun.force, false, 1, false).back * 1.1);
    // O jato mal mexe a mão.
    expect(fire(FEEL_M14[WEAPON_CODE.beamSmg]!.force, false, 15, false).back).toBeLessThan(classic * 0.2);
  });

  it('"Reduzir tremor" corta o coice pela metade e o tranco do FOV inteiro, em todas', () => {
    for (const c of codes) {
      const k = FEEL_M14[c]!;
      if (k.force === 0) continue;
      const full = fire(k.force, k.punch, 2, false);
      const calm = fire(k.force, k.punch, 2, true);
      expect(calm.back, String(c)).toBeLessThan(full.back * 0.75);
      expect(full.punch > 1e-6, String(c)).toBe(k.punch);
      expect(calm.punch, String(c)).toBeLessThan(1e-6);
    }
  });

  it('o ferrolho e o foley saem da tabela; só o Big Sneeze e o Gumdrop engatilham', () => {
    for (const c of codes) {
      expect(foleyPitch(c)).toBe(FEEL_M14[c]!.foley);
      expect(cyclesAfterShot(c)).toBe(c === WEAPON_CODE.airCannon || c === WEAPON_CODE.stickyLauncher);
    }
    expect(cyclesAfterShot(WEAPON_CODE.shotgun)).toBe(true);
    expect(cyclesAfterShot(WEAPON_CODE.rifle)).toBe(false);
  });
});
