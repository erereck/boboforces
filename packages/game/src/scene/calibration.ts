/**
 * M2 (fase 5f): "Calibrar mira" (gameplay.md §2.5): 3 alvos aparecem, um de cada vez, em direções espalhadas em volta
 * de onde o jogador olhava; ele mira e atira. Para cada alvo o jogo mede o primeiro movimento até ele:
 * - **passou**: a mira cruzou o alvo (o erro mudou de lado) por mais de `CALIBRATION.overshootDeg` antes do acerto;
 * - **não chegou**: a primeira parada (giro abaixo de `stopDegS`) ficou a mais de `undershootFrac` do caminho.
 * Dois "passou" pedem sensibilidade menor (×0,85); dois "não chegou", maior (×1,2); senão, fica. Puro e sem alocação
 * por frame: a cena entrega o olhar (yaw/pitch em rad) e o gatilho.
 *
 * M13 (Q1b): os alvos nascem DENTRO da área útil da vista, com folga: cada um a partir de onde a mira está quando ele
 * aparece (o anterior acertado), numa fração do espaço livre até a borda (`CalibrationFit`, as tangentes do ângulo até
 * a borda útil de cada lado: o campo de visão, a proporção da tela, a faixa das plaquinhas e, no toque, a coluna dos
 * botões). Antes eram ângulos fixos a partir do olhar inicial (40°, −55°, 85°): no celular 2:1 e no 4:3 eles nasciam
 * colados na borda, meio cortados, ou fora da tela. O lado com pouco espaço (a coluna dos botões de toque) cede para o
 * outro.
 */
export const CALIBRATION = {
  /**
   * Os alvos em fração do espaço livre a partir da mira: [lado, altura] (positivo = esquerda / cima; o lado com menos
   * de `sideMinShare` do espaço do outro troca de sinal).
   */
  targets: [
    [0.55, 0.25],
    [-0.75, -0.2],
    [0.85, 0.35],
  ] as readonly (readonly [number, number])[],
  /** Folgas da área útil: dos lados, em cima (placar e feed) e embaixo (vida, munição), em fração da vista. */
  marginX: 0.12,
  marginTop: 0.24,
  marginBottom: 0.3,
  sideMinShare: 0.5,
  /** Acerto: o gatilho com a mira a menos disto do alvo. */
  hitDeg: 2.5,
  overshootDeg: 2,
  stopDegS: 12,
  undershootFrac: 0.25,
  /** Antes de começar a contar a parada (ainda reagindo ao alvo novo). */
  reactS: 0.15,
  smaller: 0.85,
  larger: 1.2,
} as const;

const DEG = Math.PI / 180;

/**
 * M13 (Q1b): o espaço livre da vista a partir do centro, como a tangente do ângulo até a borda útil de cada lado (para
 * a projeção, a tangente anda reto na tela).
 */
export interface CalibrationFit {
  tanLeft: number;
  tanRight: number;
  tanUp: number;
  tanDown: number;
}

/** Sem a vista (os testes): 45° para cada lado e 25° para cima e para baixo. */
export const CALIBRATION_DEFAULT_FIT: Readonly<CalibrationFit> = {
  tanLeft: 1,
  tanRight: 1,
  tanUp: Math.tan((25 * Math.PI) / 180),
  tanDown: Math.tan((25 * Math.PI) / 180),
};

/**
 * M13 (Q1b): o espaço livre de uma vista de `width`×`height` px com o campo de visão vertical `fovY` (rad), tirando as
 * folgas de `CALIBRATION` e as colunas dos botões de toque (`reserveLeft`/`reserveRight`, px a partir da borda).
 */
export function calibrationFit(
  fovY: number,
  width: number,
  height: number,
  reserveLeft: number,
  reserveRight: number,
  out: CalibrationFit,
): CalibrationFit {
  const tanY = Math.tan(fovY / 2);
  const tanX = (tanY * width) / Math.max(1, height);
  const hw = Math.max(1, width / 2);
  const hh = Math.max(1, height / 2);
  const mx = CALIBRATION.marginX * width;
  const share = (free: number, half: number): number => Math.max(0.05, Math.min(1, free / half));
  out.tanLeft = tanX * share(hw - Math.max(mx, reserveLeft), hw);
  out.tanRight = tanX * share(hw - Math.max(mx, reserveRight), hw);
  out.tanUp = tanY * share(hh - CALIBRATION.marginTop * height, hh);
  out.tanDown = tanY * share(hh - CALIBRATION.marginBottom * height, hh);
  return out;
}

export interface CalibrationState {
  /** Alvo atual (0..2); 3 = terminou. */
  index: number;
  /** M13 (Q1b): de onde o alvo atual sai (a mira quando ele apareceu) e o espaço livre da vista. */
  baseYaw: number;
  basePitch: number;
  readonly fit: Readonly<CalibrationFit>;
  /** Erro inicial do alvo atual (rad) e a direção dele (unitária). */
  e0: number;
  dirYaw: number;
  dirPitch: number;
  /** Já parou uma vez (a 1ª parada conta) e o tempo desde que o alvo apareceu. */
  stopped: boolean;
  elapsedS: number;
  lastYaw: number;
  lastPitch: number;
  overshoot: boolean;
  undershoot: boolean;
  overshoots: number;
  undershoots: number;
}

