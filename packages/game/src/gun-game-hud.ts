import type * as Sim from '@boboforces/sim';
import type { LadderEvent, SimEvent, SimView } from '@boboforces/sim';
import {
  COLORS,
  createLadderHudModel,
  drawLadderHud,
  enterProgress,
  LADDER_GOLD,
  ladderHudTop,
  MOTION,
  PLAYER_COLORS,
  t,
  type DrawList,
  type HudModel,
  type HudViewport,
  type LadderHudModel,
  type StringKey,
  type UiFonts,
} from '@boboforces/ui';
import type { LadderResult } from './result-screen.ts';

/**
 * M14 (T): o Gun Game na tela (ARCHITECTURE §26): o que a escada diz a cada vista, a partir dos eventos `ladder` e da
 * `SimView`. A tira de fichas (`LadderHudModel`, desenhada pelo `drawLadderHud`), o aviso de subir, de cair e da última
 * arma, a arma nova que gira ao lado dele, a coroa do líder, o "FULANO ESTÁ NA FACA!" e o tempo em cada arma para o
 * resultado. Puro e sem DOM; sem alocar por quadro (os textos só saem quando o nível muda). O `match.ts` só cola.
 * Mora no pedaço das telas de edição, fora da 1ª partida (como o `arsenal.ts`): o jogo espera por ele numa partida com
 * escada e passa a fábrica à cena (`SceneRequest.gunGame`). Por isso a sim e o raio do mundo vêm na porta: importados
 * aqui, viriam inteiros para este pedaço.
 */
export const LADDER_FEEL = {
  /** Quanto o aviso fica (s): ao subir, na última arma e na queda; some no último `fadeS`. */
  upS: 1.7,
  lastS: 2.6,
  fallS: 3,
  fadeS: 0.25,
  /** A arma nova dá uma volta em `spinS` e fica de lado até o aviso sair. */
  spinS: 1,
  /** O clarão da ficha (s). */
  beatS: 0.4,
  /** Na contagem, a escada passa inteira até faltar isto (s); aí fica a primeira arma. */
  introHoldS: 0.6,
  /** ... e cada arma fica na tela pelo menos isto (s): nas escadas longas, o nome e o modelo pulam degraus. */
  introMinS: 0.2,
  /** De quantos em quantos quadros se olha se há parede entre a vista e o líder, por vista. */
  sightEvery: 6,
} as const;

const up = (key: string, params?: Record<string, string | number>): string => t(key as StringKey, params).toUpperCase();

/** O que o módulo usa da sim (a cena passa). */
export type GunGameSim = Pick<
  typeof Sim,
  | 'ENTITY_FLAG'
  | 'ENTITY_KIND'
  | 'NULL_ENTITY'
  | 'WEAPON_CODE'
  | 'entityIndex'
  | 'isOwnerDormant'
  | 'ladderLeader'
  | 'ladderLevel'
  | 'ladderTop'
  | 'onLastRung'
>;

/** O que o módulo usa da cena. */
export interface GunGameHudPort {
  readonly sim: GunGameSim;
  /** Nada tapa a vista de (x, y, z) até `d` metros na direção (dx, dy, dz)? */
  sees(v: SimView, x: number, y: number, z: number, dx: number, dy: number, dz: number, d: number): boolean;
  /** As armas da escada (códigos). */
  readonly ladder: readonly number[];
  /** Os ticks por segundo da sim. */
  readonly hz: number;
  /** Quantas vistas há agora (o sofá muda no meio da partida). */
  views(): number;
  /** Todos contra todos (senão, só o adversário na faca ganha a marca). */
  readonly ffa: boolean;
  /** A entidade (id) da vista `s`, ou `NULL_ENTITY`. */
  viewEntity(s: number): number;
  /** O bobo `i` está invisível agora (o modificador)? A coroa não o entrega. */
  hidden(i: number): boolean;
  /** O número do jogador (0..3) desta tela que é o bobo `i`, ou -1. */
  seatOf(i: number): number;
  nameOf(i: number): string;
  weaponName(code: number): string;
  /** O aviso central, para a tela toda. */
  notice(text: string): void;
  /** Os sons (`scene/sound-gungame.ts`). */
  level(from: number, to: number, levels: number, local: boolean, nowS: number): void;
  leader(local: boolean, nowS: number): void;
}

