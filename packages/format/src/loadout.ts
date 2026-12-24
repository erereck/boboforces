import { DocReader } from './doc-read.ts';
import { formatId, type FormatId } from './format-id.ts';
import { migrateDocument } from './migrations.ts';
import { isPlainObject, type ValidationResult } from './validation.ts';

/**
 * M14 (E): `loadout@1`, as armas de cada jogador local deste aparelho (P1 a P4): a última escolha de cada slot (a próxima
 * partida começa com ela), a última usada de cada classe (o toque na classe a escolhe), as usadas há pouco e as que ele
 * já experimentou (a marca "NOVA" some). Fica numa chave própria do storage, lida e escrita só pela cena da partida
 * (fora do menu da web, como o `online@1`). As armas vão pelo id de conteúdo, que nunca muda; id desconhecido (um save
 * de uma versão mais nova) fica no documento, e quem lê o ignora.
 */
export const LOADOUT_FORMAT: FormatId = formatId('loadout');

export interface LoadoutPlayer {
  /** A primária, a secundária e o corpo a corpo (`''` = nunca escolheu). */
  readonly slots: readonly string[];
  /** A última usada de cada classe (a classe sai da arma). */
  readonly last: readonly string[];
  /** As primárias usadas há pouco, da mais nova à mais velha. */
  readonly recent: readonly string[];
  /** As armas com que ele já nasceu. */
  readonly tried: readonly string[];
}

export interface LoadoutDocument {
  readonly format: FormatId;
  /** Por número do jogador (0 = P1). */
  readonly players: readonly LoadoutPlayer[];
}

export const LOADOUT_LIMITS = { players: 4, slots: 3, last: 16, recent: 6, tried: 64, idLength: 32 } as const;

export const EMPTY_LOADOUT_PLAYER: LoadoutPlayer = { slots: ['', '', ''], last: [], recent: [], tried: [] };

export const DEFAULT_LOADOUT: LoadoutDocument = { format: LOADOUT_FORMAT, players: [] };

/** Valida um `loadout@1`: cada lista é cortada no teto, e o jogador torto vira um sem escolha. */
export function validateLoadout(input: unknown): ValidationResult<LoadoutDocument> {
  const migrated = migrateDocument(input, 'loadout');
  if (!migrated.ok) return migrated;
  const doc = migrated.value;
  const r = new DocReader('save.invalidField', 'save.valueClamped');
  r.warnings.push(...migrated.warnings);
  const L = LOADOUT_LIMITS;
  const raw = Array.isArray(doc['players']) ? (doc['players'] as unknown[]) : [];
  if (doc['players'] !== undefined && !Array.isArray(doc['players'])) r.warn('players', 'save.invalidField');
  const players = raw.slice(0, L.players).map((p, i): LoadoutPlayer => {
    const path = `players[${i}]`;
    if (!isPlainObject(p)) {
      r.warn(path, 'save.invalidField');
      return EMPTY_LOADOUT_PLAYER;
    }
    const slots = r.strings(p, 'slots', `${path}.slots`, L.slots, L.idLength);
    while (slots.length < L.slots) slots.push('');
    return {
      slots,
      last: r.strings(p, 'last', `${path}.last`, L.last, L.idLength),
      recent: r.strings(p, 'recent', `${path}.recent`, L.recent, L.idLength),
      tried: r.strings(p, 'tried', `${path}.tried`, L.tried, L.idLength),
    };
  });
  return { ok: true, value: { format: LOADOUT_FORMAT, players }, warnings: r.warnings };
}
