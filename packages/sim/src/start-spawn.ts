import { BOT_CONTROLLER_BASE } from './constants.ts';
import type { SimContext } from './context.ts';
import { ENTITY_FLAG, ENTITY_KIND } from './entity.ts';
import { startYawAwayFromMates, type FacingMate } from './spawn-facing.ts';

/**
 * M13 (Q5): a largada sem aliado na cara (na largada da partida, `sim.ts` `initialSpawn`, e na de cada rodada,
 * `rounds.ts` `roundSpawn`).
 *
 * `startPointSlot`: o k-ésimo membro de um time (os `humans` primeiros são humanos, como na `expandRecipe`) vai para o
 * k-ésimo de `n` pontos do time. Com mais gente que pontos (8 contra 8 nos mapas de 6 pontos por time), quem sobra:
 * - volta para os pontos dos bots (`humans` .. `n − 1`), nunca para o de um humano (o bot nascia dentro da câmera);
 * - com tantos humanos quanto pontos ou mais (só por receita: a Horda armada de 4 humanos num mapa de 4 pontos), vai
 *   para os pontos sem time (devolve −1; quem chama escolhe um deles); o mapa sem ponto sem time cai no `k % n` (aí o
 *   excedente divide ponto com um humano: é o limite).
 */
export function startPointSlot(k: number, n: number, humans: number): number {
  if (k < n) return k;
  if (humans <= 0) return k % n;
  if (humans < n) return humans + ((k - n) % (n - humans));
  return -1;
}

/**
 * M13 (Q5): depois de todo mundo posto na largada, cada HUMANO de time que nasceria olhando a nuca de um aliado a menos
 * de `SPAWN_FACING.keepM` vira para outro rumo (`startYawAwayFromMates`: nunca com a vista do cenário pior que a do rumo
 * do ponto). Os bots e o respawn ficam com o rumo do ponto. Fora do FFA, do Juggernaut (todo mundo espalhado) e do
 * Royale (o esquadrão nasce junto de propósito). Aloca só aqui, na largada.
 */
export function faceStartAwayFromMates(ctx: SimContext): void {
  if (ctx.ffa || ctx.royale !== null || ctx.party.jugg !== null) return;
  const s = ctx.s;
  const live = (e: number): boolean =>
    s.alive[e] === 1 && s.kind[e] === ENTITY_KIND.bobo && (s.flags[e]! & ENTITY_FLAG.dead) === 0;
  const mates: FacingMate[] = [];
  for (let e = 0; e < s.count; e++) {
    if (!live(e) || s.controller[e]! >= BOT_CONTROLLER_BASE) continue;
    mates.length = 0;
    for (let j = 0; j < s.count; j++) {
      if (j === e || !live(j) || s.team[j] !== s.team[e]) continue;
      mates.push({ x: s.position[j * 3]!, y: s.position[j * 3 + 1]!, z: s.position[j * 3 + 2]! });
    }
    const yaw = startYawAwayFromMates(
      ctx.grid,
      ctx.blocks,
      ctx.colliders,
      ctx.playArea,
      s.position[e * 3]!,
      s.position[e * 3 + 1]!,
      s.position[e * 3 + 2]!,
      s.yaw[e]!,
      mates,
    );
    s.yaw[e] = yaw;
    s.prevYaw[e] = yaw;
  }
}