/** O estado de uma vista. */
interface LadderViewState {
  readonly model: LadderHudModel;
  entity: number;
  /** O nível já escrito na linha de baixo (-1 = refazer). */
  written: number;
  /** O aviso: a idade (s; -1 = nenhum), quanto dura e a arma que gira (código; -1 = nenhuma). */
  age: number;
  hold: number;
  weapon: number;
  /** A última checagem da parede até o líder. */
  sightWait: number;
  sightOf: number;
  sees: boolean;
}

/** A arma que gira ao lado do aviso (`fillLadderItem`). */
export interface LadderItem {
  /** O código da arma, ou -1. */
  weapon: number;
  /** O giro (rad) e o tamanho (0..1, a entrada). */
  yaw: number;
  grow: number;
}

/** A coroa do líder numa vista: o bobo (-1 = nenhum) e se é a marca de quem está na última arma (sempre à vista). */
export interface CrownTarget {
  entity: number;
  last: boolean;
}

/** O tempo por arma de um bobo, para o resultado. */
export interface LadderReport {
  /** Segundos em cada degrau (0 = pulou ou não chegou). */
  readonly seconds: readonly number[];
  /** O degrau que você passou mais rápido e o que mais travou (-1 = sem dado). */
  readonly fastest: number;
  readonly slowest: number;
  readonly stabs: number;
  readonly stabbed: number;
}

export interface GunGameHud {
  /** O modelo da tira da vista `s`. */
  readonly models: readonly LadderHudModel[];
  /** A marca de quem está na última arma ("NA FACA"). */
  readonly mark: string;
  /** O topo da tira com 2 a 4 vistas (embaixo da plaquinha do nível), e o desenho dela (`drawLadderHud`). */
  top(fonts: UiFonts | null, view: HudViewport): number;
  draw(list: DrawList, fonts: UiFonts | null, s: number, view: HudViewport, top: number, cx?: number): void;
  /** Os eventos de um tick (`onEvents` da cena). */
  events(events: readonly SimEvent[], v: SimView, nowS: number): void;
  /** Um quadro: anda os avisos. */
  step(dt: number): void;
  /** Escreve o modelo da vista `s`, do bobo `e`; `false` = sem a tira neste quadro. `quiet` (o Tab aberto): sem o aviso. */
  fill(s: number, v: SimView, e: number, reduce: boolean, quiet?: boolean): boolean;
  /** A arma que gira na vista `s`. */
  item(s: number, v: SimView, reduce: boolean, out: LadderItem): LadderItem;
  /** Em quem a vista `s` (do bobo `e`, com o olho em x, y, z) põe a coroa. */
  crown(s: number, v: SimView, e: number, x: number, y: number, z: number, out: CrownTarget): CrownTarget;
  /** Alguém fechou a escada: a faixa do fim da vista do bobo `e` diz quem foi (sem ninguém, fica como está). */
  end(m: HudModel, v: SimView, e: number): void;
  /** O tempo por arma do bobo `e` até o tick `tick`. */
  report(e: number, tick: number): LadderReport;
  /** O resultado: a escada do bobo `e`, a linha dele na tabela do sofá e a linha do placar com `points` níveis. */
  result(e: number, tick: number): LadderResult;
  couch(e: number, tick: number): ReturnType<typeof couchLadder>;
  scoreLine(points: number): string;
}

function counted(sim: GunGameSim, v: SimView, i: number): boolean {
  return v.alive[i] === 1 && v.kind[i] === sim.ENTITY_KIND.bobo && !sim.isOwnerDormant(v, i);
}

