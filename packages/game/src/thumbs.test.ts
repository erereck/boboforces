import { encodePng } from '@boboforces/format';
import type { Assets } from '@boboforces/platform-api';
import { setUiSprites, uiSprites, type UiAtlasImage } from '@boboforces/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { createUiThumbsLoader, loadUiThumbs, THUMBS_MANIFEST_PATH } from './thumbs.ts';

/** Dados SINTÉTICOS: páginas lisas de 512×256 (cor = 10 × (página + 1)) e o atlas de 2 camadas de "fonte". */
const W = 512;
const H = 256;
const LAYER = W * H * 4;

function page(value: number, width = W, height = H): Uint8Array {
  return encodePng({ width, height, data: new Uint8Array(width * height * 4).fill(value) });
}

function fontsAtlas(): UiAtlasImage {
  return {
    width: W,
    height: H,
    layers: 2,
    pixels: new Uint8Array(LAYER * 2).fill(7),
    msdfRanges: [4, 6],
    spriteBase: 2,
  };
}

const manifest = {
  format: 'boboforces/thumbs@1',
  pages: [
    { path: 'ui/miniaturas-0.png', width: W, height: H },
    { path: 'ui/miniaturas-1.png', width: W, height: H },
  ],
  entries: [
    { id: 'mode:gunGame', page: 0, x: 0, y: 0, w: 168, h: 84 },
    { id: 'map:construto', page: 1, x: 170, y: 0, w: 168, h: 84 },
    { id: 'icon:party', page: 1, x: 0, y: 240, w: 16, h: 16 },
    // Quebrada (fora da página): cai sozinha, com uma linha no log.
    { id: 'mode:quebrado', page: 1, x: 500, y: 0, w: 168, h: 84 },
  ],
};

function fakeAssets(files: Record<string, string | Uint8Array>): Assets & { asked: string[] } {
  const asked: string[] = [];
  const get = (path: string) => {
    asked.push(path);
    const file = files[path];
    return file === undefined ? Promise.reject(new Error(`404 ${path}`)) : Promise.resolve(file);
  };
  return {
    asked,
    loadText: (path) => get(path).then((f) => (typeof f === 'string' ? f : new TextDecoder().decode(f))),
    loadBytes: (path) => get(path).then((f) => (typeof f === 'string' ? new TextEncoder().encode(f) : f)),
  };
}

