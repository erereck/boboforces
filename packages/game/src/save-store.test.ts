import {
  builtinBot,
  DEBUT_PRESET,
  DEFAULT_SETTINGS,
  EMPTY_STATS,
  LIBRARY_LIMITS,
  MATCH_RECIPE_FORMAT,
  type MatchRecipe,
} from '@boboforces/format';
import type { Storage } from '@boboforces/platform-api';
import { describe, expect, it } from 'vitest';
import { applyBackup, exportBackup, readBackup } from './save-backup.ts';
import { createSaveStore, libraryCapsFor, SAVE_KEYS } from './save-store.ts';

/** M2, fase 4b: o save do jogador sobre o storage da plataforma. */

function memoryStorage(initial: Record<string, string> = {}): Storage & { readonly data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
    keys: () => [...data.keys()],
    getBackup: () => null,
    flush: async () => {},
  };
}

function preset(name: string, seed = 1, bots = 3): MatchRecipe & { name: string } {
  return {
    format: MATCH_RECIPE_FORMAT,
    name,
    mode: 'warfare.tdm',
    map: 'construto',
    seed,
    teams: [
      { humans: 'all', bots: [{ ref: 'builtin:chill-bob', count: bots }] },
      { bots: [{ ref: 'builtin:chill-bob', count: 4 }] },
    ],
  };
}

