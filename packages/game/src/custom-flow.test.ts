import { builtinBotRef, DEBUT_PRESET, presetBotCounts, type MatchRecipe } from '@boboforces/format';
import type { Platform, Storage } from '@boboforces/platform-api';
import { createDrawList, CUSTOM_ACTION, TABBED_ROW_PREFIX, TABBED_TAB_PREFIX, tabbedUserScale } from '@boboforces/ui';
import { createRawInputState, type MenuInput } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import { createCustomFlow, customSideWidth } from './custom-flow.ts';
import {
  CUSTOM_TAB_LABELS,
  customCanReset,
  customCard,
  customModsOn,
  customReset,
  customRows,
  customSide,
  customTabs,
  recipeKey,
  recipeLevels,
  stepCustom,
  versusRecipe,
  wrapSideLines,
  type CustomLimits,
} from './custom-match.ts';
import type { UiFrame } from './menu.ts';
import { createCustomDraft } from './menu-memory.ts';
import { NEW_WEAPONS } from './weapon-classes.ts';
import { createSaveStore, libraryCapsFor } from './save-store.ts';
import { WEAPONS_PAGE_ACTION } from './weapons-page.ts';

/** M13 (Q3a): a Personalizada no pedaço dos editores (o nível, a ficha, os modos, o padrão, o corte e o rascunho). */

const PC = { maxBots: 40, maxViewM: 140 };

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
    keys: () => [...data.keys()],
    getBackup: () => null,
    flush: async () => {},
  };
}

const platform = {
  id: 'web',
  clipboard: { writeText: async () => true },
  textInput: { available: false, open: () => null },
} as unknown as Platform;

function setup(limits: CustomLimits = PC) {
  const save = createSaveStore(memoryStorage(), libraryCapsFor('web'));
  const draft = createCustomDraft();
  const flow = createCustomFlow({
    platform,
    save,
    limits,
    draft,
    share: () => {
      throw new Error('sem compartilhar');
    },
    usesGamepad: () => false,
  });
  return { save, draft, flow };
}

const row = (id: string): string => TABBED_ROW_PREFIX + id;

describe('M13 (Q3a): a linha do nível e os bots de nível pelo nome do nível', () => {
  it('um aperto muda todos os bots de nível; com mais de um nível, "Misto" e o 1º aperto iguala', () => {
    const value = (r: MatchRecipe, id: string): string =>
      customRows('match', r)
        .find((x) => x.id === id)!
        .value(r);
    expect(customRows('match', DEBUT_PRESET).map((x) => x.id)).toEqual([
      'mode',
      'map',
      'level',
      'time',
      'score',
      'view',
    ]);
    expect(value(DEBUT_PRESET, 'level')).toBe('De boa');
    const up = stepCustom('match', DEBUT_PRESET, 'level', 1, PC);
    expect(recipeLevels(up)).toEqual(['normal']);
    // Para trás, do Pela vibe dá a volta ao Tryhard.
    const vibe = stepCustom('match', stepCustom('match', DEBUT_PRESET, 'level', -1, PC), 'level', -1, PC);
    expect(recipeLevels(vibe)).toEqual(['tryhard']);
    // Um especial fica onde está (o nível por time continua: os 5 níveis e depois os especiais).
    const jorge = stepCustom('bots', DEBUT_PRESET, 'bot1', 4, PC);
    expect(jorge.teams[1]!.bots[0]!.ref).toBe('builtin:jorge-the-immortal');
    expect(stepCustom('match', jorge, 'level', 1, PC).teams[1]!.bots[0]!.ref).toBe('builtin:jorge-the-immortal');
    // Misto: os aliados Tryhard, os adversários De boa; o 1º aperto deixa todos De boa.
    const mixed: MatchRecipe = {
      ...DEBUT_PRESET,
      teams: [{ humans: 'all', bots: [{ ref: builtinBotRef('tryhard'), count: 3 }] }, DEBUT_PRESET.teams[1]!],
    };
    expect(value(mixed, 'level')).toBe('Misto');
    expect(recipeLevels(stepCustom('match', mixed, 'level', 1, PC))).toEqual(['chill']);
    // Na aba Bots, o bot de nível aparece pelo nível; um time pode ter outro nível (o "Misto").
    expect(
      customRows('bots', DEBUT_PRESET)
        .find((x) => x.id === 'bot1')!
        .value(DEBUT_PRESET),
    ).toBe('De boa');
    expect(stepCustom('bots', jorge, 'bot1', -1, PC).teams[1]!.bots[0]!.ref).toBe(builtinBotRef('tryhard'));
    expect(recipeLevels(stepCustom('bots', DEBUT_PRESET, 'bot1', 1, PC))).toEqual(['chill', 'normal']);
  });
});

