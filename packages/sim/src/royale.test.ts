import { builtinBotRef, MATCH_RECIPE_FORMAT, validateMatchRecipe, type MatchRecipe } from '@boboforces/format';
import { BUTTON, FRAME_HUMAN, type InputFrame } from '@boboforces/input';
import { BitReader, BitWriter } from '@boboforces/shared';
import { createTestBlocks, createWorldGrid, fillBox, makeCell, type MapSpawn } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { royaleWeaponCode, WEAPON_CODE, WEAPON_SLOT, weaponBase, weaponDef, weaponRarity } from './config/weapons.ts';
import { SIM_HZ } from './constants.ts';
import { WEAPON_NONE } from './context.ts';
import { ENTITY_FLAG, entityIndex } from './entity.ts';
import { createInputFrames } from './loop.ts';
import { createSim, type Sim, type SimMap } from './sim.ts';
import { CIRCLE, ROYALE, ROYALE_AMMO_BASE, ROYALE_UNDECIDED, royaleKillAmmo, ZONE } from './systems/royale.ts';
import type { SimEvent } from './events.ts';
import { PICKUP_KIND } from './view.ts';

/**
 * M7 (fase 6): o Bobo Royale Mini na sim. Um chão plano de 80 × 120 m com 4 largadas sem time nos cantos e 6 pontos de
 * loot no meio; humanos sem IA (as entradas, as posições e alguns itens são escritos aqui).
 */
const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);
const LOOT = [
  { x: 30, y: 0.5, z: 40 },
  { x: 50, y: 0.5, z: 40 },
  { x: 30, y: 0.5, z: 60 },
  { x: 50, y: 0.5, z: 60 },
  { x: 30, y: 0.5, z: 80 },
  { x: 50, y: 0.5, z: 80 },
];

function flatMap(): SimMap {
  const grid = createWorldGrid(160, 16, 240);
  fillBox(grid, 0, 0, 0, 159, 0, 239, concrete);
  const spawns: MapSpawn[] = [
    { x: 10.25, y: 0.5, z: 10.25, yaw: 0, team: -1 },
    { x: 70.25, y: 0.5, z: 10.25, yaw: 0, team: -1 },
    { x: 10.25, y: 0.5, z: 110.25, yaw: 0, team: -1 },
    { x: 70.25, y: 0.5, z: 110.25, yaw: 0, team: -1 },
  ];
  return { grid, blocks, spawns, playArea: { minX: 0, minZ: 0, maxX: 80, maxZ: 120 }, lootSpots: LOOT };
}

const recipe = (squad: 'solo' | 'duo', seed = 3): MatchRecipe => ({
  format: MATCH_RECIPE_FORMAT,
  mode: 'royale.mini',
  map: 'test',
  seed,
  royale: { squad },
  teams: [{ humans: 'all', bots: [] }],
});

const entity = (sim: Sim, c: number): number => entityIndex(sim.controllerEntity(c));
const DEAD = ENTITY_FLAG.dead;
const DOWNED = ENTITY_FLAG.downed;

function put(sim: Sim, e: number, x: number, z: number): void {
  const v = sim.view();
  v.position[e * 3] = x;
  v.position[e * 3 + 1] = 0.5;
  v.position[e * 3 + 2] = z;
}

function steps(sim: Sim, f: InputFrame[], n: number): void {
  for (let i = 0; i < n; i++) sim.step(f);
}

/** Escreve o item `kind` (com a munição da arma) no pickup `i`, em (x, z). */
function setItem(sim: Sim, i: number, kind: number, x: number, z: number, ammo = 0): void {
  const p = sim.view().pickups;
  p.kind[i] = kind;
  p.position[i * 3] = x;
  p.position[i * 3 + 1] = 0.5;
  p.position[i * 3 + 2] = z;
  p.ticksLeft[i] = ROYALE_AMMO_BASE + ammo;
}

/** Os pickups vivos de um tipo. */
function count(sim: Sim, kind: number): number {
  const p = sim.view().pickups;
  let n = 0;
  for (let i = 0; i < p.count; i++) if (p.alive[i] === 1 && p.kind[i] === kind) n++;
  return n;
}

/** Leva `e` para fora da zona e espera ele cair ou morrer (o dano da zona é lento: a vida vai a quase nada antes). */
function finishInZone(sim: Sim, f: InputFrame[], e: number): void {
  const v = sim.view();
  v.health[e] = 0.01;
  put(sim, e, 0.5, 0.5);
  const c = v.royale!.circle;
  // Fora do círculo de agora (o canto da área fica fora até da zona inicial? então a zona já encolheu ou o raio cobre):
  // o teste encolhe a zona à mão para o meio.
  c[CIRCLE.r] = Math.min(c[CIRCLE.r]!, 20);
  c[CIRCLE.cx] = 40;
  c[CIRCLE.cz] = 60;
  // A zona fere em pulsos de 0,5 s: até 1 s para o golpe chegar.
  for (let t = 0; t < SIM_HZ && (v.flags[e]! & (DEAD | DOWNED)) === 0; t++) sim.step(f);
}

