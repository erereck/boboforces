import { ENTITY_FLAG, ENTITY_KIND, FORTRESS, type SimView } from '@boboforces/sim';

/**
 * M13 (Q1b, revisão): o que o usar faz perto que não tinha aviso de interagir (e, sem aviso, o USAR do toque nunca
 * aparecia). As mesmas regras da sim:
 * - **o gerador da Fortaleza** (`fortressSystem`): o bobo do time 0 de pé, a até `FORTRESS.repairReachM` no plano e
 *   1,5 m na altura, com o gerador abaixo da vida máxima, conserta segurando o usar;
 * - **o kit do Royale** (`royaleSystem`): com kit e abaixo da vida máxima, segurar o usar longe de uma arma cura (a
 *   plaquinha "SEGURE: CURAR" só aparece abaixo de 70%, mas o USAR do toque precisa aparecer sempre que dá).
 */
export const USE_NEAR = {
  /** O USAR fica à mostra (apagado e sem aceitar aperto) por este tempo depois de o aviso sumir (não pisca na borda). */
  ghostS: 0.25,
} as const;

/** O bobo `e` pode consertar o gerador da Fortaleza agora (segurando o usar)? */
export function generatorRepairNear(v: SimView, e: number): boolean {
  const f = v.fortress;
  if (f === null || e < 0 || e >= v.count || v.alive[e] !== 1) return false;
  if (v.kind[e] !== ENTITY_KIND.bobo || v.team[e] !== 0) return false;
  if ((v.flags[e]! & (ENTITY_FLAG.dead | ENTITY_FLAG.downed)) !== 0) return false;
  if (f.hp[0]! >= f.maxHp) return false;
  const e3 = e * 3;
  const dx = v.position[e3]! - f.x;
  const dz = v.position[e3 + 2]! - f.z;
  const dy = Math.abs(v.position[e3 + 1]! - f.y);
  return dx * dx + dz * dz <= FORTRESS.repairReachM * FORTRESS.repairReachM && dy < 1.5;
}

/** O bobo `e` pode usar um kit do Royale agora (tem kit, está abaixo da vida máxima e não está curando)? */
export function royaleHealAvailable(v: SimView, e: number, health: number, maxHealth: number): boolean {
  if (e < 0 || e >= v.count) return false;
  return v.heals[e]! > 0 && v.healTicks[e] === 0 && health < maxHealth;
}

/**
 * O estado do USAR (o `TouchFit.hidden` dele): 0 à mostra (há o que usar, ou o dedo segura), 2 apagado e sem aceitar
 * aperto (o aviso sumiu há menos de `ghostS`), 1 escondido. `sinceS` é o tempo desde o último quadro com o que usar.
 */
export function useButtonState(wanted: boolean, held: boolean, sinceS: number): number {
  if (wanted || held) return 0;
  return sinceS < USE_NEAR.ghostS ? 2 : 1;
}
