import { describe, expect, it } from 'vitest';
import { createLoopVoices, createMixer, MAX_LOOPS } from './index.ts';
import { createFakeAudioContext, type FakeNode, type FakeParam, type FakeSource } from './testing.ts';

/** M14 (frente S): os laços da partida (o secador, o liquidificador, a chaleira, o bumerangue). */

function setup() {
  const ctx = createFakeAudioContext();
  const mixer = createMixer({ context: ctx, unlocked: true, onUnlock: () => () => {} });
  mixer.synthesize('motor', new Float32Array(22050), 22050);
  mixer.synthesize('jato', new Float32Array(22050), 22050);
  return { ctx, mixer, loops: createLoopVoices(mixer) };
}
const pannerOf = (s: FakeSource) => s.outputs[0] as FakeNode & { pan: FakeParam };
const gainOf = (s: FakeSource) => pannerOf(s).outputs[0] as FakeNode & { gain: FakeParam };

describe('laços da partida (M14)', () => {
  it('começa do zero, em laço, sobe em rampa e sai pelo canal dos efeitos', () => {
    const { ctx, mixer, loops } = setup();
    expect(loops.play(0, 'motor', 0.4, -0.5, 0.7)).toBe(true);
    const s = ctx.sources[0]!;
    expect(s).toMatchObject({ loop: true, started: true, stopped: false });
    expect(s.playbackRate.value).toBe(0.7);
    expect(pannerOf(s).pan.value).toBe(-0.5);
    const g = gainOf(s);
    expect(g.gain.events.at(-1)).toEqual(['ramp', 0.4, 0.05]);
    expect(g.gain.events.some(([k, v]) => k === 'set' && v === 0)).toBe(true);
    // Fora das 24 vozes: não conta nem rouba.
    expect(mixer.stats.activeVoices).toBe(0);
    // A mesma saída de um efeito comum (o volume dos Ajustes e o "duck" valem).
    mixer.play('motor', { bus: 'sfx' });
    expect(g.outputs[0]).toBe(gainOf(ctx.sources[1]!).outputs[0]);
  });

  it('acompanha volume, lado e tom por rampa, sem fonte nova, e não repete rampa sem mudança', () => {
    const { ctx, loops } = setup();
    loops.play(0, 'motor', 0.4, 0, 0.7);
    ctx.currentTime = 0.2;
    loops.play(0, 'motor', 0.5, 0.3, 0.9);
    expect(ctx.sources).toHaveLength(1);
    const s = ctx.sources[0]!;
    expect((s.playbackRate as FakeParam).events.at(-1)).toEqual(['ramp', 0.9, 0.25]);
    expect(pannerOf(s).pan.events.at(-1)).toEqual(['ramp', 0.3, 0.25]);
    const n = gainOf(s).gain.events.length;
    loops.play(0, 'motor', 0.501, 0.3, 0.9);
    expect(gainOf(s).gain.events).toHaveLength(n);
  });

  it('solta em rampa até o zero e só para depois dela (sem clique); a vaga espera', () => {
    const { ctx, loops } = setup();
    loops.play(0, 'motor', 0.4, 0, 1);
    ctx.currentTime = 1;
    loops.stop(0, 0.1);
    const s = ctx.sources[0]!;
    expect(gainOf(s).gain.events.at(-1)).toEqual(['ramp', 0, 1.1]);
    expect(s.stopWhen).toBeGreaterThan(1.1);
    ctx.currentTime = 1.05;
    expect(loops.play(0, 'motor', 0.4, 0, 1)).toBe(false);
    ctx.currentTime = 1.2;
    expect(loops.play(0, 'motor', 0.4, 0, 1)).toBe(true);
    expect(ctx.sources).toHaveLength(2);
    // A vaga reaproveita os nós dela.
    expect(ctx.created.panner).toBeGreaterThan(0);
    const panners = ctx.created.panner;
    loops.stop(0, 0.01);
    ctx.currentTime = 2;
    loops.play(0, 'jato', 0.4, 0, 1);
    expect(ctx.created.panner).toBe(panners);
  });

  it('outro som na mesma vaga: solta o de antes primeiro', () => {
    const { ctx, loops } = setup();
    loops.play(0, 'motor', 0.4, 0, 1);
    ctx.currentTime = 1;
    expect(loops.play(0, 'jato', 0.4, 0, 1)).toBe(false);
    expect(ctx.sources[0]!.stopped).toBe(true);
    ctx.currentTime = 1.1;
    expect(loops.play(0, 'jato', 0.4, 0, 1)).toBe(true);
  });

  it('mono fica no meio; som desconhecido, vaga fora e mixer sem áudio não tocam nem quebram', () => {
    const { ctx, mixer, loops } = setup();
    mixer.setMono(true);
    loops.play(1, 'motor', 0.4, -0.8, 1);
    expect(pannerOf(ctx.sources[0]!).pan.value).toBe(0);
    expect(loops.play(2, 'nada', 1, 0, 1)).toBe(false);
    expect(loops.play(MAX_LOOPS, 'motor', 1, 0, 1)).toBe(false);
    const mute = createLoopVoices(createMixer({ context: null, unlocked: true, onUnlock: () => () => {} }));
    expect(mute.play(0, 'motor', 1, 0, 1)).toBe(false);
    mute.stop(0, 0.1);
    mute.stopAll(0.1);
    mute.dispose();
  });

  it('ligar e desligar o mono com o laço tocando leva o lado em rampa, no mesmo laço', () => {
    const { ctx, mixer, loops } = setup();
    loops.play(0, 'motor', 0.4, -0.8, 1);
    const pan = pannerOf(ctx.sources[0]!).pan;
    ctx.currentTime = 1;
    mixer.setMono(true);
    loops.play(0, 'motor', 0.4, -0.8, 1);
    expect(pan.events.at(-1)).toEqual(['ramp', 0, 1.05]);
    ctx.currentTime = 2;
    mixer.setMono(false);
    loops.play(0, 'motor', 0.4, -0.8, 1);
    expect(pan.events.at(-1)).toEqual(['ramp', -0.8, 2.05]);
    expect(ctx.sources).toHaveLength(1);
  });

  it('`once`: do começo, uma vez só, e continua seguindo volume e lado', () => {
    const { ctx, loops } = setup();
    loops.play(3, 'motor', 0.4, 0, 1);
    loops.play(4, 'jato', 0.4, 0, 1, true);
    expect(ctx.sources[0]!.startOffset).toBeGreaterThan(0);
    expect(ctx.sources[1]!).toMatchObject({ loop: false, startOffset: 0 });
    ctx.currentTime = 0.5;
    loops.play(4, 'jato', 0.2, 0.5, 1, true);
    expect(ctx.sources).toHaveLength(2);
    expect(gainOf(ctx.sources[1]!).gain.value).toBe(0.2);
    // Acabou sozinho: a vaga não recomeça o som até alguém soltar.
    ctx.sources[1]!.end();
    ctx.currentTime = 3;
    loops.play(4, 'jato', 0.2, 0.5, 1, true);
    expect(ctx.sources).toHaveLength(2);
  });

  it('dispose não espera nem estala: rampa curta até o zero, e os nós se soltam no fim dela', () => {
    const { ctx, loops } = setup();
    loops.play(0, 'motor', 0.4, 0, 1);
    loops.play(1, 'jato', 0.4, 0, 1);
    loops.play(2, 'jato', 0.4, 0, 1);
    ctx.currentTime = 1;
    loops.stop(2, 0.05);
    ctx.currentTime = 2;
    loops.dispose();
    loops.dispose();
    const [a, b, c] = ctx.sources as [FakeSource, FakeSource, FakeSource];
    for (const s of [a, b]) {
      expect(gainOf(s).gain.events.at(-1)).toEqual(['ramp', 0, 2.03]);
      expect(s.stopWhen).toBeGreaterThan(2.03);
      const g = gainOf(s);
      s.end();
      expect(s.outputs).toHaveLength(0);
      expect(g.outputs).toHaveLength(0);
    }
    // A que já tinha acabado sai na hora.
    expect(c.outputs).toHaveLength(0);
    expect(loops.play(0, 'motor', 0.4, 0, 1)).toBe(false);
  });
});
