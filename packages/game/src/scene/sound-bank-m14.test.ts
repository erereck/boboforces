import { GAME_SYNTH_SOUNDS, M14_SYNTH_RATE, M14_SYNTH_SOUNDS, SYNTH_SAMPLE_RATE } from '@boboforces/audio';
import { WEAPON_CODE } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { SOUND_IDS, SOUND_RANK, SOUNDS } from '../sound-bank.ts';
import { M14_SOUNDS, MATCH_SOUND_IDS, MATCH_SOUNDS, type M14SoundId } from './sound-bank-m14.ts';
import { arsenalShot, HUM, HUMS } from './sound-m14.ts';

/** M14 (frente S): o banco das armas novas e do Gun Game. */

const ids = Object.keys(M14_SOUNDS) as M14SoundId[];

/** O maior RMS em 50 ms, já com o volume do banco: a força com que o som sai na partida. */
function force(id: M14SoundId | 'foguete' | 'tiro-fuzil', ms = 50): number {
  const m14 = M14_SYNTH_SOUNDS[id];
  const pcm = (m14 ?? GAME_SYNTH_SOUNDS[id]!)();
  const w = Math.round(((m14 ? M14_SYNTH_RATE : SYNTH_SAMPLE_RATE) * ms) / 1000);
  let sum = 0;
  let best = 0;
  for (let i = 0; i < pcm.length; i++) {
    sum += pcm[i]! ** 2 - (i >= w ? pcm[i - w]! ** 2 : 0);
    best = Math.max(best, sum);
  }
  return Math.sqrt(best / w) * MATCH_SOUNDS[id].volume;
}
/** A energia do som inteiro com o volume do banco (RMS² × duração). */
function energy(id: M14SoundId | 'tiro-fuzil'): number {
  const m14 = M14_SYNTH_SOUNDS[id];
  const pcm = (m14 ?? GAME_SYNTH_SOUNDS[id]!)();
  let sum = 0;
  for (const x of pcm) sum += x * x;
  return (sum / (m14 ? M14_SYNTH_RATE : SYNTH_SAMPLE_RATE)) * MATCH_SOUNDS[id].volume ** 2;
}

describe('banco de sons do M14', { timeout: 30_000 }, () => {
  it('todo som do banco tem receita, toda receita está no banco, e nenhum id repete os de antes', () => {
    expect(new Set(ids)).toEqual(new Set(Object.keys(M14_SYNTH_SOUNDS)));
    for (const id of ids) expect(SOUND_IDS as readonly string[], id).not.toContain(id);
    expect(new Set(MATCH_SOUND_IDS).size).toBe(SOUND_IDS.length + ids.length);
    for (const id of SOUND_IDS) expect(MATCH_SOUNDS[id]).toBe(SOUNDS[id]);
  });

  it('volume, prioridade e cooldown dentro dos limites', () => {
    const ranks = new Set<number>(Object.values(SOUND_RANK));
    for (const id of ids) {
      const s = M14_SOUNDS[id];
      expect(s.volume, id).toBeGreaterThan(0);
      expect(s.volume, id).toBeLessThanOrEqual(1);
      expect(ranks.has(s.priority), id).toBe(true);
      expect(s.cooldownS, id).toBeGreaterThan(0);
      expect(s.cooldownS, id).toBeLessThanOrEqual(1);
    }
  });

  it('nenhuma arma nova sai mais alta que o Kaboomer, nem some', () => {
    const top = force('foguete');
    for (const id of ids) {
      expect(force(id), id).toBeLessThanOrEqual(top);
      if (id.startsWith('tiro-')) expect(force(id), id).toBeGreaterThan(top * 0.3);
    }
  });

  it('as automáticas, na cadência delas, não cansam mais que o Classic por muito', () => {
    // Tiros por segundo (a rajada do Hiccup e as duas do Toaster contam na média).
    const rps: Partial<Record<number, number>> = {
      [WEAPON_CODE.burstRifle]: 435 / 60,
      [WEAPON_CODE.heavyRifle]: 380 / 60,
      [WEAPON_CODE.ricochetRifle]: 480 / 60,
      [WEAPON_CODE.rapidSmg]: 1100 / 60,
      [WEAPON_CODE.drumSmg]: 520 / 60,
      [WEAPON_CODE.autoPistol]: 900 / 60,
      [WEAPON_CODE.minigun]: 1000 / 60,
    };
    // O fuzil de sempre: 600/min.
    const classic = energy('tiro-fuzil') * 10;
    for (const [code, n] of Object.entries(rps)) {
      const id = arsenalShot(Number(code))![0] as M14SoundId;
      const hum = Number(code) === WEAPON_CODE.minigun ? energy(HUMS[HUM.spin]!.sound as M14SoundId) : 0;
      expect(energy(id) * n! + hum, id).toBeLessThan(classic * 1.35);
    }
    expect(energy('secador-laco')).toBeLessThan(classic);
  });
});
