// M14 (frente S): os sons do Gun Game. A cena diz o que mudou (um nível, o líder) e este módulo escolhe o som; quem
// chama é a frente da tela. Tudo toca na cabeça, no canal dos efeitos.
import type { MatchSoundId } from './sound-bank-m14.ts';

/** Os números (revisáveis). */
export const GUN_GAME_SOUND = {
  /** Da 1ª subida (dó central, 262 Hz) à última (dó duas oitavas acima, 1.047 Hz): em semitons. */
  spanSemis: 24,
  /** Na escada curta, a subida não pula mais que isto por nível (graus da escala). */
  maxDegrees: 2,
  /** O líder espera o som de subir acabar (s). */
  leaderWaitS: 0.5,
  /** Mais alto quando o líder é você. */
  leaderOwnGain: 1.4,
  /** Quanto dura a fanfarra da sua última arma (s): o aviso de que outro chegou à dele não toca por cima. */
  lastS: 1.35,
} as const;

/** Os semitons dos sete graus da escala maior. */
const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
/** Os graus das duas oitavas. */
const DEGREES = 14;

/**
 * Quantos semitons acima do dó central soa a subida para o degrau `to` (0 = a primeira arma) de uma escada de `levels`
 * armas: anda pela escala maior, um grau ou mais por nível, e chega a duas oitavas no penúltimo degrau (o último tem a
 * fanfarra dele). Com mais de 16 armas não há grau para todo mundo: sobe em passos iguais.
 */
export function levelSemis(to: number, levels: number): number {
  const steps = Math.max(1, levels - 3);
  const k = Math.max(0, Math.min(steps, to - 1));
  if (steps > DEGREES) return (GUN_GAME_SOUND.spanSemis * k) / steps;
  const degree = Math.min(Math.round((k * DEGREES) / steps), k * GUN_GAME_SOUND.maxDegrees);
  return 12 * Math.floor(degree / 7) + MAJOR[degree % 7]!;
}

/** O que o módulo usa da mixagem da partida (`scene/sound.ts`). */
export interface GunGameSoundPort {
  /** Na cabeça, com o cooldown do som. */
  flat(id: MatchSoundId, nowS: number, volume: number, rate: number): void;
}

export interface GunGameSound {
  /**
   * Um bobo passou do degrau `from` para o `to` (0 = a primeira arma; `levels` armas na escada). `local`: joga nesta
   * tela. Uma chamada por bobo e por tick, com o nível de antes e o de depois do tick inteiro: dois abates juntos, ou o
   * empurrãozinho que sobe 2, são uma subida só (em duas chamadas, a segunda cai no cooldown e o tom sai o do meio);
   * quem subiu e caiu no mesmo tick não mudou.
   *
   * Toca: subir (a cada nível mais agudo), cair, a última arma na sua mão, e o aviso para todos de que alguém chegou à
   * última. O degrau que ganha a partida (`to` ≥ `levels`) fica com a vinheta.
   */
  level(from: number, to: number, levels: number, local: boolean, nowS: number): void;
  /** O líder mudou (`local`: agora é alguém desta tela). Discreto, e depois do som de subir. */
  leader(local: boolean, nowS: number): void;
  /** 1x por frame (o `frame()` dos sons da partida já chama). */
  frame(nowS: number): void;
}

export function createGunGameSound(port: GunGameSoundPort): GunGameSound {
  let leaderAt = Infinity;
  let leaderLocal = false;
  let busyUntil = -Infinity;
  /** Alguém dos outros chegou à última (o aviso sai no `frame`, depois de saber se você também chegou). */
  let knifeDue = false;
  let lastUntil = -Infinity;

  return {
    level(from, to, levels, local, nowS) {
      if (to === from || to >= levels) return;
      if (to < from) {
        if (local) port.flat('gungame-cai', nowS, 1, 1);
      } else if (to === levels - 1) {
        if (local) {
          port.flat('gungame-ultima', nowS, 1, 1);
          lastUntil = nowS + GUN_GAME_SOUND.lastS;
        } else knifeDue = true;
      } else if (local) {
        const s = levelSemis(to, levels);
        const high = s >= 12;
        port.flat(high ? 'gungame-sobe-agudo' : 'gungame-sobe', nowS, 1, 2 ** ((high ? s - 12 : s) / 12));
      } else return;
      if (local || to === levels - 1) busyUntil = nowS + GUN_GAME_SOUND.leaderWaitS;
    },
    leader(local, nowS) {
      leaderLocal = local;
      leaderAt = Math.max(nowS, busyUntil);
    },
    frame(nowS) {
      if (knifeDue) {
        knifeDue = false;
        if (nowS >= lastUntil) port.flat('gungame-faca', nowS, 1, 1);
      }
      // O som de subir pode chegar depois do líder no mesmo tick: espera por ele também.
      if (nowS < leaderAt || nowS < busyUntil) return;
      leaderAt = Infinity;
      port.flat('gungame-lider', nowS, leaderLocal ? GUN_GAME_SOUND.leaderOwnGain : 1, leaderLocal ? 1.12 : 1);
    },
  };
}
