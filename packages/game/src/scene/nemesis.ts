import type { NemesisMemory } from '@boboforces/format';

/**
 * M8 (fase 4): o Nêmesis com memória entre partidas (gameplay.md: "memória entre partidas: só para o Nêmesis"; pergunta
 * Z3 no padrão). A IA não muda: só o aviso no começo e a rivalidade no resultado.
 *
 * M13 (Q4): o rival é UM bot da receita, pelo id do documento e pela cópia (a ordem dele entre os bots com esse id,
 * `botCopies`), não o "tipo": antes, 4 Chill Bobs contavam juntos, e o resultado dizia "Chill Bob 7 (te pegou 3×)" com a
 * rivalidade "te pegou 6" (as 4 cópias somadas), e o "voltou" saía em toda partida com qualquer Chill Bob. A memória de
 * antes (sem `slot`) vale como a 1ª cópia.
 */
export interface MatchBotTally {
  /** O id do documento do bot (`normal-bob`, `jorge-the-immortal` ou o da Oficina). */
  readonly id: string;
  /** M13 (Q4): a cópia do bot na receita (0 = a 1ª com este id). */
  readonly slot: number;
  readonly name: string;
  /** Quantas vezes ele pegou o jogador nesta partida, e o jogador a ele. */
  readonly killedYou: number;
  readonly youKilled: number;
}

/** O mesmo rival: o mesmo id e a mesma cópia (a memória sem cópia é a 1ª). */
export function sameRival(mem: NemesisMemory, id: string, slot: number): boolean {
  return mem.id === id && (mem.slot ?? 0) === slot;
}

/**
 * O rival depois da partida:
 * - estando na partida, o rival soma quantas vezes te pegou e você a ele (e mais uma partida);
 * - o bot que mais te pegou nesta partida vira o rival novo se te pegou mais que o de antes nesta partida (o rival de
 *   antes fora dela não segura o lugar). Empate: o 1º na ordem da receita.
 */
export function updateNemesis(prev: NemesisMemory | null, tallies: readonly MatchBotTally[]): NemesisMemory | null {
  let matchNemesis: MatchBotTally | null = null;
  for (const t of tallies) if (t.killedYou > (matchNemesis?.killedYou ?? 0)) matchNemesis = t;
  let mem = prev;
  let current = -1;
  if (mem !== null) {
    const m = mem;
    const here = tallies.find((t) => sameRival(m, t.id, t.slot));
    if (here) {
      current = here.killedYou;
      mem = {
        id: m.id,
        name: here.name || m.name,
        killedYou: m.killedYou + here.killedYou,
        youKilled: m.youKilled + here.youKilled,
        matches: m.matches + 1,
        slot: here.slot,
      };
    }
  }
  if (matchNemesis !== null && (mem === null || !sameRival(mem, matchNemesis.id, matchNemesis.slot))) {
    const cand = matchNemesis;
    if (cand.killedYou > 0 && cand.killedYou > current) {
      mem = {
        id: cand.id,
        name: cand.name,
        killedYou: cand.killedYou,
        youKilled: cand.youKilled,
        matches: 1,
        slot: cand.slot,
      };
    }
  }
  return mem;
}

/** O rival estava na partida e já tem história (2 partidas ou mais): o resultado mostra a rivalidade. */
export function showsRivalry(mem: NemesisMemory | null, tallies: readonly MatchBotTally[]): boolean {
  return mem !== null && mem.matches >= 2 && tallies.some((t) => sameRival(mem, t.id, t.slot));
}