describe('M14 (E): a página das armas na Personalizada', () => {
  it('confirmar a linha abre a página; as setas andam pelas prontas; a lista vai para a receita ao fechar', () => {
    const { flow } = setup();
    flow.open({ recipe: DEBUT_PRESET });
    flow.act(TABBED_TAB_PREFIX + '2');
    const list = (): readonly string[] => flow.recipe.weapons?.allowed ?? [];
    flow.act(row('allowed'), 1);
    expect(list()).toEqual(NEW_WEAPONS);
    flow.act(row('allowed'), -1);
    expect(list()).toEqual([]);
    flow.act(row('allowed'), 0);
    // Aberta, as ações são da página; a receita só muda ao fechar.
    flow.act('tool:' + WEAPONS_PAGE_ACTION.none);
    flow.act('weapon:rifle.ricochet');
    flow.act('weapon:knife');
    expect(list()).toEqual([]);
    flow.act(WEAPONS_PAGE_ACTION.done);
    expect(list()).toEqual(['rifle.ricochet', 'knife']);
    const text = customRows('weapons', flow.recipe)
      .find((x) => x.id === 'allowed')!
      .value(flow.recipe);
    expect(text).toBe('2 de 30');
    // Nenhuma arma de mão: fica como estava.
    flow.act(row('allowed'), 0);
    flow.act('tool:' + WEAPONS_PAGE_ACTION.none);
    flow.act(WEAPONS_PAGE_ACTION.done);
    expect(list()).toEqual(['rifle.ricochet', 'knife']);
  });

  it('abrir e fechar sem mexer deixa a receita igual (o `recipeKey` e o código não mudam); a ordem não conta', () => {
    const { flow } = setup();
    const visit = (recipe: MatchRecipe, ...actions: string[]): MatchRecipe => {
      flow.open({ recipe });
      flow.act(TABBED_TAB_PREFIX + '2');
      const before = flow.recipe;
      flow.act(row('allowed'), 0);
      for (const a of actions) flow.act(a);
      flow.act(WEAPONS_PAGE_ACTION.done);
      expect(recipeKey(flow.recipe), actions.join()).toBe(recipeKey(before));
      return flow.recipe;
    };
    expect(DEBUT_PRESET.weapons?.allowed).toBeUndefined();
    expect(visit(DEBUT_PRESET).weapons?.allowed).toBeUndefined();
    visit(DEBUT_PRESET, 'tool:' + WEAPONS_PAGE_ACTION.none, 'tool:' + WEAPONS_PAGE_ACTION.all);
    const some = { ...DEBUT_PRESET, weapons: { allowed: ['knife', 'smg', 'rifle'] } };
    expect(visit(some, 'weapon:smg', 'weapon:smg').weapons?.allowed).toEqual(['knife', 'smg', 'rifle']);
  });
});

