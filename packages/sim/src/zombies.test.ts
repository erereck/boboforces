import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { BUTTON, quantizeAxis, WEAPON_SLOT_COUNT } from '@boboforces/input';
import { BitReader, BitWriter, yawToU16 } from '@boboforces/shared';
import { BLOCK_FLAG, cellCenter, createBlockRegistry, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { WEAPON_CODE, weaponDef } from './config/weapons.ts';
import {
  hordeInWave,
  runnerChance,
  waveRamp,
  ZOMBIE_POINTS,
  ZOMBIE_SHOP,
  ZOMBIE_TYPE,
  ZOMBIES_MODE,
  zombieKillBonus,
  zombieMaxAlive,
  zombieRampUntil,
  zombieSpawnIntervalS,
  zombiesInWave,
  zombieWaveHp,
} from './config/zombie.ts';
import { BOT_CONTROLLER_BASE, SIM_HZ, ZOMBIE_CONTROLLER_BASE } from './constants.ts';
import { ENTITY_FLAG, ENTITY_KIND, NULL_ENTITY } from './entity.ts';
import type { DownEvent, SimEvent, WaveEvent } from './events.ts';
import { createInputFrames } from './loop.ts';
import { createSim, type Sim, type SimMap, type SpawnPoint } from './sim.ts';

const SOLID = BLOCK_FLAG.solid | BLOCK_FLAG.blocksBullets | BLOCK_FLAG.blocksSight | BLOCK_FLAG.walkable;
const blocks = createBlockRegistry([
  { key: 'concrete', shape: 'cube', faces: [1, 1, 1, 1, 1, 1], flags: SOLID, frames: 1, stepSound: 'concrete' },
]);
const concrete = makeCell(blocks.byKey('concrete')!.id);
const FLOOR = 0.5;

/** Chão das células z `floorFromZ` a 59 (0,5 m cada; antes disso, o vazio: quem nasce ali cai no plano de morte). */
function map(spawns: SpawnPoint[], floorFromZ = 0): SimMap {
  const grid = createWorldGrid(40, 16, 60);
  fillBox(grid, 0, 0, floorFromZ, 39, 0, 59, concrete);
  return { grid, blocks, spawns };
}

function zombies(overrides: MatchRecipe['zombies'] = {}): MatchRecipe {
  return {
    format: MATCH_RECIPE_FORMAT,
    mode: 'zombies',
    map: 'test',
    seed: 5,
    teams: [{ humans: 'all', bots: [] }],
    zombies: overrides,
  };
}

function run(sim: Sim, ticks: number, onEvents?: (events: SimEvent[]) => void): void {
  const f = createInputFrames();
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks && sim.view().match.phase !== 'ended'; i++) {
    sim.step(f);
    events.length = 0;
    sim.drainEvents(events);
    onEvents?.(events);
  }
}

/**
 * Roda a partida com os zumbis indo atrás de `target` e batendo (a sim não tem a IA: os quadros são escritos aqui). Para
 * no fim da partida, depois de `ticks` ou quando `stop` disser.
 */
function chase(
  sim: Sim,
  target: number,
  ticks: number,
  onEvents?: (events: SimEvent[]) => void,
  setup?: (f: ReturnType<typeof createInputFrames>) => void,
  stop?: () => boolean,
): void {
  const f = createInputFrames();
  const v = sim.view();
  const events: SimEvent[] = [];
  for (let t = 0; t < ticks && v.match.phase !== 'ended' && !(stop?.() ?? false); t++) {
    const te = target & 0xffff;
    for (let i = 0; i < 10; i++) {
      const id = sim.controllerEntity(ZOMBIE_CONTROLLER_BASE + i);
      const e = id & 0xffff;
      const dx = v.position[te * 3]! - v.position[e * 3]!;
      const dz = v.position[te * 3 + 2]! - v.position[e * 3 + 2]!;
      const zf = f[ZOMBIE_CONTROLLER_BASE + i]!;
      zf.yaw = yawToU16(Math.atan2(-dx, -dz));
      zf.moveY = quantizeAxis(dx * dx + dz * dz > 1 ? 1 : 0);
      zf.buttons = BUTTON.melee;
    }
    setup?.(f);
    sim.step(f);
    events.length = 0;
    sim.drainEvents(events);
    onEvents?.(events);
  }
}

