import { describe, expect, it } from 'vitest';
import { parseThumbsManifest, THUMB_SIZE, THUMBS_FORMAT, THUMBS_PAGE } from './thumbs.ts';

const page = (path: string) => ({ path, width: THUMBS_PAGE.width, height: THUMBS_PAGE.height });
const entry = (id: string, p = 0, x = 0, y = 0, w: number = THUMB_SIZE.width, h: number = THUMB_SIZE.height) => ({
  id,
  page: p,
  x,
  y,
  w,
  h,
});

function manifest(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'boboforces/thumbs@1',
    pages: [page('ui/miniaturas-0.png'), page('ui/miniaturas-1.png')],
    entries: [entry('mode:times'), entry('map:construto', 1, 170, 86), entry('icon:festa', 1, 0, 0, 16, 16)],
    ...over,
  };
}

describe('thumbs@1 (M13, frente A)', () => {
  it('lê páginas e entradas e ignora campos desconhecidos', () => {
    const m = parseThumbsManifest({
      ...manifest(),
      extra: 1,
      entries: [{ ...entry('map:construto', 1, 170, 86), mapHash: 'abc' }],
    });
    expect(m.format).toBe(THUMBS_FORMAT);
    expect(m.pages).toEqual([page('ui/miniaturas-0.png'), page('ui/miniaturas-1.png')]);
    expect(m.entries).toEqual([entry('map:construto', 1, 170, 86)]);
    expect(parseThumbsManifest(manifest()).entries.map((e) => e.id)).toEqual([
      'mode:times',
      'map:construto',
      'icon:festa',
    ]);
  });

  it('aceita os ids de conteúdo como são (camelCase e ponto: mode:gunGame, mode:warfare.tdm)', () => {
    const ids = ['mode:gunGame', 'mode:zombiesFortress', 'mode:royaleGrande', 'mode:warfare.tdm', 'map:paint-hall'];
    const dropped: string[] = [];
    const m = parseThumbsManifest(
      manifest({ entries: ids.map((id, i) => entry(id, 0, (i % 3) * 170, Math.floor(i / 3) * 86)) }),
      (r) => dropped.push(r),
    );
    expect(m.entries.map((e) => e.id)).toEqual(ids);
    expect(dropped).toEqual([]);
  });

  it('formato e páginas quebrados lançam', () => {
    const bad = (over: Record<string, unknown>) => () => parseThumbsManifest(manifest(over));
    expect(() => parseThumbsManifest(null)).toThrow(/formato undefined/);
    expect(bad({ format: 'boboforces/loop@1' })).toThrow(/formato/);
    expect(bad({ format: 'boboforces/thumbs@2' })).toThrow(/thumbs@2/);
    expect(bad({ pages: [] })).toThrow(/pages/);
    expect(bad({ entries: {} })).toThrow(/entries/);
    expect(bad({ pages: [{ path: 'ui/a.png', width: 256, height: 256 }] })).toThrow(/página ui\/a\.png/);
    expect(bad({ pages: [page('../fora.png')] })).toThrow(/página/);
    expect(bad({ pages: [page('/ui/a.png')] })).toThrow(/página/);
    expect(bad({ pages: [page('ui/a.jpg')] })).toThrow(/página/);
    expect(bad({ pages: [null] })).toThrow(/página/);
  });

  it('entrada quebrada é descartada com o motivo, sem derrubar as outras', () => {
    const dropped: string[] = [];
    const m = parseThumbsManifest(
      manifest({
        entries: [
          entry('Modo Times'),
          entry('mode:gunGame'),
          entry('mode:gunGame', 1),
          entry('mode:a', 2),
          // O retângulo tem de caber na página, em px inteiros.
          entry('mode:b', 0, 400, 0),
          entry('mode:c', 0, 0, 200),
          entry('mode:d', 0, 0.5, 0),
          null,
          entry('map:construto', 1, 170, 86),
        ],
      }),
      (r) => dropped.push(r),
    );
    expect(m.entries).toEqual([entry('mode:gunGame'), entry('map:construto', 1, 170, 86)]);
    expect(dropped).toEqual([
      'entrada Modo Times descartada',
      'entrada mode:gunGame descartada',
      'entrada mode:a descartada',
      'entrada mode:b descartada',
      'entrada mode:c descartada',
      'entrada mode:d descartada',
      'entrada undefined descartada',
    ]);
    // Sem quem ouça, descarta calado.
    expect(parseThumbsManifest(manifest({ entries: [null] })).entries).toEqual([]);
  });
});
