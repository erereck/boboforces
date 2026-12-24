import { isKnownContentId, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { BUTTON, WEAPON_SLOT_COUNT, type InputFrame } from '@boboforces/input';
import { BitReader, BitWriter, pitchToI16, yawToU16 } from '@boboforces/shared';
import { cellCenter, createTestBlocks, createWorldGrid, fillBox, makeCell, type MapSpawn } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { BASE_HP, METRICS } from './config/metrics.ts';
import {
  ARSENAL,
  BIG_BRRT,
  burstPauseS,
  isPrimaryWeapon,
  loadoutWeapon,
  NO_WEAPON_CHOICE,
  paintPrimaryFor,
  WEAPON_CODE,
  WEAPON_DESMONTADOR,
  WEAPON_FIRE,
  WEAPON_M14_FIRST,
  WEAPON_PAINT_MARKER,
  WEAPON_PAINT_PUMP,
  WEAPON_PAINT_SNIPER,
  WEAPON_SLOT,
  weaponCodeOf,
  weaponDef,
  weaponFamily,
  weaponMaskBit,
  WEAPONS,
  WEAPONS_M10,
  WEAPONS_M14,
  weaponSlotOf,
  type WeaponDef,
} from './config/weapons.ts';
import { SIM_HZ } from './constants.ts';
import { WEAPON_NONE, type SimContext } from './context.ts';
import { ENTITY_FLAG, entityIndex, NULL_ENTITY } from './entity.ts';
import type { SimEvent } from './events.ts';
import { aimPointWorld, type AimPoint } from './hitbox.ts';
import { createInputFrames } from './loop.ts';
import { createSim, type Sim, type SimMap } from './sim.ts';
import { SimState } from './state.ts';
import { sideWeapon } from './systems/loadout.ts';
import { STRIKE_BUY_BASE } from './systems/strike.ts';
import { chargeDamage } from './systems/weapon-acts.ts';
import { heatCooled } from './systems/weapons.ts';
import { PICKUP_KIND, spotWeapon } from './view.ts';

/**
 * M14 (A0): a base do arsenal novo. A tabela (códigos 32 a 47, ids, máscara de 32 bits, os campos dos comportamentos
 * novos), cada arma atirando e matando do jeito dela, a escolha de cada slot, e os pickups das armas de código
 * acima do 31. Os comportamentos novos têm os testes deles (`weapon-*.test.ts`).
 */

const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);
const FLOOR = 0.5;
const PAST_PROTECTION = Math.round(1.6 * SIM_HZ);
const W = WEAPON_SLOT_COUNT;

function flat(): ReturnType<typeof createWorldGrid> {
  const grid = createWorldGrid(40, 16, 120);
  fillBox(grid, 0, 0, 0, 39, 0, 119, concrete);
  return grid;
}

/** O 0 em `z0` olhando para -Z e o 1 em `z1` (< z0), num chão de 20 × 60 m. */
function duel(
  z0: number,
  z1: number,
  extra: Partial<MatchRecipe> = {},
  primary: number = WEAPON_CODE.rifle,
  weaponSpots?: SimMap['weaponSpots'],
): { sim: Sim; f: InputFrame[] } {
  const spawns: MapSpawn[] = [
    { x: cellCenter(20), y: FLOOR, z: z0, yaw: 0, team: 0 },
    { x: cellCenter(20), y: FLOOR, z: z1, yaw: Math.PI, team: 1 },
  ];
  const recipe: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'test',
    seed: 17,
    match: { timeLimitS: 0, scoreLimit: 0 },
    teams: [
      { humans: 1, bots: [] },
      { humans: 1, bots: [] },
    ],
    ...extra,
  };
  const map: SimMap = { grid: flat(), blocks, spawns, ...(weaponSpots ? { weaponSpots } : {}) };
  return { sim: createSim({ recipe, map, humans: 2, primaries: [primary] }), f: createInputFrames() };
}

const entity = (sim: Sim, c: number): number => entityIndex(sim.controllerEntity(c));
const loadout = (sim: Sim, c: number): number[] => {
  const k = entity(sim, c) * W;
  return Array.from(sim.view().loadout.slice(k, k + W));
};

function run(sim: Sim, f: InputFrame[], ticks: number, onEvent?: (ev: SimEvent) => void): void {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.step(f);
    events.length = 0;
    sim.drainEvents(events);
    if (onEvent) for (const ev of events) onEvent(ev);
  }
}

