// M14 (frente S): a voz das 16 armas novas na partida. O `sound.ts` entrega a este módulo os eventos que são delas; o que
// é estado da sim e não evento (a carga, o giro, o bumerangue de volta à mão) o `frame` lê da view (`watch`, frente C).
//
// Dois tipos de som: os de uma vez só (`state`, os tiros) e os laços (`hum`), que não têm começo nem fim: quem chama
// diz a cada tick "ainda está soprando, com esta força", e o laço acelera, segue o bobo e, quando param de chamar (soltou
// o gatilho, morreu, trocou de arma, caiu a conexão), desacelera sozinho.
import { createLoopVoices, MAX_LOOPS, type Mixer } from '@boboforces/audio';
import {
  ENTITY_FLAG,
  entityGeneration,
  entityIndex,
  type HitEvent,
  makeEntityId,
  NULL_ENTITY,
  PUSH,
  type EntityId,
  type ProjectileEvent,
  type RicochetEvent,
  type ShotEvent,
  type SimView,
  WEAPON_CODE,
  type WeaponEvent,
  WEAPON_M14_FIRST,
  WEAPONS_M14,
  weaponDef,
} from '@boboforces/sim';
import type { Disposable } from '@boboforces/shared';
import { SOUND_RANK } from '../sound-bank.ts';
import { MATCH_SOUNDS, type MatchSoundId } from './sound-bank-m14.ts';
import { shotPitch } from './sound-feel.ts';

/** Os laços: o jato do secador, o motor do liquidificador, a chaleira no fogo e o bumerangue no ar. */
export const HUM = { jet: 0, spin: 1, boil: 2, flight: 3 } as const;
export type Hum = (typeof HUM)[keyof typeof HUM];

interface HumDef {
  readonly sound: MatchSoundId;
  /** Sem ninguém chamar por estes ticks da sim, o laço começa a parar (em ticks: a câmera lenta estica o gatilho). */
  readonly holdTicks: number;
  /** Quanto leva para ir de parado a cheio, e de cheio a parado (s). */
  readonly upS: number;
  readonly downS: number;
  /** A velocidade do laço (o tom) e o volume, parado e cheio. */
  readonly rate: readonly [number, number];
  readonly gain: readonly [number, number];
  /** Toca ao começar, ao chegar cheio e ao começar a parar. */
  readonly start?: MatchSoundId;
  readonly full?: MatchSoundId;
  readonly end?: MatchSoundId;
}

/** Os números dos laços (revisáveis), no índice do `HUM`. */
export const HUMS: readonly HumDef[] = [
  // O secador pega rápido e desce assoviando; o botão estala nas duas pontas.
  {
    sound: 'secador-laco',
    holdTicks: 8,
    upS: 0.16,
    downS: 0.3,
    rate: [0.5, 1],
    gain: [0.35, 1],
    start: 'secador-botao',
    end: 'secador-botao',
  },
  // O liquidificador leva o meio segundo da arma para pegar e desacelera mais devagar.
  {
    sound: 'liquidificador-laco',
    holdTicks: 8,
    upS: 0.5,
    downS: 0.7,
    rate: [0.35, 1],
    gain: [0.3, 1],
    full: 'giro-pega',
    end: 'giro-para',
  },
  // A chaleira: o tom é a carga (de 1.020 a 2.040 Hz); solta de uma vez no tiro.
  {
    sound: 'chaleira-laco',
    holdTicks: 5,
    upS: 0.05,
    downS: 0.06,
    rate: [0.6, 1.2],
    gain: [0.25, 1],
    full: 'carga-cheia',
  },
  { sound: 'bumerangue-laco', holdTicks: 3, upS: 0.05, downS: 0.05, rate: [1, 1], gain: [0.5, 1] },
];

