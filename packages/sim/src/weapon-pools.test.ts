import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { BUTTON, WEAPON_SLOT_COUNT, type InputFrame } from '@boboforces/input';
import { createTestBlocks, createWorldGrid, fillBox, makeCell, type MapSpawn } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { BOX_POOL, ROYALE_LOOT, SPOT_COUSIN_CHANCE, spotWeaponFor, type PoolEntry } from './config/weapon-pools.ts';
import {
  ARSENAL,
  isPrimaryWeapon,
  WEAPON_CODE,
  WEAPON_DESMONTADOR,
  WEAPON_SLOT,
  weaponBase,
  weaponDef,
  WEAPONS_M14,
} from './config/weapons.ts';
import { BOX_PHASE, ZOMBIE_BOX } from './config/zombie.ts';
import { SIM_HZ } from './constants.ts';
import { WEAPON_NONE } from './context.ts';
import { ENTITY_FLAG, entityIndex } from './entity.ts';
import { createInputFrames } from './loop.ts';
import { BOX } from './map-objects.ts';
import { simMapFromMarkers } from './map.ts';
import { createSim, type Sim, type SimMap } from './sim.ts';
import { CIRCLE, ROYALE_AMMO_BASE } from './systems/royale.ts';
import { PICKUP_KIND } from './view.ts';

/** M14 (B): os sorteios das armas novas (o Royale, a Caixa e os pontos dos mapas) e o slot em que cada uma entra. */

const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);
const C = WEAPON_CODE;
const { primary: P, secondary: S, melee: M } = WEAPON_SLOT;
const share = (pool: readonly PoolEntry[], pick: (code: number) => boolean): number =>
  pool.reduce((a, p) => a + (pick(p.code) ? p.weight : 0), 0) / pool.reduce((a, p) => a + p.weight, 0);
const isNew = (code: number): boolean => WEAPONS_M14.some((w) => w.code === code);
const entity = (sim: Sim, c: number): number => entityIndex(sim.controllerEntity(c));

describe('M14 (B): os sorteios das armas novas', () => {
  it('todo código tem ficha e nenhum repete; as de antes são a maior parte', () => {
    for (const pool of [ROYALE_LOOT, BOX_POOL]) {
      const codes = pool.map((p) => p.code);
      expect(new Set(codes).size).toBe(codes.length);
      for (const p of pool) {
        expect(weaponDef(p.code), String(p.code)).not.toBeNull();
        expect(p.weight).toBeGreaterThan(0);
      }
      expect(share(pool, isNew)).toBeGreaterThan(0.3);
      expect(share(pool, isNew)).toBeLessThan(0.5);
    }
    // A Caixa tem as 16; o Royale, todas menos as duas que não gastam bala.
    const missing = (pool: readonly PoolEntry[]): string[] =>
      WEAPONS_M14.filter((w) => !pool.some((p) => p.code === w.code)).map((w) => w.id);
    expect(missing(BOX_POOL)).toEqual([]);
    expect(missing(ROYALE_LOOT)).toEqual(WEAPONS_M14.filter((w) => w.heatPerShot > 0).map((w) => w.id));
    // O Desmontador continua saindo em ~5% dos giros.
    const wonder = share(BOX_POOL, (c) => c === WEAPON_DESMONTADOR);
    expect(wonder).toBeGreaterThan(0.05);
    expect(wonder).toBeLessThan(0.06);
  });

  it('os pontos do mapa: pela semente, um tipo de arma vira uma prima nova (primária), o mesmo nos dois lados', () => {
    let swapped = 0;
    let total = 0;
    for (let seed = 0; seed < 500; seed++) {
      for (const w of ARSENAL) {
        const code = spotWeaponFor(seed, w.code);
        expect(spotWeaponFor(seed, w.code)).toBe(code);
        if (code !== w.code) {
          expect(isNew(code) && isPrimaryWeapon(code), w.id).toBe(true);
          swapped++;
        }
        if (w.code === C.rifle || w.code === C.rocket) total += code !== w.code ? 1 : 0;
      }
    }
    expect(swapped).toBeGreaterThan(0);
    expect(total / 1000).toBeGreaterThan((SPOT_COUSIN_CHANCE - 6) / 100);
    expect(total / 1000).toBeLessThan((SPOT_COUSIN_CHANCE + 6) / 100);
  });

  it('os pontos do mapa na partida: a arma que a receita não permite não entra', () => {
    const seed = [...Array(500).keys()].find((s) => spotWeaponFor(s, C.rifle) === C.burstRifle)!;
    const kinds = (allowed?: string[]): number[] => {
      const grid = createWorldGrid(80, 16, 80);
      fillBox(grid, 0, 0, 0, 79, 0, 79, concrete);
      const map: SimMap = {
        grid,
        blocks,
        spawns: [
          { x: 5.25, y: 0.5, z: 5.25, yaw: 0, team: 0 },
          { x: 35.25, y: 0.5, z: 35.25, yaw: 0, team: 1 },
        ],
        weaponSpots: [
          { x: 10, y: 0.5, z: 20, weapon: 'rifle' },
          { x: 30, y: 0.5, z: 20, weapon: 'rifle' },
        ],
      };
      const recipe: MatchRecipe = {
        format: MATCH_RECIPE_FORMAT,
        mode: 'warfare.tdm',
        map: 'test',
        seed,
        weapons: { pickups: true, ...(allowed ? { allowed } : {}) },
        teams: [{ humans: 1, bots: [] }, { bots: [] }],
      };
      const sim = createSim({ recipe, map, humans: 1 });
      sim.step(createInputFrames());
      const p = sim.view().pickups;
      const out = [0, 1].map((i) => p.kind[i]! - PICKUP_KIND.weaponBase);
      sim.dispose();
      return out;
    };
    expect(kinds()).toEqual([C.burstRifle, C.burstRifle]);
    expect(kinds(['rifle', 'pistol'])).toEqual([C.rifle, C.rifle]);
  });
});

