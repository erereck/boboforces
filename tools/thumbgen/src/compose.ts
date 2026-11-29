// thumbgen: as miniaturas MONTADAS (sem print próprio), feitas das capturadas: a Personalizada (4 mapas em 2×2 e a
// chave inglesa no meio) e o Surpreenda-me (6 modos em 3×2 escurecidos e o "?" âmbar). Puras e determinísticas.
import { THUMB_SIZE, type RgbaImage } from '@boboforces/format';
import { blitWithBleed, downscaleBox, enlarge } from './image.ts';

const W = THUMB_SIZE.width;
const H = THUMB_SIZE.height;

function blankThumb(): RgbaImage {
  return { width: W, height: H, data: new Uint8Array(W * H * 4) };
}

/** Recorte `w × h` de `src` a partir de (x, y). */
function crop(src: RgbaImage, x: number, y: number, w: number, h: number): RgbaImage {
  const data = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) {
    const s = ((y + row) * src.width + x) * 4;
    data.set(src.data.subarray(s, s + w * 4), row * w * 4);
  }
  return { width: w, height: h, data };
}

/** Pinta `src` por cima com alfa (só os pixels opacos; sem mistura: pixel-art). */
function stamp(dst: RgbaImage, src: RgbaImage, x: number, y: number): void {
  for (let row = 0; row < src.height; row++) {
    for (let col = 0; col < src.width; col++) {
      const s = (row * src.width + col) * 4;
      if (src.data[s + 3]! < 128) continue;
      const tx = x + col;
      const ty = y + row;
      if (tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue;
      const d = (ty * dst.width + tx) * 4;
      dst.data.set(src.data.subarray(s, s + 3), d);
      dst.data[d + 3] = 255;
    }
  }
}

/** Linhas escuras de 1 px entre os quadros do mosaico (`cols × rows`). */
function grid(dst: RgbaImage, cols: number, rows: number, color: readonly number[]): void {
  for (let c = 1; c < cols; c++) {
    const x = Math.round((c * dst.width) / cols);
    for (let y = 0; y < dst.height; y++) dst.data.set(color, (y * dst.width + x) * 4);
  }
  for (let r = 1; r < rows; r++) {
    const y = Math.round((r * dst.height) / rows);
    for (let x = 0; x < dst.width; x++) dst.data.set(color, (y * dst.width + x) * 4);
  }
}

const SEAM = [16, 18, 24, 255] as const;

/** A Personalizada: 4 miniaturas em 2×2 (cada uma reduzida pela metade) e o ícone por cima, a 3×, no meio. */
export function mosaicThumb(sources: readonly RgbaImage[], icon: RgbaImage): RgbaImage {
  if (sources.length !== 4) throw new Error('mosaico: são 4 miniaturas');
  const out = blankThumb();
  sources.forEach((src, i) => {
    blitWithBleed(out, downscaleBox(src, 2), (i % 2) * (W / 2), Math.floor(i / 2) * (H / 2), 0);
  });
  grid(out, 2, 2, SEAM);
  const big = enlarge(icon, 3);
  stamp(out, big, Math.round((W - big.width) / 2), Math.round((H - big.height) / 2));
  return out;
}

/** Cores do "?" do Surpreenda-me. */
export const SURPRISE_COLORS = {
  amber: [255, 179, 0],
  light: [255, 221, 110],
  outline: [42, 26, 6],
  shadow: [0, 0, 0],
} as const;

/**
 * O Surpreenda-me: 6 miniaturas em 3×2 (o meio de cada uma, reduzido pela metade), escurecidas, e o "?" (`glyph`,
 * `#` = cheio) ampliado `scale`× no meio, âmbar com o brilho nas 2 primeiras linhas, contorno escuro e sombra.
 */
export function surpriseThumb(sources: readonly RgbaImage[], glyph: readonly string[], scale = 6): RgbaImage {
  if (sources.length !== 6) throw new Error('Surpreenda-me: são 6 miniaturas');
  const out = blankThumb();
  sources.forEach((src, i) => {
    // O meio (112×84) reduzido pela metade: 56×42.
    const part = downscaleBox(crop(src, (W - 112) / 2, 0, 112, 84), 2);
    blitWithBleed(out, part, (i % 3) * 56, Math.floor(i / 3) * 42, 0);
  });
  // Escurece o fundo (o "?" é o assunto).
  for (let i = 0; i < out.data.length; i += 4) {
    const r = out.data[i]!;
    const g = out.data[i + 1]!;
    const b = out.data[i + 2]!;
    const gray = (r * 2 + g * 4 + b * 3) / 9;
    out.data[i] = Math.round((r * 0.6 + gray * 0.4) * 0.42);
    out.data[i + 1] = Math.round((g * 0.6 + gray * 0.4) * 0.42);
    out.data[i + 2] = Math.round((b * 0.6 + gray * 0.4) * 0.48);
  }
  grid(out, 3, 2, SEAM);
  const gw = glyph[0]!.length;
  const gh = glyph.length;
  const full = (c: number, r: number): boolean => r >= 0 && r < gh && c >= 0 && c < gw && glyph[r]![c] === '#';
  const x0 = Math.round((W - gw * scale) / 2);
  const y0 = Math.round((H - gh * scale) / 2);
  const paint = (x: number, y: number, color: readonly number[]): void => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    out.data.set(color, (y * W + x) * 4);
  };
  // Sombra (2 px para baixo e para a direita), contorno (2 px em volta), o corpo e o brilho.
  const inside = (x: number, y: number): boolean => full(Math.floor((x - x0) / scale), Math.floor((y - y0) / scale));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (inside(x - 3, y - 3) && !inside(x, y)) paint(x, y, SURPRISE_COLORS.shadow);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (inside(x, y)) continue;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2 && !near; dx++) near = inside(x + dx, y + dy);
      if (near) paint(x, y, SURPRISE_COLORS.outline);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!inside(x, y)) continue;
      // O brilho: a metade de cima de cada célula da primeira linha cheia da coluna.
      const c = Math.floor((x - x0) / scale);
      const r = Math.floor((y - y0) / scale);
      const top = !full(c, r - 1) && (y - y0) % scale < scale / 2;
      paint(x, y, top ? SURPRISE_COLORS.light : SURPRISE_COLORS.amber);
    }
  }
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
  return out;
}
