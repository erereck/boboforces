import { decodePng, parseThumbsManifest, THUMB_SIZE, THUMBS_PAGE, type RgbaImage } from '@boboforces/format';
import { createRng } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { iconPixel, THUMB_ICON_IDS } from '../../../assets-src/ui/miniaturas.ts';
import { mosaicThumb, SURPRISE_COLORS, surpriseThumb } from './compose.ts';
import { blitWithBleed, buildPalette, downscaleBox, enlarge, renderIcon } from './image.ts';
import { iconOrigin, PAGE_COLORS, quantizePage, RUN_SLACK, slotOrigin } from './pages.ts';
import { runThumbgen, staleThumbs, type CaptureRecord } from './thumbgen.ts';

/** Imagem sintética: faixas de cor com ruído (o bastante para a paleta ter trabalho). */
function synthetic(width: number, height: number, seed: number): RgbaImage {
  const rng = createRng(seed);
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      data[o] = Math.round(((x * 255) / width + rng.next() * 20) / 6) * 6;
      data[o + 1] = (y * 255) / height;
      data[o + 2] = (seed * 37) % 256;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('redução por média de área', () => {
  it('cada pixel é a média exata do bloco, na luz linear', () => {
    // Bloco 2×2 metade preto, metade branco: a média linear é 0,5 → 188 em sRGB (não 128).
    const data = Uint8Array.from([0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
    const out = downscaleBox({ width: 2, height: 2, data }, 2);
    expect([...out.data]).toEqual([188, 188, 188, 255]);
    // Cor lisa continua a mesma.
    const flat = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < flat.length; i += 4) flat.set([40, 120, 200, 255], i);
    expect([...downscaleBox({ width: 8, height: 8, data: flat }, 8).data]).toEqual([40, 120, 200, 255]);
  });

  it('o print de 1344×672 vira a miniatura de 168×84 sem recorte', () => {
    const out = downscaleBox(synthetic(1344, 672, 3), 8);
    expect([out.width, out.height]).toEqual([THUMB_SIZE.width, THUMB_SIZE.height]);
    expect(() => downscaleBox(synthetic(10, 8, 1), 8)).toThrow(/divide/);
  });
});

describe('paleta por corte mediano', () => {
  it('poucas cores distintas: a paleta é exatamente elas', () => {
    const samples = Uint8Array.from([10, 20, 30, 10, 20, 30, 200, 0, 0, 0, 0, 250]);
    const p = buildPalette(samples, 8);
    expect(p.length).toBe(9);
    const colors = [0, 3, 6].map((i) => [p[i], p[i + 1], p[i + 2]]);
    expect(colors).toContainEqual([10, 20, 30]);
    expect(colors).toContainEqual([200, 0, 0]);
    expect(colors).toContainEqual([0, 0, 250]);
  });

  it('respeita o teto de cores, é determinística e quantiza bem um degradê', () => {
    const img = synthetic(168, 84, 5);
    const samples = new Uint8Array(168 * 84 * 3);
    for (let i = 0; i < 168 * 84; i++) samples.set(img.data.subarray(i * 4, i * 4 + 3), i * 3);
    const a = buildPalette(samples, 127);
    expect(a.length / 3).toBeLessThanOrEqual(127);
    expect([...buildPalette(samples, 127)]).toEqual([...a]);
  });

  it('a página quantizada: índice 0 transparente, no máximo 128 cores, PSNR alto', () => {
    const page: RgbaImage = {
      width: THUMBS_PAGE.width,
      height: THUMBS_PAGE.height,
      data: new Uint8Array(THUMBS_PAGE.width * THUMBS_PAGE.height * 4),
    };
    blitWithBleed(page, synthetic(168, 84, 7), 2, 0, 1);
    const built = quantizePage(page);
    expect(built.colors).toBeLessThanOrEqual(PAGE_COLORS);
    expect(built.psnrDb).toBeGreaterThan(30);
    const back = decodePng(built.png);
    expect(back.data[3]).toBe(0); // canto vazio: transparente
    expect(back.data[(0 * THUMBS_PAGE.width + 2) * 4 + 3]).toBe(255);
    // O que o jogo decodifica é a prévia da folha (a transparente é a cor 0, preta).
    expect([...back.data]).toEqual([...built.preview.data]);
  });

  it('a folga da corrida: PNG menor, a imagem quase igual', () => {
    const page: RgbaImage = {
      width: THUMBS_PAGE.width,
      height: THUMBS_PAGE.height,
      data: new Uint8Array(THUMBS_PAGE.width * THUMBS_PAGE.height * 4),
    };
    // Ruído fino de textura (o que pesa nas miniaturas): dois tons que se alternam com sorteio.
    const rng = createRng(9);
    const noisy = synthetic(168, 84, 11);
    for (let i = 0; i < noisy.data.length; i += 4) {
      const d = rng.next() < 0.5 ? 4 : -4;
      for (let c = 0; c < 3; c++) noisy.data[i + c] = Math.max(0, Math.min(255, noisy.data[i + c]! + d));
    }
    blitWithBleed(page, noisy, 2, 0, 1);
    const exact = quantizePage(page, PAGE_COLORS, 0);
    const runs = quantizePage(page, PAGE_COLORS, RUN_SLACK);
    expect(runs.png.length).toBeLessThan(exact.png.length);
    expect(runs.psnrDb).toBeGreaterThan(exact.psnrDb - 4);
  }, 60_000);
});

describe('empacotamento', () => {
  it('3×3 lugares na página 512×256, com 2 px entre eles', () => {
    const rects = Array.from({ length: 9 }, (_, i) => slotOrigin(i));
    for (const r of rects) {
      expect(r.x + THUMB_SIZE.width).toBeLessThanOrEqual(THUMBS_PAGE.width);
      expect(r.y + THUMB_SIZE.height).toBeLessThanOrEqual(THUMBS_PAGE.height);
    }
    expect(rects.map((r) => r.x).slice(0, 3)).toEqual([2, 172, 342]);
    expect(rects.filter((_, i) => i % 3 === 0).map((r) => r.y)).toEqual([0, 86, 172]);
    // Os 6 ícones cabem na célula.
    expect(iconOrigin(8, 5).x + 16).toBeLessThanOrEqual(slotOrigin(8).x + THUMB_SIZE.width);
  });

  it('a borda é esticada 1 px para fora (o filtro linear não pega a vizinha)', () => {
    const dst: RgbaImage = { width: 6, height: 4, data: new Uint8Array(6 * 4 * 4) };
    const src: RgbaImage = {
      width: 2,
      height: 2,
      data: Uint8Array.from([1, 1, 1, 255, 2, 2, 2, 255, 3, 3, 3, 255, 4, 4, 4, 255]),
    };
    blitWithBleed(dst, src, 2, 1, 1);
    const at = (x: number, y: number): number => dst.data[(y * 6 + x) * 4]!;
    expect([at(1, 0), at(2, 0), at(3, 0), at(4, 0)]).toEqual([1, 1, 2, 2]);
    expect([at(1, 3), at(4, 3), at(0, 1), at(5, 1)]).toEqual([3, 4, 0, 0]);
  });

  it('monta páginas e o manifesto thumbs@1 válido, com os ícones e os hashes dos mapas', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `map:m${i}`);
    const images = new Map(ids.map((id, i) => [id, synthetic(168, 84, i + 1)] as const));
    const captures: Record<string, CaptureRecord> = {
      'map:m0': { map: 'm0', mapHash: 'aaaaaaaaaaaaaaaa', shotHash: 'bbbbbbbbbbbbbbbb' },
    };
    const r = runThumbgen({
      pages: [ids.slice(0, 9), [ids[9]!, 'icons']],
      iconsCell: 'icons',
      icons: THUMB_ICON_IDS.map((id) => ({ id: `icon:${id}`, pixel: (x: number, y: number) => iconPixel(id, x, y) })),
      images,
      captures,
      shots: ids,
      pathOf: (i) => `ui/miniaturas-${i}.png`,
    });
    expect(r.errors).toEqual([]);
    expect(r.pages).toHaveLength(2);
    const m = parseThumbsManifest(JSON.parse(JSON.stringify(r.manifest)));
    expect(m.entries).toHaveLength(10 + THUMB_ICON_IDS.length);
    expect(r.manifest.maps).toEqual({ m0: 'aaaaaaaaaaaaaaaa' });
    const icon = m.entries.find((e) => e.id === 'icon:party')!;
    expect([icon.page, icon.w, icon.h]).toEqual([1, 16, 16]);
    // A miniatura no lugar dela sai igual depois da paleta (a menos da quantização).
    const page0 = decodePng(r.pages[0]!.png);
    const e4 = m.entries.find((e) => e.id === 'map:m4')!;
    const src = images.get('map:m4')!;
    const o = ((e4.y + 10) * THUMBS_PAGE.width + e4.x + 10) * 4;
    const s = (10 * 168 + 10) * 4;
    expect(Math.abs(page0.data[o]! - src.data[s]!)).toBeLessThan(24);
    // Determinístico.
    const again = runThumbgen({
      pages: [ids.slice(0, 9), [ids[9]!, 'icons']],
      iconsCell: 'icons',
      icons: [],
      images,
      captures,
      shots: ids,
      pathOf: (i) => `ui/miniaturas-${i}.png`,
    });
    expect([...again.pages[0]!.png]).toEqual([...r.pages[0]!.png]);
  }, 60_000);

  it('acusa falta de captura, lugar sem tomada, tomada sem lugar e página cheia demais', () => {
    const r = runThumbgen({
      pages: [['map:a', 'map:x']],
      iconsCell: 'icons',
      icons: [],
      images: new Map(),
      captures: {},
      shots: ['map:a', 'map:b'],
      pathOf: (i) => `ui/miniaturas-${i}.png`,
    });
    expect(r.errors.join('\n')).toMatch(/map:a: falta a captura/);
    expect(r.errors.join('\n')).toMatch(/map:x: na página 0 mas sem tomada/);
    expect(r.errors.join('\n')).toMatch(/map:b: tomada sem lugar/);
  });

  it('as montadas: o mosaico 2×2 com o ícone e o "?" âmbar sobre 3×2 escurecidos', () => {
    const red = solid(200, 40, 40);
    const blue = solid(40, 40, 200);
    const icon = renderIcon(16, (x, y) => iconPixel('create', x, y));
    const mosaic = mosaicThumb([red, blue, blue, red], icon);
    // Canto de cima à esquerda é do 1º, de cima à direita do 2º; o meio é o ícone (branco ou contorno).
    expect(px(mosaic, 5, 5)).toEqual([200, 40, 40]);
    expect(px(mosaic, 160, 5)).toEqual([40, 40, 200]);
    let white = 0;
    for (let y = 18; y < 66; y++) for (let x = 60; x < 108; x++) if (px(mosaic, x, y).join() === '255,255,255') white++;
    expect(white).toBeGreaterThan(100);
    const glyph = ['##', '##'];
    const surprise = surpriseThumb([red, blue, red, blue, red, blue], glyph, 6);
    // O fundo escurece; o meio do "?" é âmbar.
    expect(px(surprise, 3, 3)[0]!).toBeLessThan(120);
    expect(px(surprise, 84, 43)).toEqual([...SURPRISE_COLORS.amber]);
    expect(() => mosaicThumb([red], icon)).toThrow(/4/);
    // Pelo runThumbgen: a montada entra sem tomada própria e acusa a fonte que falta.
    const r = runThumbgen({
      pages: [['map:a', 'mode:custom', 'mode:surprise']],
      iconsCell: 'icons',
      icons: [],
      images: new Map([['map:a', red]]),
      captures: {},
      shots: ['map:a'],
      pathOf: (i) => `ui/miniaturas-${i}.png`,
      composites: [
        { id: 'mode:custom', kind: 'mosaic', sources: ['map:a', 'map:a', 'map:a', 'map:a'] },
        { id: 'mode:surprise', kind: 'surprise', sources: ['map:a', 'map:b', 'map:a', 'map:a', 'map:a', 'map:a'] },
      ],
      glyph,
    });
    expect(r.errors).toEqual([
      'mode:surprise: faltam as capturas de map:b',
      'mode:surprise: falta a captura (rode "node scripts/miniaturas.ts mode:surprise")',
    ]);
  });
});

