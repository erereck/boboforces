import { decodePng, parseThumbsManifest } from '@boboforces/format';
import type { Assets } from '@boboforces/platform-api';
import {
  createUiSprites,
  setUiSprites,
  uiSprites,
  withSpritePages,
  type UiAtlasImage,
  type UiSprites,
} from '@boboforces/ui';

/**
 * M13 (frente A, ARCHITECTURE §24.1): o carregador das miniaturas da UI, sob demanda depois do primeiro frame do menu
 * (junto com os sons: nunca segura o JOGAR). Lê o manifesto `thumbs@1` e as páginas por `platform.assets` (caminhos
 * lógicos; o `runtime-assets.json` diz de onde saem), decodifica (o `decodePng` lê a paleta) e junta as páginas às
 * camadas das fontes. Tolerante a falta: sem manifesto, nada muda (a chapa com o ícone); página que não chega ou não
 * serve fica vazia e os sprites dela caem na chapa.
 */
export const THUMBS_MANIFEST_PATH = 'ui/miniaturas.json';

export interface UiThumbs {
  /** O atlas das fontes com as páginas depois (para `Renderer.setUiAtlas`). */
  readonly atlas: UiAtlasImage;
  /** O registro para `setUiSprites`. */
  readonly sprites: UiSprites;
  /** Páginas que não chegaram. */
  readonly missingPages: number;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** `null` quando não há miniaturas (sem manifesto, ou nenhuma página serviu): a UI segue com a chapa. */
export async function loadUiThumbs(
  assets: Assets,
  fonts: UiAtlasImage,
  log: (line: string) => void,
): Promise<UiThumbs | null> {
  let text: string;
  try {
    text = await assets.loadText(THUMBS_MANIFEST_PATH);
  } catch (error) {
    log(`[ui] sem miniaturas, fica a chapa (${message(error)})`);
    return null;
  }
  const manifest = parseThumbsManifest(JSON.parse(text) as unknown, (reason) => log(`[ui] miniaturas: ${reason}`));
  const missing = new Set<number>();
  const pages = await Promise.all(
    manifest.pages.map((page, i) =>
      assets
        .loadBytes(page.path)
        .then((bytes) => {
          const image = decodePng(bytes);
          if (image.width === fonts.width && image.height === fonts.height) return image.data;
          throw new Error(`${image.width}×${image.height}`);
        })
        .catch((error: unknown) => {
          missing.add(i);
          log(`[ui] miniaturas: ${page.path} fora (${message(error)})`);
          return null;
        }),
    ),
  );
  if (missing.size === pages.length) return null;
  return {
    atlas: withSpritePages(fonts, pages),
    sprites: createUiSprites(manifest, missing),
    missingPages: missing.size,
  };
}

export interface UiThumbsLoader {
  /** Começa (uma vez só; sem o atlas das fontes ainda, espera a próxima chamada). */
  start(): void;
  /** Aplica o que chegou durante uma partida (o núcleo chama ao sair da cena). */
  flush(): void;
  /** Desliga o registro (se ainda for o deste carregador) e ignora o que chegar depois. */
  dispose(): void;
}

/**
 * A cola com o núcleo: `atlas()` lê o atlas atual e `apply` troca (o núcleo guarda e chama `Renderer.setUiAtlas`; a
 * cena recebe o mesmo pelo `swapRenderer`). O registro liga junto com a troca, para o desenho e o atlas andarem juntos;
 * se o atlas mudou no meio (outras fontes), o que chegou é descartado. Com `busy()` (partida rodando, fora do loading),
 * o que chegou espera o `flush`: o upload do atlas no meio da partida daria um soluço.
 */
export function createUiThumbsLoader(
  assets: Assets,
  atlas: () => UiAtlasImage | null,
  apply: (atlas: UiAtlasImage) => void,
  log: (line: string) => void,
  busy: () => boolean = () => false,
): UiThumbsLoader {
  let started = false;
  let disposed = false;
  let base: UiAtlasImage | null = null;
  let waiting: UiThumbs | null = null;
  let sprites: UiSprites | null = null;
  function commit(): void {
    const thumbs = waiting;
    if (disposed || !thumbs || busy()) return;
    waiting = null;
    if (atlas() !== base) return;
    sprites = thumbs.sprites;
    apply(thumbs.atlas);
    setUiSprites(sprites);
    log(`[ui] ${sprites.size} miniaturas prontas`);
  }
  return {
    start(): void {
      const current = atlas();
      if (started || disposed || !current) return;
      started = true;
      base = current;
      loadUiThumbs(assets, current, log)
        .then((thumbs) => {
          waiting = thumbs;
          if (thumbs && busy()) log('[ui] miniaturas chegaram na partida: entram quando ela acabar');
          commit();
        })
        .catch((error: unknown) => log(`[ui] miniaturas: ${message(error)}`));
    },
    flush: commit,
    dispose(): void {
      disposed = true;
      waiting = null;
      if (sprites && uiSprites() === sprites) setUiSprites(null);
      sprites = null;
    },
  };
}
