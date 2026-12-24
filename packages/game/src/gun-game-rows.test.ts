import { GUN_GAME_LADDERS, validateMatchRecipe, type MatchRecipe } from '@boboforces/format';
import { registerStrings, STRINGS_EXTRA_PT_BR, t } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import {
  customCanReset,
  customHelp,
  customRows,
  customSide,
  customTabs,
  SIDE_LINE_CHARS,
  stepCustom,
  type CustomLimits,
  type CustomTab,
} from './custom-match.ts';
import { buildLadder } from './gun-game.ts';
import { ladderAbout, ladderLine, ladderPhrase, ladderSide } from './gun-game-rows.ts';
import { LADDER_TIME_S, moreModePreset, withLadder } from './more-modes.ts';
import { quickToPreset } from './quick-match.ts';
import { STORAGE_RECIPE_LIMITS } from './save-store.ts';

registerStrings(STRINGS_EXTRA_PT_BR);

const PC: CustomLimits = { maxBots: 40, maxViewM: 140 };
const gun = moreModePreset('gunGame')!;
const ids = (tab: CustomTab, r: MatchRecipe): string[] => customRows(tab, r).map((x) => x.id);
const value = (tab: CustomTab, r: MatchRecipe, id: string): string =>
  customRows(tab, r)
    .find((x) => x.id === id)!
    .value(r, PC);

describe('M14 (T): o Gun Game na Personalizada', () => {
  it('as linhas da escada entram e as que não valem saem (só no Gun Game)', () => {
    expect(ids('match', gun)).toEqual([
      'mode',
      'map',
      'level',
      'ladder',
      'killsPerLevel',
      'stab',
      'catchUp',
      'time',
      'view',
    ]);
    const tdm = quickToPreset({ mode: 'warfare.ffa', map: 'construto', level: 'normal', size: 7, minutes: 5 });
    const dead = ['score', 'pickups', 'allowed', 'swapOnKill'];
    const all = (r: MatchRecipe): string[] => customTabs(r).flatMap((tab) => ids(tab, r));
    for (const id of dead) {
      expect(all(gun), id).not.toContain(id);
      expect(all(tdm), id).toContain(id);
    }
    for (const id of ['ladder', 'killsPerLevel', 'stab', 'catchUp']) expect(all(tdm), id).not.toContain(id);
  });

  it('cada linha anda, a receita passa no validador, e o padrão não deixa resto', () => {
    let r = gun;
    const names: string[] = [];
    for (const kind of GUN_GAME_LADDERS) {
      expect(r.gunGame!.ladder).toBe(kind);
      expect(r.match!.timeLimitS).toBe(LADDER_TIME_S[kind]);
      names.push(value('match', r, 'ladder'));
      const checked = validateMatchRecipe(r, STORAGE_RECIPE_LIMITS);
      expect(checked.ok && checked.warnings, kind).toEqual([]);
      r = stepCustom('match', r, 'ladder', 1, PC);
    }
    expect(names).toEqual(['Sorteada', 'Clássica', 'Relâmpago', 'Maluca', 'Arsenal completo']);
    expect(r).toEqual(gun);
    expect(stepCustom('match', gun, 'ladder', -1, PC).gunGame!.ladder).toBe('full');

    expect(value('match', gun, 'killsPerLevel')).toBe('1');
    const two = stepCustom('match', gun, 'killsPerLevel', 1, PC);
    expect(two.gunGame).toEqual({ ladder: 'random', killsPerLevel: 2 });
    expect(stepCustom('match', gun, 'killsPerLevel', -1, PC).gunGame!.killsPerLevel).toBe(3);
    expect(stepCustom('match', two, 'killsPerLevel', -1, PC)).toEqual(gun);
    for (const id of ['stab', 'catchUp'] as const) {
      expect(value('match', gun, id)).toBe('Ligado');
      const off = stepCustom('match', gun, id, 1, PC);
      expect(off.gunGame).toEqual({ ladder: 'random', [id]: false });
      expect(value('match', off, id)).toBe('Desligado');
      expect(stepCustom('match', off, id, 1, PC)).toEqual(gun);
    }
  });

  it('"Voltar ao padrão" desfaz a escada, as regras e o tempo dela', () => {
    expect(customCanReset('match', gun)).toBe(false);
    let r = stepCustom('match', gun, 'ladder', -1, PC);
    r = stepCustom('match', r, 'stab', 1, PC);
    r = stepCustom('match', r, 'killsPerLevel', 1, PC);
    expect(customCanReset('match', r)).toBe(true);
    expect(stepCustom('match', r, 'reset', 0, PC)).toEqual(gun);
  });

  it('uma partida salva de antes do M14 (a lista à mão): diz isso, mostra as armas e troca por uma opção', () => {
    const { gunGame: _none, ...old } = gun;
    expect(value('match', old, 'ladder')).toBe('Desta partida');
    const side = customSide(old, 'row:ladder', PC);
    expect(side.lines.join(' · ').split(' · ')).toEqual(
      old.weapons!.ladder!.map((id) => t(`weapon.${id}` as Parameters<typeof t>[0])),
    );
    expect(stepCustom('match', old, 'ladder', 1, PC).gunGame).toEqual({ ladder: 'random' });
    expect(stepCustom('match', old, 'reset', 0, PC)).toEqual(gun);
  });

  it('as frases dizem o tamanho certo de cada escada, e a ficha, as armas dela na ordem', () => {
    const tabs = customTabs(gun);
    const weaponsTab = `tab:${tabs.indexOf('weapons')}`;
    expect(customHelp(tabs, weaponsTab, gun)).toBe('A arma é a do nível; aqui, a munição, o dano e a mira.');
    const ffa = quickToPreset({ mode: 'warfare.ffa', map: 'construto', level: 'normal', size: 7, minutes: 5 });
    expect(customHelp(tabs, weaponsTab, ffa)).toContain('Quais armas');
    for (const kind of GUN_GAME_LADDERS) {
      const r = withLadder(gun, kind);
      const ladder = buildLadder(kind, 7);
      expect(ladderLine(kind), kind).toContain(`${ladder.length} armas`);
      expect(customHelp(tabs, 'row:ladder', r)).toBe(`${ladderPhrase(kind).slice(0, -1)}; ${ladderAbout(kind)}.`);
      const side = customSide(r, 'row:ladder', PC);
      expect(side.sprite).toBeUndefined();
      for (const line of side.lines) expect(line.length, line).toBeLessThanOrEqual(SIDE_LINE_CHARS);
      if (kind === 'random' || kind === 'full') expect(side.lines[0]).toContain(String(ladder.length));
      else {
        expect(ladderSide(r, (lines) => [...lines]).lines[0]!.split(' · ')).toEqual(
          ladder.map((id) => t(`weapon.${id}` as Parameters<typeof t>[0])),
        );
      }
    }
    // Mais abates por nível, mais tempo.
    expect(ladderAbout('random')).toBe('uns 4 min');
    expect(ladderAbout('random', 3)).toBe('uns 10 min');
    // Fora do Gun Game, a ficha do mapa.
    const map = customSide(gun, 'row:map', PC);
    expect(map.sprite).toBe('map:construto');
    expect(map.lines).not.toContain('Armas no chão');
  });
});