const human: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 27, yaw: 0, team: 0 };

describe('Bobo Zombies: as fórmulas (GDD §4.1.5)', () => {
  it('quantidade, vida e quem corre por onda', () => {
    // Z1: a rampa do começo (sozinho: 6, 8, 10, 13, 17…); da 10ª em diante, a conta do GDD inteira.
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => zombiesInWave(w, 1, 1))).toEqual([
      6, 8, 10, 13, 17, 21, 26, 31, 38, 46,
    ]);
    expect(zombiesInWave(11, 1, 1)).toBe(50);
    // 4 humanos: × 2,5.
    expect(zombiesInWave(1, 4, 1)).toBe(14);
    expect(zombiesInWave(10, 4, 1)).toBe(115);
    expect(zombiesInWave(2, 1, 0.5)).toBe(4);
    // Z1: a vida tem a rampa dela, mais baixa (100, 107, 117…); da 10ª em diante, como antes.
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => zombieWaveHp(w, 1))).toEqual([
      100, 107, 117, 136, 167, 213, 280, 371, 489, 640,
    ]);
    expect(zombieWaveHp(11, 1)).toBe(704);
    expect(zombieWaveHp(1, 2)).toBe(200);
    expect(runnerChance(4)).toBe(0);
    expect(runnerChance(5)).toBeCloseTo(1 / 6, 9);
    expect(runnerChance(9)).toBeCloseTo(5 / 6, 9);
    expect(runnerChance(10)).toBe(1);
  });

  it('Z1: a vida da 2ª onda não passa dos pontos de quebra da pistola (5 no tronco, 3 na cabeça) e da faca (2)', () => {
    const pistol = weaponDef(WEAPON_CODE.pistol)!.damage;
    const knife = weaponDef(WEAPON_CODE.knife)!.damage;
    for (const until of [zombieRampUntil(10), zombieRampUntil(5), zombieRampUntil(0)]) {
      const hp = zombieWaveHp(2, 1, until);
      expect(hp, `rampa até a ${until}`).toBeLessThanOrEqual(110);
      expect(Math.ceil(hp / pistol)).toBe(5);
      expect(Math.ceil(hp / (pistol * 1.5))).toBe(3);
      expect(Math.ceil(hp / knife)).toBe(2);
    }
  });

  it('Z1: a rampa acaba na última onda da partida (o Relâmpago na 5ª, a Curta e o Sem fim na 10ª)', () => {
    expect(zombieRampUntil(10)).toBe(10);
    expect(zombieRampUntil(0)).toBe(10);
    expect(zombieRampUntil(5)).toBe(5);
    expect(zombieRampUntil(10, false)).toBe(0);
    expect(waveRamp(1)).toBeCloseTo(ZOMBIES_MODE.rampStart, 9);
    expect(waveRamp(ZOMBIES_MODE.rampUntil)).toBe(1);
    expect(waveRamp(20)).toBe(1);
    for (let w = 1; w < ZOMBIES_MODE.rampUntil; w++) expect(waveRamp(w + 1)).toBeGreaterThan(waveRamp(w));
    // O Relâmpago: 6, 8, 12, 18 e 26 (+ o chefão), com a vida do GDD na última (340).
    expect([1, 2, 3, 4, 5].map((w) => zombiesInWave(w, 1, 1, 5))).toEqual([6, 8, 12, 18, 26]);
    expect(zombieWaveHp(5, 1, 5)).toBe(340);
    expect(zombieSpawnIntervalS(5, 5)).toBe(ZOMBIES_MODE.spawnMinS);
    // O ritmo: de 2 s na 1ª, em linha reta, até os 0,6 s de antes na última onda da rampa e dali em diante.
    expect(zombieSpawnIntervalS(1)).toBe(2);
    expect(zombieSpawnIntervalS(2)).toBeCloseTo(2 - 1.4 / 9, 9);
    expect(zombieSpawnIntervalS(10)).toBe(0.6);
    expect(zombieSpawnIntervalS(30)).toBe(0.6);
  });

  it('Z1: o teto de vivos sobe até 22 na rampa e 6 por onda depois, até o pool; × os humanos e a quantidade', () => {
    expect([1, 2, 5, 10, 11, 12, 13, 16].map((w) => zombieMaxAlive(w, 1, 1))).toEqual([4, 6, 12, 22, 28, 34, 40, 58]);
    // O pool do pcSplit (40) na 13ª e o do PC (60) na 17ª, sem saltar de 22 para 60.
    for (let w = 11; w <= 30; w++) expect(zombieMaxAlive(w, 1, 1) - zombieMaxAlive(w - 1, 1, 1)).toBe(6);
    // No Relâmpago, 4 até 22 na 5ª.
    expect([1, 3, 5].map((w) => zombieMaxAlive(w, 1, 1, 5))).toEqual([4, 13, 22]);
    expect(zombieMaxAlive(1, 2, 1)).toBe(6);
    expect(zombieMaxAlive(1, 4, 1)).toBe(10);
    expect(zombieMaxAlive(1, 1, 0.5)).toBe(2);
    expect(zombieMaxAlive(1, 1, 3)).toBe(12);
    // Sem humanos (o robô e o golden: só bots de apoio), a conta é a de um.
    expect(zombieMaxAlive(3, 0, 1)).toBe(zombieMaxAlive(3, 1, 1));
  });

  it('Z1: o abate de zumbi vale mais dentro da rampa (a onda menor paga o mesmo em abates)', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => zombieKillBonus(ZOMBIE_POINTS.kill, w))).toEqual([
      110, 110, 100, 100, 90, 90, 80, 70, 70, 60,
    ]);
    expect(zombieKillBonus(ZOMBIE_POINTS.kill, 12)).toBe(ZOMBIE_POINTS.kill);
    expect(zombieKillBonus(ZOMBIE_POINTS.kill, 1, 0)).toBe(ZOMBIE_POINTS.kill);
    // Sozinho, as ondas 1 a 5 pagam em abates quase o mesmo que as da conta do GDD.
    let ramp = 0;
    let gdd = 0;
    for (let w = 1; w <= 5; w++) {
      ramp += zombiesInWave(w, 1, 1) * zombieKillBonus(ZOMBIE_POINTS.kill, w);
      gdd += zombiesInWave(w, 1, 1, 0) * ZOMBIE_POINTS.kill;
    }
    expect(ramp / gdd).toBeGreaterThan(0.95);
    expect(ramp / gdd).toBeLessThan(1.1);
  });

  it('Z1: a Horda Armada conta como antes, sem a rampa dos zumbis', () => {
    expect([1, 2, 3, 4, 5].map((w) => hordeInWave(w, 1, 1))).toEqual([5, 7, 9, 11, 13]);
  });
});

