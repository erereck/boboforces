import { formatId, parseFormatId, type FormatId } from './format-id.ts';

/**
 * M13 (frente A): `thumbs@1`, o manifesto das miniaturas da UI (os modos, os mapas, os destinos e os ícones das
 * categorias), escrito pelo `tools/thumbgen` ao lado das páginas PNG. Arquivo interno de build, como o `loop@1`: o
 * runtime lê por `platform.assets` depois do menu (`game/src/thumbs.ts`), junta as páginas no atlas da UI (o mesmo
 * `TEXTURE_2D_ARRAY` das fontes, por isso toda página tem o tamanho de uma camada dele) e o `ui` desenha o `SpriteNode`
 * pelo id. Campos desconhecidos são ignorados (o thumbgen pode gravar o hash do mapa e a receita de cada tomada). O
 * validador vai no pedaço `editors` da web (com o carregador): curto de propósito (as mensagens dizem o quê, o
 * thumbgen diz o porquê).
 */
export const THUMBS_FORMAT: FormatId = formatId('thumbs');

/** Tamanho de toda página (= a camada do atlas da UI, 512×256 como a das fontes). */
export const THUMBS_PAGE = { width: 512, height: 256 } as const;
/** A miniatura de modo, mapa ou destino (2:1; 9 por página, 3×3 com folga). */
export const THUMB_SIZE = { width: 168, height: 84 } as const;
/** O ícone de uma categoria (`icon:<categoria>`). */
export const THUMB_ICON_SIZE = 16;
/** Teto de páginas (o plano usa 4): cada uma custa 512 KB de VRAM. */
export const THUMBS_MAX_PAGES = 8;

export interface ThumbsPage {
  /** Caminho lógico do PNG (`platform.assets`; o `runtime-assets.json` diz de onde sai no build). */
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

export interface ThumbsEntry {
  /** `mode:<card>`, `map:<mapa>`, `dest:<destino>` ou `icon:<categoria>`. Id publicado nunca muda (regra 20). */
  readonly id: string;
  /** Índice em `pages`. */
  readonly page: number;
  /** Retângulo na página, em px (origem no canto superior esquerdo). */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ThumbsManifest {
  readonly format: FormatId;
  readonly pages: readonly ThumbsPage[];
  readonly entries: readonly ThumbsEntry[];
}

// O nome segue o id de conteúdo, que pode ter maiúsculas e pontos (`mode:gunGame`, `mode:warfare.tdm`).
const ID_RE = /^[a-z]+:[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
// Sem ponto fora do `.png`: nada de `..` nem de caminho absoluto.
const PATH_RE = /^[a-z0-9][a-z0-9_/-]*\.png$/;

const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/**
 * Lê e confere um `thumbs@1`. Formato e páginas quebrados lançam (é arquivo de build, não do jogador); uma entrada
 * quebrada (id inválido ou repetido, página ou retângulo fora) é descartada e avisada por `onDropped`.
 */
export function parseThumbsManifest(json: unknown, onDropped?: (reason: string) => void): ThumbsManifest {
  const o = (typeof json === 'object' && json !== null ? json : {}) as Record<string, unknown>;
  const id = parseFormatId(o['format']);
  if (!id || id.kind !== 'thumbs' || id.version > 1) throw new Error(`thumbs: formato ${String(o['format'])}`);
  const pages = o['pages'] as readonly Partial<ThumbsPage>[];
  const entries = o['entries'] as readonly Partial<ThumbsEntry>[];
  if (!Array.isArray(pages) || !isInt(pages.length, 1, THUMBS_MAX_PAGES) || !Array.isArray(entries)) {
    throw new Error('thumbs: pages/entries');
  }
  for (const p of pages) {
    if (
      typeof p?.path !== 'string' ||
      !PATH_RE.test(p.path) ||
      p.width !== THUMBS_PAGE.width ||
      p.height !== THUMBS_PAGE.height
    ) {
      throw new Error(`thumbs: página ${String(p?.path)}`);
    }
  }
  const seen = new Set<string>();
  const kept: ThumbsEntry[] = [];
  for (const e of entries) {
    const { x, y } = e ?? {};
    if (
      typeof e?.id !== 'string' ||
      !ID_RE.test(e.id) ||
      seen.has(e.id) ||
      !isInt(e.page, 0, pages.length - 1) ||
      !isInt(x, 0, THUMBS_PAGE.width - 1) ||
      !isInt(y, 0, THUMBS_PAGE.height - 1) ||
      !isInt(e.w, 1, THUMBS_PAGE.width - x) ||
      !isInt(e.h, 1, THUMBS_PAGE.height - y)
    ) {
      // Uma entrada quebrada não derruba as outras: ela cai na chapa e o motivo vai para o log.
      onDropped?.(`entrada ${String(e?.id)} descartada`);
      continue;
    }
    seen.add(e.id);
    kept.push({ id: e.id, page: e.page, x, y, w: e.w, h: e.h });
  }
  return {
    format: THUMBS_FORMAT,
    pages: pages.map((p) => ({ path: p.path!, width: p.width!, height: p.height! })),
    entries: kept,
  };
}
