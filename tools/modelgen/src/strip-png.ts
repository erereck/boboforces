import { encodeIndexedPng, encodePng, type RgbaImage } from '@boboforces/format';

/**
 * M14: a tira de camadas em PNG de paleta. A paleta mestra tem 64 cores, então cada pixel vira um índice e o arquivo
 * sai com ~40% do RGBA (o `decodePng` do loading devolve o mesmo RGBA). As cores com alfa vão no começo (o tRNS só
 * cobre um prefixo da paleta) e o resto na ordem do primeiro uso. Acima de 256 cores, cai no RGBA de sempre.
 */
export function encodeStripPng(image: RgbaImage): Uint8Array {
  const { width, height, data } = image;
  const color = (i: number): number =>
    data[i * 4]! * 0x1000000 + (data[i * 4 + 1]! << 16) + (data[i * 4 + 2]! << 8) + data[i * 4 + 3]!;
  const seen = new Set<number>();
  for (let i = 0; i < width * height; i++) seen.add(color(i));
  if (seen.size > 256) return encodePng(image);
  const colors = [...seen].filter((c) => c % 256 !== 255);
  const clear = colors.length;
  for (const c of seen) if (c % 256 === 255) colors.push(c);
  const index = new Map(colors.map((c, i) => [c, i]));
  const indices = new Uint8Array(width * height);
  for (let i = 0; i < indices.length; i++) indices[i] = index.get(color(i))!;
  const palette = new Uint8Array(colors.length * 3);
  colors.forEach((c, i) => {
    palette[i * 3] = Math.floor(c / 0x1000000);
    palette[i * 3 + 1] = Math.floor(c / 0x10000) % 256;
    palette[i * 3 + 2] = Math.floor(c / 0x100) % 256;
  });
  return encodeIndexedPng({
    width,
    height,
    indices,
    palette,
    alpha: Uint8Array.from(colors.slice(0, clear), (c) => c % 256),
  });
}
