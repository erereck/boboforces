import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { BUTTON, quantizeAxis, type InputFrame } from '@boboforces/input';
import { pitchToI16, yawToU16 } from '@boboforces/shared';
import {
  createInputFrames,
  createSim,
  createSimLoop,
  METRICS,
  PROJECTILE_STATE,
  simMapFromMarkers,
  WEAPON_CODE,
  weaponDef,
  type Sim,
  type SimEvent,
} from '@boboforces/sim';
import { RANGE_BLOCKS } from '@boboforces/sim/testing';
import { createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { createClientDriver, PUSH_SMOOTH, RECONCILE_SMOOTH, type ClientDriver } from './client.ts';
import { createHostDriver, createNetHost } from './host.ts';
import { createLoopback } from './transport.ts';

/**
 * M14 (C): os jeitos novos de atirar pela rede (80 ms, variação e 5% de perda): o empurrão (que o amigo não prevê) desliza
 * em vez de saltar, o tiro que quica ou atravessa volta no tempo como os outros, e o amigo vê a carga, o giro, a rajada, o
 * bumerangue e o chiclete.
 */

type Boxes = (box: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => void) => void;

function arena(z0: number, z1: number, build?: Boxes, x1 = 10): ReturnType<typeof simMapFromMarkers> {
  const grid = createWorldGrid(60, 24, 120);
  const cell = makeCell(RANGE_BLOCKS.byKey('concrete')!.id);
  const box = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): void =>
    fillBox(grid, ax * 2, ay * 2, az * 2, bx * 2 - 1, by * 2 - 1, bz * 2 - 1, cell);
  box(0, 0, 0, 30, 0.5, 60);
  build?.(box);
  return simMapFromMarkers({
    grid,
    blocks: RANGE_BLOCKS,
    markers: {
      spawns: [
        { x: 10, y: 0.5, z: z0, yaw: Math.PI, team: 0 },
        { x: x1, y: 0.5, z: z1, yaw: 0, team: 1 },
      ],
      playArea: { minX: 0, minZ: 0, maxX: 30, maxZ: 60, killPlaneY: -10 },
    },
  });
}

const recipe = (allowed: readonly string[], players: MatchRecipe['players'] = {}): MatchRecipe => ({
  format: MATCH_RECIPE_FORMAT,
  mode: 'warfare.tdm',
  map: 'test',
  seed: 4,
  match: { timeLimitS: 0, scoreLimit: 0 },
  teams: [
    { humans: 1, bots: [] },
    { humans: 1, bots: [] },
  ],
  players: { hp: 100_000, ...players },
  weapons: { spread: false, recoil: false, allowed },
});

interface Pair {
  readonly host: Sim;
  readonly client: ClientDriver;
  readonly events: SimEvent[];
  /** Um quadro de 1/60 s dos dois lados. */
  frame(): void;
  dispose(): void;
}

function pair(
  allowed: readonly string[],
  map: ReturnType<typeof simMapFromMarkers>,
  hostPlay: (sim: Sim, out: InputFrame) => void,
  clientPlay: (client: ClientDriver, out: InputFrame, seq: number) => void,
  o: { players?: MatchRecipe['players']; loss?: number; latencyMs?: number } = {},
): Pair {
  const net = createLoopback({ seed: 11, latencyMs: o.latencyMs ?? 80, jitterMs: 25, loss: o.loss ?? 0.05 });
  const sim = createSim({ recipe: recipe(allowed, o.players), map, humans: 2 });
  let netHost: ReturnType<typeof createNetHost> | null = null;
  const events: SimEvent[] = [];
  const loop = createSimLoop({
    sim,
    frames: createInputFrames(),
    beforeTick: (s, f) => {
      f[0]!.buttons = 0;
      f[0]!.moveX = 0;
      f[0]!.moveY = 0;
      hostPlay(s, f[0]!);
      netHost!.writeRemoteFrame(1, f[1]!);
    },
    afterTick: (_s, evs) => {
      for (const ev of evs) events.push({ ...ev });
      netHost!.recordEvents(evs);
    },
  });
  netHost = createNetHost({ sim, endpoint: net.endpoint(0), snapshotHz: 30, lagCompensation: true });
  const host = createHostDriver(netHost, {
    update: (dt) => loop.frame(dt),
    get alpha() {
      return loop.alpha;
    },
    dispose: () => sim.dispose(),
  });
  netHost.addClient(1, 1);
  const client: ClientDriver = createClientDriver({
    sim: createSim({ recipe: recipe(allowed, o.players), map, humans: 2 }),
    endpoint: net.endpoint(1),
    host: 0,
    writeLocalFrame: (out, seq) => {
      out.buttons = 0;
      out.moveX = 0;
      out.moveY = 0;
      clientPlay(client, out, seq);
    },
  });
  return {
    host: sim,
    client,
    events,
    frame(): void {
      net.advance(1000 / 60);
      host.update(1 / 60);
      client.update(1 / 60);
    },
    dispose(): void {
      host.dispose();
      client.dispose();
    },
  };
}

