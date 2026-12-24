import { builtinBotRef, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { createSceneDriver, onlineRecipe, type OnlineSession, type SceneDriver } from '@boboforces/game';
import { moreModePreset } from '@boboforces/game/editors';
import { roomPreset, type RoomPresetMode } from '@boboforces/game/online';
import * as SIM from '@boboforces/sim';
import { createGunGameHud } from '@boboforces/game/editors';
import { resolveGunGame } from '@boboforces/game/scene';
import { BUTTON, FRAME_HUMAN, quantizeAxis, type InputFrame } from '@boboforces/input';
import * as net from '@boboforces/net';
import { yawToU16 } from '@boboforces/shared';
import {
  ARSENAL,
  ENTITY_KIND,
  entityIndex,
  makeEntityId,
  PICKUP_KIND,
  ROYALE_AMMO_BASE,
  WEAPON_CODE,
  WEAPON_SLOT,
  weaponDef,
  type Sim,
  type SimEvent,
} from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { loadRealMap } from '../scripts/real-maps.ts';
import { createOnlineSession } from './online-session.ts';

/**
 * M5 (fase 6a): cada partida da sala pela rede de mentira, com os mapas de verdade (o Construto, o Ringue e a Base
 * Abandonada): o host com os bots e um ou mais amigos, 60 ms de ida, variação e perda. No fim, o amigo mostra o mesmo
 * placar, as mesmas mortes e (no Bobo Zombies) a mesma onda, os mesmos pontos e as mesmas portas que o host.
 */

/** Cada humano anda, vira e atira, igual em qualquer aparelho (depende só do seq). */
function play(slot: number, out: InputFrame, seq: number): void {
  out.yaw = yawToU16(slot * 1.9 + seq * 0.012);
  out.pitch = 0;
  out.moveY = quantizeAxis(seq % 240 < 180 ? 1 : -1);
  out.moveX = quantizeAxis(slot % 2 === 0 ? 0.4 : -0.4);
  out.buttons = (seq % 40 < 18 ? BUTTON.fire : 0) | (seq % 120 === 0 ? BUTTON.jump : 0);
}

interface RoomRun {
  readonly host: SceneDriver;
  readonly clients: readonly SceneDriver[];
  readonly seconds: number;
  readonly hostBytesPerClient: number;
}

/** A partida da sala com `teams.length` jogadores (o host primeiro), até acabar no host (mais 2 s) ou `maxS`. */
function playRoom(
  recipe: MatchRecipe,
  teams: readonly number[],
  options: {
    readonly snapshotHz: number;
    readonly zombies: number;
    readonly maxS: number;
    /** RF (o Royale de faca): os eventos de cada lado (0 = o host; 1.. = os amigos), como a cena recebe. */
    readonly onEvents?: (who: number, events: readonly SimEvent[], sim: Sim) => void;
  },
): RoomRun {
  const map = loadRealMap(recipe.map);
  const loop = net.createLoopback({ seed: 13, latencyMs: 60, jitterMs: 15, loss: 0.03 });
  const placed = onlineRecipe(recipe, teams);
  const start: net.LobbyStart = {
    recipe: placed.recipe,
    seed: 77,
    members: teams.map((team, i) => ({
      slot: i,
      name: `J${i}`,
      team,
      bobo: null,
      ready: true,
      controller: placed.controllers[i]!,
    })),
    // Revisão da fase 6: o pool de zumbis do host vai no começo, e cada lado cria a sim com o da própria sessão.
    ...(options.zombies > 0 ? { zombies: options.zombies } : {}),
  };
  const common = { net, start, snapshotHz: options.snapshotHz, isClosed: () => false, takeLeftSlots: () => [] };
  /** Como a cena faz: o pool do Bobo Zombies é o da sessão (o host mandou no começo). */
  const configFor = (session: OnlineSession, who: number) => ({
    recipe: { ...placed.recipe, seed: 77 },
    map,
    humans: teams.length,
    writeHumanFrame: play,
    ...(options.onEvents
      ? { onEvents: (events: readonly SimEvent[], sim: Sim) => options.onEvents!(who, events, sim) }
      : {}),
    ...(session.zombiePool !== undefined && recipe.mode === 'zombies' ? { zombies: session.zombiePool } : {}),
  });
  const drive = (session: OnlineSession, who: number): SceneDriver =>
    createSceneDriver(configFor(session, who), session);
  const host = drive(
    createOnlineSession({
      ...common,
      role: 'host',
      endpoint: loop.endpoint(0),
      mySlot: 0,
      peerOfSlot: (slot) => slot,
      hostPeer: -1,
      welcome: null,
    }),
    0,
  );
  const clients = teams.slice(1).map((_team, k) =>
    drive(
      createOnlineSession({
        ...common,
        role: 'client',
        endpoint: loop.endpoint(k + 1),
        mySlot: k + 1,
        peerOfSlot: () => -1,
        hostPeer: 0,
        welcome: { slot: k + 1, hz: 60, snapshotHz: options.snapshotHz },
      }),
      k + 1,
    ),
  );
  let after = 0;
  for (let f = 0; f < options.maxS * 60 && after < 120; f++) {
    loop.advance(1000 / 60);
    host.update(1 / 60);
    for (const c of clients) c.update(1 / 60);
    if (host.sim.view().match.phase === 'ended') after++;
  }
  const seconds = loop.now / 1000;
  return { host, clients, seconds, hostBytesPerClient: loop.bytesSentBy(0) / clients.length / seconds };
}

/** O amigo mostra o que o host decidiu: o fim, o placar, as mortes e (no Bobo Zombies) a onda, os pontos e as portas. */
function expectSameResult(run: RoomRun): void {
  const h = run.host.sim.view();
  expect(h.match.phase).toBe('ended');
  for (const c of run.clients) {
    const v = c.sim.view();
    expect(v.match.phase).toBe('ended');
    expect(v.count).toBe(h.count);
    expect(v.match.winnerTeam).toBe(h.match.winnerTeam);
    expect(v.match.winnerEntity).toBe(h.match.winnerEntity);
    expect([...v.match.teamScore]).toEqual([...h.match.teamScore]);
    expect(v.match.zombieWave).toBe(h.match.zombieWave);
    for (let e = 0; e < h.count; e++) {
      expect([v.kills[e], v.deaths[e], v.points[e]], `entidade ${e}`).toEqual([h.kills[e], h.deaths[e], h.points[e]]);
    }
    if (h.mapObjects !== null) expect([...v.mapObjects!.doorOpen]).toEqual([...h.mapObjects.doorOpen]);
    // M6 (fase 4): os modificadores ligados.
    if (h.chaos !== null) expect(v.chaos!.masks[0]).toBe(h.chaos.masks[0]);
    // M6 (fase 1): os pontos do Domination (o dono e o progresso, em milésimos).
    if (h.controlPoints !== null) {
      expect([...v.controlPoints!.owner]).toEqual([...h.controlPoints.owner]);
      for (let i = 0; i < h.controlPoints.count; i++) {
        expect(Math.abs(v.controlPoints!.progress[i]! - h.controlPoints.progress[i]!)).toBeLessThan(0.002);
      }
    }
  }
}

function dispose(run: RoomRun): void {
  run.host.dispose();
  for (const c of run.clients) c.dispose();
}

/** O preset do card com a partida encurtada (o teste não espera 5 min). */
function short(mode: RoomPresetMode, seconds: number): MatchRecipe {
  const r = roomPreset(mode);
  return { ...r, match: { ...r.match, timeLimitS: seconds } };
}

describe('as partidas da sala pela rede de mentira (M5 fase 6a)', () => {
  it('Todos contra todos no Construto: 3 humanos e 5 bots; o amigo vê o mesmo vencedor e o mesmo placar', () => {
    const run = playRoom(short('warfare.ffa', 30), [-1, -1, -1], { snapshotHz: 30, zombies: 0, maxS: 120 });
    expectSameResult(run);
    const h = run.host.sim.view();
    let kills = 0;
    for (let e = 0; e < h.count; e++) kills += h.kills[e]!;
    expect(kills).toBeGreaterThan(3);
    console.log(
      `[modos] FFA: ${run.seconds.toFixed(1)} s, ${kills} abates, host→amigo ${(run.hostBytesPerClient / 1024).toFixed(2)} KB/s`,
    );
    dispose(run);
  }, 120_000);

  it('X1 no Ringue: o host contra o amigo, sem bot', () => {
    const run = playRoom(short('x1', 30), [-1, -1], { snapshotHz: 30, zombies: 0, maxS: 120 });
    expectSameResult(run);
    const h = run.host.sim.view();
    // Só os 2 humanos, um de cada lado.
    expect(h.count).toBe(2);
    expect(h.team[0]).not.toBe(h.team[1]);
    console.log(
      `[modos] X1: ${run.seconds.toFixed(1)} s, placar ${[...h.match.teamScore].join(' × ')}, host→amigo ${(run.hostBytesPerClient / 1024).toFixed(2)} KB/s`,
    );
    dispose(run);
  }, 120_000);

  it('M5 (fase 6b): host no celular: Times a 20 Hz (o host e 1 amigo, 6 bots); o mesmo resultado, menos banda', () => {
    const at30 = playRoom(short('warfare.tdm', 30), [0, 1], { snapshotHz: 30, zombies: 0, maxS: 120 });
    const at20 = playRoom(short('warfare.tdm', 30), [0, 1], { snapshotHz: 20, zombies: 0, maxS: 120 });
    expectSameResult(at30);
    expectSameResult(at20);
    expect(at20.hostBytesPerClient).toBeLessThan(at30.hostBytesPerClient * 0.85);
    const kb = (run: RoomRun): string => (run.hostBytesPerClient / 1024).toFixed(2);
    console.log(`[modos] Times: 30 Hz ${kb(at30)} KB/s, 20 Hz ${kb(at20)} KB/s por amigo`);
    dispose(at30);
    dispose(at20);
  }, 240_000);

  it('M6 (fase 1): Domination no Construto: o host, 1 amigo e 6 bots; os mesmos pontos e o mesmo placar', () => {
    const r = moreModePreset('warfare.domination')!;
    const run = playRoom({ ...r, match: { timeLimitS: 90, scoreLimit: 200 } }, [0, 1], {
      snapshotHz: 30,
      zombies: 0,
      maxS: 240,
    });
    expectSameResult(run);
    const h = run.host.sim.view();
    expect(h.controlPoints!.count).toBe(3);
    // Os bots jogaram o objetivo: alguém marcou pelos pontos.
    expect(h.match.teamScore[0]! + h.match.teamScore[1]!).toBeGreaterThan(0);
    console.log(
      `[modos] Domination: ${run.seconds.toFixed(1)} s, placar ${h.match.teamScore[0]} × ${h.match.teamScore[1]}, pontos ${[...h.controlPoints!.owner].join(' ')}, host→amigo ${(run.hostBytesPerClient / 1024).toFixed(2)} KB/s`,
    );
    dispose(run);
  }, 240_000);

  it('M6 (fase 5): Bobo Paintball: as bolas de tinta e os abates chegam iguais ao amigo', () => {
    const base = moreModePreset('paintball')!;
    const r: MatchRecipe = { ...base, match: { ...base.match, timeLimitS: 90 } };
    const run = playRoom(r, [0, 1], { snapshotHz: 30, zombies: 0, maxS: 120 });
    expectSameResult(run);
    const h = run.host.sim.view().match.teamScore;
    expect(h[0]! + h[1]!).toBeGreaterThan(5);
    const net = run.clients[0]!.net!;
    expect(net.mispredicts / net.reconciles).toBeLessThan(0.02);
    console.log(
      `[modos] Bobo Paintball: ${run.seconds.toFixed(1)} s, placar ${h[0]}×${h[1]}, predição errada ${net.mispredicts}/${net.reconciles}`,
    );
    dispose(run);
  }, 240_000);

  it('M6 (fase 4): Bobo Chaos com a Roleta a cada 20 s: os modificadores chegam iguais e a predição anda com eles', () => {
    const base = moreModePreset('chaos')!;
    // 90 s com a troca a cada 20 s: a largada e 4 trocas; o amigo no time 0.
    const r: MatchRecipe = { ...base, match: { ...base.match, timeLimitS: 90 }, chaos: { everyS: 20 } };
    const run = playRoom(r, [0, 0], { snapshotHz: 30, zombies: 0, maxS: 120 });
    expectSameResult(run);
    const h = run.host.sim.view().chaos!.masks;
    const v = run.clients[0]!.sim.view().chaos!.masks;
    expect(v[0]).toBe(h[0]);
    const net = run.clients[0]!.net!;
    expect(net.reconciles).toBeGreaterThan(1000);
    expect(net.mispredicts / net.reconciles).toBeLessThan(0.02);
    console.log(
      `[modos] Bobo Chaos: ${run.seconds.toFixed(1)} s, máscara final ${h[0]!.toString(2)}, placar ${run.host.sim.view().match.teamScore[0]}×${run.host.sim.view().match.teamScore[1]}, predição errada ${net.mispredicts}/${net.reconciles}`,
    );
    dispose(run);
  }, 240_000);

  it('M7 (fase 2): BoboStrike na Base Bobo, um de cada lado e 2 bots por time: a rodada, a bomba e o dinheiro iguais', () => {
    const normal = builtinBotRef('normal');
    const r: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'strike',
      map: 'airbase',
      seed: 0,
      teams: [{ humans: 'all', bots: [{ ref: normal, count: 2 }] }, { bots: [{ ref: normal, count: 3 }] }],
    };
    // 3 min: a compra, a 1ª rodada (os bots brigam como no Times até a IA do modo) e o começo da 2ª.
    const run = playRoom(r, [0, 1], { snapshotHz: 30, zombies: 0, maxS: 180 });
    const h = run.host.sim.view();
    const v = run.clients[0]!.sim.view();
    expect(h.rounds!.data[0]).toBeGreaterThanOrEqual(2);
    // O amigo vê a mesma rodada e a mesma bomba (no último snapshot que chegou, ~1 tick atrás no máximo).
    expect(v.rounds!.data[0]).toBe(h.rounds!.data[0]);
    expect(v.rounds!.data[3]! + v.rounds!.data[4]!).toBe(h.rounds!.data[3]! + h.rounds!.data[4]!);
    for (let e = 0; e < h.count; e++) expect(v.points[e], `dinheiro da entidade ${e}`).toBe(h.points[e]);
    const net = run.clients[0]!.net!;
    expect(net.mispredicts / net.reconciles).toBeLessThan(0.02);
    console.log(
      `[modos] BoboStrike: ${run.seconds.toFixed(1)} s, rodada ${h.rounds!.data[0]}, ${h.rounds!.data[3]}×${h.rounds!.data[4]}, predição errada ${net.mispredicts}/${net.reconciles}`,
    );
    dispose(run);
  }, 240_000);

  it('M7 (fase 6): Bobo Royale em duplas na Ilha Tropical, o host e o amigo juntos e 22 bots: a zona, a colocação e o fim iguais', () => {
    const normal = builtinBotRef('normal');
    const r: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'royale.mini',
      map: 'island',
      seed: 0,
      royale: { squad: 'duo' },
      teams: [{ humans: 'all', bots: [{ ref: normal, count: 22 }] }],
    };
    // RF (o Royale de faca): a munição do abate chega ao amigo igual (o "+N" da HUD dele).
    const ammo: string[][] = [[], []];
    const run = playRoom(r, [0, 0], {
      snapshotHz: 30,
      zombies: 0,
      maxS: 600,
      onEvents: (who, events) => {
        for (const ev of events) {
          if (ev.type === 'ammo') ammo[who]!.push(`${ev.tick}:${ev.entity}:${ev.weapon}:${ev.amount}`);
        }
      },
    });
    expectSameResult(run);
    expect(ammo[0]!.length).toBeGreaterThan(0);
    expect(ammo[1]).toEqual(ammo[0]);
    const h = run.host.sim.view();
    const v = run.clients[0]!.sim.view();
    // O host e o amigo na mesma dupla; o amigo vê a mesma zona e a mesma colocação de cada dupla.
    expect(h.team[0]).toBe(h.team[1]);
    expect([...v.royale!.data]).toEqual([...h.royale!.data]);
    expect([...v.royale!.place]).toEqual([...h.royale!.place]);
    for (let i = 0; i < h.royale!.circle.length; i++) {
      expect(Math.abs(v.royale!.circle[i]! - h.royale!.circle[i]!)).toBeLessThan(0.01);
    }
    const net = run.clients[0]!.net!;
    expect(net.mispredicts / Math.max(1, net.reconciles)).toBeLessThan(0.02);
    // M7 (fase 7): a banda do host por amigo com 24 bobos na ilha (4,2 KB/s medidos; o LOD da rede fica para quando
    // passar do teto).
    expect(run.hostBytesPerClient, `${(run.hostBytesPerClient / 1024).toFixed(1)} KB/s`).toBeLessThan(20 * 1024);
    console.log(
      `[modos] Royale em duplas: ${run.seconds.toFixed(1)} s, zona ${h.royale!.data[0]}, vencedor ${h.match.winnerTeam}, predição errada ${net.mispredicts}/${net.reconciles}, ${(run.hostBytesPerClient / 1024).toFixed(1)} KB/s`,
    );
    dispose(run);
  }, 600_000);

  it('M7 (fase 0): Juggernaut Fixo com o amigo: as rodadas chegam iguais, a compra congela a predição e o mesmo fim', () => {
    const base = moreModePreset('juggernautFixed')!;
    // Só os 2 (sem bot): 2 rodadas de até 3 min.
    const r: MatchRecipe = { ...base, teams: [{ humans: 'all', bots: [] }, { bots: [] }] };
    const run = playRoom(r, [0, 0], { snapshotHz: 30, zombies: 0, maxS: 420 });
    expectSameResult(run);
    const h = run.host.sim.view();
    const v = run.clients[0]!.sim.view();
    expect(Array.from(v.rounds!.data)).toEqual(Array.from(h.rounds!.data));
    expect(h.rounds!.data[0]).toBe(2);
    for (let e = 0; e < h.count; e++) expect(v.points[e], `pontos da entidade ${e}`).toBe(h.points[e]);
    const net = run.clients[0]!.net!;
    expect(net.mispredicts / net.reconciles).toBeLessThan(0.02);
    console.log(
      `[modos] Juggernaut Fixo: ${run.seconds.toFixed(1)} s, rodadas ${h.rounds!.data[3]}×${h.rounds!.data[4]}, vencedor ${h.match.winnerEntity}, predição errada ${net.mispredicts}/${net.reconciles}`,
    );
    dispose(run);
  }, 300_000);

  it('M6 (fase 3): Juggernaut com o amigo caçando: o Jugg troca de mãos igual nos dois lados e o mesmo fim', () => {
    const base = moreModePreset('juggernaut')!;
    // 90 s em vez de 10 min (a meta de 150 não chega: vence quem tiver mais pontos de Jugg).
    const r: MatchRecipe = { ...base, match: { ...base.match, timeLimitS: 90 } };
    const run = playRoom(r, [0, 0], { snapshotHz: 30, zombies: 0, maxS: 120 });
    expectSameResult(run);
    const h = run.host.sim.view();
    const v = run.clients[0]!.sim.view();
    // Quem é o Jugg no fim (o time) e a vida dele chegam iguais.
    for (let e = 0; e < h.count; e++) expect(v.team[e], `time da entidade ${e}`).toBe(h.team[e]);
    let best = 0;
    for (let e = 0; e < h.count; e++) best = Math.max(best, h.points[e]!);
    expect(best).toBeGreaterThan(10);
    const net = run.clients[0]!.net!;
    expect(net.mispredicts / net.reconciles).toBeLessThan(0.02);
    console.log(
      `[modos] Juggernaut: ${run.seconds.toFixed(1)} s, o melhor com ${best} pontos, vencedor ${h.match.winnerEntity}, predição errada ${net.mispredicts}/${net.reconciles}`,
    );
    dispose(run);
  }, 240_000);

  it('M14 (G): o Gun Game com o amigo: a mesma escada, a arma e a faca do nível, os avisos e o mesmo fim', () => {
    // M14 (T): a do card da sala, com a Relâmpago, montada pelo host (a Sorteada sai da mesma semente).
    const r = resolveGunGame({ ...moreModePreset('gunGame')!, gunGame: { ladder: 'lightning' } }, 77);
    const ladder = r.weapons!.ladder!.map((id) => ARSENAL.find((w) => w.id === id)!.code);
    const ladders: Extract<SimEvent, { type: 'ladder' }>[][] = [[], []];
    // Os avisos da tela em cada aparelho, com 4 vistas nos mesmos bobos (os bots, que sobem de verdade).
    const seen: string[][] = [[], []];
    const huds = seen.map((out) =>
      createGunGameHud(
        {
          sim: SIM,
          sees: () => true,
          ladder,
          hz: 60,
          views: () => 4,
          ffa: true,
          viewEntity: (s) => makeEntityId(s + 2, 1),
          hidden: () => false,
          seatOf: (i) => (i < 2 ? i : -1),
          nameOf: (i) => `Bobo ${i}`,
          weaponName: (code) => weaponDef(code)!.id,
          notice: (text) => out.push(text),
          level: (from, to) => out.push(`${from}>${to}`),
          leader: (local) => out.push(local ? 'líder: um de nós' : 'líder: um bot'),
        },
        8,
      ),
    );
    const run = playRoom(r, [-1, -1], {
      snapshotHz: 30,
      zombies: 0,
      maxS: 300,
      onEvents: (who, events, sim) => {
        for (const ev of events) if (ev.type === 'ladder') ladders[who]!.push({ ...ev });
        const hud = huds[who]!;
        const view = sim.view();
        hud.events(events, view, view.tick / 60);
        // A faixa do fim, no mesmo instante em que a partida acaba neste aparelho.
        if (events.some((ev) => ev.type === 'matchPhase' && ev.phase === 'ended')) {
          const m = { endBanner: 'EMPATE' } as Parameters<typeof hud.end>[0];
          hud.end(m, view, who);
          seen[who]!.push(`fim: ${m.endBanner}`);
        }
        for (let s = 0; s < 4; s++) {
          const m = hud.models[s]!;
          const text = `vista ${s}: ${m.cardTitle} | ${m.cardTag} | ${m.cardNext}`;
          if (m.cardTitle !== '' && !seen[who]!.includes(text)) seen[who]!.push(text);
        }
      },
    });
    expectSameResult(run);
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[0]!.at(-1)).toMatch(/^fim: BOBO \d FECHOU A ESCADA!$/);
    expect(seen[0]!.filter((x) => x.startsWith('vista')).length).toBeGreaterThan(3);
    const h = run.host.sim.view();
    const v = run.clients[0]!.sim.view();
    expect([...v.ladder!.weapons]).toEqual(ladder);
    expect([...v.ladder!.weapons]).toEqual([...h.ladder!.weapons]);
    for (let e = 0; e < h.count; e++) {
      expect(v.ladderKills[e], `abates no nível de ${e}`).toBe(h.ladderKills[e]);
      expect([v.weapon[e], v.slot[e]], `arma de ${e}`).toEqual([h.weapon[e], h.slot[e]]);
    }
    // Quem subiu, quem caiu e por quê chegam iguais (a ordem dentro do mesmo tick também).
    const plain = (list: readonly Extract<SimEvent, { type: 'ladder' }>[]): string[] =>
      list.map((x) => `${x.entity} ${x.from}>${x.to} ${x.reason} ${x.stab} ${x.by}`);
    expect(plain(ladders[1]!)).toEqual(plain(ladders[0]!));
    expect(ladders[0]!.length).toBeGreaterThan(5);
    const net = run.clients[0]!.net!;
    expect(net.mispredicts / net.reconciles).toBeLessThan(0.02);
    console.log(
      `[modos] Gun Game: ${run.seconds.toFixed(1)} s, ${ladders[0]!.length} mudanças de nível, vencedor ${h.match.winnerEntity}, predição errada ${net.mispredicts}/${net.reconciles}, host→amigo ${(run.hostBytesPerClient / 1024).toFixed(2)} KB/s`,
    );
    dispose(run);
  }, 240_000);

  it('M6 (fase 2): Infection com o amigo infectado desde o começo: o mesmo fim, e a predição dele anda como no host', () => {
    const r = moreModePreset('infection')!;
    // O amigo escolhe o time 1: começa infectado (1,2x de velocidade), e a predição dele precisa saber disso.
    const run = playRoom(r, [0, 1], { snapshotHz: 30, zombies: 0, maxS: 200 });
    expectSameResult(run);
    const net = run.clients[0]!.net!;
    expect(net.reconciles).toBeGreaterThan(1000);
    expect(net.mispredicts / net.reconciles).toBeLessThan(0.02);
    const h = run.host.sim.view();
    console.log(
      `[modos] Infection: ${run.seconds.toFixed(1)} s, sobreviventes ${h.match.teamScore[0]} × infectados ${h.match.teamScore[1]}, vencedor ${h.match.winnerTeam}, predição errada ${net.mispredicts}/${net.reconciles}`,
    );
    dispose(run);
  }, 240_000);

  it('M6 (fase 6b): Horda armada na Base, 1 onda: os 2 no time 0, a horda é de bots e o fim é o mesmo no amigo', () => {
    const base = moreModePreset('zombiesArmed')!;
    const r: MatchRecipe = { ...base, zombies: { ...base.zombies, waves: 1 } };
    const run = playRoom(r, [-1, 1], { snapshotHz: 30, zombies: 0, maxS: 240 });
    expectSameResult(run);
    const h = run.host.sim.view();
    // Ninguém humano na horda (mesmo quem pediu o time 1) e nenhum zumbi; a onda acabou (vitória ou derrota).
    for (let c = 0; c < 2; c++) expect(h.team[run.host.sim.controllerEntity(c) & 0xffff]).toBe(0);
    let zombies = 0;
    for (let i = 0; i < h.count; i++) if (h.alive[i] === 1 && h.kind[i] === ENTITY_KIND.zombie) zombies++;
    expect(zombies).toBe(0);
    console.log(
      `[modos] Horda armada: ${run.seconds.toFixed(1)} s, onda ${h.match.zombieWave}, vencedor ${h.match.winnerTeam}`,
    );
    dispose(run);
  }, 240_000);

  it('M6 (fase 6a): Zombies Fortress no Posto, 1 onda: o mesmo fim e a vida do gerador igual no amigo', () => {
    // M11 (fase 3): o card começa na Fazenda; este segue no Posto (o mapa do M6).
    const base = { ...moreModePreset('zombiesFortress')!, map: 'posto' };
    const r: MatchRecipe = { ...base, zombies: { ...base.zombies, waves: 1 }, teams: [{ humans: 'all', bots: [] }] };
    const run = playRoom(r, [-1, -1], { snapshotHz: 30, zombies: 16, maxS: 240 });
    expectSameResult(run);
    const h = run.host.sim.view().fortress!;
    const c = run.clients[0]!.sim.view().fortress!;
    expect(Math.abs(c.hp[0]! - h.hp[0]!)).toBeLessThan(1);
    console.log(
      `[modos] Zombies Fortress: ${run.seconds.toFixed(1)} s, onda ${run.host.sim.view().match.zombieWave}, vencedor ${run.host.sim.view().match.winnerTeam}, gerador ${Math.round(h.hp[0]!)}`,
    );
    dispose(run);
  }, 240_000);

  it('M11 (fase 3): Zombies Fortress na Fazenda (o card), 1 onda: o mesmo fim e a vida do gerador igual no amigo', () => {
    const base = moreModePreset('zombiesFortress')!;
    expect(base.map).toBe('farm');
    const r: MatchRecipe = { ...base, zombies: { ...base.zombies, waves: 1 }, teams: [{ humans: 'all', bots: [] }] };
    const run = playRoom(r, [-1, -1], { snapshotHz: 30, zombies: 16, maxS: 240 });
    expectSameResult(run);
    const h = run.host.sim.view().fortress!;
    const c = run.clients[0]!.sim.view().fortress!;
    expect(Math.abs(c.hp[0]! - h.hp[0]!)).toBeLessThan(1);
    console.log(
      `[modos] Zombies Fortress na Fazenda: ${run.seconds.toFixed(1)} s, onda ${run.host.sim.view().match.zombieWave}, vencedor ${run.host.sim.view().match.winnerTeam}, gerador ${Math.round(h.hp[0]!)}`,
    );
    dispose(run);
  }, 240_000);

  it('Bobo Zombies na Base Abandonada: 2 humanos e 1 bot de apoio, 1 onda; a mesma onda, os mesmos pontos', () => {
    const r = roomPreset('zombies');
    const run = playRoom({ ...r, zombies: { waves: 1 } }, [-1, -1], { snapshotHz: 30, zombies: 16, maxS: 240 });
    expectSameResult(run);
    const h = run.host.sim.view();
    let points = 0;
    for (let e = 0; e < h.count; e++) points += h.points[e]!;
    expect(points).toBeGreaterThan(0);
    console.log(
      `[modos] Zombies: ${run.seconds.toFixed(1)} s, onda ${h.match.zombieWave}, vencedor ${h.match.winnerTeam}, ${points} pontos, host→amigo ${(run.hostBytesPerClient / 1024).toFixed(2)} KB/s`,
    );
    dispose(run);
  }, 240_000);
});