describe('Bobo Zombies: velocidade da receita (M3, fase 6b)', () => {
  it('zombies.speed 1,5 leva o zumbi mais longe no mesmo tempo', () => {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 5, yaw: Math.PI, team: -1 };
    const walked = (speed: number): number => {
      const sim = createSim({ recipe: zombies({ speed }), map: map([human, far]), humans: 1, zombies: 1 });
      run(sim, ZOMBIES_MODE.firstWaveS * SIM_HZ + 2);
      chase(sim, sim.controllerEntity(0), 2 * SIM_HZ);
      const z = sim.controllerEntity(ZOMBIE_CONTROLLER_BASE) & 0xffff;
      return sim.view().position[z * 3 + 2]! - far.z;
    };
    const slow = walked(1);
    const fast = walked(1.5);
    expect(slow).toBeGreaterThan(2);
    expect(fast).toBeGreaterThan(slow * 1.3);
  });
});

describe('Bobo Zombies: o diretor de ondas (M3, fase 2a)', () => {
  it('o pool começa fora de jogo; a 1ª onda abre depois do intervalo e solta os zumbis aos poucos', () => {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 5, yaw: Math.PI, team: -1 };
    const sim = createSim({ recipe: zombies(), map: map([human, far]), humans: 1, zombies: 6 });
    const v = sim.view();
    let zombiesOut = 0;
    for (let e = 0; e < v.count; e++) {
      if (v.kind[e] === ENTITY_KIND.zombie) {
        zombiesOut++;
        expect(v.flags[e]! & ENTITY_FLAG.dead).not.toBe(0);
      }
    }
    expect(zombiesOut).toBe(6);
    expect(v.match.zombieWave).toBe(0);
    const starts: number[] = [];
    run(sim, ZOMBIES_MODE.firstWaveS * SIM_HZ + 2, (evs) => {
      for (const ev of evs) if (ev.type === 'wave' && ev.action === 'start') starts.push(ev.wave);
    });
    expect(starts).toEqual([1]);
    expect(v.match.zombieWave).toBe(1);
    expect(v.match.zombieRestTicks).toBe(-1);
    expect(v.match.zombiesLeft).toBe(6);
    const inPlay = (): number => {
      let up = 0;
      for (let e = 0; e < v.count; e++) {
        if (v.kind[e] !== ENTITY_KIND.zombie || (v.flags[e]! & ENTITY_FLAG.dead) !== 0) continue;
        up++;
        expect(v.health[e]).toBe(100);
      }
      return up;
    };
    // Z1: 1 zumbi a cada 2 s na 1ª onda: 3 s depois, 2 soltos, com a vida da onda 1, andando.
    run(sim, 3 * SIM_HZ);
    expect(inPlay()).toBe(2);
    // Z1: com ninguém caindo, o teto de vivos da 1ª onda (4) segura os outros 2 (o pool tem 6).
    run(sim, 12 * SIM_HZ);
    expect(inPlay()).toBe(zombieMaxAlive(1, 1, 1));
    expect(v.match.zombiesLeft).toBe(6);
  });

  it('Z1: no Zombies, a pistola do humano nasce com `ZOMBIE_SHOP.pistolReserve` (o bot e a Horda Armada, a da tabela)', () => {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 5, yaw: Math.PI, team: -1 };
    const pistolReserve = (recipe: MatchRecipe, controller: number): number => {
      const sim = createSim({ recipe, map: map([human, far, human]), humans: 1, zombies: 1 });
      const e = sim.controllerEntity(controller) & 0xffff;
      return sim.view().slotReserve[e * WEAPON_SLOT_COUNT + 1]!;
    };
    const withBot: MatchRecipe = {
      ...zombies(),
      teams: [{ humans: 'all', bots: [{ ref: 'builtin:normal-bob', count: 1 }] }],
    };
    expect(pistolReserve(withBot, 0)).toBe(ZOMBIE_SHOP.pistolReserve);
    expect(pistolReserve(withBot, BOT_CONTROLLER_BASE)).toBe(weaponDef(WEAPON_CODE.pistol)!.reserve);
    const armed: MatchRecipe = { ...zombies({ variant: 'armed' }), teams: [{ humans: 'all', bots: [] }, { bots: [] }] };
    expect(pistolReserve(armed, 0)).toBe(weaponDef(WEAPON_CODE.pistol)!.reserve);
  });

  it('Z1: sem a rampa (`zombieRamp: false`, o bench), as ondas de antes: 10 na 1ª, 1 a cada 0,6 s, só o pool segura', () => {
    const none = zombieRampUntil(10, false);
    expect(zombiesInWave(1, 1, 1, none)).toBe(10);
    expect(zombiesInWave(2, 1, 1, none)).toBe(14);
    expect(zombieWaveHp(2, 1, none)).toBe(160);
    expect(zombieSpawnIntervalS(1, none)).toBe(0.6);
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 5, yaw: Math.PI, team: -1 };
    const sim = createSim({ recipe: zombies(), map: map([human, far]), humans: 1, zombies: 8, zombieRamp: false });
    const v = sim.view();
    run(sim, ZOMBIES_MODE.firstWaveS * SIM_HZ + 2 + 6 * SIM_HZ);
    expect(v.match.zombiesLeft).toBe(10);
    let up = 0;
    for (let e = 0; e < v.count; e++) {
      if (v.kind[e] === ENTITY_KIND.zombie && (v.flags[e]! & ENTITY_FLAG.dead) === 0) up++;
    }
    expect(up).toBe(8);
  });

  it('vitória: zumbis que caem no vazio limpam as 5 ondas do Relâmpago', () => {
    // Os zumbis nascem no ponto mais longe (z 5), sobre o vazio, e morrem no plano de morte.
    const void5: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 5, yaw: 0, team: -1 };
    const sim = createSim({
      recipe: zombies({ waves: 5, quantity: 0.5 }),
      map: map([human, void5], 30),
      humans: 1,
      zombies: 8,
    });
    const waves: string[] = [];
    run(sim, 200 * SIM_HZ, (evs) => {
      for (const ev of evs) if (ev.type === 'wave') waves.push(`${(ev as WaveEvent).action}${ev.wave}`);
    });
    const m = sim.view().match;
    expect(m.phase).toBe('ended');
    expect(m.winnerTeam).toBe(0);
    expect(waves).toEqual([
      'start1',
      'clear1',
      'start2',
      'clear2',
      'start3',
      'clear3',
      'start4',
      'clear4',
      'start5',
      'clear5',
    ]);
    expect(m.zombiesLeft).toBe(0);
  }, 60_000);

  it('derrota: o humano sozinho gasta os 3 "levanta sozinho" e, caído de novo sem ninguém, perde', () => {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 10, yaw: Math.PI, team: -1 };
    const sim = createSim({ recipe: zombies(), map: map([human, far]), humans: 1, zombies: 10 });
    const target = sim.controllerEntity(0);
    const actions: string[] = [];
    chase(sim, target, 120 * SIM_HZ, (evs) => {
      for (const ev of evs) if (ev.type === 'down') actions.push((ev as DownEvent).action);
    });
    const m = sim.view().match;
    expect(m.phase).toBe('ended');
    expect(m.winnerTeam).toBe(-1);
    expect(m.zombieWave).toBe(1);
    expect(m.selfRevivesLeft).toBe(0);
    expect(actions).toEqual(['down', 'selfRevive', 'down', 'selfRevive', 'down', 'selfRevive', 'down']);
  }, 60_000);

  it('reviver: o colega de pé a 1 m segurando o usar levanta o caído em 3 s, com metade da vida', () => {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 10, yaw: Math.PI, team: -1 };
    const p2: SpawnPoint = { ...human, z: human.z + 1 };
    const sim = createSim({ recipe: zombies(), map: map([human, p2, far]), humans: 2, zombies: 10 });
    const p1 = sim.controllerEntity(0);
    const helper = sim.controllerEntity(1);
    let downAt = -1;
    let revivedAt = -1;
    let by = 0;
    let hpAfter = -1;
    chase(
      sim,
      p1,
      60 * SIM_HZ,
      (evs) => {
        for (const ev of evs) {
          if (ev.type !== 'down' || ev.entity !== p1) continue;
          if (ev.action === 'down' && downAt < 0) downAt = ev.tick;
          if (ev.action === 'revive' && revivedAt < 0) {
            revivedAt = ev.tick;
            by = ev.by;
            hpAfter = sim.view().health[p1 & 0xffff]!;
          }
        }
      },
      (f) => (f[1]!.buttons = BUTTON.use),
      () => revivedAt >= 0,
    );
    expect(downAt).toBeGreaterThan(0);
    expect(by).toBe(helper);
    // 3 s segurando: o colega já segurava, e o próprio tick da queda conta como o primeiro.
    expect(revivedAt - downAt).toBe(3 * SIM_HZ - 1);
    expect(hpAfter).toBe(50);
  }, 60_000);

  it('M13 (Q1a): levantar sozinho dá 2 s sem dano, empurra os zumbis colados e eles demoram a golpear', () => {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 10, yaw: Math.PI, team: -1 };
    const sim = createSim({ recipe: zombies(), map: map([human, far]), humans: 1, zombies: 10 });
    const target = sim.controllerEntity(0);
    const p = target & 0xffff;
    const v = sim.view();
    let upAt = -1;
    let nearAtUp = 0;
    let pushedAway = 0;
    let hpAtUp = -1;
    let minHpInGrace = Infinity;
    const zombieDist: number[] = [];
    const distOf = (z: number): number =>
      Math.hypot(v.position[z * 3]! - v.position[p * 3]!, v.position[z * 3 + 2]! - v.position[p * 3 + 2]!);
    chase(
      sim,
      target,
      120 * SIM_HZ,
      (evs) => {
        for (const ev of evs) {
          if (ev.type !== 'down' || ev.action !== 'selfRevive' || upAt >= 0) continue;
          upAt = ev.tick;
          hpAtUp = v.health[p]!;
          for (let i = 0; i < 10; i++) {
            const z = sim.controllerEntity(ZOMBIE_CONTROLLER_BASE + i) & 0xffff;
            const alive = (v.flags[z]! & ENTITY_FLAG.dead) === 0;
            zombieDist[i] = alive ? distOf(z) : -1;
            if (alive && distOf(z) <= 2.5) nearAtUp++;
          }
        }
        if (upAt >= 0 && v.tick - upAt <= 2 * SIM_HZ - 1) minHpInGrace = Math.min(minHpInGrace, v.health[p]!);
        // 0,4 s depois de levantar: quem estava colado ficou mais longe.
        if (upAt >= 0 && v.tick - upAt === Math.round(0.4 * SIM_HZ)) {
          for (let i = 0; i < 10; i++) {
            const z = sim.controllerEntity(ZOMBIE_CONTROLLER_BASE + i) & 0xffff;
            const d0 = zombieDist[i]!;
            if (d0 >= 0 && d0 <= 2.5 && distOf(z) > d0 + 0.5) pushedAway++;
          }
        }
      },
      undefined,
      () => upAt >= 0 && v.tick - upAt > 2 * SIM_HZ,
    );
    expect(upAt).toBeGreaterThan(0);
    expect(hpAtUp).toBe(50);
    // Os zumbis continuam batendo (o `chase` aperta o golpe), mas nos 2 s nada passa.
    expect(minHpInGrace).toBe(50);
    expect(nearAtUp).toBeGreaterThan(0);
    expect(pushedAway).toBe(nearAtUp);
  }, 60_000);

  it('o último zumbi da onda corre e fica marcado', () => {
    const void5: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 5, yaw: 0, team: -1 };
    const sim = createSim({ recipe: zombies({ quantity: 0.5 }), map: map([human, void5], 30), humans: 1, zombies: 8 });
    let marked = 0;
    const v = sim.view();
    run(sim, 40 * SIM_HZ, () => {
      const last = v.match.lastZombie;
      if (last === NULL_ENTITY) return;
      marked++;
      expect(v.zombieType[last & 0xffff]).toBe(ZOMBIE_TYPE.runner);
    });
    expect(marked).toBeGreaterThan(0);
  }, 60_000);

  it('snapshot: o estado das ondas vai e volta (hash igual e o mesmo futuro)', () => {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 10, yaw: Math.PI, team: -1 };
    const make = () => createSim({ recipe: zombies(), map: map([human, far]), humans: 1, zombies: 10 });
    const a = make();
    const b = make();
    run(a, 9 * SIM_HZ);
    const w = new BitWriter(1 << 16);
    a.writeSnapshot(w);
    b.readSnapshot(new BitReader(w.bytes()));
    expect(b.stateHash()).toBe(a.stateHash());
    run(a, 3 * SIM_HZ);
    run(b, 3 * SIM_HZ);
    expect(b.stateHash()).toBe(a.stateHash());
    expect(b.view().match.zombieWave).toBe(1);
  });
});