/** Os sons de estado, de uma vez só, com o nome que a cena usa. */
export const ARSENAL_STATE = {
  /** Superaqueceu (travou) e voltou a funcionar. */
  overheat: 'calor-estoura',
  cooled: 'calor-esfria',
  /** Carga cheia; o giro pegou; o giro parando. O `hum` já toca os três sozinho: só para quem não usa o laço. */
  charged: 'carga-cheia',
  spinUp: 'giro-pega',
  spinDown: 'giro-para',
  /** O chiclete grudou (no bloco ou no bobo): o "chlep" e o apito que acelera até a explosão, 1,1 s depois. */
  stuck: 'chiclete-gruda',
  /** O bumerangue voltou para a mão. */
  caught: 'bumerangue-volta',
  /** A bala da Pinball quicou. */
  bounce: 'quique-plim',
  /** Alguém levou o empurrão (a entidade é quem voou). */
  push: 'empurrao',
} as const satisfies Readonly<Record<string, MatchSoundId>>;
export type ArsenalState = keyof typeof ARSENAL_STATE;

/** Os sons que só interessam a quem está perto (m); os outros vão até o alcance de sempre. */
const STATE_RANGE_M: Partial<Record<ArsenalState, number>> = {
  overheat: 25,
  cooled: 12,
  charged: 20,
  spinUp: 25,
  spinDown: 25,
};

/** O tiro de cada arma: [perto, longe]. O secador não está aqui (é um laço); as de corpo a corpo, em `meleeSounds`. */
const SHOTS: Readonly<Record<number, readonly [MatchSoundId, MatchSoundId]>> = {
  [WEAPON_CODE.burstRifle]: ['tiro-hiccup', 'tiro-hiccup-longe'],
  [WEAPON_CODE.heavyRifle]: ['tiro-woodpecker', 'tiro-woodpecker-longe'],
  [WEAPON_CODE.ricochetRifle]: ['tiro-pinball', 'tiro-pinball-longe'],
  [WEAPON_CODE.rapidSmg]: ['tiro-popcorn', 'tiro-popcorn-longe'],
  [WEAPON_CODE.drumSmg]: ['tiro-sewing', 'tiro-sewing-longe'],
  [WEAPON_CODE.autoPistol]: ['tiro-chatterbox', 'tiro-chatterbox-longe'],
  [WEAPON_CODE.pocketShotgun]: ['tiro-popper', 'tiro-popper-longe'],
  [WEAPON_CODE.doubleShotgun]: ['tiro-toaster', 'tiro-toaster-longe'],
  [WEAPON_CODE.airCannon]: ['tiro-sneeze', 'tiro-sneeze-longe'],
  [WEAPON_CODE.chargeSniper]: ['tiro-kettle', 'tiro-kettle-longe'],
  [WEAPON_CODE.minigun]: ['tiro-blender', 'tiro-blender-longe'],
  [WEAPON_CODE.miniRocket]: ['tiro-bottle-rocket', 'tiro-bottle-rocket-longe'],
  [WEAPON_CODE.stickyLauncher]: ['tiro-gumdrop', 'tiro-gumdrop-longe'],
};

/** O tiro (hitscan ou projétil) da arma nova `weapon`, ou `null`. */
export const arsenalShot = (weapon: number): readonly [MatchSoundId, MatchSoundId] | null => SHOTS[weapon] ?? null;

/** É uma arma do M14? */
export const isM14 = (weapon: number): boolean =>
  weapon >= WEAPON_M14_FIRST && weapon < WEAPON_M14_FIRST + WEAPONS_M14.length;

/** O jato e o espirro são ar: não zunem no ouvido de quem escapou. */
export const whizzes = (weapon: number): boolean => weapon !== WEAPON_CODE.beamSmg && weapon !== WEAPON_CODE.airCannon;

/** O golpe e o acerto do corpo a corpo com `weapon` na mão (a faca, se não for das novas). */
export function meleeSounds(weapon: number): readonly [MatchSoundId, MatchSoundId] {
  return weapon === WEAPON_CODE.hammer ? HAMMER : weapon === WEAPON_CODE.boomerang ? BOOMERANG : KNIFE;
}
const KNIFE = ['faca-golpe', 'faca-acerto'] as const;
const HAMMER = ['marreta-golpe', 'marreta-acerto'] as const;
const BOOMERANG = ['bumerangue-lanca', 'virote-crava'] as const;

