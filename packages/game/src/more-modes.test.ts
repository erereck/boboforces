import { PLATFORM_PROFILES, recipeLimitsFor, validateMatchRecipe } from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { MAP_MODES, type MenuMap } from './maps.ts';
import { MORE_MODE_CARDS, moreModePreset } from './more-modes.ts';
import { STORAGE_RECIPE_LIMITS } from './save-store.ts';

/**
 * M7 (fase 8): cada card da antiga página Mais modos tem uma receita válida (o BoboStrike, o Royale e, desde o M10, o Bobo
 * Paintball, no mapa deles).
 */
describe('os cards da página Mais modos', () => {
  it('cada receita passa no validador (o Bobo Training tem a tela dele)', () => {
    for (const card of MORE_MODE_CARDS) {
      if (card.id === 'training') continue;
      const r = moreModePreset(card.id);
      expect(r, card.id).not.toBeNull();
      const v = validateMatchRecipe(r, STORAGE_RECIPE_LIMITS);
      expect(v.ok, card.id).toBe(true);
      // Os modos de mapa próprio (os de festa jogam no Construto sem estar no meta.modes dele).
      if (r!.mode === 'strike' || r!.mode === 'royale.mini' || r!.mode === 'paintball') {
        expect(MAP_MODES[r!.map as MenuMap], card.id).toContain(r!.mode);
      }
    }
  });

  it('M10 (fase 4): o Bobo Chaos nos Times da Estação Lunar, com a Roleta', () => {
    const r = moreModePreset('chaos')!;
    expect(r.map).toBe('moonbase');
    expect(r.chaos).toEqual({});
    expect(MAP_MODES[r.map as MenuMap]).toContain(r.mode);
  });

  it('o Bobo Royale: solo na Ilha Tropical, 24 participantes', () => {
    const r = moreModePreset('royale')!;
    expect(r.mode).toBe('royale.mini');
    expect(r.map).toBe('island');
    expect(r.royale).toEqual({ squad: 'solo' });
    expect(r.teams[0]!.bots[0]!.count + 1).toBe(24);
  });
});

// M13 (E, AN1/AN3): a tela Mais modos saiu (o liga/desliga do Aquário virou o ASSISTIR do briefing, e o "Grande" virou
// card do hub): ficam as receitas.
describe('M11 (fase 5): o Bobo Royale Grande', () => {
  it('a receita: solo no Arquipélago, 48 participantes; o PC joga inteira, o celular e o Switch recusam', () => {
    const r = moreModePreset('royaleGrande')!;
    expect(r.mode).toBe('royale.grande');
    expect(r.map).toBe('archipelago');
    expect(r.royale).toEqual({ squad: 'solo' });
    expect(r.teams[0]!.bots[0]!.count + 1).toBe(48);
    expect(MAP_MODES[r.map as MenuMap]).toContain(r.mode);
    const pc = validateMatchRecipe(r, recipeLimitsFor(PLATFORM_PROFILES.pc));
    expect(pc.ok && pc.value.teams[0]!.bots[0]!.count).toBe(47);
    for (const id of ['mobile', 'switch1p'] as const) {
      const v = validateMatchRecipe(r, recipeLimitsFor(PLATFORM_PROFILES[id]));
      expect(v.ok, id).toBe(false);
    }
  });
});