function aim(sim: Sim, me: number, x: number, y: number, z: number, out: InputFrame): void {
  const p = sim.view().position;
  const dx = x - p[me * 3]!;
  const dy = y - (p[me * 3 + 1]! + METRICS.eyeHeight);
  const dz = z - p[me * 3 + 2]!;
  out.yaw = yawToU16(Math.atan2(-dx, -dz));
  out.pitch = pitchToI16(Math.atan2(dy, Math.hypot(dx, dz)));
}

describe('M14 (C): o empurrão pela rede', () => {
  it.each(['shotgun.air', 'knife.hammer'])(
    '%s: o amigo desliza até o voo em vez de saltar, e acaba no mesmo lugar',
    (weapon) => {
      const reach = weapon === 'shotgun.air' ? 3 : 1.6;
      let fire = false;
      const p = pair(
        [weapon],
        arena(20, 20 + reach),
        (sim, out) => {
          const t = sim.controllerEntity(1) & 0xffff;
          const v = sim.view().position;
          aim(sim, sim.controllerEntity(0) & 0xffff, v[t * 3]!, v[t * 3 + 1]! + 1.2, v[t * 3 + 2]!, out);
          if (fire) out.buttons = BUTTON.fire;
        },
        () => undefined,
      );
      for (let i = 0; i < 180; i++) p.frame();
      const e = p.client.ownEntity;
      const v = p.client.sim.view();
      const he = p.host.controllerEntity(1) & 0xffff;
      const start = v.position[e * 3 + 2]!;
      // O 1º snapshot põe o boneco no lugar: conta como teleporte.
      const teleports = p.client.stats.teleports;
      let prev = start;
      let step = 0;
      let slid = 0;
      let back = 0;
      fire = true;
      for (let i = 0; i < 90; i++) {
        p.frame();
        fire = false;
        const z = v.position[e * 3 + 2]!;
        step = Math.max(step, Math.abs(z - prev));
        back = Math.max(back, prev - z);
        slid = Math.max(slid, Math.hypot(...p.client.ownOffset));
        prev = z;
      }
      const flew = prev - start;
      console.log(
        `[empurrão ${weapon}] voou ${flew.toFixed(2)} m · a correção foi de ${slid.toFixed(2)} m (deslizando) · maior passo num quadro ${(step * 100).toFixed(0)} cm`,
      );
      expect(p.client.stats.pushes).toBeGreaterThanOrEqual(1);
      expect(p.client.stats.teleports).toBe(teleports);
      expect(flew).toBeGreaterThan(2);
      // Acaba onde o host diz.
      expect(prev).toBeCloseTo(p.host.view().position[he * 3 + 2]!, 1);
      expect(Math.hypot(...p.client.ownOffset)).toBeLessThan(1e-3);
      // Sem o deslize, o quadro da notícia saltaria a correção inteira (mais de 1 m); com ele, nunca metade, e nunca volta.
      expect(slid).toBeGreaterThan(RECONCILE_SMOOTH.snapM);
      expect(slid).toBeLessThan(PUSH_SMOOTH.maxM);
      expect(step).toBeLessThan(slid * 0.5);
      expect(back).toBeLessThan(0.02);
      p.dispose();
    },
  );

  it('o coice do próprio canhão do amigo também desliza, e a corrida comum não vira empurrão', () => {
    const p = pair(
      ['shotgun.air'],
      arena(5, 40),
      () => undefined,
      (_c, out, seq) => {
        // Corre para os lados e pula; a cada 2 s, um tiro no chão.
        out.moveX = quantizeAxis(Math.floor(seq / 45) % 2 === 0 ? 1 : -1);
        out.yaw = 0;
        out.pitch = pitchToI16(-1.5);
        if (seq > 120 && seq % 120 === 0) out.buttons = BUTTON.fire;
        else if (seq % 70 === 0) out.buttons = BUTTON.jump;
      },
    );
    for (let i = 0; i < 60 * 12; i++) p.frame();
    // Um `shot` por chumbo.
    const shots = p.events.filter((ev) => ev.type === 'shot').length / weaponDef(WEAPON_CODE.airCannon)!.pellets;
    const s = p.client.stats;
    console.log(
      `[coice do amigo] ${shots} saltos · ${s.pushes} empurrões notados · teleportes ${s.teleports} · erros > 10 cm fora deles ${s.mispredicts} de ${s.reconciles}`,
    );
    expect(shots).toBeGreaterThanOrEqual(4);
    expect(s.pushes).toBeGreaterThanOrEqual(shots - 1);
    expect(s.pushes).toBeLessThanOrEqual(shots * 2);
    expect(s.teleports).toBeLessThanOrEqual(1);
    expect(s.mispredicts / s.reconciles).toBeLessThan(0.02);
    p.dispose();
  });
});