/** A explosão das duas que explodem: o tom e o volume do estrondo de sempre (o foguetinho é menor e mais agudo). */
export const blastPitch = (weapon: number): number =>
  weapon === WEAPON_CODE.miniRocket ? 1.4 : weapon === WEAPON_CODE.stickyLauncher ? 1.12 : 1;
export const blastGain = (weapon: number): number =>
  weapon === WEAPON_CODE.miniRocket ? 0.7 : weapon === WEAPON_CODE.stickyLauncher ? 0.9 : 1;

/** As três notas do soluço (o "hic-HIC-HUP" da rajada: uma terça e uma quinta acima). */
export const HICCUP_NOTES = [1, 1.19, 1.5] as const;
/** Dois tiros mais juntos que isto (ticks) são da mesma rajada (na rajada são 4; entre rajadas, 17). */
const BURST_GAP_TICKS = 7;
/** O quanto o tom varia de um tiro para o outro, em vezes o de sempre (±4%): cada grão de pipoca é um. */
const WILD: Readonly<Record<number, number>> = {
  [WEAPON_CODE.burstRifle]: 0.4,
  [WEAPON_CODE.rapidSmg]: 3.5,
  [WEAPON_CODE.autoPistol]: 1.6,
  [WEAPON_CODE.minigun]: 2.2,
  [WEAPON_CODE.drumSmg]: 0.4,
};
/** O segundo quique da mesma bala toca depois (ticks) e mais agudo: "pli-PLIM". */
const BOUNCE_GAP_TICKS = 4;
const BOUNCE_STEP = 1.335;

/** A sim parada (o host caiu, o dono congelou o tempo) não segura o laço para sempre: no máximo isto sem chamada (s). */
const MAX_HOLD_S = 0.8;
/** Com as vagas cheias, um laço dos outros só toma a de outro sendo isto mais forte (senão os dois se revezariam). */
const STEAL_GAIN = 1.25;
/** O jato contínuo marca o indicador visual de som de cada bobo no máximo a cada tantos ticks (0,25 s). */
const MARK_TICKS = 15;
/** O mesmo voo empurra uma vez só: os outros chumbos e o baque (até 0,6 s depois) não repetem o som (ticks). */
const PUSH_GAP_TICKS = 40;
/** De quantos em quantos frames cada laço olha se há parede no meio. */
const WALL_EVERY = 8;

/** O que o módulo usa da mixagem da partida (`scene/sound.ts`). */
export interface ArsenalSoundPort {
  readonly mixer: Mixer;
  /** Na cabeça, como a própria arma (sem cooldown). */
  own(id: MatchSoundId, nowS: number, volume: number, rate: number): void;
  /** No mundo; `far` é a amostra de longe (e o alcance de tiro), ou `null`. `rangeM` 0 = o alcance de sempre. */
  at(
    v: SimView,
    id: MatchSoundId,
    far: MatchSoundId | null,
    x: number,
    y: number,
    z: number,
    nowS: number,
    rank: number,
    volume: number,
    rate: number,
    rangeM: number,
  ): void;
  /** Prioridade pelo parentesco (`SOUND_RANK`; `own` = joga nesta tela). */
  rankOf(v: SimView, entity: EntityId): number;
  /** O volume da própria arma no sofá cheio. */
  ownGain(): number;
  /** Volume (distância) e lado de um ponto do mundo para o ouvinte mais perto. */
  place(x: number, y: number, z: number, out: { gain: number; pan: number }): void;
  /** Marca o ponto no indicador visual de som da vista que o ouve. */
  mark(x: number, y: number, z: number): void;
  /** Há parede entre o ouvinte mais perto e o ponto? */
  walled(v: SimView, x: number, y: number, z: number): boolean;
  /** Altura das mãos acima dos pés (m). */
  readonly handsM: number;
}