describe('M13 (Q3a): a linha Modo com todos os modos', () => {
  it('anda por todos os cards e volta; o nome do card é um só (o do resumo também)', () => {
    const seen: string[] = [];
    let r: MatchRecipe = DEBUT_PRESET;
    for (let i = 0; i < 15; i++) {
      seen.push(customCard(r));
      r = stepCustom('match', r, 'mode', 1, PC);
    }
    expect(seen).toEqual([
      'warfare.tdm',
      'warfare.ffa',
      'warfare.domination',
      'gunGame',
      'infection',
      'juggernaut',
      'juggernautFixed',
      'chaos',
      'paintball',
      'strike',
      'royale',
      'zombies',
      'zombiesFortress',
      'zombiesArmed',
      'sandbox',
    ]);
    expect(customCard(r)).toBe('warfare.tdm');
    // Aberta num BoboStrike, a linha diz "BoboStrike" e anda dos dois lados.
    const strike = stepCustom('match', DEBUT_PRESET, 'mode', 9, PC);
    expect(customRows('match', strike)[0]!.value(strike)).toBe('BoboStrike');
    expect(customCard(stepCustom('match', strike, 'mode', -1, PC))).toBe('paintball');
    expect(customCard(stepCustom('match', strike, 'mode', 1, PC))).toBe('royale');
    // O card de regra própria vem com o nível de agora.
    const tryhard = stepCustom('match', DEBUT_PRESET, 'level', 3, PC);
    expect(recipeLevels(stepCustom('match', tryhard, 'mode', 9, PC))).toEqual(['tryhard']);
    // O Royale Grande só onde o aparelho roda.
    const grande = stepCustom('match', strike, 'mode', 2, { ...PC, grandeBots: 47 });
    expect(customCard(grande)).toBe('royaleGrande');
    // Revisão: com os 48 dele (47 bots), não com o teto dos bots do aparelho.
    expect(presetBotCounts(grande)).toEqual([47]);
    expect(customCard(stepCustom('match', strike, 'mode', 2, PC))).toBe('zombies');
  });

  it('o Domination e o Juggernaut contam pontos', () => {
    const dom = stepCustom('match', DEBUT_PRESET, 'mode', 2, PC);
    expect(
      customRows('match', dom)
        .find((x) => x.id === 'score')!
        .value(dom),
    ).toBe('200 pontos');
  });
});

describe('M13 (Q3a): o padrão por aba e os modificadores à vista', () => {
  it('"Voltar ao padrão" só aparece com a aba mexida e devolve só os campos dela', () => {
    expect(customCanReset('players', DEBUT_PRESET)).toBe(false);
    let r = stepCustom('players', DEBUT_PRESET, 'hp', 1, PC);
    r = stepCustom('mods', r, 'vampire', 0, PC);
    r = stepCustom('match', r, 'time', 1, PC);
    expect(customCanReset('players', r)).toBe(true);
    const players = stepCustom('players', r, 'reset', 0, PC);
    expect(players.players).toBeUndefined();
    expect(players.modifiers).toEqual(['vampire']);
    const mods = stepCustom('mods', players, 'reset', 0, PC);
    expect(mods.modifiers).toBeUndefined();
    const match = stepCustom('match', mods, 'reset', 0, PC);
    expect(match.match).toEqual(DEBUT_PRESET.match);
    expect(customCanReset('match', match)).toBe(false);
  });

  it('os ligados no resumo e o quadradinho âmbar nas linhas mexidas', () => {
    let r = stepCustom('mods', DEBUT_PRESET, 'vampire', 0, PC);
    r = stepCustom('mods', r, 'recoil', 0, PC);
    expect(customModsOn(r)).toEqual(['Vampiro']);
    const { flow } = setup();
    flow.open({ recipe: r });
    flow.act(TABBED_TAB_PREFIX + '4');
    const list = createDrawList(8192);
    const ui: UiFrame = { width: 1280, height: 720, scale: 1, userScale: 1, options: {}, revision: 1 };
    flow.frame({ pressed: () => false } as unknown as MenuInput, createRawInputState(), ui, list, false);
    expect(flow.recipe.modifiers).toEqual(['vampire']);
  });
});

