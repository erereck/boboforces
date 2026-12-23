// M14 (frente S): os sons das 16 armas novas e do Gun Game, sintetizados (0 KB de MP3), somados aos do `synth-game.ts`
// por quem sintetiza (`scene/sound.ts`). Cada som é uma soma de camadas de dois tipos: `tone` (um tom lido de tabela,
// que escorrega) e `hiss` (ruído numa faixa ressonante, que varre). Volume, tom e corte são recalculados a cada
// `BLOCK` amostras e o volume anda em linha reta dentro do bloco: nenhum `sin` nem `exp` por amostra (no Switch o JS é
// interpretado) e toda camada nasce e morre em zero, sem clique.
//
// A taxa é a metade da dos outros (`M14_SYNTH_RATE`): metade do custo e da memória, e nada aqui passa de 9 kHz. O
// `createBuffer` recebe a taxa, e o Web Audio (o nx.js também) converte ao tocar.
import { hornT, sineT, TABLE, toyT, waveTable } from './synth-game.ts';

/** Taxa dos sons do M14 (Hz). */
export const M14_SYNTH_RATE = 22050;
const RATE = M14_SYNTH_RATE;
/** De quantas em quantas amostras o volume, o tom e o corte são recalculados (0,73 ms). */
const BLOCK = 16;
const TAU = Math.PI * 2;

/** Os ajustes opcionais de uma camada. */
interface Mod {
  /** Constante de tempo do escorregão de `f0` a `f1` (s; exponencial). Sem isto, em linha reta até o fim. */
  readonly bend?: number;
  /** Subida do volume (s). O mínimo é um bloco. */
  readonly attack?: number;
  /** Tremor do volume: frequência (Hz) e fundo (0..1). */
  readonly amHz?: number;
  readonly am?: number;
  /** Tremor do tom: frequência (Hz) e fração do tom. */
  readonly vibHz?: number;
  readonly vib?: number;
  /** `tone`: a onda (`SINE`, `TOY`, `HORN`, `REED`). */
  readonly wave?: number;
  /** `hiss`: o quanto a faixa é estreita (0,5 = larga; 12 = quase um assobio). */
  readonly q?: number;
}
const PLAIN: Mod = {};

const SINE = 0;
/** O brinquedo e a corneta do `synth-game.ts`. */
const TOY = 1;
const HORN = 2;
/** A palheta (8 harmônicos): a voz, o guincho da borracha e os motores. */
const REED = 3;
let reedTable: Float32Array | null = null;
const wave = (k: number): Float32Array =>
  k === TOY
    ? toyT()
    : k === HORN
      ? hornT()
      : k === REED
        ? (reedTable ??= waveTable([1, 0.75, 0.6, 0.4, 0.3, 0.2, 0.14, 0.1]))
        : sineT();

/** Queda do volume: > 0 é a constante de tempo (s). */
const HOLD = 0; // segura e solta nos últimos 15%
const LOOP = -1; // sem subida nem descida (o laço emenda)

/** O volume da camada no instante `t` de `len`. */
function level(t: number, len: number, gain: number, decay: number, m: Mod): number {
  let e = gain;
  if (decay !== LOOP) {
    const attack = m.attack ?? 0;
    if (t < attack) e *= t / attack;
    else if (decay > 0) e *= Math.exp((attack - t) / decay);
    // Todo mundo solta no fim: 15% no segurado, 4 ms no que já caiu.
    const release = decay > 0 ? 0.004 : len * 0.15;
    if (t > len - release) e *= Math.max(0, (len - t) / release);
  }
  if (m.am !== undefined) e *= 1 - m.am * (0.5 - 0.5 * Math.cos(TAU * m.amHz! * t));
  return e;
}

/** O tom (ou o centro da faixa) no instante `t`. */
function pitch(t: number, len: number, f0: number, f1: number, m: Mod): number {
  const f = m.bend === undefined ? f0 + ((f1 - f0) * t) / len : f1 + (f0 - f1) * Math.exp(-t / m.bend);
  return m.vib === undefined ? f : f * (1 + m.vib * Math.sin(TAU * m.vibHz! * t));
}