export interface ArsenalSound extends Disposable {
  /**
   * Mantém o laço `hum` do bobo `entity` com a força `level` (0..1: o giro, a carga; o jato é sempre 1). Chame a cada
   * tick ou frame enquanto durar; parar de chamar é o fim. O som acelera e desacelera sozinho e segue o bobo.
   */
  hum(hum: Hum, v: SimView, entity: EntityId, level: number, nowS: number): void;
  /** Um som de estado (`ARSENAL_STATE`) no bobo `entity`, ou no ponto (x, y, z) quando vier. */
  state(state: ArsenalState, v: SimView, entity: EntityId, nowS: number, x?: number, y?: number, z?: number): void;
  // --- O `sound.ts` chama daqui para baixo ---
  /** Um tiro (o primeiro chumbo dele) de arma nova: devolve o tom, e mantém o laço de quem tem. */
  shot(ev: ShotEvent, v: SimView, nowS: number): number;
  /** O quique da bala: `true` = era da Pinball e já tocou. */
  ricochet(ev: RicochetEvent, v: SimView, nowS: number): boolean;
  /** Projétil de arma nova (lançou, quicou, grudou): `true` = já tocou. */
  projectile(ev: ProjectileEvent, v: SimView, nowS: number): boolean;
  /** Um acerto: o empurrão do canhão de ar e da marreta, em quem voou. */
  hit(ev: HitEvent, v: SimView, nowS: number): void;
  /** A trava e a volta de uma arma de calor nova (`overheat`, `cooled`): `true` = já tocou, no lugar da recarga. */
  weapon(ev: WeaponEvent, v: SimView, nowS: number): boolean;
  frame(v: SimView, dt: number, nowS: number): void;
  /** Corta os laços (pausa, troca de cena). */
  silence(): void;
}

