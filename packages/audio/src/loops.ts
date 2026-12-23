// M14 (frente S): os laços da partida (o jato do secador, o motor do liquidificador, a chaleira fervendo, o bumerangue
// no ar). O mixer toca sons de uma vez só nas 24 vozes; um laço precisa durar o tempo do gatilho, mudar de tom enquanto
// toca e sumir sem clique. Estes ficam em vagas próprias, fora das 24 (não roubam nem são roubados), no canal dos
// efeitos, pela tomada do mixer (`Mixer.tap`). Só BufferSource, StereoPanner e Gain (regra 9); os nós nascem na 1ª vez.
import type {
  AudioBufferSourceNodeLike,
  AudioContextLike,
  AudioParamLike,
  GainNodeLike,
  StereoPannerNodeLike,
} from '@boboforces/platform-api';
import type { Disposable } from '@boboforces/shared';
import { disconnectQuietly, holdParam, stopQuietly, type Mixer } from './mixer.ts';

/** Quantos laços ao mesmo tempo. */
export const MAX_LOOPS = 6;
/** Toda mudança (volume, lado, tom) anda em rampa deste tamanho: a cena manda um valor por frame e não se ouve degrau. */
const GLIDE_S = 0.05;
/** Mudança menor que isto não vale uma rampa nova. */
const EPSILON = 0.004;

export interface LoopVoices extends Disposable {
  /**
   * Toca `name` em laço na vaga `slot` (0 a `MAX_LOOPS` − 1), subindo do zero, ou leva o que já toca nela para `gain`,
   * `pan` e `rate`. `false` se não tocou: som desconhecido, sem áudio, ou a vaga ainda solta o som de antes (chame de
   * novo no frame seguinte). `once`: toca do começo e uma vez só (o som que anda com alguém e tem fim, como o apito do
   * chiclete); a vaga continua ocupada até o `stop`.
   */
  play(slot: number, name: string, gain: number, pan: number, rate: number, once?: boolean): boolean;
  /** Solta a vaga em `fadeS`. */
  stop(slot: number, fadeS: number): void;
  /** Solta todas (pausa, troca de cena). */
  stopAll(fadeS: number): void;
}

interface LoopVoice {
  readonly panner: StereoPannerNodeLike;
  readonly gain: GainNodeLike;
  source: AudioBufferSourceNodeLike | null;
  name: string;
  /** Quando a fonte que está saindo pode ser desligada (relógio do contexto); `Infinity` = tocando. */
  releaseAt: number;
  g: number;
  p: number;
  r: number;
}

function glide(param: AudioParamLike, value: number, now: number, s: number): void {
  holdParam(param, now);
  param.linearRampToValueAtTime(value, now + s);
}

export function createLoopVoices(mixer: Mixer): LoopVoices {
  const ctx = mixer.context as AudioContextLike | null;
  const tap = mixer.tap;
  const voices: (LoopVoice | null)[] = new Array<LoopVoice | null>(MAX_LOOPS).fill(null);
  let disposed = false;

  const cut = (v: LoopVoice): void => {
    const s = v.source;
    v.source = null;
    v.releaseAt = Infinity;
    if (s === null) return;
    stopQuietly(s);
    disconnectQuietly(s);
  };

  const release = (v: LoopVoice, now: number, fadeS: number): void => {
    if (v.source === null || v.releaseAt !== Infinity) return;
    const s = Math.max(0.01, fadeS);
    glide(v.gain.gain, 0, now, s);
    v.releaseAt = now + s + 0.02;
    // Para sozinha no fim da rampa, mesmo que ninguém chame mais nada.
    stopQuietly(v.source, v.releaseAt);
  };

  return {
    play(slot, name, gain, pan, rate, once = false) {
      if (disposed || ctx === null || tap === undefined || !(slot >= 0 && slot < MAX_LOOPS)) return false;
      const now = ctx.currentTime;
      let v = voices[slot]!;
      if (v !== null && now >= v.releaseAt) cut(v);
      const p = tap.mono ? 0 : pan;
      if (v !== null && v.source !== null) {
        if (v.name !== name) release(v, now, 0.03);
        if (v.releaseAt !== Infinity) return false;
        if (Math.abs(gain - v.g) > EPSILON) glide(v.gain.gain, (v.g = gain), now, GLIDE_S);
        if (Math.abs(p - v.p) > EPSILON) glide(v.panner.pan, (v.p = p), now, GLIDE_S);
        if (Math.abs(rate - v.r) > EPSILON) glide(v.source.playbackRate, (v.r = rate), now, GLIDE_S);
        return true;
      }
      const buffer = tap.buffer(name);
      if (buffer === undefined) return false;
      if (v === null) {
        v = {
          panner: ctx.createStereoPanner(),
          gain: ctx.createGain(),
          source: null,
          name,
          releaseAt: 0,
          g: 0,
          p: 0,
          r: 1,
        };
        v.panner.connect(v.gain);
        v.gain.connect(tap.output);
        voices[slot] = v;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = !once;
      source.playbackRate.value = rate;
      source.connect(v.panner);
      holdParam(v.panner.pan, now);
      v.panner.pan.value = p;
      holdParam(v.gain.gain, now);
      v.gain.gain.value = 0;
      glide(v.gain.gain, gain, now, GLIDE_S);
      // Cada vaga entra num ponto do laço: dois secadores juntos não somam a mesma onda.
      source.start(0, once ? 0 : (buffer.duration * ((slot * 5) % MAX_LOOPS)) / MAX_LOOPS);
      v.source = source;
      v.name = name;
      v.releaseAt = Infinity;
      v.g = gain;
      v.p = p;
      v.r = rate;
      return true;
    },
    stop(slot, fadeS) {
      const v = voices[slot];
      if (v && ctx !== null) release(v, ctx.currentTime, fadeS);
    },
    stopAll(fadeS) {
      if (ctx === null) return;
      for (const v of voices) if (v !== null) release(v, ctx.currentTime, fadeS);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const now = ctx?.currentTime ?? 0;
      for (const v of voices) {
        if (v === null) continue;
        if (now >= v.releaseAt) cut(v);
        const s = v.source;
        const off = (): void => {
          if (s !== null) disconnectQuietly(s);
          disconnectQuietly(v.panner);
          disconnectQuietly(v.gain);
        };
        if (s === null) {
          off();
          continue;
        }
        // Tocando: some numa rampa curta (sem clique) e os nós se soltam no fim dela; o descarte não espera.
        release(v, now, 0.03);
        s.onended = off;
      }
    },
  };
}
