import { zlibSync } from 'fflate';
import { crc32Update } from './crc32.ts';
import { PNG_COLOR_TYPE, PNG_MAX_SIDE, PNG_SIGNATURE, type RgbaImage } from './types.ts';

export interface PngEncodeOptions {
  /** Nível do deflate (0..9). Padrão 9: as texturas são pequenas e geradas fora do jogo. */
  readonly level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  /**
   * Grava RGB (tipo 2, 3 bytes por pixel) quando TODOS os pixels são opacos. O decodificador devolve RGBA com alfa 255
   * do mesmo jeito. Liga no atlas MSDF (RGB puro, ~6% menor); fica desligado nas texturas, onde o alfa pode existir.
   */
  readonly dropOpaqueAlpha?: boolean;
}

function writeU32(b: Uint8Array, o: number, v: number): void {
  b[o] = (v >>> 24) & 0xff;
  b[o + 1] = (v >>> 16) & 0xff;
  b[o + 2] = (v >>> 8) & 0xff;
  b[o + 3] = v & 0xff;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Valor do byte filtrado `i` da linha com o filtro `type` (0..4), lendo a imagem original (`bpp` bytes por pixel). */
function filterByte(
  data: Uint8Array,
  rowStart: number,
  prevStart: number,
  i: number,
  type: number,
  bpp: number,
): number {
  const x = data[rowStart + i]!;
  const left = i >= bpp ? data[rowStart + i - bpp]! : 0;
  const up = prevStart >= 0 ? data[prevStart + i]! : 0;
  const upLeft = prevStart >= 0 && i >= bpp ? data[prevStart + i - bpp]! : 0;
  switch (type) {
    case 1:
      return (x - left) & 0xff;
    case 2:
      return (x - up) & 0xff;
    case 3:
      return (x - ((left + up) >>> 1)) & 0xff;
    case 4:
      return (x - paeth(left, up, upLeft)) & 0xff;
    default:
      return x;
  }
}

/**
 * Codificador PNG mínimo: RGBA8, sem entrelaçamento, só os chunks IHDR, IDAT e IEND (sem data, gama ou texto, para a
 * saída ser idêntica byte a byte entre máquinas). Escolhe o filtro de cada linha pela heurística da soma mínima
 * (especificação PNG §12.8). Determinístico: a mesma imagem sempre gera os mesmos bytes.
 */
export function encodePng(image: RgbaImage, options: PngEncodeOptions = {}): Uint8Array {
  const { width, height, data } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`PNG: dimensões inválidas (${width}×${height})`);
  }
  if (width > PNG_MAX_SIDE || height > PNG_MAX_SIDE) throw new Error(`PNG: lado acima de ${PNG_MAX_SIDE}`);
  if (data.length !== width * height * 4) throw new Error('PNG: data precisa ter width × height × 4 bytes');

  let opaque = options.dropOpaqueAlpha === true;
  for (let i = 3; opaque && i < data.length; i += 4) if (data[i] !== 255) opaque = false;
  const bpp = opaque ? 3 : 4;
  let pixels = data;
  if (opaque) {
    pixels = new Uint8Array(width * height * 3);
    for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
      pixels[j] = data[i]!;
      pixels[j + 1] = data[i + 1]!;
      pixels[j + 2] = data[i + 2]!;
    }
  }
  const rowBytes = width * bpp;
  const raw = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowBytes;
    const prevStart = y > 0 ? rowStart - rowBytes : -1;
    let best = 0;
    let bestScore = Infinity;
    for (let type = 0; type <= 4; type++) {
      let score = 0;
      for (let i = 0; i < rowBytes && score < bestScore; i++) {
        const v = filterByte(pixels, rowStart, prevStart, i, type, bpp);
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        best = type;
      }
    }
    const out = y * (rowBytes + 1);
    raw[out] = best;
    for (let i = 0; i < rowBytes; i++) raw[out + 1 + i] = filterByte(pixels, rowStart, prevStart, i, best, bpp);
  }
  const idat = zlibSync(raw, { level: options.level ?? 9 });

  const total = PNG_SIGNATURE.length + (12 + 13) + (12 + idat.length) + 12;
  const png = new Uint8Array(total);
  png.set(PNG_SIGNATURE, 0);
  let o = PNG_SIGNATURE.length;
  const chunk = (name: string, body: Uint8Array): void => {
    writeU32(png, o, body.length);
    for (let i = 0; i < 4; i++) png[o + 4 + i] = name.charCodeAt(i);
    png.set(body, o + 8);
    const crc = (crc32Update(0xffffffff, png, o + 4, o + 8 + body.length) ^ 0xffffffff) >>> 0;
    writeU32(png, o + 8 + body.length, crc);
    o += 12 + body.length;
  };
  const ihdr = new Uint8Array(13);
  writeU32(ihdr, 0, width);
  writeU32(ihdr, 4, height);
  ihdr[8] = 8;
  ihdr[9] = opaque ? PNG_COLOR_TYPE.rgb : PNG_COLOR_TYPE.rgba;
  // compressão 0, filtro 0, sem entrelaçamento: já são zero.
  chunk('IHDR', ihdr);
  chunk('IDAT', idat);
  chunk('IEND', new Uint8Array(0));
  return png;
}