describe('M13 (Q3a): a ficha e o "Jogar contra"', () => {
  it('a ficha do mapa por padrão; com o foco na linha do bot, o card dele', () => {
    const map = customSide(DEBUT_PRESET, null, PC);
    expect([map.label, map.sprite, map.name]).toEqual(['Mapa', 'map:construto', 'Construto']);
    const bot = customSide(stepCustom('bots', DEBUT_PRESET, 'bot1', 4, PC), 'row:bot1', PC);
    expect(bot.name).toBe('Jorge the Immortal');
    expect(bot.sprite).toBeUndefined();
    expect(bot.lines.every((l) => l.length <= 30)).toBe(true);
    expect(wrapSideLines(['Reação 650 ms · erro 3,5° · cabeça 10%'])).toEqual([
      'Reação 650 ms · erro 3,5°',
      'cabeça 10%',
    ]);
  });

  it('o time adversário vira o bot (no tamanho dele) ou o esquadrão; fora dos Times, os Times do JOGAR', () => {
    const vs = versusRecipe(DEBUT_PRESET, [{ ref: 'builtin:knife-ninja', count: 1 }], PC);
    expect(vs.teams[1]!.bots).toEqual([{ ref: 'builtin:knife-ninja', count: 4 }]);
    const zombies: MatchRecipe = {
      ...DEBUT_PRESET,
      mode: 'zombies',
      map: 'base',
      teams: [{ humans: 'all', bots: [] }],
    };
    const fromZombies = versusRecipe(
      zombies,
      [
        { ref: 'builtin:camper-carl', count: 2 },
        { ref: 'builtin:buddy', count: 1 },
      ],
      PC,
    );
    expect(fromZombies.mode).toBe('warfare.tdm');
    expect(fromZombies.teams[1]!.bots.map((b) => b.ref)).toEqual(['builtin:camper-carl', 'builtin:buddy']);
  });
});

