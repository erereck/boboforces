/**
 * M13 (C1, pedido do Erick em 19/12/2026): a corrida com dois toques para a frente e a que não cai numa parada curta.
 * Lógica pura (sem relógio: o `dt` vem do mapeador), um estado por mapeador (cada jogador do sofá tem o seu). A
 * corrida continua indo no bit `sprint` do `InputFrame` (nada muda na sim nem no protocolo); a sim decide se corre.
 */

/** Os tempos e limiares (revisáveis). */
export const SPRINT_ASSIST = {
  /** Do 1º soltar (de volta ao centro) ao 2º apertar para a frente (s): dois toques nesse tempo ligam a corrida. */
  doubleTapS: 0.3,
  /** O 1º toque é curto: a frente segurada até isto (s). Andar um tempo e parar não arma o toque duplo. */
  firstTapMaxS: 0.25,
  /** A parada curta (s): parado até isto e de volta para a frente, a corrida guardada continua. */
  graceS: 0.4,
  /**
   * Andando sem frente (de lado, para trás) por mais que isto (s), a corrida guardada cai. Menos, não: soltar o W+D com
   * o W um quadro antes do D (ou o analógico voltando da diagonal) passa um instante "de lado".
   */
  sideDropS: 0.1,
  /** "Para a frente" liga a partir disto (o empurrão do toque) e desliga abaixo de `forwardOff`. */
  forwardOn: 0.7,
  /** O mesmo limiar em que a corrida alternada soltava (refino R1, #79). */
  forwardOff: 0.3,
  /**
   * O centro: o movimento abaixo disto (módulo). Soltar a frente só conta como 1º toque voltando ao centro (girar o
   * analógico pela borda, ou trocar o W pelo A, não); acima, sem frente, é andar de lado ou para trás.
   */
  idle: 0.3,
} as const;

export interface SprintAssistState {
  /** Para a frente agora (com a histerese de `forwardOn`/`forwardOff`). */
  forward: boolean;
  /** Segundos com a frente segurada (o 1º toque só conta curto). */
  forwardS: number;
  /** Houve um 1º toque válido (curto e de volta ao centro) e a janela do 2º está aberta. */
  armed: boolean;
  /** Segundos desde que o 1º toque soltou. */
  sinceRelease: number;
  /** Segundos sem frente com a corrida guardada (a parada curta) e, deles, andando de lado ou para trás. */
  stoppedS: number;
  sideS: number;
}

export function createSprintAssist(): SprintAssistState {
  return { forward: false, forwardS: 0, armed: false, sinceRelease: 0, stoppedS: 0, sideS: 0 };
}

/** Zera os toques e a parada curta (a volta da pausa, a troca de dispositivo). */
export function resetSprintAssist(a: SprintAssistState): void {
  a.forward = false;
  a.forwardS = 0;
  a.armed = false;
  a.sinceRelease = 0;
  a.stoppedS = 0;
  a.sideS = 0;
}

/**
 * Anda o "para a frente" um quadro (o movimento do quadro, −1..1) e diz se este quadro é o 2º toque: a frente curta
 * (até `firstTapMaxS`), de volta ao centro, e a frente de novo até `doubleTapS` depois. Sem tempo (`dt` 0: a pausa, que
 * lê os botões com o relógio parado), não anda nem dispara.
 */
export function stepDoubleTap(a: SprintAssistState, moveX: number, moveY: number, dt: number): boolean {
  if (dt <= 0) return false;
  const was = a.forward;
  const now = was ? moveY >= SPRINT_ASSIST.forwardOff : moveY >= SPRINT_ASSIST.forwardOn;
  a.forward = now;
  const centered = moveX * moveX + moveY * moveY < SPRINT_ASSIST.idle * SPRINT_ASSIST.idle;
  if (now) {
    if (was) {
      a.forwardS += dt;
      return false;
    }
    const tapped = a.armed && a.sinceRelease + dt <= SPRINT_ASSIST.doubleTapS;
    a.armed = false;
    a.forwardS = dt;
    return tapped;
  }
  if (was) {
    a.armed = centered && a.forwardS <= SPRINT_ASSIST.firstTapMaxS;
    a.sinceRelease = 0;
  } else if (a.armed) {
    a.sinceRelease += dt;
    if (!centered || a.sinceRelease > SPRINT_ASSIST.doubleTapS) a.armed = false;
  }
  return false;
}

/** O que acontece com a corrida guardada neste quadro. */
export const SPRINT_KEEP = { run: 0, stopped: 1, drop: 2 } as const;
export type SprintKeep = (typeof SPRINT_KEEP)[keyof typeof SPRINT_KEEP];

/**
 * A corrida guardada (a alternada, a dos dois toques) num quadro com o movimento `moveX`/`moveY`: para a frente,
 * continua (`run`); sem frente, conta a parada curta (`stopped`); passou de `graceS`, ou andou de lado ou para trás por
 * mais de `sideDropS`, cai (`drop`).
 */
export function stepSprintKeep(a: SprintAssistState, moveX: number, moveY: number, dt: number): SprintKeep {
  if (moveY >= SPRINT_ASSIST.forwardOff) {
    a.stoppedS = 0;
    a.sideS = 0;
    return SPRINT_KEEP.run;
  }
  a.stoppedS += dt;
  if (moveX * moveX + moveY * moveY >= SPRINT_ASSIST.idle * SPRINT_ASSIST.idle) a.sideS += dt;
  else a.sideS = 0;
  if (a.stoppedS > SPRINT_ASSIST.graceS || a.sideS > SPRINT_ASSIST.sideDropS) {
    a.stoppedS = 0;
    a.sideS = 0;
    return SPRINT_KEEP.drop;
  }
  return SPRINT_KEEP.stopped;
}
