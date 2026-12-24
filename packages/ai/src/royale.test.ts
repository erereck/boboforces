import { builtinBotRef, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { buildNavGrid } from '@boboforces/nav';
import {
  BOBO_NAV_METRICS,
  CIRCLE,
  PICKUP_KIND,
  ROYALE_AMMO_BASE,
  royaleWeaponCode,
  SIM_HZ,
  WEAPON_CODE,
  WEAPON_NONE,
  WEAPON_SLOT,
  ZONE,
  type SimMap,
} from '@boboforces/sim';
import { createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { createHeadlessMatch, type HeadlessMatch } from './headless.ts';
import { AI_ROYALE, itemValue, royaleBareReachM, royaleEngage, royaleHasGun } from './royale.ts';

/**
 * M7 (fase 7): a IA do Bobo Royale num chão plano de 80 × 80 m com navegação: 2 bots Normal em cantos opostos (longe
 * demais para brigar no começo) e pontos de loot espalhados. O teste escreve a zona, a vida e os itens na view.
 */
const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);
const LOOT = [
  { x: 12, y: 0.5, z: 12 },
  { x: 68, y: 0.5, z: 68 },
  { x: 40, y: 0.5, z: 40 },
  { x: 20, y: 0.5, z: 60 },
  { x: 60, y: 0.5, z: 20 },
];

function flatMap(): SimMap {
  const grid = createWorldGrid(160, 16, 160);
  fillBox(grid, 0, 0, 0, 159, 0, 159, concrete);
  return {
    grid,
    blocks,
    spawns: [
      { x: 6.25, y: 0.5, z: 6.25, yaw: 0, team: -1 },
      { x: 74.25, y: 0.5, z: 74.25, yaw: 0, team: -1 },
    ],
    playArea: { minX: 1, minZ: 1, maxX: 79, maxZ: 79 },
    lootSpots: LOOT,
    nav: buildNavGrid({ grid, blocks }, BOBO_NAV_METRICS),
  };
}

const recipe: MatchRecipe = {
  format: MATCH_RECIPE_FORMAT,
  mode: 'royale.mini',
  map: 'test',
  seed: 11,
  royale: { squad: 'solo' },
  teams: [{ bots: [{ ref: builtinBotRef('normal'), count: 2 }] }],
};

/** Passos com o outro bot (`hold`) preso no canto oposto ao de `e` (longe demais para brigar). */
function steps(m: HeadlessMatch, n: number, hold = -1): void {
  for (let i = 0; i < n; i++) {
    if (hold >= 0) park(m, hold);
    m.step();
  }
}

function park(m: HeadlessMatch, o: number): void {
  const v = m.sim.view();
  v.position[o * 3] = 2;
  v.position[o * 3 + 1] = 0.5;
  v.position[o * 3 + 2] = 78;
}

/** O bobo do controlador de bot `k`. */
function bot(m: HeadlessMatch, k: number): number {
  return m.sim.controllerEntity(4 + k) & 0xffff;
}

/**
 * Troca todo o loot do chão por `kind` (com a munição) em (x, z) no 1º pickup (vivo); o resto vira colete de 50 num canto
 * (o bot, de colete 100, não quer; longe do mapa eles cairiam no vazio e o pool esvaziaria).
 */
function onlyItem(m: HeadlessMatch, kind: number, x: number, z: number, ammo = 0): void {
  const p = m.sim.view().pickups;
  for (let i = 0; i < p.count; i++) {
    p.alive[i] = 1;
    p.kind[i] = i === 0 ? kind : PICKUP_KIND.armor50;
    p.position[i * 3] = i === 0 ? x : 78;
    p.position[i * 3 + 1] = 0.5;
    p.position[i * 3 + 2] = i === 0 ? z : 2;
    p.ticksLeft[i] = ROYALE_AMMO_BASE + ammo;
  }
}

describe('IA do Bobo Royale (M7 fase 7)', () => {
  it('o valor dos itens: a arma melhor, o colete melhor, o kit até o teto', () => {
    const m = createHeadlessMatch({ recipe, map: flatMap(), humans: 0 });
    const v = m.sim.view();
    const e = bot(m, 0);
    const rifle = PICKUP_KIND.weaponBase + WEAPON_CODE.rifle;
    const epic = PICKUP_KIND.weaponBase + royaleWeaponCode(WEAPON_CODE.rifle, 2);
    // Sem primária, qualquer arma vale muito; com o fuzil comum (com bala), só o raro ou o épico.
    expect(itemValue(v, e, rifle, 100)).toBeGreaterThan(5);
    v.loadout[e * 4 + WEAPON_SLOT.primary] = WEAPON_CODE.rifle;
    v.slotClip[e * 4 + WEAPON_SLOT.primary] = 30;
    expect(itemValue(v, e, rifle, 100)).toBe(0);
    expect(itemValue(v, e, epic, 100)).toBeGreaterThan(1);
    expect(itemValue(v, e, PICKUP_KIND.armor50, 100)).toBe(2);
    v.armor[e] = 100;
    expect(itemValue(v, e, PICKUP_KIND.armor100, 100)).toBe(0);
    v.heals[e] = 3;
    expect(itemValue(v, e, PICKUP_KIND.heal, 100)).toBe(0);
    m.dispose();
  });

  it('RF: de faca, a arma vale mais que tudo; a pistola só com a secundária vazia; sem bala, troca por qualquer uma', () => {
    const m = createHeadlessMatch({ recipe, map: flatMap(), humans: 0 });
    const v = m.sim.view();
    const e = bot(m, 0);
    const k = e * 4;
    const rifle = PICKUP_KIND.weaponBase + WEAPON_CODE.rifle;
    const smg = PICKUP_KIND.weaponBase + WEAPON_CODE.smg;
    const pistol = PICKUP_KIND.weaponBase + WEAPON_CODE.pistol;
    // A largada: só a faca na mão.
    expect(v.weapon[e]).toBe(WEAPON_CODE.knife);
    expect(royaleHasGun(v, e)).toBe(false);
    // De faca: a pistola e o fuzil valem mais que o colete de 100 e o kit.
    const armor = itemValue(v, e, PICKUP_KIND.armor100, 100);
    expect(itemValue(v, e, pistol, 100)).toBeGreaterThan(armor + 2);
    expect(itemValue(v, e, rifle, 100)).toBeGreaterThan(itemValue(v, e, pistol, 100));
    // A arma do chão sem bala nenhuma não vale nada.
    expect(itemValue(v, e, rifle, 100, 0)).toBe(0);
    // Com a pistola (com bala): outra pistola não vale; o fuzil ainda vale (sem o bônus de quem está de faca).
    v.loadout[k + WEAPON_SLOT.secondary] = WEAPON_CODE.pistol;
    v.slotClip[k + WEAPON_SLOT.secondary] = 12;
    expect(royaleHasGun(v, e)).toBe(true);
    expect(itemValue(v, e, pistol, 100)).toBe(0);
    expect(itemValue(v, e, rifle, 100)).toBeGreaterThan(5);
    // Com a primária com bala e sem pistola: a pistola vale pouco.
    v.loadout[k + WEAPON_SLOT.secondary] = WEAPON_NONE;
    v.slotClip[k + WEAPON_SLOT.secondary] = 0;
    v.loadout[k + WEAPON_SLOT.primary] = WEAPON_CODE.rifle;
    v.slotClip[k + WEAPON_SLOT.primary] = 30;
    expect(itemValue(v, e, pistol, 100)).toBeGreaterThan(0);
    expect(itemValue(v, e, pistol, 100)).toBeLessThan(1);
    expect(itemValue(v, e, smg, 100)).toBe(0);
    // O fuzil sem bala nenhuma: a SMG do chão (com bala) vale como se estivesse de faca.
    v.slotClip[k + WEAPON_SLOT.primary] = 0;
    v.slotReserve[k + WEAPON_SLOT.primary] = 0;
    expect(royaleHasGun(v, e)).toBe(false);
    expect(itemValue(v, e, smg, 100, 30 + 30 * 1000)).toBeGreaterThan(5);
    // A briga: de faca, só de colado (mesmo ferido); armado, ferido, revida de longe.
    expect(royaleEngage(v, e, 4, true)).toBe(true);
    expect(royaleEngage(v, e, 12, true)).toBe(false);
    v.slotClip[k + WEAPON_SLOT.primary] = 30;
    expect(royaleEngage(v, e, 12, true)).toBe(true);
    m.dispose();
  });

  it('M14 (B): a marreta vale no lugar da faca e menos que uma arma; outra secundária, só se for melhor', () => {
    const m = createHeadlessMatch({ recipe, map: flatMap(), humans: 0 });
    const v = m.sim.view();
    const e = bot(m, 0);
    const k = e * 4;
    const on = (code: number): number => PICKUP_KIND.weaponBase + code;
    const hammer = on(WEAPON_CODE.hammer);
    const boomerang = on(WEAPON_CODE.boomerang);
    const pistol = on(WEAPON_CODE.pistol);
    const chatter = on(WEAPON_CODE.autoPistol);
    // A de corpo a corpo não tem bala: o 0 do item não a zera; perto de qualquer arma de fogo, ela é a segunda opção.
    expect(itemValue(v, e, hammer, 100, 0)).toBeGreaterThan(0);
    expect(itemValue(v, e, hammer, 100, 0)).toBeLessThan(itemValue(v, e, pistol, 100, 12) / 4);
    // De bumerangue, briga até onde ele chega; e não troca um corpo a corpo novo por outro.
    expect(royaleEngage(v, e, 8, false)).toBe(false);
    expect(royaleBareReachM(v, e)).toBe(AI_ROYALE.engageKnifeM);
    v.loadout[k + WEAPON_SLOT.melee] = WEAPON_CODE.boomerang;
    expect(royaleEngage(v, e, 8, false)).toBe(true);
    expect(royaleBareReachM(v, e)).toBe(AI_ROYALE.engageThrowM);
    expect(itemValue(v, e, hammer, 100, 0)).toBe(0);
    expect(itemValue(v, e, boomerang, 100, 0)).toBe(0);
    // Com a Pop Gun, a Chatterbox vale a troca; com a Chatterbox, a Pop Gun não (senão ele trocaria as duas sem parar).
    v.loadout[k + WEAPON_SLOT.secondary] = WEAPON_CODE.pistol;
    v.slotClip[k + WEAPON_SLOT.secondary] = 12;
    v.slotReserve[k + WEAPON_SLOT.secondary] = 12;
    expect(itemValue(v, e, chatter, 100, 20 + 20 * 1000)).toBeGreaterThan(0);
    v.loadout[k + WEAPON_SLOT.secondary] = WEAPON_CODE.autoPistol;
    expect(itemValue(v, e, pistol, 100, 12 + 12 * 1000)).toBe(0);
    m.dispose();
  });

  it('RF: de faca, vai até a pistola do chão e pega (a mão vai nela)', () => {
    const m = createHeadlessMatch({ recipe, map: flatMap(), humans: 0 });
    const v = m.sim.view();
    const e = bot(m, 0);
    const o = bot(m, 1);
    m.step();
    v.armor[e] = 100;
    const sx = v.position[e * 3]! > 40 ? v.position[e * 3]! - 8 : v.position[e * 3]! + 8;
    const sz = v.position[e * 3 + 2]! > 40 ? v.position[e * 3 + 2]! - 6 : v.position[e * 3 + 2]! + 6;
    onlyItem(m, PICKUP_KIND.weaponBase + WEAPON_CODE.pistol, sx, sz, 12 + 12 * 1000);
    for (let t = 0; t < 20 * SIM_HZ && v.loadout[e * 4 + WEAPON_SLOT.secondary] === WEAPON_NONE; t++) steps(m, 1, o);
    expect(v.loadout[e * 4 + WEAPON_SLOT.secondary]).toBe(WEAPON_CODE.pistol);
    steps(m, 30, o);
    expect(v.weapon[e]).toBe(WEAPON_CODE.pistol);
    m.dispose();
  });

  it('looteia: vai até a arma do chão e pega; com a primária, troca pela melhor no usar', () => {
    const m = createHeadlessMatch({ recipe, map: flatMap(), humans: 0 });
    const v = m.sim.view();
    const e = bot(m, 0);
    const o = bot(m, 1);
    m.step();
    v.armor[e] = 100;
    // A SMG a uns 10 m do bot, para dentro do mapa.
    const sx = v.position[e * 3]! > 40 ? v.position[e * 3]! - 8 : v.position[e * 3]! + 8;
    const sz = v.position[e * 3 + 2]! > 40 ? v.position[e * 3 + 2]! - 6 : v.position[e * 3 + 2]! + 6;
    onlyItem(m, PICKUP_KIND.weaponBase + WEAPON_CODE.smg, sx, sz, 30 + 30 * 1000);
    for (let t = 0; t < 20 * SIM_HZ && v.loadout[e * 4 + WEAPON_SLOT.primary] === WEAPON_NONE; t++) steps(m, 1, o);
    expect(v.loadout[e * 4 + WEAPON_SLOT.primary]).toBe(WEAPON_CODE.smg);
    // O fuzil épico a uns 15 m: ele vai e troca (a SMG fica no chão).
    const epic = royaleWeaponCode(WEAPON_CODE.rifle, 2);
    const x = v.position[e * 3]! > 40 ? v.position[e * 3]! - 12 : v.position[e * 3]! + 12;
    const z = v.position[e * 3 + 2]! > 40 ? v.position[e * 3 + 2]! - 9 : v.position[e * 3 + 2]! + 9;
    onlyItem(m, PICKUP_KIND.weaponBase + epic, x, z, 45 + 45 * 1000);
    for (let t = 0; t < 20 * SIM_HZ && v.loadout[e * 4 + WEAPON_SLOT.primary] !== epic; t++) steps(m, 1, o);
    expect(v.loadout[e * 4 + WEAPON_SLOT.primary]).toBe(epic);
    m.dispose();
  });

  it('a zona: fora do círculo, corre para dentro; machucado e sem inimigo perto, usa o kit', () => {
    const m = createHeadlessMatch({ recipe, map: flatMap(), humans: 0 });
    const v = m.sim.view();
    const ro = v.royale!;
    const e = bot(m, 0);
    const o = bot(m, 1);
    m.step();
    v.armor[e] = 100;
    onlyItem(m, PICKUP_KIND.armor50, 78, 2);
    // A zona à mão: um círculo de 12 m no meio, esperando (o bot está num canto, fora).
    const c = ro.circle;
    for (const k of [CIRCLE.cx, CIRCLE.toCx, CIRCLE.fromCx, CIRCLE.cz, CIRCLE.toCz, CIRCLE.fromCz]) c[k] = 40;
    for (const k of [CIRCLE.r, CIRCLE.toR, CIRCLE.fromR]) c[k] = 12;
    ro.data[ZONE.ticks] = 1_000_000;
    const inside = (): boolean => Math.hypot(v.position[e * 3]! - 40, v.position[e * 3 + 2]! - 40) < 12;
    expect(inside()).toBe(false);
    for (let t = 0; t < 20 * SIM_HZ && !inside(); t++) steps(m, 1, o);
    expect(inside()).toBe(true);
    // Machucado, com 2 kits e ninguém perto: cura (60 por kit, 3 s cada) até passar da linha da cura.
    v.health[e] = 30;
    v.heals[e] = 2;
    steps(m, 8 * SIM_HZ, o);
    expect(v.health[e]).toBeGreaterThanOrEqual(90);
    expect(v.heals[e]).toBeLessThan(2);
    m.dispose();
  });

  /** O bot com `melee`, levando tiro de um armado parado a 8 m por 2 s: a que distância dele termina, e o colete dele. */
  const underFire = (melee: number): { away: number; armor: number } => {
    const m = createHeadlessMatch({ recipe, map: flatMap(), humans: 0 });
    const v = m.sim.view();
    const e = bot(m, 0);
    const o = bot(m, 1);
    m.step();
    // O colete de 100 a ~7 m do bot (mais longe do atirador), que ele iria buscar; o atirador de fuzil a 8 m, parado.
    v.armor[e] = 0;
    v.loadout[e * 4 + WEAPON_SLOT.melee] = melee;
    onlyItem(m, PICKUP_KIND.armor100, 33, 38);
    v.loadout[o * 4 + WEAPON_SLOT.primary] = WEAPON_CODE.rifle;
    v.slotClip[o * 4 + WEAPON_SLOT.primary] = 30;
    const pin = (who: number, x: number, z: number): void => {
      v.position[who * 3] = x;
      v.position[who * 3 + 1] = 0.5;
      v.position[who * 3 + 2] = z;
    };
    // Parado no meio, vê o atirador (a reação passa); aí leva os tiros dele (o dano e o agressor escritos na view).
    for (let t = 0; t < SIM_HZ; t++) {
      pin(o, 40, 32);
      pin(e, 40, 40);
      m.step();
    }
    for (let t = 0; t < 2 * SIM_HZ; t++) {
      pin(o, 40, 32);
      if (t % 20 === 0) {
        v.health[e] = Math.max(30, v.health[e]! - 5);
        v.lastAttacker[e] = m.sim.controllerEntity(5);
      }
      m.step();
    }
    const out = { away: Math.hypot(v.position[e * 3]! - 40, v.position[e * 3 + 2]! - 32), armor: v.armor[e]! };
    m.dispose();
    return out;
  };

  it('RF (revisão): de faca e levando tiro de um armado a 8 m, foge (sai da linha de tiro) em vez de ficar lootando', () => {
    // Não partiu para a facada (de faca, só briga colado) nem ficou lootando na linha de tiro: fugiu para longe.
    const { away, armor } = underFire(WEAPON_CODE.knife);
    expect(away, `${away.toFixed(1)} m do atirador`).toBeGreaterThan(14);
    expect(armor).toBe(0);
  });

  it('M14 (B, revisão): de bumerangue, a 8 m ele briga (o bumerangue chega lá) em vez de fugir', () => {
    const { away } = underFire(WEAPON_CODE.boomerang);
    expect(away, `${away.toFixed(1)} m do atirador`).toBeLessThan(10);
  });

  it('M11 (fase 5): no Royale Grande, vai para o círculo novo 40 s antes de encolher (no Mini, 20 s)', () => {
    /**
     * Dentro do círculo de agora, fora do próximo (no canto oposto), com um colete a 24 m ao longo da borda e `waitS`
     * até o encolher: em 2 s, o bot já saiu na diagonal, para a zona nova (e não pela borda, para o colete)?
     */
    const leaves = (mode: string, waitS: number): boolean => {
      const m = createHeadlessMatch({ recipe: { ...recipe, mode }, map: flatMap(), humans: 0 });
      const v = m.sim.view();
      const ro = v.royale!;
      const e = bot(m, 0);
      const o = bot(m, 1);
      m.step();
      v.armor[e] = 0;
      const bx = v.position[e * 3]!;
      const bz = v.position[e * 3 + 2]!;
      const low = bx < 40;
      onlyItem(m, PICKUP_KIND.armor100, bx, low ? bz + 24 : bz - 24);
      // O círculo de agora cobre tudo; o próximo, de 8 m, no ponto de loot do canto oposto ao do bot.
      const c = ro.circle;
      for (const k of [CIRCLE.cx, CIRCLE.cz, CIRCLE.fromCx, CIRCLE.fromCz]) c[k] = 40;
      for (const k of [CIRCLE.r, CIRCLE.fromR]) c[k] = 200;
      for (const k of [CIRCLE.toCx, CIRCLE.toCz]) c[k] = low ? 68 : 12;
      c[CIRCLE.toR] = 8;
      for (let t = 0; t < 2 * SIM_HZ; t++) {
        ro.data[ZONE.ticks] = waitS * SIM_HZ;
        steps(m, 1, o);
      }
      const across = Math.abs(v.position[e * 3]! - bx);
      m.dispose();
      return across > 3;
    };
    expect(leaves('royale.grande', 30)).toBe(true);
    expect(leaves('royale.mini', 30)).toBe(false);
    expect(leaves('royale.mini', 15)).toBe(true);
  });
});
