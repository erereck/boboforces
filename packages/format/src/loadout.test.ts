import { describe, expect, it } from 'vitest';
import { DEFAULT_LOADOUT, EMPTY_LOADOUT_PLAYER, LOADOUT_FORMAT, LOADOUT_LIMITS, validateLoadout } from './loadout.ts';
import { ONLINE_PROFILE_FORMAT } from './online-profile.ts';

describe('loadout@1 (M14, E)', () => {
  it('ida e volta sem aviso', () => {
    const doc = {
      format: LOADOUT_FORMAT,
      players: [{ slots: ['smg.rapid', '', 'knife'], last: ['smg.rapid'], recent: ['smg.rapid', 'rifle'], tried: [] }],
    };
    expect(validateLoadout(JSON.parse(JSON.stringify(doc)))).toEqual({ ok: true, value: doc, warnings: [] });
    expect(validateLoadout(DEFAULT_LOADOUT)).toEqual({ ok: true, value: DEFAULT_LOADOUT, warnings: [] });
  });

  it('o que veio torto cai no vazio, e as listas cabem no teto', () => {
    const r = validateLoadout({
      format: LOADOUT_FORMAT,
      players: [7, { slots: ['rifle'], recent: Array.from({ length: 40 }, () => 'rifle'), tried: 3 }, {}, {}, {}],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.players).toHaveLength(LOADOUT_LIMITS.players);
    expect(r.value.players[0]).toEqual(EMPTY_LOADOUT_PLAYER);
    expect(r.value.players[1]!.slots).toEqual(['rifle', '', '']);
    expect(r.value.players[1]!.recent).toHaveLength(LOADOUT_LIMITS.recent);
    expect(r.value.players[1]!.tried).toEqual([]);
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(validateLoadout({ format: ONLINE_PROFILE_FORMAT }).ok).toBe(false);
    expect(validateLoadout(null).ok).toBe(false);
  });
});
