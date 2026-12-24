// @boboforces/sim: simulação headless (ECS-lite em typed arrays, passo fixo). Puro e determinístico: sem DOM, sem
// relógio, sem Math.random (regra 10) e sem alocação no laço quente (regra 11). Só emite eventos; nunca chama render,
// áudio ou UI.
export * from './constants.ts';
export * from './entity.ts';
export * from './config/metrics.ts';
export * from './config/movement.ts';
export * from './config/weapons.ts';
export * from './config/rules.ts';
export * from './config/nav-metrics.ts';
export * from './config/zombie.ts';
// M14 (B): os sorteios das armas novas (o loot do Royale, a Caixa, os pontos dos mapas).
export * from './config/weapon-pools.ts';
export * from './view.ts';
export * from './events.ts';
export * from './sim.ts';
export { botWeaponMask } from './weapon-rules.ts';
export * from './fixed-step.ts';
export * from './loop.ts';
export * from './map.ts';
export {
  MAX_BARRICADES,
  MAX_DOORS,
  MAX_WALL_BUYS,
  MAX_BOX_SPOTS,
  MAX_PERK_MACHINES,
  BOX,
  type BarricadeDef,
  type BoxSpotDef,
  type PerkMachineDef,
  type BarricadeOutside,
  type DoorDef,
  type WallBuyDef,
} from './map-objects.ts';
export {
  expandRecipe,
  isFfaMode,
  isWarfareMode,
  matchLimits,
  type ControllerSlot,
  type MatchLimits,
} from './recipe.ts';
// M6 (fase 1): o Domination.
export { ControlPoints, DOMINATION, type ControlPointDef, type ControlPointsView } from './systems/domination.ts';
export { JUGG_FIXED, JUGGERNAUT, juggernautHp } from './systems/party.ts';
// M14 (G): o Gun Game.
export {
  GUN_GAME,
  ladderLeader,
  ladderLevel,
  ladderTop,
  onLastRung,
  type LadderReason,
  type LadderView,
} from './systems/gun-game.ts';
// M7 (fase 0): as rodadas.
export { ROUND, ROUND_PHASE, ROUND_UNDECIDED } from './systems/rounds.ts';
// M7 (fase 2): o BoboStrike.
export {
  BOMB,
  STRIKE,
  STRIKE_BUY_BASE,
  STRIKE_DATA,
  STRIKE_SHOP,
  attackers as strikeAttackers,
  type StrikeItemId,
} from './systems/strike.ts';
// M7 (fase 6): o Bobo Royale Mini.
export {
  CIRCLE,
  isRoyaleItem,
  lootSlotFree,
  pickupPrimary,
  pickupSpent,
  royaleSwapSlot,
  pickupWeapon,
  royaleKillAmmo,
  ROYALE,
  ROYALE_AMMO_BASE,
  ROYALE_UNDECIDED,
  ZONE,
  zoneDps,
} from './systems/royale.ts';
export { CHAOS_MODS, mapGravityLevels, MOD } from './systems/chaos.ts';
// M11 (fase 4): as armas no mapa.
export { mapWeaponsDropPrimary, type MapWeaponSpotDef } from './systems/map-weapons.ts';
// M11 (fase 4, revisão): a casa dos times 2 e 3 do Sandbox (o `mapc` confere as armas no mapa longe dela).
export { sandboxSpawns } from './systems/sandbox.ts';
export { FORTRESS } from './systems/fortress.ts';
export {
  aimPointLocal,
  aimPointWorld,
  ARM_HIT_CUT_M,
  bindFigureTable,
  bodyPartAtHeight,
  boundFigureTable,
  CHAOS_SCALE,
  CHAOS_SCALE_BITS,
  CHAOS_SQUEEZE,
  chaosScale,
  chaosMaskScaleOf,
  chaosScaleOf,
  createBoboHit,
  eyeHeightFor,
  figurePostureOf,
  GIANT_EYE_CEILING_GAP_M,
  HITBOX_COUNT,
  rayBoxEntry,
  rayVsBobo,
  scaledEyeHeight,
  squeezedScale,
  squeezedScaleAt,
  unbindFigureTable,
  viewAimPoint,
  viewEyeHeight,
  visibleAimLocal,
  visibleAimOffset,
  weaponGrip,
  type AimPoint,
  type BoboHit,
  type BodyArrays,
  type ChaosBodies,
  type ChaosMaskBodies,
  type EyeBodies,
} from './hitbox.ts';
export { WEAPON_KILL_PLANE, WEAPON_NONE, WEAPON_NUKE, WEAPON_ZONE } from './context.ts';
// M14 (C): os números dos jeitos novos de atirar (a cena, a IA e a rede leem).
export { chargeDamage, WEAPON_ACT } from './systems/weapon-acts.ts';
export { PUSH } from './systems/knockback.ts';
export { BOOMERANG } from './systems/projectile-acts.ts';
// Refino R2 (#79): o arco da granada para a HUD.
export { predictThrow } from './systems/projectiles.ts';
// M9 (fase 4): as Ferramentas do Dono e o roteiro dos comandos.
export {
  isOwnerDormant,
  OWNER,
  OWNER_COMMANDS,
  OWNER_FAILS,
  ownerAllowed,
  ownerReserveBase,
  ownerReserveCount,
  ownerReserveSlots,
  ownerSpotNode,
  ownerSpotNodes,
  ownerSpotTaken,
  type OwnerCommand,
  type OwnerCommandKind,
  type OwnerFail,
  type OwnerView,
  type SimOwnerConfig,
} from './systems/owner.ts';
export * from './owner-script.ts';
// M13 (Q5): o rumo da largada (a cena confere nos mapas de verdade).
export { openSpawnYaw, startYawAwayFromMates, type FacingMate } from './spawn-facing.ts';