/** Soma um tom de `f0` a `f1` Hz em `at` (s), com `len` (s), o volume `gain` e a queda `decay`. */
function tone(
  o: Float32Array,
  at: number,
  len: number,
  f0: number,
  f1: number,
  gain: number,
  decay: number,
  m: Mod = PLAIN,
): void {
  const from = Math.round(at * RATE);
  const n = Math.min(o.length - from, Math.round(len * RATE));
  const table = wave(m.wave ?? SINE);
  let amp = decay === LOOP ? level(0, len, gain, decay, m) : 0;
  let ph = 0;
  for (let i = 0; i < n; i += BLOCK) {
    const end = Math.min(n, i + BLOCK);
    const step = (pitch(i / RATE, len, f0, f1, m) * TABLE) / RATE;
    const da = (level((i + BLOCK) / RATE, len, gain, decay, m) - amp) / BLOCK;
    for (let j = from + i; j < from + end; j++) {
      const k = ph | 0;
      const a = table[k]!;
      o[j] = o[j]! + (a + (table[k + 1]! - a) * (ph - k)) * amp;
      amp += da;
      ph += step;
      if (ph >= TABLE) ph -= TABLE;
    }
  }
}

/** O ruído (xorshift de 32 bits), recomeçado a cada som: a ordem da síntese não muda nada. */
let seed = 1;

/** Soma um ruído na faixa em volta de `f0` a `f1` Hz (filtro de estado variável; `m.q` estreita). */
function hiss(
  o: Float32Array,
  at: number,
  len: number,
  f0: number,
  f1: number,
  gain: number,
  decay: number,
  m: Mod = PLAIN,
): void {
  const from = Math.round(at * RATE);
  const n = Math.min(o.length - from, Math.round(len * RATE));
  const q = m.q ?? 0.7;
  const k = 1 / q;
  let amp = decay === LOOP ? level(0, len, gain, decay, m) : 0;
  let s = seed;
  let ic1 = 0;
  let ic2 = 0;
  let a1 = 0;
  let a2 = 0;
  let a3 = 0;
  let norm = 0;
  for (let i = 0; i < n; i += BLOCK) {
    const end = Math.min(n, i + BLOCK);
    if (i === 0 || f0 !== f1) {
      const f = Math.min(9500, pitch(i / RATE, len, f0, f1, m));
      const g = Math.tan((Math.PI * f) / RATE);
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
      // A faixa estreita deixa passar menos ruído: compensa para o `gain` valer o mesmo em qualquer largura.
      norm = (k * 0.6) / Math.sqrt(Math.min(1, (1.57 * f) / (q * RATE * 0.5)));
    }
    const da = (level((i + BLOCK) / RATE, len, gain, decay, m) - amp) / BLOCK;
    for (let j = from + i; j < from + end; j++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const v3 = s / 2147483648 - ic2;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      o[j] = o[j]! + v1 * norm * amp;
      amp += da;
    }
  }
  seed = s;
}

/** Põe o pico em `peak`, com saturação `drive` (0 = nenhuma) que encorpa sem estourar. */
function seal(o: Float32Array, peak: number, drive: number): Float32Array {
  let max = 0;
  for (let i = 0; i < o.length; i++) {
    const v = o[i]!;
    if (v > max) max = v;
    else if (-v > max) max = -v;
  }
  if (max === 0) return o;
  const k = 1 / max;
  const top = peak * (1 + drive);
  for (let i = 0; i < o.length; i++) {
    const x = o[i]! * k;
    o[i] = (x * top) / (1 + drive * (x < 0 ? -x : x));
  }
  return o;
}

type Paint = (o: Float32Array) => void;

/** Solta os últimos `lenS` do som em linha reta (a camada que passava do fim não estala). */
function fadeOut(o: Float32Array, lenS: number): void {
  const n = Math.min(o.length, Math.round(lenS * RATE));
  for (let i = 1; i <= n; i++) o[o.length - i] = o[o.length - i]! * ((i - 1) / n);
}

/** Um som de uma vez só: a duração (s), o pico, a saturação e as camadas. */
const once =
  (lenS: number, peak: number, drive: number, paint: Paint): (() => Float32Array) =>
  () => {
    seed = 0x0e14;
    const o = new Float32Array(Math.round(lenS * RATE));
    paint(o);
    fadeOut(o, 0.012);
    return seal(o, peak, drive);
  };