describe('M13 (Q3a): o corte do mapa e o rascunho', () => {
  it('trocar para um mapa menor avisa quantos ficaram de fora; o mapa que cabe devolve o pedido', () => {
    const big: MatchRecipe = {
      ...DEBUT_PRESET,
      teams: [
        { humans: 'all', bots: [{ ref: builtinBotRef('chill'), count: 6 }] },
        { bots: [{ ref: builtinBotRef('chill'), count: 6 }] },
      ],
    };
    const { flow } = setup();
    flow.open({ recipe: big });
    flow.act(row('map'), 1);
    expect(flow.recipe.map).toBe('ringue');
    expect(presetBotCounts(flow.recipe).reduce((a, b) => a + b, 0)).toBe(7);
    expect(flow.note).toBe('Ringue leva até 8 bobos: 5 bots ficaram de fora (voltam num mapa maior).');
    // A Base Bobo leva 9: ainda corta (do pedido de 12).
    flow.act(row('map'), 1);
    expect(presetBotCounts(flow.recipe).reduce((a, b) => a + b, 0)).toBe(9);
    // O Canteiro cabe: o pedido volta inteiro.
    flow.act(row('map'), 1);
    expect(flow.recipe.map).toBe('construction');
    expect(presetBotCounts(flow.recipe)).toEqual([6, 6]);
    expect(flow.note).toBe('Os bots que ficaram de fora voltaram.');
  });

  it('o Voltar com mexida pede um 2º aperto e guarda o rascunho (de qualquer origem); sem mexida, sai direto', () => {
    const { flow, draft } = setup();
    flow.open({ recipe: DEBUT_PRESET });
    expect(flow.act(CUSTOM_ACTION.back).kind).toBe('back');
    flow.open({ recipe: DEBUT_PRESET });
    flow.act(row('level'), 1);
    expect(flow.act(CUSTOM_ACTION.back).kind).toBe('open');
    expect(flow.note).toBe('Aperte Voltar de novo para sair (a mexida fica guardada).');
    expect(flow.act(CUSTOM_ACTION.back).kind).toBe('back');
    expect(recipeLevels(draft.recipeOr(DEBUT_PRESET))).toEqual(['normal']);
  });

  it('da sala do Online, o 2º Voltar descarta (sem rascunho); editando uma partida salva, o Salvar grava por cima', () => {
    const { flow, draft, save } = setup();
    flow.open({ recipe: DEBUT_PRESET, room: true });
    flow.act(row('level'), 1);
    flow.act(CUSTOM_ACTION.back);
    expect(flow.note).toBe('Mudanças sem salvar: aperte Voltar de novo para descartar.');
    expect(flow.act(CUSTOM_ACTION.back).kind).toBe('back');
    expect(draft.recipeOr(DEBUT_PRESET)).toBe(DEBUT_PRESET);
    save.savePreset({ ...DEBUT_PRESET, name: 'Minha' });
    flow.open({ recipe: save.presets.saved[0]!, editing: 'Minha' });
    flow.act(row('level'), 1);
    flow.act(CUSTOM_ACTION.save);
    expect(save.presets.saved).toHaveLength(1);
    expect(recipeLevels(save.presets.saved[0]!)).toEqual(['normal']);
    expect(flow.note).toBe('Minha foi atualizada.');
  });

  it('o Sandbox: "Editando" troca o time aberto (a receita fica)', () => {
    const { flow } = setup();
    const sandbox = stepCustom('match', DEBUT_PRESET, 'mode', -1, PC);
    flow.open({ recipe: sandbox, tab: 1 });
    expect(flow.team).toBe(0);
    flow.act(row('editTeam'), 1);
    expect(flow.team).toBe(1);
    expect(flow.recipe).toBe(sandbox);
  });
});

