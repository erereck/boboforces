// thumbgen: monta as páginas 512×256 (3×3 lugares de 168×84, com 2 px de folga esticada entre eles), quantiza cada uma
// na sua paleta e escreve o manifesto `thumbs@1`. Puro (sem disco): o `index.ts` lê e grava.
import {
  encodeIndexedPng,
  THUMB_ICON_SIZE,
  THUMB_SIZE,
  THUMBS_FORMAT,
  THUMBS_PAGE,
  type RgbaImage,
  type ThumbsEntry,
  type ThumbsManifest,
} from '@boboforces/format';
import { blitWithBleed, buildPalette, nearestColor, psnr } from './image.ts';

/** Colunas e linhas de lugares por página. */
export const PAGE_COLS = 3;
export const PAGE_ROWS = 3;
export const PAGE_SLOTS = PAGE_COLS * PAGE_ROWS;
/** Cores por página (a transparente conta: 127 + 1). Medido no batedor: 128 cores = ~4,3 KB por miniatura. */
export const PAGE_COLORS = 128;

/**
 * Canto de cima à esquerda do lugar `slot` (0..8, na ordem de leitura). Na horizontal sobram 8 px: 2 px nas bordas e
 * entre os lugares (x = 2, 172, 342). Na vertical sobram 4: 2 px entre os lugares e nada nas bordas (y = 0, 86, 172),
 * onde o atlas da UI prende a coordenada (CLAMP_TO_EDGE).
 */
export function slotOrigin(slot: number): { readonly x: number; readonly y: number } {
  const col = slot % PAGE_COLS;
  const row = Math.floor(slot / PAGE_COLS);
  return { x: 2 + col * (THUMB_SIZE.width + 2), y: row * (THUMB_SIZE.height + 2) };
}

/** Os ícones na célula deles: lado a lado, com 2 px entre eles (o fundo é transparente). */
export function iconOrigin(slot: number, index: number): { readonly x: number; readonly y: number } {
  const o = slotOrigin(slot);
  return { x: o.x + 1 + index * (THUMB_ICON_SIZE + 2), y: o.y + 1 };
}

/** Um lugar da página: uma miniatura com o id dela, ou a célula dos ícones. */
export type PageItem =
  | { readonly kind: 'thumb'; readonly id: string; readonly image: RgbaImage }
  | { readonly kind: 'icons'; readonly icons: readonly { readonly id: string; readonly image: RgbaImage }[] };

export interface BuiltPage {
  /** O PNG de paleta. */
  readonly png: Uint8Array;
  /** A página como o jogo vai ver (depois da paleta), para a folha de contato. */
  readonly preview: RgbaImage;
  readonly colors: number;
  /** PSNR da página quantizada contra a original (dB). */
  readonly psnrDb: number;
}

/**
 * O `thumbs@1` que o thumbgen grava: o do jogo mais `maps`, o hash do `.bfmap` de cada mapa no momento da captura
 * (campo a mais: o validador do jogo ignora; o `--check` usa para achar miniatura velha).
 */
export interface ThumbgenManifest extends ThumbsManifest {
  readonly maps?: Readonly<Record<string, string>>;
}

export interface BuiltThumbs {
  readonly pages: readonly BuiltPage[];
  readonly manifest: ThumbgenManifest;
}

/**
 * Monta as páginas. `pages[i]` são os lugares da página `i` (até 9); `pathOf(i)` é o caminho lógico do PNG dela; `maps`
 * vai no manifesto (o hash de cada mapa no momento da captura).
 */
export function buildThumbPages(
  pages: readonly (readonly PageItem[])[],
  pathOf: (page: number) => string,
  maps: Readonly<Record<string, string>> = {},
  quantize: { readonly colors?: number; readonly slack?: number } = {},
): BuiltThumbs {
  const entries: ThumbsEntry[] = [];
  const built: BuiltPage[] = [];
  pages.forEach((items, p) => {
    if (items.length > PAGE_SLOTS)
      throw new Error(`thumbgen: página ${p} com ${items.length} lugares (teto ${PAGE_SLOTS})`);
    const page: RgbaImage = {
      width: THUMBS_PAGE.width,
      height: THUMBS_PAGE.height,
      data: new Uint8Array(THUMBS_PAGE.width * THUMBS_PAGE.height * 4),
    };
    items.forEach((item, slot) => {
      const o = slotOrigin(slot);
      if (item.kind === 'thumb') {
        if (item.image.width !== THUMB_SIZE.width || item.image.height !== THUMB_SIZE.height) {
          throw new Error(
            `thumbgen: ${item.id} tem ${item.image.width}×${item.image.height} (esperado ${THUMB_SIZE.width}×${THUMB_SIZE.height})`,
          );
        }
        blitWithBleed(page, item.image, o.x, o.y, 1);
        entries.push({ id: item.id, page: p, x: o.x, y: o.y, w: THUMB_SIZE.width, h: THUMB_SIZE.height });
        return;
      }
      if (item.icons.length * (THUMB_ICON_SIZE + 2) > THUMB_SIZE.width)
        throw new Error('thumbgen: ícones demais para a célula');
      item.icons.forEach((icon, i) => {
        const at = iconOrigin(slot, i);
        // Sem esticar: a volta do ícone já é transparente.
        blitWithBleed(page, icon.image, at.x, at.y, 0);
        entries.push({ id: icon.id, page: p, x: at.x, y: at.y, w: icon.image.width, h: icon.image.height });
      });
    });
    built.push(quantizePage(page, quantize.colors ?? PAGE_COLORS, quantize.slack ?? RUN_SLACK));
  });
  const manifest: ThumbgenManifest = {
    format: THUMBS_FORMAT,
    pages: built.map((_, i) => ({ path: pathOf(i), width: THUMBS_PAGE.width, height: THUMBS_PAGE.height })),
    entries,
    ...(Object.keys(maps).length > 0 ? { maps: sortedRecord(maps) } : {}),
  };
  return { pages: built, manifest };
}

