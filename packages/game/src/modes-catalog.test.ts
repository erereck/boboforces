import {
  BOT_LEVELS,
  builtinBotRef,
  GUN_GAME_LADDERS,
  PLATFORM_PROFILES,
  presetLevel,
  recipeLimitsFor,
  selectPlatformProfile,
  validateMatchRecipe,
  type MatchRecipe,
  type PlatformFamily,
} from '@boboforces/format';
import { registerStrings, STRINGS_EDITORS_PT_BR, STRINGS_EXTRA_PT_BR, STRINGS_ONLINE_PT_BR } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { MAP_MODES, type MenuMap } from './maps.ts';
import {
  BRIEF_ROWS,
  briefLine,
  briefRecipe,
  briefValue,
  buildHub,
  cardForRecipe,
  durationText,
  entryChips,
  HUB_MODE_IDS,
  ROOM_HUB_IDS,
  roomPlays,
  settingsFor,
  sizeRange,
  stepBrief,
  type BriefSettings,
  type HubEntry,
} from './modes-catalog.ts';
import { LADDER_TIME_S, MORE_MODE_CARDS, moreModePreset, withLadder } from './more-modes.ts';
import { roomPreset } from './online-presets.ts';
import { factoryPresets, quickToPreset } from './quick-match.ts';
import { STORAGE_RECIPE_LIMITS } from './save-store.ts';

registerStrings(STRINGS_EXTRA_PT_BR);
registerStrings(STRINGS_EDITORS_PT_BR);

const FAMILIES: readonly PlatformFamily[] = ['pc', 'mobile', 'switch'];
const limitsOf = (family: PlatformFamily) => ({ maxBots: selectPlatformProfile(family, 1).maxBots });
const entries = (family: PlatformFamily, recent: MatchRecipe[] = [], favorites: MatchRecipe[] = []): HubEntry[] =>
  buildHub({ family, recent, favorites }).flatMap((s) => s.entries);
const ids = (family: PlatformFamily): string[] => entries(family).map((e) => e.id);

/** Todas as combinações das linhas (cada mapa × a ponta de baixo e a de cima dos bots × cada duração × 2 níveis). */
function combos(e: HubEntry, family: PlatformFamily): BriefSettings[] {
  const limits = limitsOf(family);
  const base = settingsFor(e, 'normal', limits);
  const out: BriefSettings[] = [];
  const maps = e.maps.length > 0 ? e.maps : [base.map];
  for (const map of maps) {
    const range = sizeRange(e, map, limits);
    for (const size of new Set([range.min, range.max, base.size])) {
      let s: BriefSettings = { ...base, map, size };
      const seen = new Set<number>();
      for (let k = 0; k < 8 && !seen.has(s.minutes); k++) {
        seen.add(s.minutes);
        for (const level of ['vibe', 'tryhard'] as const) out.push({ ...s, level });
        s = stepBrief(e, s, 'minutes', 1, limits);
      }
    }
  }
  return out;
}

