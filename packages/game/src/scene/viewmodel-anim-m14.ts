import { smoothstep } from '@boboforces/shared';
import { createViewmodelPartPose, type ViewmodelDesc, type ViewmodelPartPose } from '@boboforces/render/data';
import { impulsePeak, springStep, valueNoise, type Spring } from './view-feel.ts';

/**
 * M14 (frente V): o que as armas novas fazem na mão. A cena preenche uma `AnimM14Sample` por vista e o `animM14` soma no
 * `ViewmodelDesc` o que é da arma inteira (o soluço, a bicada, o tremor, a marretada) e escreve a pose da peça solta
 * (`VIEWMODEL_LOOSE_PART` do render: os canos do Blender, as torradas, a tampa da chaleira…). Vem depois do `feelFrame`:
 * o coice, a troca e a recarga de sempre continuam lá.
 *
 * O giro, a carga e a arma fora da mão entram prontos, de 0 a 1; com -1 ("a sim não diz") o giro sai dos tiros e a carga
 * fica em 0. Reduzir efeitos: nada treme, o giro cai a um terço e o que pula ou bate vai pela metade.
 *
 * Puro, em função do tempo (molas de solução exata) e sem alocação por quadro.
 */
export interface AnimM14Sample {
  dt: number;
  /** Código da arma NA TELA; -1 com outro modelo no lugar dela (a granada do arremesso rápido) ou sem arma. */
  code: number;
  /** Saiu um tiro (ou um golpe) neste quadro. */
  shot: boolean;
  /** Recarga (0..1; -1 = sem recarga) e o ADS suavizado (0..1). */
  reload: number;
  ads: number;
  /** O giro do Blender e a carga da chaleira (0..1; -1 = a sim não diz). */
  spin: number;
  charge: number;
  /** O bumerangue está voando: a mão fica vazia. */
  away: boolean;
  reduced: boolean;
}

export function createAnimM14Sample(): AnimM14Sample {
  return { dt: 0, code: -1, shot: false, reload: -1, ads: 0, spin: -1, charge: -1, away: false, reduced: false };
}

/** O estado de uma vista. */
export interface AnimM14 {
  code: number;
  clock: number;
  /** Tempo desde o último tiro e desde que a arma saiu da mão ou voltou (s). */
  shotT: number;
  handT: number;
  away: boolean;
  /** O pulo da arma ou da peça (1 = o pico de um tiro) e o lado do próximo (−1 ou 1). */
  readonly hop: Spring;
  side: number;
  /** Atirando agora (0..1, suavizado), o giro (0..1) e o ângulo da peça que gira (rad). */
  buzz: number;
  spin: number;
  angle: number;
  lastReload: number;
  readonly part: ViewmodelPartPose;
}

const IDLE_S = 1e3;

export function createAnimM14(): AnimM14 {
  return {
    code: -1,
    clock: 0,
    shotT: IDLE_S,
    handT: IDLE_S,
    away: false,
    hop: { x: 0, v: 0 },
    side: 1,
    buzz: 0,
    spin: 0,
    angle: 0,
    lastReload: -1,
    part: createViewmodelPartPose(),
  };
}

/** Um texel do modelo (m). */
const TX = 1 / 32;
const TAU = Math.PI * 2;