function sortedRecord(r: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(r).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/**
 * Folga da "corrida" na quantização (distância pesada pelo olho, `2·dR² + 4·dG² + 3·dB²`): se a cor do vizinho da
 * esquerda (ou de cima) está a até isso a mais que a melhor cor da paleta, o pixel repete o índice dele. As corridas
 * de índice iguais o deflate comprime muito melhor (o ruído das texturas a 168×84 é o que pesa); 9·9² ≈ um passo de 9
 * em cada canal, abaixo do que se vê na miniatura. Medido nas 36 miniaturas (29/11/2026, 128 cores): sem folga
 * 186 KB; folga 7, 168 KB (PSNR ~34,5 dB); folga 9, 153 KB (~33 dB); 112 cores e folga 10, 143 KB (~32 dB).
 */
export const RUN_SLACK = 9 * 9 * 9;

/**
 * A página na paleta: o índice 0 é o transparente (as folgas e a volta dos ícones); os outros 127 saem do corte
 * mediano dos pixels opacos. Sem pontilhado (pixel-art, e o deflate agradece); com a folga da corrida (`RUN_SLACK`).
 */
export function quantizePage(page: RgbaImage, colorCount = PAGE_COLORS, slack = RUN_SLACK): BuiltPage {
  const n = page.width * page.height;
  let opaque = 0;
  for (let i = 0; i < n; i++) if (page.data[i * 4 + 3]! >= 128) opaque++;
  const samples = new Uint8Array(opaque * 3);
  for (let i = 0, j = 0; i < n; i++) {
    if (page.data[i * 4 + 3]! < 128) continue;
    samples[j++] = page.data[i * 4]!;
    samples[j++] = page.data[i * 4 + 1]!;
    samples[j++] = page.data[i * 4 + 2]!;
  }
  const colors = buildPalette(samples, colorCount - 1);
  const palette = new Uint8Array(colors.length + 3);
  palette.set(colors, 3);
  const indices = new Uint8Array(n);
  const preview = new Uint8Array(n * 4);
  const cache = new Map<number, number>();
  const err = (c: number, r: number, g: number, b: number): number => {
    const dr = palette[c * 3]! - r;
    const dg = palette[c * 3 + 1]! - g;
    const db = palette[c * 3 + 2]! - b;
    return 2 * dr * dr + 4 * dg * dg + 3 * db * db;
  };
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (page.data[o + 3]! < 128) continue;
    const r = page.data[o]!;
    const g = page.data[o + 1]!;
    const b = page.data[o + 2]!;
    const key = (r << 16) | (g << 8) | b;
    let c = cache.get(key);
    if (c === undefined) {
      c = nearestColor(palette, r, g, b, 1);
      cache.set(key, c);
    }
    // A corrida: o índice do vizinho da esquerda (ou o de cima), se ficar perto o bastante.
    const x = i % page.width;
    const best = err(c, r, g, b);
    const left = x > 0 ? indices[i - 1]! : 0;
    const up = i >= page.width ? indices[i - page.width]! : 0;
    if (left > 0 && left !== c && err(left, r, g, b) <= best + slack) c = left;
    else if (up > 0 && up !== c && err(up, r, g, b) <= best + slack) c = up;
    indices[i] = c;
    preview[o] = palette[c * 3]!;
    preview[o + 1] = palette[c * 3 + 1]!;
    preview[o + 2] = palette[c * 3 + 2]!;
    preview[o + 3] = 255;
  }
  const png = encodeIndexedPng({
    width: page.width,
    height: page.height,
    indices,
    palette,
    alpha: Uint8Array.of(0),
  });
  const previewImage = { width: page.width, height: page.height, data: preview };
  return { png, preview: previewImage, colors: palette.length / 3, psnrDb: psnr(page, previewImage) };
}