/** Aponta `c` para o peito do `target` a partir do olho em pé; projétil com gravidade sobe a mira pelo arco baixo. */
function aimAtBody(sim: Sim, f: InputFrame, c: number, target: number, def: WeaponDef): void {
  const v = sim.view();
  const p: AimPoint = { x: 0, y: 0, z: 0 };
  aimPointWorld(v, entity(sim, target), false, p);
  const e = entity(sim, c);
  const dx = p.x - v.position[e * 3]!;
  const dy = p.y - (v.position[e * 3 + 1]! + METRICS.eyeHeight);
  const dz = p.z - v.position[e * 3 + 2]!;
  const d = Math.hypot(dx, dz);
  let pitch = Math.atan2(dy, d);
  if (def.projectileGravity > 0) {
    const v2 = def.projectileSpeed * def.projectileSpeed;
    const g = def.projectileGravity;
    pitch = Math.atan((v2 - Math.sqrt(v2 * v2 - g * (g * d * d + 2 * dy * v2))) / (g * d));
  }
  f.yaw = yawToU16(Math.atan2(-dx, -dz));
  f.pitch = pitchToI16(pitch);
}

/** Mata o bobo `c` (a vida a 0 pelo plano de morte: a sim faz o resto) e espera ele renascer. */
function respawnOf(sim: Sim, f: InputFrame[], c: number): void {
  const v = sim.view();
  const e = entity(sim, c);
  v.position[e * 3 + 1] = -100;
  run(sim, f, 2);
  expect(v.flags[e]! & ENTITY_FLAG.dead).not.toBe(0);
  for (let i = 0; i < 20 * SIM_HZ && (v.flags[e]! & ENTITY_FLAG.dead) !== 0; i++) run(sim, f, 1);
  expect(v.flags[e]! & ENTITY_FLAG.dead).toBe(0);
}

const bits = (...codes: number[]): number => codes.reduce((m, c) => m | weaponMaskBit(c), 0) >>> 0;

