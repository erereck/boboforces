import { afterEach, describe, expect, it } from 'vitest';
import { drawTree } from './draw.ts';
import { createDrawList, DRAW_FLOATS_PER_COMMAND, DRAW_OP, resetDrawList, type DrawList } from './draw-list.ts';
import type { UiAtlasImage } from './font.ts';
import { layoutTree } from './layout.ts';
import { createUiSprites, withSpritePages, type UiSpriteSheet } from './sprite-sheet.ts';
import { paintCategoryIcon, setUiSprites, UI_CATEGORY_ICONS, UI_THUMB, uiSprites } from './sprites.ts';
import { COLORS } from './tokens.ts';
import type { Rect, UiNode } from './tree.ts';

/** Folha SINTÉTICA: 2 páginas de 512×256; a miniatura de 168×84 e um ícone de 16×16. */
const sheet: UiSpriteSheet = {
  pages: [
    { width: 512, height: 256 },
    { width: 512, height: 256 },
  ],
  entries: [
    { id: 'mode:times', page: 0, x: 0, y: 0, w: 168, h: 84 },
    { id: 'map:construto', page: 1, x: 170, y: 86, w: 168, h: 84 },
    { id: 'icon:festa', page: 1, x: 0, y: 240, w: 16, h: 16 },
  ],
};

const viewport = { x: 0, y: 0, w: 1280, h: 720 };

function drawn(tree: UiNode): { dl: DrawList; rect: Rect } {
  const layout = layoutTree(tree, viewport, 1, {});
  const dl = createDrawList(256);
  resetDrawList(dl, viewport.w, viewport.h);
  drawTree(layout, null, dl);
  const node = layout.byId.get('s');
  return { dl, rect: (node ? layout.rects.get(node) : undefined) ?? { x: 0, y: 0, w: 0, h: 0 } };
}

function geom(dl: DrawList, i: number): number[] {
  return Array.from(dl.geom.subarray(i * DRAW_FLOATS_PER_COMMAND, (i + 1) * DRAW_FLOATS_PER_COMMAND));
}

function ops(dl: DrawList): number[] {
  return Array.from(dl.ops.subarray(0, dl.count));
}

const sprite = (sprite: string, extra: Partial<Record<string, unknown>> = {}): UiNode =>
  ({ kind: 'box', children: [{ kind: 'sprite', id: 's', sprite, x: 100, y: 50, ...extra }] }) as UiNode;

afterEach(() => setUiSprites(null));

describe('registro de sprites (M13, frente A)', () => {
  it('acha por id com página, UV e tamanho; as páginas que faltam ficam de fora', () => {
    const s = createUiSprites(sheet);
    expect(s.size).toBe(3);
    expect(s.get('map:construto')).toEqual({
      page: 1,
      u0: 170 / 512,
      v0: 86 / 256,
      u1: 338 / 512,
      v1: 170 / 256,
      w: 168,
      h: 84,
    });
    expect(s.get('mode:nada')).toBeUndefined();
    const partial = createUiSprites(sheet, new Set([1]));
    expect([...partial.keys()]).toEqual(['mode:times']);
  });

  it('junta as páginas depois das camadas das fontes (as páginas velhas saem; null vira página vazia)', () => {
    const layer = 4 * 2 * 4; // camadas de 4×2 RGBA
    const fonts: UiAtlasImage = {
      width: 4,
      height: 2,
      layers: 3,
      pixels: new Uint8Array(layer * 3).map((_, k) => 1 + Math.floor(k / layer)),
      msdfRanges: [4, 6, 0],
      spriteBase: 2,
    };
    const merged = withSpritePages(fonts, [new Uint8Array(layer).fill(9), null]);
    expect(merged.layers).toBe(4);
    expect(merged.spriteBase).toBe(2);
    expect(merged.msdfRanges).toEqual([4, 6, 0, 0]);
    expect(merged.pixels.length).toBe(layer * 4);
    expect(merged.pixels[0]).toBe(1);
    expect(merged.pixels[layer]).toBe(2);
    expect(merged.pixels[layer * 2]).toBe(9); // a página nova no lugar da velha (3)
    expect(merged.pixels[layer * 3]).toBe(0);
    expect(fonts.pixels.length).toBe(layer * 3); // o atlas de entrada não muda
    expect(() => withSpritePages(fonts, [new Uint8Array(3)])).toThrow(/página 0/);
  });
});

