import * as SIM from '@boboforces/sim';
import {
  ENTITY_FLAG,
  ENTITY_KIND,
  makeEntityId,
  NULL_ENTITY,
  WEAPON_CODE,
  type LadderEvent,
  type SimView,
} from '@boboforces/sim';
import { COLORS, createHudModel, LADDER_GOLD } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import {
  couchLadder,
  createGunGameHud,
  introLevel,
  introShown,
  LADDER_FEEL,
  ladderResult,
  ladderScoreLine,
  nearestRival,
  type CrownTarget,
  type GunGameHud,
  type LadderItem,
} from './gun-game-hud.ts';
import { seesThrough } from './scene/sight.ts';

const LADDER = [WEAPON_CODE.pistol, WEAPON_CODE.smg, WEAPON_CODE.rifle, WEAPON_CODE.shotgun, WEAPON_CODE.knife];
const NAMES: Record<number, string> = {
  [WEAPON_CODE.pistol]: 'Pea Shooter',
  [WEAPON_CODE.smg]: 'Buzzer',
  [WEAPON_CODE.rifle]: 'Fuzil',
  [WEAPON_CODE.shotgun]: 'Escopeta',
  [WEAPON_CODE.knife]: 'Faca',
};
const HZ = 60;
const id = (i: number): number => makeEntityId(i, 1);

function setup(
  options: {
    views?: number;
    seats?: number;
    n?: number;
    killsPerLevel?: number;
    ffa?: boolean;
    stab?: boolean;
    open?: boolean;
  } = {},
) {
  const n = options.n ?? 4;
  const views = options.views ?? 1;
  const view = {
    count: n,
    tick: 0,
    alive: new Uint8Array(n).fill(1),
    kind: new Uint8Array(n).fill(ENTITY_KIND.bobo),
    flags: new Uint16Array(n),
    team: new Int8Array(n).fill(-1),
    points: new Int32Array(n),
    kills: new Int32Array(n),
    ladderKills: new Uint8Array(n),
    respawnTicks: new Int32Array(n),
    position: new Float64Array(n * 3),
    ladder: {
      weapons: Uint8Array.from(LADDER),
      stab: options.stab ?? true,
      catchUp: true,
      killsPerLevel: options.killsPerLevel ?? 1,
    },
    match: { phase: 'playing', countdownTicks: 0 },
  };
  const v = view as unknown as SimView;
  const notes: string[] = [];
  const sounds: string[] = [];
  /** Quem está invisível. */
  const hidden = new Set<number>();
  const hud = createGunGameHud(
    {
      sim: SIM,
      sees: options.open === true ? () => true : seesThrough,
      ladder: LADDER,
      hz: HZ,
      views: () => views,
      ffa: options.ffa ?? true,
      viewEntity: (s) => (s < views ? id(s) : NULL_ENTITY),
      hidden: (i) => hidden.has(i),
      seatOf: (i) => (i < (options.seats ?? views) ? i : -1),
      nameOf: (i) => `Bobo ${i}`,
      weaponName: (code) => NAMES[code] ?? '',
      notice: (text) => notes.push(text),
      level: (from, to, levels, local) => sounds.push(`${from}>${to}/${levels}${local ? ' eu' : ''}`),
      leader: (local) => sounds.push(local ? 'líder eu' : 'líder'),
    },
    n,
  );
  const tick = (at: number, events: LadderEvent[] = []): void => {
    view.tick = at;
    for (const ev of events) view.points[ev.entity & 0xffff] = ev.to;
    hud.events(events, v, at / HZ);
  };
  return { hud, view, v, notes, sounds, hidden, tick };
}

function climb(
  tick: number,
  i: number,
  from: number,
  to: number,
  by = 3,
  extra: Partial<LadderEvent> = {},
): LadderEvent {
  return { type: 'ladder', tick, entity: id(i), from, to, reason: 'kill', stab: false, by: id(by), ...extra };
}
const drop = (tick: number, i: number, from: number, to: number, by: number): LadderEvent =>
  climb(tick, i, from, to, by, { reason: 'stabbed', stab: true });

const card = (hud: GunGameHud, v: SimView, s = 0): string[] => {
  hud.step(0.2);
  hud.fill(s, v, s, false);
  const m = hud.models[s]!;
  return m.cardAlpha > 0 ? [m.cardTitle, m.cardTag, m.cardNext] : [];
};