/**
 * Um laço de `lenS`: o ruído passa 1/16 do fim e esse resto cruza com o começo (potência igual); os tons entram depois,
 * com um número inteiro de voltas no laço, e emendam sozinhos.
 */
const loop =
  (lenS: number, peak: number, air: Paint, tones: Paint): (() => Float32Array) =>
  () => {
    seed = 0x0e15;
    const n = Math.round(lenS * RATE);
    const x = n >> 4;
    const g = new Float32Array(n + x);
    air(g);
    const o = g.slice(0, n);
    for (let i = 0; i < x; i++) {
      const w = i / x;
      o[i] = g[i]! * Math.sqrt(w) + g[n + i]! * Math.sqrt(1 - w);
    }
    tones(o);
    return seal(o, peak, 0.4);
  };

/**
 * O último tiro de perto: o de longe, o seguinte na fila da síntese, lê este em vez de refazer a conta. Quem recebe o PCM
 * não mexe nele (o mixer copia).
 */
let kept: { readonly near: () => Float32Array; readonly pcm: Float32Array } | null = null;
function keep(near: () => Float32Array): Float32Array {
  kept = { near, pcm: near() };
  return kept.pcm;
}

/**
 * A amostra de longe de um tiro: o de perto abafado (dois passa-baixas em `hz`) e a cauda do lugar, um ruído escuro que
 * segue o volume dele e demora a cair; 40% mais longa. Uma passada só, em vez de sintetizar tudo de novo.
 */
const far =
  (near: () => Float32Array, hz = 1000): (() => Float32Array) =>
  () => {
    const src = kept?.near === near ? kept.pcm : near();
    kept = null;
    const o = new Float32Array(Math.round(src.length * 1.4 + 0.06 * RATE));
    const k = 1 - Math.exp((-TAU * hz) / RATE);
    const kt = 1 - Math.exp((-TAU * 420) / RATE);
    // A cauda cai em 12% do som: a do tiro curto não emenda no tiro seguinte da rajada.
    const fall = Math.exp(-1 / (0.12 * o.length));
    let s = 0x0e16;
    let a = 0;
    let b = 0;
    let ta = 0;
    let tb = 0;
    let e = 0;
    for (let i = 0; i < o.length; i++) {
      a += k * ((i < src.length ? src[i]! : 0) - a);
      b += k * (a - b);
      e *= fall;
      if (b > e) e = b;
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      ta += kt * (s / 2147483648 - ta);
      tb += kt * (ta - tb);
      o[i] = b + tb * e * 2.2;
    }
    fadeOut(o, 0.05);
    return seal(o, 0.8, 1);
  };

/**
 * O estouro de arma por baixo de cada voz: o estalo, o corpo que escurece e o soco grave. `size` escala o tamanho (1 =
 * o de um fuzil): maior é mais grave e mais comprido.
 */
function bang(o: Float32Array, size: number, crack: number, body: number, thump: number): void {
  hiss(o, 0, 0.012, 6500, 6500, crack, 0.0022, { q: 0.5 });
  hiss(o, 0, 0.2 * size, 5200 / size, 900 / size, body, 0.024 * size, { q: 0.5, bend: 0.018 * size });
  tone(o, 0, 0.3 * size, 150 / size, 62 / size, thump, 0.055 * size, { bend: 0.028 });
}

/** Um sininho: a nota e o parcial torto (2,76×) que some logo. */
function ting(o: Float32Array, at: number, hz: number, len: number, gain: number): void {
  tone(o, at, len, hz, hz, gain, len * 0.32);
  tone(o, at, len * 0.4, hz * 2.76, hz * 2.76, gain * 0.35, 0.04);
}

/** Um toque seco (madeira, dente, metal): o clique e dois modos curtos, o segundo em `ratio`×. */
function knock(o: Float32Array, at: number, hz: number, ratio: number, gain: number, decay: number): void {
  hiss(o, at, 0.008, Math.min(8000, hz * 3), Math.min(8000, hz * 3), gain * 0.5, 0.0018, { q: 1 });
  tone(o, at, decay * 6, hz * 1.12, hz, gain, decay, { bend: 0.006 });
  tone(o, at, decay * 3, hz * ratio, hz * ratio, gain * 0.45, decay * 0.5);
}