describe('M14: a tabela das 16 armas', () => {
  it('códigos 32 a 47, ids e modelos conhecidos, o slot da arma-base e a máscara de 32 bits', () => {
    expect(WEAPONS_M14.map((w) => w.id)).toEqual([
      'rifle.burst',
      'rifle.heavy',
      'rifle.ricochet',
      'smg.rapid',
      'smg.drum',
      'smg.beam',
      'pistol.auto',
      'pistol.pocket',
      'shotgun.double',
      'shotgun.air',
      'sniper.charge',
      'lmg.minigun',
      'rocket.mini',
      'rocket.sticky',
      'knife.hammer',
      'knife.boomerang',
    ]);
    WEAPONS_M14.forEach((w, i) => {
      expect(w.code, w.id).toBe(WEAPON_M14_FIRST + i);
      expect(weaponDef(w.code)).toBe(w);
      expect(weaponCodeOf(w.id)).toBe(w.code);
      expect(isKnownContentId(`weapon:${w.id}`), w.id).toBe(true);
      expect(isKnownContentId(`model:${w.id}`), w.id).toBe(true);
      // A arma-base do M2 é a do prefixo, do mesmo slot (a reserva de modelo e de som, e o fallback do id).
      const base = weaponDef(weaponFamily(w.code))!;
      expect(base.id, w.id).toBe(w.id.slice(0, w.id.indexOf('.')));
      expect(base.slot, w.id).toBe(w.slot);
      expect(weaponSlotOf(w.code), w.id).toBe(w.slot);
      expect(isPrimaryWeapon(w.code), w.id).toBe(w.slot === WEAPON_SLOT.primary);
    });
    // Os códigos do `WEAPON_CODE` são os das tabelas (nenhum repetido, nenhum sem arma).
    const codes = Object.values(WEAPON_CODE);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) expect(weaponDef(c)?.code).toBe(c);
    expect(ARSENAL.map((w) => w.code).sort((a, b) => a - b)).toEqual([...codes].sort((a, b) => a - b));
    expect(ARSENAL).toHaveLength(30);
    // Um bit por arma, positivo (sem o bit do sinal), e os de antes no lugar de antes.
    ARSENAL.forEach((w, i) => expect(weaponMaskBit(w.code)).toBe(2 ** i));
    expect(bits(...codes)).toBe(2 ** 30 - 1);
    expect(weaponMaskBit(48)).toBe(0);
    expect(weaponSlotOf(WEAPON_DESMONTADOR)).toBe(-1);
    expect(weaponSlotOf(WEAPON_NONE)).toBe(-1);
    // A família das de antes, e o que não é do arsenal é ele mesmo.
    expect(weaponFamily(WEAPON_CODE.crossbow)).toBe(WEAPON_CODE.sniper);
    expect(weaponFamily(WEAPON_CODE.rifle)).toBe(WEAPON_CODE.rifle);
    expect(weaponFamily(WEAPON_DESMONTADOR)).toBe(WEAPON_DESMONTADOR);
  });

  it('os comportamentos novos: neutros nas armas de antes, preenchidos e coerentes nas novas', () => {
    for (const w of [...WEAPONS, ...WEAPONS_M10]) {
      const n = [w.burstCount, w.burstRpm, w.bounces, w.bounceDamageMul, w.heatPerShot, w.heatCoolPerS, w.spinUpS];
      expect(n, w.id).toEqual([1, 0, 0, 1, 0, 0, 0]);
      const m = [w.chargeS, w.chargeMinDamage, w.pierce, w.knockbackMps, w.selfKnockbackMps, w.stickFuseS, w.returns];
      expect(m, w.id).toEqual([0, 0, false, 0, 0, 0, false]);
    }
    const having = (pick: (w: WeaponDef) => boolean): string[] => WEAPONS_M14.filter(pick).map((w) => w.id);
    expect(having((w) => w.burstCount > 1)).toEqual(['rifle.burst']);
    expect(having((w) => w.bounces > 0)).toEqual(['rifle.ricochet']);
    expect(having((w) => w.heatPerShot > 0)).toEqual(['smg.beam', 'lmg.minigun']);
    expect(having((w) => w.spinUpS > 0)).toEqual(['lmg.minigun']);
    expect(having((w) => w.chargeS > 0)).toEqual(['sniper.charge']);
    expect(having((w) => w.pierce)).toEqual(['sniper.charge', 'knife.boomerang']);
    expect(having((w) => w.knockbackMps > 0)).toEqual(['shotgun.air', 'knife.hammer']);
    expect(having((w) => w.selfKnockbackMps > 0)).toEqual(['shotgun.air']);
    expect(having((w) => w.stickFuseS > 0)).toEqual(['rocket.sticky']);
    expect(having((w) => w.returns)).toEqual(['knife.boomerang']);
    for (const w of WEAPONS_M14) {
      // O pente é o calor.
      if (w.heatPerShot > 0) {
        expect(w.clipSize, w.id).toBe(Math.round(1 / w.heatPerShot));
        expect(w.heatCoolDelayS, w.id).toBe(0.3);
      }
      expect(w.spinDownS > 0, w.id).toBe(w.spinUpS > 0);
      if (w.chargeS > 0) expect(w.chargeMinDamage, w.id).toBeLessThan(w.damage);
      expect(w.minDamage, w.id).toBeLessThanOrEqual(w.damage);
      if (w.fire === WEAPON_FIRE.melee) expect(w.clipSize, w.id).toBe(0);
      else expect(w.clipSize * w.reserve, w.id).toBeGreaterThan(0);
    }
    // O chiclete grudado mata; a área, não sozinha.
    const gum = weaponDef(WEAPON_CODE.stickyLauncher)!;
    expect([gum.damage, gum.blastDamage]).toEqual([110, 90]);
    // A pausa entre rajadas do plano: 0,28 s, com 3 balas a 900/min.
    expect(burstPauseS(weaponDef(WEAPON_CODE.burstRifle)!)).toBeCloseTo(0.28, 2);
    expect(burstPauseS(weaponDef(WEAPON_CODE.rifle)!)).toBeCloseTo(0.1, 6);
  });

  it('a tinta do Paintball pela família: a Kettle é a sniper, as escopetas o pump, o resto o marcador', () => {
    expect(paintPrimaryFor(WEAPON_CODE.chargeSniper)).toBe(WEAPON_PAINT_SNIPER);
    expect(paintPrimaryFor(WEAPON_CODE.dmr)).toBe(WEAPON_PAINT_SNIPER);
    expect(paintPrimaryFor(WEAPON_CODE.doubleShotgun)).toBe(WEAPON_PAINT_PUMP);
    expect(paintPrimaryFor(WEAPON_CODE.airCannon)).toBe(WEAPON_PAINT_PUMP);
    for (const c of ['burstRifle', 'beamSmg', 'minigun', 'miniRocket', 'stickyLauncher'] as const)
      expect(paintPrimaryFor(WEAPON_CODE[c]), c).toBe(WEAPON_PAINT_MARKER);
  });
});

