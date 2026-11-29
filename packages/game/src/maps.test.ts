import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEBUT_PRESET, decodeMap } from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { customRows, stepCustom } from './custom-match.ts';
import { ARSENAL, createSim, isPrimaryWeapon } from '@boboforces/sim';
import { buildSyntheticConstruto } from '@boboforces/sim/testing';
import {
  MAP_MODES,
  MAP_WEAPON_SPOTS,
  mapBotCap,
  mapForMode,
  mapGravity,
  mapsForMode,
  mapWeaponsInEffect,
  MENU_MAPS,
} from './maps.ts';
import { briefRecipe, briefValue, buildHub, settingsFor, stepBrief } from './modes-catalog.ts';

/** M2, fase 5c: os mapas dos menus (Construto e Ringue) e os modos de cada um. */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('mapas dos menus', () => {
  it('os modos de cada mapa são os do .bfmap compilado', () => {
    for (const id of MENU_MAPS) {
      const bytes = new Uint8Array(readFileSync(join(ROOT, 'assets-src', 'maps', 'generated', `${id}.bfmap`)));
      const map = decodeMap(bytes);
      expect([...map.meta.modes].sort(), id).toEqual([...MAP_MODES[id]].sort());
      // M10 (fase 4, revisão): a gravidade de série também.
      expect(map.meta.gravity ?? 1, id).toBe(mapGravity(id));
      // M11 (fase 4, revisão): e se o mapa tem armas no mapa.
      expect((map.markers.weaponSpots ?? []).length > 0, id).toBe(MAP_WEAPON_SPOTS.has(id));
    }
    expect(mapsForMode('warfare.ffa')).toEqual(['construto', 'construction', 'port', 'moonbase']);
    expect(mapsForMode('royale.mini')).toEqual(['island']);
    expect(mapForMode('ringue', 'warfare.ffa')).toBe('construto');
    expect(mapBotCap('ringue', 40)).toBe(7);
    expect(mapBotCap('airbase', 40)).toBe(9);
    expect(mapBotCap('construto', 12)).toBe(12);
  });

  it('M10 (fase 4, revisão): na Estação Lunar a Partida personalizada mostra a gravidade que vale, a Lua ligada e o Arcade desligado', () => {
    const value = (tab: 'mods' | 'players', r: typeof DEBUT_PRESET, id: string): string =>
      customRows(tab, r)
        .find((x) => x.id === id)!
        .value(r);
    const moon = { ...DEBUT_PRESET, map: 'moonbase' };
    expect(value('mods', moon, 'gravity')).toBe('×1 (×0,35)');
    expect(value('mods', { ...moon, players: { gravity: 0.5 } }, 'gravity')).toBe('×0,5 (×0,25)');
    expect(value('mods', DEBUT_PRESET, 'gravity')).toBe('×1');
    const arcade = { ...moon, modifiers: ['arcade' as const] };
    expect(value('mods', arcade, 'arcade')).toBe(value('mods', DEBUT_PRESET, 'arcade'));
    expect(value('mods', moon, 'lowGravity')).not.toBe(value('mods', DEBUT_PRESET, 'lowGravity'));
    expect(value('players', arcade, 'movement')).toBe(value('players', DEBUT_PRESET, 'movement'));
  });

  it('M11 (fase 4, revisão): as armas no mapa valem de verdade com a mesma conta da sim', () => {
    const base = { ...DEBUT_PRESET, mode: 'warfare.tdm', map: 'port', weapons: { pickups: true } } as const;
    expect(mapWeaponsInEffect(base)).toBe(true);
    // Um mapa sem pontos, ou só armas permitidas que não são primária: a sim joga com o loadout de sempre.
    expect(mapWeaponsInEffect({ ...base, map: 'island' })).toBe(false);
    for (const only of ['pistol', 'pistol.revolver', 'knife', 'grenade']) {
      expect(mapWeaponsInEffect({ ...base, weapons: { pickups: true, allowed: [only] } }), only).toBe(false);
    }
    // A conta da categoria (o prefixo do id) bate com a da sim em todo o arsenal.
    for (const w of ARSENAL) {
      expect(mapWeaponsInEffect({ ...base, weapons: { pickups: true, allowed: [w.id] } }), w.id).toBe(
        isPrimaryWeapon(w.code),
      );
      const sim = createSim({
        recipe: { ...base, weapons: { pickups: true, allowed: [w.id] } },
        map: {
          ...buildSyntheticConstruto().map,
          weaponSpots: [{ x: 40, y: 0.5, z: 40, weapon: 'rifle' }],
        },
        humans: 0,
      });
      expect(sim.view().mapWeapons !== null, w.id).toBe(isPrimaryWeapon(w.code));
      sim.dispose();
    }
  });

  it('a Ilha Tropical (M7, fases 5 e 6): 200 m, pontos de loot e as largadas sem time', () => {
    const map = decodeMap(new Uint8Array(readFileSync(join(ROOT, 'assets-src', 'maps', 'generated', 'island.bfmap'))));
    expect(map.grid.sizeX / 2).toBe(200);
    expect(map.grid.sizeZ / 2).toBe(200);
    expect(map.markers.lootSpots!.length).toBeGreaterThanOrEqual(24);
    expect(map.markers.spawns.length).toBeGreaterThanOrEqual(30);
    expect(map.markers.spawns.every((sp) => sp.team === -1)).toBe(true);
  });

  it('M11 (fase 5): o Arquipélago, só do Royale Grande: 400 m, loot e largadas para 48, só no PC', () => {
    const map = decodeMap(
      new Uint8Array(readFileSync(join(ROOT, 'assets-src', 'maps', 'generated', 'archipelago.bfmap'))),
    );
    expect(map.grid.sizeX / 2).toBe(400);
    expect(map.grid.sizeZ / 2).toBe(400);
    expect(mapsForMode('royale.grande')).toEqual(['archipelago']);
    expect(map.meta.players.max).toBe(48);
    // Loot para 48 (a Ilha tem 52 para 24) e uma largada por esquadrão solo, todas sem time.
    expect(map.markers.lootSpots!.length).toBeGreaterThanOrEqual(96);
    expect(map.markers.spawns.length).toBeGreaterThanOrEqual(48);
    expect(map.markers.spawns.every((sp) => sp.team === -1)).toBe(true);
    // Fora do PC, o mapa não tem bots (o modo nem abre lá: o `royaleGrandeMaxParticipants` do perfil é 0).
    for (const p of ['pcSplit', 'mobile', 'switch1p', 'switch2p', 'switch34p'] as const) {
      expect(map.meta.botCaps[p], p).toBe(0);
    }
  });

  it('M13 (E): o briefing dos Times no Ringue vai até 4 contra 4; o do Todos contra todos não tem o Ringue', () => {
    // A Partida Rápida virou o briefing de cada modo (AN2): as mesmas regras do mapa, agora por card.
    const limits = { maxBots: 40 };
    const all = buildHub({ family: 'pc', recent: [], favorites: [] }).flatMap((s) => s.entries);
    const tdm = all.find((e) => e.id === 'warfare.tdm')!;
    let s = settingsFor(tdm, 'normal', limits);
    s = stepBrief(tdm, s, 'map', 1, limits);
    expect(s.map).toBe('ringue');
    expect(briefValue(tdm, s, 'map')).toBe('Ringue');
    for (let i = 0; i < 10; i++) s = stepBrief(tdm, s, 'size', 1, limits);
    expect(s.size).toBe(4);
    expect(briefRecipe(tdm, s, limits)!.map).toBe('ringue');
    expect(all.find((e) => e.id === 'warfare.ffa')!.maps).not.toContain('ringue');
  });

  it('Partida personalizada: o mapa anda pelos do modo e corta os bots no teto do Ringue', () => {
    const limits = { maxBots: 40, maxViewM: 140 };
    let r = DEBUT_PRESET;
    for (let i = 0; i < 6; i++) r = stepCustom('bots', r, 'count1', 1, limits);
    r = stepCustom('match', r, 'map', 1, limits);
    expect(r.map).toBe('ringue');
    const value = customRows('match', r)
      .find((x) => x.id === 'map')!
      .value(r);
    expect(value).toBe('Ringue');
    const total = r.teams.reduce((n, tm) => n + tm.bots.reduce((m, b) => m + b.count, 0), 0);
    expect(total).toBeLessThanOrEqual(7);
    expect(stepCustom('match', r, 'mode', 1, limits).map).toBe('construto');
  });
});