describe('M14 (C): o erro comum da predição não vira empurrão', () => {
  const stairs: Boxes = (box) => {
    for (let i = 0; i < 12; i++) box(5 + i, 0.5, 20, 6 + i, 1 + i * 0.5, 40);
    box(17, 0.5, 20, 25, 6.5, 40);
  };
  const roam = (_c: ClientDriver, out: InputFrame, seq: number): void => {
    out.moveY = 127;
    out.yaw = (Math.floor(seq / 40) * 9000) & 0xffff;
    out.buttons = BUTTON.sprint | (seq % 33 === 0 ? BUTTON.jump : 0) | (seq % 200 > 170 ? BUTTON.crouch : 0);
  };
  const shoot = (s: Sim, out: InputFrame): void => {
    const t = s.controllerEntity(1) & 0xffff;
    const v = s.view().position;
    aim(s, s.controllerEntity(0) & 0xffff, v[t * 3]!, v[t * 3 + 1]! + 1, v[t * 3 + 2]!, out);
    if (s.tick % 240 < 40) out.buttons = BUTTON.fire;
  };

  it.each([
    ['escadas e quedas', {}, 0.05, 80, false],
    ['escadas, 15% de perda', {}, 0.15, 80, false],
    ['Arcade, 15% de perda, 150 ms', { movement: 'arcade' as const }, 0.15, 150, false],
    ['morrer correndo', { hp: 40, respawnS: 1 }, 0.05, 80, true],
  ])(
    '%s: nenhum empurrão contado, e a câmera desliza no máximo os 15 cm de sempre',
    (_name, players, loss, latencyMs, fire) => {
      const p = pair(['rifle'], arena(5, 40, fire ? undefined : stairs, 15), fire ? shoot : () => undefined, roam, {
        players,
        loss,
        latencyMs,
      });
      let slide = 0;
      for (let i = 0; i < 60 * 25; i++) {
        p.frame();
        if (i > 120) slide = Math.max(slide, Math.hypot(...p.client.ownOffset));
      }
      if (fire) expect(p.events.some((ev) => ev.type === 'kill')).toBe(true);
      expect(p.client.stats.reconciles).toBeGreaterThan(400);
      expect(p.client.stats.pushes).toBe(0);
      expect(slide).toBeLessThanOrEqual(RECONCILE_SMOOTH.maxM + 1e-6);
      p.dispose();
    },
    60_000,
  );
});

