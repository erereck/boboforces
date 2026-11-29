// thumbgen: a folha de contato (todas as miniaturas como o jogo mostra, ampliadas em nearest, com o id embaixo de
// cada uma), para olhar de uma vez. O texto é uma fonte 5×7 de pixel desenhada aqui (a ferramenta não tem o MSDF).
import type { RgbaImage } from '@boboforces/format';
import { enlarge } from './image.ts';

/** Fonte 5×7 (maiúsculas, dígitos e `:.-?`), 7 linhas de 5 bits por caractere. */
const FONT: Readonly<Record<string, readonly string[]>> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '10101', '11001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['10010', '10010', '10010', '11111', '00010', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

/** Escreve `text` (em maiúsculas) em `dst` a partir de (x, y), na escala inteira `scale`. */
export function drawText(
  dst: RgbaImage,
  text: string,
  x: number,
  y: number,
  scale: number,
  color: readonly number[],
): void {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const glyph = FONT[ch] ?? FONT['?']!;
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row]![col] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const px = cx + col * scale + sx;
            const py = y + row * scale + sy;
            if (px < 0 || py < 0 || px >= dst.width || py >= dst.height) continue;
            const o = (py * dst.width + px) * 4;
            dst.data[o] = color[0]!;
            dst.data[o + 1] = color[1]!;
            dst.data[o + 2] = color[2]!;
            dst.data[o + 3] = 255;
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

/**
 * A folha: `cols` colunas de miniaturas ampliadas `zoom`× (nearest), cada uma com o id embaixo, num fundo escuro. As
 * transparentes (os ícones) ficam sobre o fundo.
 */
export function contactSheet(
  items: readonly { readonly label: string; readonly image: RgbaImage }[],
  cols: number,
  zoom: number,
): RgbaImage {
  const cellW = Math.max(...items.map((i) => i.image.width)) * zoom;
  const cellH = Math.max(...items.map((i) => i.image.height)) * zoom;
  const gap = 12;
  const label = 7 * 2 + 8;
  const rows = Math.ceil(items.length / cols);
  const width = gap + cols * (cellW + gap);
  const height = gap + rows * (cellH + label + gap);
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([24, 26, 32, 255], i);
  const sheet: RgbaImage = { width, height, data };
  items.forEach((item, n) => {
    const x0 = gap + (n % cols) * (cellW + gap);
    const y0 = gap + Math.floor(n / cols) * (cellH + label + gap);
    const big = enlarge(item.image, zoom);
    for (let y = 0; y < big.height; y++) {
      for (let x = 0; x < big.width; x++) {
        const s = (y * big.width + x) * 4;
        if (big.data[s + 3]! < 128) continue;
        sheet.data.set(big.data.subarray(s, s + 3), ((y0 + y) * width + x0 + x) * 4);
      }
    }
    drawText(sheet, item.label, x0, y0 + cellH + 6, 2, [230, 232, 240]);
  });
  return sheet;
}
