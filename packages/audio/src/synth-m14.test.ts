import { describe, expect, it } from 'vitest';
import { GAME_SYNTH_SOUNDS, M14_LOOPS, M14_SYNTH_RATE, M14_SYNTH_SOUNDS, SYNTH_SAMPLE_RATE } from './index.ts';

/** M14 (frente S): os sons das 16 armas novas e do Gun Game, conferidos sem ouvir. */

const names = Object.keys(M14_SYNTH_SOUNDS);
const nears = names.filter((n) => names.includes(`${n}-longe`));
const cache = new Map<string, Float32Array>();
const pcmOf = (name: string): Float32Array => {
  let pcm = cache.get(name);
  if (!pcm) cache.set(name, (pcm = (M14_SYNTH_SOUNDS[name] ?? GAME_SYNTH_SOUNDS[name]!)()));
  return pcm;
};
const rateOf = (name: string): number => (M14_SYNTH_SOUNDS[name] ? M14_SYNTH_RATE : SYNTH_SAMPLE_RATE);

const peakOf = (pcm: Float32Array): number => pcm.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

/** O maior RMS de uma janela de `ms`. */
function loudest(name: string, ms: number): number {
  const pcm = pcmOf(name);
  const w = Math.min(pcm.length, Math.round((rateOf(name) * ms) / 1000));
  let sum = 0;
  let best = 0;
  for (let i = 0; i < pcm.length; i++) {
    sum += pcm[i]! ** 2 - (i >= w ? pcm[i - w]! ** 2 : 0);
    if (i >= w - 1) best = Math.max(best, sum);
  }
  return Math.sqrt(best / w);
}

/** A energia dos primeiros 200 ms em faixas de meia oitava, de 100 Hz a 9 kHz, com soma 1 (a "cor" do som). */
function color(name: string): number[] {
  const pcm = pcmOf(name);
  const rate = rateOf(name);
  const n = Math.min(pcm.length, Math.round(rate * 0.2));
  const bands: number[] = [];
  for (let f = 100; f < 9000; f *= Math.SQRT2) {
    let e = 0;
    // Quatro tons por faixa (Goertzel direto): basta para comparar, sem FFT.
    for (let k = 0; k < 4; k++) {
      const w = (2 * Math.PI * f * 2 ** (k / 8)) / rate;
      const c = 2 * Math.cos(w);
      let a = 0;
      let b = 0;
      for (let i = 0; i < n; i++) {
        const s = pcm[i]! + c * a - b;
        b = a;
        a = s;
      }
      e += a * a + b * b - c * a * b;
    }
    bands.push(e * f);
  }
  const total = bands.reduce((s, x) => s + x, 0);
  return bands.map((x) => x / total);
}
/** Quanto duas cores diferem: 0 = iguais, 1 = nada em comum. */
const distance = (a: string, b: string): number => {
  const y = color(b);
  return color(a).reduce((s, v, i) => s + Math.abs(v - y[i]!), 0) / 2;
};
/** O centro do espectro (oitavas acima de 100 Hz). */
const brightness = (name: string): number => color(name).reduce((s, v, i) => s + v * i * 0.5, 0);