/**
 * M13 (as miniaturas da UI): imagem de paleta, um índice por pixel. O `decodePng` devolve o RGBA de sempre (a paleta e
 * o tRNS resolvidos), então quem lê não muda.
 */
export interface IndexedImage {
  readonly width: number;
  readonly height: number;
  /** `width * height` índices na paleta, linha a linha de cima para baixo. */
  readonly indices: Uint8Array;
  /** RGB de cada cor (`3 × cores` bytes, 1..256 cores). */
  readonly palette: Uint8Array;
  /**
   * Alfa das primeiras cores (o chunk tRNS; as que faltam são opacas). Ausente ou vazio = tudo opaco. Ponha as cores
   * com alfa no começo da paleta: o tRNS só cobre um prefixo dela.
   */
  readonly alpha?: Uint8Array;
}

/**
 * M13: PNG de paleta (tipo 3, 8 bits por índice, sem entrelaçamento), com PLTE e o tRNS quando há alfa. Filtro 0 em
 * toda linha (a especificação recomenda "nenhum" para paleta: o índice não é grandeza contínua). Determinístico: a
 * mesma imagem gera sempre os mesmos bytes (sem data, gama ou texto). Usado nas páginas das miniaturas (`thumbgen`):
 * 128 cores por página saem com ~40% do RGB.
 */
export function encodeIndexedPng(image: IndexedImage, options: Pick<PngEncodeOptions, 'level'> = {}): Uint8Array {
  const { width, height, indices, palette } = image;
  const alpha = image.alpha ?? new Uint8Array(0);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`PNG: dimensões inválidas (${width}×${height})`);
  }
  if (width > PNG_MAX_SIDE || height > PNG_MAX_SIDE) throw new Error(`PNG: lado acima de ${PNG_MAX_SIDE}`);
  if (indices.length !== width * height) throw new Error('PNG: indices precisa ter width × height bytes');
  const colors = palette.length / 3;
  if (!Number.isInteger(colors) || colors < 1 || colors > 256)
    throw new Error('PNG: paleta precisa ter 1..256 cores RGB');
  if (alpha.length > colors) throw new Error('PNG: alfa com mais entradas que a paleta');
  for (let i = 0; i < indices.length; i++) {
    if (indices[i]! >= colors) throw new Error(`PNG: índice ${indices[i]} fora da paleta de ${colors} cores`);
  }
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) raw.set(indices.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  const idat = zlibSync(raw, { level: options.level ?? 9 });

  // O tRNS só leva o prefixo até a última cor não opaca (as seguintes são opacas por definição).
  let trnsLength = alpha.length;
  while (trnsLength > 0 && alpha[trnsLength - 1] === 255) trnsLength--;
  const total =
    PNG_SIGNATURE.length +
    (12 + 13) +
    (12 + palette.length) +
    (trnsLength > 0 ? 12 + trnsLength : 0) +
    (12 + idat.length) +
    12;
  const png = new Uint8Array(total);
  png.set(PNG_SIGNATURE, 0);
  let o = PNG_SIGNATURE.length;
  const chunk = (name: string, body: Uint8Array): void => {
    writeU32(png, o, body.length);
    for (let i = 0; i < 4; i++) png[o + 4 + i] = name.charCodeAt(i);
    png.set(body, o + 8);
    const crc = (crc32Update(0xffffffff, png, o + 4, o + 8 + body.length) ^ 0xffffffff) >>> 0;
    writeU32(png, o + 8 + body.length, crc);
    o += 12 + body.length;
  };
  const ihdr = new Uint8Array(13);
  writeU32(ihdr, 0, width);
  writeU32(ihdr, 4, height);
  ihdr[8] = 8;
  ihdr[9] = PNG_COLOR_TYPE.palette;
  chunk('IHDR', ihdr);
  chunk('PLTE', palette);
  if (trnsLength > 0) chunk('tRNS', alpha.subarray(0, trnsLength));
  chunk('IDAT', idat);
  chunk('IEND', new Uint8Array(0));
  return png;
}