/** Quem está mais perto de `e` na escada (no empate, quem está na frente); -1 = ninguém. */
export function nearestRival(sim: GunGameSim, v: SimView, e: number): number {
  const mine = sim.ladderLevel(v, e);
  let best = -1;
  let bestGap = Infinity;
  for (let i = 0; i < v.count; i++) {
    if (i === e || !counted(sim, v, i)) continue;
    const d = sim.ladderLevel(v, i) - mine;
    // Meio degrau a menos para quem está na frente: no empate, o que falta alcançar.
    const gap = Math.abs(d) - (d > 0 ? 0.5 : 0);
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  return best;
}

export function createGunGameHud(port: GunGameHudPort, capacity: number): GunGameHud {
  const { sim } = port;
  const { ENTITY_FLAG, NULL_ENTITY, WEAPON_CODE, entityIndex, ladderLeader, ladderLevel, ladderTop, onLastRung } = sim;
  const levels = port.ladder.length;
  const cap = Math.max(1, capacity);
  const states: LadderViewState[] = [];
  for (let s = 0; s < 4; s++) {
    states.push({
      model: createLadderHudModel(),
      entity: NULL_ENTITY,
      written: -1,
      age: -1,
      hold: 0,
      weapon: -1,
      sightWait: 0,
      sightOf: -1,
      sees: false,
    });
  }
  // Os eventos do tick, por bobo: o nível de antes e o de depois, a subida e a queda (uma de cada, no máximo).
  const before = new Int16Array(cap).fill(-1);
  const after = new Int16Array(cap);
  const rise: (LadderEvent | null)[] = new Array<LadderEvent | null>(cap).fill(null);
  const fall: (LadderEvent | null)[] = new Array<LadderEvent | null>(cap).fill(null);
  const touched = new Int16Array(cap);
  // O tempo por arma: os ticks em cada degrau, desde quando está no de agora, e quais ele já subiu.
  const ticksAt = new Uint32Array(cap * levels);
  const since = new Int32Array(cap).fill(-1);
  const climbed = new Uint32Array(cap);
  /** O degrau de agora (o tamanho da escada = fechou), pelo que a view e os eventos disseram. */
  const levelNow = new Int16Array(cap);
  const stabs = new Uint16Array(cap);
  const stabbed = new Uint16Array(cap);
  let startTick = -1;
  /** O tick do fim da partida (-1 = jogando): o tempo da última arma para nele, não no resultado. */
  let endTick = -1;
  /** O último líder que se soube (-2 = ainda não olhou; -1 = ninguém, ou empate no topo). */
  let lastLeader = -2;
  let introTotal = 0;
  /** Quem fechou a escada (-1 = ninguém) e o nome dele na faixa do fim. */
  let closer = -1;
  let closedText = '';

  const weaponAt = (level: number): string => port.weaponName(port.ladder[Math.min(level, levels - 1)]!);
  /** O nome da próxima arma (`''` = já está na última). */
  const nextOf = (level: number): string => (level + 1 < levels ? weaponAt(level + 1) : '');

  function card(st: LadderViewState, title: string, color: number, tag: string, next: string, hold: number): void {
    const m = st.model;
    m.cardTitle = title;
    m.cardColor = color;
    m.cardTag = tag;
    m.cardNext = next;
    st.age = 0;
    st.hold = hold;
  }

  /** A vista passou a seguir outro bobo (o sofá, o Aquário): o aviso do anterior sai. */
  function follow(st: LadderViewState, id: number): void {
    if (st.entity === id) return;
    st.entity = id;
    st.written = -1;
    st.age = -1;
    st.weapon = -1;
    st.sightOf = -1;
  }

  /** O aviso de quem subiu de `from` para `to` (`leads` = virou o líder). Assistindo a um bot, sem falar com "você". */
  function cardUp(st: LadderViewState, v: SimView, ev: LadderEvent, from: number, to: number, leads: boolean): void {
    const playing = port.seatOf(entityIndex(ev.entity)) >= 0;
    st.model.fell = false;
    st.weapon = port.ladder[to]!;
    if (to === levels - 1) {
      const title = playing ? up('hud.gg.lastWeapon') : up('hud.gg.up', { level: to + 1, weapon: weaponAt(to) });
      card(st, title, LADDER_GOLD, playing ? lastTag(v) : '', '', LADDER_FEEL.lastS);
      return;
    }
    const parts: string[] = [];
    // (com a facada junto, só o "+2": as duas frases inteiras não cabem na vista de 3 e 4 jogadores)
    if (to - from > 1)
      parts.push(
        up(ev.stab ? 'hud.gg.plus' : ev.reason === 'catchUp' ? 'hud.gg.push' : 'hud.gg.jump', { n: to - from }),
      );
    if (ev.stab) {
      const b = entityIndex(ev.by);
      const stolen = b < cap && fall[b] !== null && fall[b]!.by === ev.entity;
      parts.push(up(stolen ? 'hud.gg.stole' : 'hud.gg.stabbed', { name: port.nameOf(b) }));
    }
    if (leads && playing && parts.length < 2) parts.push(up('hud.gg.leads'));
    card(
      st,
      up('hud.gg.up', { level: to + 1, weapon: weaponAt(to) }),
      COLORS.acao,
      parts.join(' · '),
      nextOf(to).toUpperCase(),
      LADDER_FEEL.upS,
    );
  }

  /** Quantos abates faltam na última arma (a facada, com a regra dela ligada, fecha na hora). */
  function lastTag(v: SimView): string {
    const l = v.ladder;
    const n = l === null || (l.stab && port.ladder[levels - 1] === WEAPON_CODE.knife) ? 1 : l.killsPerLevel;
    return n > 1 ? up('hud.gg.lastTags', { n }) : up('hud.gg.lastTag');
  }

  function cardDown(st: LadderViewState, ev: LadderEvent, from: number, to: number): void {
    st.model.fell = true;
    st.weapon = -1;
    const title = from === to ? up('hud.gg.lostKills') : up('hud.gg.down', { level: to + 1 });
    card(st, title, COLORS.perigo, up('hud.gg.by', { name: port.nameOf(entityIndex(ev.by)) }), '', LADDER_FEEL.fallS);
  }

  /**
   * Quem lidera logo depois dos eventos (a regra do `ladderLeader` da sim). No online, os eventos chegam ao amigo antes
   * do placar do mesmo tick: vale o nível que eles disseram (de quem ainda não teve nenhum, o da view).
   */
  function leaderNow(v: SimView): number {
    let best = 0;
    let leader = -1;
    for (let e = 0; e < v.count && e < cap; e++) {
      if (!counted(sim, v, e)) continue;
      const p = since[e]! >= 0 ? levelNow[e]! : v.points[e]!;
      // Alguém fechou a escada: acabou.
      if (p >= levels) return -1;
      if (p > best) {
        best = p;
        leader = e;
      } else if (p === best) leader = -1;
    }
    return leader;
  }

  /** O tempo no degrau de agora entra na conta (e o degrau é marcado como subido). */
  function leaveRung(e: number, tick: number, from: number, rose: boolean): void {
    const start = since[e]! >= 0 ? since[e]! : startTick;
    if (start >= 0 && from < levels) ticksAt[e * levels + from]! += Math.max(0, tick - start);
    since[e] = tick;
    if (rose && from < 32) climbed[e] = (climbed[e]! | (1 << from)) >>> 0;
  }

  function report(e: number, now0: number): LadderReport {
    const tick = endTick >= 0 ? Math.min(now0, endTick) : now0;
    const seconds: number[] = [];
    let fastest = -1;
    let slowest = -1;
    const at = e < cap ? e : 0;
    const start = since[at]! >= 0 ? since[at]! : startTick;
    const now = levelNow[at]!;
    for (let i = 0; i < levels; i++) {
      let ticks = ticksAt[at * levels + i]!;
      if (i === now && start >= 0) ticks += Math.max(0, tick - start);
      const s = ticks / port.hz;
      seconds.push(s);
      if (s <= 0) continue;
      if (((climbed[at]! >>> i) & 1) === 1 && (fastest < 0 || s < seconds[fastest]!)) fastest = i;
      if (slowest < 0 || s > seconds[slowest]!) slowest = i;
    }
    return { seconds, fastest, slowest, stabs: stabs[at]!, stabbed: stabbed[at]! };
  }
  const names = port.ladder.map(port.weaponName);
  const closedYou = up('hud.gg.closedYou');

  return {
    models: states.map((s) => s.model),
    mark: up(port.ladder[levels - 1] === WEAPON_CODE.knife ? 'hud.gg.knifeMark' : 'hud.gg.lastMark'),
    top: ladderHudTop,
    draw: (list, fonts, s, view, top, cx) => drawLadderHud(list, fonts, states[s]!.model, view, top, cx),
    report,
    result: (e, tick) => ladderResult(report(e, tick), names),
    couch: (e, tick) => couchLadder(report(e, tick), names),
    scoreLine: (points) => ladderScoreLine(points, levels),

    events(events, v, nowS) {
      // Quem chega com a partida andando não ouve "líder novo" de quem já liderava.
      if (lastLeader === -2) lastLeader = leaderNow(v);
      if (startTick < 0 && v.match.phase === 'playing') {
        startTick = v.tick;
        for (let i = 0; i < v.count && i < cap; i++) levelNow[i] = v.points[i]!;
      }
      let n = 0;
      for (let k = 0; k < events.length; k++) {
        const ev = events[k]!;
        if (ev.type === 'matchPhase' && ev.phase === 'ended') endTick = ev.tick;
        if (ev.type !== 'ladder') continue;
        const e = entityIndex(ev.entity);
        if (e >= cap) continue;
        if (before[e]! < 0) {
          before[e] = ev.from;
          touched[n++] = e;
        }
        after[e] = ev.to;
        levelNow[e] = ev.to;
        if (ev.to >= levels) {
          closer = e;
          closedText = up('hud.gg.closed', { name: port.nameOf(e) });
        }
        if (ev.reason === 'stabbed') {
          fall[e] = ev;
          stabbed[e]!++;
          if (ev.to < ev.from) leaveRung(e, ev.tick, ev.from, false);
        } else {
          rise[e] = ev;
          if (ev.stab) stabs[e]!++;
          leaveRung(e, ev.tick, ev.from, true);
        }
      }
      const leader = v.match.phase === 'ended' ? -1 : leaderNow(v);
      const newLeader = leader >= 0 && leader !== lastLeader;
      for (let i = 0; i < n; i++) {
        const e = touched[i]!;
        const from = before[e]!;
        const to = after[e]!;
        const local = port.seatOf(e) >= 0;
        port.level(from, to, levels, local, nowS);
        // Quem fechou a escada fica com a faixa do fim; quem subiu e caiu no mesmo tick não mudou.
        const same = to === from && fall[e] !== null && rise[e] === null;
        if (to < levels && (to !== from || same)) {
          for (let s = 0; s < states.length; s++) {
            const id = s < port.views() ? port.viewEntity(s) : NULL_ENTITY;
            if (id === NULL_ENTITY || entityIndex(id) !== e) continue;
            follow(states[s]!, id);
            if (to > from) cardUp(states[s]!, v, rise[e]!, from, to, newLeader && leader === e);
            else cardDown(states[s]!, fall[e]!, from, to);
          }
          // A última arma na mão de alguém: todo mundo fica sabendo (com 1 jogador, a dele já sai no aviso dele).
          if (to === levels - 1 && to > from && !(local && port.views() === 1)) {
            const code = port.ladder[to]!;
            port.notice(
              up(code === WEAPON_CODE.knife ? 'hud.gg.lastKnife' : 'hud.gg.lastOther', { name: port.nameOf(e) }),
            );
          }
        }
      }
      // No empate, ninguém lidera: quem desempatar é líder novo, mesmo o de antes.
      lastLeader = leader;
      if (newLeader) port.leader(port.seatOf(leader) >= 0, nowS);
      for (let i = 0; i < n; i++) {
        const e = touched[i]!;
        before[e] = -1;
        rise[e] = null;
        fall[e] = null;
      }
    },

    // Pelo evento, e não pelo vencedor da view: no online ele chega ao amigo depois do fim da partida.
    end(m, v, e) {
      if (closer < 0) return;
      const playing = port.seatOf(e) >= 0;
      m.endBanner = playing && e === closer ? closedYou : closedText;
      if (!playing) return;
      const won = e === closer || (!port.ffa && v.team[e] === v.team[closer]);
      m.endBannerColor = won ? COLORS.acao : COLORS.perigo;
    },

    step(dt) {
      for (let s = 0; s < states.length; s++) {
        const st = states[s]!;
        if (st.age < 0) continue;
        st.age += dt;
        if (st.age >= st.hold) {
          st.age = -1;
          st.weapon = -1;
        }
      }
    },

    fill(s, v, e, reduce, quiet = false) {
      const st = states[s]!;
      const m = st.model;
      const id = port.viewEntity(s);
      follow(st, id);
      m.count = levels;
      m.leader = -1;
      m.rival = -1;
      m.beat = 0;
      m.part = 1;
      m.cardAlpha = 0;
      const mv = v.match;
      m.steady = mv.phase === 'warmup' && mv.countdownTicks > 0;
      if (m.steady) {
        // A contagem: a escada passa inteira, uma arma de cada vez, e para na primeira.
        introTotal = Math.max(introTotal, mv.countdownTicks);
        const at = introLevel(mv.countdownTicks, introTotal, levels, port.hz, reduce);
        m.level = at < 0 ? 0 : at;
        m.fell = false;
        const shown = at < 0 ? 0 : introShown(at, introTotal, levels, port.hz);
        if (st.written !== -2 - shown) {
          st.written = -2 - shown;
          m.cardTitle = up('hud.gg.rung', { level: shown + 1, weapon: weaponAt(shown) });
          m.cardColor = shown === levels - 1 ? LADDER_GOLD : COLORS.texto;
          m.cardTag = '';
          m.cardNext = '';
          st.weapon = port.ladder[shown]!;
        }
        m.cardAlpha = 1;
        return true;
      }
      if (st.written < -1) st.weapon = -1;
      const level = ladderLevel(v, e);
      const dead = (v.flags[e]! & ENTITY_FLAG.dead) !== 0;
      // Morto, só a queda aparece (na tela de morte); a tira volta com o bobo.
      if (dead && (quiet || !(st.age >= 0 && m.fell))) return false;
      m.level = level;
      if (st.written !== level) {
        st.written = level;
        m.name = weaponAt(level).toUpperCase();
        m.next = nextOf(level).toUpperCase();
      }
      const per = v.ladder?.killsPerLevel ?? 1;
      m.part = per > 1 ? Math.max(0.12, Math.min(1, (v.ladderKills[e]! + 0.4) / per)) : 1;
      const leader = ladderLeader(v);
      m.leader = leader >= 0 ? ladderLevel(v, leader) : -1;
      const rival = nearestRival(sim, v, e);
      // Na largada todos estão no primeiro degrau: a marca só entra quando alguém sobe.
      if (rival >= 0 && ladderTop(v) > 0) {
        m.rival = ladderLevel(v, rival);
        const seat = port.seatOf(rival);
        m.rivalColor = seat >= 0 ? (PLAYER_COLORS[seat] as number) : COLORS.texto;
      }
      if (st.age >= 0 && !quiet) {
        const entering = enterProgress(st.age * 1000, MOTION.enterMs, reduce);
        m.cardAlpha = Math.min(entering, (st.hold - st.age) / LADDER_FEEL.fadeS);
        m.beat = reduce ? 0 : Math.max(0, 1 - st.age / LADDER_FEEL.beatS);
      }
      return true;
    },

    item(s, v, reduce, out) {
      const st = states[s]!;
      out.weapon = -1;
      if (st.weapon < 0) return out;
      const mv = v.match;
      const intro = mv.phase === 'warmup' && mv.countdownTicks > 0;
      if (!intro && st.age < 0) return out;
      out.weapon = st.weapon;
      if (intro) {
        // Na contagem gira sem parar, no relógio dela.
        out.yaw = reduce ? Math.PI / 2 : Math.PI / 2 + (introTotal - mv.countdownTicks) * (4 / port.hz);
        out.grow = 1;
        return out;
      }
      const spin = enterProgress(st.age * 1000, LADDER_FEEL.spinS * 1000, reduce);
      out.yaw = Math.PI / 2 - (1 - spin) * Math.PI * 2;
      const left = (st.hold - st.age) / LADDER_FEEL.fadeS;
      out.grow = reduce ? 1 : Math.min(1, 0.4 + 0.6 * enterProgress(st.age * 1000, MOTION.enterMs), Math.max(0, left));
      return out;
    },

    crown(s, v, e, x, y, z, out) {
      out.entity = -1;
      out.last = false;
      if (v.match.phase !== 'playing' && v.match.phase !== 'suddenDeath') return out;
      // Quem está na última arma aparece sempre, até o invisível (o mais perto); senão, o líder que a vista enxerga.
      let best = Infinity;
      for (let i = 0; i < v.count; i++) {
        if (i === e || !counted(sim, v, i) || (v.flags[i]! & ENTITY_FLAG.dead) !== 0 || !onLastRung(v, i)) continue;
        if (!port.ffa && v.team[i] === v.team[e]) continue;
        const dx = v.position[i * 3]! - x;
        const dy = v.position[i * 3 + 1]! - y;
        const dz = v.position[i * 3 + 2]! - z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d >= best) continue;
        best = d;
        out.entity = i;
        out.last = true;
      }
      if (out.last) return out;
      const leader = ladderLeader(v);
      if (leader < 0 || leader === e || (v.flags[leader]! & ENTITY_FLAG.dead) !== 0 || port.hidden(leader)) return out;
      const st = states[s]!;
      if (st.sightOf !== leader || --st.sightWait <= 0) {
        st.sightOf = leader;
        st.sightWait = LADDER_FEEL.sightEvery;
        const dx = v.position[leader * 3]! - x;
        const dy = v.position[leader * 3 + 1]! + 1.5 - y;
        const dz = v.position[leader * 3 + 2]! - z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        st.sees = d < 0.5 || port.sees(v, x, y, z, dx / d, dy / d, dz / d, d);
      }
      if (st.sees) out.entity = leader;
      return out;
    },
  };
}