describe('save do jogador', () => {
  it('sem nada salvo: os padrões, sem aviso; o que muda vai para o storage e volta igual', () => {
    const storage = memoryStorage();
    const save = createSaveStore(storage);
    expect([save.settings, save.stats, save.presets.recent, save.bots, save.loadWarnings]).toEqual([
      DEFAULT_SETTINGS,
      EMPTY_STATS,
      [],
      [],
      [],
    ]);
    save.setSettings({ ...DEFAULT_SETTINGS, video: { ...DEFAULT_SETTINGS.video, fovDeg: 95 } });
    save.setStats({ ...EMPTY_STATS, totals: { ...EMPTY_STATS.totals, matches: 2 } });
    save.savePreset(preset('Sexta'));
    const again = createSaveStore(storage);
    expect(again.settings.video.fovDeg).toBe(95);
    expect(again.stats.totals.matches).toBe(2);
    expect(again.presets.saved.map((p) => p.name)).toEqual(['Sexta']);
    expect(again.loadWarnings).toEqual([]);
  });

  it('os últimos: o mais novo em cima, sem repetir o mesmo jeito de partida (a semente muda), até 5', () => {
    const save = createSaveStore(memoryStorage());
    save.pushRecent(preset('a', 1, 3));
    save.pushRecent(preset('b', 2, 2));
    save.pushRecent(preset('a de novo', 9, 3));
    expect(save.presets.recent.map((p) => p.name)).toEqual(['a de novo', 'b']);
    for (let i = 0; i < 8; i++) save.pushRecent(preset(`x${i}`, i, 10 + i));
    expect(save.presets.recent).toHaveLength(LIBRARY_LIMITS.recent);
    expect(save.presets.recent[0]!.name).toBe('x7');
  });

  it('salvos e favoritos: o mesmo nome substitui; 6 favoritos no máximo; apagar tira o favorito', () => {
    const save = createSaveStore(memoryStorage());
    for (let i = 0; i < 7; i++) save.savePreset(preset(`p${i}`));
    save.savePreset(preset('p0', 42));
    expect(save.presets.saved).toHaveLength(7);
    expect(save.presets.saved[0]!.seed).toBe(42);
    for (let i = 0; i < 6; i++) expect(save.setFavorite(`p${i}`, true)).toBe(true);
    expect(save.setFavorite('p6', true)).toBe(false);
    expect(save.setFavorite('não existe', true)).toBe(false);
    save.deletePreset('p0');
    expect(save.presets.favorites).not.toContain('p0');
    expect(save.setFavorite('p6', true)).toBe(true);
    // Biblioteca cheia (teto do Switch: 50).
    const sw = createSaveStore(memoryStorage(), libraryCapsFor('switch'));
    for (let i = 0; i < 50; i++) expect(sw.savePreset(preset(`s${i}`))).toBe(true);
    expect(sw.savePreset(preset('mais um'))).toBe(false);
    expect(sw.savePreset(preset('s3', 7))).toBe(true);
  });

  it('M2 (fase 5a): bots da Oficina: o mesmo id substitui, teto do Switch, favoritos e apagar tira o favorito', () => {
    const storage = memoryStorage();
    const save = createSaveStore(storage, libraryCapsFor('switch'));
    const jorge = builtinBot('jorge-the-immortal')!;
    const bot = (id: string, name = id) => ({ ...jorge, id, name });
    for (let i = 0; i < 100; i++) expect(save.saveBot(bot(`b${i}`))).toBe(true);
    expect(save.saveBot(bot('mais um'))).toBe(false);
    expect(save.saveBot(bot('b3', 'Renomeado'))).toBe(true);
    expect(save.bots[3]!.name).toBe('Renomeado');
    // Favoritos: de fábrica ou salvos, até 6.
    expect(save.setBotFavorite('jorge-the-immortal', true)).toBe(true);
    for (let i = 0; i < 5; i++) expect(save.setBotFavorite(`b${i}`, true)).toBe(true);
    expect(save.setBotFavorite('b9', true)).toBe(false);
    save.deleteBot('b0');
    expect(save.bots).toHaveLength(99);
    expect(save.presets.botFavorites).not.toContain('b0');
    // Volta igual do storage.
    const again = createSaveStore(storage, libraryCapsFor('switch'));
    expect(again.bots).toHaveLength(99);
    expect(again.presets.botFavorites).toEqual(['jorge-the-immortal', 'b1', 'b2', 'b3', 'b4']);
  });

  it('save estragado: JSON quebrado e campo fora da faixa caem no padrão, com aviso por chave', () => {
    const save = createSaveStore(
      memoryStorage({
        [SAVE_KEYS.settings]: '{ quebrado',
        [SAVE_KEYS.stats]: JSON.stringify({ format: 'boboforces/stats@1', totals: { kills: -5 } }),
        [SAVE_KEYS.bots]: JSON.stringify([{ format: 'x' }, builtinBot('buddy')]),
      }),
    );
    expect(save.settings).toEqual(DEFAULT_SETTINGS);
    expect(save.stats.totals.kills).toBe(0);
    expect(save.bots.map((b) => b.id)).toEqual(['buddy']);
    expect(save.loadWarnings.map((w) => `${w.path} ${w.code}`)).toEqual([
      'settings save.droppedEntry',
      'stats.totals.kills save.valueClamped',
      'bots[0] save.droppedEntry',
    ]);
  });

  it('backup: exporta, lê e aplica (substituir troca tudo; juntar soma presets e bots e mantém os ajustes daqui)', () => {
    const a = createSaveStore(memoryStorage());
    a.setSettings({ ...DEFAULT_SETTINGS, accessibility: { ...DEFAULT_SETTINGS.accessibility, tips: false } });
    a.savePreset(preset('Sexta'));
    const text = exportBackup(a, '2026-11-09T05:00:00Z', '0.0.1');

    const b = createSaveStore(memoryStorage());
    b.savePreset(preset('Sexta', 5));
    const read = readBackup(b, text);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    applyBackup(b, read.value, 'merge');
    expect(b.presets.saved.map((p) => p.name)).toEqual(['Sexta', 'Sexta (2)']);
    expect(b.settings.accessibility.tips).toBe(true);
    applyBackup(b, read.value, 'replace');
    expect(b.presets.saved.map((p) => p.name)).toEqual(['Sexta']);
    expect(b.settings.accessibility.tips).toBe(false);
    expect(readBackup(b, 'não é json').ok).toBe(false);
    expect(readBackup(b, JSON.stringify(DEFAULT_SETTINGS)).ok).toBe(false);
  });

  it('M13 (Q3a): renomear um salvo fica no mesmo lugar (e nos favoritos); o nome de outro não vale', () => {
    const s = createSaveStore(memoryStorage());
    for (const name of ['A', 'B', 'C']) s.savePreset({ ...DEBUT_PRESET, name });
    s.setFavorite('C', true);
    s.setFavorite('B', true);
    expect(s.renamePreset('B', 'Bê')).toBe(true);
    expect(s.presets.saved.map((p) => p.name)).toEqual(['A', 'Bê', 'C']);
    expect(s.presets.favorites).toEqual(['C', 'Bê']);
    expect(s.renamePreset('A', 'C')).toBe(false);
    expect(s.renamePreset('Z', 'Y')).toBe(false);
  });
});