export const ANIM_M14 = {
  /** Quanto do movimento da arma inteira sobra mirando (a mira continua honesta). */
  adsKeep: 0.25,
  /** Reduzir efeitos: o que pula ou bate vai pela metade, o que gira, a um terço. */
  reducedJump: 0.5,
  reducedSpin: 0.33,
  /** "Atirando": o tiro mais novo tem menos que isto (s; a Sewing Machine atira a cada 0,115). */
  firingS: 0.15,
  buzzInTauS: 0.03,
  buzzOutTauS: 0.08,
  // Hiccup: um soluço por tiro (3 na rajada), para cima e com a ponta para o alto.
  hiccupYM: 0.016,
  hiccupPitchRad: 0.035,
  hiccupRollRad: 0.04,
  // Woodpecker: a bicada (a ponta desce e vai para a frente).
  peckS: 0.13,
  peckPitchRad: -0.17,
  peckZM: -0.035,
  // O tremor fino (m, rad e Hz): a pipoca estourando, a agulha da máquina (só sobe e desce) e o motor do secador.
  popcornM: 0.0028,
  popcornRollRad: 0.014,
  popcornHz: 30,
  sewingM: 0.0032,
  sewingHz: 17,
  dryerM: 0.0014,
  dryerHz: 45,
  // Chaleira: treme com o quadrado da carga; a tampa bate (texels e rad) e dá um tranco no tiro. Do pomo dela ao tubo da
  // luneta são 2 texels: a tampa nunca sobe mais que `lidTexels`.
  kettleM: 0.0032,
  kettleRollRad: 0.018,
  kettleHz: 34,
  lidHz: 26,
  lidTexels: 1.6,
  lidPitchRad: 0.16,
  lidShotTexels: 1.5,
  lidShotRad: 0.35,
  // Blender: o giro dos canos (rad/s; abaixo de 45° por quadro a 30 FPS, senão os 4 canos parecem voltar).
  barrelRadS: 22,
  barrelTremorM: 0.0012,
  spinUpS: 0.5,
  spinDownS: 0.7,
  // Torradeira: o pulo no tiro; na recarga as velhas saem voando, as novas descem e, no fim, pulam prontas.
  toastTexels: 5,
  toastOutAt: 0.22,
  toastInAt: 0.55,
  toastDownAt: 0.82,
  toastFlyTexels: 18,
  /** Em quanto da descida a torrada nova chega ao tamanho dela (aparece crescendo, não do nada). */
  toastGrow: 0.4,
  // Dentadura: abre no tiro e bate antes do próximo (900/min = 0,067 s); na recarga, bate o queixo.
  biteRad: 0.5,
  biteS: 0.06,
  chatterRad: 0.3,
  chatterHz: 5,
  // Fole do Big Sneeze: esvazia no tiro e enche de novo ("puxa o ar").
  bellowsMin: 0.6,
  bellowsMax: 1.45,
  bellowsS: 0.75,
  // Lançador do Pinball, cordinha do Party Popper e balde da pipoca (texels).
  plungerTexels: 3,
  plungerS: 0.12,
  stringTexels: 4,
  stringS: 0.3,
  bucketTexels: 1.2,
  // Manivela do chiclete: uma volta por tiro e duas na recarga, sempre inteiras (com Reduzir efeitos, uma na recarga e a
  // do tiro mais lenta, ainda dentro dos 0,6 s entre dois tiros). A roda da máquina de costura (rad/s).
  crankS: 0.4,
  crankReducedS: 0.55,
  wheelRadS: 20,
  // Marreta: desce no golpe, achata quando bate e volta.
  hammerDownS: 0.09,
  hammerBackS: 0.5,
  hammerPitchRad: -1.05,
  squashS: 0.35,
  squash: 0.6,
  // Bumerangue: o braço que joga, a mão vazia e o tranco de pegar de volta.
  throwS: 0.22,
  throwPitchRad: -0.45,
  throwZM: -0.09,
  catchS: 0.2,
  catchZM: 0.05,
} as const;

const A = ANIM_M14;

/** As molas do pulo: rápida no soluço, solta nas torradas e na tampa. */
const HOP_FAST = { omega: 55, zeta: 0.5 } as const;
const HOP_LOOSE = { omega: 15, zeta: 0.4 } as const;
const HOP_FAST_V = 1 / impulsePeak(HOP_FAST.omega, HOP_FAST.zeta);
const HOP_LOOSE_V = 1 / impulsePeak(HOP_LOOSE.omega, HOP_LOOSE.zeta);

const CODE = {
  hiccup: 32,
  woodpecker: 33,
  pinball: 34,
  popcorn: 35,
  sewing: 36,
  dryer: 37,
  teeth: 38,
  popper: 39,
  toaster: 40,
  sneeze: 41,
  kettle: 42,
  blender: 43,
  gumdrop: 45,
  hammer: 46,
  boomerang: 47,
} as const;

