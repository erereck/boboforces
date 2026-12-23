import { decodePng, encodePng } from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { encodeStripPng } from './strip-png.ts';

/** Imagem sintética: `colors` cores embaralhadas (LCG com semente fixa), com alfa 0 em um pixel a cada 7. */
function image(colors: number): { width: number; height: number; data: Uint8Array } {
  const data = new Uint8Array(64 * 64 * 4);
  let seed = 7;
  for (let i = 0; i < 64 * 64; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const c = Math.floor(seed / 65536) % colors;
    data.set([(c * 37) & 255, c & 255, c >> 8, i % 7 === 0 ? 0 : 255], i * 4);
  }
  return { width: 64, height: 64, data };
}

describe('PNG de paleta da tira de modelos', () => {
  it('o decodePng devolve o mesmo RGBA, com e sem alfa, e o arquivo é menor que o RGBA', () => {
    const im = image(40);
    const png = encodeStripPng(im);
    expect(png[25]).toBe(3); // IHDR: tipo de cor 3 (paleta)
    expect(Buffer.compare(decodePng(png).data, im.data)).toBe(0);
    expect(png.length).toBeLessThan(encodePng(im).length);
  });

  it('acima de 256 cores cai no RGBA, sem perder nada', () => {
    const im = image(300);
    const png = encodeStripPng(im);
    expect(png[25]).toBe(6);
    expect(Buffer.compare(decodePng(png).data, im.data)).toBe(0);
  });
});