describe('M14 (T): o Gun Game na tela', () => {
  it('no online, o evento chega antes do placar do tick: a liderança sai do nível que ele disse', () => {
    const { hud, view, v, sounds } = setup();
    view.tick = 100;
    hud.events([], v, 1);
    // O placar da view ainda está no nível 0.
    hud.events([climb(100, 0, 0, 1)], v, 1);
    expect(card(hud, v)).toEqual(['NÍVEL 2 · BUZZER', 'VOCÊ LIDERA', 'FUZIL']);
    expect(sounds).toEqual(['0>1/5 eu', 'líder eu']);
    // Fechou a escada: ninguém vira líder, mesmo com a partida ainda aberta na view.
    sounds.length = 0;
    hud.events([climb(200, 0, 4, 5), drop(200, 1, 3, 2, 0)], v, 2);
    expect(sounds.filter((x) => x.startsWith('líder'))).toEqual([]);
  });

  it('a tira: o nível, a arma de agora e a próxima; no último degrau não há próxima', () => {
    const { hud, view, v } = setup();
    expect(hud.fill(0, v, 0, false)).toBe(true);
    const m = hud.models[0]!;
    expect([m.count, m.level, m.name, m.next, m.leader]).toEqual([5, 0, 'PEA SHOOTER', 'BUZZER', -1]);
    view.points.set([4, 1, 2, 0]);
    hud.fill(0, v, 0, false);
    expect([m.level, m.name, m.next, m.leader, m.rival]).toEqual([4, 'FACA', '', 4, 2]);
  });

  it('com vários abates por nível, a ficha enche aos poucos', () => {
    const { hud, view, v } = setup({ killsPerLevel: 2 });
    hud.fill(0, v, 0, false);
    const empty = hud.models[0]!.part;
    view.ladderKills[0] = 1;
    hud.fill(0, v, 0, false);
    expect(empty).toBeLessThan(0.5);
    expect(hud.models[0]!.part).toBeGreaterThan(empty);
    expect(hud.models[0]!.part).toBeLessThan(1);
  });

  it('subir: o nível, a arma nova, a próxima, e o som uma vez por bobo', () => {
    const { hud, v, sounds, notes, tick } = setup();
    tick(1);
    tick(60, [climb(60, 0, 0, 1)]);
    expect(card(hud, v)).toEqual(['NÍVEL 2 · BUZZER', 'VOCÊ LIDERA', 'FUZIL']);
    expect(hud.models[0]!.cardColor).toBe(COLORS.acao);
    expect(sounds).toEqual(['0>1/5 eu', 'líder eu']);
    expect(notes).toEqual([]);
    hud.step(LADDER_FEEL.upS);
    expect(card(hud, v)).toEqual([]);
  });

  it('dois abates no mesmo tick são um aviso só, com o que pulou; o empurrãozinho diz que foi ele', () => {
    const { hud, view, v, sounds, tick } = setup();
    view.points[1] = 3;
    tick(1);
    tick(60, [climb(60, 0, 0, 1), climb(60, 0, 1, 2)]);
    expect(card(hud, v)).toEqual(['NÍVEL 3 · FUZIL', '+2 NÍVEIS', 'ESCOPETA']);
    expect(sounds.filter((s) => s.includes('eu'))).toEqual(['0>2/5 eu']);
    view.points[0] = 0;
    tick(90, [climb(90, 0, 0, 2, 3, { reason: 'catchUp' })]);
    expect(card(hud, v)[1]).toBe('+2 DE EMPURRÃOZINHO');
  });

  it('a facada diz de quem você roubou; sem queda do outro, só em quem foi', () => {
    const { hud, view, v, tick } = setup();
    view.points.set([1, 2, 3, 0]);
    tick(1);
    tick(60, [climb(60, 0, 1, 2, 1, { reason: 'stab', stab: true }), drop(60, 1, 2, 1, 0)]);
    expect(card(hud, v)[1]).toBe('ROUBOU UM NÍVEL DE BOBO 1');
    view.points[0] = 1;
    tick(90, [climb(90, 0, 1, 2, 3, { reason: 'stab', stab: true })]);
    expect(card(hud, v)[1]).toBe('FACADA EM BOBO 3');
  });

  it('cair: diz para onde e quem derrubou; morto, a tira só aparece com esse aviso', () => {
    const { hud, view, v, sounds, tick } = setup();
    view.points.set([3, 0, 0, 0]);
    tick(1);
    view.flags[0] = ENTITY_FLAG.dead;
    expect(hud.fill(0, v, 0, false)).toBe(false);
    tick(60, [drop(60, 0, 3, 2, 1)]);
    expect(card(hud, v)).toEqual(['CAIU PARA O NÍVEL 3', 'FACADA DE BOBO 1', '']);
    expect(hud.models[0]!.fell).toBe(true);
    expect(hud.models[0]!.cardColor).toBe(COLORS.perigo);
    expect(sounds[0]).toBe('3>2/5 eu');
    hud.step(LADDER_FEEL.fallS);
    expect(hud.fill(0, v, 0, false)).toBe(false);
  });

  it('a facada no 1º degrau só tira os abates dele', () => {
    const { hud, v, tick } = setup();
    tick(1);
    tick(60, [drop(60, 0, 0, 0, 1)]);
    expect(card(hud, v)[0]).toBe('PERDEU OS ABATES DO NÍVEL');
  });

  it('a última arma com vários abates por nível: diz quantos faltam (com a faca e a regra da facada, um basta)', () => {
    for (const [killsPerLevel, stab, tag] of [
      [3, false, 'MAIS 3 ABATES E VOCÊ VENCE'],
      [3, true, 'MAIS UM ABATE E VOCÊ VENCE'],
      [1, false, 'MAIS UM ABATE E VOCÊ VENCE'],
    ] as const) {
      const { hud, view, v, tick } = setup({ killsPerLevel, stab });
      view.points[0] = 3;
      tick(1);
      tick(60, [climb(60, 0, 3, 4)]);
      expect(card(hud, v)[1]).toBe(tag);
    }
  });

  it('assistindo a um bot (Aquário), o aviso não fala com "você"', () => {
    const { hud, view, v, notes, tick } = setup({ seats: 0 });
    tick(1);
    tick(60, [climb(60, 0, 0, 1)]);
    expect(card(hud, v)).toEqual(['NÍVEL 2 · BUZZER', '', 'FUZIL']);
    view.points[0] = 3;
    tick(90, [climb(90, 0, 3, 4)]);
    expect(card(hud, v)).toEqual(['NÍVEL 5 · FACA', '', '']);
    expect(notes).toEqual(['BOBO 0 ESTÁ NA FACA!']);
  });

  it('a liderança: quem desempata é líder novo, mesmo o de antes; quem chega no meio não ouve a de sempre', () => {
    const { hud, view, v, sounds, tick } = setup();
    tick(1);
    tick(60, [climb(60, 0, 0, 1)]);
    tick(90, [climb(90, 1, 0, 1)]);
    tick(120, [climb(120, 0, 1, 2)]);
    expect(card(hud, v)[1]).toBe('VOCÊ LIDERA');
    expect(sounds.filter((s) => s.startsWith('líder'))).toEqual(['líder eu', 'líder eu']);
    const late = setup();
    late.view.points.set([0, 3, 1, 0]);
    late.tick(600);
    late.tick(660, [climb(660, 2, 1, 2)]);
    expect(late.sounds.filter((s) => s.startsWith('líder'))).toEqual([]);
    void view;
  });

  it('com o Tab aberto, sem o aviso (nem a arma dele); morto, nem a queda', () => {
    const { hud, view, v, tick } = setup();
    tick(1);
    tick(60, [climb(60, 0, 0, 1)]);
    hud.step(0.2);
    const alpha = (quiet: boolean): number => {
      expect(hud.fill(0, v, 0, false, quiet)).toBe(true);
      return hud.models[0]!.cardAlpha;
    };
    expect([alpha(true), alpha(false)]).toEqual([0, 1]);
    tick(90, [drop(90, 0, 1, 0, 1)]);
    view.flags[0] = ENTITY_FLAG.dead;
    expect([hud.fill(0, v, 0, false, true), hud.fill(0, v, 0, false)]).toEqual([false, true]);
  });

  it('a última arma: a sua, em dourado; a dos outros, para todo mundo; quem fecha a escada fica sem aviso', () => {
    const { hud, view, v, notes, tick } = setup();
    view.points.set([3, 3, 0, 0]);
    tick(1);
    tick(60, [climb(60, 0, 3, 4)]);
    expect(card(hud, v).slice(0, 2)).toEqual(['SUA ÚLTIMA ARMA', 'MAIS UM ABATE E VOCÊ VENCE']);
    expect(hud.models[0]!.cardColor).toBe(LADDER_GOLD);
    expect(notes).toEqual([]);
    tick(90, [climb(90, 1, 3, 4)]);
    expect(notes).toEqual(['BOBO 1 ESTÁ NA FACA!']);
    hud.step(5);
    tick(120, [climb(120, 0, 4, 5)]);
    expect(card(hud, v)).toEqual([]);
    expect(notes).toHaveLength(1);
  });

  it('no sofá, cada vista tem o aviso dela, e a faca de um aparece para os outros', () => {
    const { hud, view, v, notes, tick } = setup({ views: 2 });
    view.points.set([0, 3, 2, 0]);
    tick(1);
    tick(60, [climb(60, 1, 3, 4)]);
    expect(card(hud, v, 0)).toEqual([]);
    expect(card(hud, v, 1)[0]).toBe('SUA ÚLTIMA ARMA');
    expect(notes).toEqual(['BOBO 1 ESTÁ NA FACA!']);
  });

  it('a arma nova dá uma volta e para de lado; com reduzir efeitos já fica parada', () => {
    const { hud, v, tick } = setup();
    const out: LadderItem = { weapon: -1, yaw: 0, grow: 0 };
    tick(1);
    expect(hud.item(0, v, false, out).weapon).toBe(-1);
    tick(60, [climb(60, 0, 0, 1)]);
    hud.fill(0, v, 0, false);
    const start = hud.item(0, v, false, out).yaw;
    expect(out.weapon).toBe(WEAPON_CODE.smg);
    expect(hud.item(0, v, true, out).yaw).toBeCloseTo(Math.PI / 2);
    hud.step(LADDER_FEEL.spinS);
    expect(hud.item(0, v, false, out).yaw).toBeCloseTo(Math.PI / 2);
    expect(out.yaw - start).toBeCloseTo(Math.PI * 2);
    hud.step(LADDER_FEEL.upS);
    expect(hud.item(0, v, false, out).weapon).toBe(-1);
  });

  it('o rival: o nível mais perto do seu; no empate, quem está na frente', () => {
    const { view, v } = setup();
    view.points.set([2, 1, 3, 0]);
    expect(nearestRival(SIM, v, 0)).toBe(2);
    view.points.set([2, 1, 4, 0]);
    expect(nearestRival(SIM, v, 0)).toBe(1);
  });

  it('fechou a escada: a faixa do fim diz quem foi em cada vista, pelo evento (a view do amigo ainda não sabe)', () => {
    const read = (s: ReturnType<typeof setup>, e: number): [string | undefined, number | undefined] => {
      const m = createHudModel();
      m.endBanner = 'EMPATE';
      m.endBannerColor = COLORS.texto;
      s.hud.end(m, s.v, e);
      return [m.endBanner, m.endBannerColor];
    };
    const s = setup({ views: 2 });
    // O fim pelo tempo: fica a faixa de sempre.
    s.hud.events([climb(60, 1, 2, 3)], s.v, 1);
    expect(read(s, 0)).toEqual(['EMPATE', COLORS.texto]);
    s.hud.events([climb(120, 1, 4, 5), drop(120, 0, 3, 2, 1)], s.v, 2);
    expect(read(s, 0)).toEqual(['BOBO 1 FECHOU A ESCADA!', COLORS.perigo]);
    expect(read(s, 1)).toEqual(['VOCÊ FECHOU A ESCADA!', COLORS.acao]);
    // Assistindo (Aquário): o nome, na cor neutra, mesmo na vista de quem fechou.
    const w = setup({ seats: 0 });
    w.hud.events([climb(60, 0, 4, 5)], w.v, 1);
    expect(read(w, 0)).toEqual(['BOBO 0 FECHOU A ESCADA!', COLORS.texto]);
    // Nos Times, quem é do time de quem fechou também venceu.
    const teams = setup({ ffa: false, views: 2 });
    teams.view.team.set([0, 1, 0, 1]);
    teams.hud.events([climb(60, 2, 4, 5)], teams.v, 1);
    expect([read(teams, 0)[1], read(teams, 1)[1]]).toEqual([COLORS.acao, COLORS.perigo]);
  });

  it('a coroa: o adversário na última arma vem antes do líder; morto não tem', () => {
    const { hud, view, v } = setup();
    const out: CrownTarget = { entity: -1, last: false };
    view.points.set([4, 4, 1, 0]);
    view.position.set([0, 0, 0, 5, 0, 0]);
    expect(hud.crown(0, v, 0, 0, 1.6, 0, out)).toEqual({ entity: 1, last: true });
    view.flags[1] = ENTITY_FLAG.dead;
    expect(hud.crown(0, v, 0, 0, 1.6, 0, out).entity).toBe(-1);
  });

  it('a coroa não entrega o líder invisível; a marca da última arma, sim (é para todos)', () => {
    const { hud, view, v, hidden } = setup({ open: true });
    const out: CrownTarget = { entity: -1, last: false };
    view.points.set([0, 2, 1, 0]);
    view.position.set([0, 0, 0, 5, 0, 0]);
    const see = (): number => hud.crown(0, v, 0, 0, 1.6, 0, out).entity;
    expect(see()).toBe(1);
    hidden.add(1);
    expect(see()).toBe(-1);
    hidden.clear();
    expect(see()).toBe(1);
    hidden.add(1);
    view.points[1] = 4;
    expect([see(), out.last]).toEqual([1, true]);
  });

  it('o resultado: o tempo em cada arma, a mais rápida, a que mais travou e as facadas', () => {
    const { hud, view, tick } = setup();
    tick(0);
    tick(600, [climb(600, 0, 0, 1)]); // 10 s na 1ª
    tick(720, [climb(720, 0, 1, 2, 1, { reason: 'stab', stab: true })]); // 2 s na 2ª
    tick(1020, [drop(1020, 0, 2, 1, 1)]); // 5 s na 3ª
    tick(1080, [climb(1080, 0, 1, 3, 3, { reason: 'catchUp' })]); // mais 1 s na 2ª; pulou a 3ª
    view.tick = 1200;
    const r = hud.report(0, 1200);
    expect(r.seconds.map((s) => Math.round(s * 10) / 10)).toEqual([10, 3, 5, 2, 0]);
    expect([r.fastest, r.slowest, r.stabs, r.stabbed]).toEqual([1, 0, 1, 1]);
    const names = LADDER.map((c) => NAMES[c]!);
    expect(ladderResult(r, names)).toMatchObject({
      line: 'Mais rápida: Buzzer, 3 s · Mais demorada: Pea Shooter, 10 s',
      stabs: 'Facadas: deu 1, levou 1',
    });
    expect(couchLadder(r, names)).toEqual({ stabs: '1 / 1', stuck: 'Pea Shooter' });
    // Quem não saiu do 1º degrau: uma frase só, sem a mais rápida.
    expect(ladderResult(hud.report(2, 1200), names)).toMatchObject({
      fastest: -1,
      slowest: 0,
      line: 'Mais demorada: Pea Shooter, 20 s',
      stabs: '',
    });
    expect(hud.couch(0, 1200).stuck).toBe('Pea Shooter');
    expect(hud.result(0, 1200)).toEqual(ladderResult(r, names));
    expect(ladderScoreLine(5, 5)).toBe('Subiu as 5 armas');
    expect(ladderScoreLine(2, 5)).toBe('Parou no nível 3 de 5');
  });

  it('o tempo da última arma para no fim da partida, não no resultado', () => {
    const { hud, v, tick } = setup();
    tick(0);
    tick(120, [climb(120, 0, 0, 1)]);
    hud.events([{ type: 'matchPhase', tick: 180, phase: 'ended' }], v, 3);
    expect(hud.report(0, 330).seconds).toEqual([2, 1, 0, 0, 0]);
    expect(hud.report(1, 330).seconds[0]).toBe(3);
  });

  it('a contagem passa a escada inteira e para na primeira arma', () => {
    const total = 3 * HZ;
    expect(introLevel(total, total, 15, HZ, false)).toBe(0);
    expect(introLevel(LADDER_FEEL.introHoldS * HZ + 1, total, 15, HZ, false)).toBe(14);
    expect(introLevel(LADDER_FEEL.introHoldS * HZ, total, 15, HZ, false)).toBe(-1);
    expect(introLevel(total, total, 15, HZ, true)).toBe(-1);
    // A escada longa pula nomes, mas a última arma sempre aparece.
    const shown = new Set<number>();
    for (let k = 0; k < 29; k++) shown.add(introShown(k, total, 29, HZ));
    expect(shown.has(28)).toBe(true);
    expect(shown.size).toBeLessThanOrEqual(13);
    expect(introShown(6, total, 7, HZ)).toBe(6);
  });
});