function solid(r: number, g: number, b: number): RgbaImage {
  const data = new Uint8Array(THUMB_SIZE.width * THUMB_SIZE.height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([r, g, b, 255], i);
  return { width: THUMB_SIZE.width, height: THUMB_SIZE.height, data };
}

function px(img: RgbaImage, x: number, y: number): number[] {
  const o = (y * img.width + x) * 4;
  return [...img.data.subarray(o, o + 3)];
}

describe('ícones e miniaturas velhas', () => {
  it('os 6 ícones têm desenho, contorno escuro e fundo transparente', () => {
    for (const id of THUMB_ICON_IDS) {
      const img = renderIcon(16, (x, y) => iconPixel(id, x, y));
      let body = 0;
      let outline = 0;
      for (let i = 0; i < 256; i++) {
        if (img.data[i * 4 + 3] === 0) continue;
        if (img.data[i * 4] === 255) body++;
        else if (img.data[i * 4]! < 40) outline++;
      }
      expect(body, id).toBeGreaterThan(20);
      expect(outline, id).toBeGreaterThan(20);
      expect(img.data[3], `${id}: canto`).toBe(0);
    }
    expect(
      enlarge(
        renderIcon(16, () => 2),
        2,
      ).width,
    ).toBe(32);
  });

  it('avisa quando o mapa ou a tomada mudou depois do print', () => {
    const captures: Record<string, CaptureRecord> = {
      'map:a': { map: 'a', mapHash: '1111111111111111', shotHash: '2222222222222222' },
      'map:b': { map: 'b', mapHash: '3333333333333333', shotHash: '4444444444444444' },
      'mode:c': { map: 'a', mapHash: '1111111111111111', shotHash: '5555555555555555' },
      'dest:d': { map: 'a', mapHash: '1111111111111111', shotHash: '6666666666666666' },
    };
    const maps: Record<string, string> = { a: '1111111111111111', b: '9999999999999999' };
    const shots: Record<string, string> = { 'map:a': '2222222222222222', 'map:b': '4444444444444444', 'mode:c': '0' };
    const out = staleThumbs(
      captures,
      (m) => maps[m] ?? null,
      (id) => shots[id] ?? null,
    );
    expect(out).toEqual([
      'dest:d: a tomada saiu do manifesto (apague a imagem e a trava)',
      'map:b: o mapa b mudou depois do print',
      'mode:c: a tomada mudou no manifesto depois do print',
    ]);
  });
});
