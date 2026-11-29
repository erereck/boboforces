import { DEBUT_PRESET, presetBotCounts, validateMatchRecipe } from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { presetShortcut } from './presets-ui.ts';
import { factoryPresets, quickToPreset, scoreFor } from './quick-match.ts';

/**
 * M2, fase 4d: a lógica da Partida Rápida e os presets de fábrica. M13 (E, AN2): a tela saiu (o briefing de cada modo,
 * no hub, faz as linhas: `modes-catalog.test.ts`); ficam a receita das linhas dos Times e do Todos contra todos e os prontos.
 */

const PC = 40;
const PHONE = 12;

describe('as receitas dos Times e do Todos contra todos', () => {
  it('as linhas viram a receita da estreia; a meta segue a duração (sem limite: a dos 10 min)', () => {
    const back = quickToPreset({ mode: 'warfare.tdm', map: 'construto', level: 'chill', size: 4, minutes: 5 });
    expect(back.teams).toEqual(DEBUT_PRESET.teams);
    expect(back.match).toEqual({ timeLimitS: 300, scoreLimit: 30 });
    expect(
      presetBotCounts(quickToPreset({ mode: 'warfare.ffa', map: 'construto', level: 'chill', size: 7, minutes: 5 })),
    ).toEqual([7]);
    expect(quickToPreset({ mode: 'warfare.tdm', map: 'construto', level: 'vibe', size: 4, minutes: 0 }).match).toEqual({
      timeLimitS: 0,
      scoreLimit: scoreFor('warfare.tdm', 0),
    });
  });

  it('toda combinação vira uma receita válida no teto do celular', () => {
    for (const mode of ['warfare.tdm', 'warfare.ffa'] as const) {
      const max = mode === 'warfare.tdm' ? Math.floor((PHONE + 1) / 2) : PHONE;
      for (let size = 1; size <= max; size++) {
        const q = { mode, map: 'construto', level: 'normal' as const, size, minutes: 5 };
        const r = validateMatchRecipe(quickToPreset(q), { maxBots: PHONE, maxLocalHumans: 1, maxViewDistanceM: 90 });
        expect(r.ok && r.warnings, `${mode} ${size}`).toEqual([]);
      }
    }
  });
});
describe('presets de fábrica', () => {
  it('Vibe, Tryhard e Imortais: válidos, com nome e o atalho pelo nome', () => {
    const presets = factoryPresets();
    expect(presets.map((p) => p.name)).toEqual(['Vibe', 'Tryhard', 'Imortais', 'Sofá Zombies', 'Zombies Relâmpago']);
    for (const p of presets) {
      const r = validateMatchRecipe(p, { maxBots: PC, maxLocalHumans: 4, maxViewDistanceM: 140 });
      expect(r.ok && r.warnings).toEqual([]);
    }
    expect(presets[2]!.teams[1]!.bots).toEqual([{ ref: 'builtin:jorge-the-immortal', count: 6 }]);
    expect(presetShortcut(presets[2]!)).toEqual({ label: 'Imortais', caption: 'Times · 10 min ou 75 abates' });
    expect(presetShortcut(DEBUT_PRESET)).toEqual({ label: '4×4 De boa', caption: 'Times · 5 min ou 30 abates' });
    // M3 (fase 6c): os do Bobo Zombies.
    expect(presetShortcut(presets[3]!)).toEqual({ label: 'Sofá Zombies', caption: 'Zombies · 10 ondas' });
    expect(presetShortcut(presets[4]!)).toEqual({ label: 'Zombies Relâmpago', caption: 'Zombies · 5 ondas' });
    expect(presetShortcut({ ...presets[3]!, name: '' }).label).toBe('Base Abandonada');
    expect(presets[3]!.teams).toEqual([{ humans: 'all', bots: [{ ref: 'builtin:normal-bob', count: 3 }] }]);
  });
});