const hiccup = once(0.3, 0.95, 1.4, (o) => {
  // O "hic": a voz que sobe e trava de repente, com o fuzil por baixo. A cena toca as três notas (`NOTES`).
  tone(o, 0, 0.062, 300, 690, 0.95, HOLD, { wave: REED, attack: 0.004 });
  tone(o, 0.062, 0.05, 240, 150, 0.4, 0.018);
  bang(o, 0.85, 0.7, 0.55, 0.7);
});

const woodpecker = once(0.42, 0.95, 1.2, (o) => {
  // O tronco oco: dois modos de madeira, a batida e a resposta de dentro do tronco.
  knock(o, 0, 410, 2.42, 1.3, 0.034);
  knock(o, 0.052, 330, 2.42, 0.5, 0.03);
  bang(o, 1.15, 0.6, 0.45, 0.75);
});

const pinball = once(0.5, 0.95, 1.1, (o) => {
  // O batedor (o tranco da bobina), a mola e o sino da mesa.
  knock(o, 0, 780, 3.1, 0.7, 0.012);
  bang(o, 0.8, 0.8, 0.5, 0.65);
  ting(o, 0.012, 1568, 0.42, 0.34);
  tone(o, 0.01, 0.16, 240, 330, 0.25, 0.05, { vibHz: 34, vib: 0.12 });
});

const popcorn = once(0.13, 0.95, 1, (o) => {
  // O grão estourando: a bolha que sobe de tom e o estalinho seco. Quase sem grave e sem cauda.
  tone(o, 0, 0.05, 360, 1150, 1, 0.014);
  hiss(o, 0, 0.05, 2100, 1300, 0.65, 0.009, { q: 1.1 });
  tone(o, 0.001, 0.09, 210, 120, 0.4, 0.02);
});

const sewing = once(0.21, 0.95, 1, (o) => {
  // A agulha desce ("tk"), o tecido puxa ("tchk") e o motorzinho zumbe.
  knock(o, 0, 1350, 2.2, 0.75, 0.006);
  bang(o, 0.6, 0.45, 0.45, 0.6);
  knock(o, 0.052, 620, 2.6, 0.6, 0.009);
  hiss(o, 0.052, 0.04, 3300, 2400, 0.35, 0.01, { q: 1.6 });
  tone(o, 0, 0.2, 112, 104, 0.24, 0.09, { wave: REED });
});

const chatterbox = once(0.17, 0.95, 1, (o) => {
  // A dentadura: bate em cima e bate embaixo (cerâmica: agudo, seco), com a pistolinha atrás.
  knock(o, 0, 2250, 1.63, 0.9, 0.006);
  knock(o, 0.03, 1700, 1.63, 0.65, 0.007);
  bang(o, 0.55, 0.4, 0.4, 0.55);
});

const popper = once(0.62, 0.95, 1.6, (o) => {
  // A rolha, o estouro e as fitinhas que descem farfalhando.
  tone(o, 0, 0.09, 820, 170, 1, 0.026, { bend: 0.011 });
  bang(o, 1, 0.9, 0.8, 0.75);
  hiss(o, 0.05, 0.55, 5200, 3600, 0.24, 0.2, { q: 0.9, attack: 0.03, amHz: 27, am: 0.85 });
  hiss(o, 0.09, 0.5, 7000, 6000, 0.12, 0.18, { q: 1.4, attack: 0.03, amHz: 41, am: 0.9 });
});

const toaster = once(0.66, 0.95, 1.7, (o) => {
  // A alavanca de lata e a mola ("tchac"), os dois canos e o "plim" de torrada pronta.
  knock(o, 0, 560, 2.63, 0.9, 0.022);
  hiss(o, 0.004, 0.05, 3100, 2500, 0.55, 0.014, { q: 2 });
  bang(o, 1.35, 0.6, 0.85, 1.05);
  tone(o, 0.03, 0.3, 190, 235, 0.32, 0.09, { wave: TOY, vibHz: 26, vib: 0.16 });
  ting(o, 0.09, 2350, 0.5, 0.2);
});