describe('M13 (Q3a, revisão): os achados do Opus', () => {
  const GRANDE = { ...PC, grandeBots: 47 };

  it('o Royale Grande pela linha Modo começa com 48 (o teto dele) e a ficha diz 48', () => {
    const { flow } = setup(GRANDE);
    flow.open({ recipe: DEBUT_PRESET });
    for (let i = 0; i < 20 && customCard(flow.recipe) !== 'royaleGrande'; i++) flow.act(row('mode'), 1);
    expect(presetBotCounts(flow.recipe)).toEqual([47]);
    // R37: a área jogável do Arquipélago (380 × 380 m), a mesma do loading.
    expect(customSide(flow.recipe, null, GRANDE).lines[0]).toBe('380 × 380 m · até 48 bobos');
    // Os bots andam até os 47 (não os 40 do aparelho).
    expect(presetBotCounts(stepCustom('bots', flow.recipe, 'count0', 1, GRANDE))).toEqual([47]);
    expect(presetBotCounts(stepCustom('bots', flow.recipe, 'count0', -1, GRANDE))).toEqual([46]);
  });

  it('passar por um card na linha Modo e voltar devolve as regras (sem a munição do Gun Game)', () => {
    let r = stepCustom('players', DEBUT_PRESET, 'hp', 1, PC);
    r = stepCustom('mods', r, 'vampire', 0, PC);
    r = stepCustom('hud', r, 'killFeed', 0, PC);
    const { flow } = setup();
    flow.open({ recipe: r });
    for (let i = 0; i < 3; i++) flow.act(row('mode'), 1);
    expect(customCard(flow.recipe)).toBe('gunGame');
    for (let i = 0; i < 3; i++) flow.act(row('mode'), -1);
    expect(customCard(flow.recipe)).toBe('warfare.tdm');
    expect(flow.recipe.players).toEqual({ hp: 150 });
    expect(flow.recipe.modifiers).toEqual(['vampire']);
    expect(flow.recipe.hud).toEqual({ killFeed: false });
    expect(flow.recipe.weapons?.ammo).toBeUndefined();
    // Do Gun Game direto ao Domination (sem a memória): também sem a munição dele.
    const gun = stepCustom('match', DEBUT_PRESET, 'mode', 3, PC);
    expect(stepCustom('match', gun, 'mode', -1, PC).weapons?.ammo).toBeUndefined();
  });

  it('o "Voltar ao padrão" deixa o foco na última linha da aba (a dele some)', () => {
    const { flow } = setup();
    flow.open({ recipe: stepCustom('players', DEBUT_PRESET, 'hp', 1, PC), tab: 1 });
    flow.act(row('reset'));
    expect(flow.recipe.players).toBeUndefined();
    expect(flow.focus).toBe(row('camera'));
  });

  it('editando uma partida salva: o aviso diz que só o Salvar grava; depois do Salvar, o Voltar sai direto e sem rascunho', () => {
    const { flow, draft, save } = setup();
    save.savePreset({ ...DEBUT_PRESET, name: 'Minha' });
    flow.open({ recipe: save.presets.saved[0]!, editing: 'Minha' });
    flow.act(row('level'), 1);
    expect(flow.act(CUSTOM_ACTION.back).kind).toBe('open');
    expect(flow.note).toBe('Só o Salvar grava em Minha: aperte Voltar de novo para descartar.');
    flow.act(CUSTOM_ACTION.save);
    expect(flow.act(CUSTOM_ACTION.back).kind).toBe('back');
    expect(draft.recipeOr(DEBUT_PRESET)).toBe(DEBUT_PRESET);
  });

  it('de fora dos Modos, só a receita mexida vira rascunho (a aba sozinha, não); dos Modos, a aba também', () => {
    const a = setup();
    a.flow.open({ recipe: DEBUT_PRESET });
    a.flow.act(TABBED_TAB_PREFIX + '2');
    expect(a.flow.act(CUSTOM_ACTION.back).kind).toBe('back');
    expect(a.draft.tab).toBe(0);
    const b = setup();
    b.flow.open({ recipe: DEBUT_PRESET, fromModes: true });
    b.flow.act(TABBED_TAB_PREFIX + '2');
    b.flow.act(CUSTOM_ACTION.back);
    expect(b.draft.tab).toBe(2);
  });

  it('na sala do Online, a linha Modo só tem os modos de antes, o Gun Game (M14) e o Royale', () => {
    const { flow } = setup();
    flow.open({ recipe: DEBUT_PRESET, room: true });
    const seen: string[] = [];
    for (let i = 0; i < 7; i++) {
      seen.push(customCard(flow.recipe));
      flow.act(row('mode'), 1);
    }
    expect(seen).toEqual([
      'warfare.tdm',
      'warfare.ffa',
      'warfare.domination',
      'gunGame',
      'royale',
      'zombies',
      'sandbox',
    ]);
    expect(customCard(flow.recipe)).toBe('warfare.tdm');
  });

  it('M13 (E, revisão): na sala com o host no PC, o Royale Grande entra na linha Modo (e o ciclo volta a ele)', () => {
    const { flow } = setup({ ...PC, grandeBots: 47 });
    flow.open({ recipe: DEBUT_PRESET, room: true });
    const seen: string[] = [];
    for (let i = 0; i < 9; i++) {
      seen.push(customCard(flow.recipe));
      flow.act(row('mode'), 1);
    }
    expect(seen).toEqual([
      'warfare.tdm',
      'warfare.ffa',
      'warfare.domination',
      'gunGame',
      'royale',
      'royaleGrande',
      'zombies',
      'sandbox',
      'warfare.tdm',
    ]);
  });

  it('o nível por time; a Horda Armada não achata ao entrar; o time zerado volta no nível da partida', () => {
    const armed = stepCustom('match', DEBUT_PRESET, 'mode', -2, PC);
    expect(customCard(armed)).toBe('zombiesArmed');
    expect(recipeLevels(armed)).toEqual(['chill', 'normal']);
    let r = stepCustom('match', DEBUT_PRESET, 'level', 2, PC);
    for (let i = 0; i < 4; i++) r = stepCustom('bots', r, 'count0', -1, PC);
    r = stepCustom('bots', r, 'count0', 1, PC);
    expect(r.teams[0]!.bots).toEqual([{ ref: builtinBotRef('sweaty'), count: 1 }]);
  });

  it('os modos de regra própria: sem tempo e meta; o Royale com bot e quantos; o 2º time do Infection fica vazio', () => {
    const ids = (tab: 'match' | 'bots', r: MatchRecipe): string[] => customRows(tab, r).map((x) => x.id);
    const strike = stepCustom('match', DEBUT_PRESET, 'mode', 9, PC);
    expect(ids('match', strike)).toEqual(['mode', 'map', 'level', 'view']);
    const royale = stepCustom('match', DEBUT_PRESET, 'mode', 10, PC);
    expect(ids('bots', royale)).toEqual(['bot0', 'count0']);
    const inf = stepCustom('match', DEBUT_PRESET, 'mode', 4, PC);
    expect(ids('bots', inf)).toEqual(['bot0', 'count0', 'director']);
    expect(stepCustom('bots', inf, 'count1', -1, PC).teams[1]!.bots).toEqual([]);
  });

  it('o "Voltar ao padrão" com a Roleta ligada nos Times: os Modificadores a desligam; a Partida volta aos tempos dos Times', () => {
    const chaos = stepCustom('mods', stepCustom('match', DEBUT_PRESET, 'time', 1, PC), 'chaos', 0, PC);
    expect(customCard(chaos)).toBe('chaos');
    expect(customReset('mods', chaos).chaos).toBeUndefined();
    expect(customReset('match', chaos).match).toEqual(DEBUT_PRESET.match);
  });

  it('a ficha estreita com o "Tamanho da interface" maior e sai quando não cabe', () => {
    expect(customSideWidth(1280)).toBe(328);
    // ×1,1: estreita (211); ×1,3: não cabe.
    expect(customSideWidth(1280 / 1.1)).toBe(211);
    expect(customSideWidth(1280 / 1.3)).toBe(0);
    expect(customSideWidth(1500)).toBe(328);
    expect(customSideWidth(1180)).toBe(228);
    const { flow } = setup();
    flow.open({ recipe: DEBUT_PRESET });
    const raw = createRawInputState();
    const idle = { pressed: () => false } as unknown as MenuInput;
    const list = createDrawList(8192);
    flow.frame(
      idle,
      raw,
      { width: 1280, height: 720, scale: 1.3, userScale: 1.3, options: {}, revision: 1 },
      list,
      false,
    );
    // R37: o ×1,3 pedido desce até onde as abas e os 4 botões do canto cabem (`createTabsFit`; no 1280×720, o ×1: o
    // Voltar saía pela esquerda), e a ficha volta na largura desse tamanho.
    const fitted = tabbedUserScale(
      customTabs(flow.recipe).map((id) => CUSTOM_TAB_LABELS[id]),
      1280,
      720,
      1.3,
      {},
      ['menu.back', 'custom.saveScenario', 'custom.watch', 'quick.start'],
    );
    expect(fitted).toBeLessThan(1.3);
    expect(flow.sideWidth).toBe(customSideWidth(1280 / fitted));
    // Sem caber a ficha (o ×1,3 de verdade), ela sai.
    expect(customSideWidth(1280 / 1.3)).toBe(0);
    flow.frame(
      idle,
      raw,
      { width: 1920, height: 1080, scale: 1.5, userScale: 1, options: {}, revision: 2 },
      list,
      false,
    );
    expect(flow.sideWidth).toBe(328);
  });
});
