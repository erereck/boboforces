import { DEBUT_PRESET, type MatchRecipe } from '@boboforces/format';
import {
  createLoadingModel,
  registerStrings,
  STRINGS_EDITORS_PT_BR,
  STRINGS_EXTRA_PT_BR,
  TITLE_CATEGORIES,
} from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { MENU_MAPS } from './maps.ts';
import { MORE_MODE_CARDS, moreModePreset } from './more-modes.ts';
import { presetChips } from './presets-ui.ts';
import { factoryPresets } from './quick-match.ts';
import {
  couchMatchView,
  homeSummary,
  createTitleHome,
  fillLoading,
  HOME_MOSAIC,
  HOME_UPDATE,
  HOME_POOL,
  HOME_SPIN_MS,
  homeCard,
  homeCategory,
  homeName,
  homeRecent,
  mapFactsLine,
} from './title-home.ts';
import { trainingPreset } from './training.ts';

registerStrings(STRINGS_EXTRA_PT_BR);
registerStrings(STRINGS_EDITORS_PT_BR);

/** M13 (frente D): a cola da casa, do sofá e do loading. */
describe('M13 (D): o que cada receita mostra', () => {
  it('cada card da Mais modos volta ao próprio card (a miniatura `mode:<card>`), com categoria, nome e frase', () => {
    for (const c of MORE_MODE_CARDS) {
      const r = c.id === 'training' ? trainingPreset() : moreModePreset(c.id);
      expect(r, c.id).not.toBeNull();
      const card = homeCard(r!);
      expect(card, c.id).toBe(c.id);
      expect(TITLE_CATEGORIES as readonly string[], c.id).toContain(homeCategory(card));
      const view = homeRecent(r!);
      expect(view.sprite).toBe(`mode:${c.id}`);
      expect(view.name.length, c.id).toBeGreaterThan(0);
      expect(view.pitch, c.id).not.toBe('');
      expect(view.chips[0], c.id).toBe(view.chips[0]!.trim());
    }
    expect(homeCard(moreModePreset('royaleGrande')!)).toBe('royaleGrande');
    expect(homeCard(DEBUT_PRESET)).toBe('warfare.tdm');
    expect(homeRecent(DEBUT_PRESET)).toMatchObject({
      name: 'Times',
      category: 'classics',
      pitch: 'Dois times; vence quem abater mais.',
      chips: ['Construto', '4 contra 4', '5 min ou 30 abates'],
    });
  });

  it('o nome do preset vem na frente ("Imortais", não "Times · Normal · 6 contra 6"); longo, cortado', () => {
    const [vibe, , immortals, couchZombies] = factoryPresets();
    expect(homeName(immortals!)).toBe('Imortais');
    expect(homeName(vibe!)).toBe('Vibe');
    expect(homeRecent(couchZombies!)).toMatchObject({ name: 'Sofá Zombies', sprite: 'mode:zombies' });
    // M13 (D, revisão): o preset "Modo: Variante" que repete o card fica com o nome do card; o resto, o do preset (o
    // corte do nome longo é pela largura, no layout).
    expect(homeName(moreModePreset('zombiesArmed')!)).toBe('Horda Armada');
    expect(homeName(moreModePreset('zombiesFortress')!)).toBe('Fortaleza: Fazenda');
    expect(homeName({ ...DEBUT_PRESET, name: '  Uma partida com um nome comprido demais  ' })).toBe(
      'Uma partida com um nome comprido demais',
    );
  });

  it('os chips: o 2º time vazio conta bobos; o Training é de 1 jogador; o Zombies leva as ondas', () => {
    expect(presetChips(moreModePreset('infection')!)).toEqual(['Construto', '8 bobos', '3 min']);
    expect(presetChips(moreModePreset('juggernautFixed')!)).toEqual(['Construto', '4 bobos']);
    expect(presetChips(trainingPreset())).toEqual(['Ringue', '1 jogador']);
    expect(presetChips(factoryPresets()[3]!)).toEqual(['Base Abandonada', '10 ondas']);
  });

  it('o sofá: o painel com o nome do preset e a posição; o Training diz "1 jogador"', () => {
    const list = factoryPresets();
    expect(couchMatchView(list, 2)).toEqual({ sprite: 'mode:warfare.tdm', name: 'Imortais', index: 2, count: 5 });
    expect(couchMatchView(list, 9)).toBeUndefined();
    expect(homeSummary(trainingPreset())).toBe('Bobo Training · Ringue · 1 jogador');
    expect(homeSummary(DEBUT_PRESET)).toBe('Times · De boa · 4 contra 4 · Construto');
    // O resumo começa pelo card (a Fortaleza é um Bobo Zombies) e o 2º time vazio conta bobos.
    expect(homeSummary(moreModePreset('zombiesFortress')!)).toBe('Fortaleza · 10 ondas · Fazenda');
    expect(homeSummary(moreModePreset('infection')!)).toBe('Infection · Normal · 8 bobos · Construto');
    expect(homeSummary(moreModePreset('gunGame')!)).toBe('Gun Game · Normal · 8 bobos · Construto');
  });

  it('as miniaturas da casa existem no catálogo (cards da Mais modos e os de sempre)', () => {
    const cards = new Set(['warfare.tdm', 'warfare.ffa', 'zombies', 'sandbox', ...MORE_MODE_CARDS.map((c) => c.id)]);
    for (const id of [...HOME_MOSAIC, ...HOME_POOL]) expect(cards.has(id.slice('mode:'.length)), id).toBe(true);
    expect(new Set(HOME_POOL).size).toBe(HOME_POOL.length);
  });
});