describe('sons do M14', { timeout: 30_000 }, () => {
  it('as 13 armas de tiro têm perto e longe; as outras três e os laços têm os seus', () => {
    expect(nears).toHaveLength(13);
    for (const n of [...M14_LOOPS, 'secador-botao', 'marreta-golpe', 'marreta-acerto', 'bumerangue-lanca'])
      expect(names).toContain(n);
    expect(M14_LOOPS).toHaveLength(4);
    // Nenhum nome repete os de antes.
    for (const n of names) expect(GAME_SYNTH_SOUNDS[n], n).toBeUndefined();
  });

  it.each(names)('%s: sem NaN, pico sem estourar, duração curta, começa e termina sem clique', (name) => {
    const pcm = pcmOf(name);
    const s = pcm.length / M14_SYNTH_RATE;
    expect(s).toBeGreaterThan(0.05);
    expect(s).toBeLessThan(1.5);
    expect(pcm.every(Number.isFinite)).toBe(true);
    expect(peakOf(pcm)).toBeGreaterThan(0.5);
    expect(peakOf(pcm)).toBeLessThanOrEqual(0.95 + 1e-6);
    // Sem nível contínuo (que estalaria ao começar e ao parar).
    expect(Math.abs(pcm.reduce((a, x) => a + x, 0) / pcm.length)).toBeLessThan(0.02);
    if (M14_LOOPS.includes(name)) {
      // O laço emenda: o degrau do fim para o começo não passa do maior degrau de dentro dele.
      let step = 0;
      for (let i = 1; i < pcm.length; i++) step = Math.max(step, Math.abs(pcm[i]! - pcm[i - 1]!));
      expect(Math.abs(pcm[0]! - pcm[pcm.length - 1]!)).toBeLessThanOrEqual(step);
    } else {
      expect(Math.abs(pcm[0]!)).toBeLessThan(0.02);
      expect(Math.abs(pcm[pcm.length - 1]!)).toBeLessThan(1e-3);
    }
  });

  it('a mesma receita dá o mesmo som, em qualquer ordem (o de longe reaproveita o de perto)', () => {
    const hash = (name: string): number => {
      let h = 0;
      for (const x of M14_SYNTH_SOUNDS[name]!()) h = (Math.imul(h, 31) + Math.round(x * 32767)) | 0;
      return h;
    };
    for (const n of ['tiro-toaster', 'tiro-popcorn']) {
      const farAlone = hash(`${n}-longe`);
      const near = hash(n);
      expect(hash(`${n}-longe`)).toBe(farAlone);
      expect(hash(n)).toBe(near);
      expect(hash(n)).toBe(near);
      // O de perto de outra arma no meio não troca o de longe desta.
      hash('tiro-kettle');
      expect(hash(`${n}-longe`)).toBe(farAlone);
    }
    // Dois pedidos seguidos são dois arrays (mexer em um não estraga o outro).
    expect(M14_SYNTH_SOUNDS['tiro-popcorn']!()).not.toBe(M14_SYNTH_SOUNDS['tiro-popcorn']!());
  });

  it.each(nears)('%s: o de longe é mais escuro e mais comprido', (name) => {
    expect(pcmOf(`${name}-longe`).length).toBeGreaterThan(pcmOf(name).length * 1.2);
    expect(brightness(`${name}-longe`)).toBeLessThan(brightness(name));
  });

  it('nenhum som passa da força do Kaboomer (o foguete) por muito, antes do volume do banco', () => {
    // O banco acerta o resto (o teste dele confere o som já com o volume).
    for (const n of names) expect(loudest(n, 50), n).toBeLessThan(loudest('foguete', 50) * 1.15);
  });

  it('armas parecidas soam diferentes', () => {
    const pairs = [
      ['tiro-popcorn', 'tiro-smg'],
      ['tiro-sewing', 'tiro-smg'],
      ['tiro-sewing', 'tiro-popcorn'],
      ['tiro-toaster', 'tiro-escopeta'],
      ['tiro-sneeze', 'tiro-escopeta'],
      ['tiro-popper', 'tiro-toaster'],
      ['tiro-hiccup', 'tiro-fuzil'],
      ['tiro-woodpecker', 'tiro-fuzil'],
      ['tiro-pinball', 'tiro-fuzil'],
      ['tiro-chatterbox', 'tiro-pistola'],
      ['tiro-kettle', 'tiro-sniper'],
      ['tiro-blender', 'tiro-fuzil'],
      ['tiro-bottle-rocket', 'foguete'],
      ['tiro-gumdrop', 'lanca-granadas'],
      ['marreta-golpe', 'faca-golpe'],
    ] as const;
    // A régua: o próprio som, e o mesmo som mais grave, ficam perto.
    expect(distance('tiro-popcorn', 'tiro-popcorn')).toBeLessThan(1e-9);
    for (const [a, b] of pairs) expect(distance(a, b), `${a} × ${b}`).toBeGreaterThan(0.2);
  });

  it('o chiclete apita dentro do pavio (1,1 s)', () => {
    expect(pcmOf('chiclete-gruda').length / M14_SYNTH_RATE).toBeLessThanOrEqual(1.1);
  });
});
