import {
  BOT_FORMAT,
  builtinBotRef,
  levelBot,
  MATCH_RECIPE_FORMAT,
  type BotDocument,
  type MatchRecipe,
} from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { controllerNames } from './death.ts';
import { botCopies, nameRepeatedBots } from './rival-names.ts';

/** M13 (Q4): os nomes sorteados das cópias de fábrica e a identidade de cada bot (para o Nêmesis). */

const jorge: BotDocument = { ...levelBot('normal'), format: BOT_FORMAT, id: 'jorge', name: 'Jorge' };
const recipe: MatchRecipe = {
  format: MATCH_RECIPE_FORMAT,
  mode: 'warfare.tdm',
  map: 'construto',
  seed: 1,
  teams: [
    { humans: 1, bots: [{ ref: builtinBotRef('chill'), count: 2 }] },
    {
      bots: [
        { ref: builtinBotRef('chill'), count: 3 },
        { ref: builtinBotRef('sweaty'), count: 1 },
        { ref: 'embedded:jorge', count: 2 },
      ],
    },
  ],
  embeddedBots: [jorge],
};

describe('M13 (Q4): os nomes dos bots repetidos', () => {
  it('a 1ª cópia fica com o nome do bot; as outras ganham nome sorteado (sempre o mesmo) e a etiqueta do tipo', () => {
    const names = controllerNames(recipe, 1);
    const tags = nameRepeatedBots(names, recipe, 1);
    const bots = names.filter((n, c) => n !== undefined && c > 0);
    expect(bots[0]).toBe('Chill Bob');
    // As cópias 2 a 5 do Chill Bob: nomes bobos, todos diferentes, nenhum é "Chill Bob N".
    for (const n of bots.slice(1, 5)) expect(n).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    expect(new Set(bots).size).toBe(bots.length);
    // O Sweaty Bob é único: fica. Os Jorge da Oficina: numerados como antes.
    expect(bots.slice(5)).toEqual(['Sweaty Bob', 'Jorge', 'Jorge 2']);
    const tagged = tags.filter((t) => t !== undefined);
    expect(tagged).toEqual(['Chill Bob', 'Chill Bob', 'Chill Bob', 'Chill Bob']);
    // A mesma receita dá os mesmos nomes (a próxima partida, o host e o amigo online).
    const again = controllerNames(recipe, 1);
    nameRepeatedBots(again, recipe, 1);
    expect(again).toEqual(names);
  });

  it('o humano da sala com o nome do bot: a 1ª cópia também ganha nome sorteado', () => {
    const names = controllerNames(recipe, 1);
    names[0] = 'Sweaty Bob';
    const tags = nameRepeatedBots(names, recipe, 1);
    expect(names.filter((n, c) => n === 'Sweaty Bob' && c > 0)).toHaveLength(0);
    expect(tags.filter((t) => t === 'Sweaty Bob')).toHaveLength(1);
  });

  it('a cópia de cada bot: o id e a ordem entre os bots com o mesmo id', () => {
    const copies = [...botCopies(recipe, 1).values()];
    expect(copies.map((c) => `${c.id}#${c.copy}`)).toEqual([
      'chill-bob#0',
      'chill-bob#1',
      'chill-bob#2',
      'chill-bob#3',
      'chill-bob#4',
      'sweaty-bob#0',
      'jorge#0',
      'jorge#1',
    ]);
  });
});
