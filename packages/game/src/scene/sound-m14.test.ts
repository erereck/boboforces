import { createMixer, type PlayOptions } from '@boboforces/audio';
import { createFakeAudioContext, type FakeNode, type FakeParam, type FakeSource } from '@boboforces/audio/testing';
import { builtinBotRef, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { BUTTON } from '@boboforces/input';
import {
  createInputFrames,
  createSim,
  ENTITY_FLAG,
  entityIndex,
  NULL_ENTITY,
  type SimEvent,
  type SimMap,
  type SimView,
  WEAPON_BIG_BRRT,
  WEAPON_CODE,
  WEAPON_NONE,
  type WeaponEvent,
  weaponDef,
  WEAPONS_M14,
} from '@boboforces/sim';
import { createTestBlocks, createWorldGrid, fillBox, makeCell } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { SOUND_RANK } from '../sound-bank.ts';
import { MATCH_SOUND_IDS, MATCH_SOUNDS, type MatchSoundId } from './sound-bank-m14.ts';
import { ARSENAL_STATE, arsenalShot, HICCUP_NOTES, HUM, meleeSounds, type ArsenalState } from './sound-m14.ts';
import { createMatchSound } from './sound.ts';

/** M14 (frente S): as armas novas na mixagem da partida, com o mixer de verdade num contexto de áudio falso. */

const DT = 1 / 60;
const blocks = createTestBlocks();
const concrete = makeCell(blocks.byKey('concrete')!.id);

interface Played {
  sound: string;
  volume: number;
  rate: number;
  priority: number;
  x: number | undefined;
  noDuck: boolean;
}

/**
 * Você em (10, 30) olhando para −z; um inimigo a `dz` m à frente. `couch`: um 2º jogador, no lugar do inimigo.
 * `weapon`: o id da única arma da partida.
 */
function setup(dz = 10, wall = false, couch = false, weapon?: string) {
  const grid = createWorldGrid(40, 12, 120);
  fillBox(grid, 0, 0, 0, 39, 0, 119, concrete);
  if (wall) fillBox(grid, 0, 1, 50, 39, 10, 50, concrete);
  const map: SimMap = {
    grid,
    blocks,
    spawns: [
      { x: 10, y: 0.5, z: 30, yaw: 0, team: 0 },
      { x: 10, y: 0.5, z: 30 - dz, yaw: Math.PI, team: 1 },
    ],
  };
  const recipe: MatchRecipe = {
    format: MATCH_RECIPE_FORMAT,
    mode: 'warfare.tdm',
    map: 'test',
    seed: 1,
    teams: [{ humans: 1, bots: [] }, { bots: [{ ref: builtinBotRef('normal'), count: 1 }] }],
    ...(weapon === undefined ? {} : { weapons: { allowed: [weapon] } }),
  };
  const sim = createSim({ recipe, map, humans: 1, countdownS: 0 });
  const v = sim.view();
  const me = sim.controllerEntity(0);
  const bot = sim.controllerEntity(4);
  const ctx = createFakeAudioContext();
  const mixer = createMixer({ context: ctx, unlocked: true, onUnlock: () => () => {} });
  for (const id of MATCH_SOUND_IDS) mixer.synthesize(id, new Float32Array(2205), 22050);
  const played: Played[] = [];
  const play = mixer.play.bind(mixer);
  mixer.play = (sound: string, o: PlayOptions) => {
    played.push({
      sound,
      volume: o.volume ?? 1,
      rate: o.rate ?? 1,
      priority: o.priority ?? 1,
      x: o.x,
      noDuck: o.noDuck === true,
    });
    return play(sound, o);
  };
  const sound = createMatchSound({
    mixer,
    humans: couch ? 2 : 1,
    localEntity: (p) => (p === 0 ? me : couch && p === 1 ? bot : NULL_ENTITY),
    hitmarker: true,
    ffa: false,
    reduceEffects: () => false,
  });
  sound.setListenerCount(1);
  sound.setListener(0, 10, 2, 30, 0);
  let now = 0;
  let simTime = v.tick;
  return {
    sim,
    v,
    me,
    bot,
    ctx,
    played,
    sound,
    mixer,
    now: () => now,
    ids: () => played.map((p) => p.sound),
    /** Roda `s` segundos de frames, chamando `each` antes de cada um; a sim anda `ticks` por frame (1 = normal). */
    run(s: number, each?: (now: number) => void, ticks = 1) {
      for (let k = Math.round(s / DT); k > 0; k--) {
        now += DT;
        ctx.currentTime = now;
        simTime += ticks;
        (v as { tick: number }).tick = Math.floor(simTime);
        each?.(now);
        sound.frame(v, DT, now);
      }
    },
    /** Os laços tocando agora. */
    loops: () => ctx.sources.filter((x) => x.loop && !x.stopped),
  };
}

const gainOf = (s: FakeSource): number =>
  ((s.outputs[0] as FakeNode).outputs[0] as FakeNode & { gain: FakeParam }).gain.value;
const panOf = (s: FakeSource): number => (s.outputs[0] as FakeNode & { pan: FakeParam }).pan.value;

const shot = (shooter: number, weapon: number, tick = 0, z = 20): SimEvent => ({
  type: 'shot',
  tick,
  shooter,
  weapon,
  originX: 10,
  originY: 2,
  originZ: z,
  dirX: 0,
  dirY: 0,
  dirZ: 1,
  distance: 5,
});
const melee = (attacker: number, target: number, weapon: number): SimEvent => ({
  type: 'melee',
  tick: 0,
  attacker,
  target,
  weapon,
});
const weaponEvent = (entity: number, weapon: number, action: WeaponEvent['action']): SimEvent => ({
  type: 'weapon',
  tick: 0,
  entity,
  weapon,
  action,
  forced: false,
});
const projectile = (owner: number, weapon: number, action: 'launch' | 'bounce' | 'stick', index = 0): SimEvent => ({
  type: 'projectile',
  tick: 0,
  action,
  index,
  weapon,
  owner,
  x: 10,
  y: 1.5,
  z: 20,
  vx: 0,
  vy: 0,
  vz: 0,
});

/** Um projétil da arma `weapon` no ar, em (x, 1,5, z). */
function fly(v: SimView, k: number, x: number, z: number, owner: number, weapon: number = WEAPON_CODE.boomerang): void {
  const p = v.projectiles;
  p.alive[k] = 1;
  p.weapon[k] = weapon;
  p.owner[k] = owner;
  p.position.set([x, 1.5, z], k * 3);
  (p as { count: number }).count = Math.max(p.count, k + 1);
}

describe('as armas de antes não mudaram', () => {
  it('a granada, a besta e o lança-granadas: os mesmos sons, volumes e tons', () => {
    const near = (id: MatchSoundId, volume: number, rate: number): object => ({
      sound: id,
      volume: expect.closeTo(MATCH_SOUNDS[id].volume * volume, 5) as number,
      rate: expect.closeTo(rate, 1) as number,
      x: 10,
    });
    const { v, bot, sound, played } = setup();
    const send = (ev: SimEvent, at: number): void => sound.event(ev, v, at);
    send(projectile(bot, WEAPON_CODE.grenade, 'launch'), 1);
    send(projectile(bot, WEAPON_CODE.grenade, 'bounce'), 2);
    send(projectile(bot, WEAPON_CODE.crossbow, 'launch'), 3);
    send(projectile(bot, WEAPON_CODE.crossbow, 'stick'), 4);
    send(projectile(bot, WEAPON_CODE.grenadeLauncher, 'launch'), 5);
    send(projectile(bot, WEAPON_CODE.grenadeLauncher, 'bounce'), 6);
    expect(played).toHaveLength(6);
    expect(played[0]).toMatchObject(near('faca-golpe', 0.8, 0.75));
    expect(played[1]).toMatchObject(near('granada-quica', 0.3, 1));
    expect(played[2]).toMatchObject(near('besta', 1, 1));
    expect(played[3]).toMatchObject(near('virote-crava', 1, 1));
    expect(played[4]).toMatchObject(near('lanca-granadas', 1, 1));
    expect(played[5]).toMatchObject(near('granada-quica', 0.3, 1));
    // As explosões: o estrondo de sempre, no tom e no volume de sempre.
    for (const [k, weapon] of [WEAPON_CODE.grenade, WEAPON_CODE.grenadeLauncher, WEAPON_CODE.rocket].entries()) {
      played.length = 0;
      send({ type: 'explosion', tick: 0, weapon, owner: bot, x: 10, y: 1, z: 20, radius: 3 } as SimEvent, 10 + k);
      const boom = played.find((p) => p.sound.startsWith('explosao'))!;
      expect(boom.rate).toBe(1);
      expect(boom.volume).toBeCloseTo(MATCH_SOUNDS[boom.sound as MatchSoundId].volume, 5);
    }
  });
});

describe('M14 (C): a cena ligada nos sons', () => {
  it('a Kettle ferve com a carga e apita cheia; o fogo apagado, silêncio', () => {
    const { v, me, run, loops, ids } = setup();
    const i = entityIndex(me);
    v.weapon[i] = WEAPON_CODE.chargeSniper;
    run(1, () => (v.charge[i] = Math.min(0.9, v.charge[i]! + DT)));
    expect(loops()).toHaveLength(1);
    expect(ids()).not.toContain('carga-cheia');
    run(0.5, () => (v.charge[i] = 1));
    expect(ids().filter((s) => s === 'carga-cheia')).toHaveLength(1);
    v.charge[i] = 0;
    run(0.5);
    expect(loops()).toHaveLength(0);
  });

  it('a Blender: gira pela mira, sem tiro nenhum; pega cheia e, solta, desacelera com o som de parar', () => {
    const { v, bot, run, loops, ids } = setup();
    const i = entityIndex(bot);
    v.weapon[i] = WEAPON_CODE.minigun;
    run(1, () => (v.spin[i] = Math.min(1, v.spin[i]! + 2 * DT)));
    expect(loops()).toHaveLength(1);
    expect(ids().filter((s) => s === 'giro-pega')).toHaveLength(1);
    run(1.5, () => (v.spin[i] = Math.max(0, v.spin[i]! - DT / 0.7)));
    expect(ids().filter((s) => s === 'giro-para')).toHaveLength(1);
    expect(loops()).toHaveLength(0);
  });

  it('o bumerangue de volta à mão toca uma vez; quem morreu com ele fora, não', () => {
    const { v, me, run, ids } = setup();
    const i = entityIndex(me);
    v.weapon[i] = WEAPON_CODE.boomerang;
    v.weaponAway[i] = 1;
    run(0.2);
    v.weaponAway[i] = 0;
    run(0.2);
    expect(ids().filter((s) => s === 'bumerangue-volta')).toHaveLength(1);
    v.weaponAway[i] = 1;
    run(0.2);
    v.flags[i] = v.flags[i]! | ENTITY_FLAG.dead;
    v.weaponAway[i] = 0;
    run(0.2);
    v.flags[i] = v.flags[i]! & ~ENTITY_FLAG.dead;
    run(0.2);
    expect(ids().filter((s) => s === 'bumerangue-volta')).toHaveLength(1);
  });

  it('o empurrão: um som por voo (nem um por chumbo, nem no baque), e a ponta do sopro não conta', () => {
    const send = (r: ReturnType<typeof setup>, weapon: number, tick: number, at: number): void => {
      r.v.weapon[entityIndex(r.me)] = weapon;
      const dir = { dirX: 0, dirY: 0, dirZ: -1 };
      const where = { x: 10, y: 1, z: 24, ...dir };
      const hit = { type: 'hit', tick, shooter: r.me, target: r.bot, part: 'torso', bodyPart: 0, damage: 10, ...where };
      r.sound.event(hit as SimEvent, r.v, at);
    };
    const near = setup(6);
    for (const [tick, at] of [
      [0, 1],
      [0, 1],
      [20, 1.4],
    ] as const)
      send(near, WEAPON_CODE.airCannon, tick, at);
    expect(near.ids().filter((s) => s === 'empurrao')).toHaveLength(1);
    send(near, WEAPON_CODE.hammer, 90, 3);
    expect(near.ids().filter((s) => s === 'empurrao')).toHaveLength(2);
    send(near, WEAPON_CODE.rifle, 200, 5);
    expect(near.ids().filter((s) => s === 'empurrao')).toHaveLength(2);
    const tip = setup(9.5);
    send(tip, WEAPON_CODE.airCannon, 0, 1);
    expect(tip.ids()).not.toContain('empurrao');
  });
});

describe('os tiros das armas novas', () => {
  it('cada uma tem a sua voz: na cabeça o seu, no mundo o dos outros, com a amostra de longe', () => {
    for (const code of WEAPONS_M14.map((w) => w.code)) {
      const pair = arsenalShot(code);
      if (!pair || code === WEAPON_CODE.miniRocket || code === WEAPON_CODE.stickyLauncher) continue;
      const mine = setup();
      mine.sound.event(shot(mine.me, code), mine.v, 1);
      expect(mine.played[0], pair[0]).toMatchObject({ sound: pair[0], priority: SOUND_RANK.own, x: undefined });
      const near = setup();
      near.sound.event(shot(near.bot, code), near.v, 1);
      expect(near.played[0], pair[0]).toMatchObject({ sound: pair[0], priority: SOUND_RANK.enemy, x: 10 });
      const far = setup(40);
      far.sound.event(shot(far.bot, code, 0, -10), far.v, 1);
      expect(far.played[0], pair[1]).toMatchObject({ sound: pair[1] });
    }
  });

  it('o Hiccup soluça em três notas por rajada, e a próxima rajada volta à primeira', () => {
    const { v, me, sound, played } = setup();
    for (const t of [0, 4, 8, 25, 29, 33]) sound.event(shot(me, WEAPON_CODE.burstRifle, t), v, t / 60);
    const notes = played.map((p) => p.rate);
    for (let i = 0; i < 6; i++) expect(notes[i]! / HICCUP_NOTES[i % 3]!).toBeCloseTo(1, 1);
    expect(notes[2]).toBeGreaterThan(notes[1]!);
    expect(notes[1]).toBeGreaterThan(notes[0]!);
  });

  it('dois Hiccups ao mesmo tempo não embaralham as notas', () => {
    const { v, me, bot, sound, played } = setup();
    sound.event(shot(me, WEAPON_CODE.burstRifle, 0), v, 0);
    sound.event(shot(bot, WEAPON_CODE.burstRifle, 2), v, 0.1);
    sound.event(shot(me, WEAPON_CODE.burstRifle, 4), v, 0.2);
    const mine = played.filter((p) => p.sound === 'tiro-hiccup' && p.x === undefined);
    const other = played.filter((p) => p.sound === 'tiro-hiccup' && p.x !== undefined);
    expect(mine[1]!.rate).toBeGreaterThan(1.1);
    expect(other[0]!.rate).toBeLessThan(1.1);
  });

  it('a Pinball: um "plim" por quique, o segundo mais agudo e um pouco depois; as outras, o ricochete de sempre', () => {
    const { v, me, sound, ids, played, run } = setup();
    const bounce = (weapon: number): SimEvent => ({
      type: 'ricochet',
      tick: v.tick,
      shooter: me,
      weapon,
      x: 10,
      y: 1,
      z: 20,
      dirX: 0,
      dirY: 1,
      dirZ: 0,
      distance: 5,
    });
    sound.event(bounce(WEAPON_CODE.ricochetRifle), v, 0);
    sound.event(bounce(WEAPON_CODE.ricochetRifle), v, 0);
    expect(ids()).toEqual(['quique-plim']);
    run(0.02);
    expect(ids()).toEqual(['quique-plim']);
    run(0.07);
    expect(ids()).toEqual(['quique-plim', 'quique-plim']);
    expect(played[1]!.rate / played[0]!.rate).toBeCloseTo(1.335, 1);
    sound.event(bounce(WEAPON_CODE.rifle), v, 1);
    expect(ids().at(-1)).toBe('ricochete');
  });

  it('a marreta guincha, o bumerangue sai vupt, e a faca continua a mesma', () => {
    const { v, me, bot, sound, ids } = setup();
    sound.event(melee(me, bot, WEAPON_CODE.hammer), v, 1);
    expect(ids()).toEqual([...meleeSounds(WEAPON_CODE.hammer)]);
    sound.event(melee(me, bot, WEAPON_CODE.knife), v, 2);
    expect(ids().slice(2)).toEqual(['faca-golpe', 'faca-acerto']);
    sound.event(melee(me, bot, WEAPON_CODE.boomerang), v, 3);
    expect(ids()[4]).toBe('bumerangue-lanca');
    // O golpe do zumbi não tem arma: o de sempre.
    sound.event(melee(bot, me, WEAPON_NONE), v, 4);
    expect(ids().slice(6)).toEqual(['faca-golpe', 'faca-acerto']);
  });

  it('o golpe que mata no Gun Game: soa a arma que bateu, não a que a sim já pôs na mão', () => {
    const { v, me, bot, sound, ids, run } = setup();
    const i = entityIndex(me);
    v.weapon[i] = WEAPON_CODE.hammer;
    run(0.05);
    // No mesmo tick do golpe, o degrau novo troca a marreta pela próxima arma.
    v.weapon[i] = WEAPON_CODE.knife;
    sound.event(melee(me, bot, WEAPON_CODE.hammer), v, 1);
    expect(ids()).toEqual(['marreta-golpe', 'marreta-acerto']);
    // E o inverso: a facada que dá a marreta.
    run(0.05);
    v.weapon[i] = WEAPON_CODE.hammer;
    sound.event(melee(me, bot, WEAPON_CODE.knife), v, 2);
    expect(ids().slice(2)).toEqual(['faca-golpe', 'faca-acerto']);
  });

  it('o Bottle Rocket e o Gumdrop: o lançamento, o chiclete que gruda e as explosões de tamanhos diferentes', () => {
    const { v, me, sound, ids, played } = setup();
    sound.event(projectile(me, WEAPON_CODE.miniRocket, 'launch'), v, 1);
    sound.event(projectile(me, WEAPON_CODE.stickyLauncher, 'launch'), v, 1);
    sound.event(projectile(me, WEAPON_CODE.stickyLauncher, 'stick'), v, 1.5);
    expect(ids()).toEqual(['tiro-bottle-rocket', 'tiro-gumdrop', 'chiclete-gruda']);
    // O chiclete grudado avisa de onde está.
    expect(played[2]!.x).toBe(10);
    const boom = (weapon: number): SimEvent =>
      ({ type: 'explosion', tick: 0, weapon, owner: me, x: 10, y: 1, z: 20, radius: 3 }) as SimEvent;
    const rates: number[] = [];
    for (const [k, w] of [WEAPON_CODE.rocket, WEAPON_CODE.stickyLauncher, WEAPON_CODE.miniRocket].entries()) {
      played.length = 0;
      sound.event(boom(w), v, 3 + k);
      rates.push(played.find((p) => p.sound.startsWith('explosao'))!.rate);
    }
    expect(rates[1]).toBeGreaterThan(rates[0]!);
    expect(rates[2]).toBeGreaterThan(rates[1]!);
  });
});

describe('o calor (o Hair Dryer e o Blender)', () => {
  it('na sim de verdade: ferve quando trava e esfria quando volta, uma vez cada, sem o foley de pente', () => {
    for (const code of [WEAPON_CODE.beamSmg, WEAPON_CODE.minigun]) {
      const def = weaponDef(code)!;
      const { sim, v, me, sound, played, ids } = setup(10, true, false, def.id);
      const frames = createInputFrames();
      const events: SimEvent[] = [];
      const clip = (): number => v.slotClip[entityIndex(me) * (v.slotClip.length / v.capacity)]!;
      const step = (buttons: number): void => {
        frames[0]!.buttons = buttons;
        sim.step(frames);
        events.length = 0;
        sim.drainEvents(events);
        for (const ev of events) sound.event(ev, v, v.tick / 60);
      };
      const heat = (): string[] => ids().filter((id) => id.startsWith('calor-'));
      for (let t = 0; t < 1200 && heat().length === 0; t++) step(BUTTON.fire);
      expect(heat(), def.id).toEqual(['calor-estoura']);
      expect(clip(), def.id).toBe(0);
      expect(played.at(-1), def.id).toMatchObject({ sound: 'calor-estoura', priority: SOUND_RANK.own, x: undefined });
      let locked = 0;
      while (locked < 600 && heat().length === 1) {
        step(0);
        locked++;
      }
      expect(heat(), def.id).toEqual(['calor-estoura', 'calor-esfria']);
      expect(Math.abs(locked - def.reloadS * 60), def.id).toBeLessThanOrEqual(2);
      expect(clip(), def.id).toBe(def.clipSize);
      expect(ids().some((id) => id.startsWith('recarga-'))).toBe(false);
    }
  });

  it('o dos outros soa de onde eles estão; as de pente e a Big Brrt seguem no foley de sempre', () => {
    const { v, me, bot, sound, played, ids } = setup();
    sound.event(weaponEvent(bot, WEAPON_CODE.beamSmg, 'reloadStart'), v, 1);
    expect(played[0]).toMatchObject({ sound: 'calor-estoura', x: 10 });
    for (const [k, code] of [WEAPON_CODE.burstRifle, WEAPON_CODE.rifle, WEAPON_BIG_BRRT].entries()) {
      played.length = 0;
      sound.event(weaponEvent(me, code, 'reloadStart'), v, 2 + k);
      sound.event(weaponEvent(me, code, 'reloadEnd'), v, 2.5 + k);
      expect(ids(), String(code)).toEqual(['recarga-tira', 'recarga-poe']);
    }
    // Trocar para a de calor soa como trocar qualquer arma.
    played.length = 0;
    sound.event(weaponEvent(me, WEAPON_CODE.beamSmg, 'switch'), v, 9);
    expect(ids()).toEqual(['troca-arma']);
  });
});

describe('os laços (`hum`)', () => {
  it('o Hair Dryer: um laço só enquanto atira, sem amostra por tiro; o botão estala nas pontas e ele some sozinho', () => {
    const { v, me, sound, ids, run, loops, ctx } = setup();
    let tick = 0;
    run(0.5, (now) => {
      if (tick++ % 4 === 0) sound.event(shot(me, WEAPON_CODE.beamSmg, tick), v, now);
    });
    expect(loops()).toHaveLength(1);
    expect(ctx.sources.filter((s) => s.loop)).toHaveLength(1);
    expect(gainOf(loops()[0]!)).toBeCloseTo(MATCH_SOUNDS['secador-laco'].volume, 2);
    expect(loops()[0]!.playbackRate.value).toBeCloseTo(1, 2);
    expect(panOf(loops()[0]!)).toBe(0);
    expect(ids()).toEqual(['secador-botao']);
    run(1);
    expect(loops()).toHaveLength(0);
    expect(ids()).toEqual(['secador-botao', 'secador-botao']);
  });

  it('o Blender acelera, avisa que pegou, e desacelera: o tom sobe e desce', () => {
    const { v, me, sound, ids, run, loops } = setup();
    const rates: number[] = [];
    run(0.8, (now) => {
      sound.arsenal.hum(HUM.spin, v, me, 1, now);
      const l = loops()[0];
      if (l) rates.push(l.playbackRate.value);
    });
    expect(rates[0]).toBeLessThan(0.5);
    expect(rates.at(-1)).toBeCloseTo(1, 2);
    for (let i = 1; i < rates.length; i++) expect(rates[i]!).toBeGreaterThanOrEqual(rates[i - 1]! - 0.01);
    expect(ids()).toEqual(['giro-pega']);
    run(0.3);
    const falling = loops()[0]!.playbackRate.value;
    expect(falling).toBeLessThan(0.9);
    expect(ids()).toEqual(['giro-pega', 'giro-para']);
    // Apertou de novo antes de parar: segue de onde estava, no mesmo laço.
    run(0.1, (now) => sound.arsenal.hum(HUM.spin, v, me, 1, now));
    expect(loops()).toHaveLength(1);
    expect(loops()[0]!.playbackRate.value).toBeGreaterThan(falling - 0.1);
    run(1.5);
    expect(loops()).toHaveLength(0);
  });

  it('um toque curto no gatilho do Blender não chacoalha nem avisa', () => {
    const { v, me, sound, ids, run, loops } = setup();
    run(0.1, (now) => sound.arsenal.hum(HUM.spin, v, me, 1, now));
    run(1);
    expect(ids()).toEqual([]);
    expect(loops()).toHaveLength(0);
  });

  it('o Kettle: o apito sobe com a carga, avisa cheio uma vez e some logo depois do tiro', () => {
    const { v, me, sound, ids, run, loops } = setup();
    let c = 0;
    const rates: number[] = [];
    run(1, (now) => {
      sound.arsenal.hum(HUM.boil, v, me, (c = Math.min(1, c + DT / 0.7)), now);
      const l = loops()[0];
      if (l) rates.push(l.playbackRate.value);
    });
    expect(rates.at(-1)! / rates[0]!).toBeGreaterThan(1.6);
    expect(ids()).toEqual(['carga-cheia']);
    run(0.25);
    expect(loops()).toHaveLength(0);
  });

  it('o dos outros vem de onde eles estão, mais baixo longe e atrás de parede, e some quando morrem', () => {
    const vol = (dz: number, wall = false): { gain: number; s: ReturnType<typeof setup> } => {
      const s = setup(dz, wall);
      s.run(0.8, (now) => s.sound.arsenal.hum(HUM.jet, s.v, s.bot, 1, now));
      return { gain: s.loops()[0] ? gainOf(s.loops()[0]!) : 0, s };
    };
    const near = vol(4);
    expect(near.gain).toBeGreaterThan(vol(20).gain);
    expect(vol(20).gain).toBeGreaterThan(vol(20, true).gain * 1.5);
    // De lado: o laço vai junto.
    const i = entityIndex(near.s.bot);
    near.s.v.position[i * 3] = 14;
    near.s.v.position[i * 3 + 2] = 30;
    near.s.run(0.2, (now) => near.s.sound.arsenal.hum(HUM.jet, near.s.v, near.s.bot, 1, now));
    expect(Math.abs(panOf(near.s.loops()[0]!))).toBeGreaterThan(0.3);
    near.s.v.alive[i] = 0;
    near.s.run(0.2);
    expect(near.s.loops()).toHaveLength(0);
  });

  it('o Comeback faz vupt-vupt enquanto voa e para ao voltar', () => {
    const { v, bot, sound, ids, run, loops } = setup();
    const p = v.projectiles;
    fly(v, 2, 10, 20, bot);
    sound.event(projectile(bot, WEAPON_CODE.boomerang, 'launch', 2), v, 0);
    expect(ids()).toEqual(['bumerangue-lanca']);
    run(0.3);
    expect(loops()).toHaveLength(1);
    p.alive[2] = 0;
    run(0.2);
    expect(loops()).toHaveLength(0);
  });

  it('muitos ao mesmo tempo: no máximo 6 laços, e o seu nunca fica de fora', () => {
    const s = setup();
    for (let k = 0; k < 8; k++) fly(s.v, k, 10, 20 - k, s.bot);
    s.run(0.3);
    expect(s.loops()).toHaveLength(6);
    s.run(0.4, (now) => s.sound.arsenal.hum(HUM.jet, s.v, s.me, 1, now));
    expect(s.loops().length).toBeLessThanOrEqual(6);
    const jet = s.loops().filter((l) => gainOf(l) > 0.45 && panOf(l) === 0 && l.playbackRate.value === 1);
    expect(jet.length).toBeGreaterThan(0);
  });

  it('na câmera lenta (0,25x) o jato segue contínuo: um estalo no começo e um no fim', () => {
    const { v, me, sound, ids, run, loops } = setup();
    // O secador atira a cada 4 ticks: a 0,25x, um tiro a cada 0,27 s de verdade.
    let last = v.tick;
    const fire = (now: number): void => {
      if (v.tick - last < 4) return;
      last = v.tick;
      sound.event(shot(me, WEAPON_CODE.beamSmg, v.tick), v, now);
    };
    run(3, fire, 0.25);
    expect(ids()).toEqual(['secador-botao']);
    expect(loops()).toHaveLength(1);
    run(1.5, undefined, 0.25);
    expect(ids()).toEqual(['secador-botao', 'secador-botao']);
    expect(loops()).toHaveLength(0);
  });

  it('a sim parada (o host caiu) não segura o laço para sempre', () => {
    const { v, me, sound, run, loops } = setup();
    run(0.3, (now) => sound.arsenal.hum(HUM.jet, v, me, 1, now));
    expect(loops()).toHaveLength(1);
    run(1.5, undefined, 0);
    expect(loops()).toHaveLength(0);
  });

  it('sem `frame` (a aba trocada), quem para o laço é o `arsenal.silence()`, e ele não volta sozinho', () => {
    const { v, bot, sound, run, loops, ctx } = setup();
    const spin = (now: number): void => sound.arsenal.hum(HUM.spin, v, bot, 1, now);
    run(0.5, spin);
    // Os eventos podem seguir chegando sem frame: não começam laço nenhum.
    ctx.currentTime += 5;
    expect(loops()).toHaveLength(1);
    sound.arsenal.silence();
    sound.arsenal.silence();
    expect(loops()).toHaveLength(0);
    for (let k = 0; k < 10; k++) spin(6 + k);
    expect(loops()).toHaveLength(0);
  });

  it('o indicador visual marca o secador dos outros, no máximo 4 vezes por segundo por bobo; o seu, não', () => {
    const marks = (mine: boolean): number => {
      const s = setup(8);
      const angles = new Float32Array(16);
      const alphas = new Float32Array(16);
      s.run(0.5, (now) => {
        if (s.v.tick % 4 === 0) s.sound.event(shot(mine ? s.me : s.bot, WEAPON_CODE.beamSmg, s.v.tick, 22), s.v, now);
      });
      return s.sound.fillIndicator(0, angles, alphas);
    };
    expect(marks(true)).toBe(0);
    expect(marks(false)).toBeGreaterThanOrEqual(2);
    expect(marks(false)).toBeLessThanOrEqual(3);
  });

  it('no sofá com 2: cada laço soa para o ouvinte mais perto, e o de qualquer um dos dois, na cabeça', () => {
    const s = setup(20, false, true);
    s.sound.setListenerCount(2);
    s.sound.setListener(1, 10, 2, 10, Math.PI);
    s.run(0.5, (now) => {
      s.sound.arsenal.hum(HUM.jet, s.v, s.me, 1, now);
      s.sound.arsenal.hum(HUM.spin, s.v, s.bot, 1, now);
    });
    expect(s.loops()).toHaveLength(2);
    for (const l of s.loops()) expect(panOf(l)).toBe(0);
    expect(gainOf(s.loops()[0]!)).toBeCloseTo(MATCH_SOUNDS['secador-laco'].volume, 2);
    expect(gainOf(s.loops()[1]!)).toBeCloseTo(MATCH_SOUNDS['liquidificador-laco'].volume, 2);
    // Um bumerangue ao lado do P2, longe do P1: vale o ouvido do P2.
    const gainAt = (second: boolean): number => {
      const t = setup(20, false, second);
      if (second) {
        t.sound.setListenerCount(2);
        t.sound.setListener(1, 10, 2, 10, Math.PI);
      }
      fly(t.v, 0, 10, 13, 0);
      t.run(0.3);
      return gainOf(t.loops()[0]!);
    };
    expect(gainAt(true)).toBeGreaterThan(gainAt(false) * 1.5);
  });

  it('o mono ligado com o laço tocando leva o lado para o meio', () => {
    const s = setup(4);
    const i = entityIndex(s.bot);
    s.v.position[i * 3] = 14;
    s.v.position[i * 3 + 2] = 30;
    const jet = (now: number): void => s.sound.arsenal.hum(HUM.jet, s.v, s.bot, 1, now);
    s.run(0.3, jet);
    expect(Math.abs(panOf(s.loops()[0]!))).toBeGreaterThan(0.3);
    s.mixer.setMono(true);
    s.run(0.1, jet);
    expect(panOf(s.loops()[0]!)).toBe(0);
    expect(s.loops()).toHaveLength(1);
  });

  it('a pausa e o fim cortam os laços; voltar a chamar recomeça', () => {
    const { v, me, sound, run, loops } = setup();
    run(0.3, (now) => sound.arsenal.hum(HUM.spin, v, me, 1, now));
    sound.silence();
    expect(loops()).toHaveLength(0);
    run(0.3, (now) => sound.arsenal.hum(HUM.spin, v, me, 1, now));
    expect(loops()).toHaveLength(1);
    sound.dispose();
    expect(loops()).toHaveLength(0);
  });
});

describe('os projéteis que levam som (o bumerangue e o chiclete)', () => {
  it('os inaudíveis não ocupam vaga, e quem chega perto depois entra', () => {
    const s = setup();
    for (let k = 0; k < 6; k++) fly(s.v, k, 10, 118 - k, s.bot);
    fly(s.v, 6, 10, 24, s.bot);
    s.run(0.3);
    expect(s.loops()).toHaveLength(1);
    s.v.projectiles.position[2] = 26;
    s.run(0.3);
    expect(s.loops()).toHaveLength(2);
  });

  it('o seu bumerangue tem vaga garantida, mas soa de onde ele está', () => {
    const s = setup();
    for (let k = 0; k < 6; k++) fly(s.v, k, 10, 28, s.bot);
    s.run(0.3);
    expect(s.loops()).toHaveLength(6);
    // O seu, longe e para o lado: mais fraco que todos, e mesmo assim entra.
    fly(s.v, 6, 22, 24, s.me);
    s.run(0.4);
    const mine = s.loops().filter((l) => panOf(l) > 0.3);
    expect(mine).toHaveLength(1);
    expect(gainOf(mine[0]!)).toBeLessThan(MATCH_SOUNDS['bumerangue-laco'].volume);
  });

  it('dois quase iguais com as vagas cheias não ficam se revezando', () => {
    const s = setup();
    for (let k = 0; k < 7; k++) fly(s.v, k, 10, 20 - k * 0.1, s.bot);
    s.run(0.3);
    const before = s.ctx.sources.length;
    s.run(2, () => {
      s.v.projectiles.position[2] = s.v.projectiles.position[2]! === 20 ? 19 : 20;
    });
    expect(s.ctx.sources).toHaveLength(before);
  });

  it('o apito do Gumdrop anda com o chiclete grudado no bobo e acaba quando ele explode', () => {
    const { v, bot, sound, ids, run, ctx } = setup();
    fly(v, 3, 10, 26, bot, WEAPON_CODE.stickyLauncher);
    sound.event(projectile(bot, WEAPON_CODE.stickyLauncher, 'stick', 3), v, 0);
    run(0.1);
    // Fora das 24 vozes, do começo e uma vez só.
    expect(ids()).toEqual([]);
    const beep = ctx.sources.at(-1)!;
    expect(beep).toMatchObject({ loop: false, startOffset: 0, stopped: false });
    expect(panOf(beep)).toBeCloseTo(0, 1);
    const near = gainOf(beep);
    v.projectiles.position.set([24, 1.5, 24], 9);
    run(0.2);
    expect(panOf(beep)).toBeGreaterThan(0.3);
    expect(gainOf(beep)).toBeLessThan(near);
    v.projectiles.alive[3] = 0;
    run(0.05);
    expect(beep.stopped).toBe(true);
    // O índice reaproveitado por um foguete não ganha apito.
    const n = ctx.sources.length;
    fly(v, 3, 10, 26, bot, WEAPON_CODE.rocket);
    run(0.2);
    expect(ctx.sources).toHaveLength(n);
  });

  it('a pausa cala os chicletes', () => {
    const { v, bot, sound, run, ctx } = setup();
    fly(v, 0, 10, 26, bot, WEAPON_CODE.stickyLauncher);
    sound.event(projectile(bot, WEAPON_CODE.stickyLauncher, 'stick', 0), v, 0);
    run(0.1);
    sound.arsenal.silence();
    expect(ctx.sources.at(-1)!.stopped).toBe(true);
  });
});

describe('os sons de estado (`state`)', () => {
  it('os nove têm nome fixo no banco e tocam: na cabeça os seus, no lugar os dos outros', () => {
    const names = Object.keys(ARSENAL_STATE) as ArsenalState[];
    expect(names).toHaveLength(9);
    for (const n of names) {
      const mine = setup(6);
      mine.sound.arsenal.state(n, mine.v, mine.me, 1);
      expect(mine.played, n).toHaveLength(1);
      expect(mine.played[0], n).toMatchObject({ sound: ARSENAL_STATE[n], x: undefined });
      const other = setup(6);
      other.sound.arsenal.state(n, other.v, other.bot, 1);
      expect(other.played[0], n).toMatchObject({ sound: ARSENAL_STATE[n], x: 10 });
      const point = setup(6);
      point.sound.arsenal.state(n, point.v, point.me, 1, 12, 1, 28);
      expect(point.played[0], n).toMatchObject({ sound: ARSENAL_STATE[n], x: 12 });
    }
  });

  it('quem morreu ou não existe não quebra nada', () => {
    const { v, bot, sound, played, run } = setup();
    v.alive[entityIndex(bot)] = 0;
    sound.arsenal.state('overheat', v, bot, 1);
    sound.arsenal.state('overheat', v, NULL_ENTITY, 1);
    sound.arsenal.hum(HUM.jet, v, NULL_ENTITY, 1, 1);
    run(0.1);
    expect(played).toHaveLength(0);
  });
});

describe('o Gun Game na partida', () => {
  it('`gunGame` toca na cabeça e o líder espera a vez dentro do `frame`', () => {
    const { sound, ids, played, run } = setup();
    sound.gunGame.level(0, 1, 15, true, 0);
    sound.gunGame.leader(true, 0);
    run(0.2);
    expect(ids()).toEqual(['gungame-sobe']);
    run(0.6);
    expect(ids()).toEqual(['gungame-sobe', 'gungame-lider']);
    expect(played.every((p) => p.x === undefined)).toBe(true);
  });

  it('cair de nível soa inteiro mesmo com o mundo abafado pela sua morte (por fora do "duck")', () => {
    const { sound, played, run } = setup();
    sound.gunGame.level(5, 4, 15, true, 1);
    sound.gunGame.level(0, 1, 15, true, 2);
    sound.gunGame.level(13, 14, 15, false, 3);
    run(0.1);
    sound.gunGame.level(13, 14, 15, true, 4);
    sound.gunGame.leader(false, 6);
    run(7);
    expect(new Set(played.map((p) => p.sound)).size).toBe(5);
    expect(played.every((p) => p.noDuck)).toBe(true);
  });
});
