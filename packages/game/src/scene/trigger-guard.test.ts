import { BUTTON } from '@boboforces/input';
import {
  createInputFrames,
  createSim,
  entityIndex,
  SIM_HZ,
  WEAPON_CODE,
  weaponDef,
  type SimEvent,
} from '@boboforces/sim';
import { MATCH_RECIPE_FORMAT } from '@boboforces/format';
import { cellCenter, createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { autoTrigger, dropCharge } from './trigger-guard.ts';

/** M14 (C): a carga e os botões que o jogo tira ou aperta sozinho, com a sim de verdade. */

const KETTLE = weaponDef(WEAPON_CODE.chargeSniper)!;
const RIFLE = weaponDef(WEAPON_CODE.rifle)!;

function stand() {
  const blocks = createTestBlocks();
  const grid = createWorldGrid(40, 12, 80);
  fillBox(grid, 0, 0, 0, 39, 0, 79, makeCell(blocks.byKey('concrete')!.id));
  const sim = createSim({
    recipe: {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'test',
      seed: 3,
      match: { timeLimitS: 0, scoreLimit: 0 },
      teams: [
        { humans: 1, bots: [] },
        { humans: 1, bots: [] },
      ],
      weapons: { allowed: [KETTLE.id], spread: false, recoil: false },
    },
    map: {
      grid,
      blocks,
      spawns: [
        { x: cellCenter(20), y: 0.5, z: 30, yaw: 0, team: 0 },
        { x: cellCenter(20), y: 0.5, z: 10, yaw: Math.PI, team: 1 },
      ],
    },
    humans: 2,
  });
  const v = sim.view();
  const e = entityIndex(sim.controllerEntity(0));
  const f = createInputFrames();
  const log: SimEvent[] = [];
  const step = (n: number, buttons: () => number): number => {
    const out: SimEvent[] = [];
    let shots = 0;
    for (let i = 0; i < n; i++) {
      f[0]!.buttons = buttons();
      out.length = 0;
      sim.step(f);
      sim.drainEvents(out);
      for (const ev of out) {
        log.push({ ...ev });
        if (ev.type === 'shot') shots++;
      }
    }
    return shots;
  };
  step(2 * SIM_HZ, () => 0);
  return { v, e, step, log };
}

describe('M14 (C): o jogo tira o gatilho da mão', () => {
  it('a pausa, o menu e a ferramenta do dono com a Kettle carregando: nem tiro, nem recarga', () => {
    for (const ticks of [10, 90]) {
      const s = stand();
      s.step(ticks, () => BUTTON.fire);
      expect(s.v.charge[s.e]!).toBeGreaterThan(0);
      expect(s.step(60, () => dropCharge(0, KETTLE, s.v.charge[s.e]!, false))).toBe(0);
      expect(s.v.charge[s.e]).toBe(0);
      expect(s.log.some((ev) => ev.type === 'weapon' && ev.action === 'reloadStart')).toBe(false);
      // E depois ela funciona como antes.
      s.step(60, () => BUTTON.fire);
      expect(s.step(2, () => 0)).toBe(1);
    }
  });

  it('só mexe na arma de carga com carga (ou, no online, com o gatilho no último quadro)', () => {
    expect(dropCharge(0, RIFLE, 0, true)).toBe(0);
    expect(dropCharge(0, null, 0, true)).toBe(0);
    expect(dropCharge(0, KETTLE, 0, false)).toBe(0);
    expect(dropCharge(BUTTON.fire, KETTLE, 0, true)).toBe(BUTTON.reload);
  });
});

describe('M14 (C): o "Atirar sozinho" do toque com a Kettle', () => {
  it('ferve com o inimigo na mira, espera quando ele sai, e atira cheia quando ele volta', () => {
    const s = stand();
    const auto = (on: boolean) => () => autoTrigger(0, KETTLE, s.v.charge[s.e]!, on);
    // Passou de relance pela mira: nada de tiro fraco.
    expect(s.step(12, auto(true))).toBe(0);
    expect(s.step(120, auto(false))).toBe(0);
    expect(s.v.charge[s.e]).toBe(1);
    expect(s.step(2, auto(true))).toBe(1);
    const hit = s.log.find((ev) => ev.type === 'hit');
    expect(hit?.type === 'hit' && hit.damage >= KETTLE.damage).toBe(true);
    // Com ele parado na mira, segue: um tiro cheio por vez.
    expect(s.step(6 * SIM_HZ, auto(true))).toBeGreaterThanOrEqual(2);
  });

  it('as outras seguem como eram, e o dedo do jogador vale mais', () => {
    expect(autoTrigger(0, RIFLE, 0, true)).toBe(BUTTON.fire);
    expect(autoTrigger(BUTTON.ads, RIFLE, 0, false)).toBe(BUTTON.ads);
    expect(autoTrigger(BUTTON.fire, KETTLE, 1, true)).toBe(BUTTON.fire);
  });
});