/**
 * RF (revisão): a mão do amigo. O mapeador de verdade só segue as trocas FORÇADAS (as da sim) e o nascer; o host ignora
 * o pedido velho do humano até ele mudar. Antes: a arma posta pela sim voltava para a de antes no tick seguinte (o amigo
 * ainda pedia a faca) e a mão ficava trocando para sempre; duas trocas rápidas prendiam o amigo no mesmo vai-e-volta.
 */
interface HandRoom {
  readonly host: SceneDriver;
  readonly client: SceneDriver;
  /** O slot que o mapeador de cada humano pede (como a cena: segue as trocas forçadas e o nascer). */
  readonly req: number[];
  /** As trocas do boneco do amigo vistas no host (o tick, a arma e se foi forçada). */
  readonly switches: { tick: number; weapon: number; forced: boolean }[];
  readonly controllers: readonly number[];
  readonly loop: ReturnType<typeof net.createLoopback>;
}

function handRoom(recipe: MatchRecipe, teams: readonly number[], firstSlot: number): HandRoom {
  const map = loadRealMap(recipe.map);
  const loop = net.createLoopback({ seed: 13, latencyMs: 60, jitterMs: 15, loss: 0.03 });
  const placed = onlineRecipe(recipe, teams);
  const start: net.LobbyStart = {
    recipe: placed.recipe,
    seed: 77,
    members: teams.map((team, i) => ({
      slot: i,
      name: `J${i}`,
      team,
      bobo: null,
      ready: true,
      controller: placed.controllers[i]!,
    })),
  };
  const common = { net, start, snapshotHz: 30, isClosed: () => false, takeLeftSlots: () => [] };
  const req = teams.map(() => firstSlot);
  const switches: { tick: number; weapon: number; forced: boolean }[] = [];
  const drivers: (SceneDriver | null)[] = [null, null];
  const onEvents = (who: number, events: readonly SimEvent[]): void => {
    const d = drivers[who];
    if (d === null || d === undefined) return;
    const v = d.sim.view();
    const mine = d.sim.controllerEntity(placed.controllers[who]!);
    const friend = d.sim.controllerEntity(placed.controllers[1]!);
    for (const ev of events) {
      if (who === 0 && ev.type === 'weapon' && ev.action === 'switch' && ev.entity === friend) {
        switches.push({ tick: ev.tick, weapon: ev.weapon, forced: ev.forced });
      }
      if (ev.type === 'weapon' && ev.action === 'switch' && ev.forced && ev.entity === mine) {
        req[who] = weaponDef(ev.weapon)?.slot ?? v.slot[entityIndex(ev.entity)]!;
      } else if (ev.type === 'spawn' && ev.entity === mine) req[who] = v.slot[entityIndex(ev.entity)]!;
    }
  };
  const drive = (session: OnlineSession, who: number): SceneDriver =>
    createSceneDriver(
      {
        recipe: { ...placed.recipe, seed: 77 },
        map,
        humans: teams.length,
        writeHumanFrame: (slot, out) => {
          out.weapon = req[slot]!;
          out.buttons = FRAME_HUMAN;
          out.moveX = 0;
          out.moveY = 0;
        },
        onEvents: (events) => onEvents(who, events),
      },
      session,
    );
  const host = drive(
    createOnlineSession({
      ...common,
      role: 'host',
      endpoint: loop.endpoint(0),
      mySlot: 0,
      peerOfSlot: (slot) => slot,
      hostPeer: -1,
      welcome: null,
    }),
    0,
  );
  const client = drive(
    createOnlineSession({
      ...common,
      role: 'client',
      endpoint: loop.endpoint(1),
      mySlot: 1,
      peerOfSlot: () => -1,
      hostPeer: 0,
      welcome: { slot: 1, hz: 60, snapshotHz: 30 },
    }),
    1,
  );
  drivers[0] = host;
  drivers[1] = client;
  return { host, client, req, switches, controllers: placed.controllers, loop };
}