const sneeze = once(0.78, 0.95, 1.3, (o) => {
  // "A-TCHIIIM": o "tch" (chiado alto), o "iiim" (a voz com a faixa do "i") e o vento que leva tudo.
  hiss(o, 0, 0.1, 5400, 3600, 1.05, 0.045, { q: 1.3 });
  tone(o, 0.018, 0.3, 560, 225, 0.75, 0.12, { wave: REED, attack: 0.012 });
  hiss(o, 0.02, 0.26, 2900, 2300, 0.5, 0.09, { q: 5, attack: 0.012 });
  hiss(o, 0.02, 0.74, 1100, 240, 1.05, 0.17, { q: 0.7, bend: 0.14, attack: 0.03 });
  tone(o, 0, 0.35, 105, 44, 1, 0.09, { bend: 0.03 });
});

const kettle = once(0.92, 0.95, 1.7, (o) => {
  // O vapor preso que solta, o apito que despenca, o tiro grande e a tampa que cai.
  bang(o, 1.4, 1, 0.75, 1.05);
  hiss(o, 0, 0.6, 6800, 2600, 0.6, 0.13, { q: 0.8, bend: 0.12 });
  tone(o, 0, 0.42, 2350, 760, 0.38, 0.16, { bend: 0.16, vibHz: 21, vib: 0.02 });
  knock(o, 0.34, 880, 2.76, 0.16, 0.03);
  knock(o, 0.45, 940, 2.76, 0.09, 0.025);
});

const blender = once(0.15, 0.95, 1, (o) => {
  // Um cubo de gelo na lâmina: a trituração áspera e a pancada no copo. O motor é o laço.
  hiss(o, 0, 0.06, 2700, 1500, 0.95, 0.013, { q: 1.2, amHz: 150, am: 0.6 });
  knock(o, 0, 1180, 1.52, 0.4, 0.008);
  bang(o, 0.7, 0.35, 0.45, 0.8);
});

const bottleRocket = once(0.58, 0.9, 0.7, (o) => {
  // O pavio, o "fup" e o assobio que sobe e vira lá em cima.
  tone(o, 0, 0.16, 230, 85, 1.2, 0.036, { bend: 0.02 });
  hiss(o, 0, 0.05, 6200, 5200, 0.6, 0.014, { q: 0.7 });
  hiss(o, 0.01, 0.54, 3400, 5600, 0.32, 0.2, { q: 0.8, attack: 0.02 });
  tone(o, 0.015, 0.3, 950, 2650, 0.5, HOLD, { attack: 0.05, vibHz: 24, vib: 0.025 });
  tone(o, 0.27, 0.29, 2650, 1750, 0.42, 0.13, { attack: 0.04, vibHz: 24, vib: 0.03 });
});

const gumdrop = once(0.3, 0.9, 1, (o) => {
  // "Ploc": a bolha de chiclete que estoura para cima, molhada, e a gota que fica.
  tone(o, 0, 0.075, 210, 760, 1.2, 0.034);
  tone(o, 0, 0.2, 175, 80, 0.85, 0.05, { bend: 0.02 });
  hiss(o, 0, 0.05, 1500, 700, 0.5, 0.012, { q: 2.2 });
  tone(o, 0.1, 0.05, 420, 1050, 0.32, 0.018);
});

/** Quando cada bipe do chiclete-bomba toca (s depois de grudar): cada vez mais juntos, até a explosão em 1,1 s. */
const GUM_BEEPS = [0.2, 0.4, 0.57, 0.71, 0.82, 0.9, 0.96, 1.01, 1.05] as const;

/** As notas do Gun Game: a de base (dó) e a de cima; a cena sobe o tom a cada nível (`scene/sound-gungame.ts`). */
const levelUp = (hz: number): (() => Float32Array) =>
  once(0.62, 0.7, 0, (o) => {
    tone(o, 0, 0.1, hz * 0.75, hz * 0.75, 0.8, 0.05, { wave: TOY, attack: 0.004 });
    tone(o, 0.085, 0.52, hz, hz, 1, 0.19, { wave: TOY, attack: 0.004 });
    tone(o, 0.085, 0.4, hz * 1.5, hz * 1.5, 0.35, 0.13, { attack: 0.004 });
    ting(o, 0.12, hz * 4, 0.3, 0.12);
  });

