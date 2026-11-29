import type { Storage } from '@boboforces/platform-api';
import { describe, expect, it } from 'vitest';
import { ONLINE_PROFILE_KEY } from './online-screens.ts';
import { PLAYER_PROFILE_KEY, playerDisplayName, readPlayerName, writePlayerName } from './player-name.ts';

function memoryStorage(init: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(init));
  return {
    get: (k: string) => map.get(k) ?? null,
    set: (k: string, v: string) => void map.set(k, v),
    remove: (k: string) => void map.delete(k),
    keys: () => [...map.keys()],
    flush: () => Promise.resolve(),
  } as unknown as Storage;
}

describe('M13 (Q4): o nome do jogador offline', () => {
  it('é o do perfil do online (a mesma chave); sem nome, "Você"', () => {
    expect(PLAYER_PROFILE_KEY).toBe(ONLINE_PROFILE_KEY);
    const empty = memoryStorage();
    expect(readPlayerName(empty)).toBe('');
    expect(playerDisplayName(empty)).toBe('Você');
    const bia = memoryStorage({
      online: JSON.stringify({ format: 'boboforces/online@1', name: 'Bia', privacy: 1, id: '0123456789abcdef' }),
    });
    expect(playerDisplayName(bia)).toBe('Bia');
    expect(playerDisplayName(memoryStorage({ online: '{lixo' }))).toBe('Você');
  });

  it('gravar troca só o nome (o aviso lido e o id da sala ficam), limpo e no teto', () => {
    const s = memoryStorage({
      online: JSON.stringify({ format: 'boboforces/online@1', name: 'Bia', privacy: 1, id: '0123456789abcdef' }),
    });
    writePlayerName(s, '  Erick 😀 da Silva Sauro  ');
    const saved = JSON.parse(s.get('online')!) as { name: string; privacy: number; id: string };
    expect(saved).toMatchObject({ name: 'Erick da Silva S', privacy: 1, id: '0123456789abcdef' });
    writePlayerName(s, '');
    expect(playerDisplayName(s)).toBe('Você');
  });
});
