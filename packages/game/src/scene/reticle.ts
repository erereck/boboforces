import { ENTITY_FLAG, ENTITY_KIND, type SimView } from '@boboforces/sim';
import { BLOCK_FLAG, createRayHit, raycastGrid } from '@boboforces/world';
import { rayBody } from './third-person.ts';

/**
 * M13 (Q1b): a retícula que reage. Ela já abre com o espalhamento, o movimento e o coice (`HudModel.spread`) e já marca
 * o acerto (o X do hitmarker e o de abate); o que faltava é ficar na cor de perigo sobre um inimigo ao alcance. Sem dar
 * vantagem de visão: o raio é o da retícula (o da câmera, como o tiro em 3ª pessoa), para no primeiro bloco que
 * segura a vista OU a bala, no primeiro corpo (um colega na frente tapa), só até o alcance da arma e da visão, e o
 * invisível do caos não conta. A cor segura um pouquinho depois de sair do alvo (`holdS`; com Reduzir efeitos,
 * `reducedHoldS`: no máximo 3 trocas por segundo), para não piscar na borda do corpo. Puro e sem alocar.
 */
export const RETICLE = {
  holdS: 0.12,
  reducedHoldS: 0.34,
  /** Revisão: só até esta fração da visão (perto dela o boneco some na neblina e a retícula não pode entregar). */
  farFrac: 0.8,
} as const;

/**
 * Revisão: onde o raio da retícula para: o que segura a vista ou a bala e, só para ela (a sim não muda), a folhagem que
 * balança (arbusto, capim alto, flores: o inimigo agachado no arbusto não acende a retícula).
 */
const RETICLE_STOP = BLOCK_FLAG.blocksSight | BLOCK_FLAG.blocksBullets | BLOCK_FLAG.swaysInWind;

export interface ReticleState {
  /** A retícula está na cor de perigo agora. */
  danger: boolean;
  /** Segundos desde que o raio saiu do inimigo (a cor ainda segura até `holdS`). */
  offS: number;
  /** Segundos desde a última troca de cor (com Reduzir efeitos, nenhuma troca antes de `reducedHoldS`). */
  sinceS: number;
}

export function createReticleState(): ReticleState {
  // A primeira troca vale na hora (o relógio da última troca começa "há muito tempo").
  return { danger: false, offS: 0, sinceS: 1e9 };
}

const hit = createRayHit();

/** Inimigo de `self` pela regra da sim: zumbi contra bobo; entre bobos, FFA ou times diferentes. */
function hostile(view: SimView, self: number, j: number, ffa: boolean): boolean {
  const za = view.kind[self] === ENTITY_KIND.zombie;
  const zb = view.kind[j] === ENTITY_KIND.zombie;
  if (za || zb) return za !== zb;
  return ffa || view.team[self] !== view.team[j];
}

/**
 * O primeiro corpo no raio da retícula é um inimigo vivo e à vista, a até `maxM`? O raio sai da câmera (cx, cy, cz),
 * começando no plano do olho (ex, ey, ez; em 1ª pessoa a câmera é o olho), na direção (yaw, pitch). `hidden[j]` = 1
 * tira o bobo `j` (o invisível do caos).
 */
export function enemyAtReticle(
  view: SimView,
  self: number,
  ffa: boolean,
  ex: number,
  ey: number,
  ez: number,
  cx: number,
  cy: number,
  cz: number,
  yaw: number,
  pitch: number,
  maxM: number,
  hidden: Uint8Array | null,
): boolean {
  if (self < 0 || maxM <= 0) return false;
  const cp = Math.cos(pitch);
  const fx = -Math.sin(yaw) * cp;
  const fy = Math.sin(pitch);
  const fz = -Math.cos(yaw) * cp;
  const depth = Math.max(0, (ex - cx) * fx + (ey - cy) * fy + (ez - cz) * fz);
  const ox = cx + fx * depth;
  const oy = cy + fy * depth;
  const oz = cz + fz * depth;
  raycastGrid(view.world, view.blocks, ox, oy, oz, fx, fy, fz, maxM, RETICLE_STOP, hit, view.colliders);
  let t = hit.hit ? hit.distance : maxM;
  let best = -1;
  for (let j = 0; j < view.count; j++) {
    if (j === self || view.alive[j] !== 1) continue;
    const kind = view.kind[j]!;
    if (kind !== ENTITY_KIND.bobo && kind !== ENTITY_KIND.zombie) continue;
    if ((view.flags[j]! & ENTITY_FLAG.dead) !== 0) continue;
    if (hidden !== null && j < hidden.length && hidden[j] === 1) continue;
    const tj = rayBody(view, j, ox, oy, oz, fx, fy, fz, t);
    if (tj >= 0 && tj < t) {
      t = tj;
      best = j;
    }
  }
  return best >= 0 && hostile(view, self, best, ffa);
}

/**
 * Um quadro da cor: `onEnemy` é o `enemyAtReticle` de agora. Acende na hora (o inimigo entrou na mira) e apaga depois
 * de `holdS` fora; com Reduzir efeitos, também não troca antes de `reducedHoldS` da última troca. Devolve a cor de
 * perigo.
 */
export function stepReticle(st: ReticleState, onEnemy: boolean, dt: number, reduce: boolean): boolean {
  st.sinceS += dt;
  st.offS = onEnemy ? 0 : st.offS + dt;
  const want = onEnemy || (st.danger && st.offS < RETICLE.holdS);
  if (want !== st.danger && (!reduce || st.sinceS >= RETICLE.reducedHoldS)) {
    st.danger = want;
    st.sinceS = 0;
  }
  return st.danger;
}
