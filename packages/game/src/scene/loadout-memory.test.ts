import type { Storage } from '@boboforces/platform-api';
import { WEAPON_CODE, weaponCodeOf } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { createLoadoutMemory, LOADOUT_KEY } from './loadout-memory.ts';

function fakeStorage(text: string | null = null): Storage & { saves: number } {
  const map = new Map<string, string>(text === null ? [] : [[LOADOUT_KEY, text]]);
  const s = {
    saves: 0,
    get: (k: string) => map.get(k) ?? null,
    set: (k: string, v: string) => {
      s.saves++;
      map.set(k, v);
      return true;
    },
    remove: (k: string) => void map.delete(k),
  };
  return s as unknown as Storage & { saves: number };
}

const C = WEAPON_CODE;

describe('a memória das armas de cada jogador (M14, E)', () => {
  it('guarda a escolha de cada slot, a última da classe, as usadas há pouco e as experimentadas, por jogador', () => {
    const st = fakeStorage();
    const m = createLoadoutMemory(st);
    expect(m.slot(0, 0)).toBe(-1);
    m.chose(0, C.hammer);
    m.used(0, C.rifle);
    m.used(0, C.burstRifle);
    m.used(0, C.pistol);
    m.chose(1, C.sniper);
    m.flush();
    const again = createLoadoutMemory(st);
    expect(again.slot(0, 2)).toBe(C.hammer);
    expect(again.slot(0, 0)).toBe(-1);
    expect(again.slot(1, 0)).toBe(C.sniper);
    expect(again.last(0, 'rifles')).toBe(C.burstRifle);
    // Só as primárias entram nas usadas há pouco.
    expect(again.recent(0)).toEqual([C.burstRifle, C.rifle]);
    expect(again.tried(0, C.pistol)).toBe(true);
    expect(again.tried(1, C.pistol)).toBe(false);
  });

  it('sem nada novo, não grava; repetir a arma da mão também não', () => {
    const st = fakeStorage();
    const m = createLoadoutMemory(st);
    m.flush();
    expect(st.saves).toBe(0);
    m.used(0, C.rifle);
    m.flush();
    m.used(0, C.rifle);
    m.flush();
    expect(st.saves).toBe(1);
  });

  it('os ids de uma versão mais nova do jogo ficam no documento; o de versão maior nunca é regravado', () => {
    const doc = {
      format: 'boboforces/loadout@1',
      players: [
        {
          slots: ['rifle.laser', 'pistol', 'knife'],
          last: ['smg.gum'],
          recent: ['rifle.laser', 'smg'],
          tried: ['bow'],
        },
      ],
    };
    const st = fakeStorage(JSON.stringify(doc));
    const m = createLoadoutMemory(st);
    expect(m.slot(0, 0)).toBe(-1);
    m.used(0, C.rifle);
    m.flush();
    const saved = JSON.parse(st.get(LOADOUT_KEY)!) as typeof doc;
    expect(saved.players[0]).toEqual({
      slots: ['rifle.laser', 'pistol', 'knife'],
      last: ['rifle', 'smg.gum'],
      recent: ['rifle', 'smg', 'rifle.laser'],
      tried: ['rifle', 'bow'],
    });
    // Escolheu outra no slot: aí sim ela sai.
    m.chose(0, C.smg);
    m.flush();
    expect((JSON.parse(st.get(LOADOUT_KEY)!) as typeof doc).players[0]!.slots[0]).toBe('smg');

    const text = JSON.stringify({ format: 'boboforces/loadout@2', players: [], extra: true });
    const newer = fakeStorage(text);
    const n = createLoadoutMemory(newer);
    n.chose(0, C.smg);
    expect(n.slot(0, 0)).toBe(C.smg);
    n.flush();
    expect(newer.get(LOADOUT_KEY)).toBe(text);
  });

  it('texto quebrado, id que não existe e arma no slot errado: valem como nenhuma escolha', () => {
    expect(createLoadoutMemory(fakeStorage('{oi')).slot(0, 0)).toBe(-1);
    const doc = {
      format: 'boboforces/loadout@1',
      players: [{ slots: ['pistol', 'nada', 'knife'], last: ['x'], recent: ['smg', 'y'], tried: [] }],
    };
    const m = createLoadoutMemory(fakeStorage(JSON.stringify(doc)));
    expect([m.slot(0, 0), m.slot(0, 1), m.slot(0, 2)]).toEqual([-1, -1, C.knife]);
    expect(m.recent(0)).toEqual([weaponCodeOf('smg')]);
  });
});
