import { pushRect, pushSprite, type DrawList } from './draw-list.ts';
import { ICON_SHAPE, paintIcon } from './paint.ts';
import { COLORS } from './tokens.ts';

/**
 * M13 (frente A, ARCHITECTURE §24.1): os sprites da UI (as miniaturas dos modos, mapas e destinos e os ícones das
 * categorias). O `tools/thumbgen` grava as páginas (512×256, o tamanho de uma camada do atlas da UI) e o manifesto
 * `boboforces/thumbs@1` (`format/src/thumbs.ts`); o `game` carrega depois do menu, junta as páginas às camadas das
 * fontes (`withSpritePages`, em `sprite-sheet.ts`, fora do chunk do menu) e liga o registro (`setUiSprites`). O
 * `drawTree` desenha o `SpriteNode` por aqui; sem o registro (a página não chegou, ou o id não existe), a chapa com o
 * ícone da categoria no mesmo retângulo. Os 6 ícones de categoria também existem como formas de retângulos
 * (`paintCategoryIcon`, no chunk do menu): valem enquanto a página não chega, na chapa e no cabeçalho das fileiras.
 *
 * O registro é um só para o jogo inteiro (como o atlas é um só por renderer): o menu, a cena e o loading desenham pelo
 * mesmo, sem passar nada pelas telas. Consultas sem alocação.
 */

/** Tamanho padrão do `SpriteNode` em px de referência: a miniatura a 1× (2:1) e o ícone. */
export const UI_THUMB = { width: 168, height: 84 } as const;
export const UI_ICON = 16;
/** Os ids de ícone (`icon:<categoria>`): desenhados inteiros, sem chapa. */
export const UI_ICON_PREFIX = 'icon:';

/** Fração do menor lado da chapa ocupada pelo ícone do meio. */
const FALLBACK_ICON_FRACTION = 0.4;
const WHITE = 0xffffffff;

/**
 * Os ícones das categorias do hub em "pixel" de 7×7 (a linguagem do `paintIcon`), como faixas [linha, linhas, coluna,
 * colunas], sem sobreposição (a cor com alfa não dobra): Continuar ▶, Clássicos a mira, Festa a estrela, Sobrevivência
 * o escudo, Criar e treinar o ✚, Prontos o raio.
 */
const CATEGORY_SPANS: ReadonlyMap<string, readonly number[]> = new Map([
  ['icon:continue', [0, 7, 0, 2, 1, 5, 2, 2, 2, 3, 4, 2, 3, 1, 6, 1]],
  ['icon:classics', [0, 2, 3, 1, 5, 2, 3, 1, 3, 1, 0, 2, 3, 1, 5, 2, 3, 1, 3, 1]],
  [
    'icon:party',
    [0, 1, 3, 1, 1, 1, 2, 3, 2, 1, 0, 7, 3, 1, 1, 5, 4, 1, 2, 3, 5, 1, 1, 2, 5, 1, 4, 2, 6, 1, 0, 2, 6, 1, 5, 2],
  ],
  ['icon:survival', [0, 4, 0, 7, 4, 1, 1, 5, 5, 1, 2, 3, 6, 1, 3, 1]],
  ['icon:create', [0, 7, 2, 3, 2, 3, 0, 2, 2, 3, 5, 2]],
  ['icon:ready', [0, 1, 3, 3, 1, 1, 2, 3, 2, 1, 1, 6, 3, 1, 3, 3, 4, 1, 2, 3, 5, 1, 2, 2, 6, 1, 1, 2]],
]);

/** Os ids dos ícones de categoria que têm forma própria (`paintCategoryIcon`). */
export const UI_CATEGORY_ICONS: readonly string[] = [...CATEGORY_SPANS.keys()];

/**
 * O ícone de categoria `id` (`icon:continue|classics|party|survival|create|ready`) em formas, num quadrado de lado
 * `size` com canto em (x, y), bordas no pixel. `false` se o id não tem forma. Sem alocação.
 */
export function paintCategoryIcon(
  out: DrawList,
  id: string,
  x: number,
  y: number,
  size: number,
  color: number,
): boolean {
  const spans = CATEGORY_SPANS.get(id);
  if (!spans) return false;
  const u = size / 7;
  for (let i = 0; i < spans.length; i += 4) {
    const y0 = Math.round(y + spans[i]! * u);
    const x0 = Math.round(x + spans[i + 2]! * u);
    const y1 = Math.round(y + (spans[i]! + spans[i + 1]!) * u);
    const x1 = Math.round(x + (spans[i + 2]! + spans[i + 3]!) * u);
    if (x1 > x0 && y1 > y0) pushRect(out, x0, y0, x1 - x0, y1 - y0, color);
  }
  return true;
}