function royale(extra: Partial<MatchRecipe> = {}): { sim: Sim; f: InputFrame[] } {
  const grid = createWorldGrid(160, 16, 240);
  fillBox(grid, 0, 0, 0, 159, 0, 239, concrete);
  const spawns: MapSpawn[] = [
    { x: 10.25, y: 0.5, z: 10.25, yaw: 0, team: -1 },
    { x: 70.25, y: 0.5, z: 10.25, yaw: 0, team: -1 },
    { x: 10.25, y: 0.5, z: 110.25, yaw: 0, team: -1 },
  ];
  const lootSpots = [0, 1, 2, 3].map((i) => ({ x: 30 + i * 8, y: 0.5, z: 60 }));
  const map: SimMap = { grid, blocks, spawns, playArea: { minX: 0, minZ: 0, maxX: 80, maxZ: 120 }, lootSpots };
  const recipe: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'royale.mini',
    map: 'test',
    seed: 3,
    royale: { squad: 'solo' },
    teams: [{ humans: 'all', bots: [] }],
    ...extra,
  };
  const sim = createSim({ recipe, map, humans: 3 });
  const f = createInputFrames();
  for (const frame of f) frame.weapon = M;
  sim.step(f);
  return { sim, f };
}

/** A arma `code` no chão de (x, z), no pickup `i`, e o bobo `e` em cima dela. */
function meet(sim: Sim, e: number, i: number, code: number, x: number, z: number, ammo = 0): void {
  const v = sim.view();
  const p = v.pickups;
  p.kind[i] = PICKUP_KIND.weaponBase + code;
  p.ticksLeft[i] = ROYALE_AMMO_BASE + ammo;
  for (const [at, k] of [
    [p.position, i],
    [v.position, e],
  ] as const) {
    at[k * 3] = x;
    at[k * 3 + 1] = 0.5;
    at[k * 3 + 2] = z;
  }
}

function lying(sim: Sim, code: number): number {
  const p = sim.view().pickups;
  let n = 0;
  for (let i = 0; i < p.count; i++) if (p.alive[i] === 1 && p.kind[i] === PICKUP_KIND.weaponBase + code) n++;
  return n;
}

