// thumbgen: onde ficam as coisas e os hashes da trava (usados pelo `index.ts` e pelo `scripts/miniaturas.ts`).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ThumbShot } from '../../../assets-src/ui/miniaturas.ts';
import type { CaptureRecord } from './thumbgen.ts';

export const ROOT = resolve(import.meta.dirname, '..', '..', '..');
/** As miniaturas 168×84 capturadas (commitadas) e a trava da captura. */
export const SHOTS_DIR = join(ROOT, 'assets-src', 'ui', 'miniaturas');
export const CAPTURES_PATH = join(SHOTS_DIR, 'capturas.json');
export const OUT_DIR = join(ROOT, 'assets-src', 'ui', 'generated');
export const RUNTIME_ASSETS = join(ROOT, 'assets-src', 'runtime-assets.json');

/** Caminho lógico (`platform.assets`) e arquivo gerado (relativo a `assets-src/`) de cada página e do manifesto. */
export const pageLogical = (i: number): string => `ui/miniaturas-${i}.png`;
export const pageSource = (i: number): string => `ui/generated/miniaturas-${i}.png`;
export const MANIFEST_LOGICAL = 'ui/miniaturas.json';
export const MANIFEST_SOURCE = 'ui/generated/miniaturas.generated.json';

/** 16 dígitos hex do sha-256. */
export function shortHash(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, 16);
}

/** O hash da definição da tomada (tudo o que muda o print: receita, semente, tick, câmera, manequins…). */
export function shotHash(shot: ThumbShot): string {
  return shortHash(JSON.stringify(shot));
}

/** O hash do `.bfmap` gerado de agora (`null` se o mapa não existe). */
export function mapHash(map: string): string | null {
  const path = join(ROOT, 'assets-src', 'maps', 'generated', `${map}.bfmap`);
  return existsSync(path) ? shortHash(readFileSync(path)) : null;
}

export function readCaptures(): Record<string, CaptureRecord> {
  if (!existsSync(CAPTURES_PATH)) return {};
  return JSON.parse(readFileSync(CAPTURES_PATH, 'utf8')) as Record<string, CaptureRecord>;
}

/** A trava em JSON estável (ids em ordem; o Prettier aceita como está). */
export function formatCaptures(captures: Readonly<Record<string, CaptureRecord>>): string {
  const sorted = Object.fromEntries(Object.entries(captures).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return JSON.stringify(sorted, null, 2) + '\n';
}