export function createArsenalSound(port: ArsenalSoundPort): ArsenalSound {
  const loops = createLoopVoices(port.mixer);
  // Os chicletes grudados apitando, em vagas à parte (o perigo não disputa com os motores): o índice do projétil.
  const beeps = createLoopVoices(port.mixer);
  const beepOf = new Int32Array(MAX_LOOPS).fill(-1);
  const beepWall = new Uint8Array(MAX_LOOPS);
  // Os laços vivos, um por vaga: qual, de quem (a entidade ou o índice do projétil, -1 = vaga livre), a última vez que
  // pediram, a força pedida e a de agora, e o que já tocou.
  const kind = new Uint8Array(MAX_LOOPS);
  const key = new Float64Array(MAX_LOOPS).fill(-1);
  const lastS = new Float64Array(MAX_LOOPS);
  const lastTick = new Int32Array(MAX_LOOPS);
  const want = new Float32Array(MAX_LOOPS);
  const now01 = new Float32Array(MAX_LOOPS);
  const own = new Uint8Array(MAX_LOOPS);
  const loud = new Float32Array(MAX_LOOPS);
  const wall = new Uint8Array(MAX_LOOPS);
  const flags = new Uint8Array(MAX_LOOPS); // 1 = já tocou o "cheio"; 2 = parando
  let turn = 0;
  const spot = { x: 0, y: 0, z: 0 };
  const placed = { gain: 0, pan: 0 };
  // De cada bobo: a rajada (o tick do último tiro e a nota) e a última marca no indicador visual.
  let burstTick = new Int32Array(0);
  let burstNote = new Uint8Array(0);
  let markTick = new Int32Array(0);
  // O que o `watch` viu no último frame (o giro e se o bumerangue estava fora) e o tick do último empurrão de cada um.
  let spinSeen = new Float32Array(0);
  let awaySeen = new Uint8Array(0);
  let pushTick = new Int32Array(0);
  const ensure = (capacity: number): void => {
    if (burstTick.length >= capacity) return;
    burstTick = new Int32Array(capacity).fill(-1000);
    burstNote = new Uint8Array(capacity);
    markTick = new Int32Array(capacity).fill(-1000);
    spinSeen = new Float32Array(capacity);
    awaySeen = new Uint8Array(capacity);
    pushTick = new Int32Array(capacity).fill(-1000);
  };
  // Os segundos quiques esperando a vez (o tick em que tocam; -1 = livre).
  const bounceDue = new Int32Array(8).fill(-1);
  const bounceAt = new Float64Array(8 * 3);
  const bounceBy = new Float64Array(8);
  const bounceNth = new Uint8Array(8);
  let bounceTick = -1;
  let bounceShooter = -1;
  let bounceN = 0;

  /** O projétil `id` ainda vive e é da arma `weapon` (a vaga dele pode já ser de outro)? O ponto vai para `spot`. */
  const locateShot = (v: SimView, id: number, weapon: number): boolean => {
    const p = v.projectiles;
    if (id >= p.count || p.alive[id] !== 1 || p.weapon[id] !== weapon) return false;
    spot.x = p.position[id * 3]!;
    spot.y = p.position[id * 3 + 1]!;
    spot.z = p.position[id * 3 + 2]!;
    return true;
  };

  /** Onde está o dono do laço (em `spot`): as mãos do bobo ou o bumerangue; `false` se morreu ou sumiu. */
  const locate = (v: SimView, k: Hum, id: number): boolean => {
    if (k === HUM.flight) return locateShot(v, id, WEAPON_CODE.boomerang);
    const i = entityIndex(id as EntityId);
    if (id === NULL_ENTITY || i >= v.count || v.generation[i] !== entityGeneration(id as EntityId)) return false;
    if (v.alive[i] !== 1 || v.flags[i]! & ENTITY_FLAG.dead) return false;
    spot.x = v.position[i * 3]!;
    spot.y = v.position[i * 3 + 1]! + port.handsM;
    spot.z = v.position[i * 3 + 2]!;
    return true;
  };

  /** Um som de uma vez só no dono do laço da vaga `s`. */
  const accent = (v: SimView, s: number, id: MatchSoundId | undefined, nowS: number, rate: number): void => {
    if (id === undefined) return;
    if (own[s] === 1) port.own(id, nowS, port.ownGain(), rate);
    else if (locate(v, kind[s] as Hum, key[s]!))
      port.at(v, id, null, spot.x, spot.y, spot.z, nowS, MATCH_SOUNDS[id].priority, 1, rate, 20);
  };

  const free = (s: number, fadeS: number): void => {
    loops.stop(s, fadeS);
    key[s] = -1;
  };

  const keep = (k: Hum, v: SimView, id: number, mine: boolean, level: number, nowS: number): void => {
    let slot = -1;
    let empty = -1;
    let weakest = -1;
    for (let s = 0; s < MAX_LOOPS; s++) {
      if (key[s] === id && kind[s] === k) slot = s;
      else if (key[s]! < 0) {
        if (empty < 0) empty = s;
      } else if (own[s] === 0 && (weakest < 0 || loud[s]! < loud[weakest]!)) weakest = s;
    }
    if (slot < 0) {
      if (!locate(v, k, id)) return;
      // O seu soa na cabeça; o seu bumerangue tem a vaga garantida, mas soa de onde ele está.
      const head = mine && k !== HUM.flight;
      if (!head) port.place(spot.x, spot.y, spot.z, placed);
      const gain = head ? 1 : placed.gain;
      if (gain <= 0) return;
      slot = empty;
      if (slot < 0) {
        // Todas ocupadas: cede a mais fraca dos outros, se esta for bem mais forte (a sua sempre toma).
        if (weakest < 0 || (!mine && gain < loud[weakest]! * STEAL_GAIN)) return;
        slot = weakest;
        free(slot, 0.03);
      }
      kind[slot] = k;
      key[slot] = id;
      own[slot] = mine ? 1 : 0;
      loud[slot] = gain;
      now01[slot] = 0;
      flags[slot] = 0;
      wall[slot] = !head && port.walled(v, spot.x, spot.y, spot.z) ? 1 : 0;
      accent(v, slot, HUMS[k]!.start, nowS, 1);
    } else if (flags[slot]! & 2) {
      // Voltou a apertar antes de parar: acelera de onde estava.
      flags[slot] = 0;
      accent(v, slot, HUMS[k]!.start, nowS, 1);
    }
    lastS[slot] = nowS;
    lastTick[slot] = v.tick;
    want[slot] = level < 0 ? 0 : level > 1 ? 1 : level;
  };

  const hums = (v: SimView, dt: number, nowS: number): void => {
    turn = (turn + 1) % WALL_EVERY;
    for (let s = 0; s < MAX_LOOPS; s++) {
      if (key[s]! < 0) continue;
      const def = HUMS[kind[s]!]!;
      const there = locate(v, kind[s] as Hum, key[s]!);
      if (!there) {
        free(s, 0.08);
        continue;
      }
      const x = spot.x;
      const y = spot.y;
      const z = spot.z;
      const held = v.tick - lastTick[s]! <= def.holdTicks && nowS - lastS[s]! <= MAX_HOLD_S;
      if (!held && (flags[s]! & 2) === 0) {
        // O fim só fala se o laço chegou a pegar (o toque curto no gatilho do liquidificador não chacoalha).
        if (now01[s]! > 0.6) accent(v, s, def.end, nowS, 0.8);
        flags[s] = 2;
      }
      const target = held ? want[s]! : 0;
      const u = now01[s]!;
      now01[s] = target > u ? Math.min(target, u + dt / def.upS) : Math.max(target, u - dt / def.downS);
      if (!held && now01[s] === 0) {
        free(s, 0.05);
        continue;
      }
      if (held && now01[s]! >= 0.98 && (flags[s]! & 1) === 0) {
        flags[s] = flags[s]! | 1;
        accent(v, s, def.full, nowS, 1);
      } else if (now01[s]! < 0.8) flags[s] = flags[s]! & ~1;
      let gain = def.gain[0] + (def.gain[1] - def.gain[0]) * now01[s]!;
      let pan = 0;
      if (own[s] === 1 && kind[s] !== HUM.flight) gain *= port.ownGain();
      else {
        port.place(x, y, z, placed);
        pan = placed.pan;
        loud[s] = placed.gain;
        if (turn === s) wall[s] = port.walled(v, x, y, z) ? 1 : 0;
        gain *= placed.gain * (wall[s] === 1 ? 0.5 : 1);
      }
      const rate = def.rate[0] + (def.rate[1] - def.rate[0]) * now01[s]!;
      loops.play(s, def.sound, MATCH_SOUNDS[def.sound].volume * gain, pan, rate);
    }
  };

  /** O apito do chiclete `index` passa a andar com ele. `false`: sem vaga, ou o projétil não fica no pool grudado. */
  const follow = (v: SimView, index: number): boolean => {
    const s = beepOf.indexOf(-1);
    if (s < 0 || !locateShot(v, index, WEAPON_CODE.stickyLauncher) || beepOf.includes(index)) return false;
    beepOf[s] = index;
    beepWall[s] = port.walled(v, spot.x, spot.y, spot.z) ? 1 : 0;
    return true;
  };
  const beepsFrame = (v: SimView): void => {
    for (let s = 0; s < MAX_LOOPS; s++) {
      if (beepOf[s]! < 0) continue;
      if (!locateShot(v, beepOf[s]!, WEAPON_CODE.stickyLauncher)) {
        beepOf[s] = -1;
        beeps.stop(s, 0.02);
        continue;
      }
      port.place(spot.x, spot.y, spot.z, placed);
      if (turn === s) beepWall[s] = port.walled(v, spot.x, spot.y, spot.z) ? 1 : 0;
      const gain = MATCH_SOUNDS['chiclete-gruda'].volume * placed.gain * (beepWall[s] === 1 ? 0.5 : 1);
      beeps.play(s, 'chiclete-gruda', gain, placed.pan, 1, true);
    }
  };

  const bounce = (v: SimView, by: number, nth: number, x: number, y: number, z: number, nowS: number): void => {
    const rank = port.rankOf(v, by as EntityId);
    const vary = 1 + (shotPitch(v.tick, by) - 1) * 0.5;
    port.at(v, 'quique-plim', null, x, y, z, nowS, rank, 1, BOUNCE_STEP ** nth * vary, 0);
  };

  const state: ArsenalSound['state'] = (name, v, entity, nowS, x, y, z) => {
    const id = ARSENAL_STATE[name];
    const rank = port.rankOf(v, entity);
    if (rank === SOUND_RANK.own && x === undefined) {
      port.own(id, nowS, port.ownGain(), 1);
      return;
    }
    if (x === undefined) {
      if (!locate(v, HUM.jet, entity)) return;
      x = spot.x;
      y = spot.y;
      z = spot.z;
    }
    // O apito do chiclete avisa de perigo: vale a prioridade dele, de quem quer que seja.
    const priority = Math.max(rank, MATCH_SOUNDS[id].priority === SOUND_RANK.hurt ? SOUND_RANK.hurt : 0);
    port.at(v, id, null, x, y ?? 0, z ?? 0, nowS, priority, 1, 1, STATE_RANGE_M[name] ?? 0);
  };

  const hum: ArsenalSound['hum'] = (k, v, entity, level, nowS) => {
    keep(k, v, entity, port.rankOf(v, entity) === SOUND_RANK.own, level, nowS);
  };

  /** O que cada bobo faz com a arma na mão, da view: a chaleira fervendo, os canos girando, o bumerangue que voltou. */
  const watch = (v: SimView, nowS: number): void => {
    ensure(v.capacity);
    for (let i = 0; i < v.count; i++) {
      if (v.alive[i] !== 1 || (v.flags[i]! & ENTITY_FLAG.dead) !== 0) {
        spinSeen[i] = 0;
        awaySeen[i] = 0;
        continue;
      }
      const charge = v.charge[i]!;
      const spin = v.spin[i]!;
      const away = v.weaponAway[i]!;
      const id = charge > 0 || spin > 0 || away !== awaySeen[i] ? makeEntityId(i, v.generation[i]!) : NULL_ENTITY;
      if (charge > 0) hum(HUM.boil, v, id, charge, nowS);
      // Só enquanto acelera ou segue cheio: caindo, quem para é o laço (com o som de parar).
      if (spin > 0 && (spin >= 1 || spin > spinSeen[i]!)) hum(HUM.spin, v, id, spin, nowS);
      if (away === 0 && awaySeen[i] === 1 && v.weapon[i] === WEAPON_CODE.boomerang) state('caught', v, id, nowS);
      spinSeen[i] = spin;
      awaySeen[i] = away;
    }
  };

  return {
    state,
    hum,
    hit(ev, v, nowS) {
      if (ev.damage <= 0 || ev.shooter === ev.target) return;
      const t = entityIndex(ev.target);
      const from = entityIndex(ev.shooter);
      if (t >= v.count || from >= v.count) return;
      // O acerto não diz a arma: a da mão serve (quem morre não voa, e só o abate troca a arma no meio, no Gun Game).
      const def = weaponDef(v.weapon[from]!);
      if (def === null || def.knockbackMps <= 0 || (v.flags[t]! & ENTITY_FLAG.dead) !== 0) return;
      ensure(v.capacity);
      if (Math.abs(ev.tick - pushTick[t]!) < PUSH_GAP_TICKS) return;
      if (def.meleeRangeM <= 0) {
        // A ponta do sopro não empurra ninguém.
        const dx = v.position[t * 3]! - v.position[from * 3]!;
        const dz = v.position[t * 3 + 2]! - v.position[from * 3 + 2]!;
        if (def.knockbackMps * (1 - Math.hypot(dx, dz) / def.rangeM) < PUSH.minMps) return;
      }
      pushTick[t] = ev.tick;
      state('push', v, ev.target, nowS);
    },
    shot(ev, v, nowS) {
      const w = ev.weapon;
      const i = entityIndex(ev.shooter);
      ensure(v.capacity);
      if (w === WEAPON_CODE.beamSmg) {
        hum(HUM.jet, v, ev.shooter, 1, nowS);
        // O jato não toca amostra por tiro: quem joga sem som o vê pelo indicador, como os tiros das outras.
        if (Math.abs(ev.tick - markTick[i]!) >= MARK_TICKS && port.rankOf(v, ev.shooter) !== SOUND_RANK.own) {
          markTick[i] = ev.tick;
          port.mark(ev.originX, ev.originY, ev.originZ);
        }
      } else if (w === WEAPON_CODE.minigun) hum(HUM.spin, v, ev.shooter, 1, nowS);
      let note = 1;
      if (w === WEAPON_CODE.burstRifle) {
        const n = ev.tick - burstTick[i]! <= BURST_GAP_TICKS ? (burstNote[i]! + 1) % HICCUP_NOTES.length : 0;
        burstTick[i] = ev.tick;
        burstNote[i] = n;
        note = HICCUP_NOTES[n]!;
      }
      return note * (1 + (shotPitch(ev.tick, ev.shooter) - 1) * (WILD[w] ?? 1));
    },
    ricochet(ev, v, nowS) {
      if (ev.weapon !== WEAPON_CODE.ricochetRifle) return false;
      const same = ev.tick === bounceTick && ev.shooter === bounceShooter;
      bounceN = same ? bounceN + 1 : 0;
      bounceTick = ev.tick;
      bounceShooter = ev.shooter;
      if (bounceN === 0) {
        bounce(v, ev.shooter, 0, ev.x, ev.y, ev.z, nowS);
        return true;
      }
      const k = bounceDue.indexOf(-1);
      if (k < 0) return true;
      bounceDue[k] = ev.tick + bounceN * BOUNCE_GAP_TICKS;
      bounceBy[k] = ev.shooter;
      bounceNth[k] = bounceN;
      bounceAt[k * 3] = ev.x;
      bounceAt[k * 3 + 1] = ev.y;
      bounceAt[k * 3 + 2] = ev.z;
      return true;
    },
    projectile(ev, v, nowS) {
      if (!isM14(ev.weapon)) return false;
      const rank = port.rankOf(v, ev.owner);
      if (ev.action === 'stick') {
        if (ev.weapon === WEAPON_CODE.stickyLauncher) {
          // O apito anda com o chiclete (grudado no bobo que corre); se o projétil não ficou no pool, toca no ponto.
          if (!follow(v, ev.index)) state('stuck', v, ev.owner, nowS, ev.x, ev.y, ev.z);
        } else port.at(v, 'virote-crava', null, ev.x, ev.y, ev.z, nowS, SOUND_RANK.world, 1, 1, 0);
        return true;
      }
      if (ev.action === 'bounce') {
        // O bumerangue (ou o foguetinho) batendo: o "tac" de madeira, no lugar da granada.
        port.at(v, 'virote-crava', null, ev.x, ev.y, ev.z, nowS, rank, 1, 1.3, 0);
        return true;
      }
      const pair = arsenalShot(ev.weapon);
      const pitch = shotPitch(ev.tick, ev.owner);
      const id = pair !== null ? pair[0] : meleeSounds(ev.weapon)[0];
      if (rank === SOUND_RANK.own) port.own(id, nowS, port.ownGain(), pitch);
      else port.at(v, id, pair !== null ? pair[1] : null, ev.x, ev.y, ev.z, nowS, rank, 1, pitch, 0);
      return true;
    },
    weapon(ev, v, nowS) {
      if (ev.action !== 'reloadStart' && ev.action !== 'reloadEnd') return false;
      const def = isM14(ev.weapon) ? weaponDef(ev.weapon) : null;
      if (def === null || def.heatPerShot === 0) return false;
      state(ev.action === 'reloadStart' ? 'overheat' : 'cooled', v, ev.entity, nowS);
      return true;
    },
    frame(v, dt, nowS) {
      for (let k = 0; k < bounceDue.length; k++) {
        if (bounceDue[k]! < 0 || v.tick < bounceDue[k]!) continue;
        bounceDue[k] = -1;
        bounce(v, bounceBy[k]!, bounceNth[k]!, bounceAt[k * 3]!, bounceAt[k * 3 + 1]!, bounceAt[k * 3 + 2]!, nowS);
      }
      // Todo bumerangue no ar pede o laço dele (quem está longe demais não ganha vaga; o seu ganha sempre).
      const p = v.projectiles;
      for (let i = 0; i < p.count; i++) {
        if (p.alive[i] !== 1 || p.weapon[i] !== WEAPON_CODE.boomerang) continue;
        keep(HUM.flight, v, i, port.rankOf(v, p.owner[i]! as EntityId) === SOUND_RANK.own, 1, nowS);
      }
      watch(v, nowS);
      hums(v, dt, nowS);
      beepsFrame(v);
    },
    silence() {
      loops.stopAll(0.03);
      beeps.stopAll(0.03);
      key.fill(-1);
      beepOf.fill(-1);
      bounceDue.fill(-1);
    },
    dispose() {
      key.fill(-1);
      beepOf.fill(-1);
      loops.dispose();
      beeps.dispose();
    },
  };
}