describe('M14 (B): as armas novas no chão do Royale', () => {
  it('a marreta entra no lugar da faca; com ela, o bumerangue é troca no usar; quem morre deixa ele, não a faca', () => {
    const { sim, f } = royale();
    const v = sim.view();
    const a = entity(sim, 0);
    const k = a * WEAPON_SLOT_COUNT;
    expect(v.loadout[k + M]).toBe(C.knife);
    meet(sim, a, 0, C.hammer, 20, 20);
    sim.step(f);
    expect([v.loadout[k + M], v.weapon[a], v.slotClip[k + M]]).toEqual([C.hammer, C.hammer, 0]);
    expect(v.loadout[k + P]).toBe(WEAPON_NONE);
    expect(lying(sim, C.knife)).toBe(0);
    // Passar por cima do bumerangue não basta; o usar troca, e a marreta fica no lugar dele.
    const hammers = lying(sim, C.hammer);
    meet(sim, a, 1, C.boomerang, 24, 20);
    sim.step(f);
    expect(v.loadout[k + M]).toBe(C.hammer);
    f[0]!.buttons = BUTTON.use;
    sim.step(f);
    f[0]!.buttons = 0;
    expect([v.loadout[k + M], v.weapon[a]]).toEqual([C.boomerang, C.boomerang]);
    expect(lying(sim, C.hammer)).toBe(hammers + 1);
    // Morto, o bumerangue cai; o outro, que só tinha a faca, não deixa arma nenhuma.
    const left = lying(sim, C.boomerang);
    const c = v.royale!.circle;
    c[CIRCLE.r] = 15;
    c[CIRCLE.cx] = 40;
    c[CIRCLE.cz] = 60;
    const b = entity(sim, 1);
    v.health[a] = 0.01;
    v.health[b] = 0.01;
    for (let t = 0; t < 2 * SIM_HZ; t++) sim.step(f);
    expect(v.flags[a]! & v.flags[b]! & ENTITY_FLAG.dead).not.toBe(0);
    expect(lying(sim, C.boomerang)).toBe(left + 1);
    expect(lying(sim, C.knife)).toBe(0);
    sim.dispose();
  });

  it('com a primária na mão, a marreta entra sem sair da mão; outra secundária é troca no usar', () => {
    const { sim, f } = royale();
    const v = sim.view();
    const a = entity(sim, 0);
    const k = a * WEAPON_SLOT_COUNT;
    const def = weaponDef(C.burstRifle)!;
    meet(sim, a, 0, C.burstRifle, 20, 20, def.clipSize + def.clipSize * 1000);
    sim.step(f);
    expect([v.loadout[k + P], v.weapon[a]]).toEqual([C.burstRifle, C.burstRifle]);
    f[0]!.weapon = P;
    meet(sim, a, 1, C.hammer, 24, 20);
    sim.step(f);
    expect([v.loadout[k + M], v.weapon[a]]).toEqual([C.hammer, C.burstRifle]);
    meet(sim, a, 2, C.pistol, 28, 20, 12 + 12 * 1000);
    sim.step(f);
    expect(v.loadout[k + S]).toBe(C.pistol);
    meet(sim, a, 3, C.autoPistol, 32, 20, 20 + 20 * 1000);
    sim.step(f);
    expect(v.loadout[k + S]).toBe(C.pistol);
    f[0]!.buttons = BUTTON.use;
    sim.step(f);
    expect([v.loadout[k + S], v.slotClip[k + S], v.slotReserve[k + S]]).toEqual([C.autoPistol, 20, 20]);
    expect(v.weapon[a]).toBe(C.burstRifle);
    expect(lying(sim, C.pistol)).toBeGreaterThan(0);
    sim.dispose();
  });
});

describe('M14 (B, revisão): o loot do Royale', () => {
  /** Os tipos de item que saíram na largada, em `seeds` partidas. */
  const drops = (allowed: string[] | undefined, seeds = 60): number[] => {
    const kinds = new Set<number>();
    for (let seed = 1; seed <= seeds; seed++) {
      const { sim } = royale({ seed, ...(allowed ? { weapons: { allowed } } : {}) });
      const p = sim.view().pickups;
      for (let i = 0; i < p.count; i++) if (p.alive[i] === 1) kinds.add(p.kind[i]!);
      sim.dispose();
    }
    return [...kinds];
  };
  const guns = (kinds: number[]): string[] =>
    [...new Set(kinds.filter((k) => k >= PICKUP_KIND.weaponBase).map((k) => weaponBase(k - PICKUP_KIND.weaponBase)))]
      .map((c) => weaponDef(c)!.id)
      .sort();

  it('só as armas que a receita permite; sem nenhuma do loot, só coletes e kits', () => {
    expect(guns(drops(undefined)).length).toBeGreaterThan(12);
    const three = drops(['rifle', 'shotgun.double', 'knife.hammer', 'knife']);
    expect(guns(three)).toEqual(['knife.hammer', 'rifle', 'shotgun.double']);
    expect(three).toContain(PICKUP_KIND.ammoBox);
    // A LMG não está no loot. Sem arma de fogo no chão, a caixinha de munição também não sai.
    const plain = [PICKUP_KIND.armor50, PICKUP_KIND.armor100, PICKUP_KIND.heal].sort((a, b) => a - b);
    expect(drops(['lmg', 'knife']).sort((a, b) => a - b)).toEqual(plain);
    const hammer = drops(['knife.hammer']);
    expect(guns(hammer)).toEqual(['knife.hammer']);
    expect(hammer).not.toContain(PICKUP_KIND.ammoBox);
  });

  it('a de pente 2 vem com 3 pentes de reserva; as outras, com 1', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const { sim } = royale({ seed });
      const p = sim.view().pickups;
      for (let i = 0; i < p.count; i++) {
        if (p.alive[i] === 0 || p.kind[i]! < PICKUP_KIND.weaponBase) continue;
        const def = weaponDef(p.kind[i]! - PICKUP_KIND.weaponBase)!;
        const clips = def.id === 'shotgun.double' || def.id === 'pistol.pocket' ? 3 : 1;
        expect(p.ticksLeft[i]! - ROYALE_AMMO_BASE, def.id).toBe(def.clipSize + def.clipSize * clips * 1000);
        expect(def.clipSize * clips).toBeLessThanOrEqual(def.reserve);
        seen.add(def.code);
      }
      sim.dispose();
    }
    expect(seen.has(C.doubleShotgun) && seen.has(C.pocketShotgun)).toBe(true);
  });

  it('a troca por abate do Bobo Chaos dá só as do loot (nada de arma de calor)', () => {
    const got = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const { sim, f } = royale({ seed, modifiers: ['swapOnKill'] });
      const v = sim.view();
      const [a, b] = [entity(sim, 0), entity(sim, 1)];
      meet(sim, a, 0, C.rifle, 40, 60, 30 + 30 * 1000);
      sim.step(f);
      f[0]!.weapon = P;
      // Atira depois da proteção de spawn (1,5 s).
      for (let t = 0; t < 3 * SIM_HZ && (v.flags[b]! & ENTITY_FLAG.dead) === 0; t++) {
        v.position.set([40, 0.5, 60], a * 3);
        v.position.set([40, 0.5, 57], b * 3);
        v.health[b] = 1;
        f[0]!.buttons = t > 1.6 * SIM_HZ ? BUTTON.fire : 0;
        sim.step(f);
      }
      expect(v.flags[b]! & ENTITY_FLAG.dead, `semente ${seed}`).not.toBe(0);
      got.add(v.loadout[a * WEAPON_SLOT_COUNT + P]!);
      sim.dispose();
    }
    const loot = ROYALE_LOOT.map((p) => p.code).filter((c) => isPrimaryWeapon(c) && c !== C.rifle);
    expect([...got].sort((x, y) => x - y)).toEqual(loot.sort((x, y) => x - y));
  });
});