function restPart(p: ViewmodelPartPose): void {
  p.visible = true;
  p.x = p.y = p.z = 0;
  p.pitch = p.yaw = p.roll = 0;
  p.scaleX = p.scaleY = p.scaleZ = 1;
}

/** Esquece tudo (morreu, ou a vista passou para outro bobo): o próximo quadro começa do repouso. */
export function resetAnimM14(a: AnimM14): void {
  a.code = -1;
  a.angle = 0;
  clear(a, false);
}

function resetTo(a: AnimM14, s: AnimM14Sample): void {
  a.code = s.code;
  // Trocar para o bumerangue que já está voando mostra a mão vazia, sem o gesto de jogar.
  clear(a, s.away);
}

function clear(a: AnimM14, away: boolean): void {
  a.shotT = IDLE_S;
  a.handT = IDLE_S;
  a.away = away;
  a.hop.x = a.hop.v = 0;
  a.buzz = 0;
  a.spin = 0;
  a.lastReload = -1;
}

/** Sobe e desce uma vez em `s` segundos (0 fora). */
function bump(t: number, s: number): number {
  return t < s ? Math.sin((Math.PI * t) / s) : 0;
}

/** Um quadro: soma o movimento da arma em `vm` (já com o `feelFrame`) e aponta `vm.part` para a pose da peça solta. */
export function animM14(a: AnimM14, s: AnimM14Sample, vm: ViewmodelDesc): void {
  const p = a.part;
  restPart(p);
  vm.part = p;
  if (s.code !== a.code) resetTo(a, s);
  if (s.code < CODE.hiccup || s.code > CODE.boomerang) return;
  const dt = s.dt > 0 ? s.dt : 0;
  a.clock += dt;
  a.shotT += dt;
  a.handT += dt;
  const loose = s.code === CODE.toaster || s.code === CODE.kettle;
  if (s.shot) {
    a.shotT = 0;
    a.side = -a.side;
    a.hop.v += loose ? HOP_LOOSE_V : HOP_FAST_V;
  }
  if (s.away !== a.away) {
    a.away = s.away;
    a.handT = 0;
  }
  // A recarga que chegou ao fim: as torradas pulam prontas.
  if (s.code === CODE.toaster && s.reload < 0 && a.lastReload > 0.9) a.hop.v += HOP_LOOSE_V;
  a.lastReload = s.reload;
  const spring = loose ? HOP_LOOSE : HOP_FAST;
  springStep(a.hop, 0, spring.omega, spring.zeta, dt);
  const firing = a.shotT < A.firingS ? 1 : 0;
  a.buzz = firing + (a.buzz - firing) * Math.exp(-dt / (firing > a.buzz ? A.buzzInTauS : A.buzzOutTauS));

  const hip = 1 - (1 - A.adsKeep) * s.ads;
  const jump = s.reduced ? A.reducedJump : 1;
  const turn = s.reduced ? A.reducedSpin : 1;
  const shake = s.reduced ? 0 : hip;
  const move = hip * jump;
  const t = a.clock;

  switch (s.code) {
    case CODE.hiccup:
      vm.offsetY += a.hop.x * A.hiccupYM * move;
      vm.pitch += a.hop.x * A.hiccupPitchRad * move;
      vm.roll += a.hop.x * a.side * A.hiccupRollRad * move;
      break;
    case CODE.woodpecker: {
      const peck = bump(a.shotT, A.peckS) * move;
      vm.pitch += peck * A.peckPitchRad;
      vm.offsetZ += peck * A.peckZM;
      break;
    }
    case CODE.pinball:
      // Solto no tiro e puxado de volta pela mola.
      p.z = -A.plungerTexels * TX * jump * Math.max(0, 1 - a.shotT / A.plungerS);
      if (s.reload >= 0) p.z = A.plungerTexels * TX * jump * Math.sin(Math.PI * Math.min(1, s.reload));
      break;
    case CODE.popcorn: {
      const k = a.buzz * shake;
      vm.offsetX += k * A.popcornM * valueNoise(t * A.popcornHz, 0x3a11);
      vm.offsetY += k * A.popcornM * valueNoise(t * A.popcornHz, 0x5b27);
      vm.roll += k * A.popcornRollRad * valueNoise(t * A.popcornHz, 0x7c3d);
      p.y = k * A.bucketTexels * TX * Math.abs(valueNoise(t * A.popcornHz * 0.5, 0x19e5));
      break;
    }
    case CODE.sewing:
      vm.offsetY += a.buzz * shake * A.sewingM * Math.sin(t * A.sewingHz * TAU);
      a.angle = (a.angle + a.buzz * A.wheelRadS * turn * dt) % TAU;
      p.roll = a.angle;
      break;
    case CODE.dryer:
      vm.offsetX += a.buzz * shake * A.dryerM * valueNoise(t * A.dryerHz, 0x2f4b);
      vm.offsetY += a.buzz * shake * A.dryerM * valueNoise(t * A.dryerHz, 0x6d19);
      break;
    case CODE.teeth: {
      // Mirando, a boca quase não abre: ela taparia o alvo.
      p.pitch = A.biteRad * move * Math.max(0, 1 - a.shotT / A.biteS);
      if (s.reload >= 0 && !s.reduced) p.pitch = A.chatterRad * move * Math.abs(Math.sin(t * A.chatterHz * TAU));
      break;
    }
    case CODE.popper:
      p.z = A.stringTexels * TX * jump * Math.max(0, 1 - a.shotT / A.stringS);
      break;
    case CODE.toaster:
      // Mirando, a torrada quase não pula: ela taparia o alvo.
      toast(a, s, p, move, jump);
      break;
    case CODE.sneeze:
      if (a.shotT < A.bellowsS) {
        const u = a.shotT / A.bellowsS;
        // Vazio no tiro, cheio a 60% do tempo e de volta ao repouso.
        const full = A.bellowsMin + (A.bellowsMax - A.bellowsMin) * smoothstep(0, 0.6, u);
        p.scaleX = p.scaleY = 1 + (full + (1 - full) * smoothstep(0.6, 1, u) - 1) * jump;
      }
      break;
    case CODE.kettle: {
      const c = Math.min(1, Math.max(0, s.charge));
      const k = c * c * shake;
      vm.offsetX += k * A.kettleM * valueNoise(t * A.kettleHz, 0x41c7);
      vm.offsetY += k * A.kettleM * valueNoise(t * A.kettleHz, 0x68f3);
      vm.roll += k * A.kettleRollRad * valueNoise(t * A.kettleHz, 0x1d55);
      // A tampa bate enquanto ferve; com Reduzir efeitos, só sobe um pouco com a carga.
      const lift = s.reduced ? c * 0.4 : c * Math.abs(valueNoise(t * A.lidHz, 0x5e21));
      p.y = Math.max(lift * A.lidTexels, Math.min(1, a.hop.x) * A.lidShotTexels * jump) * TX;
      p.pitch =
        (s.reduced ? 0 : c * A.lidPitchRad * valueNoise(t * A.lidHz, 0x7733)) +
        Math.max(0, a.hop.x) * A.lidShotRad * jump;
      break;
    }
    case CODE.blender: {
      if (s.spin >= 0) a.spin = Math.min(1, s.spin);
      else a.spin = Math.min(1, Math.max(0, a.spin + (firing === 1 ? dt / A.spinUpS : -dt / A.spinDownS)));
      a.angle = (a.angle + a.spin * A.barrelRadS * turn * dt) % TAU;
      p.roll = a.angle;
      vm.offsetX += a.spin * shake * A.barrelTremorM * valueNoise(t * 40, 0x2b6d);
      vm.offsetY += a.spin * shake * A.barrelTremorM * valueNoise(t * 40, 0x4f81);
      break;
    }
    case CODE.gumdrop: {
      // Somadas: cada uma acaba numa volta inteira, e a do último tiro não salta quando a recarga começa.
      const u = a.shotT / (s.reduced ? A.crankReducedS : A.crankS);
      p.roll = u < 1 ? smoothstep(0, 1, u) * TAU : 0;
      if (s.reload >= 0) p.roll += s.reload * (s.reduced ? 1 : 2) * TAU;
      break;
    }
    case CODE.hammer:
      hammer(a, p, vm, move, s.reduced);
      break;
    case CODE.boomerang:
      p.visible = !a.away;
      if (a.away) {
        const arm = bump(a.handT, A.throwS) * move;
        vm.pitch += arm * A.throwPitchRad;
        vm.offsetZ += arm * A.throwZM;
      } else vm.offsetZ += bump(a.handT, A.catchS) * A.catchZM * move;
      break;
  }
}