/**
 * O degrau que a contagem mostra, com `left` ticks de `total`: a escada passa do primeiro ao último e, no fim
 * (`introHoldS`), volta ao primeiro. Com `reduce`, só o primeiro. -1 = já parou no primeiro.
 */
export function introLevel(left: number, total: number, levels: number, hz: number, reduce: boolean): number {
  const hold = LADDER_FEEL.introHoldS * hz;
  if (reduce || left <= hold || total <= hold) return -1;
  const k = (total - left) / (total - hold);
  return Math.min(levels - 1, Math.max(0, Math.floor(k * levels)));
}

/** O degrau com o nome e a arma na tela quando a contagem está em `at`: pula de `introMinS` em `introMinS`; o último fica. */
export function introShown(at: number, total: number, levels: number, hz: number): number {
  const perRungS = Math.max(1e-3, total / hz - LADDER_FEEL.introHoldS) / levels;
  const stride = Math.max(1, Math.ceil(LADDER_FEEL.introMinS / perRungS));
  // Conta de trás para a frente, para a última arma (a faca) sempre aparecer.
  return Math.max(0, levels - 1 - Math.ceil((levels - 1 - at) / stride) * stride);
}

/** O resultado de um jogador: as barras do tempo por arma e as frases (`ladderSection` do `result-screen.ts`). */
export function ladderResult(r: LadderReport, names: readonly string[]): LadderResult {
  const say = (key: string, i: number): string =>
    t(key as StringKey, { weapon: names[i] ?? '', s: Math.max(1, Math.round(r.seconds[i]!)) });
  const parts: string[] = [];
  if (r.fastest >= 0 && r.fastest !== r.slowest) parts.push(say('result.gg.fast', r.fastest));
  if (r.slowest >= 0) parts.push(say('result.gg.slow', r.slowest));
  return {
    seconds: r.seconds,
    fastest: r.fastest === r.slowest ? -1 : r.fastest,
    slowest: r.slowest,
    line: parts.join(' · '),
    stabs: r.stabs + r.stabbed > 0 ? t('result.gg.stabs' as StringKey, { given: r.stabs, taken: r.stabbed }) : '',
  };
}

/** A linha de um jogador na tabela do sofá: as facadas (deu / levou) e a arma que mais travou. */
export function couchLadder(
  r: LadderReport,
  names: readonly string[],
): { readonly stabs: string; readonly stuck: string } {
  return { stabs: `${r.stabs} / ${r.stabbed}`, stuck: r.slowest >= 0 ? (names[r.slowest] ?? '') : '—' };
}

/** A linha do placar no resultado: fechou a escada, ou até onde chegou. */
export function ladderScoreLine(points: number, total: number): string {
  return points >= total
    ? t('result.gg.won' as StringKey, { total })
    : t('result.gg.reached' as StringKey, { level: points + 1, total });
}