describe('Bobo Zombies: pontos (M3, fase 2b)', () => {
  /**
   * O humano olha para −Z (onde os zumbis nascem) e atira sem parar (fase 4a: nasce de pistola, semiautomática: um toque a
   * cada 3 ticks); devolve os pontos e os eventos que contam.
   */
  function shoot(economy: number): { points: number; hits: number; kills: number; heads: number } {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 10, yaw: 0, team: -1 };
    const sim = createSim({ recipe: zombies({ economy }), map: map([human, far]), humans: 1, zombies: 4 });
    const f = createInputFrames();
    f[0]!.buttons = BUTTON.fire;
    const me = sim.controllerEntity(0);
    let hits = 0;
    let kills = 0;
    let heads = 0;
    const events: SimEvent[] = [];
    for (let t = 0; t < 14 * SIM_HZ; t++) {
      f[0]!.buttons = t % 3 === 0 ? BUTTON.fire : 0;
      sim.step(f);
      events.length = 0;
      sim.drainEvents(events);
      for (const ev of events) {
        if (ev.type === 'hit' && ev.shooter === me && ev.damage > 0) hits++;
        if (ev.type === 'kill' && ev.killer === me) {
          kills++;
          if (ev.headshot) heads++;
        }
      }
    }
    return { points: sim.view().points[me & 0xffff]!, hits, kills, heads };
  }

  it('começa com 500; acerto 10, abate 60 (na cabeça 100, os dois × a rampa da onda); a economia multiplica', () => {
    const one = shoot(1);
    expect(one.kills).toBeGreaterThan(0);
    // Z1: os abates são todos da 1ª onda, onde o bônus passa pela rampa (60 → 110, na cabeça 100 → 180).
    const kill = zombieKillBonus(ZOMBIE_POINTS.kill, 1);
    const head = zombieKillBonus(ZOMBIE_POINTS.headshotKill, 1);
    expect([kill, head]).toEqual([110, 180]);
    expect(one.points).toBe(500 + 10 * one.hits + kill * (one.kills - one.heads) + head * one.heads);
    const two = shoot(2);
    expect(two.hits).toBe(one.hits);
    expect(two.points - 500).toBe(2 * (one.points - 500));
  });
});