function wrap(a: number): number {
  let x = a;
  while (x > Math.PI) x -= 2 * Math.PI;
  while (x < -Math.PI) x += 2 * Math.PI;
  return x;
}

/**
 * O alvo `i` (yaw, pitch em rad), a partir da mira de quando o alvo atual apareceu (vale para o `index` de agora). M13
 * (Q1b): na fração do espaço livre (`CalibrationFit`); o lado apertado cede para o outro.
 */
export function calibrationTarget(st: CalibrationState, i: number, out: Float64Array): void {
  const t = CALIBRATION.targets[i]!;
  const f = st.fit;
  let side = t[0];
  const room = side > 0 ? f.tanLeft : f.tanRight;
  const other = side > 0 ? f.tanRight : f.tanLeft;
  if (room < other * CALIBRATION.sideMinShare) side = -side;
  const tanSide = Math.abs(side) * (side > 0 ? f.tanLeft : f.tanRight);
  const tanUp = Math.abs(t[1]) * (t[1] > 0 ? f.tanUp : f.tanDown);
  out[0] = wrap(st.baseYaw + Math.sign(side) * Math.atan(tanSide));
  out[1] = st.basePitch + Math.sign(t[1]) * Math.atan(tanUp);
}

const scratch = new Float64Array(2);

function startTarget(st: CalibrationState, yaw: number, pitch: number): void {
  // M13 (Q1b): cada alvo sai de onde a mira está (o anterior acertado): ele nasce dentro da vista.
  st.baseYaw = yaw;
  st.basePitch = pitch;
  calibrationTarget(st, st.index, scratch);
  const dy = wrap(scratch[0]! - yaw);
  const dp = scratch[1]! - pitch;
  st.e0 = Math.hypot(dy, dp);
  st.dirYaw = st.e0 > 0 ? dy / st.e0 : 1;
  st.dirPitch = st.e0 > 0 ? dp / st.e0 : 0;
  st.stopped = false;
  st.elapsedS = 0;
  st.overshoot = false;
  st.undershoot = false;
  st.lastYaw = yaw;
  st.lastPitch = pitch;
}

export function createCalibration(
  yaw: number,
  pitch: number,
  fit: Readonly<CalibrationFit> = CALIBRATION_DEFAULT_FIT,
): CalibrationState {
  const st: CalibrationState = {
    index: 0,
    baseYaw: yaw,
    basePitch: pitch,
    fit: { ...fit },
    e0: 0,
    dirYaw: 1,
    dirPitch: 0,
    stopped: false,
    elapsedS: 0,
    lastYaw: yaw,
    lastPitch: pitch,
    overshoot: false,
    undershoot: false,
    overshoots: 0,
    undershoots: 0,
  };
  startTarget(st, yaw, pitch);
  return st;
}

/** Um frame. Devolve `true` quando o último alvo foi acertado. */
export function stepCalibration(st: CalibrationState, yaw: number, pitch: number, fire: boolean, dt: number): boolean {
  if (st.index >= CALIBRATION.targets.length) return true;
  calibrationTarget(st, st.index, scratch);
  const ey = wrap(scratch[0]! - yaw);
  const ep = scratch[1]! - pitch;
  const err = Math.hypot(ey, ep);
  // Quanto falta ao longo da direção inicial: negativo = passou do alvo.
  const along = ey * st.dirYaw + ep * st.dirPitch;
  if (along < -CALIBRATION.overshootDeg * DEG) st.overshoot = true;
  st.elapsedS += dt;
  const speed = dt > 0 ? Math.hypot(wrap(yaw - st.lastYaw), pitch - st.lastPitch) / dt : 0;
  st.lastYaw = yaw;
  st.lastPitch = pitch;
  if (!st.stopped && st.elapsedS > CALIBRATION.reactS && st.e0 > 0 && err < st.e0 * 0.97) {
    // Já saiu do lugar: a 1ª parada mede se chegou perto.
    if (speed < CALIBRATION.stopDegS * DEG) {
      st.stopped = true;
      if (along > st.e0 * CALIBRATION.undershootFrac) st.undershoot = true;
    }
  }
  if (fire && err < CALIBRATION.hitDeg * DEG) {
    if (st.overshoot) st.overshoots++;
    else if (st.undershoot) st.undershoots++;
    st.index++;
    if (st.index >= CALIBRATION.targets.length) return true;
    startTarget(st, yaw, pitch);
  }
  return false;
}

/** O ajuste sugerido: ×0,85 (passou do alvo 2 vezes ou mais), ×1,2 (não chegou 2 vezes ou mais) ou 1. */
export function calibrationFactor(st: CalibrationState): number {
  if (st.overshoots >= 2) return CALIBRATION.smaller;
  if (st.undershoots >= 2) return CALIBRATION.larger;
  return 1;
}