describe('M14: cada arma atira e mata do jeito dela', () => {
  for (const w of WEAPONS_M14) {
    it(`${w.id}: acerta, fere e mata o inimigo, com o abate no nome dela`, () => {
      // Só ela na partida: as secundárias e as de corpo a corpo vão direto para a mão.
      const close = w.fire === WEAPON_FIRE.melee ? 1.4 : w.fire === WEAPON_FIRE.pellets ? 2.5 : 8;
      const { sim, f } = duel(30, 30 - close, { weapons: { allowed: [w.id], spread: false, recoil: false } });
      const a = entity(sim, 0);
      const v = sim.view();
      expect(v.weapon[a]).toBe(w.code);
      expect(v.slot[a]).toBe(w.slot);
      expect(loadout(sim, 0).filter((c) => c !== WEAPON_NONE)).toEqual([w.code]);
      expect(v.slotClip[a * W + w.slot]).toBe(w.clipSize);
      expect(v.slotReserve[a * W + w.slot]).toBe(w.reserve);
      f[0]!.weapon = w.slot;
      run(sim, f, PAST_PROTECTION);
      const kills: number[] = [];
      let damage = 0;
      const spots = [0, 1].map((c) => v.position.slice(entity(sim, c) * 3, entity(sim, c) * 3 + 3));
      for (let i = 0; i < 4 * SIM_HZ && kills.length === 0; i++) {
        // O canhão de ar joga o alvo e quem atira longe: os dois voltam para o lugar (aqui só interessa quem mata).
        if (w.knockbackMps > 0) {
          for (const [c, spot] of spots.entries()) {
            v.position.set(spot, entity(sim, c) * 3);
            v.velocity.fill(0, entity(sim, c) * 3, entity(sim, c) * 3 + 3);
          }
        }
        aimAtBody(sim, f[0]!, 0, 1, w);
        // Segura (a de carga solta a cada 0,8 s) ou aperta a cada 2 ticks.
        const hold = w.chargeS > 0 ? i % 50 < 48 : w.automatic || i % 2 === 0;
        f[0]!.buttons = hold ? BUTTON.fire : 0;
        run(sim, f, 1, (ev) => {
          if (ev.type === 'hit') damage += ev.damage;
          if (ev.type === 'kill' && ev.killer === sim.controllerEntity(0)) kills.push(ev.weapon);
        });
      }
      expect(kills).toEqual([w.code]);
      expect(damage).toBeGreaterThanOrEqual(BASE_HP);
    });
  }

  it('o evento do golpe diz a arma que golpeou, acertando ou errando', () => {
    for (const w of [WEAPON_CODE.knife, WEAPON_CODE.hammer]) {
      for (const z1 of [28.6, 10]) {
        const { sim, f } = duel(30, z1, { weapons: { allowed: [weaponDef(w)!.id] } });
        run(sim, f, PAST_PROTECTION);
        f[0]!.weapon = WEAPON_SLOT.melee;
        f[0]!.buttons = BUTTON.fire;
        const swings: number[][] = [];
        run(sim, f, 2, (ev) => {
          if (ev.type === 'melee') swings.push([ev.weapon, ev.target === NULL_ENTITY ? 0 : 1]);
        });
        expect(swings).toEqual([[w, z1 > 20 ? 1 : 0]]);
      }
    }
  });

  it('o calor: o pente esvazia, trava, volta cheio sem gastar reserva; parada, esfria na conta do campo', () => {
    for (const code of [WEAPON_CODE.beamSmg, WEAPON_CODE.minigun]) {
      const w = weaponDef(code)!;
      const { sim, f } = duel(30, 5, { weapons: { allowed: [w.id] } });
      const v = sim.view();
      const k = entity(sim, 0) * W;
      run(sim, f, PAST_PROTECTION);
      const until = (done: () => boolean, max: number): number => {
        let t = 0;
        for (; t < max && !done(); t++) run(sim, f, 1);
        expect(done(), w.id).toBe(true);
        return t;
      };
      // Sem reserva nenhuma: a arma de calor não acaba.
      v.slotReserve[k] = 0;
      for (let round = 0; round < 2; round++) {
        f[0]!.buttons = BUTTON.fire;
        until(() => v.slotClip[k] === 0, 10 * SIM_HZ);
        f[0]!.buttons = 0;
        const locked = until(() => v.slotClip[k] === w.clipSize, 5 * SIM_HZ);
        expect(Math.abs(locked - w.reloadS * SIM_HZ), w.id).toBeLessThanOrEqual(2);
        expect(v.slotReserve[k], w.id).toBe(0);
      }
      // Meio quente e parada: espera `heatCoolDelayS` e volta `heatCoolPerS` do pente por segundo. O botão não recarrega.
      f[0]!.buttons = BUTTON.fire;
      until(() => v.slotClip[k]! <= w.clipSize * 0.3, 10 * SIM_HZ);
      const hot = v.slotClip[k]!;
      f[0]!.buttons = BUTTON.reload;
      run(sim, f, Math.round(w.heatCoolDelayS * SIM_HZ) - 1);
      expect(v.slotClip[k], w.id).toBe(hot);
      run(sim, f, SIM_HZ);
      expect(Math.abs(v.slotClip[k]! - hot - w.heatCoolPerS * w.clipSize), w.id).toBeLessThanOrEqual(1);
    }
    // A soma é a do campo em qualquer passo; a Big Brrt segue com 1 tiro por tick.
    const beam = weaponDef(WEAPON_CODE.beamSmg)!;
    for (const hz of [30, 60, 120]) {
      let sum = 0;
      for (let n = 1; n <= hz * 2; n++) sum += heatCooled(beam, n, hz);
      expect(sum).toBe(beam.clipSize);
    }
    for (let n = 1; n <= 240; n++) expect(heatCooled(BIG_BRRT, n, 60)).toBe(1);
  });

  it('a "Sniper mata no corpo" não vale para a de carga: o dano é o dela', () => {
    const { sim, f } = duel(30, 20, {
      weapons: { allowed: ['sniper.charge'], sniperBodyKill: true, spread: false, recoil: false },
      players: { hp: 400 },
    });
    const w = weaponDef(WEAPON_CODE.chargeSniper)!;
    run(sim, f, PAST_PROTECTION);
    aimAtBody(sim, f[0]!, 0, 1, w);
    // Cheia: 110; mal fervida: quase o mínimo.
    const hits: number[] = [];
    for (const ticks of [Math.ceil(w.chargeS * SIM_HZ), 1]) {
      f[0]!.buttons = BUTTON.fire;
      run(sim, f, ticks);
      f[0]!.buttons = 0;
      run(sim, f, 70, (ev) => {
        if (ev.type === 'hit') hits.push(Math.round(ev.damage));
      });
    }
    expect(hits).toEqual([w.damage, Math.round(chargeDamage(w, 1 / (w.chargeS * SIM_HZ)))]);
  });
});