const allFiles = () => ({
  [THUMBS_MANIFEST_PATH]: JSON.stringify(manifest),
  'ui/miniaturas-0.png': page(10),
  'ui/miniaturas-1.png': page(20),
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => setUiSprites(null));

describe('miniaturas da UI: o carregador (M13, frente A)', () => {
  it('lê o manifesto e as páginas por caminho lógico e junta depois das camadas das fontes', async () => {
    const assets = fakeAssets(allFiles());
    const lines: string[] = [];
    const thumbs = await loadUiThumbs(assets, fontsAtlas(), (l) => lines.push(l));
    expect(assets.asked).toEqual([THUMBS_MANIFEST_PATH, 'ui/miniaturas-0.png', 'ui/miniaturas-1.png']);
    expect(thumbs).not.toBeNull();
    const { atlas, sprites, missingPages } = thumbs!;
    expect([atlas.layers, atlas.spriteBase, missingPages]).toEqual([4, 2, 0]);
    expect(atlas.msdfRanges).toEqual([4, 6, 0, 0]);
    expect([atlas.pixels[0], atlas.pixels[LAYER * 2], atlas.pixels[LAYER * 3 + 100]]).toEqual([7, 10, 20]);
    // A entrada quebrada cai sozinha (as outras ficam) e vai para o log.
    expect([...sprites.keys()]).toEqual(['mode:gunGame', 'map:construto', 'icon:party']);
    expect(sprites.get('map:construto')?.page).toBe(1);
    expect(lines).toEqual(['[ui] miniaturas: entrada mode:quebrado descartada']);
  });

  it('sem manifesto: null (a chapa fica), sem pedir página nenhuma', async () => {
    const assets = fakeAssets({});
    const lines: string[] = [];
    expect(await loadUiThumbs(assets, fontsAtlas(), (l) => lines.push(l))).toBeNull();
    expect(assets.asked).toEqual([THUMBS_MANIFEST_PATH]);
    expect(lines.join()).toMatch(/sem miniaturas/);
  });

  it('página que falta ou de outro tamanho fica vazia e os sprites dela caem na chapa; nenhuma serviu = null', async () => {
    const lines: string[] = [];
    const files: Record<string, string | Uint8Array> = { ...allFiles(), 'ui/miniaturas-1.png': page(20, 256, 256) };
    const thumbs = await loadUiThumbs(fakeAssets(files), fontsAtlas(), (l) => lines.push(l));
    expect(thumbs!.missingPages).toBe(1);
    expect(thumbs!.atlas.layers).toBe(4);
    expect(thumbs!.atlas.pixels[LAYER * 3]).toBe(0);
    expect(thumbs!.sprites.has('mode:gunGame')).toBe(true);
    expect(thumbs!.sprites.has('map:construto')).toBe(false);
    expect(lines.join()).toMatch(/miniaturas-1\.png/);
    const none = fakeAssets({ [THUMBS_MANIFEST_PATH]: JSON.stringify(manifest) });
    expect(await loadUiThumbs(none, fontsAtlas(), () => {})).toBeNull();
  });

  it('a cola: troca o atlas e liga o registro uma vez; o dispose desliga; manifesto quebrado só vai para o log', async () => {
    let current: UiAtlasImage | null = null;
    const applied: UiAtlasImage[] = [];
    const lines: string[] = [];
    const assets = fakeAssets(allFiles());
    const loader = createUiThumbsLoader(
      assets,
      () => current,
      (a) => {
        current = a;
        applied.push(a);
      },
      (l) => lines.push(l),
    );
    loader.start(); // sem o atlas das fontes ainda: espera
    expect(assets.asked).toEqual([]);
    current = fontsAtlas();
    loader.start();
    loader.start();
    await flush();
    expect(applied.length).toBe(1);
    expect(applied[0]!.layers).toBe(4);
    expect(uiSprites()?.size).toBe(3);
    expect(assets.asked.filter((p) => p === THUMBS_MANIFEST_PATH).length).toBe(1);
    loader.dispose();
    expect(uiSprites()).toBeNull();

    const broken = createUiThumbsLoader(
      fakeAssets({ [THUMBS_MANIFEST_PATH]: '{"format":"boboforces/thumbs@9"}' }),
      () => fontsAtlas(),
      () => applied.push(fontsAtlas()),
      (l) => lines.push(l),
    );
    broken.start();
    await flush();
    expect(applied.length).toBe(1);
    expect(lines.join()).toMatch(/thumbs@9/);
  });

  it('chegou com a partida rodando: espera o flush (a saída da cena) e entra uma vez só', async () => {
    let current: UiAtlasImage | null = fontsAtlas();
    let applied = 0;
    let running = true;
    const lines: string[] = [];
    const loader = createUiThumbsLoader(
      fakeAssets(allFiles()),
      () => current,
      (a) => {
        current = a;
        applied++;
      },
      (l) => lines.push(l),
      () => running,
    );
    loader.start();
    await flush();
    expect(applied).toBe(0);
    expect(uiSprites()).toBeNull();
    expect(lines.join()).toMatch(/entram quando ela acabar/);
    loader.flush(); // ainda na partida
    expect(applied).toBe(0);
    running = false;
    loader.flush();
    expect(applied).toBe(1);
    expect(uiSprites()?.size).toBe(3);
    loader.flush();
    expect(applied).toBe(1);
    loader.dispose();
    expect(uiSprites()).toBeNull();
  });

  it('o atlas mudou no meio (ou o jogo fechou): o que chegou é descartado', async () => {
    let current: UiAtlasImage | null = fontsAtlas();
    let applied = 0;
    const loader = createUiThumbsLoader(
      fakeAssets(allFiles()),
      () => current,
      () => applied++,
      () => {},
    );
    loader.start();
    current = fontsAtlas();
    await flush();
    expect(applied).toBe(0);
    expect(uiSprites()).toBeNull();

    const closed = createUiThumbsLoader(
      fakeAssets(allFiles()),
      () => current,
      () => applied++,
      () => {},
    );
    closed.start();
    closed.dispose();
    await flush();
    expect(applied).toBe(0);
    expect(uiSprites()).toBeNull();
  });
});