/** As torradas: pulam no tiro; na recarga as velhas voam para fora, as novas descem na fenda e pulam no fim. */
function toast(a: AnimM14, s: AnimM14Sample, p: ViewmodelPartPose, move: number, jump: number): void {
  const r = s.reload;
  if (r < 0) {
    p.y = Math.max(-0.5, a.hop.x * A.toastTexels * move) * TX;
    return;
  }
  if (r < A.toastOutAt) {
    const u = r / A.toastOutAt;
    p.y = A.toastFlyTexels * TX * u * (2 - u) * jump;
    p.pitch = u * 1.2 * move;
    p.scaleX = p.scaleY = p.scaleZ = 1 - u;
  } else if (r <= A.toastInAt) p.visible = false;
  else {
    const u = Math.min(1, (r - A.toastInAt) / (A.toastDownAt - A.toastInAt));
    p.y = (A.toastFlyTexels * (1 - u) * (1 - u) * jump - 2 * u) * TX;
    p.scaleX = p.scaleY = p.scaleZ = Math.min(1, u / A.toastGrow);
  }
}

/** A marretada: desce rápido, a cabeça achata na batida (com um tremelique de borracha) e o braço volta. */
function hammer(a: AnimM14, p: ViewmodelPartPose, vm: ViewmodelDesc, move: number, reduced: boolean): void {
  const t = a.shotT;
  if (t > A.hammerBackS) return;
  const down =
    t < A.hammerDownS ? smoothstep(0, A.hammerDownS, t) : 1 - smoothstep(A.hammerDownS * 2, A.hammerBackS, t);
  vm.pitch += down * A.hammerPitchRad * move;
  const u = (t - A.hammerDownS) / A.squashS;
  if (u < 0 || u > 1) return;
  const wobble = reduced ? (1 - u) * 0.5 : (1 - u) * Math.cos(u * TAU * 1.5);
  // A cabeça é inclinada no plano YZ: escalas diferentes em Y e Z a entortariam.
  p.scaleY = p.scaleZ = 1 - A.squash * wobble;
  p.scaleX = 1 + A.squash * 0.5 * wobble;
}

/** O chiclete grudado: quanto do branco aparece `t` s depois de grudar (pisca cada vez mais rápido até `fuseS`). */
export function gumdropFlash(t: number, fuseS: number, reduced: boolean): number {
  if (!(t >= 0) || !(fuseS > 0)) return 0;
  const u = Math.min(1, t / fuseS);
  // Reduzir efeitos: clareia aos poucos, sem piscar.
  if (reduced) return u * 0.7;
  // 3 piscadas em `fuseS`: 1 na primeira metade e 2 na segunda (mais que isto vira estrobo).
  return Math.sin(TAU * (u + 2 * u * u)) > 0 ? 0.35 + 0.65 * u : 0;
}

/** O giro do bumerangue em voo (rad/s, em volta do eixo de pé). */
export function boomerangSpin(timeS: number, reduced: boolean): number {
  return (timeS * (reduced ? 7 : 19)) % TAU;
}

/** A inclinação do disco do bumerangue em voo (rad, ~35°): deitado na altura do olho ele era uma linha para quem jogou. */
export const BOOMERANG_TILT_RAD = 0.6;