/** Os laços (tocam por `loops.ts`, sem fim): o jato, o motor, a fervura e o bumerangue no ar. */
const LOOPS: Readonly<Record<string, () => Float32Array>> = {
  // O secador: ar largo, com o motorzinho de 210 Hz e o sopro de cima.
  'secador-laco': loop(
    1,
    0.8,
    (o) => {
      hiss(o, 0, o.length / RATE, 1500, 1500, 0.8, LOOP, { q: 0.5, amHz: 11, am: 0.12 });
      hiss(o, 0, o.length / RATE, 4300, 4300, 0.42, LOOP, { q: 0.9 });
    },
    (o) => {
      tone(o, 0, 1, 210, 210, 0.2, LOOP, { wave: REED, amHz: 7, am: 0.15 });
      tone(o, 0, 1, 1260, 1260, 0.06, LOOP, { vibHz: 5, vib: 0.004 });
    },
  ),
  // O liquidificador: o motor áspero, as lâminas (38 por segundo) e o copo tremendo.
  'liquidificador-laco': loop(
    1,
    0.85,
    (o) => {
      hiss(o, 0, o.length / RATE, 1900, 1900, 0.5, LOOP, { q: 0.7, amHz: 38, am: 0.5 });
      hiss(o, 0, o.length / RATE, 420, 420, 0.4, LOOP, { q: 1.5, amHz: 19, am: 0.4 });
    },
    (o) => {
      tone(o, 0, 1, 174, 174, 0.55, LOOP, { wave: REED, amHz: 38, am: 0.35 });
      tone(o, 0, 1, 351, 351, 0.25, LOOP, { wave: REED, amHz: 19, am: 0.3 });
    },
  ),
  // A chaleira: as bolhas embaixo e o apito que treme em cima.
  'chaleira-laco': loop(
    0.5,
    0.75,
    (o) => {
      hiss(o, 0, o.length / RATE, 380, 380, 0.55, LOOP, { q: 2.5, amHz: 14, am: 0.8 });
      hiss(o, 0, o.length / RATE, 1700, 1700, 0.35, LOOP, { q: 9 });
      hiss(o, 0, o.length / RATE, 5000, 5000, 0.14, LOOP, { q: 0.8 });
    },
    (o) => tone(o, 0, 0.5, 1700, 1700, 0.5, LOOP, { vibHz: 8, vib: 0.012, amHz: 8, am: 0.3 }),
  ),
  // O bumerangue: três "vupts" por volta do laço, cada um inteiro no seu terço.
  'bumerangue-laco': loop(
    0.48,
    0.75,
    () => {},
    (o) => {
      for (let k = 0; k < 3; k++) {
        hiss(o, k * 0.16, 0.15, 700, 2300, 1, HOLD, { q: 1.5, attack: 0.08 });
        tone(o, k * 0.16, 0.15, 170, 260, 0.35, HOLD, { attack: 0.08 });
      }
    },
  ),
};

/** Os tiros com amostra de longe (`<nome>` e `<nome>-longe`) e o corte dela (Hz), quando não é o de sempre. */
const SHOTS: readonly (readonly [string, () => Float32Array, number?])[] = [
  ['tiro-hiccup', hiccup],
  ['tiro-woodpecker', woodpecker],
  ['tiro-pinball', pinball, 1300],
  ['tiro-popcorn', popcorn],
  ['tiro-sewing', sewing],
  ['tiro-chatterbox', chatterbox, 1300],
  ['tiro-popper', popper],
  ['tiro-toaster', toaster],
  ['tiro-sneeze', sneeze],
  ['tiro-kettle', kettle],
  ['tiro-blender', blender],
  ['tiro-bottle-rocket', bottleRocket, 1500],
  ['tiro-gumdrop', gumdrop],
];