describe('M14: a escolha de cada slot (o `InputFrame.primary` com o código da arma)', () => {
  const S = WEAPON_SLOT;
  const usual = [WEAPON_CODE.rifle, WEAPON_CODE.pistol, WEAPON_CODE.knife, WEAPON_CODE.grenade];

  it('a conta do slot: a escolha liberada, a citada na lista, a de sempre', () => {
    const none = NO_WEAPON_CHOICE;
    const { pistol, revolver, autoPistol, knife, hammer, rifle } = WEAPON_CODE;
    expect(loadoutWeapon(S.secondary, 0)).toBe(pistol);
    expect(loadoutWeapon(S.melee, 0)).toBe(knife);
    expect(loadoutWeapon(S.secondary, 0, autoPistol)).toBe(autoPistol);
    expect(loadoutWeapon(S.melee, 0, hammer)).toBe(hammer);
    // Uma arma de outro slot (ou de modo) não serve de escolha.
    expect(loadoutWeapon(S.secondary, 0, hammer)).toBe(pistol);
    expect(loadoutWeapon(S.melee, 0, rifle)).toBe(knife);
    expect(loadoutWeapon(S.secondary, 0, WEAPON_DESMONTADOR)).toBe(pistol);
    // A lista: a escolha liberada ganha, a proibida não. Sem escolha: o revólver citado (AK5: só ele passa na frente da
    // pistola), a de sempre se ela está na lista, e só então a 1ª citada.
    expect(loadoutWeapon(S.secondary, bits(pistol, revolver, autoPistol), none)).toBe(revolver);
    expect(loadoutWeapon(S.secondary, bits(pistol, revolver, autoPistol), pistol)).toBe(pistol);
    expect(loadoutWeapon(S.secondary, bits(pistol, revolver, autoPistol), autoPistol)).toBe(autoPistol);
    expect(loadoutWeapon(S.secondary, bits(pistol, rifle), autoPistol)).toBe(pistol);
    expect(loadoutWeapon(S.melee, bits(knife, rifle), hammer)).toBe(knife);
    expect(loadoutWeapon(S.melee, bits(hammer), none)).toBe(hammer);
    expect(loadoutWeapon(S.secondary, bits(pistol, autoPistol), none)).toBe(pistol);
    expect(loadoutWeapon(S.secondary, bits(autoPistol, WEAPON_CODE.pocketShotgun), none)).toBe(autoPistol);
    expect(loadoutWeapon(S.melee, bits(knife, hammer, WEAPON_CODE.boomerang), none)).toBe(knife);
    // "Tudo menos a sniper": a faca de sempre, não a marreta (e o revólver do AK5, como antes do M14).
    const butSniper = bits(...ARSENAL.filter((w) => w.id !== 'sniper').map((w) => w.code));
    expect(loadoutWeapon(S.melee, butSniper, none)).toBe(knife);
    expect(loadoutWeapon(S.secondary, butSniper, none)).toBe(revolver);
  });

  it('cada pedido troca a arma do slot DELE no próximo renascer, e as outras escolhas ficam', () => {
    const { sim, f } = duel(30, 20);
    const v = sim.view();
    const a = entity(sim, 0);
    expect(loadout(sim, 0)).toEqual(usual);
    expect([v.primaryChoice[a], v.secondaryChoice[a], v.meleeChoice[a]]).toEqual([WEAPON_CODE.rifle, 255, 255]);
    for (const code of [WEAPON_CODE.minigun, WEAPON_CODE.pocketShotgun, WEAPON_CODE.hammer]) {
      f[0]!.primary = code + 1;
      run(sim, f, 1);
    }
    f[0]!.primary = 0;
    run(sim, f, 1);
    // Guardadas (a view mostra ao seletor), mas o loadout de agora não muda.
    expect([v.primaryChoice[a], v.secondaryChoice[a], v.meleeChoice[a]]).toEqual([
      WEAPON_CODE.minigun,
      WEAPON_CODE.pocketShotgun,
      WEAPON_CODE.hammer,
    ]);
    expect(loadout(sim, 0)).toEqual(usual);
    respawnOf(sim, f, 0);
    expect(loadout(sim, 0)).toEqual([
      WEAPON_CODE.minigun,
      WEAPON_CODE.pocketShotgun,
      WEAPON_CODE.hammer,
      WEAPON_CODE.grenade,
    ]);
    // De volta à pistola: pede a pistola (o código 1); a marreta fica.
    f[0]!.primary = WEAPON_CODE.pistol + 1;
    respawnOf(sim, f, 0);
    expect(loadout(sim, 0)).toEqual([WEAPON_CODE.minigun, WEAPON_CODE.pistol, WEAPON_CODE.hammer, WEAPON_CODE.grenade]);
    // Quem não pediu nada não muda; código de granada, de arma de modo, desconhecido ou da faixa das compras, nada.
    for (const code of [WEAPON_CODE.grenade, WEAPON_DESMONTADOR, 48, 90, STRIKE_BUY_BASE, 254]) {
      f[1]!.primary = code + 1;
      run(sim, f, 1);
    }
    f[1]!.primary = 0;
    respawnOf(sim, f, 1);
    expect(loadout(sim, 1)).toEqual(usual);
  });

  it('as armas permitidas valem por slot: a escolha proibida não vem', () => {
    const { sim, f } = duel(30, 20, {
      weapons: { allowed: ['smg.rapid', 'rifle.heavy', 'pistol', 'pistol.auto', 'knife', 'knife.boomerang'] },
    });
    // Sem escolha: a de sempre que a lista cita (a pistola, a faca); a primária, a 1ª da lista.
    expect(loadout(sim, 0)).toEqual([WEAPON_CODE.heavyRifle, WEAPON_CODE.pistol, WEAPON_CODE.knife, WEAPON_NONE]);
    for (const code of [WEAPON_CODE.rapidSmg, WEAPON_CODE.autoPistol, WEAPON_CODE.hammer]) {
      f[0]!.primary = code + 1;
      run(sim, f, 1);
    }
    respawnOf(sim, f, 0);
    expect(loadout(sim, 0)).toEqual([WEAPON_CODE.rapidSmg, WEAPON_CODE.autoPistol, WEAPON_CODE.knife, WEAPON_NONE]);
  });

  it('o hash só muda com alguma escolha; o snapshot leva as escolhas', () => {
    const one = duel(30, 20);
    const two = duel(30, 20);
    run(one.sim, one.f, 30);
    run(two.sim, two.f, 30);
    expect(two.sim.stateHash()).toBe(one.sim.stateHash());
    two.f[0]!.primary = WEAPON_CODE.hammer + 1;
    run(one.sim, one.f, 1);
    run(two.sim, two.f, 1);
    expect(two.sim.stateHash()).not.toBe(one.sim.stateHash());
    const w = new BitWriter(512 * 1024);
    two.sim.writeSnapshot(w);
    const three = duel(30, 20);
    three.sim.readSnapshot(new BitReader(w.bytes()));
    expect(three.sim.stateHash()).toBe(two.sim.stateHash());
    expect(three.sim.view().meleeChoice[entity(three.sim, 0)]).toBe(WEAPON_CODE.hammer);
    two.f[0]!.primary = 0;
    respawnOf(two.sim, two.f, 0);
    respawnOf(three.sim, three.f, 0);
    expect(three.sim.stateHash()).toBe(two.sim.stateHash());
    expect(loadout(three.sim, 0)[S.melee]).toBe(WEAPON_CODE.hammer);
  });

  it('na predição do cliente o pedido não muda a escolha (quem confirma é o host)', () => {
    const { sim, f } = duel(30, 20);
    const a = entity(sim, 0);
    run(sim, f, 5);
    f[0]!.primary = WEAPON_CODE.hammer + 1;
    sim.predict.step(a, f[0]!);
    expect(sim.view().meleeChoice[a]).toBe(NO_WEAPON_CHOICE);
    run(sim, f, 1);
    expect(sim.view().meleeChoice[a]).toBe(WEAPON_CODE.hammer);
  });

  it('nos modos com loadout próprio, a escolha de secundária e corpo a corpo não fura a regra deles', () => {
    /** Pede as duas, renasce, e devolve o loadout do jogador `c`. */
    const chosen = (extra: Partial<MatchRecipe>, c = 0): number[] => {
      const { sim, f } = duel(30, 20, extra);
      run(sim, f, 1);
      for (const code of [WEAPON_CODE.pocketShotgun, WEAPON_CODE.hammer]) {
        f[c]!.primary = code + 1;
        run(sim, f, 1);
      }
      f[c]!.primary = 0;
      respawnOf(sim, f, c);
      return loadout(sim, c);
    };
    const none = WEAPON_NONE;
    // Paintball: só o marcador e o balde.
    expect(chosen({ mode: 'paintball' }).slice(1, 3)).toEqual([none, none]);
    // Gun Game: a arma do degrau e a faca de sempre do lado (M14, G), não a marreta escolhida.
    const ladder = { ladder: ['rifle', 'smg', 'knife'] };
    expect(chosen({ weapons: ladder })).toEqual([WEAPON_CODE.rifle, none, WEAPON_CODE.knife, none]);
    // Infection: o infectado (time 1), só a faca de sempre; o sobrevivente (time 0), com as escolhas.
    const infection: Partial<MatchRecipe> = { infection: {} };
    expect(chosen(infection, 1)).toEqual([none, none, WEAPON_CODE.knife, none]);
    // Chaos: o loadout de sempre, com as escolhas.
    const mine = [WEAPON_CODE.rifle, WEAPON_CODE.pocketShotgun, WEAPON_CODE.hammer, WEAPON_CODE.grenade];
    expect(chosen({ modifiers: ['lowGravity'], chaos: { count: 2, everyS: 60 } })).toEqual(mine);
  });

  it('no Zombies, no BoboStrike e no Royale a escolha não vale: a pistola e a faca do começo deles', () => {
    const state = new SimState();
    state.secondaryChoice[0] = WEAPON_CODE.revolver;
    state.meleeChoice[0] = WEAPON_CODE.hammer;
    const pair = (mode: object): number[] => {
      const ctx = { s: state, zombiesMode: false, strike: null, royale: null, ...mode } as unknown as SimContext;
      return [sideWeapon(ctx, 0, S.secondary, 0), sideWeapon(ctx, 0, S.melee, 0)];
    };
    expect(pair({})).toEqual([WEAPON_CODE.revolver, WEAPON_CODE.hammer]);
    for (const mode of [{ zombiesMode: true }, { strike: {} }, { royale: {} }])
      expect(pair(mode), Object.keys(mode)[0]).toEqual([WEAPON_CODE.pistol, WEAPON_CODE.knife]);
  });

  it('no Treino, a secundária e o corpo a corpo pedidos vão para a mão na hora', () => {
    const { sim, f } = duel(30, 20, { mode: 'training', teams: [{ humans: 1, bots: [] }, { bots: [] }] });
    const a = entity(sim, 0);
    const v = sim.view();
    run(sim, f, PAST_PROTECTION);
    for (const code of [WEAPON_CODE.hammer, WEAPON_CODE.pocketShotgun, WEAPON_CODE.airCannon]) {
      const def = weaponDef(code)!;
      f[0]!.primary = code + 1;
      f[0]!.weapon = def.slot;
      run(sim, f, 2);
      expect([v.weapon[a], v.slot[a]], def.id).toEqual([code, def.slot]);
      expect(v.slotClip[a * W + def.slot], def.id).toBe(def.clipSize);
    }
    expect(loadout(sim, 0).slice(0, 3)).toEqual([WEAPON_CODE.airCannon, WEAPON_CODE.pocketShotgun, WEAPON_CODE.hammer]);
  });
});