describe('M13 (C): o catálogo dos modos', { timeout: 60_000 }, () => {
  it('as fileiras e os cards do desenho, na ordem (o Royale Grande só no PC)', () => {
    const pc = buildHub({ family: 'pc', recent: [], favorites: [] });
    expect(pc.map((s) => s.category)).toEqual(['classics', 'party', 'survival', 'create', 'ready']);
    const of = (c: string) => pc.find((s) => s.category === c)!.entries.map((e) => e.id);
    expect(of('classics')).toEqual(['warfare.tdm', 'warfare.ffa', 'zombies', 'warfare.domination', 'strike']);
    expect(of('party')).toEqual(['gunGame', 'paintball', 'infection', 'chaos', 'juggernaut', 'juggernautFixed']);
    expect(of('survival')).toEqual(['zombiesFortress', 'zombiesArmed', 'royale', 'royaleGrande']);
    expect(of('create')).toEqual(['training', 'arsenal', 'custom', 'sandbox', 'surprise']);
    expect(of('ready')).toHaveLength(factoryPresets().length);
    // Nenhum modo fica escondido: os 17 modos (com o Sandbox) mais o Arsenal (M14), a Personalizada e o Surpreenda-me.
    expect(HUB_MODE_IDS).toHaveLength(20);
    for (const card of MORE_MODE_CARDS) expect(HUB_MODE_IDS, card.id).toContain(card.id);
    expect(ids('pc')).toContain('royaleGrande');
    expect(ids('mobile')).not.toContain('royaleGrande');
    expect(ids('switch')).not.toContain('royaleGrande');
    const grande = entries('pc').find((e) => e.id === 'royaleGrande')!;
    expect(grande.pcOnly).toBe(true);
    expect(entryChips(grande, null, 'pc')).toEqual(['Só no PC']);
  });

  it('M13 (E): o hub da sala do Online: os cards que ela joga, com as receitas dela, em toda combinação', () => {
    registerStrings(STRINGS_ONLINE_PT_BR);
    const gun = moreModePreset('gunGame')!;
    const tdm = quickToPreset({ mode: 'warfare.tdm', map: 'port', level: 'tryhard', size: 5, minutes: 10 });
    const room = (family: PlatformFamily): HubEntry[] =>
      buildHub({
        family,
        recent: [moreModePreset('infection')!, gun, tdm],
        favorites: [moreModePreset('paintball')!],
        room: true,
      }).flatMap((s) => s.entries);
    const pc = room('pc');
    const modes = pc.filter((e) => e.category !== 'continue' && e.category !== 'ready').map((e) => e.id);
    expect(modes).toEqual(ROOM_HUB_IDS);
    expect(room('mobile').map((e) => e.id)).not.toContain('royaleGrande');
    // O Continuar só com o que a sala joga; os Prontos (Times e Zombies) todos.
    expect(pc.filter((e) => e.category === 'continue').map((e) => e.recipe)).toEqual([gun, tdm]);
    expect(pc.filter((e) => e.category === 'ready')).toHaveLength(factoryPresets().length);
    const limits = limitsOf('pc');
    const at = (id: string): MatchRecipe => {
      const e = pc.find((x) => x.id === id)!;
      return briefRecipe(e, settingsFor(e, 'normal', limits), limits)!;
    };
    // As receitas de antes da sala (o X1, o Bobo Zombies coop com 3 de apoio, o Royale e o Grande em duplas).
    expect(at('x1')).toEqual(roomPreset('x1'));
    expect(at('zombies')).toEqual(roomPreset('zombies'));
    expect(at('royale')).toEqual(roomPreset('royale'));
    expect(at('royaleGrande')).toEqual(roomPreset('royaleGrande'));
    expect(pc.find((e) => e.id === 'x1')!.sprite).toBe('map:ringue');
    for (const e of pc) {
      // Ninguém mostra o sofá (cada um joga no aparelho dele).
      expect(e.couch, e.id).toBe(1);
      expect(
        entryChips(e, null, 'pc').some((c) => c.startsWith('Sofá')),
        e.id,
      ).toBe(false);
      if (e.kind === 'custom' || e.kind === 'surprise') continue;
      for (const s of combos(e, 'pc')) {
        const r = briefRecipe(e, s, limits)!;
        const tag = `${e.id} ${s.map} ${s.size} ${s.minutes}`;
        expect(validateMatchRecipe(r, STORAGE_RECIPE_LIMITS).ok, tag).toBe(true);
        expect(roomPlays(r), tag).toBe(true);
      }
    }
  });

  it('cada entrada tem nome, frase e miniatura; a de modo abre uma receita válida em toda combinação, em cada aparelho', () => {
    for (const family of FAMILIES) {
      const profile = recipeLimitsFor(selectPlatformProfile(family, 1));
      for (const e of entries(family)) {
        expect(e.name, e.id).not.toBe('');
        expect(e.line, e.id).not.toBe('');
        expect(e.line, e.id).not.toMatch(/^hub\./);
        expect(e.sprite, e.id).toMatch(/^(mode|map):/);
        if (e.kind !== 'mode' && e.kind !== 'recipe') {
          expect(briefRecipe(e, settingsFor(e, 'normal', limitsOf(family)), limitsOf(family))).toBeNull();
          continue;
        }
        expect(e.rows[0], e.id).toBe('map');
        expect(e.maps.length, e.id).toBeGreaterThan(0);
        for (const s of combos(e, family)) {
          const r = briefRecipe(e, s, limitsOf(family))!;
          const tag = `${family} ${e.id} ${s.map} ${s.size} ${s.minutes}`;
          expect(validateMatchRecipe(r, STORAGE_RECIPE_LIMITS).ok, tag).toBe(true);
          expect(validateMatchRecipe(r, profile).ok, tag).toBe(true);
          expect(r.map, tag).toBe(s.map);
          // O mapa tem o modo (os de festa jogam nos mapas do TDM e do FFA; o Juggernaut fica no Construto).
          if (r.mode !== 'juggernaut') expect(MAP_MODES[r.map as MenuMap], tag).toContain(r.mode);
          for (const row of e.rows) expect(briefValue(e, s, row), tag).not.toBe('');
          // A receita volta ao mesmo card (a miniatura e o foco da próxima vez).
          expect(cardForRecipe(r), tag).toBe(e.card);
        }
      }
    }
  });

  it('as receitas de série: as da Mais modos e a Partida Rápida generalizada', () => {
    const limits = limitsOf('pc');
    const at = (id: string): MatchRecipe => {
      const e = entries('pc').find((x) => x.id === id)!;
      return briefRecipe(e, settingsFor(e, 'normal', limits), limits)!;
    };
    for (const card of MORE_MODE_CARDS) {
      if (card.id === 'training') continue;
      expect(at(card.id), card.id).toEqual(moreModePreset(card.id));
    }
    expect(at('warfare.tdm')).toEqual(
      quickToPreset({ mode: 'warfare.tdm', map: 'construto', level: 'normal', size: 4, minutes: 5 }),
    );
    expect(at('zombies').map).toBe('base');
    expect(at('training').mode).toBe('training');
    expect(at('sandbox').mode).toBe('sandbox');
  });

  it('M14 (T): a linha Escada do Gun Game no lugar da Duração: a frase, o tempo e a receita de cada uma', () => {
    const limits = limitsOf('pc');
    const gun = entries('pc').find((e) => e.id === 'gunGame')!;
    expect(gun.rows).toEqual(['map', 'level', 'size', 'ladder']);
    let s = settingsFor(gun, 'normal', limits);
    const seen: string[] = [];
    const lines = new Set<string>();
    for (const kind of GUN_GAME_LADDERS) {
      expect(s.ladder).toBe(kind);
      const r = briefRecipe(gun, s, limits)!;
      expect(r.gunGame).toEqual({ ladder: kind });
      expect(r.match!.timeLimitS).toBe(LADDER_TIME_S[kind]);
      expect(durationText(r)).toMatch(/^uns \d+ min$/);
      seen.push(briefValue(gun, s, 'ladder'));
      lines.add(briefLine(gun, s));
      s = stepBrief(gun, s, 'ladder', 1, limits);
    }
    expect(s.ladder).toBe('random');
    expect(stepBrief(gun, s, 'ladder', -1, limits).ladder).toBe('full');
    expect(seen).toEqual(['Sorteada', 'Clássica', 'Relâmpago', 'Maluca', 'Arsenal completo']);
    expect(lines.size).toBe(5);
    expect(briefLine(gun, s)).toBe(gun.line);
    // A última partida abre com a escada dela; a lista à mão de uma partida antiga, na Sorteada.
    const full = withLadder(moreModePreset('gunGame')!, 'full');
    expect(settingsFor(gun, 'normal', limits, full).ladder).toBe('full');
    const { gunGame: _none, ...old } = full;
    expect(settingsFor(gun, 'normal', limits, old).ladder).toBe('random');
    // Com outro tempo escolhido na Personalizada, o resumo diz o tempo.
    expect(durationText({ ...full, match: { ...full.match, timeLimitS: 300 } })).toBe('5 min');
  });

  it('as linhas: os mapas dão a volta, o tamanho cabe no mapa novo, o nível para nas pontas', () => {
    const limits = limitsOf('pc');
    const tdm = entries('pc').find((e) => e.id === 'warfare.tdm')!;
    let s: BriefSettings = { ...settingsFor(tdm, 'normal', limits), size: 10 };
    const maps = new Set<string>();
    for (let i = 0; i < tdm.maps.length; i++) {
      s = stepBrief(tdm, s, 'map', 1, limits);
      maps.add(s.map);
      expect(s.size, s.map).toBeLessThanOrEqual(sizeRange(tdm, s.map, limits).max);
    }
    expect(maps.size).toBe(tdm.maps.length);
    // O Ringue leva 4 contra 4 (7 bots).
    expect(sizeRange(tdm, 'ringue', limits).max).toBe(4);
    s = { ...s, level: 'tryhard' };
    expect(stepBrief(tdm, s, 'level', 1, limits).level).toBe('tryhard');
    expect(stepBrief(tdm, { ...s, level: 'vibe' }, 'level', -1, limits).level).toBe('vibe');
    // O Jugg Fixo: no máximo 7 bots (uma rodada por bobo).
    const fixed = entries('pc').find((e) => e.id === 'juggernautFixed')!;
    expect(sizeRange(fixed, 'construto', limits).max).toBe(7);
    // O BoboStrike: até 5 contra 5 na Base Bobo.
    const strike = entries('pc').find((e) => e.id === 'strike')!;
    expect(sizeRange(strike, 'airbase', limits)).toEqual({ min: 1, max: 5 });
    // No celular, os Times cabem no teto de 12 bots.
    const phone = entries('mobile').find((e) => e.id === 'warfare.tdm')!;
    expect(sizeRange(phone, 'construto', limitsOf('mobile')).max).toBe(6);
  });

  it('o nível que segue: um nível vale para todos os cards de modo com bots de nível', () => {
    const limits = limitsOf('pc');
    for (const e of entries('pc')) {
      if (e.kind !== 'mode' || !e.rows.includes('level')) continue;
      const r = briefRecipe(e, settingsFor(e, 'chill', limits), limits)!;
      expect(presetLevel(r), e.id).toBe('chill');
    }
  });

  it('as linhas abrem como a última partida daquele card (como a Partida Rápida)', () => {
    const limits = limitsOf('pc');
    const tdm = entries('pc').find((e) => e.id === 'warfare.tdm')!;
    const last = quickToPreset({ mode: 'warfare.tdm', map: 'port', level: 'sweaty', size: 6, minutes: 15 });
    expect(settingsFor(tdm, 'normal', limits, last)).toEqual({ map: 'port', level: 'normal', size: 6, minutes: 15 });
    const zombies = entries('pc').find((e) => e.id === 'zombies')!;
    const blitz = factoryPresets()[4]!;
    expect(settingsFor(zombies, 'normal', limits, blitz)).toMatchObject({ map: 'base', minutes: 5, size: 0 });
  });

  it('Continuar: as últimas e os favoritos (sem repetir), com o nome do card ou o dado; o mapa só onde cabe', () => {
    const gun = moreModePreset('gunGame')!;
    const fortress = moreModePreset('zombiesFortress')!;
    const sixes = quickToPreset({ mode: 'warfare.tdm', map: 'port', level: 'chill', size: 6, minutes: 5 });
    const fav: MatchRecipe = { ...sixes, name: 'Sexta no Porto' };
    const grande = moreModePreset('royaleGrande')!;
    const pc = buildHub({ family: 'pc', recent: [gun, fortress, sixes, grande], favorites: [fav, fav] });
    const cont = pc.find((s) => s.category === 'continue')!.entries;
    expect(cont.map((e) => e.name)).toEqual(['Gun Game', 'Fortaleza', 'Times', 'Royale Grande', 'Sexta no Porto']);
    expect(cont.map((e) => e.id)).toEqual(['recent:0', 'recent:1', 'recent:2', 'recent:3', 'fav:0']);
    // O Grande de um backup do PC some no celular.
    const phone = buildHub({ family: 'mobile', recent: [gun, grande], favorites: [] });
    expect(phone[0]!.entries.map((e) => e.name)).toEqual(['Gun Game']);
    // R37: a miniatura do modo em qualquer mapa (como a vitrine da casa).
    expect(cont[0]!.sprite).toBe('mode:gunGame');
    expect(cont[2]!.sprite).toBe('mode:warfare.tdm');
    // 6 contra 6 não cabe no Ringue (4 contra 4): o mapa não entra na tira.
    expect(cont[2]!.maps).not.toContain('ringue');
    expect(cont[2]!.rows).toEqual(['map', 'level']);
    // A receita do recente joga como estava (o nível do briefing por cima).
    const limits = limitsOf('pc');
    const s = settingsFor(cont[2]!, 'normal', limits);
    expect(s.level).toBe('chill');
    expect(briefRecipe(cont[2]!, s, limits)).toEqual(sixes);
    const moved = briefRecipe(cont[1]!, { ...settingsFor(cont[1]!, 'normal', limits), map: 'posto' }, limits)!;
    expect(moved.map).toBe('posto');
    expect(moved.name).toBe('Fortaleza: Posto Avançado');
    // Os prontos: o nome dado e a tira dos mapas do modo.
    const ready = pc.find((s2) => s2.category === 'ready')!.entries;
    expect(ready.map((e) => e.name)).toEqual(factoryPresets().map((r) => r.name));
    expect(ready[0]!.maps.length).toBeGreaterThan(1);
  });

  it('os chips: o mapa, o tamanho, o nível, o sofá e o "Só no PC"; no celular, sem sofá', () => {
    const limits = limitsOf('pc');
    const strike = entries('pc').find((e) => e.id === 'strike')!;
    const r = briefRecipe(strike, settingsFor(strike, 'normal', limits), limits);
    expect(entryChips(strike, r, 'pc')).toEqual(['Base Bobo', '5 contra 5', 'Bots Normal', 'Sofá: até 4']);
    expect(entryChips(strike, r, 'mobile')).toEqual(['Base Bobo', '5 contra 5', 'Bots Normal']);
    const training = entries('pc').find((e) => e.id === 'training')!;
    expect(entryChips(training, briefRecipe(training, settingsFor(training, 'normal', limits), limits), 'pc')).toEqual([
      'Ringue',
      '1 jogador',
    ]);
    const inf = entries('pc').find((e) => e.id === 'infection')!;
    expect(entryChips(inf, briefRecipe(inf, settingsFor(inf, 'normal', limits), limits), 'pc')[1]).toBe('8 bobos');
    // Revisão: o Bobo Royale pelo teto do aparelho (24 no PC; 13 no celular, que corta em 12 bots).
    for (const [family, n] of [
      ['pc', 24],
      ['mobile', 13],
    ] as const) {
      const royale = entries(family).find((e) => e.id === 'royale')!;
      const rr = briefRecipe(royale, settingsFor(royale, 'normal', limitsOf(family)), limitsOf(family));
      expect(entryChips(royale, rr, family)[1], family).toBe(`${n} bobos`);
      expect(royale.line, family).toMatch(new RegExp(`^${n} bobos`));
    }
  });

  it('revisão: um card do Continuar joga a partida como ela foi (os níveis misturados ficam)', () => {
    const limits = limitsOf('pc');
    const mixed: MatchRecipe = {
      ...quickToPreset({ mode: 'warfare.tdm', map: 'port', level: 'tryhard', size: 4, minutes: 5 }),
      teams: [
        { humans: 'all', bots: [{ ref: builtinBotRef('vibe'), count: 3 }] },
        { bots: [{ ref: builtinBotRef('tryhard'), count: 4 }] },
      ],
    };
    const armed = moreModePreset('zombiesArmed')!;
    const fortress = moreModePreset('zombiesFortress')!;
    const cont = buildHub({ family: 'pc', recent: [mixed, armed, fortress], favorites: [] })[0]!.entries;
    for (const [i, r] of [mixed, armed, fortress].entries()) {
      expect(briefRecipe(cont[i]!, settingsFor(cont[i]!, 'chill', limits), limits), r.mode).toEqual(r);
    }
    // Um nível escolhido no briefing põe todos os bots de nível nele (como o Mais fácil/Mais difícil).
    const easier = briefRecipe(cont[0]!, { ...settingsFor(cont[0]!, 'chill', limits), level: 'chill' }, limits)!;
    expect(easier.teams.flatMap((tm) => tm.bots.map((b) => b.ref))).toEqual([
      builtinBotRef('chill'),
      builtinBotRef('chill'),
    ]);
    // A Fortaleza só muda de nome quando muda de mapa.
    expect(briefRecipe(cont[2]!, settingsFor(cont[2]!, 'chill', limits), limits)!.name).toBe(fortress.name);
  });

  it('revisão: a duração em pontos no Domination e no Juggernaut; o objetivo do Sandbox; "1 bot"', () => {
    const limits = limitsOf('pc');
    const recipeOf = (id: string): MatchRecipe => {
      const e = entries('pc').find((x) => x.id === id)!;
      return briefRecipe(e, settingsFor(e, 'normal', limits), limits)!;
    };
    expect(durationText(recipeOf('warfare.domination'))).toBe('10 min ou 200 pontos');
    expect(durationText(recipeOf('juggernaut'))).toBe('10 min ou 150 pontos');
    expect(durationText(recipeOf('warfare.tdm'))).toBe('5 min ou 30 abates');
    const sandbox = recipeOf('sandbox');
    expect(durationText(sandbox)).toBe('10 min ou 75 abates');
    expect(durationText({ ...sandbox, sandbox: { objective: 'none' } })).toBe('');
    expect(durationText({ ...sandbox, sandbox: { objective: 'elimination' } })).toBe('10 min');
    const ffa = entries('pc').find((e) => e.id === 'warfare.ffa')!;
    expect(briefValue(ffa, { ...settingsFor(ffa, 'normal', limits), size: 1 }, 'size')).toBe('1 bot');
    expect(briefValue(ffa, { ...settingsFor(ffa, 'normal', limits), size: 2 }, 'size')).toBe('2 bots');
  });

  it('cardForRecipe: o card de cada receita (as variantes e as festas; os modos que o menu não tem, nenhum)', () => {
    expect(cardForRecipe(moreModePreset('juggernautFixed')!)).toBe('juggernautFixed');
    expect(cardForRecipe(moreModePreset('zombiesArmed')!)).toBe('zombiesArmed');
    expect(cardForRecipe(moreModePreset('chaos')!)).toBe('chaos');
    const ffa = quickToPreset({ mode: 'warfare.ffa', map: 'port', level: 'normal', size: 5, minutes: 5 });
    expect(cardForRecipe(ffa)).toBe('warfare.ffa');
    expect(cardForRecipe({ ...ffa, mode: 'outro' })).toBeNull();
    expect(BRIEF_ROWS).toEqual(['map', 'level', 'size', 'ladder', 'minutes']);
    expect(BOT_LEVELS).toContain(
      presetLevel({ ...ffa, teams: [{ humans: 'all', bots: [{ ref: builtinBotRef('vibe'), count: 1 }] }] }),
    );
    expect(PLATFORM_PROFILES.pc.royaleGrandeMaxParticipants).toBeGreaterThan(0);
  });
});
