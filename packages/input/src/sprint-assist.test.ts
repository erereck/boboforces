import { describe, expect, it } from 'vitest';
import {
  createSprintAssist,
  resetSprintAssist,
  SPRINT_ASSIST,
  SPRINT_KEEP,
  stepDoubleTap,
  stepSprintKeep,
  type SprintAssistState,
} from './sprint-assist.ts';

const DT = 1 / 60;

/** `frames` quadros com o movimento (x, y); devolve se algum foi o toque duplo. */
function hold(a: SprintAssistState, x: number, y: number, frames: number): boolean {
  let tapped = false;
  for (let i = 0; i < frames; i++) tapped = stepDoubleTap(a, x, y, DT) || tapped;
  return tapped;
}

describe('M13 (C1): a corrida dos dois toques e a parada curta', () => {
  it('dois toques curtos, com o centro no meio e dentro da janela, ligam; lentos, não', () => {
    const a = createSprintAssist();
    expect(hold(a, 0, 1, 5)).toBe(false);
    expect(hold(a, 0, 0, 5)).toBe(false);
    expect(hold(a, 0, 1, 1)).toBe(true);
    // Segurando, não repete.
    expect(hold(a, 0, 1, 30)).toBe(false);
    // O 2º toque depois de `doubleTapS`: não.
    resetSprintAssist(a);
    hold(a, 0, 1, 5);
    hold(a, 0, 0, Math.ceil(SPRINT_ASSIST.doubleTapS / DT) + 2);
    expect(hold(a, 0, 1, 1)).toBe(false);
  });

  it('os falsos: andar e parar um instante, girar o analógico pela borda, trocar o W pelo A', () => {
    // 5 s andando, solta 0,2 s, volta (o 1º "toque" foi longo).
    const a = createSprintAssist();
    hold(a, 0, 0.85, 300);
    hold(a, 0, 0, 12);
    expect(hold(a, 0, 0.85, 1)).toBe(false);
    // Frente → lado pela borda (0,1 s) → frente: não passou pelo centro.
    const b = createSprintAssist();
    hold(b, 0, 1, 5);
    hold(b, 1, 0, 6);
    expect(hold(b, 0, 1, 1)).toBe(false);
    // W → A (0,15 s) → W, com o W curto: o A não é o centro.
    const c = createSprintAssist();
    hold(c, 0, 1, 5);
    hold(c, -1, 0, 9);
    expect(hold(c, 0, 1, 1)).toBe(false);
    // E o 1º toque que volta ao centro mas passa pelo lado antes do 2º perde a janela.
    const d = createSprintAssist();
    hold(d, 0, 1, 5);
    hold(d, 0, 0, 2);
    hold(d, 1, 0, 2);
    expect(hold(d, 0, 1, 1)).toBe(false);
  });

  it('sem tempo (a pausa lê com dt 0), não anda nem dispara', () => {
    const a = createSprintAssist();
    for (const y of [1, 0, 1, 0, 1]) expect(stepDoubleTap(a, 0, y, 0)).toBe(false);
    expect(a.forward).toBe(false);
    expect(a.armed).toBe(false);
  });

  it('a corrida guardada: para a frente segue; parada até graceS espera; de lado por mais de sideDropS cai', () => {
    const a = createSprintAssist();
    expect(stepSprintKeep(a, 0, 1, DT)).toBe(SPRINT_KEEP.run);
    expect(stepSprintKeep(a, 0, 0, SPRINT_ASSIST.graceS / 2)).toBe(SPRINT_KEEP.stopped);
    expect(stepSprintKeep(a, 0, 1, DT)).toBe(SPRINT_KEEP.run);
    expect(a.stoppedS).toBe(0);
    expect(stepSprintKeep(a, 0, 0, SPRINT_ASSIST.graceS / 2)).toBe(SPRINT_KEEP.stopped);
    expect(stepSprintKeep(a, 0, 0, SPRINT_ASSIST.graceS)).toBe(SPRINT_KEEP.drop);
    // A diagonal que solta o W um quadro antes do D: um instante de lado não derruba.
    stepSprintKeep(a, 0, 1, DT);
    expect(stepSprintKeep(a, 1, 0, DT)).toBe(SPRINT_KEEP.stopped);
    expect(stepSprintKeep(a, 0, 0, DT)).toBe(SPRINT_KEEP.stopped);
    expect(stepSprintKeep(a, 0, 1, DT)).toBe(SPRINT_KEEP.run);
    // De lado (ou para trás) mais que `sideDropS`: cai.
    let keep: number = SPRINT_KEEP.run;
    for (let t = 0; t <= SPRINT_ASSIST.sideDropS + DT && keep !== SPRINT_KEEP.drop; t += DT) {
      keep = stepSprintKeep(a, 0, -1, DT);
    }
    expect(keep).toBe(SPRINT_KEEP.drop);
  });
});