describe('Bobo Zombies: especiais e chefão (M3, fase 3b)', () => {
  /** Joga as 10 ondas da Curta com os zumbis caindo no vazio e conta o tipo de cada um que entra. */
  function census(rules: MatchRecipe['zombies']): {
    types: number[];
    bosses: { wave: number; hp: number; scale: number }[];
  } {
    const void5: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 5, yaw: 0, team: -1 };
    const sim = createSim({ recipe: zombies(rules), map: map([human, void5], 30), humans: 1, zombies: 8 });
    const v = sim.view();
    const types = [0, 0, 0, 0, 0, 0];
    const bosses: { wave: number; hp: number; scale: number }[] = [];
    run(sim, 400 * SIM_HZ, (evs) => {
      for (const ev of evs) {
        if (ev.type !== 'spawn') continue;
        const e = ev.entity & 0xffff;
        if (v.kind[e] !== ENTITY_KIND.zombie) continue;
        const type = v.zombieType[e]!;
        types[type]!++;
        if (type === ZOMBIE_TYPE.boss)
          bosses.push({ wave: v.match.zombieWave, hp: v.health[e]!, scale: v.bodyScale[e]! });
      }
    });
    expect(v.match.phase).toBe('ended');
    return { types, bosses };
  }

  it('Sprinter, Chonker e Spitter aparecem pelas ondas; o Mega Bobo na 5 e na 10, com 3000 de vida e 1,8×', () => {
    const { types, bosses } = census({});
    expect(types[ZOMBIE_TYPE.sprinter]).toBeGreaterThan(0);
    expect(types[ZOMBIE_TYPE.chonker]).toBeGreaterThan(0);
    expect(types[ZOMBIE_TYPE.spitter]).toBeGreaterThan(0);
    expect(bosses).toEqual([
      { wave: 5, hp: 3000, scale: expect.closeTo(1.8, 5) },
      { wave: 10, hp: 3000, scale: expect.closeTo(1.8, 5) },
    ]);
  }, 60_000);

  it('com especiais e chefões desligados, só os que andam e os que correm', () => {
    const { types, bosses } = census({ specials: false, bosses: false });
    expect(types[ZOMBIE_TYPE.walker]! + types[ZOMBIE_TYPE.runner]!).toBeGreaterThan(200);
    expect(types[ZOMBIE_TYPE.sprinter]! + types[ZOMBIE_TYPE.chonker]! + types[ZOMBIE_TYPE.spitter]!).toBe(0);
    expect(bosses).toEqual([]);
  }, 60_000);
});

