import {
  DEFAULT_ONLINE_PROFILE,
  ONLINE_PROFILE_FORMAT,
  ONLINE_PROFILE_RANGES,
  validateOnlineProfile,
  type OnlineProfileDocument,
} from '@boboforces/format';
import type { Storage } from '@boboforces/platform-api';
import { t } from '@boboforces/ui';
import { cleanTypedName } from './names.ts';

/**
 * M13 (Q4): o nome do jogador fora do online. Offline o jogador se chamava "P1" no feed, no placar e nos prêmios
 * ("Mira torta: P1"); agora é o nome do perfil `online@1` (o mesmo que os amigos veem na sala), editável também nos
 * Ajustes (aba Dados, "Seus números"); sem nome, "Você". O perfil mora numa chave própria do storage, lida aqui só pela
 * cena e pelos Ajustes (fora do menu da web). No Switch (sem online, #1) a chave guarda só o nome.
 */

/** A chave do perfil `online@1` no storage (a mesma do `ONLINE_PROFILE_KEY` das telas do Online). */
export const PLAYER_PROFILE_KEY = 'online';

/** O teto do nome (o da sala). */
export const PLAYER_NAME_MAX = ONLINE_PROFILE_RANGES.nameLength;

function readProfile(storage: Storage): OnlineProfileDocument {
  const text = storage.get(PLAYER_PROFILE_KEY);
  if (text === null) return DEFAULT_ONLINE_PROFILE;
  try {
    const r = validateOnlineProfile(JSON.parse(text));
    return r.ok ? r.value : DEFAULT_ONLINE_PROFILE;
  } catch {
    return DEFAULT_ONLINE_PROFILE;
  }
}

/** O nome guardado (só o que o atlas desenha), ou `''`. */
export function readPlayerName(storage: Storage): string {
  return cleanTypedName(readProfile(storage).name, PLAYER_NAME_MAX).trim();
}

/** O nome para mostrar: o guardado, ou "Você". */
export function playerDisplayName(storage: Storage): string {
  const name = readPlayerName(storage);
  return name !== '' ? name : t('player.you');
}

/** Grava o nome no perfil (o resto do perfil, o aviso lido e o id da sala, fica como estava). */
export function writePlayerName(storage: Storage, name: string): void {
  const profile = readProfile(storage);
  const clean = cleanTypedName(name, PLAYER_NAME_MAX).trim();
  if (clean === profile.name) return;
  storage.set(PLAYER_PROFILE_KEY, JSON.stringify({ ...profile, name: clean, format: ONLINE_PROFILE_FORMAT }));
}
