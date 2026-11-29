// thumbgen: as contas de imagem das miniaturas (puras, testadas com dados sintéticos): a redução do print grande por
// média de área, a quantização por corte mediano com refino, o contorno dos ícones e a cópia com as bordas esticadas
// nas folgas da página. Tudo determinístico: a mesma entrada gera os mesmos bytes em qualquer máquina.
import type { RgbaImage } from '@boboforces/format';

/** sRGB (0..255) → linear (0..1), tabelado. */
const TO_LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function toSrgb(linear: number): number {
  const c = linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(c * 255)));
}

/**
 * Reduz por um fator inteiro: cada pixel da saída é a média EXATA do bloco `factor × factor` (média de área), feita na
 * luz linear (o brilho fino de uma lâmpada ou de um contorno claro não escurece na média). Alfa vira 255. O lado da
 * entrada tem de ser múltiplo do fator (o print sai em 8× da miniatura: nada é recortado).
 */
export function downscaleBox(image: RgbaImage, factor: number): RgbaImage {
  const { width, height, data } = image;
  if (!Number.isInteger(factor) || factor < 1 || width % factor !== 0 || height % factor !== 0) {
    throw new Error(`redução: ${width}×${height} não divide por ${factor}`);
  }
  const w = width / factor;
  const h = height / factor;
  const out = new Uint8Array(w * h * 4);
  const n = factor * factor;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let yy = 0; yy < factor; yy++) {
        let o = ((y * factor + yy) * width + x * factor) * 4;
        for (let xx = 0; xx < factor; xx++, o += 4) {
          r += TO_LINEAR[data[o]!]!;
          g += TO_LINEAR[data[o + 1]!]!;
          b += TO_LINEAR[data[o + 2]!]!;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = toSrgb(r / n);
      out[o + 1] = toSrgb(g / n);
      out[o + 2] = toSrgb(b / n);
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

/** Distância entre duas cores com os pesos do olho (o verde pesa mais, o azul menos). */
function dist(r0: number, g0: number, b0: number, r1: number, g1: number, b1: number): number {
  const dr = r0 - r1;
  const dg = g0 - g1;
  const db = b0 - b1;
  return 2 * dr * dr + 4 * dg * dg + 3 * db * db;
}

/**
 * Paleta de até `k` cores para as amostras RGB (`3 × n` bytes): corte mediano (a caixa com o maior lado, pesado pelo
 * olho, se divide na mediana desse eixo) e depois `refine` passos de k-médias (cada cor vai para o centro das amostras
 * mais perto dela). Devolve `3 × cores` bytes (menos que `k` se houver menos cores distintas), ordenados pelo brilho.
 */
export function buildPalette(samples: Uint8Array, k: number, refine = 4): Uint8Array {
  // Histograma das cores distintas (com o peso de cada uma): o corte trabalha nelas, não em cada pixel.
  const counts = new Map<number, number>();
  for (let i = 0; i + 2 < samples.length; i += 3) {
    const key = (samples[i]! << 16) | (samples[i + 1]! << 8) | samples[i + 2]!;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const keys = [...counts.keys()].sort((a, b) => a - b);
  const colors = keys.map((key) => [(key >> 16) & 255, (key >> 8) & 255, key & 255, counts.get(key)!] as const);
  if (colors.length === 0) return new Uint8Array(3);
  const AXIS_WEIGHT = [2, 4, 3];
  let boxes: (readonly (readonly [number, number, number, number])[])[] = [colors];
  while (boxes.length < k) {
    let best = -1;
    let bestScore = 0;
    let bestAxis = 0;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i]!;
      if (box.length < 2) continue;
      for (let a = 0; a < 3; a++) {
        let lo = 255;
        let hi = 0;
        for (const c of box) {
          if (c[a]! < lo) lo = c[a]!;
          if (c[a]! > hi) hi = c[a]!;
        }
        // O lado pesado pelo olho e pela população (uma caixa grande e cheia divide antes de uma rala).
        let pop = 0;
        for (const c of box) pop += c[3];
        const score = (hi - lo) * AXIS_WEIGHT[a]! * Math.sqrt(pop);
        if (score > bestScore) {
          bestScore = score;
          best = i;
          bestAxis = a;
        }
      }
    }
    if (best < 0) break;
    const sorted = [...boxes[best]!].sort(
      (p, q) => p[bestAxis]! - q[bestAxis]! || p[0] - q[0] || p[1] - q[1] || p[2] - q[2],
    );
    // A mediana pela população (o peso das cores), sem deixar caixa vazia.
    let total = 0;
    for (const c of sorted) total += c[3];
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < sorted.length - 1; i++) {
      acc += sorted[i]![3];
      cut = i + 1;
      if (acc * 2 >= total) break;
    }
    boxes = [...boxes.slice(0, best), sorted.slice(0, cut), sorted.slice(cut), ...boxes.slice(best + 1)];
  }
  let palette = boxes.map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (const c of box) {
      r += c[0] * c[3];
      g += c[1] * c[3];
      b += c[2] * c[3];
      n += c[3];
    }
    return [r / n, g / n, b / n];
  });
  // Refino (k-médias de Lloyd): cada cor distinta vai para a cor da paleta mais perto; a paleta vai para o centro.
  for (let step = 0; step < refine; step++) {
    const sum = palette.map(() => [0, 0, 0, 0]);
    for (const c of colors) {
      const i = nearestIndex(palette, c[0], c[1], c[2]);
      const s = sum[i]!;
      s[0]! += c[0] * c[3];
      s[1]! += c[1] * c[3];
      s[2]! += c[2] * c[3];
      s[3]! += c[3];
    }
    palette = palette.map((p, i) => {
      const s = sum[i]!;
      return s[3]! > 0 ? [s[0]! / s[3]!, s[1]! / s[3]!, s[2]! / s[3]!] : p;
    });
  }
  const rounded = palette.map((p) => p.map((v) => Math.min(255, Math.max(0, Math.round(v)))));
  // Sem repetidas (o refino pode juntar duas), ordenadas pelo brilho (e pelo valor, para empatar sem ambiguidade).
  const unique = [...new Map(rounded.map((p) => [(p[0]! << 16) | (p[1]! << 8) | p[2]!, p])).values()];
  unique.sort(
    (p, q) =>
      p[0]! * 2 + p[1]! * 4 + p[2]! * 3 - (q[0]! * 2 + q[1]! * 4 + q[2]! * 3) ||
      p[0]! - q[0]! ||
      p[1]! - q[1]! ||
      p[2]! - q[2]!,
  );
  const out = new Uint8Array(unique.length * 3);
  unique.forEach((p, i) => out.set(p, i * 3));
  return out;
}

