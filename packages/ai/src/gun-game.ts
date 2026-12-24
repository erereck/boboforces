import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import {
  ENTITY_FLAG,
  ENTITY_KIND,
  ladderLevel,
  onLastRung,
  type SimView,
  WEAPON_SLOT,
  weaponDef,
} from '@boboforces/sim';
import { AI_GUN_GAME, AI_KNIFE, aiWeaponUse } from './config.ts';
import type { AiContext } from './context.ts';
import type { SoldierBrain } from './soldier.ts';

/**
 * M14 (G): o soldado no Gun Game (`SimView.ladder`): a arma do nível na mão, e a faca (sempre do lado) só quando vale a
 * pena. Colado no alvo, qualquer bot saca (como no Warfare). Do N1 em diante, também um pouco mais longe com o alvo de
 * costas (a facada nas costas mata), com o pente vazio e com a arma que não presta de perto (a sniper, a besta, o foguete). De
 * escopeta, só com o pente vazio (com um cartucho que seja, ela ganha da faca; a Big Sneeze, que só empurra, não conta:
 * `closeKill`). Sem alvo à vista, a mão volta à arma do nível: depois da facada ninguém fica na faca.
 */

/** O slot da arma do nível de `e`. */
export function ladderSlot(view: SimView, e: number): number {
  return weaponDef(view.ladder!.weapons[ladderLevel(view, e)]!)?.slot ?? WEAPON_SLOT.primary;
}

/** O alvo `t` está de costas para `e` (o mesmo lado da facada nas costas, com folga)? */
function turnedAway(view: SimView, e: number, t: number): boolean {
  const dx = view.position[t * 3]! - view.position[e * 3]!;
  const dz = view.position[t * 3 + 2]! - view.position[e * 3 + 2]!;
  const d = Math.sqrt(dx * dx + dz * dz);
  return d > 1e-3 && (-Math.sin(view.yaw[t]!) * dx - Math.cos(view.yaw[t]!) * dz) / d > AI_GUN_GAME.behindCos;
}

/** O slot do bot `e` com o alvo a `dist` m (o `chooseSlot` do Gun Game). */
export function chooseLadderSlot(view: SimView, b: SoldierBrain, e: number, dist: number): void {
  const rung = ladderSlot(view, e);
  const k = e * WEAPON_SLOT_COUNT;
  const def = weaponDef(view.loadout[k + rung]!);
  const knife = weaponDef(view.loadout[k + WEAPON_SLOT.melee]!) !== null;
  if (rung === WEAPON_SLOT.melee || def === null || !knife) {
    b.wantSlot = rung;
    return;
  }
  const use = aiWeaponUse(def);
  const empty = def.clipSize > 0 && view.slotClip[k + rung] === 0;
  if (use.closeKill === true && !empty) {
    b.wantSlot = rung;
    return;
  }
  let reach: number = AI_KNIFE.switchM;
  if (b.intelligence.level >= 1) {
    if (empty || (view.flags[e]! & ENTITY_FLAG.reloading) !== 0) reach = Math.max(reach, AI_GUN_GAME.emptyM);
    if (use.pistolBelowM > 0 || use.ladderM !== undefined) reach = Math.max(reach, AI_GUN_GAME.awkwardM);
    if (turnedAway(view, e, b.target)) reach = Math.max(reach, AI_GUN_GAME.behindM);
  }
  // Com a faca na mão, uma folga antes de largar (a recarga pela metade também conta como pente vazio até acabar).
  if (b.wantSlot === WEAPON_SLOT.melee) reach += AI_GUN_GAME.keepM;
  b.wantSlot = dist < reach ? WEAPON_SLOT.melee : rung;
}

/**
 * Quem o passeio do bot `e` vai caçar: o inimigo mais perto que está no último degrau (todo mundo é avisado de quem
 * chegou nele), com a chance da inteligência (o N0, nunca). -1 = ninguém, o passeio de sempre.
 */
export function ladderPrey(c: AiContext, b: SoldierBrain, e: number): number {
  const view = c.view!;
  let prey = -1;
  let best = Infinity;
  for (let i = 0; i < view.count; i++) {
    if (view.kind[i] !== ENTITY_KIND.bobo || !onLastRung(view, i) || !c.living(i) || !c.hostile(e, i)) continue;
    const dx = view.position[i * 3]! - view.position[e * 3]!;
    const dz = view.position[i * 3 + 2]! - view.position[e * 3 + 2]!;
    const d2 = dx * dx + dz * dz;
    if (d2 >= best) continue;
    best = d2;
    prey = i;
  }
  return prey >= 0 && b.rng.chance(AI_GUN_GAME.huntChance[b.intelligence.level] ?? 0) ? prey : -1;
}