describe('M13 (D): a ficha do loading', () => {
  it('todo mapa do menu tem tamanho e resumo; a Fazenda é à noite', () => {
    // R37: a tabela é a do `map-facts.ts` (conferida com o .bfmap no `map-card.test.ts`).
    for (const map of MENU_MAPS) {
      expect(mapFactsLine(map), map).toMatch(/^\d+ × \d+ m/);
      expect(`map.about.${map}` in STRINGS_EXTRA_PT_BR, map).toBe(true);
    }
    expect(mapFactsLine('farm')).toBe('100 × 100 m, à noite');
    expect(mapFactsLine('nenhum')).toBe('');
  });

  it('a partida enche a ficha e a dica do modo; o Meu Bobo e a vitrine, não', () => {
    const m = createLoadingModel();
    const fortress = moreModePreset('zombiesFortress')!;
    fillLoading(m, 'play', fortress, 0x6b0b0);
    expect(m).toMatchObject({
      mapName: 'Fazenda',
      mode: 'zombiesFortress',
      mapSprite: 'map:farm',
      mapFacts: '100 × 100 m, à noite',
      mapAbout: 'Casa, terreiro, silos e celeiro.',
      modeName: 'Fortaleza',
      modePitch: 'Zumbis contra o gerador.',
    });
    expect(m.summary).not.toBe('');
    expect(m.tipKey).toMatch(/^loading\.tip\.(7|zombies1|zombies2|fortress)$/);
    // Um Todos contra todos nunca sorteia a dica do Zombies (o problema do levantamento).
    const ffa = { ...DEBUT_PRESET, mode: 'warfare.ffa', teams: [DEBUT_PRESET.teams[0]!] };
    for (let seed = 0; seed < 64; seed++) {
      fillLoading(m, 'play', ffa, seed * 0x9e37);
      expect(m.tipKey).not.toBe('loading.tip.7');
    }
    fillLoading(m, 'arsenal', null, 1);
    expect([m.mapName, m.mapSprite, m.mapFacts]).toEqual(['Arsenal', '', '']);
    fillLoading(m, 'wardrobe', null, 1);
    expect(m).toMatchObject({ mapName: 'Meu Bobo', mapSprite: '', modeName: '', summary: '', mode: '' });
    fillLoading(m, 'vitrine', null, 1);
    expect(m).toMatchObject({ mapName: 'Construto', mapSprite: 'map:construto', modeName: '' });
  });
});

describe('M13 (D): o estado vivo da casa', () => {
  it('o ◀ ▶ dá a volta; o foco e o giro pedem a tela de novo; com Reduzir efeitos, o giro para', () => {
    const home = createTitleHome();
    home.step(-1, 3);
    expect(home.index).toBe(2);
    home.step(1, 3);
    expect(home.index).toBe(0);
    expect(home.update('play', 16, false)).toBe(HOME_UPDATE.rebuild);
    expect(home.update('play', 16, false)).toBe(HOME_UPDATE.none);
    expect(home.update('surprise', 16, false)).toBe(HOME_UPDATE.rebuild);
    // O giro só troca as miniaturas (o `spinTitle`): não refaz a tela.
    let steps = 0;
    for (let i = 0; i < 30; i++) {
      const want = home.update('surprise', 16, false);
      expect(want).not.toBe(HOME_UPDATE.rebuild);
      if (want === HOME_UPDATE.spin) steps++;
    }
    expect(steps).toBe(Math.floor((30 * 16) / HOME_SPIN_MS));
    const spin = home.spin;
    for (let i = 0; i < 30; i++) expect(home.update('surprise', 16, true)).toBe(HOME_UPDATE.none);
    expect(home.spin).toBe(spin);
  });

  it('as últimas: só as que o aparelho roda, a estreia pela lista filtrada, refeitas só quando a lista muda', () => {
    const home = createTitleHome();
    const grande = moreModePreset('royaleGrande')!;
    const notGrande = (r: MatchRecipe): boolean => r.mode !== 'royale.grande';
    // Só o Grande no save (o backup do PC no celular): a casa é a da estreia ("Primeira partida").
    const onlyGrande = [grande];
    const first = home.recents(onlyGrande, notGrande, DEBUT_PRESET);
    expect(first.debut).toBe(true);
    expect(first.list).toEqual([DEBUT_PRESET]);
    // A mesma lista: as mesmas vistas (sem refazer os resumos a cada foco).
    expect(home.recents(onlyGrande, notGrande, DEBUT_PRESET)).toBe(first);
    const list = [moreModePreset('chaos')!, grande, ...factoryPresets()];
    const next = home.recents(list, notGrande, DEBUT_PRESET);
    expect(next.debut).toBe(false);
    expect(next.list.length).toBe(5);
    expect(next.views[0]!.name).toBe('Bobo Chaos');
    expect(next.list).not.toContain(grande);
  });
});