describe('RF (revisão): a mão do amigo online', () => {
  it('Royale: o fuzil posto nos pés do amigo vai para a mão e fica (uma troca só, forçada)', () => {
    const r: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'royale.mini',
      map: 'island',
      seed: 0,
      royale: { squad: 'solo' },
      teams: [{ humans: 'all', bots: [{ ref: builtinBotRef('normal'), count: 4 }] }],
    };
    const room = handRoom(r, [0, 0], WEAPON_SLOT.melee);
    const hv = room.host.sim.view();
    let placedTick = -1;
    for (let f = 0; f < 30 * 60 && (placedTick < 0 || hv.tick < placedTick + 180); f++) {
      if (hv.tick >= 300 && placedTick < 0) {
        // O fuzil nos pés do amigo, no host (no 1º pickup).
        const e = entityIndex(room.host.sim.controllerEntity(room.controllers[1]!));
        const p = hv.pickups;
        p.kind[0] = PICKUP_KIND.weaponBase + WEAPON_CODE.rifle;
        p.alive[0] = 1;
        p.position[0] = hv.position[e * 3]!;
        p.position[1] = hv.position[e * 3 + 1]! + 0.1;
        p.position[2] = hv.position[e * 3 + 2]!;
        p.ticksLeft[0] = ROYALE_AMMO_BASE + 30 + 60 * 1000;
        placedTick = hv.tick;
      }
      room.loop.advance(1000 / 60);
      room.host.update(1 / 60);
      room.client.update(1 / 60);
    }
    const e = entityIndex(room.host.sim.controllerEntity(room.controllers[1]!));
    const after = room.switches.filter((s) => s.tick >= placedTick);
    // 3 s depois: uma troca só (a forçada) e o fuzil na mão, no host e no amigo; o mapeador do amigo pede a primária.
    expect(after.length, JSON.stringify(after)).toBe(1);
    expect(after[0]).toMatchObject({ weapon: WEAPON_CODE.rifle, forced: true });
    expect(hv.weapon[e]).toBe(WEAPON_CODE.rifle);
    expect(room.req[1]).toBe(WEAPON_SLOT.primary);
    expect(room.client.sim.view().weapon[e]).toBe(WEAPON_CODE.rifle);
    room.host.dispose();
    room.client.dispose();
  }, 240_000);

  it('Times no Construto: duas trocas rápidas do amigo (pistola e faca em 4 quadros) param na faca', () => {
    const r: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'construto',
      seed: 1,
      match: { timeLimitS: 0 },
      teams: [{ humans: 'all', bots: [] }, { bots: [] }],
    };
    const room = handRoom(r, [0, 1], WEAPON_SLOT.primary);
    const hv = room.host.sim.view();
    for (let f = 0; f < 600; f++) {
      room.loop.advance(1000 / 60);
      room.host.update(1 / 60);
      if (f === 300) room.req[1] = WEAPON_SLOT.secondary;
      if (f === 304) room.req[1] = WEAPON_SLOT.melee;
      room.client.update(1 / 60);
    }
    const e = entityIndex(room.host.sim.controllerEntity(room.controllers[1]!));
    expect(hv.slot[e]).toBe(WEAPON_SLOT.melee);
    expect(room.req[1]).toBe(WEAPON_SLOT.melee);
    // As 2 trocas pedidas e nenhuma depois (antes, o vai-e-volta trocava sem parar).
    expect(room.switches.length, JSON.stringify(room.switches)).toBeLessThanOrEqual(2);
    expect(room.switches.every((s) => !s.forced)).toBe(true);
    room.host.dispose();
    room.client.dispose();
  }, 240_000);
});
