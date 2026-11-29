// thumbgen (M13, frente B; ARCHITECTURE §24.2): as miniaturas capturadas → as páginas de paleta e o manifesto.
//
//   npm run thumbgen                       grava assets-src/ui/generated/miniaturas-<n>.png e o manifesto
//   npm run thumbgen -- --check            confere se estão em dia (e avisa das miniaturas velhas)
//   npm run thumbgen -- --folha <pasta>    grava também as páginas ampliadas 2× (como o jogo vê), para olhar
//
// As miniaturas 168×84 saem do `scripts/miniaturas.ts` (Edge headless, mudo), que grava junto a trava
// `assets-src/ui/miniaturas/capturas.json` (o hash do mapa e da tomada no momento do print): mapa ou tomada mudou
// depois, o `--check` avisa (a imagem continua servindo até alguém recapturar).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng, encodePng, parseThumbsManifest, type RgbaImage } from '@boboforces/format';
import {
  iconPixel,
  SURPRISE_GLYPH,
  THUMB_COMPOSITES,
  THUMB_ICON_IDS,
  THUMB_ICONS_CELL,
  THUMB_PAGES,
  THUMB_SHOTS,
  thumbFileName,
} from '../../../assets-src/ui/miniaturas.ts';
import { enlarge } from './image.ts';
import { contactSheet } from './sheet.ts';
import {
  MANIFEST_LOGICAL,
  MANIFEST_SOURCE,
  mapHash,
  OUT_DIR,
  pageLogical,
  pageSource,
  readCaptures,
  ROOT,
  RUNTIME_ASSETS,
  SHOTS_DIR,
  shotHash,
} from './paths.ts';
import { runThumbgen, staleThumbs } from './thumbgen.ts';

const args = process.argv.slice(2);
const check = args.includes('--check');
const sheetAt = args.indexOf('--folha');
const sheetDir = sheetAt >= 0 ? args[sheetAt + 1] : undefined;

const images = new Map<string, RgbaImage>();
for (const shot of THUMB_SHOTS) {
  const path = join(SHOTS_DIR, thumbFileName(shot.id));
  if (existsSync(path)) images.set(shot.id, decodePng(readFileSync(path)));
}
const captures = readCaptures();
const result = runThumbgen({
  pages: THUMB_PAGES,
  iconsCell: THUMB_ICONS_CELL,
  icons: THUMB_ICON_IDS.map((id) => ({ id: `icon:${id}`, pixel: (x: number, y: number) => iconPixel(id, x, y) })),
  images,
  captures,
  shots: THUMB_SHOTS.map((s) => s.id),
  pathOf: pageLogical,
  composites: THUMB_COMPOSITES,
  glyph: SURPRISE_GLYPH,
  mosaicIcon: 'icon:create',
});
// O manifesto escrito passa pelo validador do jogo (o mesmo do carregador); aqui, uma entrada descartada é erro.
parseThumbsManifest(result.manifest, (reason) => {
  throw new Error(`thumbgen: ${reason}`);
});
const files = [
  ...result.pages.map((p, i) => ({ source: pageSource(i), logical: pageLogical(i), bytes: p.png })),
  {
    source: MANIFEST_SOURCE,
    logical: MANIFEST_LOGICAL,
    bytes: new TextEncoder().encode(JSON.stringify(result.manifest) + '\n'),
  },
];

let failed = 0;
for (const e of result.errors) {
  console.error(`thumbgen: ${e}`);
  failed++;
}
// As páginas e o manifesto têm de estar na tabela de assets (a web serve, o Switch copia para o RomFS).
const table = JSON.parse(readFileSync(RUNTIME_ASSETS, 'utf8')) as { files: Record<string, string> };
const listed = Object.keys(table.files).filter((logical) => logical.startsWith('ui/miniaturas'));
if (listed.length !== files.length || !files.every((f) => table.files[f.logical] === f.source)) {
  const want = files.map((f) => `"${f.logical}": "${f.source}"`).join(', ');
  console.error(`thumbgen: o assets-src/runtime-assets.json precisa listar exatamente: ${want}`);
  failed++;
}
const stale = staleThumbs(captures, mapHash, (id) => {
  const shot = THUMB_SHOTS.find((s) => s.id === id);
  return shot ? shotHash(shot) : null;
});
for (const s of stale) console.warn(`thumbgen: aviso, miniatura velha: ${s}`);

let total = 0;
for (const f of files) {
  const path = join(ROOT, 'assets-src', f.source);
  const same = existsSync(path) && Buffer.compare(readFileSync(path), f.bytes) === 0;
  total += f.bytes.length;
  if (check) {
    if (!same) {
      console.error(`thumbgen: desatualizado: assets-src/${f.source} (rode "npm run thumbgen")`);
      failed++;
    }
    continue;
  }
  if (!same) {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(path, f.bytes);
  }
}
result.pages.forEach((p, i) => {
  const kb = (p.png.length / 1000).toFixed(1);
  console.log(
    `thumbgen: página ${i}: ${THUMB_PAGES[i]!.length} lugares, ${p.colors} cores, ${kb} KB, PSNR ${p.psnrDb.toFixed(1)} dB`,
  );
});
console.log(
  `thumbgen: ${result.manifest.entries.length} entradas em ${result.pages.length} páginas, ${(total / 1000).toFixed(1)} KB` +
    (check ? '' : ' (em assets-src/ui/generated/)'),
);
if (sheetDir !== undefined) {
  mkdirSync(sheetDir, { recursive: true });
  result.pages.forEach((p, i) => writeFileSync(join(sheetDir, `pagina-${i}.png`), encodePng(enlarge(p.preview, 2))));
  // A folha de contato: cada miniatura como o jogo vê (depois da paleta), na ordem das páginas, com o id embaixo; os
  // ícones juntos numa célula, ampliados 4×.
  const items: { label: string; image: RgbaImage }[] = [];
  const icons = result.manifest.entries.filter((e) => e.id.startsWith('icon:'));
  for (const e of result.manifest.entries) {
    if (e.id.startsWith('icon:')) continue;
    items.push({ label: e.id, image: crop(result.pages[e.page]!.preview, e.x, e.y, e.w, e.h) });
  }
  if (icons.length > 0) {
    const first = icons[0]!;
    const strip = crop(result.pages[first.page]!.preview, first.x, first.y, icons.length * 18, 16);
    items.push({ label: 'icones', image: strip });
  }
  writeFileSync(join(sheetDir, 'folha.png'), encodePng(contactSheet(items, 4, 2)));
  console.log(`thumbgen: páginas ampliadas e a folha de contato em ${sheetDir}`);
}

function crop(src: RgbaImage, x: number, y: number, w: number, h: number): RgbaImage {
  const data = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) {
    const s = ((y + row) * src.width + x) * 4;
    data.set(src.data.subarray(s, s + w * 4), row * w * 4);
  }
  return { width: w, height: h, data };
}
if (failed > 0) process.exit(1);
