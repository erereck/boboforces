import type { RgbaImage } from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { contactSheet, drawText } from './sheet.ts';

function solid(w: number, h: number, rgb: readonly number[]): RgbaImage {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...rgb, 255], i);
  return { width: w, height: h, data };
}

describe('folha de contato', () => {
  it('põe as miniaturas ampliadas em grade, com o id embaixo', () => {
    const items = [
      { label: 'map:a', image: solid(168, 84, [200, 0, 0]) },
      { label: 'map:b', image: solid(168, 84, [0, 200, 0]) },
      { label: 'icones', image: solid(108, 16, [0, 0, 200]) },
    ];
    const sheet = contactSheet(items, 2, 2);
    expect(sheet.width).toBe(12 + 2 * (336 + 12));
    expect(sheet.height).toBe(12 + 2 * (168 + 22 + 12));
    const at = (x: number, y: number): number[] => [
      ...sheet.data.subarray((y * sheet.width + x) * 4, (y * sheet.width + x) * 4 + 3),
    ];
    expect(at(12 + 10, 12 + 10)).toEqual([200, 0, 0]);
    expect(at(12 + 348 + 10, 12 + 10)).toEqual([0, 200, 0]);
    // O texto: algum pixel claro na faixa do rótulo do primeiro.
    let light = 0;
    for (let y = 12 + 168 + 6; y < 12 + 168 + 20; y++) for (let x = 12; x < 120; x++) if (at(x, y)[0] === 230) light++;
    expect(light).toBeGreaterThan(30);
  });

  it('o texto desconhecido vira "?" e nada sai da imagem', () => {
    const img = solid(20, 10, [0, 0, 0]);
    drawText(img, 'ç', 0, 0, 1, [255, 255, 255]);
    drawText(img, 'AB', 15, 5, 3, [255, 255, 255]);
    expect(img.data[(0 * 20 + 1) * 4]).toBe(255); // a 1ª linha do "?"
  });
});
