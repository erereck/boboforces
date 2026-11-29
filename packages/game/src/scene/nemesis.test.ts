import { describe, expect, it } from 'vitest';
import { sameRival, showsRivalry, updateNemesis, type MatchBotTally } from './nemesis.ts';

const tally = (id: string, killedYou: number, youKilled: number, name = id, slot = 0): MatchBotTally => ({
  id,
  slot,
  name,
  killedYou,
  youKilled,
});

describe('M8 (fase 4): o Nêmesis com memória', () => {
  it('M13 (Q4): o 1º rival é o BOT que mais te pegou (as cópias do mesmo bot não somam mais)', () => {
    const bobs = Array.from({ length: 5 }, (_, i) => tally('normal-bob', 1, 0, `Bob ${i}`, i));
    expect(updateNemesis(null, [...bobs, tally('jorge', 2, 2)])).toEqual({
      id: 'jorge',
      name: 'jorge',
      killedYou: 2,
      youKilled: 2,
      matches: 1,
      slot: 0,
    });
    // A cópia 3 que te pegou 3 vezes é o rival, com o nome dela; as outras não entram na conta.
    const mem = updateNemesis(null, [
      tally('chill-bob', 1, 0, 'Chill Bob', 0),
      tally('chill-bob', 3, 1, 'Major Toast', 3),
    ]);
    expect(mem).toEqual({ id: 'chill-bob', name: 'Major Toast', killedYou: 3, youKilled: 1, matches: 1, slot: 3 });
  });

  it('o rival presente soma a partida; ausente, fica como estava (a memória antiga, sem cópia, é a 1ª)', () => {
    const prev = { id: 'jorge', name: 'Jorge', killedYou: 5, youKilled: 2, matches: 2 };
    expect(updateNemesis(prev, [tally('jorge', 1, 3, 'Jorge')])).toEqual({
      ...prev,
      killedYou: 6,
      youKilled: 5,
      matches: 3,
      slot: 0,
    });
    expect(updateNemesis(prev, [tally('carl', 0, 4)])).toBe(prev);
    // Outra cópia do mesmo bot não é o rival: ele não estava (fica como estava).
    expect(updateNemesis(prev, [tally('jorge', 0, 1, 'Jorge 2', 1)])).toBe(prev);
  });

  it('outro te pegou mais que o rival nesta partida: vira o rival novo; menos ou igual, não', () => {
    const prev = { id: 'jorge', name: 'Jorge', killedYou: 9, youKilled: 1, matches: 4 };
    expect(updateNemesis(prev, [tally('jorge', 1, 0), tally('carl', 3, 0, 'Carl')])).toEqual({
      id: 'carl',
      name: 'Carl',
      killedYou: 3,
      youKilled: 0,
      matches: 1,
      slot: 0,
    });
    expect(updateNemesis(prev, [tally('jorge', 2, 0), tally('carl', 2, 0)])).toMatchObject({
      id: 'jorge',
      killedYou: 11,
      matches: 5,
    });
    // Sem nenhum abate no jogador, não há Nêmesis.
    expect(updateNemesis(null, [tally('carl', 0, 5)])).toBeNull();
  });

  it('a rivalidade aparece com o MESMO bot na partida e 2 partidas ou mais', () => {
    const one = { id: 'jorge', name: 'Jorge', killedYou: 2, youKilled: 0, matches: 1 };
    expect(showsRivalry(one, [tally('jorge', 2, 0)])).toBe(false);
    expect(showsRivalry({ ...one, matches: 2 }, [tally('jorge', 1, 0)])).toBe(true);
    expect(showsRivalry({ ...one, matches: 2 }, [tally('carl', 1, 0)])).toBe(false);
    expect(showsRivalry({ ...one, matches: 2, slot: 2 }, [tally('jorge', 1, 0)])).toBe(false);
    expect(sameRival({ ...one, slot: 2 }, 'jorge', 2)).toBe(true);
  });
});