/** Os sons do M14: nome lógico → PCM mono a `M14_SYNTH_RATE`. O banco (`scene/sound-bank-m14.ts`) diz o volume. */
export const M14_SYNTH_SOUNDS: Readonly<Record<string, () => Float32Array>> = {
  ...Object.fromEntries(
    SHOTS.flatMap(([id, near, hz]) => [
      [id, () => keep(near)],
      [`${id}-longe`, far(near, hz)],
    ]),
  ),
  ...LOOPS,
  // O botão do secador (ligar; mais grave, desligar).
  'secador-botao': once(0.09, 0.7, 0, (o) => {
    knock(o, 0, 1500, 2.1, 0.8, 0.005);
    knock(o, 0.018, 900, 2.1, 0.6, 0.008);
  }),
  // A Squeaky Hammer: o vento pesado com um "nhec", e o guincho de brinquedo de borracha no acerto.
  'marreta-golpe': once(0.3, 0.7, 0, (o) => {
    hiss(o, 0, 0.3, 380, 1300, 1, HOLD, { q: 1.1, attack: 0.15 });
    tone(o, 0.07, 0.09, 780, 1050, 0.22, HOLD, { wave: REED, attack: 0.02 });
  }),
  'marreta-acerto': once(0.46, 0.9, 0.8, (o) => {
    tone(o, 0, 0.16, 210, 92, 1.2, 0.045, { bend: 0.02 });
    hiss(o, 0, 0.03, 1900, 1200, 0.5, 0.008, { q: 1 });
    tone(o, 0.008, 0.08, 760, 1480, 0.65, HOLD, { wave: REED, attack: 0.006 });
    tone(o, 0.085, 0.12, 1480, 840, 0.5, HOLD, { wave: REED, attack: 0.004 });
    tone(o, 0.26, 0.15, 900, 1500, 0.24, HOLD, { wave: REED, attack: 0.05 });
  }),
  // O Comeback: sai da mão, e volta para ela com um "tac".
  'bumerangue-lanca': once(0.26, 0.7, 0, (o) => {
    knock(o, 0, 700, 2.4, 0.35, 0.01);
    hiss(o, 0, 0.26, 800, 2900, 1, HOLD, { q: 1.3, attack: 0.09 });
  }),
  'bumerangue-volta': once(0.16, 0.85, 0.6, (o) => {
    knock(o, 0, 640, 2.38, 1.1, 0.014);
    hiss(o, 0, 0.03, 1700, 1300, 0.6, 0.007, { q: 0.9 });
    tone(o, 0, 0.1, 230, 150, 0.6, 0.024);
  }),
  // O quique da Pinball: o batente e o sino.
  'quique-plim': once(0.42, 0.8, 0.3, (o) => {
    knock(o, 0, 520, 2.9, 0.55, 0.012);
    ting(o, 0.004, 2093, 0.4, 0.9);
  }),
  // O chiclete: gruda ("chlep") e apita cada vez mais rápido, num som só (nada a sincronizar), até explodir em 1,1 s.
  'chiclete-gruda': once(1.09, 0.8, 0.4, (o) => {
    hiss(o, 0, 0.12, 1700, 480, 0.9, 0.03, { q: 1.3 });
    tone(o, 0, 0.12, 520, 150, 0.9, 0.034, { bend: 0.03 });
    GUM_BEEPS.forEach((at, i) =>
      tone(o, at, 0.034, 1320 + i * 90, 1320 + i * 90, 0.5, HOLD, { wave: TOY, attack: 0.003 }),
    );
  }),
  // Os estados: o calor que estoura e que passa, a carga cheia, o giro que pega e que para, o empurrão.
  'calor-estoura': once(0.8, 0.8, 0.5, (o) => {
    hiss(o, 0, 0.8, 6200, 2400, 0.9, 0.24, { q: 0.7, bend: 0.3, attack: 0.012 });
    tone(o, 0, 0.16, 620, 600, 0.55, HOLD, { wave: REED, attack: 0.005 });
    tone(o, 0.17, 0.3, 430, 330, 0.55, HOLD, { wave: REED, attack: 0.005 });
  }),
  'calor-esfria': once(0.32, 0.65, 0, (o) => {
    knock(o, 0, 900, 2.2, 0.4, 0.008);
    tone(o, 0.03, 0.1, 784, 784, 0.7, 0.05, { wave: TOY });
    tone(o, 0.11, 0.2, 1174.7, 1174.7, 0.8, 0.07, { wave: TOY });
  }),
  'carga-cheia': once(0.3, 0.65, 0, (o) => {
    tone(o, 0, 0.09, 1568, 2350, 0.8, HOLD, { attack: 0.01 });
    tone(o, 0.075, 0.22, 2350, 2350, 0.9, HOLD, { attack: 0.01, amHz: 26, am: 0.7 });
    hiss(o, 0, 0.28, 2400, 2400, 0.2, 0.12, { q: 7, attack: 0.02 });
  }),
  'giro-pega': once(0.3, 0.75, 0.4, (o) => {
    knock(o, 0, 430, 2.7, 0.9, 0.018);
    tone(o, 0.02, 0.27, 150, 330, 0.45, HOLD, { wave: REED, attack: 0.05 });
  }),
  'giro-para': once(0.6, 0.75, 0.3, (o) => {
    [0, 0.06, 0.135, 0.235, 0.37].forEach((at, i) => knock(o, at, 620 - i * 45, 2.7, 0.9 - i * 0.15, 0.014));
    tone(o, 0, 0.5, 240, 70, 0.35, 0.16, { wave: REED });
  }),
  empurrao: once(0.45, 0.85, 0.8, (o) => {
    tone(o, 0, 0.35, 150, 48, 1.2, 0.09, { bend: 0.05 });
    hiss(o, 0, 0.45, 900, 220, 0.9, 0.12, { q: 0.7, bend: 0.1, attack: 0.02 });
  }),
  // O Gun Game: subir (duas oitavas, uma por amostra), cair, a faca na mão de alguém, a sua última arma, o líder.
  'gungame-sobe': levelUp(261.6),
  'gungame-sobe-agudo': levelUp(523.25),
  'gungame-cai': once(0.85, 0.75, 0.5, (o) => {
    tone(o, 0, 0.2, 247, 240, 0.9, HOLD, { wave: HORN, attack: 0.012 });
    tone(o, 0.21, 0.46, 196, 92, 1, HOLD, { wave: HORN, attack: 0.012, vibHz: 9, vib: 0.03 });
    tone(o, 0.68, 0.16, 120, 62, 1, 0.05, { bend: 0.03 });
  }),
  'gungame-faca': once(1.1, 0.75, 0.3, (o) => {
    // A lâmina saindo ("xiiing") e duas notas de aviso.
    hiss(o, 0, 0.3, 3000, 6800, 0.5, HOLD, { q: 2.4, attack: 0.12 });
    tone(o, 0.16, 0.9, 3140, 3140, 0.2, 0.24, { attack: 0.03 });
    tone(o, 0.16, 0.7, 4370, 4370, 0.1, 0.16, { attack: 0.03 });
    tone(o, 0.28, 0.2, 587.3, 587.3, 0.8, HOLD, { wave: HORN, attack: 0.012 });
    tone(o, 0.5, 0.42, 440, 440, 0.8, HOLD, { wave: HORN, attack: 0.012 });
  }),
  'gungame-ultima': once(1.35, 0.75, 0.3, (o) => {
    hiss(o, 0, 0.26, 3000, 6800, 0.45, HOLD, { q: 2.4, attack: 0.12 });
    [523.25, 659.25, 784].forEach((hz, i) =>
      tone(o, 0.12 + i * 0.11, 0.11, hz, hz, 0.8, HOLD, { wave: HORN, attack: 0.008 }),
    );
    tone(o, 0.45, 0.85, 1046.5, 1046.5, 0.8, HOLD, { wave: HORN, attack: 0.01, vibHz: 6, vib: 0.008 });
    tone(o, 0.45, 0.85, 523.25, 523.25, 0.5, HOLD, { wave: HORN, attack: 0.01 });
    ting(o, 0.45, 3140, 0.7, 0.18);
  }),
  'gungame-lider': once(0.36, 0.6, 0, (o) => {
    ting(o, 0, 784, 0.2, 0.7);
    ting(o, 0.09, 1174.7, 0.26, 0.8);
  }),
};

/** Os laços do M14: sem o silêncio do fim (o teste e o mixer precisam saber). */
export const M14_LOOPS: readonly string[] = Object.keys(LOOPS);
