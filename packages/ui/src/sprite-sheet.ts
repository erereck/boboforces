import type { UiAtlasImage } from './font.ts';
import type { UiSprite, UiSprites } from './sprites.ts';

/**
 * M13 (frente A): a montagem do registro de sprites e do atlas com as páginas (`sprites.ts` desenha). Módulo à parte
 * de propósito: só o carregador das miniaturas usa, e ele mora no pedaço das telas de edição, fora do chunk do menu da
 * web (o menu leva só o desenho).
 */

/** A folha de sprites (o `ThumbsManifest` do `format` serve direto: tipagem estrutural, sem dependência). */
export interface UiSpriteSheet {
  readonly pages: readonly { readonly width: number; readonly height: number }[];
  readonly entries: readonly {
    readonly id: string;
    readonly page: number;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  }[];
}

/** Monta o registro. `missingPages`: páginas que não chegaram (os sprites delas ficam de fora e caem na chapa). */
export function createUiSprites(sheet: UiSpriteSheet, missingPages?: ReadonlySet<number>): UiSprites {
  const sprites = new Map<string, UiSprite>();
  for (const { id, page, x, y, w, h } of sheet.entries) {
    const p = sheet.pages[page];
    if (!p || missingPages?.has(page)) continue;
    sprites.set(id, { page, u0: x / p.width, v0: y / p.height, u1: (x + w) / p.width, v1: (y + h) / p.height, w, h });
  }
  return sprites;
}

/**
 * Junta páginas de sprite (RGBA8 do tamanho de uma camada) depois das camadas das fontes: as camadas de fonte ficam,
 * as páginas que o atlas já tinha saem. `null` vira uma página vazia (o índice das outras não muda).
 */
export function withSpritePages(atlas: UiAtlasImage, pages: readonly (Uint8Array | null)[]): UiAtlasImage {
  const layer = atlas.width * atlas.height * 4;
  const base = atlas.spriteBase;
  const pixels = new Uint8Array((base + pages.length) * layer);
  pixels.set(atlas.pixels.subarray(0, base * layer));
  pages.forEach((page, i) => {
    if (page && page.length !== layer) throw new Error(`sprites: página ${i} não tem ${atlas.width}×${atlas.height}`);
    if (page) pixels.set(page, (base + i) * layer);
  });
  return {
    width: atlas.width,
    height: atlas.height,
    layers: base + pages.length,
    pixels,
    msdfRanges: atlas.msdfRanges.slice(0, base).concat(pages.map(() => 0)),
    spriteBase: base,
  };
}
