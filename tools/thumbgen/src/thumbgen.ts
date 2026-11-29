// thumbgen: a cola entre o manifesto das tomadas (`assets-src/ui/miniaturas.ts`), as miniaturas capturadas
// (`assets-src/ui/miniaturas/<arquivo>.png`, 168×84), a trava da captura (`capturas.json`: o hash do mapa e da tomada
// no momento do print) e as páginas. Puro: quem lê e grava é o `index.ts` (os testes passam tudo em memória).
import { THUMB_ICON_SIZE, THUMB_SIZE, type RgbaImage } from '@boboforces/format';
import { mosaicThumb, surpriseThumb } from './compose.ts';
import { renderIcon } from './image.ts';
import { buildThumbPages, PAGE_SLOTS, type BuiltThumbs, type PageItem } from './pages.ts';

/** O que a captura grava por tomada (`capturas.json`). */
export interface CaptureRecord {
  readonly map: string;
  /** sha-256 do `.bfmap` no momento do print (16 dígitos hex). */
  readonly mapHash: string;
  /** sha-256 da tomada (receita, semente, tick, câmera…) no momento do print (16 dígitos hex). */
  readonly shotHash: string;
}

export interface ThumbgenInput {
  /** Os lugares de cada página (ids de miniatura ou `iconsCell`). */
  readonly pages: readonly (readonly string[])[];
  readonly iconsCell: string;
  /** Os ícones, na ordem (`icon:<id>`). */
  readonly icons: readonly { readonly id: string; readonly pixel: (x: number, y: number) => 0 | 1 | 2 }[];
  /** As miniaturas lidas do disco (id → imagem 168×84); `undefined` = falta a captura. */
  readonly images: ReadonlyMap<string, RgbaImage>;
  /** A trava da captura de cada id. */
  readonly captures: Readonly<Record<string, CaptureRecord>>;
  /** Os ids das tomadas do manifesto (todo id tem de ter lugar numa página, e vice-versa). */
  readonly shots: readonly string[];
  readonly pathOf: (page: number) => string;
  /** As montadas (a Personalizada e o Surpreenda-me), feitas das capturadas. */
  readonly composites?: readonly {
    readonly id: string;
    readonly kind: 'mosaic' | 'surprise';
    readonly sources: readonly string[];
  }[];
  /** O desenho do "?" do Surpreenda-me e o ícone do meio do mosaico (`icon:create`). */
  readonly glyph?: readonly string[];
  readonly mosaicIcon?: string;
  /** Cores por página e a folga da corrida (padrão: `PAGE_COLORS` e `RUN_SLACK`; as medições do relatório). */
  readonly quantize?: { readonly colors?: number; readonly slack?: number };
}

export interface ThumbgenResult extends BuiltThumbs {
  /** Problemas que reprovam (falta captura, lugar sem tomada…). */
  readonly errors: readonly string[];
}

export function runThumbgen(input: ThumbgenInput): ThumbgenResult {
  const errors: string[] = [];
  const placed = new Set<string>();
  const maps: Record<string, string> = {};
  const images = new Map(input.images);
  const shots = [...input.shots];
  for (const c of input.composites ?? []) {
    shots.push(c.id);
    const parts = c.sources.map((id) => images.get(id));
    const missing = c.sources.filter((_, i) => parts[i] === undefined);
    if (missing.length > 0) {
      errors.push(`${c.id}: faltam as capturas de ${missing.join(', ')}`);
      continue;
    }
    const sources = parts as RgbaImage[];
    if (c.kind === 'surprise') images.set(c.id, surpriseThumb(sources, input.glyph ?? ['#']));
    else {
      const icon = input.icons.find((i) => i.id === input.mosaicIcon) ?? input.icons[0];
      images.set(c.id, mosaicThumb(sources, renderIcon(THUMB_ICON_SIZE, icon ? icon.pixel : () => 0)));
    }
  }
  const pages: PageItem[][] = input.pages.map((ids, p) => {
    if (ids.length > PAGE_SLOTS) errors.push(`página ${p}: ${ids.length} lugares (teto ${PAGE_SLOTS})`);
    return ids.map((id): PageItem => {
      if (id === input.iconsCell) {
        return {
          kind: 'icons',
          icons: input.icons.map((icon) => ({ id: icon.id, image: renderIcon(THUMB_ICON_SIZE, icon.pixel) })),
        };
      }
      if (placed.has(id)) errors.push(`${id}: em dois lugares`);
      placed.add(id);
      if (!shots.includes(id)) errors.push(`${id}: na página ${p} mas sem tomada no manifesto`);
      const image = images.get(id);
      const capture = input.captures[id];
      if (capture !== undefined) {
        const known = maps[capture.map];
        if (known !== undefined && known !== capture.mapHash) {
          errors.push(`${id}: capturada com outra versão do mapa ${capture.map} que as outras (recapture as duas)`);
        }
        maps[capture.map] = capture.mapHash;
      }
      if (image === undefined) {
        errors.push(`${id}: falta a captura (rode "node scripts/miniaturas.ts ${id}")`);
        return { kind: 'thumb', id, image: blank() };
      }
      return { kind: 'thumb', id, image };
    });
  });
  for (const id of shots) if (!placed.has(id)) errors.push(`${id}: tomada sem lugar nas páginas`);
  return { ...buildThumbPages(pages, input.pathOf, maps, input.quantize ?? {}), errors };
}

function blank(): RgbaImage {
  const data = new Uint8Array(THUMB_SIZE.width * THUMB_SIZE.height * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width: THUMB_SIZE.width, height: THUMB_SIZE.height, data };
}

/**
 * Miniaturas velhas: a tomada cujo mapa mudou depois do print (o hash do `.bfmap` de agora não é o da trava) ou cuja
 * definição mudou no manifesto (o hash da tomada). Aviso, não erro: a imagem continua servindo até alguém recapturar.
 */
export function staleThumbs(
  captures: Readonly<Record<string, CaptureRecord>>,
  currentMapHash: (map: string) => string | null,
  currentShotHash: (id: string) => string | null,
): string[] {
  const out: string[] = [];
  for (const [id, c] of Object.entries(captures).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const map = currentMapHash(c.map);
    const shot = currentShotHash(id);
    if (shot === null) out.push(`${id}: a tomada saiu do manifesto (apague a imagem e a trava)`);
    else if (map !== null && map !== c.mapHash) out.push(`${id}: o mapa ${c.map} mudou depois do print`);
    else if (shot !== c.shotHash) out.push(`${id}: a tomada mudou no manifesto depois do print`);
  }
  return out;
}