function nearestIndex(palette: readonly (readonly number[])[], r: number, g: number, b: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i]!;
    const d = dist(r, g, b, p[0]!, p[1]!, p[2]!);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** A cor da paleta (`3 × cores` bytes) mais perto de (r, g, b), a partir do índice `from`. */
export function nearestColor(palette: Uint8Array, r: number, g: number, b: number, from = 0): number {
  let best = from;
  let bestD = Infinity;
  for (let i = from; i * 3 < palette.length; i++) {
    const d = dist(r, g, b, palette[i * 3]!, palette[i * 3 + 1]!, palette[i * 3 + 2]!);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/**
 * Pinta `src` em `dst` (as duas RGBA) na posição (x, y) e estica as bordas `pad` pixels para fora (só dentro de
 * `dst`): o filtro LINEAR do atlas, na borda do recorte, mistura com a própria cor e não com a vizinha.
 */
export function blitWithBleed(dst: RgbaImage, src: RgbaImage, x: number, y: number, pad: number): void {
  for (let dy = -pad; dy < src.height + pad; dy++) {
    const ty = y + dy;
    if (ty < 0 || ty >= dst.height) continue;
    const sy = Math.min(src.height - 1, Math.max(0, dy));
    for (let dx = -pad; dx < src.width + pad; dx++) {
      const tx = x + dx;
      if (tx < 0 || tx >= dst.width) continue;
      const sx = Math.min(src.width - 1, Math.max(0, dx));
      const s = (sy * src.width + sx) * 4;
      const d = (ty * dst.width + tx) * 4;
      dst.data[d] = src.data[s]!;
      dst.data[d + 1] = src.data[s + 1]!;
      dst.data[d + 2] = src.data[s + 2]!;
      dst.data[d + 3] = src.data[s + 3]!;
    }
  }
}

/** Cores dos ícones: o corpo branco, o volume cinza-claro e o contorno escuro (a UI pode tingir o branco). */
export const ICON_COLORS = {
  body: [255, 255, 255],
  shade: [184, 190, 204],
  outline: [26, 28, 36],
} as const;

/**
 * Um ícone `size × size` a partir do desenho (`pixel(x, y)`: 2 corpo, 1 volume, 0 vazio): o vazio que encosta no
 * desenho (nas 8 direções) vira o contorno escuro; o resto fica transparente.
 */
export function renderIcon(size: number, pixel: (x: number, y: number) => 0 | 1 | 2): RgbaImage {
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) mask[y * size + x] = pixel(x, y);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const m = mask[y * size + x]!;
      let color: readonly number[] | null = m === 2 ? ICON_COLORS.body : m === 1 ? ICON_COLORS.shade : null;
      if (color === null) {
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) {
          for (let dx = -1; dx <= 1 && !near; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < size && ny < size && mask[ny * size + nx]! > 0) near = true;
          }
        }
        if (near) color = ICON_COLORS.outline;
      }
      if (color === null) continue;
      const o = (y * size + x) * 4;
      data[o] = color[0]!;
      data[o + 1] = color[1]!;
      data[o + 2] = color[2]!;
      data[o + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

/** Amplia `factor`× por vizinho mais perto (a folha de contato: o pixel como o jogo mostra). */
export function enlarge(image: RgbaImage, factor: number): RgbaImage {
  const w = image.width * factor;
  const h = image.height * factor;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (Math.floor(y / factor) * image.width + Math.floor(x / factor)) * 4;
      data.set(image.data.subarray(s, s + 4), (y * w + x) * 4);
    }
  }
  return { width: w, height: h, data };
}

/** Erro médio (PSNR em dB, só RGB, pixels opacos) entre duas imagens do mesmo tamanho. */
export function psnr(a: RgbaImage, b: RgbaImage): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data[i + 3] === 0) continue;
    for (let c = 0; c < 3; c++) {
      const d = a.data[i + c]! - b.data[i + c]!;
      sum += d * d;
    }
    n += 3;
  }
  if (n === 0 || sum === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / (sum / n));
}
