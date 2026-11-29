import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { COLORS, createDrawList, pushRect, rgba, TEAM_PALETTE, withAlpha } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import {
  COLORBLIND_TEAM_COLORS,
  displayColorIndex,
  setColorblindTeams,
  teamColorIndex,
  teamColorIndexRaw,
  teamColorTable,
} from '../team-colors.ts';
import { teamName } from '../team-names.ts';
import { applyHudContrast, crosshairRgba, HIGH_CONTRAST_LOW_TEXT, HIGH_CONTRAST_PLATE } from './hud-access.ts';

/** M13 (Q4): a retícula, o alto contraste e as cores dos times para daltônicos. */

describe('M13 (Q4): a HUD de alto contraste', () => {
  it('as plaquinhas a 92%, as sombras mais fortes e o texto apagado clareia (sem virar o branco); o resto não muda', () => {
    const list = createDrawList(16);
    pushRect(list, 0, 0, 10, 10, COLORS.hudFundo);
    pushRect(list, 0, 0, 10, 10, withAlpha(COLORS.bunker, 0.6));
    pushRect(list, 0, 0, 10, 10, withAlpha(COLORS.textoBaixo, 0.5));
    pushRect(list, 0, 0, 10, 10, COLORS.acao);
    pushRect(list, 0, 0, 10, 10, COLORS.hudFundo);
    applyHudContrast(list, 1);
    expect(list.colors[0]).toBe(COLORS.hudFundo);
    expect((list.colors[1]! & 0xff) / 255).toBeGreaterThan(0.75);
    // M13 (Q4, revisão): o apagado continua diferente do branco (o morto no Tab, o X cinza, as granadas zeradas).
    expect(list.colors[2]).toBe(withAlpha(rgba(HIGH_CONTRAST_LOW_TEXT), 0.5));
    expect(list.colors[2]).not.toBe(withAlpha(COLORS.texto, 0.5));
    expect(list.colors[3]).toBe(COLORS.acao);
    expect(list.colors[4]).toBe(withAlpha(COLORS.bunker, HIGH_CONTRAST_PLATE));
  });

  it('a cor da retícula: a branca de sempre por padrão, e nenhuma é o âmbar do acerto', () => {
    expect(crosshairRgba(undefined)).toBe(COLORS.texto);
    expect(crosshairRgba('white')).toBe(COLORS.texto);
    for (const c of ['cyan', 'green', 'magenta'] as const) {
      expect(crosshairRgba(c)).not.toBe(COLORS.acao);
      expect(crosshairRgba(c)).not.toBe(COLORS.texto);
    }
  });
});

describe('M13 (Q4): os times para daltônicos', () => {
  const recipe: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'construto',
    seed: 1,
    teams: [{ humans: 1, bots: [] }, { bots: [] }, { bots: [] }, { bots: [] }],
  };

  it('o Verde e o Roxo viram Ciano e Vermelho (a cor e o nome); o Laranja e o Azul ficam; a cor do Sandbox fica', () => {
    try {
      setColorblindTeams(true);
      expect([0, 1, 2, 3].map((tm) => teamColorIndex(recipe, tm))).toEqual([...COLORBLIND_TEAM_COLORS]);
      expect(teamColorTable(recipe)).toEqual([0, 1, 7, 4].map((i) => TEAM_PALETTE[i]));
      expect([teamName(recipe, 2), teamName(recipe, 3)]).toEqual(['Ciano', 'Vermelho']);
      const sandbox: MatchRecipe = {
        ...recipe,
        mode: 'sandbox',
        teams: [{ humans: 1, bots: [], color: 2 }, { bots: [] }],
      };
      expect(teamColorIndex(sandbox, 0)).toBe(2);
    } finally {
      setColorblindTeams(false);
    }
    expect([0, 1, 2, 3].map((tm) => teamColorIndex(recipe, tm))).toEqual([0, 1, 2, 3]);
  });

  it('revisão: a sala online manda a cor sem o modo (cru) e cada aparelho mostra com o dele', () => {
    try {
      setColorblindTeams(true);
      expect([0, 1, 2, 3].map((tm) => teamColorIndexRaw(recipe, tm))).toEqual([0, 1, 2, 3]);
      expect([0, 1, 2, 3].map((tm) => displayColorIndex(tm, tm))).toEqual([...COLORBLIND_TEAM_COLORS]);
      // A cor escolhida no Sandbox (o Rosa no time 3) fica.
      expect(displayColorIndex(2, 6)).toBe(6);
    } finally {
      setColorblindTeams(false);
    }
    expect(displayColorIndex(2, 2)).toBe(2);
  });
});