describe('Bobo Zombies: zumbi preso (M3, fase 3c)', () => {
  it('Destravar leva o zumbi a um ponto de nascer, com a vida e o tipo que tinha', () => {
    const far: SpawnPoint = { x: cellCenter(20), y: FLOOR, z: 5, yaw: Math.PI, team: -1 };
    const sim = createSim({ recipe: zombies(), map: map([human, far]), humans: 1, zombies: 6 });
    const v = sim.view();
    run(sim, (ZOMBIES_MODE.firstWaveS + 1) * SIM_HZ);
    const id = sim.controllerEntity(ZOMBIE_CONTROLLER_BASE);
    const e = id & 0xffff;
    expect(v.flags[e]! & ENTITY_FLAG.dead).toBe(0);
    const f = createInputFrames();
    const zf = f[ZOMBIE_CONTROLLER_BASE]!;
    // Anda 2 s para o sul (longe do ponto de nascer).
    zf.yaw = yawToU16(Math.PI);
    zf.moveY = quantizeAxis(1);
    for (let t = 0; t < 2 * SIM_HZ; t++) sim.step(f);
    expect(v.position[e * 3 + 2]!).toBeGreaterThan(far.z + 3);
    const hp = v.health[e];
    const type = v.zombieType[e];
    const events: SimEvent[] = [];
    zf.moveY = 0;
    zf.buttons = BUTTON.unstuck;
    sim.step(f);
    sim.drainEvents(events);
    expect(v.position[e * 3]).toBeCloseTo(far.x, 5);
    expect(v.position[e * 3 + 2]).toBeCloseTo(far.z, 5);
    expect(v.health[e]).toBe(hp);
    expect(v.zombieType[e]).toBe(type);
    expect(events.some((ev) => ev.type === 'unstuck' && ev.entity === id && ev.respawned)).toBe(true);
    // Segurar o botão não destrava de novo (só na borda).
    zf.yaw = yawToU16(Math.PI);
    zf.moveY = quantizeAxis(1);
    for (let t = 0; t < SIM_HZ; t++) sim.step(f);
    expect(v.position[e * 3 + 2]!).toBeGreaterThan(far.z + 1);
  });
});
