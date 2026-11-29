import { resolveBot, type MatchRecipe } from '@boboforces/format';
import { createRng } from '@boboforces/shared';
import { expandRecipe } from '@boboforces/sim';
import { rollBotName } from '../bot-names.ts';
import { numberRepeatedBots } from './death.ts';

/**
 * M13 (Q4): os nomes dos bots repetidos e a identidade de cada um (para o Nêmesis).
 *
 * O M12 (fase 7b) numerava o mesmo bot repetido ("Chill Bob", "Chill Bob 2"…"Chill Bob 7"): o feed e o placar
 * distinguiam os bots, mas o resultado ficava robótico, e o Nêmesis somava todas as cópias pelo nome base. Agora:
 * - as cópias de um bot DE FÁBRICA ganham um nome bobo sorteado (`rollBotName`, "Major Toast"), com a semente do id do
 *   bot e da ordem da cópia na receita: a mesma cópia tem sempre o mesmo nome (o rival que volta é reconhecível, e o
 *   host e o amigo online fazem a mesma conta). A 1ª cópia fica com o nome do bot ("Chill Bob"), a não ser que alguém
 *   de fora dos bots (um humano da sala) já tenha esse nome; o tipo vai como etiqueta no placar do Tab ("· Chill Bob");
 * - os bots da Oficina repetidos continuam numerados ("Jorge 2": o nome é do jogador, e o número diz qual cópia é).
 */

/** Um bot da receita: o id do documento e a ordem dele entre os bots com o mesmo id (0 = o 1º, na ordem dos times). */
export interface BotCopy {
  readonly id: string;
  readonly copy: number;
}

/** A cópia de cada controlador de bot da receita. */
export function botCopies(recipe: MatchRecipe, humans: number): Map<number, BotCopy> {
  const out = new Map<number, BotCopy>();
  const seen = new Map<string, number>();
  for (const slot of expandRecipe(recipe, humans)) {
    if (slot.bot === null) continue;
    const id = resolveBot(recipe, slot.bot).id;
    const copy = seen.get(id) ?? 0;
    seen.set(id, copy + 1);
    out.set(slot.controller, { id, copy });
  }
  return out;
}

/**
 * Dá nome às cópias dos bots repetidos em `names` (por controlador, no lugar) e devolve a etiqueta do tipo de cada bot
 * de nome sorteado (por controlador; os outros ficam vazios).
 */
export function nameRepeatedBots(names: string[], recipe: MatchRecipe, humans: number): string[] {
  const slots = expandRecipe(recipe, humans);
  const copies = botCopies(recipe, humans);
  const count = new Map<string, number>();
  const bots = new Set<number>();
  for (const slot of slots) {
    if (slot.bot === null) continue;
    bots.add(slot.controller);
    const id = copies.get(slot.controller)!.id;
    count.set(id, (count.get(id) ?? 0) + 1);
  }
  const taken = new Set<string>();
  const others = new Set<string>();
  for (let c = 0; c < names.length; c++) {
    const name = names[c];
    if (name === undefined) continue;
    taken.add(name);
    if (!bots.has(c)) others.add(name);
  }
  const tags: string[] = [];
  for (const slot of slots) {
    if (slot.bot === null || !slot.bot.startsWith('builtin:')) continue;
    const c = copies.get(slot.controller)!;
    const base = names[slot.controller];
    if (base === undefined) continue;
    const clash = others.has(base);
    if ((count.get(c.id) ?? 0) < 2 && !clash) continue;
    if (c.copy === 0 && !clash) continue;
    const name = rollBotName(createRng(`${c.id}#${c.copy}`), taken);
    taken.add(name);
    names[slot.controller] = name;
    tags[slot.controller] = base;
  }
  // O que sobrou repetido (os bots da Oficina) ganha número, como no M12.
  numberRepeatedBots(names, recipe, humans);
  return tags;
}