describe('M14 (B): as armas novas na Caixa Misteriosa', () => {
  it('cada uma vai para o slot dela, cheia e na mão; as outras ficam', () => {
    const grid = createWorldGrid(40, 16, 60);
    fillBox(grid, 0, 0, 0, 39, 0, 59, concrete);
    const map = simMapFromMarkers({
      grid,
      blocks,
      markers: {
        spawns: [
          { x: 10, y: 0.5, z: 14, yaw: 0, team: 0 },
          { x: 10, y: 0.5, z: 4, yaw: 0, team: -1 },
        ],
        playArea: { minX: 0, minZ: 0, maxX: 20, maxZ: 30, killPlaneY: -10 },
        boxSpots: [{ x: 4, y: 0.5, z: 14.5, facing: 3 }],
      },
    });
    const recipe: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'zombies',
      map: 'test',
      seed: 7,
      teams: [{ humans: 'all', bots: [] }],
    };
    const sim = createSim({ recipe, map, humans: 1, zombies: 1 });
    const v = sim.view();
    const f = createInputFrames();
    const h = entity(sim, 0);
    const k = h * WEAPON_SLOT_COUNT;
    const mo = v.mapObjects!;
    const st = mo.boxState as Int32Array;
    const use = (): void => {
      f[0]!.buttons = 0;
      sim.step(f);
      f[0]!.buttons = BUTTON.use;
      sim.step(f);
      f[0]!.buttons = 0;
    };
    const have = [v.loadout[k]!, v.loadout[k + 1]!, v.loadout[k + 2]!];
    for (const code of [C.minigun, C.autoPistol, C.hammer]) {
      (v.position as Float64Array)[h * 3] = mo.boxX[0]!;
      (v.position as Float64Array)[h * 3 + 2] = mo.boxZ[0]! - 1;
      (v.points as Int32Array)[h] = ZOMBIE_BOX.cost;
      use();
      for (let t = 0; t < ZOMBIE_BOX.rollS * SIM_HZ + 2; t++) sim.step(f);
      expect(st[BOX.phase]).toBe(BOX_PHASE.offering);
      st[BOX.weapon] = code;
      use();
      const def = weaponDef(code)!;
      have[def.slot] = code;
      expect([v.loadout[k], v.loadout[k + 1], v.loadout[k + 2]], def.id).toEqual(have);
      expect([v.slot[h], v.weapon[h]], def.id).toEqual([def.slot, code]);
      expect([v.slotClip[k + def.slot], v.slotReserve[k + def.slot]], def.id).toEqual([def.clipSize, def.reserve]);
    }
    sim.dispose();
  });
});