describe('SpriteNode no drawTree', () => {
  it('mede 168×84 (miniatura) ou 16×16 (ícone) sem tamanho; com um lado só, o outro segue a proporção', () => {
    expect(drawn(sprite('mode:times')).rect).toMatchObject({ w: UI_THUMB.width, h: UI_THUMB.height });
    expect(drawn(sprite('icon:festa')).rect).toMatchObject({ w: 16, h: 16 });
    expect(drawn(sprite('mode:times', { width: 336 })).rect).toMatchObject({ w: 336, h: 168 });
    expect(drawn(sprite('mode:times', { height: 42 })).rect).toMatchObject({ w: 84, h: 42 });
    expect(drawn(sprite('mode:times', { width: 100, height: 100 })).rect).toMatchObject({ w: 100, h: 100 });
  });

  it('sem o registro: a chapa do tamanho do nó com o losango no meio (e nada de sprite)', () => {
    const { dl, rect } = drawn(sprite('mode:times', { width: 336 }));
    expect(ops(dl).includes(DRAW_OP.sprite)).toBe(false);
    expect(geom(dl, 0).slice(0, 4)).toEqual([rect.x, rect.y, rect.w, rect.h]);
    expect(dl.colors[0]).toBe(COLORS.chapa);
    // O losango: retângulos dentro do quadrado central de 40% do menor lado.
    const side = Math.round(rect.h * 0.4);
    for (let i = 1; i < dl.count; i++) {
      const [x, y, w, h] = geom(dl, i) as [number, number, number, number];
      expect(dl.colors[i]).toBe(COLORS.linhaForte);
      expect(x).toBeGreaterThanOrEqual(rect.x + (rect.w - side) / 2 - 1);
      expect(x + w).toBeLessThanOrEqual(rect.x + (rect.w + side) / 2 + 1);
      expect(y).toBeGreaterThanOrEqual(rect.y + (rect.h - side) / 2 - 1);
      expect(y + h).toBeLessThanOrEqual(rect.y + (rect.h + side) / 2 + 1);
    }
    expect(dl.count).toBeGreaterThan(1);
  });

  it('com o registro: um sprite com a página e os UV da entrada, na cor da tinta', () => {
    setUiSprites(createUiSprites(sheet));
    expect(uiSprites()).not.toBeNull();
    const { dl, rect } = drawn(sprite('map:construto', { width: 336, color: 0xff0000ff }));
    expect(ops(dl)).toEqual([DRAW_OP.sprite]);
    expect(geom(dl, 0)).toEqual(
      [rect.x, rect.y, 336, 168, 170 / 512, 86 / 256, 338 / 512, 170 / 256].map((v) => Math.fround(v)),
    );
    expect(dl.textures[0]).toBe(1);
    expect(dl.colors[0]).toBe(0xff0000ff);
  });

  it('retângulo de outra proporção: a miniatura cobre e corta o excesso no centro (sem distorcer)', () => {
    setUiSprites(createUiSprites(sheet));
    // 84×84: mostra a metade central da largura (u de 42/512 a 126/512).
    const { dl } = drawn(sprite('mode:times', { width: 84, height: 84 }));
    const [, , w, h, u0, v0, u1, v1] = geom(dl, 0) as number[];
    expect([w, h]).toEqual([84, 84]);
    expect(u0).toBeCloseTo(42 / 512, 6);
    expect(u1).toBeCloseTo(126 / 512, 6);
    expect([v0, v1]).toEqual([0, Math.fround(84 / 256)]);
  });

  it('id que falta: a chapa com o ícone da categoria no meio, em escala inteira e na cor pedida', () => {
    setUiSprites(createUiSprites(sheet));
    const { dl, rect } = drawn(sprite('mode:nada', { width: 336, fallback: 'icon:festa', fallbackColor: 0x00ff00ff }));
    expect(ops(dl)).toEqual([DRAW_OP.rect, DRAW_OP.sprite]);
    expect(dl.colors[0]).toBe(COLORS.chapa);
    // 40% de 168 = 67 → o ícone de 16 a 4× = 64, centrado.
    const [x, y, w, h] = geom(dl, 1) as number[];
    expect([w, h]).toEqual([64, 64]);
    expect(x).toBe(rect.x + Math.round((336 - 64) / 2));
    expect(y).toBe(rect.y + Math.round((168 - 64) / 2));
    expect(dl.textures[1]).toBe(1);
    expect(dl.colors[1]).toBe(0x00ff00ff);
  });

  it('ícone: inteiro e centrado quando existe; o losango sem chapa quando falta', () => {
    setUiSprites(createUiSprites(sheet));
    const found = drawn(sprite('icon:festa', { width: 40 }));
    expect(ops(found.dl)).toEqual([DRAW_OP.sprite]);
    expect(geom(found.dl, 0).slice(2, 4)).toEqual([32, 32]);
    const missing = drawn(sprite('icon:nada', { width: 28 }));
    expect(ops(missing.dl).every((op) => op === DRAW_OP.rect)).toBe(true);
    expect(Array.from(missing.dl.colors.subarray(0, missing.dl.count)).includes(COLORS.chapa)).toBe(false);
  });

  it('os 6 ícones de categoria têm forma própria: no quadrado, sem sobreposição e todos diferentes', () => {
    expect(UI_CATEGORY_ICONS).toEqual([
      'icon:continue',
      'icon:classics',
      'icon:party',
      'icon:survival',
      'icon:create',
      'icon:ready',
    ]);
    const shapes = new Set<string>();
    for (const id of UI_CATEGORY_ICONS) {
      const dl = createDrawList(64);
      resetDrawList(dl, 100, 100);
      expect(paintCategoryIcon(dl, id, 10, 20, 70, 0x11223344)).toBe(true);
      const rects: number[][] = [];
      for (let i = 0; i < dl.count; i++) {
        const [x, y, w, h] = geom(dl, i) as [number, number, number, number];
        expect(dl.colors[i], id).toBe(0x11223344);
        expect(x >= 10 && y >= 20 && x + w <= 80 && y + h <= 90, id).toBe(true);
        for (const [ox, oy, ow, oh] of rects as [number, number, number, number][]) {
          expect(x < ox + ow && ox < x + w && y < oy + oh && oy < y + h, `${id}: sobreposição`).toBe(false);
        }
        rects.push([x, y, w, h]);
      }
      expect(dl.count, id).toBeGreaterThan(1);
      shapes.add(JSON.stringify(rects));
    }
    expect(shapes.size).toBe(6);
    expect(paintCategoryIcon(createDrawList(4), 'icon:nada', 0, 0, 7, 1)).toBe(false);
  });

  it('sem a página: a chapa leva a forma da categoria, e o ícone sozinho também (na tinta, se houver)', () => {
    const card = drawn(sprite('mode:gunGame', { width: 336, fallback: 'icon:party', fallbackColor: 0x00ff00ff }));
    expect(ops(card.dl).every((op) => op === DRAW_OP.rect)).toBe(true);
    expect(card.dl.colors[0]).toBe(COLORS.chapa);
    const party = createDrawList(64);
    resetDrawList(party, 1280, 720);
    paintCategoryIcon(party, 'icon:party', 0, 0, 7, 1);
    expect(card.dl.count).toBe(1 + party.count);
    for (let i = 1; i < card.dl.count; i++) expect(card.dl.colors[i]).toBe(0x00ff00ff);

    const header = drawn(sprite('icon:classics', { width: 28, color: 0xabcdefff }));
    expect(header.dl.colors[0]).toBe(0xabcdefff);
    expect(Array.from(header.dl.colors.subarray(0, header.dl.count)).includes(COLORS.chapa)).toBe(false);
    const plain = drawn(sprite('icon:classics', { width: 28 }));
    expect(plain.dl.colors[0]).toBe(COLORS.textoBaixo);

    // Com a página, a imagem vence a forma.
    setUiSprites(createUiSprites({ ...sheet, entries: [{ id: 'icon:classics', page: 0, x: 0, y: 0, w: 16, h: 16 }] }));
    expect(ops(drawn(sprite('icon:classics', { width: 28 })).dl)).toEqual([DRAW_OP.sprite]);
  });

  it('dentro de uma coluna com rolagem, o sprite (e a chapa) saem entre o clipPush e o clipPop', () => {
    const tree: UiNode = {
      kind: 'column',
      id: 'lista',
      scroll: true,
      height: 120,
      children: [
        { kind: 'button', id: 'a', action: 'a', text: { literal: 'A' } },
        { kind: 'sprite', id: 's', sprite: 'mode:times' },
        { kind: 'button', id: 'b', action: 'b', text: { literal: 'B' } },
      ],
    };
    for (const registry of [null, createUiSprites(sheet)]) {
      setUiSprites(registry);
      const { dl } = drawn(tree);
      const list = ops(dl);
      const push = list.indexOf(DRAW_OP.clipPush);
      const pop = list.lastIndexOf(DRAW_OP.clipPop);
      const target = registry ? DRAW_OP.sprite : DRAW_OP.rect;
      const at = list.findIndex((op, i) => op === target && dl.colors[i] === (registry ? 0xffffffff : COLORS.chapa));
      expect(push).toBeGreaterThanOrEqual(0);
      expect(at).toBeGreaterThan(push);
      expect(at).toBeLessThan(pop);
    }
  });
});
