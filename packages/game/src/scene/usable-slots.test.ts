import { WEAPON_CODE, WEAPON_NONE, type SimView } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { ALL_SLOTS, usableSlotMask } from './usable-slots.ts';

/** RF (o Royale de faca): os slots com arma que a roda das armas visita. */
function view(loadout: number[], clips: number[]): SimView {
  return { count: 1, loadout: Uint8Array.from(loadout), slotClip: Int16Array.from(clips) } as unknown as SimView;
}

describe('os slots com arma (RF)', () => {
  it('a largada do Royale: só a faca; a granada só com alguma; a pistola e a primária quando têm arma', () => {
    const N = WEAPON_NONE;
    const { rifle, pistol, knife, grenade } = WEAPON_CODE;
    expect(usableSlotMask(view([N, N, knife, grenade], [0, 0, 0, 0]), 0)).toBe(0b0100);
    expect(usableSlotMask(view([N, pistol, knife, grenade], [0, 0, 0, 1]), 0)).toBe(0b1110);
    // A pistola sem bala ainda vai para a mão (a sim aceita).
    expect(usableSlotMask(view([rifle, pistol, knife, grenade], [30, 0, 0, 0]), 0)).toBe(0b0111);
    // Fora da vista ou sem nada: todos (como sempre).
    expect(usableSlotMask(view([N, N, N, N], [0, 0, 0, 0]), 0)).toBe(ALL_SLOTS);
    expect(usableSlotMask(view([N, N, knife, N], [0, 0, 0, 0]), 3)).toBe(ALL_SLOTS);
  });
});