/** Um sprite pronto: a página (`DrawList.textures`; o render soma o `spriteBase`), os UV e o tamanho em px. */
export interface UiSprite {
  readonly page: number;
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly w: number;
  readonly h: number;
}

/** O registro: id → sprite (`createUiSprites`, em `sprite-sheet.ts`). */
export type UiSprites = ReadonlyMap<string, UiSprite>;

let active: UiSprites | null = null;

/** Liga (ou desliga, `null`) o registro: o `game` chama junto com o `setUiAtlas` do atlas com as páginas. */
export function setUiSprites(sprites: UiSprites | null): void {
  active = sprites;
}

export function uiSprites(): UiSprites | null {
  return active;
}

/**
 * Sprite no retângulo inteiro [x0, x1) × [y0, y1). `fit` 0: cobre o retângulo cortando o excesso no centro (a
 * miniatura nunca distorce); > 0: inteiro e centrado, com o lado maior até `fit` px, em escala inteira quando cabe
 * (o ícone de pixel-art).
 */
function pushEntry(
  out: DrawList,
  s: UiSprite,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  tint: number,
  fit: number,
): void {
  let { u0, v0, u1, v1 } = s;
  let rw = x1 - x0;
  let rh = y1 - y0;
  if (fit > 0) {
    let k = Math.min(Math.min(rw, fit) / s.w, Math.min(rh, fit) / s.h);
    if (k >= 1) k = Math.floor(k);
    const dw = Math.round(s.w * k);
    const dh = Math.round(s.h * k);
    x0 += Math.round((rw - dw) / 2);
    y0 += Math.round((rh - dh) / 2);
    rw = dw;
    rh = dh;
  } else if (rw * s.h > rh * s.w) {
    // Retângulo mais largo que a miniatura: corta em cima e embaixo.
    const cut = ((v1 - v0) * (1 - (rh * s.w) / (rw * s.h))) / 2;
    v0 += cut;
    v1 -= cut;
  } else {
    const cut = ((u1 - u0) * (1 - (rw * s.h) / (rh * s.w))) / 2;
    u0 += cut;
    u1 -= cut;
  }
  pushSprite(out, x0, y0, rw, rh, u0, v0, u1, v1, tint, s.page);
}

/**
 * Desenha o sprite `id` no retângulo (px do alvo; bordas no pixel). Miniatura: cobre o retângulo. Ícone (`icon:`):
 * inteiro e centrado. Sem o sprite: a miniatura vira a chapa (a cor de painel) com o ícone `fallback` no meio, e o
 * ícone fica sozinho; o ícone sai da página se ela chegou, senão da forma da categoria (`paintCategoryIcon`), senão o
 * losango. Na cor `fallbackColor` (no ícone sozinho, a tinta, se houver). Sem alocação: pode rodar por frame.
 */
export function paintSprite(
  out: DrawList,
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  tint = WHITE,
  fallback?: string,
  fallbackColor?: number,
): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = Math.round(x + w);
  const y1 = Math.round(y + h);
  if (x1 <= x0 || y1 <= y0) return;
  const icon = id.startsWith(UI_ICON_PREFIX);
  const found = active?.get(id);
  if (found) {
    pushEntry(out, found, x0, y0, x1, y1, tint, icon ? Infinity : 0);
    return;
  }
  let side = Math.min(x1 - x0, y1 - y0);
  if (!icon) {
    pushRect(out, x0, y0, x1 - x0, y1 - y0, COLORS.chapa);
    side = Math.max(1, Math.round(side * FALLBACK_ICON_FRACTION));
  }
  const key = icon ? id : fallback;
  const glyph = key === undefined ? undefined : active?.get(key);
  if (glyph) {
    pushEntry(out, glyph, x0, y0, x1, y1, fallbackColor ?? WHITE, side);
    return;
  }
  const color = fallbackColor ?? (!icon ? COLORS.linhaForte : tint !== WHITE ? tint : COLORS.textoBaixo);
  const cx = Math.round((x0 + x1 - side) / 2);
  const cy = Math.round((y0 + y1 - side) / 2);
  if (key === undefined || !paintCategoryIcon(out, key, cx, cy, side, color)) {
    paintIcon(out, ICON_SHAPE.diamond, cx, cy, side, color);
  }
}