describe('M14 (C): o tiro que quica ou atravessa volta no tempo', () => {
  it('a 80 ms, a tabela da Pinball no que o amigo vê acerta o alvo que anda', () => {
    // O alvo anda de lado; o amigo mira na imagem dele do outro lado da parede do fundo (x = 20, o espelho).
    let taps = 0;
    const p = pair(
      ['rifle.ricochet'],
      arena(12, 30, (box) => {
        box(20, 0.5, 2, 21, 6, 50);
        // O biombo: nada de tiro direto.
        box(5, 0.5, 20, 13, 6, 21);
      }),
      (s, out) => {
        out.moveX = quantizeAxis(Math.floor(s.tick / 40) % 2 === 0 ? 1 : -1);
      },
      (c, out, seq) => {
        const me = c.ownEntity;
        if (me < 0 || c.renderTick < 120 || taps >= 20) return;
        const v = c.sim.view().position;
        const t = c.sim.controllerEntity(0) & 0xffff;
        aim(c.sim, me, 40 - v[t * 3]!, v[t * 3 + 1]! + 1.1, v[t * 3 + 2]!, out);
        if (seq % 16 === 0) {
          out.buttons = BUTTON.fire;
          taps++;
        }
      },
    );
    for (let i = 0; i < 60 * 9; i++) p.frame();
    const friend = p.host.controllerEntity(1);
    const shots = p.events.filter((ev) => ev.type === 'shot' && ev.shooter === friend).length;
    const hits = p.events.filter((ev) => ev.type === 'hit' && ev.shooter === friend).length;
    const bounces = p.events.filter((ev) => ev.type === 'ricochet').length;
    console.log(`[tabela] ${hits}/${shots} acertos, ${bounces} trechos`);
    expect(shots).toBe(20);
    expect(bounces).toBeGreaterThanOrEqual(20);
    expect(hits).toBeGreaterThanOrEqual(17);
    p.dispose();
  }, 60_000);

  it('a Kettle do amigo atravessa, com a carga que ele segurou, e acerta quem ele via', () => {
    const p = pair(
      ['sniper.charge'],
      arena(12, 30),
      (s, out) => {
        out.moveX = quantizeAxis(Math.floor(s.tick / 40) % 2 === 0 ? 1 : -1);
      },
      (c, out, seq) => {
        const me = c.ownEntity;
        if (me < 0 || c.renderTick < 120) return;
        const v = c.sim.view().position;
        const t = c.sim.controllerEntity(0) & 0xffff;
        aim(c.sim, me, v[t * 3]!, v[t * 3 + 1]! + 1.1, v[t * 3 + 2]!, out);
        out.buttons = seq % 120 < 60 ? BUTTON.fire : 0;
      },
    );
    let charge = 0;
    for (let i = 0; i < 60 * 9; i++) {
      p.frame();
      if (p.client.ownEntity >= 0) charge = Math.max(charge, p.client.sim.view().charge[p.client.ownEntity]!);
    }
    const friend = p.host.controllerEntity(1);
    const shots = p.events.filter((ev) => ev.type === 'shot' && ev.shooter === friend).length;
    const hits = p.events.filter((ev) => ev.type === 'hit' && ev.shooter === friend).length;
    console.log(`[Kettle] ${hits}/${shots} acertos`);
    // A barra de carga do amigo chega cheia pela rede.
    expect(charge).toBe(1);
    expect(shots).toBeGreaterThanOrEqual(2);
    expect(hits).toBe(shots);
    p.dispose();
  }, 60_000);
});

describe('M14 (C): o amigo vê o que a arma do outro está fazendo', () => {
  const watch = (weapon: string, buttons: (tick: number) => number, each: (sim: Sim, e: number) => void): Pair => {
    const p = pair(
      [weapon],
      arena(20, 26),
      (s, out) => {
        const t = s.controllerEntity(1) & 0xffff;
        const v = s.view().position;
        aim(s, s.controllerEntity(0) & 0xffff, v[t * 3]!, v[t * 3 + 1]! + 1.2, v[t * 3 + 2]!, out);
        if (s.tick > 100) out.buttons = buttons(s.tick - 100);
      },
      () => undefined,
    );
    for (let i = 0; i < 300; i++) {
      p.frame();
      each(p.client.sim, p.client.sim.controllerEntity(0) & 0xffff);
    }
    return p;
  };

  it('o giro, a rajada e a carga', () => {
    let spin = 0;
    watch(
      'lmg.minigun',
      () => BUTTON.ads,
      (s, e) => (spin = Math.max(spin, s.view().spin[e]!)),
    ).dispose();
    expect(spin).toBe(1);
    let left = 0;
    watch(
      'rifle.burst',
      (t) => (t % 40 === 1 ? BUTTON.fire : 0),
      (s, e) => (left = Math.max(left, s.view().burstLeft[e]!)),
    ).dispose();
    expect(left).toBeGreaterThanOrEqual(1);
  });

  it('o bumerangue: fora da mão, voltando, e de volta', () => {
    const seen = new Set<number>();
    let away = 0;
    const p = watch(
      'knife.boomerang',
      (t) => (t === 1 ? BUTTON.fire : 0),
      (s, e) => {
        const v = s.view();
        away += v.weaponAway[e]!;
        for (let i = 0; i < v.projectiles.count; i++) {
          if (v.projectiles.alive[i] === 1 && v.projectiles.weapon[i] === WEAPON_CODE.boomerang)
            seen.add(v.projectiles.state[i]!);
        }
      },
    );
    expect(away).toBeGreaterThan(40);
    expect([...seen].sort()).toEqual([PROJECTILE_STATE.flying, PROJECTILE_STATE.returning]);
    expect(p.client.sim.view().weaponAway[p.host.controllerEntity(0) & 0xffff]).toBe(0);
    p.dispose();
  });

  it('o chiclete grudado nele mesmo: o amigo sabe em quem está', () => {
    let on = 0;
    const p = watch(
      'rocket.sticky',
      (t) => (t === 1 ? BUTTON.fire : 0),
      (s) => {
        const v = s.view().projectiles;
        for (let i = 0; i < v.count; i++) {
          if (v.alive[i] === 1 && v.state[i] === PROJECTILE_STATE.onBody && v.target[i] === s.controllerEntity(1)) on++;
        }
      },
    );
    expect(on).toBeGreaterThan(40);
    p.dispose();
  });
});
