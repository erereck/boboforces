import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeModelPack } from '@boboforces/format';
import { ARSENAL, BOX_POOL, PICKUP_KIND, pickupWeapon, ROYALE, weaponBase, weaponDef } from '@boboforces/sim';
import { t, type StringKey } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { weaponLabel } from '../bot-card.ts';
import { buildWeaponModels } from './weapon-models.ts';

/**
 * M14 (B): as 30 armas no chão, na Caixa e no kill feed: a cena lê o código do pickup (ou do evento) e tira dele o nome, o
 * modelo e a ficha. Com o pacote de modelos de verdade, nenhuma cai na reserva da família.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const PACK = decodeModelPack(
  new Uint8Array(readFileSync(join(ROOT, 'assets-src', RUNTIME.files['models/modelos.bfmodel']!))),
).models;

describe('M14 (B): nome, modelo e ficha das 30 armas fora da mão', () => {
  const index = new Map(PACK.map((m, i) => [m.id, i]));
  const NONE = 255;
  const models = buildWeaponModels(index, NONE);

  it('cada uma tem nome e tipo próprios em pt-BR, e o modelo dela mesma', () => {
    const names = ARSENAL.map((w) => t(`weapon.${w.id}` as StringKey));
    expect(new Set(names).size).toBe(30);
    for (const w of ARSENAL) {
      const name = t(`weapon.${w.id}` as StringKey);
      expect(name.length, w.id).toBeGreaterThan(2);
      expect(name, w.id).not.toContain('weapon.');
      expect(weaponLabel(w.id, w.category), w.id).not.toContain('weapon.');
      expect(PACK[models.model[w.code]!]?.id, w.id).toBe(w.id);
      expect(models.tweak[w.code], w.id).toBe(w.code);
    }
  });

  it('o pickup de cada arma volta ao código dela (no chão), e o ponto vazio não é arma', () => {
    for (const w of ARSENAL) {
      expect(weaponDef(pickupWeapon(PICKUP_KIND.weaponBase + w.code))?.id).toBe(w.id);
      expect(weaponDef(pickupWeapon(PICKUP_KIND.spotBase + w.code))).toBeNull();
    }
  });

  it('tudo o que a Caixa e o loot do Royale podem dar tem modelo', () => {
    for (const code of [...BOX_POOL.map((p) => p.code), ...ROYALE.lootWeapons]) {
      const id = weaponDef(weaponBase(code))!.id;
      expect(index.has(id), id).toBe(true);
    }
  });
});