describe('Bobo Royale na sim (M7 fase 6)', () => {
  it('a receita: solo, duplas e quartetos', () => {
    const limits = { maxBots: 40, maxLocalHumans: 4, maxViewDistanceM: 140 };
    const ok = validateMatchRecipe({ ...recipe('duo'), map: 'island' }, limits);
    if (!ok.ok) throw new Error('receita do Royale recusada');
    expect(ok.value.royale).toEqual({ squad: 'duo' });
    const bad = validateMatchRecipe({ ...recipe('duo'), map: 'island', royale: { squad: 'trio' } }, limits);
    if (!bad.ok) throw new Error('receita do Royale recusada');
    expect(bad.value.royale).toEqual({});
    expect(bad.warnings.some((w) => w.path === 'royale.squad')).toBe(true);
  });

  it('as raridades: o pente e o recuo melhoram, o dano não', () => {
    for (const base of [WEAPON_CODE.smg, WEAPON_CODE.shotgun, WEAPON_CODE.rifle, WEAPON_CODE.sniper]) {
      const common = weaponDef(base)!;
      expect(royaleWeaponCode(base, 0)).toBe(base);
      for (const rarity of [1, 2]) {
        const code = royaleWeaponCode(base, rarity);
        const def = weaponDef(code)!;
        expect(def.code).toBe(code);
        expect(weaponRarity(code)).toBe(rarity);
        expect(weaponBase(code)).toBe(base);
        expect(def.damage).toBe(common.damage);
        expect(def.clipSize).toBeGreaterThan(common.clipSize);
        expect(def.recoilKickDeg).toBeLessThan(common.recoilKickDeg);
        expect(def.grip).toBe(common.grip);
      }
    }
    // A pistola não tem raridade.
    expect(royaleWeaponCode(WEAPON_CODE.pistol, 2)).toBe(WEAPON_CODE.pistol);
  });

  it('solo: a largada, o loot, a troca de arma, o colete, a cura, a zona e o último vivo', () => {
    const sim = createSim({ recipe: recipe('solo'), map: flatMap(), humans: 4 });
    const v = sim.view();
    const ro = v.royale!;
    const f = createInputFrames();
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => entity(sim, k)) as [number, number, number, number];
    // Cada um no seu esquadrão, em cantos diferentes. RF: só com a faca (sem primária nem pistola).
    expect([a, b, c, d].map((e) => v.team[e])).toEqual([0, 1, 2, 3]);
    expect(new Set([a, b, c, d].map((e) => `${v.position[e * 3]},${v.position[e * 3 + 2]}`)).size).toBe(4);
    for (const e of [a, b, c, d]) {
      expect(v.loadout[e * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_NONE);
      expect(v.loadout[e * 4 + WEAPON_SLOT.secondary]).toBe(WEAPON_NONE);
      expect(v.weapon[e]).toBe(WEAPON_CODE.knife);
      expect(v.slot[e]).toBe(WEAPON_SLOT.melee);
    }
    // O loot: um ou dois itens por ponto; a zona esperando a 1ª fase, cobrindo a área.
    expect(v.pickups.count).toBeGreaterThanOrEqual(LOOT.length);
    expect(v.pickups.count).toBeLessThanOrEqual(LOOT.length * 2);
    expect(ro.squads).toBe(4);
    expect(ro.data[ZONE.stage]).toBe(0);
    expect(ro.data[ZONE.ticks]).toBe(ROYALE.zone[0]!.waitS * SIM_HZ);
    expect(ro.circle[CIRCLE.r]).toBeCloseTo(Math.hypot(80, 120) / 2, 6);
    sim.step(f);

    // A arma do chão: com a primária vazia, pega sozinho (e a mão vai nela, com o pente guardado no item).
    const rare = royaleWeaponCode(WEAPON_CODE.rifle, 1);
    const epic = royaleWeaponCode(WEAPON_CODE.smg, 2);
    setItem(sim, 0, PICKUP_KIND.weaponBase + rare, 20, 20, 7 + 30 * 1000);
    setItem(sim, 1, PICKUP_KIND.weaponBase + epic, 24, 20, 12 + 5 * 1000);
    setItem(sim, 2, PICKUP_KIND.armor100, 28, 20);
    setItem(sim, 3, PICKUP_KIND.heal, 32, 20);
    put(sim, a, 20, 20);
    sim.step(f);
    expect(v.loadout[a * 4 + WEAPON_SLOT.primary]).toBe(rare);
    expect(v.weapon[a]).toBe(rare);
    expect(v.slotClip[a * 4 + WEAPON_SLOT.primary]).toBe(7);
    expect(v.slotReserve[a * 4 + WEAPON_SLOT.primary]).toBe(30);
    // Com a primária ocupada, passar por cima não pega; apertar o usar troca (a de agora fica no chão).
    put(sim, a, 24, 20);
    steps(sim, f, 2);
    expect(v.loadout[a * 4 + WEAPON_SLOT.primary]).toBe(rare);
    const before = count(sim, PICKUP_KIND.weaponBase + rare);
    f[0]!.buttons = BUTTON.use;
    sim.step(f);
    f[0]!.buttons = 0;
    sim.step(f);
    expect(v.loadout[a * 4 + WEAPON_SLOT.primary]).toBe(epic);
    expect(v.slotClip[a * 4 + WEAPON_SLOT.primary]).toBe(12);
    expect(count(sim, PICKUP_KIND.weaponBase + rare)).toBe(before + 1);
    expect(count(sim, PICKUP_KIND.weaponBase + epic)).toBe(0);
    // O colete de 100 e o kit de cura pegam sozinhos.
    put(sim, a, 28, 20);
    sim.step(f);
    expect(v.armor[a]).toBe(100);
    put(sim, a, 32, 20);
    sim.step(f);
    expect(v.heals[a]).toBe(1);
    // A cura: segurar o usar 3 s (longe de arma e de aliado caído) cura 60 e gasta o kit.
    put(sim, a, 40, 60);
    v.health[a] = 30;
    f[0]!.buttons = BUTTON.use;
    steps(sim, f, ROYALE.healUseS * SIM_HZ - 2);
    expect(v.health[a]).toBe(30);
    expect(v.healTicks[a]).toBeGreaterThan(0);
    steps(sim, f, 3);
    f[0]!.buttons = 0;
    expect(v.health[a]).toBe(90);
    expect(v.heals[a]).toBe(0);

    // A zona: depois da espera, encolhe até o círculo da fase (num mapa pequeno o raio não cresce) e fere quem está
    // fora (2 HP/s na 1ª fase; o colete não segura).
    steps(sim, f, ro.data[ZONE.ticks]! + 1);
    expect(ro.data[ZONE.shrinking]).toBe(1);
    const shrink = ro.data[ZONE.ticks]!;
    steps(sim, f, shrink);
    expect(ro.data[ZONE.stage]).toBe(1);
    expect(ro.data[ZONE.shrinking]).toBe(0);
    expect(ro.circle[CIRCLE.r]).toBeLessThanOrEqual(Math.hypot(80, 120) / 2);
    // Neste mapa o círculo ainda cobre quase tudo: o teste o aperta à mão (a fase 1 só espera) e põe o b fora.
    ro.circle[CIRCLE.cx] = 40;
    ro.circle[CIRCLE.cz] = 60;
    ro.circle[CIRCLE.r] = 20;
    put(sim, b, 40, 100);
    const hp = v.health[b]!;
    steps(sim, f, SIM_HZ);
    expect(hp - v.health[b]!).toBeCloseTo(ROYALE.zone[1]!.dps, 0);

    // Morre o b (sem respawn): deixa o que pegou do chão (aqui, nada). A colocação dele é a 4ª.
    finishInZone(sim, f, b);
    expect(v.flags[b]! & DEAD).not.toBe(0);
    sim.step(f);
    expect(ro.data[ZONE.squadsAlive]).toBe(3);
    expect(ro.place[1]).toBe(4);
    steps(sim, f, 10 * SIM_HZ);
    expect(v.flags[b]! & DEAD).not.toBe(0);

    // Snapshot no meio: a zona, a colocação e os campos dos bobos vão junto (e o hash).
    const copy = createSim({ recipe: recipe('solo'), map: flatMap(), humans: 4 });
    const w = new BitWriter(512 * 1024);
    sim.writeSnapshot(w);
    copy.readSnapshot(new BitReader(w.bytes()));
    expect(copy.stateHash()).toEqual(sim.stateHash());
    steps(sim, f, 30);
    steps(copy, f, 30);
    expect(copy.stateHash()).toEqual(sim.stateHash());
    copy.dispose();

    // Os outros dois caem: o a é o último vivo e vence (no solo, o vencedor também é o bobo).
    finishInZone(sim, f, c);
    finishInZone(sim, f, d);
    steps(sim, f, 2);
    expect(ro.data[ZONE.winner]).toBe(0);
    expect(ro.place[0]).toBe(1);
    expect(v.match.phase).toBe('ended');
    expect(v.match.winnerTeam).toBe(0);
    expect(v.match.winnerEntity).toBe(sim.controllerEntity(0));
    sim.dispose();
  });

  it('duplas: o caído, o reviver, o tiro no caído e o esquadrão que cai inteiro', () => {
    const sim = createSim({ recipe: recipe('duo', 5), map: flatMap(), humans: 4 });
    const v = sim.view();
    const ro = v.royale!;
    const f = createInputFrames();
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => entity(sim, k)) as [number, number, number, number];
    expect([a, b, c, d].map((e) => v.team[e])).toEqual([0, 0, 1, 1]);
    // A dupla nasce junto.
    expect(v.position[a * 3]).toBe(v.position[b * 3]);
    expect(v.position[a * 3 + 2]).toBe(v.position[b * 3 + 2]);
    expect(ro.squads).toBe(2);
    sim.step(f);

    // O a cai (o b está de pé): caído com a vida de caído; o b segura o usar do lado 3 s e levanta ele.
    finishInZone(sim, f, a);
    expect(v.flags[a]! & DOWNED).not.toBe(0);
    expect(v.flags[a]! & DEAD).toBe(0);
    expect(v.health[a]).toBe(ROYALE.downHp);
    put(sim, a, 40, 60);
    put(sim, b, 40.5, 60);
    f[1]!.buttons = BUTTON.use;
    steps(sim, f, 3 * SIM_HZ + 2);
    f[1]!.buttons = 0;
    expect(v.flags[a]! & DOWNED).toBe(0);
    expect(v.health[a]).toBeGreaterThan(0);

    // O caído toma dano: a zona tira a vida de caído e ele morre (o esquadrão continua vivo com o b).
    finishInZone(sim, f, a);
    expect(v.flags[a]! & DOWNED).not.toBe(0);
    v.health[a] = 0.01;
    steps(sim, f, SIM_HZ);
    expect(v.flags[a]! & DEAD).not.toBe(0);
    expect(ro.data[ZONE.squadsAlive]).toBe(2);

    // Na outra dupla, o c cai e depois o d morre: sem ninguém de pé para levantar o c, a dupla sai no mesmo tick (o c
    // sangraria no começo do seguinte) e a dupla 0 vence.
    finishInZone(sim, f, c);
    expect(v.flags[c]! & DOWNED).not.toBe(0);
    put(sim, c, 40, 60);
    finishInZone(sim, f, d);
    expect(v.flags[d]! & DEAD).not.toBe(0);
    expect(ro.data[ZONE.winner]).toBe(0);
    expect(ro.place[1]).toBe(2);
    expect(v.match.phase).toBe('ended');
    expect(v.match.winnerTeam).toBe(0);
    sim.dispose();
  });

  it('revisão: o caído que sangra no snapshot (3 duplas) e a granada cozinhando não deixa pegar arma', () => {
    // 4 humanos e 2 bots parados (sem IA): 3 duplas.
    const recipe3: MatchRecipe = {
      ...recipe('duo', 7),
      teams: [{ humans: 'all', bots: [{ ref: builtinBotRef('normal'), count: 2 }] }],
    };
    const sim = createSim({ recipe: recipe3, map: flatMap(), humans: 4 });
    const v = sim.view();
    const ro = v.royale!;
    const f = createInputFrames();
    const [a1, a2] = [entity(sim, 0), entity(sim, 1)];
    sim.step(f);
    // O a1 cai; o a2 morre: o a1 sangra no começo do tick seguinte (antes do dano), e a cópia tirada agora segue igual.
    finishInZone(sim, f, a1);
    put(sim, a1, 40, 60);
    finishInZone(sim, f, a2);
    expect(v.flags[a2]! & DEAD).not.toBe(0);
    expect(ro.place[0]).toBe(3);
    const copy = createSim({ recipe: recipe3, map: flatMap(), humans: 4 });
    const w = new BitWriter(512 * 1024);
    sim.writeSnapshot(w);
    copy.readSnapshot(new BitReader(w.bytes()));
    steps(sim, f, 5);
    steps(copy, f, 5);
    expect(v.flags[a1]! & DEAD).not.toBe(0);
    expect(copy.view().flags[a1]! & DEAD).not.toBe(0);
    expect(copy.stateHash()).toEqual(sim.stateHash());
    copy.dispose();

    // A granada cozinhando: passar por cima de uma arma não pega (a mão fica na granada até lançar).
    const b1 = entity(sim, 2);
    const k = b1 * 4 + WEAPON_SLOT.throwable;
    v.slotClip[k] = 1;
    put(sim, b1, 20, 100);
    f[2]!.weapon = WEAPON_SLOT.throwable;
    steps(sim, f, 30);
    f[2]!.buttons = BUTTON.fire;
    steps(sim, f, 5);
    expect(v.cookTicks[b1]).toBeGreaterThanOrEqual(0);
    setItem(sim, 0, PICKUP_KIND.weaponBase + WEAPON_CODE.rifle, 20, 100, 30 + 30 * 1000);
    sim.step(f);
    expect(v.loadout[b1 * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_NONE);
    // Solta: a granada sai, e aí ele pega a arma.
    f[2]!.buttons = 0;
    f[2]!.weapon = WEAPON_SLOT.melee;
    steps(sim, f, 30);
    expect(v.loadout[b1 * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_CODE.rifle);
    sim.dispose();
  });

  it('a zona inteira: 5 fases até fechar (~8 min); o empate quando ninguém sobra', () => {
    const sim = createSim({ recipe: recipe('solo', 9), map: flatMap(), humans: 2 });
    const v = sim.view();
    const ro = v.royale!;
    const f = createInputFrames();
    const a = entity(sim, 0);
    const b = entity(sim, 1);
    let total = 0;
    for (const z of ROYALE.zone) total += z.waitS + z.shrinkS;
    expect(total).toBeGreaterThan(7 * 60);
    expect(total).toBeLessThan(10 * 60);
    // Os dois no meio do círculo final, com vida de sobra para a zona não acabar com eles antes do fim.
    const radii: number[] = [];
    for (let t = 0; t < (total + 1) * SIM_HZ && ro.data[ZONE.stage]! < ROYALE.zone.length; t++) {
      v.health[a] = 100;
      v.health[b] = 100;
      put(sim, a, ro.circle[CIRCLE.toCx]!, ro.circle[CIRCLE.toCz]!);
      put(sim, b, ro.circle[CIRCLE.toCx]!, ro.circle[CIRCLE.toCz]!);
      const before = ro.data[ZONE.stage]!;
      sim.step(f);
      if (ro.data[ZONE.stage] !== before) radii.push(ro.circle[CIRCLE.r]!);
    }
    expect(radii.length).toBe(ROYALE.zone.length);
    expect(radii[radii.length - 1]).toBe(0);
    for (let i = 1; i < radii.length; i++) expect(radii[i]).toBeLessThanOrEqual(radii[i - 1]!);
    expect(ro.data[ZONE.winner]).toBe(ROYALE_UNDECIDED);
    // Fechada: 40 HP/s em todo mundo; os dois morrem no mesmo tick: empate.
    for (let t = 0; t < 5 * SIM_HZ && v.match.phase !== 'ended'; t++) sim.step(f);
    expect(v.flags[a]! & DEAD).not.toBe(0);
    expect(v.flags[b]! & DEAD).not.toBe(0);
    expect(ro.data[ZONE.winner]).toBe(-1);
    expect(v.match.winnerTeam).toBe(-1);
    sim.dispose();
  });

  it('M11 (fase 5): o Royale Grande tem a zona dele (6 fases, ~12 min) e acaba com um vencedor', () => {
    const grande: MatchRecipe = { ...recipe('solo', 5), mode: 'royale.grande' };
    const sim = createSim({ recipe: grande, map: flatMap(), humans: 2 });
    const v = sim.view();
    const ro = v.royale!;
    expect(ro.zone).toBe(ROYALE.zoneGrande);
    expect(ro.zone.length).toBe(6);
    let total = 0;
    for (const z of ROYALE.zoneGrande) total += z.waitS + z.shrinkS;
    expect(total).toBeGreaterThanOrEqual(12 * 60);
    expect(total).toBeLessThanOrEqual(15 * 60);
    expect(ro.data[ZONE.ticks]).toBe(ROYALE.zoneGrande[0]!.waitS * SIM_HZ);
    // Sem tempo nem meta (como o Mini): quem acaba é o último esquadrão.
    expect(v.match.ticksLeft).toBe(-1);
    const f = createInputFrames();
    const a = entity(sim, 0);
    const b = entity(sim, 1);
    // O 1 fica no meio do próximo círculo; o 0 fica de fora e a zona o derruba: o 1 vence.
    let stages = 0;
    for (let t = 0; t < (total + 10) * SIM_HZ && v.match.phase !== 'ended'; t++) {
      v.health[b] = 100;
      put(sim, b, ro.circle[CIRCLE.toCx]!, ro.circle[CIRCLE.toCz]!);
      put(sim, a, 1, 1);
      const before = ro.data[ZONE.stage]!;
      sim.step(f);
      if (ro.data[ZONE.stage] !== before) stages++;
    }
    expect(v.match.phase).toBe('ended');
    expect(v.flags[a]! & DEAD).not.toBe(0);
    expect(v.flags[b]! & DEAD).toBe(0);
    expect(ro.data[ZONE.winner]).toBe(v.team[b]);
    expect(v.match.winnerTeam).toBe(v.team[b]);
    expect(stages).toBeGreaterThan(0);
    sim.dispose();
  });

  it('RF: a pistola é loot do chão (entra com a secundária vazia, nunca é troca) e o caído sem pistola não atira', () => {
    // A pistola sai no loot (pela semente, em algum dos 6 pontos de algumas partidas).
    expect(ROYALE.lootWeapons).toContain(WEAPON_CODE.pistol);
    let pistols = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s0 = createSim({ recipe: recipe('solo', seed), map: flatMap(), humans: 1 });
      pistols += count(s0, PICKUP_KIND.weaponBase + WEAPON_CODE.pistol);
      s0.dispose();
    }
    expect(pistols).toBeGreaterThan(0);

    const sim = createSim({ recipe: recipe('solo'), map: flatMap(), humans: 4 });
    const v = sim.view();
    const f = createInputFrames();
    const [a, b] = [entity(sim, 0), entity(sim, 1)];
    f[0]!.weapon = WEAPON_SLOT.melee;
    f[1]!.weapon = WEAPON_SLOT.melee;
    sim.step(f);
    // De faca na mão, a pistola do chão entra na secundária e vai para a mão (com a munição guardada no item).
    const pistol = PICKUP_KIND.weaponBase + WEAPON_CODE.pistol;
    setItem(sim, 0, pistol, 20, 20, 9 + 12 * 1000);
    put(sim, a, 20, 20);
    sim.step(f);
    expect(v.loadout[a * 4 + WEAPON_SLOT.secondary]).toBe(WEAPON_CODE.pistol);
    expect(v.loadout[a * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_NONE);
    expect(v.weapon[a]).toBe(WEAPON_CODE.pistol);
    expect(v.slotClip[a * 4 + WEAPON_SLOT.secondary]).toBe(9);
    expect(v.slotReserve[a * 4 + WEAPON_SLOT.secondary]).toBe(12);
    f[0]!.weapon = WEAPON_SLOT.secondary;
    // A primária do chão vai para a mão.
    setItem(sim, 1, PICKUP_KIND.weaponBase + WEAPON_CODE.smg, 24, 20, 30 + 30 * 1000);
    put(sim, a, 24, 20);
    sim.step(f);
    expect(v.loadout[a * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_CODE.smg);
    expect(v.weapon[a]).toBe(WEAPON_CODE.smg);
    f[0]!.weapon = WEAPON_SLOT.primary;
    // Com a pistola, outra pistola não entra nem é troca no usar (a primária fica, a pistola fica no chão).
    setItem(sim, 2, pistol, 28, 20, 12 + 12 * 1000);
    put(sim, a, 28, 20);
    steps(sim, f, 2);
    f[0]!.buttons = BUTTON.use;
    sim.step(f);
    f[0]!.buttons = 0;
    sim.step(f);
    expect(v.loadout[a * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_CODE.smg);
    expect(v.slotClip[a * 4 + WEAPON_SLOT.secondary]).toBe(9);
    expect(count(sim, pistol)).toBeGreaterThanOrEqual(1);
    // Com a primária na mão e sem pistola, a pistola do chão entra mas a mão fica na primária.
    v.loadout[b * 4 + WEAPON_SLOT.primary] = WEAPON_CODE.rifle;
    v.slotClip[b * 4 + WEAPON_SLOT.primary] = 30;
    f[1]!.weapon = WEAPON_SLOT.primary;
    steps(sim, f, 2);
    expect(v.weapon[b]).toBe(WEAPON_CODE.rifle);
    put(sim, b, 28, 20);
    sim.step(f);
    expect(v.loadout[b * 4 + WEAPON_SLOT.secondary]).toBe(WEAPON_CODE.pistol);
    expect(v.weapon[b]).toBe(WEAPON_CODE.rifle);
    sim.dispose();

    // Duplas: o caído sem pistola fica de faca na mão e não atira (o caído é "só a pistola").
    const duo = createSim({ recipe: recipe('duo', 5), map: flatMap(), humans: 4 });
    const dv = duo.view();
    const df = createInputFrames();
    const da = entity(duo, 0);
    duo.step(df);
    dv.loadout[da * 4 + WEAPON_SLOT.primary] = WEAPON_CODE.rifle;
    dv.slotClip[da * 4 + WEAPON_SLOT.primary] = 30;
    df[0]!.weapon = WEAPON_SLOT.primary;
    steps(duo, df, 2);
    expect(dv.weapon[da]).toBe(WEAPON_CODE.rifle);
    finishInZone(duo, df, da);
    expect(dv.flags[da]! & DOWNED).not.toBe(0);
    put(duo, da, 40, 60);
    df[0]!.buttons = BUTTON.fire;
    let shots = 0;
    const evs: SimEvent[] = [];
    for (let t = 0; t < SIM_HZ; t++) {
      duo.step(df);
      evs.length = 0;
      duo.drainEvents(evs);
      for (const ev of evs) if (ev.type === 'shot' && ev.shooter === duo.controllerEntity(0)) shots++;
    }
    expect(dv.weapon[da]).toBe(WEAPON_CODE.knife);
    expect(shots).toBe(0);
    expect(dv.slotClip[da * 4 + WEAPON_SLOT.primary]).toBe(30);
    duo.dispose();
  });

  it('RF: o abate dá umas poucas balas da arma (a da mão; de faca, a primária, senão a pistola; sem arma, nada)', () => {
    const sim = createSim({ recipe: recipe('solo'), map: flatMap(), humans: 4 });
    const v = sim.view();
    const f = createInputFrames();
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => entity(sim, k)) as [number, number, number, number];
    for (const fr of f) fr.weapon = WEAPON_SLOT.melee;
    // Passa a proteção do nascer.
    steps(sim, f, 2 * SIM_HZ);
    const ammo: { entity: number; weapon: number; amount: number }[] = [];
    const evs: SimEvent[] = [];
    const run = (n: number): void => {
      for (let t = 0; t < n; t++) {
        sim.step(f);
        evs.length = 0;
        sim.drainEvents(evs);
        for (const ev of evs)
          if (ev.type === 'ammo') ammo.push({ entity: ev.entity, weapon: ev.weapon, amount: ev.amount });
      }
    };
    /** O a, de faca na mão, golpeia de frente o `victim` (com 1 de vida) a 1,2 m. */
    const stab = (victim: number): void => {
      put(sim, a, 40, 60);
      put(sim, victim, 40, 58.8);
      v.health[victim] = 1;
      f[0]!.buttons = BUTTON.fire;
      run(1);
      f[0]!.buttons = 0;
      run(SIM_HZ);
      expect(v.flags[victim]! & DEAD).not.toBe(0);
    };
    const P = a * 4 + WEAPON_SLOT.primary;
    const S = a * 4 + WEAPON_SLOT.secondary;
    // De faca, com o fuzil na primária e a pistola: o fuzil ganha 6 (a pistola não).
    v.loadout[P] = WEAPON_CODE.rifle;
    v.slotClip[P] = 30;
    v.slotReserve[P] = 30;
    v.loadout[S] = WEAPON_CODE.pistol;
    v.slotClip[S] = 12;
    v.slotReserve[S] = 0;
    stab(b);
    expect(v.weapon[a]).toBe(WEAPON_CODE.knife);
    expect(v.slotReserve[P]).toBe(30 + ROYALE.killAmmo.rifle);
    expect(v.slotReserve[S]).toBe(0);
    expect(ammo).toEqual([{ entity: sim.controllerEntity(0), weapon: WEAPON_CODE.rifle, amount: 6 }]);
    // Sem primária: a pistola ganha 4.
    v.loadout[P] = WEAPON_NONE;
    v.slotClip[P] = 0;
    v.slotReserve[P] = 0;
    stab(c);
    expect(v.slotReserve[S]).toBe(ROYALE.killAmmo.pistol);
    expect(ammo[1]).toEqual({ entity: sim.controllerEntity(0), weapon: WEAPON_CODE.pistol, amount: 4 });
    // Sem arma de fogo: nada.
    v.loadout[S] = WEAPON_NONE;
    v.slotClip[S] = 0;
    v.slotReserve[S] = 0;
    stab(d);
    expect(ammo.length).toBe(2);
    sim.dispose();
  });

  it('RF: a tabela da munição do abate e a arma deixada só com o pente', () => {
    expect(royaleKillAmmo(WEAPON_CODE.shotgun)).toBe(2);
    expect(royaleKillAmmo(WEAPON_CODE.sniper)).toBe(1);
    expect(royaleKillAmmo(WEAPON_CODE.pistol)).toBe(4);
    expect(royaleKillAmmo(WEAPON_CODE.smg)).toBe(8);
    expect(royaleKillAmmo(WEAPON_CODE.rifle)).toBe(6);
    // A rara e a épica dão o mesmo da comum; a faca e a granada, nada; fora da tabela, 1/4 do pente.
    expect(royaleKillAmmo(royaleWeaponCode(WEAPON_CODE.smg, 2))).toBe(8);
    expect(royaleKillAmmo(WEAPON_CODE.knife)).toBe(0);
    expect(royaleKillAmmo(WEAPON_CODE.grenade)).toBe(0);
    expect(royaleKillAmmo(WEAPON_CODE.lmg)).toBe(Math.round(weaponDef(WEAPON_CODE.lmg)!.clipSize / 4));
    // Todas as do loot dão entre 1/5 e 1/3 do pente.
    for (const code of ROYALE.lootWeapons) {
      const n = royaleKillAmmo(code);
      // M14: a marreta e o bumerangue não têm bala.
      if (weaponDef(code)!.slot === WEAPON_SLOT.melee) {
        expect(n, String(code)).toBe(0);
        continue;
      }
      expect(n, String(code)).toBeGreaterThanOrEqual(1);
      expect(n, String(code)).toBeLessThanOrEqual(Math.ceil(weaponDef(code)!.clipSize / 3));
    }

    // Quem morre deixa a primária e a pistola com o pente (a reserva some), o colete e os kits.
    const sim = createSim({ recipe: recipe('solo'), map: flatMap(), humans: 2 });
    const v = sim.view();
    const f = createInputFrames();
    const b = entity(sim, 1);
    sim.step(f);
    v.loadout[b * 4 + WEAPON_SLOT.primary] = WEAPON_CODE.rifle;
    v.slotClip[b * 4 + WEAPON_SLOT.primary] = 10;
    v.slotReserve[b * 4 + WEAPON_SLOT.primary] = 60;
    v.loadout[b * 4 + WEAPON_SLOT.secondary] = WEAPON_CODE.pistol;
    v.slotClip[b * 4 + WEAPON_SLOT.secondary] = 5;
    v.slotReserve[b * 4 + WEAPON_SLOT.secondary] = 24;
    v.armor[b] = 50;
    const before = v.pickups.count;
    finishInZone(sim, f, b);
    expect(v.flags[b]! & DEAD).not.toBe(0);
    const p = v.pickups;
    const ammoOf = (kind: number): number => {
      for (let i = before; i < p.count; i++) if (p.alive[i] === 1 && p.kind[i] === kind) return p.ticksLeft[i]!;
      return -1;
    };
    expect(ROYALE.deathDropReserveClips).toBe(0);
    expect(ammoOf(PICKUP_KIND.weaponBase + WEAPON_CODE.rifle)).toBe(ROYALE_AMMO_BASE + 10);
    expect(ammoOf(PICKUP_KIND.weaponBase + WEAPON_CODE.pistol)).toBe(ROYALE_AMMO_BASE + 5);
    expect(ammoOf(PICKUP_KIND.armor50)).toBeGreaterThanOrEqual(0);
    // A faca e a granada vazia não caem.
    expect(ammoOf(PICKUP_KIND.weaponBase + WEAPON_CODE.knife)).toBe(-1);
    sim.dispose();
  });

  it('RF (revisão): o pedido velho do humano não desfaz a arma que a sim pôs na mão; a troca da sim sai forçada', () => {
    const sim = createSim({ recipe: recipe('solo'), map: flatMap(), humans: 4 });
    const v = sim.view();
    const f = createInputFrames();
    const a = entity(sim, 0);
    // O humano (quadro com a marca) pede a faca, como o amigo online que ainda não soube da troca.
    f[0]!.buttons = FRAME_HUMAN;
    f[0]!.weapon = WEAPON_SLOT.melee;
    sim.step(f);
    const switches: { weapon: number; forced: boolean }[] = [];
    const evs: SimEvent[] = [];
    const run = (n: number): void => {
      for (let t = 0; t < n; t++) {
        sim.step(f);
        evs.length = 0;
        sim.drainEvents(evs);
        for (const ev of evs) {
          if (ev.type === 'weapon' && ev.action === 'switch' && ev.entity === sim.controllerEntity(0)) {
            switches.push({ weapon: ev.weapon, forced: ev.forced });
          }
        }
      }
    };
    // O fuzil nos pés: vai para a mão (forçada) e fica, com o quadro ainda pedindo a faca por 1 s.
    setItem(sim, 0, PICKUP_KIND.weaponBase + WEAPON_CODE.rifle, 20, 20, 30 + 30 * 1000);
    put(sim, a, 20, 20);
    run(SIM_HZ);
    expect(v.weapon[a]).toBe(WEAPON_CODE.rifle);
    expect(switches).toEqual([{ weapon: WEAPON_CODE.rifle, forced: true }]);
    // O pedido muda (o mapeador seguiu a troca forçada e depois o humano aperta 3): vale, e não é forçada.
    f[0]!.weapon = WEAPON_SLOT.primary;
    run(2);
    f[0]!.weapon = WEAPON_SLOT.melee;
    run(SIM_HZ);
    expect(v.weapon[a]).toBe(WEAPON_CODE.knife);
    expect(switches[1]).toEqual({ weapon: WEAPON_CODE.knife, forced: false });
    // A última granada sai da mão: a sim escolhe outro slot que não o pedido (forçada).
    v.slotClip[a * 4 + WEAPON_SLOT.throwable] = 1;
    f[0]!.weapon = WEAPON_SLOT.throwable;
    run(30);
    expect(v.weapon[a]).toBe(WEAPON_CODE.grenade);
    f[0]!.buttons = FRAME_HUMAN | BUTTON.fire;
    run(5);
    f[0]!.buttons = FRAME_HUMAN;
    run(SIM_HZ);
    expect(v.slotClip[a * 4 + WEAPON_SLOT.throwable]).toBe(0);
    expect(v.weapon[a]).toBe(WEAPON_CODE.rifle);
    expect(switches[switches.length - 1]).toEqual({ weapon: WEAPON_CODE.rifle, forced: true });
    f[0]!.weapon = WEAPON_SLOT.primary;
    // Sem a marca de humano (os bots, os testes), o pedido vale em todo tick, como sempre.
    const b = entity(sim, 1);
    f[1]!.weapon = WEAPON_SLOT.melee;
    setItem(sim, 1, PICKUP_KIND.weaponBase + WEAPON_CODE.smg, 30, 30, 30 + 30 * 1000);
    put(sim, b, 30, 30);
    run(SIM_HZ);
    expect(v.loadout[b * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_CODE.smg);
    expect(v.weapon[b]).toBe(WEAPON_CODE.knife);
    sim.dispose();
  });

  it('RF (revisão): arma sem bala não cai nem entra sozinha; a pistola sem reserva troca por uma com mais bala', () => {
    // 3 bobos: a morte do b não acaba a partida (o usar só vale jogando).
    const sim = createSim({ recipe: recipe('solo'), map: flatMap(), humans: 3 });
    const v = sim.view();
    const f = createInputFrames();
    const [a, b] = [entity(sim, 0), entity(sim, 1)];
    sim.step(f);
    // Morreu recarregando com o pente zerado (e só pente): o fuzil some; a pistola com bala cai.
    v.loadout[b * 4 + WEAPON_SLOT.primary] = WEAPON_CODE.rifle;
    v.slotClip[b * 4 + WEAPON_SLOT.primary] = 0;
    v.slotReserve[b * 4 + WEAPON_SLOT.primary] = 60;
    v.loadout[b * 4 + WEAPON_SLOT.secondary] = WEAPON_CODE.pistol;
    v.slotClip[b * 4 + WEAPON_SLOT.secondary] = 3;
    const rifles = count(sim, PICKUP_KIND.weaponBase + WEAPON_CODE.rifle);
    const pistols = count(sim, PICKUP_KIND.weaponBase + WEAPON_CODE.pistol);
    finishInZone(sim, f, b);
    expect(count(sim, PICKUP_KIND.weaponBase + WEAPON_CODE.rifle)).toBe(rifles);
    expect(count(sim, PICKUP_KIND.weaponBase + WEAPON_CODE.pistol)).toBe(pistols + 1);
    // A arma do chão sem bala não entra sozinha.
    setItem(sim, 0, PICKUP_KIND.weaponBase + WEAPON_CODE.smg, 20, 20, 0);
    put(sim, a, 20, 20);
    steps(sim, f, 2);
    expect(v.loadout[a * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_NONE);
    // A pistola sem reserva (com 2 no pente) troca no usar por uma com mais bala; a velha cai com o pente dela.
    v.loadout[a * 4 + WEAPON_SLOT.secondary] = WEAPON_CODE.pistol;
    v.slotClip[a * 4 + WEAPON_SLOT.secondary] = 2;
    v.slotReserve[a * 4 + WEAPON_SLOT.secondary] = 0;
    setItem(sim, 1, PICKUP_KIND.weaponBase + WEAPON_CODE.pistol, 24, 20, 12 + 12 * 1000);
    put(sim, a, 24, 20);
    steps(sim, f, 2);
    f[0]!.buttons = BUTTON.use;
    sim.step(f);
    f[0]!.buttons = 0;
    sim.step(f);
    expect(v.slotClip[a * 4 + WEAPON_SLOT.secondary]).toBe(12);
    expect(v.slotReserve[a * 4 + WEAPON_SLOT.secondary]).toBe(12);
    // Com reserva, não troca mais.
    f[0]!.buttons = BUTTON.use;
    sim.step(f);
    f[0]!.buttons = 0;
    sim.step(f);
    expect(v.slotReserve[a * 4 + WEAPON_SLOT.secondary]).toBe(12);
    expect(v.slotClip[a * 4 + WEAPON_SLOT.secondary]).toBe(12);
    sim.dispose();
  });

  it('determinístico: a mesma semente, o mesmo loot e o mesmo hash', () => {
    const run = (): string => {
      const sim = createSim({ recipe: recipe('solo', 21), map: flatMap(), humans: 4 });
      const f = createInputFrames();
      steps(sim, f, 600);
      const p = sim.view().pickups;
      const kinds = Array.from(p.kind.subarray(0, p.count)).join(',');
      const out = `${kinds}|${sim.stateHash()}`;
      sim.dispose();
      return out;
    };
    expect(run()).toBe(run());
  });
});