describe('M14: as armas de código acima do 31 no chão', () => {
  it('o tipo do pickup da arma e o do ponto vazio não se misturam em nenhum código', () => {
    const kinds = new Set<number>();
    for (const w of ARSENAL) {
      const lying = PICKUP_KIND.weaponBase + w.code;
      const empty = PICKUP_KIND.spotBase + w.code;
      expect(spotWeapon(lying), w.id).toBe(WEAPON_NONE);
      expect(spotWeapon(empty), w.id).toBe(w.code);
      expect(empty, w.id).toBeLessThanOrEqual(255);
      kinds.add(lying).add(empty);
    }
    expect(kinds.size).toBe(ARSENAL.length * 2);
  });

  it('armas novas no mapa: pega, o ponto fica vazio com a arma certa e ela volta', () => {
    const spots = [
      { x: 10.25, y: FLOOR, z: 25, weapon: 'rifle.burst' },
      { x: 10.25, y: FLOOR, z: 10, weapon: 'rocket.sticky' },
    ];
    const { sim, f } = duel(30, 5, { weapons: { pickups: true } }, WEAPON_CODE.rifle, spots);
    const v = sim.view();
    const a = entity(sim, 0);
    run(sim, f, PAST_PROTECTION);
    expect(v.pickups.kind[0]).toBe(PICKUP_KIND.weaponBase + WEAPON_CODE.burstRifle);
    expect(v.pickups.kind[1]).toBe(PICKUP_KIND.weaponBase + WEAPON_CODE.stickyLauncher);
    v.position[a * 3] = 10.25;
    v.position[a * 3 + 2] = 25;
    run(sim, f, 2);
    expect(v.loadout[a * W]).toBe(WEAPON_CODE.burstRifle);
    expect(spotWeapon(v.pickups.kind[0]!)).toBe(WEAPON_CODE.burstRifle);
    v.position[a * 3 + 2] = 30;
    run(sim, f, v.mapWeapons!.respawnTicks + 2);
    expect(v.pickups.kind[0]).toBe(PICKUP_KIND.weaponBase + WEAPON_CODE.burstRifle);
    expect(v.mapWeapons!.spotMask).toBe(bits(WEAPON_CODE.burstRifle, WEAPON_CODE.stickyLauncher));
  });

  it('só uma secundária ou um corpo a corpo novo na lista ainda conta como arma de mão (nascer sem a primária)', () => {
    const spots = [{ x: 10.25, y: FLOOR, z: 25, weapon: 'smg.drum' }];
    for (const [side, slot] of [
      ['pistol.pocket', WEAPON_SLOT.secondary],
      ['knife.hammer', WEAPON_SLOT.melee],
    ] as const) {
      const { sim } = duel(
        30,
        5,
        { weapons: { pickups: true, allowed: ['smg.drum', side] } },
        WEAPON_CODE.drumSmg,
        spots,
      );
      expect(loadout(sim, 0)[0], side).toBe(WEAPON_NONE);
      expect(sim.view().slot[entity(sim, 0)], side).toBe(slot);
    }
  });
});
