import {
  intelligenceForLevel,
  LEVEL_ORDER,
  LEVEL_SKILLS,
  levelBot,
  type BotDocument,
  type BotIntelligence,
  type BotLevel,
  type BotPersonality,
  type BotRules,
} from '@boboforces/format';
import { BUTTON, ORDER, quantizeAxis, WEAPON_SLOT_COUNT, type InputFrame } from '@boboforces/input';
import { angleDelta, clamp, DEG_TO_RAD, HALF_PI, pitchToI16, wrapAngle, yawToU16, type Rng } from '@boboforces/shared';
import {
  chaosMaskScaleOf,
  chaosScaleOf,
  ENTITY_FLAG,
  ENTITY_KIND,
  entityIndex,
  MAX_HUMANS,
  STRIKE_DATA,
  viewEyeHeight,
  figurePostureOf,
  secondsToTicks,
  heldClip,
  METRICS,
  WEAPON_FIRE,
  WEAPON_SLOT,
  weaponDef,
  visibleAimOffset,
  weaponGrip,
  ZOMBIE_BARRICADES,
  type AimPoint,
  type SimView,
} from '@boboforces/sim';
import { CELLS_PER_METER, isCellSolid } from '@boboforces/world';
import {
  AI_GUN_GAME,
  AI_KNIFE,
  AI_LOD,
  AI_ORDERS,
  AI_COVER,
  AI_FEEL,
  AI_FLANK,
  AI_GRENADE,
  AI_HOLD,
  AI_PATH,
  AI_PERSONA,
  AI_RETREAT,
  AI_TEAM,
  AI_PATROL,
  AI_PISTOL_HYSTERESIS_M,
  AI_SENSES,
  AI_SOLDIER,
  AI_SUPPORT,
  aiWeaponUse,
  type AiWeaponUse,
} from './config.ts';
import type { AiContext } from './context.ts';
import { GroupState } from './group.ts';
import { chooseLadderSlot, ladderPrey, ladderSlot } from './gun-game.ts';
import { coverThreat, dropOrder, ORDER_GOAL, orderGoal, orderOwnerAlive, type OrderPoint } from './orders.ts';
import { STRIKE_ACT, strikeBuy, strikeGoal, strikeObjective, strikeWander } from './strike.ts';
import {
  AI_ROYALE,
  ROYALE_ACT,
  royaleChase,
  royaleClaim,
  royaleEngage,
  royaleFleeSpot,
  royaleGoal,
  royaleBareReachM,
  royaleHasGun,
  royaleObjective,
  royaleWander,
  weaponForSwap,
} from './royale.ts';
import { mapWeaponObjective } from './map-weapons.ts';
import { createSteer, PathFollower } from './paths.ts';
import {
  CAMP_PHASE,
  focusValid,
  personaApproach,
  personaCombat,
  personaFled,
  personaGoal,
  personaHold,
  personaOnDamaged,
  personaOverride,
  personaRetreat,
  personaSpawn,
  personaTick,
  personaTravel,
} from './persona.ts';
import { COVER_PHASE, onDamaged, seekCover, updateCover } from './tactics.ts';
import {
  GRENADE_PHASE,
  holdAngle,
  maybeStartGrenade,
  onTargetLost,
  retreatBelow,
  stepGrenade,
  throwPitch,
} from './tactics2.ts';
import {
  aimSkillForLevel,
  aimSkillFromBot,
  skillRoom,
  skillShift,
  type AimSkill,
  type SkillRoom,
  type SkillShift,
} from './skill.ts';
import {
  acquire,
  applySenses,
  areaKnowledge,
  atViewEdge,
  checkBullet,
  coneCos,
  gunfireShooter,
  noticeRange,
  regain,
  remember,
  seeBody,
  spawnProtected,
  spreadFor,
  targetAimPoint,
} from './senses.ts';
import { aimErrorScale, burstAllows, burstLength, stepAimError, trackTarget } from './aim-feel.ts';
import { backToPrimary, canThrowBack, hasTriggerAct, holdTrigger, sideNow, triggerAct } from './weapon-acts.ts';

/**
 * Soldado N0 do M1 (gameplay.md §6.3 "Zumbi": vai pela rota e atira quando vê; ignora cobertura). Três camadas
 * (tecnico.md §8.2) sem a de decisão:
 * - percepção (10 Hz no LOD A, 4 Hz no B, com orçamento de raios do tick): cone de 120°, alcance de visão da partida
 *   (o mesmo do render), raio DDA de oclusão até a cabeça e o tronco; audição de tiro (50 m), passo correndo (15 m) e
 *   andando (6 m); tomou dano, olha em volta por 1 s;
 * - movimento: sem alvo à vista, vai até onde viu ou ouviu o inimigo, senão passeia entre nós da navegação; anda pela
 *   rota do A* (fila com orçamento) com o seguidor de caminho, pulando nas ligações de pulo e se afastando dos outros
 *   corpos. Sem navegação (M0, mapas de teste), anda reto com desvio simples por sondas de células;
 * - mira e tiro pelo modelo de habilidade dos 5 níveis (reação, giro, erro gaussiano que fecha na aquisição, recoil,
 *   cabeça), ADS de longe e o movimento em combate do nível;
 * - M2 (fase 1d): uso de cada arma (`aiWeaponUse`): distância preferida (chega perto ou recua), ADS por arma, a
 *   sniper só atira com o ADS completo, o foguete mira no pé com antecipação; troca para a pistola com a primária vazia
 *   ou com o alvo perto demais para o foguete e a sniper, e para a faca com o alvo colado. Nas semiautomáticas o
 *   gatilho solta um tick entre dois tiros (a sim só atira na borda). Granada: só com o N2 (fase 3).
 * - M12 (fase 7a, ARCHITECTURE §23.7): a percepção e a mira com cara de gente (`senses.ts`, `aim-feel.ts`): o cone,
 *   o alcance, a audição e o conhecimento pelas regras do bot; o protegido de spawn não é alvo; o alvo atual também
 *   pelo cone; a reação que varia e aparece; olhar para a ameaça e para a pista; o mato que esconde; o vidro; o erro
 *   que deriva e atrasa; revidar quem bate; rajadas; sem fila indiana; o passeio que vai ao tiroteio.
 * Determinístico: um fluxo de RNG por bot (`rng.fork('bot', i)`).
 */

const F = ENTITY_FLAG;
const VIEW_CONE_COS = coneCos(AI_SENSES.viewConeDeg);
const LOOK_LAST_KNOWN = AI_FEEL.lookLastKnownDeg * DEG_TO_RAD;
const LOOK_SPRINT_TURN = AI_FEEL.lookSprintDeg * DEG_TO_RAD;
const TOUCH = AI_FEEL.touchM;
const TOUCH_ZOMBIE = AI_FEEL.touchZombieM;
const FIRE_TOLERANCE = AI_SOLDIER.fireToleranceDeg * DEG_TO_RAD;
const SPRINT_MAX_TURN = AI_SOLDIER.sprintMaxTurnDeg * DEG_TO_RAD;
const GOAL_REACHED = 1.5;
const STUCK_DISTANCE = 0.5;
const PROBE_FREE = 0;
const PROBE_JUMP = 1;
const PROBE_BLOCKED = 2;

/** Tempos do soldado já em ticks do `hz` da partida (um por diretor). */
export class SoldierTiming {
  readonly hz: number;
  readonly perceptionA: number;
  readonly perceptionB: number;
  readonly errorResample: number;
  readonly visibleAimRefresh: number;
  readonly memory: number;
  readonly chase: number;
  readonly alert: number;
  readonly wander: number;
  /** M10 (fase 1c): o teto do prazo do passeio esticado pela rota. */
  readonly wanderMax: number;
  readonly detour: number;
  readonly stuck: number;
  readonly unstuck: number;
  /** M2 (fase 3c): cobertura e patrulha, em ticks. */
  readonly coverGoing: number;
  readonly coverHoldMin: number;
  readonly coverHoldExtra: number;
  readonly coverCooldown: number;
  readonly scanMin: number;
  readonly scanMax: number;
  readonly scanHold: number;
  /** M2 (fase 3d): ângulo, flanco, recuo e granada, em ticks. */
  readonly holdAngleMin: number;
  readonly holdAngleExtra: number;
  readonly flank: number;
  readonly retreatHold: number;
  readonly grenadeDecide: number;
  readonly grenadeMemory: number;
  readonly grenadeSwitch: number;
  readonly grenadeCooldown: number;
  /** M2 (fases 3e e 3f): avisos, dupla e calor, em ticks. */
  readonly pingEvery: number;
  readonly pingMaxAge: number;
  readonly buddyGoalAge: number;
  readonly preAimEvery: number;
  readonly fakeRetreatEvery: number;
  /** M2 (fase 3g): personalidades, em ticks. */
  readonly hop: number;
  readonly rusherJumpMin: number;
  readonly rusherJumpMax: number;
  readonly lunaticIntentMin: number;
  readonly lunaticIntentMax: number;
  readonly lunaticSky: number;
  readonly lunaticJump: number;
  readonly playDead: number;
  readonly campHold: number;
  readonly campHoldExtra: number;
  readonly campRetry: number;
  readonly quarryEvery: number;
  readonly pursuitEvery: number;
  readonly dummyStride: number;
  readonly replanA: number;
  readonly replanB: number;
  /** M7 (fase 7): o LOD C do Royale (percepção e replanejamento). */
  readonly perceptionC: number;
  readonly replanC: number;
  /** M12 (fase 7a): a percepção e a mira com cara de gente (`AI_FEEL`), em ticks. */
  readonly regainGap: number;
  readonly retaliateEvery: number;
  readonly burstPauseMin: number;
  readonly burstPauseMax: number;
  readonly gunfireRecent: number;
  readonly areaEvery: number;
  readonly plantShot: number;

  constructor(hz: number) {
    this.hz = hz;
    this.perceptionA = Math.max(1, Math.round(hz / AI_LOD.perceptionHzA));
    this.perceptionB = Math.max(1, Math.round(hz / AI_LOD.perceptionHzB));
    // M12 (fase 7a): o passo do erro que deriva (era um sorteio novo a cada 0,2 s).
    this.errorResample = Math.max(1, secondsToTicks(AI_FEEL.errorStepS, hz));
    this.visibleAimRefresh = Math.max(1, secondsToTicks(AI_SOLDIER.visibleAimRefreshS, hz));
    this.memory = secondsToTicks(AI_SENSES.memoryS, hz);
    this.chase = secondsToTicks(AI_SENSES.chaseS, hz);
    this.alert = secondsToTicks(AI_SENSES.alertS, hz);
    this.wander = secondsToTicks(AI_SOLDIER.wanderS, hz);
    this.wanderMax = secondsToTicks(AI_SOLDIER.wanderMaxS, hz);
    this.detour = secondsToTicks(0.5, hz);
    this.stuck = Math.max(1, secondsToTicks(AI_PATH.stuckS, hz));
    this.unstuck = secondsToTicks(AI_PATH.unstuckS, hz);
    this.coverGoing = secondsToTicks(AI_COVER.goingS, hz);
    this.coverHoldMin = secondsToTicks(AI_COVER.holdMinS, hz);
    this.coverHoldExtra = secondsToTicks(AI_COVER.holdExtraS, hz);
    this.coverCooldown = secondsToTicks(AI_COVER.cooldownS, hz);
    this.scanMin = secondsToTicks(AI_PATROL.everyMinS, hz);
    this.scanMax = secondsToTicks(AI_PATROL.everyMaxS, hz);
    this.scanHold = secondsToTicks(AI_PATROL.holdS, hz);
    this.holdAngleMin = secondsToTicks(AI_HOLD.minS, hz);
    this.holdAngleExtra = secondsToTicks(AI_HOLD.extraS, hz);
    this.flank = secondsToTicks(AI_FLANK.timeoutS, hz);
    this.retreatHold = secondsToTicks(AI_RETREAT.holdS, hz);
    this.grenadeDecide = secondsToTicks(AI_GRENADE.decideS, hz);
    this.grenadeMemory = secondsToTicks(AI_GRENADE.memoryS, hz);
    this.grenadeSwitch = Math.max(1, secondsToTicks(AI_GRENADE.switchS, hz));
    this.grenadeCooldown = secondsToTicks(AI_GRENADE.cooldownS, hz);
    this.pingEvery = secondsToTicks(AI_TEAM.pingEveryS, hz);
    this.pingMaxAge = secondsToTicks(AI_TEAM.pingMaxAgeS, hz);
    this.buddyGoalAge = secondsToTicks(AI_TEAM.buddyGoalAgeS, hz);
    this.preAimEvery = secondsToTicks(AI_TEAM.preAimEveryS, hz);
    this.fakeRetreatEvery = secondsToTicks(10, hz);
    const P = AI_PERSONA;
    this.hop = Math.max(1, secondsToTicks(P.hopEveryS, hz));
    this.rusherJumpMin = Math.max(1, secondsToTicks(P.rusherJumpMinS, hz));
    this.rusherJumpMax = Math.max(this.rusherJumpMin, secondsToTicks(P.rusherJumpMaxS, hz));
    this.lunaticIntentMin = Math.max(1, secondsToTicks(P.lunaticIntentMinS, hz));
    this.lunaticIntentMax = Math.max(this.lunaticIntentMin, secondsToTicks(P.lunaticIntentMaxS, hz));
    this.lunaticSky = Math.max(1, secondsToTicks(P.lunaticSkyS, hz));
    this.lunaticJump = Math.max(2, secondsToTicks(P.lunaticJumpS, hz));
    this.playDead = secondsToTicks(P.playDeadS, hz);
    this.campHold = secondsToTicks(P.campHoldS, hz);
    this.campHoldExtra = secondsToTicks(P.campHoldExtraS, hz);
    this.campRetry = secondsToTicks(P.campRetryS, hz);
    this.quarryEvery = secondsToTicks(P.quarryEveryS, hz);
    this.pursuitEvery = secondsToTicks(P.pursuitEveryS, hz);
    this.dummyStride = Math.max(1, secondsToTicks(P.dummyStrideS, hz));
    this.replanA = secondsToTicks(AI_LOD.replanSA, hz);
    this.replanB = secondsToTicks(AI_LOD.replanSB, hz);
    this.perceptionC = Math.max(1, Math.round(hz / AI_LOD.perceptionHzC));
    this.replanC = secondsToTicks(AI_LOD.replanSC, hz);
    this.regainGap = secondsToTicks(AI_FEEL.regainGapS, hz);
    this.retaliateEvery = Math.max(1, secondsToTicks(AI_FEEL.retaliateEveryS, hz));
    this.burstPauseMin = Math.max(1, secondsToTicks(AI_FEEL.burstPauseMinS, hz));
    this.burstPauseMax = Math.max(this.burstPauseMin, secondsToTicks(AI_FEEL.burstPauseMaxS, hz));
    this.gunfireRecent = secondsToTicks(AI_FEEL.gunfireRecentS, hz);
    this.areaEvery = Math.max(1, secondsToTicks(AI_FEEL.areaEveryS, hz));
    this.plantShot = secondsToTicks(AI_FEEL.plantShotS, hz);
  }

  /** Janelas sorteadas da IA foram calibradas em ticks de 60 Hz: em outro hz, mesma duração em segundos. */
  ticks60(n: number): number {
    return this.hz === 60 ? n : Math.max(1, Math.round((n * this.hz) / 60));
  }
}

/** Estado de um soldado. Criado uma vez por partida; o `think` não aloca. */
export class SoldierBrain {
  readonly index: number;
  readonly controller: number;
  /**
   * M2 (fase 3a): o bot (`bot@1`): inteligência (os comportamentos que valem), personalidade e regras. A habilidade
   * sai dele em `skill`.
   */
  intelligence: BotIntelligence;
  readonly personality: BotPersonality;
  readonly rules: BotRules;
  /** Nível e o que sai dele; mudam no meio da partida pelo "Ajustar desafio" (M2, fase 2e: `setLevel`). */
  level: BotLevel;
  skill: AimSkill;
  readonly rng: Rng;
  reactionTicks: number;
  acquireTicks: number;
  turnStep: number;
  errorRad: number;
  /** M8 (fase 5): o ajuste do Diretor de Partida (quartos de nível; `setShift`). */
  shiftQuarters = 0;
  /** M8 (fase 5, revisão): a folga da mira do nível ou do bot na tabela (quartos de nível; o Diretor não passa dela). */
  roomUp = 0;
  roomDown = 0;
  readonly follower: PathFollower;

  wasDead = true;
  aimYaw = 0;
  aimPitch = 0;
  lodA = true;
  /** M7 (fase 7): longe de todo humano no Royale (pensa a 1 Hz). */
  lodC = false;
  nextPerceiveTick = 0;

  target = -1;
  targetGen = 0;
  targetVisible = false;
  lastSeenTick = -1_000_000;
  reactionReadyTick = 0;
  acquireStartTick = 0;
  aimHead = false;
  /**
   * Desvio do ponto mirado (frame do alvo) para a parte da cabeça ou do tronco que o bot vê: o antebraço armado pode
   * tapar o centro (`visibleAimOffset`). Escolhido ao mirar, a cada `visibleAimRefreshS` e de novo quando a postura
   * do alvo muda (agachar tapa outra parte).
   */
  readonly aimOffset: AimPoint = { x: 0, y: 0, z: 0 };
  /** Postura do alvo (`figurePostureOf`) quando o desvio foi escolhido; −1 = nenhum. */
  aimOffsetPosture = -1;
  /** Tick em que o desvio é refeito. */
  aimOffsetNextTick = 0;
  /**
   * M9 (revisão da fase 1b): a escala do alvo (`chaosScaleOf`) quando o desvio foi escolhido. O desvio é em metros:
   * se o alvo muda de tamanho (o gigante passa por uma porta), ele vai na proporção até o próximo refazer.
   */
  aimOffsetScale = 1;
  /** O erro aplicado (rad) e, desde o M12 (fase 7a), o erro normalizado que deriva (`aim-feel.ts`) e o reforço dele. */
  errYaw = 0;
  errPitch = 0;
  errZYaw = 0;
  errZPitch = 0;
  errBoost = 1;
  errNextTick = 0;

  /**
   * M12 (fase 7a): os sentidos pelas regras do bot (`applySenses`): o cone (cosseno do meio-cone) e a borda dele, o
   * alcance (fração do da partida), os raios de audição (m) e o conhecimento.
   */
  viewConeCos = VIEW_CONE_COS;
  viewEdgeCos = 0;
  viewRangeMul = 1;
  hearingMul = 1;
  hearShotM = 0;
  hearSprintM = 0;
  hearWalkM = 0;
  wallhack = false;
  knowsArea = false;
  areaNextTick = 0;
  /** M12 (fase 7a): da habilidade: rajada (`triggerHold`) e troca de alvo (`targetSwitchS`, já em ticks). */
  triggerHold = 0.5;
  targetSwitchS = 0.8;
  targetSwitchTicks = 0;
  burstLen = 8;
  /** M12 (fase 7a): o atraso da velocidade estimada do alvo (τ, em ticks e em s) e a estimativa (m/s, no plano). */
  lagTicks = 1;
  lagS = 0;
  estVx = 0;
  estVz = 0;
  /** M12 (fase 7a): o último tick em que o alvo atual foi VISTO (a pista do som ou do dano não conta). */
  targetSeenTick = -1_000_000;
  /** M12 (fase 7a): a bala bate no caminho até o alvo (o vidro) e quando conferir de novo. */
  bulletBlocked = false;
  bulletCheckTick = 0;
  /** M12 (fase 7a): o próximo revide possível, a rajada (tiros, pausa) e o último tiro já contado. */
  retaliateNextTick = 0;
  burstShots = 0;
  burstPauseUntil = 0;
  lastShotSeen = -1_000_000;
  /** M12 (fase 7a): o desvio lateral da pista (sem fila indiana) e a pista para a qual ele foi feito. */
  spreadX = 0;
  spreadZ = 0;
  spreadForX = Number.NaN;
  spreadForZ = Number.NaN;
  spreadOn = true;
  /**
   * M12 (fase 7a, revisão): o bot está parado por uma ordem de seguir ou cobrir (quem liga é a fase 7b): o `travel` não
   * gira a mira para a ameaça nem para a pista (quem cuida do olhar é a ordem).
   */
  orderHold = false;

  hasLastKnown = false;
  lastKnownX = 0;
  lastKnownY = 0;
  lastKnownZ = 0;
  hasGoal = false;
  /** M3 (fase 3a): o colega caído que este bot vai levantar (índice), ou -1. */
  reviveTarget = -1;
  /**
   * M10: no Domination, este bot defende um ponto do time (`pickPointGoal`). O diretor marca 1 em cada
   * `pointDefenderEvery` bots DE CADA TIME, pela ordem dentro do time (`markPointDefenders`).
   */
  pointDefender = false;
  /**
   * M8 (fase 6): a ordem do humano aliado que este bot obedece (`ORDER`; 0 = nenhuma), quem mandou (entidade e
   * geração), o ponto (Segura aqui, Ataca ali), até quando vale e se está andando até quem mandou (Vem comigo).
   */
  order = 0;
  orderOwner = -1;
  orderOwnerGen = 0;
  orderX = 0;
  orderY = 0;
  orderZ = 0;
  orderUntil = 0;
  orderMoving = false;
  /** M8 (fase 6, revisão): a última recusa (a ordem, de quem e até quando vale): reenviar não sorteia de novo. */
  refusedOrder = 0;
  refusedOwner = -1;
  refusedOwnerGen = 0;
  refusedUntil = 0;
  /** M3 (fase 3d): a janela que este bot vai consertar (índice), ou -1. */
  repairWindow = -1;
  /** M7 (fase 3): o objetivo do BoboStrike (`STRIKE_ACT`: plantar, desarmar, pegar a bomba) e o ponto dele. */
  strikeAct = 0;
  /** O objetivo foi largado (a rota falhou) até este tick; o estado da bomba que o passeio viu por último. */
  strikeBlockUntil = 0;
  strikeBomb = -1;
  /** M7 (fase 7): o objetivo do Royale (`ROYALE_ACT`), o item que vai buscar e até quando o objetivo fica largado. */
  royaleAct = 0;
  royaleItem = -1;
  royaleBlockUntil = 0;
  /** RF (revisão): fugindo de faca (sem cobertura, para o ponto do outro lado do atirador) até este tick. */
  royaleFleeUntil = 0;
  /** O usar da troca de arma alterna (a sim troca na borda do botão). */
  royaleUse = false;
  objX = 0;
  objY = 0;
  objZ = 0;
  objReach = 0;
  goalX = 0;
  goalY = 0;
  goalZ = 0;
  goalUntil = 0;
  /**
   * M10 (fase 1c): quando o passeio foi escolhido, a última rota (`routeSerial`) que esticou o prazo dele e se ele é o
   * passeio sorteado (o nó qualquer ou o andar de cima: só esse estica; o objetivo dos modos segue o prazo de sempre).
   */
  wanderFrom = 0;
  wanderRoute = 0;
  wanderStretch = false;
  detourHeading = 0;
  detourUntil = 0;
  detourSign = 1;
  stuckTick = 0;
  stuckX = 0;
  stuckZ = 0;
  stuckCount = 0;
  /**
   * M2 (fase 2b): progresso (Destravar): onde o bot estava na última vez que andou, o objetivo medido, o menor resto
   * do caminho até ele e quando houve progresso.
   */
  progressX = 0;
  progressZ = 0;
  progressGoalX = 0;
  progressGoalZ = 0;
  progressBest = Infinity;
  progressTick = 0;
  jumpHeld = false;

  strafeDir = 1;
  strafeActive = false;
  strafeUntil = 0;
  crouchUntil = 0;
  dodgeDecisionTick = 0;
  nextJumpTick = 0;

  lastHealth = 0;
  alertUntil = 0;

  /** M2 (fase 3c): de onde veio o último dano (a ameaça), a vida cheia desta vida e a cobertura (`COVER_PHASE`). */
  threatX = 0;
  threatY = 0;
  threatZ = 0;
  maxHp = 100;
  coverPhase: number = COVER_PHASE.none;
  coverX = 0;
  coverY = 0;
  coverZ = 0;
  coverUntil = 0;
  coverCooldownUntil = 0;
  /** M2 (fase 3d): a cobertura é um recuo (fica até a vida voltar). */
  coverRetreat = false;
  /** M2 (fase 3d): uso de granada do bot (0..1, `skill.grenadeUse`). */
  grenadeUse = 0;
  /** M2 (fase 3d): via o alvo no tick anterior (para notar quando ele some). */
  wasTargetVisible = false;
  holdAngleUntil = 0;
  flankX = 0;
  flankY = 0;
  flankZ = 0;
  flankUntil = 0;
  grenadePhase: number = GRENADE_PHASE.none;
  grenadePhaseTick = 0;
  grenadeNextTick = 0;
  grenadeCookTicks = 0;
  grenadeX = 0;
  grenadeY = 0;
  grenadeZ = 0;
  /** M2 (fases 3e e 3f): próximo aviso, o último aviso seguido, a pré-mira do calor e o próximo "fingir recuar". */
  pingNextTick = 0;
  pingTakenTick = -1;
  preAimNextTick = 0;
  preAimValid = false;
  preAimX = 0;
  preAimZ = 0;
  fakeRetreatNextTick = 0;
  /** M2 (fase 3g): estado da personalidade (`persona.ts`). */
  lastKills = 0;
  hopNextTick = 0;
  personaJumpTick = 0;
  lunaticIntent = 0;
  lunaticStart = 0;
  lunaticUntil = 0;
  lunaticRange = 20;
  playDeadUntil = 0;
  playedDead = false;
  campPhase: number = CAMP_PHASE.none;
  campX = 0;
  campY = 0;
  campZ = 0;
  campUntil = 0;
  campNextTry = 0;
  campKillCount = 0;
  campLook = 0;
  /** Foco: a presa do Caçador e do Kamikaze, o humano do Suporte (-1 = nenhum). */
  focus = -1;
  focusGen = 0;
  focusNextTick = 0;
  pursuitNextTick = 0;
  guardHp = 0;
  danceUntil = 0;
  kamikazeArmed = false;
  kamikazeCooking = false;
  /** M2 (fase 3c): patrulha: quando olhar em volta de novo, até quando e para que lado (rad). */
  scanNextTick = 0;
  scanUntil = 0;
  scanOffset = 0;

  /** M2: slot pedido no `InputFrame.weapon` (0 primária, 1 pistola, 2 faca) e o gatilho do tick anterior. */
  wantSlot = 0;
  fireHeld = false;
  /** M14 (C): neste tick a arma de carga atira (o `triggerAct` do combate decidiu soltar). */
  releaseCharge = false;
  /** M14 (C): o gatilho da arma de carga ou de giro saiu apertado no tick passado (depois de tudo). */
  actHeld = false;
  /** M12 (fase 7b): a vaga de quem segue um líder (o Vem comigo, o Me cobre, o Suporte; `group.ts`). */
  readonly group = new GroupState();

  constructor(
    index: number,
    controller: number,
    level: BotLevel,
    rng: Rng,
    timing: SoldierTiming,
    follower: PathFollower,
    bot: BotDocument = levelBot(level),
    personality: BotPersonality = bot.personality,
  ) {
    this.index = index;
    this.controller = controller;
    this.rng = rng;
    this.level = level;
    this.intelligence = bot.intelligence;
    this.personality = personality;
    this.rules = bot.rules;
    this.skill = aimSkillFromBot(bot.skill, bot.intelligence.level);
    this.grenadeUse = bot.skill.grenadeUse;
    this.triggerHold = bot.skill.triggerHold;
    this.targetSwitchS = bot.skill.targetSwitchS;
    this.burstLen = burstLength(this.triggerHold);
    applySenses(this, this.rules, this.intelligence.level);
    this.reactionTicks = 0;
    this.acquireTicks = 0;
    this.turnStep = 0;
    this.errorRad = 0;
    this.applySkill(timing);
    this.strafeDir = rng.chance(0.5) ? 1 : -1;
    this.follower = follower;
    // Espalha as percepções entre os ticks (baldes por índice).
    this.nextPerceiveTick = index % timing.perceptionA;
  }

  /**
   * M8 (fase 5): o ajuste do Diretor de Partida em quartos de nível (+ = melhor; 0 = a mira do nível ou do bot). Vale
   * também depois do "Ajustar desafio" (o ajuste é sobre o nível novo).
   */
  setShift(quarters: number, timing: SoldierTiming): void {
    if (quarters === this.shiftQuarters) return;
    this.shiftQuarters = quarters;
    this.applySkill(timing);
  }

  /**
   * M12 (fase 7a, revisão): o reinício de quem volta para a IA (o bot devolvido pelo jogador no sofá ou no Aquário,
   * `setHumanControlled(c, false)` no `director.ts`): esquece o alvo, a reação, a velocidade estimada, a bala, a rajada e
   * a pista de antes, e o próximo `thinkSoldier` roda o reinício do renascer (mira, rota, cobertura, granada,
   * personalidade). Sem isso o bot voltava "já vendo" um alvo velho, sem reação.
   */
  restart(): void {
    this.wasDead = true;
    this.target = -1;
    this.targetVisible = false;
    this.wasTargetVisible = false;
    this.targetSeenTick = -1_000_000;
    this.reactionReadyTick = 0;
    this.estVx = 0;
    this.estVz = 0;
    this.bulletBlocked = false;
    this.bulletCheckTick = 0;
    this.burstShots = 0;
    this.burstPauseUntil = 0;
    this.hasLastKnown = false;
    this.fireHeld = false;
    this.releaseCharge = false;
    this.actHeld = false;
  }

  /**
   * Troca o nível (habilidade e inteligência do nível; reação, giro e erro de mira); personalidade e regras ficam.
   */
  setLevel(level: BotLevel, timing: SoldierTiming): void {
    this.level = level;
    this.skill = aimSkillForLevel(level);
    this.intelligence = intelligenceForLevel(LEVEL_ORDER.indexOf(level));
    this.grenadeUse = LEVEL_SKILLS[level].grenadeUse;
    this.triggerHold = LEVEL_SKILLS[level].triggerHold;
    this.targetSwitchS = LEVEL_SKILLS[level].targetSwitchS;
    this.burstLen = burstLength(this.triggerHold);
    applySenses(this, this.rules, this.intelligence.level);
    this.applySkill(timing);
  }

  private applySkill(timing: SoldierTiming): void {
    const m = skillShift(this.skill, this.shiftQuarters, shiftScratch);
    const room = skillRoom(this.skill, roomScratch);
    this.roomUp = room.up;
    this.roomDown = room.down;
    this.reactionTicks = secondsToTicks(this.skill.reactionS * m.reaction, timing.hz);
    // M12 (fase 7a): a troca por revide (no ajuste do Diretor, como a reação) e o atraso da mira (τ = 0,3·reação).
    this.targetSwitchTicks = secondsToTicks(this.targetSwitchS * m.reaction, timing.hz);
    this.lagTicks = Math.max(1, AI_FEEL.lagFrac * this.reactionTicks);
    this.lagS = this.lagTicks / timing.hz;
    this.acquireTicks = secondsToTicks(this.skill.acquireS * m.acquire, timing.hz);
    this.turnStep = (this.skill.turnDegPerS * m.turn * DEG_TO_RAD) / timing.hz;
    this.errorRad = this.skill.aimErrorDeg * m.aimError * DEG_TO_RAD;
  }
}

export function turnToward(current: number, goal: number, step: number): number {
  const d = angleDelta(current, goal);
  return wrapAngle(current + (d > step ? step : d < -step ? -step : d));
}

export function moveToward(current: number, goal: number, step: number): number {
  const d = goal - current;
  return current + (d > step ? step : d < -step ? -step : d);
}

/** M8 (fase 5): o rascunho dos multiplicadores do Diretor. */
const shiftScratch: SkillShift = { reaction: 1, aimError: 1, acquire: 1, turn: 1 };
const roomScratch: SkillRoom = { up: 0, down: 0 };

/** M8 (fase 6): o objetivo da ordem (rascunho). */
const orderAt: OrderPoint = { x: 0, y: 0, z: 0 };

/** Rascunhos do módulo (o `think` não aloca). */
const local = { x: 0, y: 0 };
/** Ponto mirado no alvo (centro da hitbox da cabeça ou do tronco, no mundo) e o olho do bot. */
const aimPoint: AimPoint = { x: 0, y: 0, z: 0 };
const eyePoint: AimPoint = { x: 0, y: 0, z: 0 };
const steer = createSteer();
const push = { x: 0, z: 0 };
const nodePos = new Float64Array(3);

function targetValid(view: SimView, b: SoldierBrain, zombies = false): boolean {
  const t = b.target;
  return (
    t >= 0 &&
    t < view.count &&
    view.alive[t] === 1 &&
    view.generation[t] === b.targetGen &&
    (view.flags[t]! & F.dead) === 0 &&
    // M6 (fase 6b): no Bobo Zombies, o caído não toma dano (a horda armada troca de alvo).
    (!zombies || (view.flags[t]! & F.downed) === 0)
  );
}

/** Candidatos da percepção (os mais próximos no cone), em rascunho fixo. */
const MAX_CANDIDATES = 4;
const candIndex = new Int32Array(MAX_CANDIDATES);
const candD2 = new Float64Array(MAX_CANDIDATES);

/**
 * Percepção: confirma o alvo atual ou procura o inimigo visível mais próximo; ouve tiros e passos. M12 (fase 7a): o
 * alvo atual também precisa estar no cone (ou no alerta de dano) e no alcance, e voltar a ele depois de sumir custa
 * reação (`regain`); o protegido de spawn não é alvo; o candidato novo no mato só é notado mais perto (`noticeRange`);
 * cone, alcance, audição e conhecimento vêm das regras do bot.
 */
function perceive(c: AiContext, b: SoldierBrain, e: number, tick: number, t: SoldierTiming): void {
  const view = c.view!;
  const e3 = e * 3;
  const ex = view.position[e3]!;
  const ey = view.position[e3 + 1]! + viewEyeHeight(view, e, view.flags[e]!);
  const ez = view.position[e3 + 2]!;
  const wasVisible = b.targetVisible;
  b.targetVisible = false;
  const alert = tick < b.alertUntil;
  const range = c.viewDistance * b.viewRangeMul;
  // M2 (fase 3g): o Caçador procura primeiro a presa dele e troca de alvo para ela assim que a vê.
  if (
    b.personality.preset === 'hunter' &&
    b.focus !== b.target &&
    focusValid(c, b) &&
    !spawnProtected(view, b.focus) &&
    inSight(view, b, ex, ez, range)
  ) {
    if (seeBody(c, b, ex, ey, ez, b.focus)) {
      acquire(view, b, b.focus, tick, atViewEdge(view, b, ex, ez, b.focus));
      b.targetVisible = true;
      remember(view, b, b.focus, tick);
      return;
    }
  }
  // M12 (fase 7b): no Me cobre, quem feriu quem mandou vem antes (`coverThreat`; sem nenhum à vista, o de sempre).
  const threat = coverThreat(c, b, e, ex, ey, ez);
  if (threat >= 0) {
    if (threat !== b.target || !targetValid(view, b))
      acquire(view, b, threat, tick, atViewEdge(view, b, ex, ez, threat));
    b.targetVisible = true;
    b.targetSeenTick = tick;
    remember(view, b, threat, tick);
    return;
  }
  // O alvo atual: no cone (ou alerta) e no alcance, como qualquer candidato; o protegido de spawn sai (a sim zera o
  // dano nele: mirar nele é só ficar pronto para quando a proteção cair).
  const current = targetValid(view, b, c.zombiesMode) && !spawnProtected(view, b.target) ? b.target : -1;
  if (
    current >= 0 &&
    inView(view, b, ex, ez, current, range, alert, view.kind[current] === ENTITY_KIND.zombie ? TOUCH_ZOMBIE : TOUCH) &&
    seeBody(c, b, ex, ey, ez, current)
  ) {
    if (!wasVisible) regain(view, b, ex, ey, ez, tick, t);
    b.targetVisible = true;
    b.targetSeenTick = tick;
    remember(view, b, current, tick);
    return;
  }
  const maxCandidates = b.lodA ? AI_LOD.candidatesA : AI_LOD.candidatesB;
  const fwdX = -Math.sin(b.aimYaw);
  const fwdZ = -Math.cos(b.aimYaw);
  const maxD2 = range * range;
  const stepSpeed2 = AI_SENSES.hearStepSpeed * AI_SENSES.hearStepSpeed;
  let candidates = 0;
  let heard = -1;
  let heardD2 = Infinity;
  for (let j = 0; j < view.count; j++) {
    if (!c.living(j) || !c.hostile(e, j)) continue;
    if (c.zombiesMode && (view.flags[j]! & F.downed) !== 0) continue;
    const dx = view.position[j * 3]! - ex;
    const dz = view.position[j * 3 + 2]! - ez;
    const d2 = dx * dx + dz * dz;
    // Audição (gameplay.md §6.3): tiro, passo correndo, passo andando; agachado não faz barulho. M12 (fase 7a): os
    // raios do bot (× `hearing`; o N0 ouve tiro só até 25 m e nenhum passo).
    const fj = view.flags[j]!;
    let hearR = 0;
    if ((fj & F.firing) !== 0) hearR = b.hearShotM;
    else if ((fj & F.crouching) === 0) {
      const vx = view.velocity[j * 3]!;
      const vz = view.velocity[j * 3 + 2]!;
      if (vx * vx + vz * vz > stepSpeed2) hearR = (fj & F.sprinting) !== 0 ? b.hearSprintM : b.hearWalkM;
    }
    if (hearR > 0 && d2 <= hearR * hearR && d2 < heardD2) {
      heard = j;
      heardD2 = d2;
    }
    // O alvo atual já foi conferido acima (e o protegido de spawn não é candidato).
    if (j === current || (fj & F.spawnProtected) !== 0) continue;
    if (d2 >= maxD2) continue;
    if (candidates === maxCandidates && d2 >= candD2[maxCandidates - 1]!) continue;
    const d = Math.sqrt(d2);
    if (!alert && d > 0.01 && (dx * fwdX + dz * fwdZ) / d < b.viewConeCos) continue;
    // O mato esconde o candidato novo (sem raio: 2 leituras da grade).
    if (d >= noticeRange(view, j, d, range, tick, t)) continue;
    // Inserção ordenada por distância num vetor fixo: o orçamento de raios vai para os inimigos MAIS PRÓXIMOS.
    let k = candidates < maxCandidates ? candidates++ : maxCandidates - 1;
    while (k > 0 && candD2[k - 1]! > d2) {
      candD2[k] = candD2[k - 1]!;
      candIndex[k] = candIndex[k - 1]!;
      k--;
    }
    candD2[k] = d2;
    candIndex[k] = j;
  }
  let best = -1;
  for (let k = 0; k < candidates; k++) {
    const j = candIndex[k]!;
    if (seeBody(c, b, ex, ey, ez, j)) {
      best = j;
      break;
    }
  }
  if (best < 0) {
    // Ouviu e não viu: vai ver de onde veio (sem trocar o alvo).
    if (heard >= 0 && !b.targetVisible) remember(view, b, heard, tick);
    return;
  }
  acquire(view, b, best, tick, atViewEdge(view, b, ex, ez, best));
  b.targetVisible = true;
  remember(view, b, best, tick);
}

/**
 * O corpo `j` está no alcance `range` e no cone do bot (ou o bot está alerta, 360°)? A menos de `touchM` (m), o cone
 * não conta (o alvo atual colado: o bot sente quem passa encostado).
 */
function inView(
  view: SimView,
  b: SoldierBrain,
  ex: number,
  ez: number,
  j: number,
  range: number,
  alert: boolean,
  touchM = 0.01,
): boolean {
  const dx = view.position[j * 3]! - ex;
  const dz = view.position[j * 3 + 2]! - ez;
  const d2 = dx * dx + dz * dz;
  if (d2 >= range * range) return false;
  if (alert) return true;
  const d = Math.sqrt(d2);
  return d < touchM || (dx * -Math.sin(b.aimYaw) + dz * -Math.cos(b.aimYaw)) / d >= b.viewConeCos;
}

/** O foco do bot está no alcance de visão e no cone? */
function inSight(view: SimView, b: SoldierBrain, ex: number, ez: number, maxM: number): boolean {
  return inView(view, b, ex, ez, b.focus, maxM, false);
}

/** Sem navegação: sonda as células à frente (0,45 e 0,8 m) em `heading`: livre, precisa pular ou bloqueado. */
function probe(view: SimView, x: number, y: number, z: number, heading: number): number {
  const sx = -Math.sin(heading);
  const sz = -Math.cos(heading);
  const fy = Math.floor((y + 0.01) * CELLS_PER_METER);
  let worst = PROBE_FREE;
  for (let k = 0; k < 2; k++) {
    const d = k === 0 ? 0.45 : 0.8;
    const cx = Math.floor((x + sx * d) * CELLS_PER_METER);
    const cz = Math.floor((z + sz * d) * CELLS_PER_METER);
    const g = view.world;
    const r = view.blocks;
    const s1 = isCellSolid(g, r, cx, fy, cz);
    const s2 = isCellSolid(g, r, cx, fy + 1, cz);
    const s3 = isCellSolid(g, r, cx, fy + 2, cz);
    const s4 = isCellSolid(g, r, cx, fy + 3, cz);
    let res: number;
    if (!s2 && !s3 && (!s1 || !s4)) res = PROBE_FREE;
    else if (s2 && !s3 && !s4 && !isCellSolid(g, r, cx, fy + 4, cz)) res = PROBE_JUMP;
    else res = PROBE_BLOCKED;
    if (res > worst) worst = res;
  }
  return worst;
}

/** Novo objetivo de passeio: um nó alcançável da navegação, ou um ponto da arena (sem navegação). */
function pickWanderGoal(c: AiContext, b: SoldierBrain, x: number, y: number, z: number, t: SoldierTiming): void {
  const view = c.view!;
  const nav = view.nav;
  b.hasGoal = false;
  b.goalUntil = c.tick + t.wander;
  b.wanderFrom = c.tick;
  b.wanderStretch = false;
  const board = c.board;
  const e = c.ctrlToEntity[b.controller]!;
  const team = e >= 0 ? view.team[e]! : 0;
  if (nav !== null && nav.nodeCount > 0) {
    const from = nav.nearestNode(x, y, z);
    // M6 (fase 1): no Domination o passeio é o objetivo (os pontos).
    if (view.controlPoints !== null && e >= 0 && pickPointGoal(c, b, e, team, x, y, z, from)) return;
    // M6 (fase 3): no Juggernaut o passeio é o Jugg (ou, para o Jugg, o caçador mais perto).
    if (c.juggernaut && e >= 0 && pickJuggGoal(c, b, e, x, y, z, from)) return;
    // M6 (fase 6b): na Horda armada a horda caça e o apoio fica com o humano.
    if (c.hordeArmed && e >= 0 && pickHordeGoal(c, b, e, x, y, z, from)) return;
    // M7 (fase 3): no BoboStrike o passeio é o site (ou a bomba).
    if (c.strikeMode && e >= 0 && pickStrikeGoal(c, b, e, y, from)) return;
    // M7 (fase 7): no Royale o passeio fica dentro do próximo círculo (por um ponto de loot dele).
    if (c.royaleMode && e >= 0 && pickRoyaleGoal(c, b, e, from)) return;
    // M9 (fase 2): na eliminação do Sandbox, caçar o inimigo vivo mais perto.
    if (c.sandboxHunt && e >= 0 && pickHuntGoal(c, b, e, x, z, from)) return;
    // M14 (G): no Gun Game, às vezes o passeio vai atrás de quem está no último degrau.
    if (view.ladder !== null && e >= 0 && pickLadderGoal(c, b, e, from)) return;
    // M2 (fase 3f): o N4 às vezes vai caçar onde os humanos ficam (a célula mais quente).
    if (board !== null && b.intelligence.learn && b.rng.chance(AI_TEAM.huntChance)) {
      const cell = board.hottest(team, x, z, AI_TEAM.huntMinM, AI_TEAM.huntMaxM, AI_TEAM.minHeat);
      if (cell >= 0) {
        board.cellCenter(cell, cellPos);
        const n = nav.nearestNode(cellPos[0]!, y, cellPos[1]!);
        if (n >= 0 && (from < 0 || nav.component[n] === nav.component[from])) {
          nav.nodePosition(n, nodePos, 0);
          setWanderGoal(c, b, e);
          return;
        }
      }
    }
    // M2 (fase 3e): o N3 anda em dupla ou trio: segue o objetivo de um líder (aliado de controlador menor, perto).
    // O Estrategista (N2+, fase 3g) também anda com o time.
    const teamUp = b.intelligence.callouts || (b.personality.preset === 'strategist' && b.intelligence.level >= 2);
    if (board !== null && teamUp && e >= 0) {
      const leader = findLeader(c, b, e, t);
      if (leader >= 0) {
        const n = nav.nearestNode(
          board.goalX[leader]! + b.rng.range(-AI_TEAM.buddyOffsetM, AI_TEAM.buddyOffsetM),
          y,
          board.goalZ[leader]! + b.rng.range(-AI_TEAM.buddyOffsetM, AI_TEAM.buddyOffsetM),
        );
        if (n >= 0 && (from < 0 || nav.component[n] === nav.component[from])) {
          nav.nodePosition(n, nodePos, 0);
          setWanderGoal(c, b, e);
          return;
        }
      }
    }
    // M10 (fase 1c): às vezes o passeio sobe (o andar de cima, a torre).
    if (pickUpperGoal(c, b, e, team, y, from)) return;
    // M12 (fase 7a): no lugar do nó ao acaso, às vezes o tiroteio (o som de tiro longe demais para virar pista).
    if (e >= 0 && pickGunfireGoal(c, b, e, x, z, from, t)) return;
    for (let k = 0; k < AI_SOLDIER.wanderTries; k++) {
      const n = b.rng.int(0, nav.nodeCount);
      if (from >= 0 && nav.component[n] !== nav.component[from]) continue;
      nav.nodePosition(n, nodePos, 0);
      // M2 (fase 3f): o N4 evita passear onde o time dele morreu.
      if (
        board !== null &&
        b.intelligence.learn &&
        board.dangerAt(team, nodePos[0]!, nodePos[2]!) >= AI_TEAM.dangerAvoid
      ) {
        continue;
      }
      // Fora da área jogável (paredes invisíveis da sim) o bot nunca chega: tenta outro nó.
      const area = view.playArea;
      if (
        area &&
        (nodePos[0]! < area.minX || nodePos[0]! > area.maxX || nodePos[2]! < area.minZ || nodePos[2]! > area.maxZ)
      )
        continue;
      setWanderGoal(c, b, e);
      b.wanderStretch = true;
      return;
    }
    return;
  }
  const g = view.world;
  const area = view.playArea;
  const minX = area ? area.minX : 0;
  const minZ = area ? area.minZ : 0;
  const maxX = area ? area.maxX : g.sizeX / CELLS_PER_METER;
  const maxZ = area ? area.maxZ : g.sizeZ / CELLS_PER_METER;
  b.goalX = b.rng.range(minX + 2, Math.max(minX + 2.5, maxX - 2));
  b.goalY = y;
  b.goalZ = b.rng.range(minZ + 2, Math.max(minZ + 2.5, maxZ - 2));
  b.hasGoal = true;
}

/**
 * M12 (fase 7a): o passeio que vai ao tiroteio (N1+): um inimigo atirou nos últimos 2 s entre o raio de audição de tiro
 * do bot e 120 m (× `hearing`): com 50% de chance, um nó a até ±10 m dele, no mesmo componente e na área jogável. É o
 * som, não wallhack: o ponto é a posição de quem atirou, com erro. `false` = o passeio de sempre.
 */
function pickGunfireGoal(
  c: AiContext,
  b: SoldierBrain,
  e: number,
  x: number,
  z: number,
  from: number,
  t: SoldierTiming,
): boolean {
  const view = c.view!;
  const nav = view.nav!;
  const j = gunfireShooter(c, b, e, x, z, t);
  if (j < 0 || !b.rng.chance(AI_FEEL.gunfireChance)) return false;
  const r = AI_FEEL.gunfireSpreadM;
  const n = nav.nearestNode(
    view.position[j * 3]! + b.rng.range(-r, r),
    view.position[j * 3 + 1]!,
    view.position[j * 3 + 2]! + b.rng.range(-r, r),
  );
  if (n < 0 || (from >= 0 && nav.component[n] !== nav.component[from])) return false;
  nav.nodePosition(n, nodePos, 0);
  const area = view.playArea;
  if (
    area &&
    (nodePos[0]! < area.minX || nodePos[0]! > area.maxX || nodePos[2]! < area.minZ || nodePos[2]! > area.maxZ)
  ) {
    return false;
  }
  setWanderGoal(c, b, e);
  b.wanderStretch = true;
  return true;
}

/**
 * M10 (fase 1c): o passeio que sobe. Só quando há lugar alto (piso a pelo menos `upperRiseM` acima dos pés do bot) no
 * grupo principal do componente dele (vai e volta pela navegação; o bot num topo de onde só se cai fica fora) e com a
 * chance `upperChance` (sem lugar alto, nem sorteia: no mapa térreo o passeio é o de sempre, número a número): sorteia
 * um desses lugares (`NavLevels`, a mesma vez para o pequeno e o grande; M11, fase 2: era o andar, uma faixa de 3 m)
 * e, nele, até `upperSamples` nós; fica com o primeiro na área jogável e, no N4, fora de onde o time morreu. `false` =
 * o passeio de sempre.
 */
function pickUpperGoal(c: AiContext, b: SoldierBrain, e: number, team: number, y: number, from: number): boolean {
  const view = c.view!;
  const nav = view.nav!;
  const levels = c.levels;
  if (from < 0 || levels.count === 0) return false;
  const comp = nav.component[from]!;
  if (levels.group[from] !== levels.mainGroup[comp]) return false;
  // Os lugares do componente vêm do piso mais baixo ao mais alto: os altos são o fim da lista.
  const minY = y + AI_SOLDIER.upperRiseM;
  const end = levels.compStart[comp + 1]!;
  let high = levels.compStart[comp]!;
  while (high < end && levels.floorY[high]! < minY) high++;
  if (high === end || !b.rng.chance(AI_SOLDIER.upperChance)) return false;
  const place = high + b.rng.int(0, end - high);
  const first = levels.start[place]!;
  const size = levels.start[place + 1]! - first;
  const board = c.board;
  const area = view.playArea;
  for (let k = 0; k < AI_SOLDIER.upperSamples; k++) {
    const n = levels.order[first + b.rng.int(0, size)]!;
    nav.nodePosition(n, nodePos, 0);
    if (
      area &&
      (nodePos[0]! < area.minX || nodePos[0]! > area.maxX || nodePos[2]! < area.minZ || nodePos[2]! > area.maxZ)
    ) {
      continue;
    }
    if (
      board !== null &&
      b.intelligence.learn &&
      board.dangerAt(team, nodePos[0]!, nodePos[2]!) >= AI_TEAM.dangerAvoid
    ) {
      continue;
    }
    setWanderGoal(c, b, e);
    b.wanderStretch = true;
    return true;
  }
  return false;
}

/**
 * M10 (fase 1c): estica o prazo do passeio sorteado quando chega a rota dele (uma vez por rota): rota ÷
 * `wanderPaceMps` a partir de agora, até `wanderMax` desde a escolha. Nunca encurta: o prazo mínimo continua `wander`.
 */
function stretchWander(b: SoldierBrain, f: PathFollower, tick: number, t: SoldierTiming): void {
  if (!b.wanderStretch || !f.hasRoute || f.routeSerial === b.wanderRoute) return;
  if (f.goalX !== b.goalX || f.goalZ !== b.goalZ) return;
  b.wanderRoute = f.routeSerial;
  const until = Math.min(b.wanderFrom + t.wanderMax, tick + Math.round((f.routeM / AI_SOLDIER.wanderPaceMps) * t.hz));
  if (until > b.goalUntil) b.goalUntil = until;
}

/**
 * M10: marca os defensores do Domination, 1 em cada `pointDefenderEvery` bots de cada time, pela ordem do bot DENTRO
 * do time: com 3, o 2º, o 5º, o 8º… (o terço arredondado: 2 a 4 bots → 1, 5 a 7 → 2, 8 → 3). O número de defensores
 * de um time depende só de quantos bots ele tem, não do índice do time nem do tamanho do outro. Antes, pelo controlador
 * global (`controller % 3 === 0`, com os bots a partir do 4), o 5 contra 5 só de bots dava 1 defensor ao time 0 e 2 ao
 * time 1, e o time 1 vencia 290 de 504 partidas decididas no Porto (espelhado; 256 sementes de cada lado, 3 min).
 * `teams[i]` é o time de `brains[i]`.
 */
export function markPointDefenders(brains: readonly SoldierBrain[], teams: readonly number[]): void {
  const every = AI_SOLDIER.pointDefenderEvery;
  const pick = every >> 1;
  const rank = new Map<number, number>();
  for (let i = 0; i < brains.length; i++) {
    const team = teams[i]!;
    const r = rank.get(team) ?? 0;
    rank.set(team, r + 1);
    brains[i]!.pointDefender = r % every === pick;
  }
}

/**
 * M6 (fase 1): o objetivo no Domination (GDD §4.1.4: os bots jogam o objetivo). Um ponto do time sendo tomado vem
 * primeiro; depois, quem ataca vai ao ponto que não é do time (o mais perto, às vezes outro, para o time se espalhar) e
 * um em cada 3 de cada time defende um ponto do time, quando há (`markPointDefenders`). O lugar é um nó da navegação
 * dentro do anel. `false` = nenhum ponto alcançável (o passeio de sempre).
 */
function pickPointGoal(
  c: AiContext,
  b: SoldierBrain,
  e: number,
  team: number,
  x: number,
  y: number,
  z: number,
  from: number,
): boolean {
  const view = c.view!;
  const cp = view.controlPoints!;
  const nav = view.nav!;
  const defender = b.pointDefender;
  let target = -1;
  let best = Infinity;
  let mineCount = 0;
  for (let i = 0; i < cp.count; i++) {
    const mine = cp.owner[i] === team;
    if (mine) mineCount++;
    const d = Math.hypot(cp.x[i]! - x, cp.z[i]! - z);
    // Do time e sendo tomado (o progresso já saiu do cheio): todo mundo perto acode.
    const losing = mine && Math.abs(cp.progress[i]!) < 1;
    const cost = losing ? d * 0.5 : mine ? (defender ? d : Infinity) : defender ? d * 2 : d;
    if (cost < best) {
      best = cost;
      target = i;
    }
  }
  // Quem ataca às vezes escolhe outro ponto que não é do time (o time não vai todo para o mesmo).
  if (!defender && mineCount < cp.count && b.rng.chance(AI_SOLDIER.pointSpreadChance)) {
    const k = b.rng.int(0, cp.count - mineCount);
    for (let i = 0, seen = 0; i < cp.count; i++) {
      if (cp.owner[i] === team) continue;
      if (seen++ === k) {
        target = i;
        break;
      }
    }
  }
  // Todos do time e ninguém tomando: fica num deles.
  if (target < 0) target = b.rng.int(0, cp.count);
  const r = cp.radius[target]! * 0.6;
  const n = nav.nearestNode(cp.x[target]! + b.rng.range(-r, r), cp.y[target]!, cp.z[target]! + b.rng.range(-r, r));
  if (n < 0 || (from >= 0 && nav.component[n] !== nav.component[from])) return false;
  nav.nodePosition(n, nodePos, 0);
  setWanderGoal(c, b, e);
  return true;
}

/**
 * M6 (fase 3): o objetivo no Juggernaut (GDD §4.1.2: o Jugg aparece sempre no radar). O caçador vai a um nó perto do
 * Jugg (espalhado, para o grupo cercar); o Jugg vai no caçador vivo mais perto. `false` = ninguém alcançável.
 */
function pickJuggGoal(
  c: AiContext,
  b: SoldierBrain,
  e: number,
  x: number,
  y: number,
  z: number,
  from: number,
): boolean {
  const view = c.view!;
  const nav = view.nav!;
  const jugg = view.team[e] === 1;
  let target = -1;
  let best = Infinity;
  for (let i = 0; i < view.count; i++) {
    if (i === e || view.kind[i] !== ENTITY_KIND.bobo || !c.living(i)) continue;
    if (jugg === (view.team[i] === 1)) continue;
    const d = Math.hypot(view.position[i * 3]! - x, view.position[i * 3 + 2]! - z);
    if (d < best) {
      best = d;
      target = i;
    }
  }
  if (target < 0) return false;
  const r = jugg ? 0 : AI_SOLDIER.juggSpreadM;
  const n = nav.nearestNode(
    view.position[target * 3]! + b.rng.range(-r, r),
    view.position[target * 3 + 1]!,
    view.position[target * 3 + 2]! + b.rng.range(-r, r),
  );
  if (n < 0 || (from >= 0 && nav.component[n] !== nav.component[from])) return false;
  nav.nodePosition(n, nodePos, 0);
  setWanderGoal(c, b, e);
  return true;
}

/**
 * M6 (fase 6b): o passeio da Horda armada: o soldado do time 1 vai no bobo de pé do time 0 mais perto (num ponto a até
 * `hordeSpreadM` dele); o bot de apoio do time 0 fica perto do humano mais perto. `false` = ninguém (segue o passeio
 * do Warfare).
 */
function pickHordeGoal(
  c: AiContext,
  b: SoldierBrain,
  e: number,
  x: number,
  y: number,
  z: number,
  from: number,
): boolean {
  const view = c.view!;
  const nav = view.nav!;
  const horde = view.team[e] === 1;
  let target = -1;
  let best = Infinity;
  for (let i = 0; i < view.count; i++) {
    if (i === e || view.kind[i] !== ENTITY_KIND.bobo || !c.living(i) || view.team[i] !== 0) continue;
    // A horda caça quem está de pé; o apoio fica com o humano, caído ou não.
    if (horde && (view.flags[i]! & F.downed) !== 0) continue;
    if (!horde) {
      const ctrl = view.controller[i]!;
      if (ctrl < 0 || ctrl >= MAX_HUMANS) continue;
    }
    const d = Math.hypot(view.position[i * 3]! - x, view.position[i * 3 + 2]! - z);
    if (d < best) {
      best = d;
      target = i;
    }
  }
  if (target < 0) return false;
  const r = horde ? AI_SOLDIER.hordeSpreadM : AI_SOLDIER.hordeGuardM;
  const n = nav.nearestNode(
    view.position[target * 3]! + b.rng.range(-r, r),
    view.position[target * 3 + 1]!,
    view.position[target * 3 + 2]! + b.rng.range(-r, r),
  );
  if (n < 0 || (from >= 0 && nav.component[n] !== nav.component[from])) return false;
  nav.nodePosition(n, nodePos, 0);
  setWanderGoal(c, b, e);
  return true;
}

/**
 * M9 (fase 2): o passeio da eliminação do Sandbox: um ponto a até `huntSpreadM` do inimigo vivo mais perto (de
 * qualquer time; o grupo chega espalhado). `false` = ninguém alcançável (segue o passeio do Warfare).
 */
function pickHuntGoal(c: AiContext, b: SoldierBrain, e: number, x: number, z: number, from: number): boolean {
  const view = c.view!;
  const nav = view.nav!;
  let target = -1;
  let best = Infinity;
  let targetNode = -1;
  for (let i = 0; i < view.count; i++) {
    if (view.kind[i] !== ENTITY_KIND.bobo || !c.living(i) || !c.hostile(e, i)) continue;
    const d = Math.hypot(view.position[i * 3]! - x, view.position[i * 3 + 2]! - z);
    if (d >= best) continue;
    // M9 (fase 2, revisão): o inimigo onde a navegação não chega (outra ilha, uma laje sem rampa) não segura a caça:
    // vale o próximo mais perto.
    const node = nav.nearestNode(view.position[i * 3]!, view.position[i * 3 + 1]!, view.position[i * 3 + 2]!);
    if (node < 0 || (from >= 0 && nav.component[node] !== nav.component[from])) continue;
    best = d;
    target = i;
    targetNode = node;
  }
  if (target < 0) return false;
  const r = AI_SOLDIER.huntSpreadM;
  let n = nav.nearestNode(
    view.position[target * 3]! + b.rng.range(-r, r),
    view.position[target * 3 + 1]!,
    view.position[target * 3 + 2]! + b.rng.range(-r, r),
  );
  if (n < 0 || (from >= 0 && nav.component[n] !== nav.component[from])) n = targetNode;
  nav.nodePosition(n, nodePos, 0);
  setWanderGoal(c, b, e);
  return true;
}

/** M14 (G): o passeio atrás de quem está no último degrau do Gun Game (`ladderPrey`), num ponto perto dele. */
function pickLadderGoal(c: AiContext, b: SoldierBrain, e: number, from: number): boolean {
  const prey = ladderPrey(c, b, e);
  if (prey < 0) return false;
  const view = c.view!;
  const nav = view.nav!;
  const r = AI_GUN_GAME.huntSpreadM;
  const n = nav.nearestNode(
    view.position[prey * 3]! + b.rng.range(-r, r),
    view.position[prey * 3 + 1]!,
    view.position[prey * 3 + 2]! + b.rng.range(-r, r),
  );
  if (n < 0 || (from >= 0 && nav.component[n] !== nav.component[from])) return false;
  nav.nodePosition(n, nodePos, 0);
  setWanderGoal(c, b, e);
  return true;
}

/** M7 (fase 3): rascunho do ponto de passeio do BoboStrike (x, y, z e o raio). */
const strikeSpot = new Float64Array(4);

/** M7 (fase 3): o passeio do BoboStrike: um nó perto do site da rodada (ou da bomba), espalhado pelo raio. */
function pickStrikeGoal(c: AiContext, b: SoldierBrain, e: number, y: number, from: number): boolean {
  const view = c.view!;
  const nav = view.nav!;
  if (!strikeWander(c, e, b.controller, strikeSpot)) return false;
  const r = strikeSpot[3]!;
  const n = nav.nearestNode(
    strikeSpot[0]! + b.rng.range(-r, r),
    strikeSpot[1]! || y,
    strikeSpot[2]! + b.rng.range(-r, r),
  );
  if (n < 0 || (from >= 0 && nav.component[n] !== nav.component[from])) return false;
  nav.nodePosition(n, nodePos, 0);
  setWanderGoal(c, b, e);
  return true;
}

/** M7 (fase 7): o passeio do Royale: um ponto de loot dentro do próximo círculo (já na navegação). */
function pickRoyaleGoal(c: AiContext, b: SoldierBrain, e: number, from: number): boolean {
  const view = c.view!;
  const nav = view.nav!;
  if (!royaleWander(c, e, b.rng.int(0, 1 << 16), strikeSpot)) return false;
  const n = nav.nearestNode(strikeSpot[0]!, strikeSpot[1]!, strikeSpot[2]!);
  if (n < 0 || (from >= 0 && nav.component[n] !== nav.component[from])) return false;
  nav.nodePosition(n, nodePos, 0);
  setWanderGoal(c, b, e);
  return true;
}

/** Rascunho do centro da célula de calor (x, z). */
const cellPos = new Float64Array(2);

/** O objetivo de passeio é o nó em `nodePos`; fica no quadro do time (para os aliados andarem junto). */
function setWanderGoal(c: AiContext, b: SoldierBrain, e: number): void {
  b.goalX = nodePos[0]!;
  b.goalY = nodePos[1]!;
  b.goalZ = nodePos[2]!;
  b.hasGoal = true;
  const board = c.board;
  if (board !== null && e >= 0) {
    board.goalX[e] = b.goalX;
    board.goalZ[e] = b.goalZ;
    board.goalTick[e] = c.tick;
  }
}

/** Líder da dupla (N3): o aliado bot de controlador menor mais perto, a até `buddyM`, com objetivo recente; -1. */
function findLeader(c: AiContext, b: SoldierBrain, e: number, t: SoldierTiming): number {
  const view = c.view!;
  const board = c.board!;
  const x = view.position[e * 3]!;
  const z = view.position[e * 3 + 2]!;
  let best = -1;
  let bestD2 = AI_TEAM.buddyM * AI_TEAM.buddyM;
  for (let j = 0; j < view.count; j++) {
    if (j === e || !c.living(j) || view.kind[j] !== ENTITY_KIND.bobo || c.hostile(e, j)) continue;
    if (view.controller[j]! >= b.controller || c.tick - board.goalTick[j]! > t.buddyGoalAge) continue;
    const dx = view.position[j * 3]! - x;
    const dz = view.position[j * 3 + 2]! - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      best = j;
      bestD2 = d2;
    }
  }
  return best;
}

/** Com alvo à vista: mira, atira e se mexe conforme o nível. Devolve os botões; escreve o strafe em `local`. */
function combat(c: AiContext, b: SoldierBrain, e: number, tick: number, t: SoldierTiming): number {
  const view = c.view!;
  const sk = b.skill;
  const e3 = e * 3;
  const fl = view.flags[e]!;
  const ex = view.position[e3]!;
  const ey = view.position[e3 + 1]! + viewEyeHeight(view, e, fl);
  const ez = view.position[e3 + 2]!;
  // Cabeça ou tronco na postura e no pitch do alvo, levados ao mundo pelo yaw dele; de tempos em tempos (e quando o
  // alvo troca de postura), o bot escolhe a parte que ele vê da caixa (o antebraço armado pode tapar o centro).
  const ready = tick >= b.reactionReadyTick;
  const off = b.aimOffset;
  const tg = b.target;
  const posture = figurePostureOf(view.flags[tg]!, weaponGrip(view.weapon[tg]!), view.kind[tg]!);
  if (ready && c.aimsLeft > 0 && (tick >= b.aimOffsetNextTick || posture !== b.aimOffsetPosture)) {
    // Teto por tick (`AI_SOLDIER.visibleAimPerTick`): sem vaga, fica a escolha anterior e tenta no próximo tick.
    c.aimsLeft--;
    c.aimsTotal++;
    eyePoint.x = ex;
    eyePoint.y = ey;
    eyePoint.z = ez;
    b.aimOffsetScale = chaosScaleOf(view, tg);
    visibleAimOffset(view, tg, b.aimHead, eyePoint, off, b.aimOffsetScale);
    b.aimOffsetPosture = posture;
    b.aimOffsetNextTick = tick + t.visibleAimRefresh;
  }
  // M9 (fase 1): o ponto cresce com o corpo do alvo (fase 1b: o do gigante debaixo de teto, na escala apertada, que
  // fica abaixo da laje). Revisão: o desvio da parte vista vai na escala de agora (escolhido noutra, na proporção).
  targetAimPoint(view, b, aimPoint);
  let dx = aimPoint.x - ex;
  let dy = aimPoint.y - ey;
  let dz = aimPoint.z - ez;
  let horiz = Math.sqrt(dx * dx + dz * dz);
  let dist = Math.sqrt(horiz * horiz + dy * dy);
  // M12 (fase 7a): a velocidade que o bot estima do alvo (atrasa τ = 0,3·reação): os adiantamentos de projétil usam
  // ela, e a mira fica para trás quando o alvo muda de velocidade (o strafe que vira).
  trackTarget(view, b);
  const estVx = b.estVx;
  const estVz = b.estVz;

  // M2: slot pela distância e pela munição; a decisão de tiro vale para a arma NA MÃO (a troca leva 0,4 s).
  if (view.ladder !== null) chooseLadderSlot(view, b, e, dist);
  else chooseSlot(view, b, e, dist);
  const held = weaponDef(view.weapon[e]!);
  const use: AiWeaponUse = aiWeaponUse(held);
  // M10 (fase 7): a besta e o lança-granadas sobem a mira pelo arco do projétil (a conta da granada, `throwPitch`).
  let arcPitch = Number.NaN;
  const t3 = tg * 3;
  // M12 (fase 7a): mira em pos − (v − v̂)·τ.
  const lagX = (view.velocity[t3]! - estVx) * b.lagS;
  const lagZ = (view.velocity[t3 + 2]! - estVz) * b.lagS;
  if (held !== null && use.splash && held.projectileSpeed > 0) {
    // Foguete: no pé do alvo, adiantado pelo tempo de voo (pela velocidade estimada).
    const flight = dist / held.projectileSpeed;
    dx = view.position[t3]! + estVx * flight - lagX - ex;
    dy = view.position[t3 + 1]! + 0.1 - ey;
    dz = view.position[t3 + 2]! + estVz * flight - lagZ - ez;
    horiz = Math.sqrt(dx * dx + dz * dz);
    dist = Math.sqrt(horiz * horiz + dy * dy);
    if (held.projectileGravity > 0) arcPitch = arcAim(horiz, dy, held.projectileSpeed, held.projectileGravity);
  } else {
    dx -= lagX;
    dz -= lagZ;
    if (held !== null && held.fire === WEAPON_FIRE.bolt && held.projectileSpeed > 0) {
      // M10 (fase 7): o virote: no ponto de sempre (cabeça ou tronco), adiantado pelo voo, com a mira subindo pelo arco.
      const flight = dist / held.projectileSpeed;
      dx += estVx * flight;
      dz += estVz * flight;
      arcPitch = arcAim(Math.sqrt(dx * dx + dz * dz), dy, held.projectileSpeed, held.projectileGravity);
    } else if (held !== null && held.fire === WEAPON_FIRE.projectile && held.projectileSpeed > 0) {
      // M6 (fase 5): a bola de tinta: no ponto de sempre, adiantado pelo voo, e mais alto pela queda (½·g·t²).
      const flight = dist / held.projectileSpeed;
      dx += estVx * flight;
      dy += 0.5 * held.projectileGravity * flight * flight;
      dz += estVz * flight;
    }
    horiz = Math.sqrt(dx * dx + dz * dz);
    dist = Math.sqrt(horiz * horiz + dy * dy);
  }
  let goalYaw = Math.atan2(-dx, -dz);
  let goalPitch = Number.isNaN(arcPitch) ? Math.atan2(dy, horiz) : arcPitch;
  let buttons = 0;

  // M12 (fase 7a): conta os tiros da rajada em todo tick de combate (o gatilho pode estar solto agora).
  // M14 (C): a giratória não solta o gatilho entre rajadas (perderia o giro).
  const burstOk = (held !== null && held.spinUpS > 0) || burstAllows(view, b, e, held, dist, tick, t);
  if (ready) {
    // M12 (fase 7a): o erro deriva (Ornstein-Uhlenbeck, passo de 0,1 s) e fecha com a aquisição.
    stepAimError(b, tick, t);
    const scale = aimErrorScale(b, tick);
    b.errYaw = b.errZYaw * scale;
    b.errPitch = b.errZPitch * scale;
    goalYaw += b.errYaw - sk.recoilControl * view.recoilYaw[e]!;
    goalPitch += b.errPitch - sk.recoilControl * view.recoilPitch[e]!;
    b.aimYaw = turnToward(b.aimYaw, goalYaw, b.turnStep);
    b.aimPitch = clamp(moveToward(b.aimPitch, goalPitch, b.turnStep), -HALF_PI, HALF_PI);
    const remaining = Math.max(Math.abs(angleDelta(b.aimYaw, goalYaw)), Math.abs(goalPitch - b.aimPitch));
    const tolerance = FIRE_TOLERANCE + Math.atan(0.25 / Math.max(dist, 1));
    let fire = remaining <= tolerance && burstOk && canFire(view, b, e, held, use, dist);
    if (held !== null && hasTriggerAct(held)) {
      fire = triggerAct(view, e, held, fire, remaining, tolerance);
      b.releaseCharge = !fire;
    }
    if (fire) buttons |= BUTTON.fire;
    if (dist > use.adsMinM) buttons |= BUTTON.ads;
  } else {
    // M12 (fase 7a): durante a reação o bot ainda não "notou": gira devagar para o alvo, sem ADS (e, abaixo, sem andar).
    const step = b.turnStep * AI_FEEL.reactingTurnMul;
    b.aimYaw = turnToward(b.aimYaw, goalYaw, step);
    b.aimPitch = clamp(moveToward(b.aimPitch, goalPitch, step), -HALF_PI, HALF_PI);
  }
  // Semiautomática: solta o gatilho um tick entre dois tiros (a sim só atira na borda).
  if (held !== null && !held.automatic && held.chargeS === 0 && (buttons & BUTTON.fire) !== 0 && b.fireHeld)
    buttons &= ~BUTTON.fire;
  b.fireHeld = (buttons & BUTTON.fire) !== 0;

  local.x = 0;
  // Distância preferida da arma e da personalidade (fase 3g): chega perto, recua (foguete, sniper, Covarde) ou segura a
  // posição; a faca vai em cima.
  const rung = view.ladder !== null ? use.ladderM : undefined;
  const approach = rung ?? personaApproach(b, use);
  local.y = dist > Math.max(approach, 1) ? 1 : dist < (rung !== undefined ? 0 : personaRetreat(b, use)) ? -1 : 0;
  switch (sk.combatMove) {
    case 'none':
      break;
    case 'light':
      if (tick >= b.strafeUntil) {
        b.strafeActive = b.rng.chance(0.5);
        b.strafeDir = b.rng.chance(0.5) ? 1 : -1;
        b.strafeUntil = tick + t.ticks60(b.rng.int(36, 84));
      }
      if (b.strafeActive) local.x = b.strafeDir;
      break;
    case 'strafe':
    case 'strafeDodge':
      if (tick >= b.strafeUntil) {
        b.strafeDir = b.rng.chance(0.7) ? -b.strafeDir : b.strafeDir;
        b.strafeUntil = tick + t.ticks60(b.rng.int(24, 60));
      }
      local.x = b.strafeDir;
      if (sk.combatMove === 'strafeDodge') {
        // Agacha em rajadas enquanto troca tiro; pulinho de esquiva só fora do tiro (no ar a dispersão é 2,5x). M12
        // (fase 7a): o pulinho era na reação, que agora é parada; vai para a recarga (de novo fora do tiro).
        if (ready && tick >= b.dodgeDecisionTick) {
          b.dodgeDecisionTick = tick + t.ticks60(b.rng.int(18, 42));
          b.crouchUntil = b.rng.chance(0.4) ? b.dodgeDecisionTick : 0;
        }
        if (tick < b.crouchUntil) buttons |= BUTTON.crouch;
        if ((fl & F.reloading) !== 0 && tick >= b.nextJumpTick && (fl & F.onGround) !== 0) {
          buttons |= BUTTON.jump;
          b.nextJumpTick = tick + t.ticks60(b.rng.int(40, 100));
        }
      }
      break;
  }
  // M14 (B): a arma que só vale de perto corre até lá (sem mirar nem trocar de lado no caminho).
  if (use.rushM !== undefined && dist > use.rushM) {
    buttons = (buttons & ~(BUTTON.ads | BUTTON.crouch)) | BUTTON.sprint;
    local.x = 0;
    local.y = 1;
  }
  buttons = personaCombat(c, b, e, t, buttons, dist, approach, local);
  if (!ready) {
    // M12 (fase 7a): a reação aparece: parado (nem anda, nem corre, nem pula) e sem ADS até ela vencer. Revisão: nem
    // atira (o tiro pro alto do Lunático, o Kamikaze puxando a granada); a granada que o Kamikaze já cozinha segue na
    // mão (soltar o gatilho a jogaria).
    local.x = 0;
    local.y = 0;
    buttons &= ~(BUTTON.ads | BUTTON.sprint | BUTTON.jump | (b.kamikazeCooking ? 0 : BUTTON.fire));
    if ((buttons & BUTTON.fire) === 0) b.fireHeld = false;
  }
  // Strafe batendo em parede: troca de lado.
  if (local.x !== 0) {
    const side = b.aimYaw - (local.x > 0 ? HALF_PI : -HALF_PI);
    if (probe(view, view.position[e3]!, view.position[e3 + 1]!, view.position[e3 + 2]!, side) === PROBE_BLOCKED) {
      b.strafeDir = -b.strafeDir;
      local.x = -local.x;
    }
  }
  return buttons;
}

/**
 * M10 (fase 7): o pitch que leva um projétil de saída `v` (m/s) e gravidade `g` (m/s²) a um ponto `d` m à frente e `dy`
 * m acima (o arco baixo); fora do alcance, 45° (o mais longe que ele vai).
 */
function arcAim(d: number, dy: number, v: number, g: number): number {
  if (g <= 0) return Math.atan2(dy, d);
  const p = throwPitch(d, dy, v, g);
  return Number.isNaN(p) ? Math.PI / 4 : p;
}

/** Pente e reserva do slot `slot` de `e` vazios? */
function slotEmpty(view: SimView, e: number, slot: number): boolean {
  const k = e * WEAPON_SLOT_COUNT + slot;
  return view.slotClip[k] === 0 && view.slotReserve[k] === 0;
}

/**
 * Slot do bot em combate (M2, fase 1d): faca com o alvo colado (menos de escopeta na mão: ela mata de perto), pistola
 * com a primária vazia ou com o alvo perto demais para a primária (`pistolBelowM`), senão a primária. Volta com
 * folga (`AI_KNIFE.backM`, `AI_PISTOL_HYSTERESIS_M`) para não trocar sem parar.
 */
function chooseSlot(view: SimView, b: SoldierBrain, e: number, dist: number): void {
  const primary = weaponDef(view.loadout[e * WEAPON_SLOT_COUNT + WEAPON_SLOT.primary]!);
  const primaryUse = aiWeaponUse(primary);
  const primaryEmpty = slotEmpty(view, e, WEAPON_SLOT.primary);
  const pistolEmpty = slotEmpty(view, e, WEAPON_SLOT.secondary);
  // M2 (fase 3g): loadout restrito (regra do bot): sem faca não troca para ela; sem nada além da primária, fica nela.
  const hasMelee = hasSlotWeapon(view, e, WEAPON_SLOT.melee);
  // M14 (B): longe demais para a primária, ou o pente dela acabou na cara do alvo: a secundária.
  const side = !pistolEmpty && !primaryEmpty && sideNow(view, e, primaryUse, dist, b.wantSlot);
  let want = b.wantSlot;
  // As escopetas (M10: a automática também) matam de perto: com elas, nada de faca (`closeKill`).
  if (dist < AI_KNIFE.switchM && primaryUse.closeKill !== true && hasMelee) want = WEAPON_SLOT.melee;
  else if (want === WEAPON_SLOT.melee && (dist > AI_KNIFE.backM || !hasMelee)) want = WEAPON_SLOT.primary;
  if (want !== WEAPON_SLOT.melee) {
    const tooClose = primaryUse.pistolBelowM > 0 && dist < primaryUse.pistolBelowM;
    if (side) want = WEAPON_SLOT.secondary;
    else if (primaryEmpty || tooClose) {
      want = !pistolEmpty ? WEAPON_SLOT.secondary : hasMelee ? WEAPON_SLOT.melee : WEAPON_SLOT.primary;
    } else if (
      want === WEAPON_SLOT.secondary &&
      (primaryUse.pistolBelowM === 0 || dist > primaryUse.pistolBelowM + AI_PISTOL_HYSTERESIS_M)
    ) {
      want = WEAPON_SLOT.primary;
    }
  }
  b.wantSlot = want;
}

/** O slot `slot` de `e` tem arma (o loadout restrito tira armas)? */
function hasSlotWeapon(view: SimView, e: number, slot: number): boolean {
  return weaponDef(view.loadout[e * WEAPON_SLOT_COUNT + slot]!) !== null;
}

/**
 * A arma na mão pode atirar agora? Munição (a faca não usa), alcance da faca, ADS completo da sniper e distância
 * segura do foguete. De perto, a sniper espera a troca pela pistola ou faca, se houver (fase 3g: o Camper Carl só tem
 * a sniper); o foguete nunca atira colado, menos no Kamikaze.
 */
function canFire(
  view: SimView,
  b: SoldierBrain,
  e: number,
  held: ReturnType<typeof weaponDef>,
  use: AiWeaponUse,
  dist: number,
): boolean {
  if (held === null) return false;
  if (held.returns) return canThrowBack(view, e, held, dist);
  if (held.fire === WEAPON_FIRE.melee) return dist <= held.meleeRangeM;
  if (held.clipSize > 0 && heldClip(view, e) === 0) return false;
  if (use.fireMaxM !== undefined && dist > use.fireMaxM) return false;
  // M2 (fase 4e): sem ADS na partida, a sniper atira sem esperar a mira cheia.
  if (use.needFullAds && view.mods.ads && view.adsAmount[e]! < 0.95) return false;
  if (use.pistolBelowM > 0 && dist < use.pistolBelowM) {
    // M14 (G): no Gun Game a mão já é a escolha (a faca só quando vale): a sniper de perto atira.
    const other = use.splash
      ? b.personality.preset !== 'kamikaze'
      : view.ladder !== null
        ? false
        : !slotEmpty(view, e, WEAPON_SLOT.secondary) || hasSlotWeapon(view, e, WEAPON_SLOT.melee);
    if (other) return false;
  }
  return true;
}

/**
 * Sem navegação (mapas do M0 e de teste): anda reto até o objetivo com desvio simples por sondas. Devolve a direção
 * no mundo em `steer` e os botões.
 */
function travelDirect(
  c: AiContext,
  b: SoldierBrain,
  x: number,
  y: number,
  z: number,
  gx: number,
  gz: number,
  t: SoldierTiming,
): number {
  const view = c.view!;
  const tick = c.tick;
  let buttons = 0;
  let heading = Math.atan2(-(gx - x), -(gz - z));
  if (tick < b.detourUntil) {
    heading = b.detourHeading;
  } else {
    const res = probe(view, x, y, z, heading);
    if (res === PROBE_BLOCKED) {
      let found = false;
      for (let side = 0; side < 2 && !found; side++) {
        const sign = side === 0 ? b.detourSign : -b.detourSign;
        for (let k = 1; k <= 3; k++) {
          const h = heading + sign * k * 45 * DEG_TO_RAD;
          if (probe(view, x, y, z, h) !== PROBE_BLOCKED) {
            b.detourHeading = wrapAngle(h);
            b.detourUntil = tick + t.detour;
            heading = b.detourHeading;
            found = true;
            break;
          }
        }
      }
      if (!found) pickWanderGoal(c, b, x, y, z, t);
    } else if (res === PROBE_JUMP) {
      buttons |= BUTTON.jump;
    }
  }
  steer.x = -Math.sin(heading);
  steer.z = -Math.cos(heading);
  const dx = gx - x;
  const dz = gz - z;
  steer.remaining = Math.sqrt(dx * dx + dz * dz);
  return buttons;
}

/** Sem alvo à vista: vai até onde viu/ouviu o inimigo, ou passeia. Devolve os botões; o movimento vai em `local`. */
function travel(c: AiContext, b: SoldierBrain, e: number, t: SoldierTiming): number {
  const view = c.view!;
  const tick = c.tick;
  const e3 = e * 3;
  const x = view.position[e3]!;
  const y = view.position[e3 + 1]!;
  const z = view.position[e3 + 2]!;
  const onGround = (view.flags[e]! & F.onGround) !== 0;
  const f = b.follower;
  let buttons = 0;

  let gx: number;
  let gy: number;
  let gz: number;
  let orderMode: number = ORDER_GOAL.none;
  // M2 (fase 3e): sem pista, o N3 vai atrás do aviso mais novo do time (cada aviso uma vez).
  const board = c.board;
  if (!b.hasLastKnown && board !== null && b.intelligence.callouts) {
    const k = board.freshest(view.team[e]!, x, z, tick, t.pingMaxAge, AI_TEAM.pingMaxM);
    if (k >= 0 && board.pingTick[k] !== b.pingTakenTick) {
      b.pingTakenTick = board.pingTick[k]!;
      b.hasLastKnown = true;
      b.lastSeenTick = board.pingTick[k]!;
      b.lastKnownX = board.pingX[k]!;
      b.lastKnownY = board.pingY[k]!;
      b.lastKnownZ = board.pingZ[k]!;
    }
  }
  const scouting = !b.hasLastKnown;
  if (b.strikeAct !== STRIKE_ACT.none || b.royaleAct !== ROYALE_ACT.none) {
    // M7 (fase 3): indo plantar, desarmar ou pegar a bomba. Fase 7: indo ao item, à zona ou parado curando.
    gx = b.objX;
    gy = b.objY;
    gz = b.objZ;
  } else if (b.reviveTarget >= 0) {
    // M3 (fase 3a): indo levantar o colega caído.
    const r3 = b.reviveTarget * 3;
    gx = view.position[r3]!;
    gy = view.position[r3 + 1]!;
    gz = view.position[r3 + 2]!;
  } else if (b.repairWindow >= 0) {
    // M3 (fase 3d): indo consertar a janela (o ponto do lado de dentro).
    const mo = view.mapObjects!;
    const w = b.repairWindow;
    gx = mo.bx[w]! - mo.bnx[w]! * AI_SUPPORT.repairSpotM;
    gy = mo.by[w]!;
    gz = mo.bz[w]! - mo.bnz[w]! * AI_SUPPORT.repairSpotM;
  } else if (b.coverPhase === COVER_PHASE.going) {
    // M2 (fase 3c): indo para a cobertura.
    gx = b.coverX;
    gy = b.coverY;
    gz = b.coverZ;
  } else if (tick < b.flankUntil) {
    // M2 (fase 3d): passando pelo ponto de flanco antes de voltar à caça.
    gx = b.flankX;
    gy = b.flankY;
    gz = b.flankZ;
    const fdx = gx - x;
    const fdz = gz - z;
    if (fdx * fdx + fdz * fdz < GOAL_REACHED * GOAL_REACHED || f.failed) b.flankUntil = 0;
  } else if ((orderMode = orderGoal(view, b, tick, x, y, z, orderAt)) !== ORDER_GOAL.none) {
    // M8 (fase 6): a ordem do humano aliado (Vem comigo, Segura aqui, Ataca ali, Me cobre) vem antes da caça e do
    // passeio; com inimigo à vista, o bot briga antes (o combate vem antes do passeio).
    gx = orderAt.x;
    gy = orderAt.y;
    gz = orderAt.z;
  } else if (b.hasLastKnown && tick - b.lastSeenTick < t.chase) {
    // M12 (fase 7a): sem fila indiana: cada bot desvia 1,5–3 m para o lado dele (refeito quando a pista anda mais que
    // `spreadRedoM`: a pista do alvo à vista anda a cada percepção, e refazer o lado sempre mexeria o objetivo e a rota);
    // sem rota até o ponto desviado, tenta o ponto exato antes de largar a pista.
    const sdx = b.lastKnownX - b.spreadForX;
    const sdz = b.lastKnownZ - b.spreadForZ;
    if (!(sdx * sdx + sdz * sdz <= AI_FEEL.spreadRedoM * AI_FEEL.spreadRedoM)) {
      spreadFor(b, x, z);
      b.spreadOn = true;
    }
    if (f.failed && b.spreadOn) {
      b.spreadOn = false;
      f.clear();
    }
    gx = b.lastKnownX + (b.spreadOn ? b.spreadX : 0);
    gy = b.lastKnownY;
    gz = b.lastKnownZ + (b.spreadOn ? b.spreadZ : 0);
    // Chegou: perto do ponto desviado ou, na área, perto do ponto da pista e no mesmo andar (o desviado pode cair fora
    // da navegação, e a rota para no nó mais perto dele).
    const near = GOAL_REACHED + (b.spreadOn ? Math.hypot(b.spreadX, b.spreadZ) : 0);
    const ddx = gx - x;
    const ddz = gz - z;
    const ldx = b.lastKnownX - x;
    const ldz = b.lastKnownZ - z;
    const sameFloor = Math.abs(b.lastKnownY - y) < AI_PATH.arriveDy;
    if (
      ddx * ddx + ddz * ddz < GOAL_REACHED * GOAL_REACHED ||
      (sameFloor && ldx * ldx + ldz * ldz < near * near) ||
      f.failed
    ) {
      b.hasLastKnown = false;
    }
  } else {
    b.hasLastKnown = false;
    // M2 (fase 3g): o objetivo da personalidade (ponto do Camper, presa, humano do Suporte) vem antes do passeio.
    if (!personaGoal(c, b, e, t, x, y, z)) {
      if (b.hasGoal) stretchWander(b, f, tick, t);
      const ddx = b.goalX - x;
      const ddz = b.goalZ - z;
      // M10 (fase 1c): chegou é no mesmo andar; embaixo do objetivo (o patamar da torre visto do térreo) não conta.
      const reached = ddx * ddx + ddz * ddz < GOAL_REACHED * GOAL_REACHED && Math.abs(b.goalY - y) < AI_PATH.arriveDy;
      if (!b.hasGoal || tick >= b.goalUntil || reached || f.failed) {
        if (f.failed) f.clear();
        pickWanderGoal(c, b, x, y, z, t);
      }
    }
    gx = b.goalX;
    gy = b.goalY;
    gz = b.goalZ;
  }

  const paths = c.paths;
  // M8 (fase 6, revisão): sem rota até o ponto da ordem, o Segura aqui e o Ataca ali caem; o Vem comigo e o Me cobre
  // esperam parados (quem mandou pode voltar para onde dá para chegar). Sem isso, o bot empacava até o Destravar.
  if (orderMode === ORDER_GOAL.go && view.nav !== null) {
    paths.want(f, x, y, z, gx, gy, gz, tick, b.lodA ? t.replanA : b.lodC ? t.replanC : t.replanB);
    if (f.failed) {
      if (b.order === ORDER.hold || b.order === ORDER.attack) dropOrder(b);
      orderMode = ORDER_GOAL.stay;
    }
  }
  if (orderMode === ORDER_GOAL.stay) {
    // M8 (fase 6): parado pela ordem (colado em quem mandou ou no ponto do Segura aqui): sem rota, e ficar parado
    // não conta como empacar (nem o Destravar nem o pulo).
    steer.x = 0;
    steer.z = 0;
    steer.remaining = 0;
    steer.jump = false;
    steer.crouch = false;
    b.progressTick = tick;
    b.progressX = x;
    b.progressZ = z;
    b.progressBest = Infinity;
    b.stuckTick = tick;
    b.stuckX = x;
    b.stuckZ = z;
  } else if (view.nav !== null) {
    paths.want(f, x, y, z, gx, gy, gz, tick, b.lodA ? t.replanA : b.lodC ? t.replanC : t.replanB);
    if (!paths.steer(f, x, y, z, onGround, steer)) {
      // Sem rota ainda (na fila), ou chegou: vai reto até o objetivo.
      const dx = gx - x;
      const dz = gz - z;
      const d = Math.sqrt(dx * dx + dz * dz);
      steer.x = d > 0.2 ? dx / d : 0;
      steer.z = d > 0.2 ? dz / d : 0;
      steer.remaining = d;
    }
    if (steer.jump) buttons |= BUTTON.jump;
    if (steer.crouch) buttons |= BUTTON.crouch;
  } else {
    buttons |= travelDirect(c, b, x, y, z, gx, gz, t);
  }

  // Anti-frustração (GDD §3.8): 8 s sem andar 2 m nem chegar 1 m mais perto do objetivo → Destravar.
  const pmx = x - b.progressX;
  const pmz = z - b.progressZ;
  if (pmx * pmx + pmz * pmz >= AI_PATH.unstuckMoveM * AI_PATH.unstuckMoveM) {
    b.progressX = x;
    b.progressZ = z;
    b.progressBest = steer.remaining;
    b.progressTick = tick;
  } else if (
    Math.abs(gx - b.progressGoalX) > AI_PATH.replanGoalM ||
    Math.abs(gz - b.progressGoalZ) > AI_PATH.replanGoalM
  ) {
    // Objetivo novo: mede o caminho até ele, sem recomeçar a conta.
    b.progressGoalX = gx;
    b.progressGoalZ = gz;
    b.progressBest = steer.remaining;
  } else if (steer.remaining < b.progressBest - AI_PATH.unstuckProgressM) {
    b.progressBest = steer.remaining;
    b.progressTick = tick;
  } else if (tick - b.progressTick >= t.unstuck) {
    buttons |= BUTTON.unstuck;
    b.progressBest = Infinity;
    b.progressTick = tick;
    b.progressX = x;
    b.progressZ = z;
    b.stuckCount = 0;
    f.clear();
  }

  // Empacou: pula; de novo, pede outra rota (ou troca o lado do desvio); de novo, desiste do objetivo.
  if (tick - b.stuckTick >= t.stuck) {
    const mx = x - b.stuckX;
    const mz = z - b.stuckZ;
    if (steer.remaining > GOAL_REACHED && mx * mx + mz * mz < STUCK_DISTANCE * STUCK_DISTANCE) {
      b.detourSign = -b.detourSign;
      b.detourUntil = 0;
      b.stuckCount++;
      if (b.stuckCount === 2) f.invalidate();
      if (b.stuckCount >= 4) {
        b.stuckCount = 0;
        b.hasLastKnown = false;
        f.clear();
        pickWanderGoal(c, b, x, y, z, t);
      }
      buttons |= BUTTON.jump;
    } else {
      b.stuckCount = 0;
    }
    b.stuckTick = tick;
    b.stuckX = x;
    b.stuckZ = z;
  }

  // Afasta-se dos outros corpos (sem RVO).
  c.separation(e, x, y, z, push);
  let wx = steer.x + push.x * AI_PATH.separationWeight;
  let wz = steer.z + push.z * AI_PATH.separationWeight;
  const wl = Math.sqrt(wx * wx + wz * wz);
  const moving = wl > 1e-6;
  let heading = b.aimYaw;
  let look = b.aimYaw;
  if (moving) {
    wx /= wl;
    wz /= wl;
    heading = Math.atan2(-wx, -wz);
    // M2 (fase 3c): patrulha do N1: sem pista do inimigo, olha para os lados de tempos em tempos.
    look = heading;
    // M2 (fase 3f): o N4 pré-mira a célula mais quente perto (onde os humanos costumam estar).
    if (b.intelligence.learn && scouting && board !== null) {
      if (tick >= b.preAimNextTick) {
        b.preAimNextTick = tick + t.preAimEvery;
        const cell = board.hottest(view.team[e]!, x, z, AI_TEAM.preAimMinM, AI_TEAM.preAimMaxM, AI_TEAM.minHeat);
        b.preAimValid = cell >= 0;
        if (b.preAimValid) {
          board.cellCenter(cell, cellPos);
          b.preAimX = cellPos[0]!;
          b.preAimZ = cellPos[1]!;
        }
      }
    }
    const preAim = b.preAimValid && scouting ? Math.atan2(-(b.preAimX - x), -(b.preAimZ - z)) : heading;
    if (b.preAimValid && scouting && Math.abs(angleDelta(heading, preAim)) < HALF_PI) {
      look = preAim;
    } else if (b.intelligence.level >= 1 && scouting && b.coverPhase === COVER_PHASE.none) {
      if (tick >= b.scanNextTick) {
        b.scanNextTick = tick + b.rng.int(t.scanMin, t.scanMax + 1);
        b.scanUntil = tick + t.scanHold;
        b.scanOffset = (b.rng.chance(0.5) ? 1 : -1) * AI_PATROL.deg * DEG_TO_RAD;
      }
      if (tick < b.scanUntil) look = heading + b.scanOffset;
    }
  } else {
    wx = 0;
    wz = 0;
  }
  // M12 (fase 7a): olhar para a ameaça e para a pista (o comentário do `onDamaged` prometia "vira para lá"): ferido há
  // pouco e sem alvo, para de onde veio o dano (menos correndo para a cobertura); com pista a até 30 m e a até 100° do
  // rumo, para ela, na altura do olho (pré-mira o canto por onde a rota passa).
  const looking = !b.orderHold && lookTarget(view, b, e, tick, x, y, z, heading);
  if (looking) look = lookOut.yaw;
  if (moving || looking) b.aimYaw = turnToward(b.aimYaw, look, b.turnStep);
  // Olhando para a pista, ainda corre com ela a até 60° do rumo (a sim corre com o passo para a frente).
  const sprintTurn = looking && lookOut.clue ? LOOK_SPRINT_TURN : SPRINT_MAX_TURN;
  if (moving && steer.remaining > AI_SOLDIER.sprintMinM && Math.abs(angleDelta(b.aimYaw, heading)) < sprintTurn) {
    buttons |= BUTTON.sprint;
  }
  b.aimPitch = clamp(moveToward(b.aimPitch, looking ? lookOut.pitch : 0, b.turnStep), -HALF_PI, HALF_PI);
  // Direção desejada no mundo vira moveX/moveY relativos à mira atual (olha para onde anda).
  const s = Math.sin(b.aimYaw);
  const co = Math.cos(b.aimYaw);
  local.y = -s * wx - co * wz;
  local.x = co * wx - s * wz;
  if (b.wantSlot !== WEAPON_SLOT.primary && !slotEmpty(view, e, WEAPON_SLOT.primary)) b.wantSlot = WEAPON_SLOT.primary;
  else if (
    // RF (o Royale de faca): sem a primária, anda com a pistola (depois de uma briga de faca, a faca ficava na mão).
    c.royaleMode &&
    b.wantSlot === WEAPON_SLOT.melee &&
    slotEmpty(view, e, WEAPON_SLOT.primary) &&
    !slotEmpty(view, e, WEAPON_SLOT.secondary)
  )
    b.wantSlot = WEAPON_SLOT.secondary;
  const def = weaponDef(view.weapon[e]!);
  if (def && def.clipSize > 0 && heldClip(view, e) < def.clipSize / 2) buttons |= BUTTON.reload;
  return personaTravel(view, b, e, tick, t, buttons, local);
}

/** M12 (fase 7a): para onde o bot olha andando, quando não é o rumo (`lookTarget`). */
const lookOut = { yaw: 0, pitch: 0, clue: false };

/**
 * M12 (fase 7a): o olhar sem alvo à vista. Ferido há pouco (`alertUntil`), para de onde veio o dano, na horizontal
 * (menos correndo para a cobertura: aí corre de frente); senão, com pista a até `lookLastKnownM` e a até
 * `lookLastKnownDeg` do rumo, para ela, na altura do olho de quem estivesse lá. Escreve em `lookOut`; `false` = o
 * olhar de sempre (rumo, varredura, pré-mira).
 */
function lookTarget(
  view: SimView,
  b: SoldierBrain,
  e: number,
  tick: number,
  x: number,
  y: number,
  z: number,
  heading: number,
): boolean {
  if (!b.targetVisible && tick < b.alertUntil && b.coverPhase !== COVER_PHASE.going) {
    lookOut.yaw = Math.atan2(-(b.threatX - x), -(b.threatZ - z));
    lookOut.pitch = 0;
    lookOut.clue = false;
    return true;
  }
  if (!b.hasLastKnown) return false;
  const dx = b.lastKnownX - x;
  const dz = b.lastKnownZ - z;
  const d2 = dx * dx + dz * dz;
  if (d2 >= AI_FEEL.lookLastKnownM * AI_FEEL.lookLastKnownM || d2 < 0.25) return false;
  const yaw = Math.atan2(-dx, -dz);
  if (Math.abs(angleDelta(heading, yaw)) >= LOOK_LAST_KNOWN) return false;
  const eye = y + viewEyeHeight(view, e, view.flags[e]!);
  lookOut.yaw = yaw;
  lookOut.pitch = Math.atan2(b.lastKnownY + METRICS.eyeHeight - eye, Math.sqrt(d2));
  lookOut.clue = true;
  return true;
}

/** Distância (no plano) de `e` até `j`. */
function targetDistance(view: SimView, e: number, j: number): number {
  return Math.hypot(
    view.position[j * 3]! - view.position[e * 3]!,
    view.position[j * 3 + 2]! - view.position[e * 3 + 2]!,
  );
}

/** A arma na mão está sem pente, mas tem reserva? */
function clipOutWithReserve(view: SimView, e: number): boolean {
  const def = weaponDef(view.weapon[e]!);
  if (def === null || def.clipSize === 0 || heldClip(view, e) > 0) return false;
  return view.slotReserve[e * WEAPON_SLOT_COUNT + view.slot[e]!]! > 0;
}

/**
 * M2 (fase 3c): segurando a cobertura sem alvo à vista: agachado, parado, olhando para de onde veio o dano e
 * recarregando se o pente não está cheio.
 */
function holdCover(view: SimView, b: SoldierBrain, e: number): number {
  const e3 = e * 3;
  const goal = Math.atan2(-(b.threatX - view.position[e3]!), -(b.threatZ - view.position[e3 + 2]!));
  b.aimYaw = turnToward(b.aimYaw, goal, b.turnStep);
  b.aimPitch = moveToward(b.aimPitch, 0, b.turnStep);
  local.x = 0;
  local.y = 0;
  let buttons = BUTTON.crouch;
  const def = weaponDef(view.weapon[e]!);
  if (def && def.clipSize > 0 && heldClip(view, e) < def.clipSize) buttons |= BUTTON.reload;
  return buttons;
}

/** Um tick de um soldado: escreve o frame do controlador dele. */
/** M8 (fase 6): no Me cobre, quem mandou caído (até `AI_ORDERS.reviveSeekM`) vem antes do caído mais perto. */
function orderRevive(view: SimView, b: SoldierBrain, e: number): number | null {
  if (b.order !== ORDER.cover || !orderOwnerAlive(view, b)) return null;
  const o = b.orderOwner;
  if ((view.flags[o]! & F.downed) === 0) return null;
  const dx = view.position[o * 3]! - view.position[e * 3]!;
  const dz = view.position[o * 3 + 2]! - view.position[e * 3 + 2]!;
  return dx * dx + dz * dz <= AI_ORDERS.reviveSeekM * AI_ORDERS.reviveSeekM ? o : null;
}

/** M3 (fase 3a): o colega do mesmo time caído (e não levantando sozinho) mais perto, até `reviveSeekM`; senão -1. */
function downedAlly(c: AiContext, e: number): number {
  const view = c.view!;
  const e3 = e * 3;
  let best = -1;
  let bestD2 = AI_SUPPORT.reviveSeekM * AI_SUPPORT.reviveSeekM;
  for (let j = 0; j < view.count; j++) {
    if (j === e || view.kind[j] !== ENTITY_KIND.bobo || !c.living(j) || view.team[j] !== view.team[e]) continue;
    if ((view.flags[j]! & F.downed) === 0 || view.selfUp[j] === 1) continue;
    const dx = view.position[j * 3]! - view.position[e3]!;
    const dy = view.position[j * 3 + 1]! - view.position[e3 + 1]!;
    const dz = view.position[j * 3 + 2]! - view.position[e3 + 2]!;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = j;
    }
  }
  return best;
}

/** M7 (fase 7, revisão): um colega de esquadrão de pé a até `reviveSeekM` do caído `e`. */
function mateStandingNear(c: AiContext, e: number): boolean {
  const view = c.view!;
  const r2 = AI_SUPPORT.reviveSeekM * AI_SUPPORT.reviveSeekM;
  for (let j = 0; j < view.count; j++) {
    if (j === e || view.kind[j] !== ENTITY_KIND.bobo || !c.living(j) || view.team[j] !== view.team[e]) continue;
    if ((view.flags[j]! & F.downed) !== 0) continue;
    const dx = view.position[j * 3]! - view.position[e * 3]!;
    const dz = view.position[j * 3 + 2]! - view.position[e * 3 + 2]!;
    if (dx * dx + dz * dz <= r2) return true;
  }
  return false;
}

/** M3 (fase 3d): a janela com tábua faltando mais perto (pelo ponto de conserto, até `repairSeekM`), ou -1. */
function brokenWindow(view: SimView, e: number): number {
  const mo = view.mapObjects;
  if (mo === null) return -1;
  const e3 = e * 3;
  let best = -1;
  let bestD2 = AI_SUPPORT.repairSeekM * AI_SUPPORT.repairSeekM;
  for (let w = 0; w < mo.barricades; w++) {
    if (mo.planks[w]! >= ZOMBIE_BARRICADES.planks) continue;
    const dx = mo.bx[w]! - mo.bnx[w]! * AI_SUPPORT.repairSpotM - view.position[e3]!;
    const dy = mo.by[w]! - view.position[e3 + 1]!;
    const dz = mo.bz[w]! - mo.bnz[w]! * AI_SUPPORT.repairSpotM - view.position[e3 + 2]!;
    const d2 = dx * dx + dy * dy * 4 + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = w;
    }
  }
  return best;
}

/** M3 (fase 3d): vai até o ponto de conserto e, lá, olha para fora da janela e segura o usar (a sim repõe). */
function repairStep(
  c: AiContext,
  b: SoldierBrain,
  e: number,
  t: SoldierTiming,
  local: { x: number; y: number },
): number {
  const view = c.view!;
  const mo = view.mapObjects!;
  const w = b.repairWindow;
  const dx = mo.bx[w]! - mo.bnx[w]! * AI_SUPPORT.repairSpotM - view.position[e * 3]!;
  const dz = mo.bz[w]! - mo.bnz[w]! * AI_SUPPORT.repairSpotM - view.position[e * 3 + 2]!;
  if (dx * dx + dz * dz > AI_SUPPORT.repairReachM * AI_SUPPORT.repairReachM) return travel(c, b, e, t);
  b.aimYaw = turnToward(b.aimYaw, Math.atan2(-mo.bnx[w]!, -mo.bnz[w]!), b.turnStep);
  local.x = 0;
  local.y = 0;
  return BUTTON.use;
}

/**
 * M3 (fase 3a): o alvo visível é um zumbi a menos de `fightM` (atira em vez de ir levantar alguém). M6 (fase 6b): ou um
 * soldado da Horda armada (o time 1).
 */
function zombieClose(c: AiContext, view: SimView, b: SoldierBrain, e: number): boolean {
  if (b.target < 0 || !b.targetVisible) return false;
  const kind = view.kind[b.target];
  if (kind !== ENTITY_KIND.zombie && !(c.hordeArmed && kind === ENTITY_KIND.bobo && view.team[b.target] === 1)) {
    return false;
  }
  return targetDistance(view, e, b.target) < AI_SUPPORT.fightM;
}

/**
 * M7 (fase 3): vai até o objetivo do BoboStrike e, chegando, para e segura o usar (plantar ou desarmar; pegar a bomba é
 * só encostar).
 */
function strikeStep(
  c: AiContext,
  b: SoldierBrain,
  e: number,
  t: SoldierTiming,
  local: { x: number; y: number },
): number {
  const view = c.view!;
  const dx = b.objX - view.position[e * 3]!;
  const dz = b.objZ - view.position[e * 3 + 2]!;
  if (b.strikeAct === STRIKE_ACT.pickup || dx * dx + dz * dz > b.objReach * b.objReach) return travel(c, b, e, t);
  // Parado segurando o usar não é estar preso (andando até o objetivo, o Destravar do `travel` vale).
  b.progressTick = c.tick;
  local.x = 0;
  local.y = 0;
  b.aimPitch = moveToward(b.aimPitch, -0.6, b.turnStep);
  return BUTTON.use | BUTTON.crouch;
}

/**
 * M7 (fase 7): o passo do Royale: curando, parado e agachado segurando o usar (a sim conta os 3 s); indo ao item ou à
 * zona, o caminho; colado na arma da troca, o usar alternado (a sim troca na borda do botão).
 */
function royaleStep(
  c: AiContext,
  b: SoldierBrain,
  e: number,
  t: SoldierTiming,
  local: { x: number; y: number },
): number {
  const view = c.view!;
  if (b.royaleAct === ROYALE_ACT.heal) {
    b.progressTick = c.tick;
    local.x = 0;
    local.y = 0;
    return BUTTON.use | BUTTON.crouch;
  }
  const dx = b.objX - view.position[e * 3]!;
  const dz = b.objZ - view.position[e * 3 + 2]!;
  const there = dx * dx + dz * dz <= b.objReach * b.objReach;
  if (b.royaleAct === ROYALE_ACT.hold || (b.royaleAct === ROYALE_ACT.zone && there)) {
    // No ponto da zona: parado não é estar preso (o Destravar renasceria o bot longe, fora da zona).
    b.progressTick = c.tick;
    local.x = 0;
    local.y = 0;
    b.royaleUse = false;
    return 0;
  }
  if (b.royaleAct !== ROYALE_ACT.swap || !there) {
    b.royaleUse = false;
    return travel(c, b, e, t);
  }
  b.progressTick = c.tick;
  // A sim troca pela arma mais perto ao alcance: com outra mais perto, anda até ficar em cima da que quer.
  if (weaponForSwap(view, e) !== b.royaleItem) {
    b.royaleUse = false;
    local.x = 0;
    local.y = 1;
    b.aimYaw = turnToward(b.aimYaw, Math.atan2(-dx, -dz), b.turnStep);
    return 0;
  }
  local.x = 0;
  local.y = 0;
  b.royaleUse = !b.royaleUse;
  return b.royaleUse ? BUTTON.use : 0;
}

/** M3 (fase 3a): vai até o colega caído e, colado, olha para ele e segura o usar (a sim conta os 3 s). */
function reviveStep(
  c: AiContext,
  b: SoldierBrain,
  e: number,
  t: SoldierTiming,
  local: { x: number; y: number },
): number {
  const view = c.view!;
  const r = b.reviveTarget;
  const dx = view.position[r * 3]! - view.position[e * 3]!;
  const dz = view.position[r * 3 + 2]! - view.position[e * 3 + 2]!;
  const d2 = dx * dx + dz * dz;
  if (d2 > AI_SUPPORT.reviveReachM * AI_SUPPORT.reviveReachM) {
    const buttons = travel(c, b, e, t);
    // M7 (fase 7, revisão): no Royale, ainda perto (o caído escorrega um pouco), o usar continua apertado.
    return c.royaleMode && d2 < ROYALE_REVIVE_HOLD_M * ROYALE_REVIVE_HOLD_M ? buttons | BUTTON.use : buttons;
  }
  b.aimYaw = turnToward(b.aimYaw, Math.atan2(-dx, -dz), b.turnStep);
  local.x = 0;
  local.y = 0;
  return BUTTON.use;
}

/** M7 (fase 7, revisão): até onde o reviver do Royale segura o usar andando (a sim levanta a até 1,5 m). */
const ROYALE_REVIVE_HOLD_M = 1.4;

export function thinkSoldier(c: AiContext, b: SoldierBrain, f: InputFrame, t: SoldierTiming): void {
  const view = c.view!;
  f.seq = (f.seq + 1) & 0xffff;
  f.buttons = 0;
  f.moveX = 0;
  f.moveY = 0;
  const e = c.ctrlToEntity[b.controller]!;
  if (e < 0) return;
  // M9 (fase 1): o bot gigante foge do teto baixo nos caminhos.
  b.follower.giant = chaosMaskScaleOf(view, e) > 1;
  const fl = view.flags[e]!;
  if ((fl & F.dead) !== 0) {
    if (!b.wasDead) b.follower.clear();
    b.wasDead = true;
    // M8 (fase 6): morreu, a ordem cai.
    b.order = 0;
    b.orderOwner = -1;
    b.target = -1;
    b.targetVisible = false;
    b.wantSlot = WEAPON_SLOT.primary;
    b.fireHeld = false;
    f.weapon = WEAPON_SLOT.primary;
    return;
  }
  const tick = c.tick;
  if (b.wasDead) {
    b.wasDead = false;
    b.aimYaw = view.yaw[e]!;
    b.aimPitch = 0;
    b.target = -1;
    b.targetVisible = false;
    b.hasLastKnown = false;
    b.hasGoal = false;
    b.detourUntil = 0;
    b.lastHealth = view.health[e]!;
    b.stuckTick = tick;
    b.stuckX = view.position[e * 3]!;
    b.stuckZ = view.position[e * 3 + 2]!;
    b.stuckCount = 0;
    b.progressBest = Infinity;
    b.progressTick = tick;
    b.progressX = view.position[e * 3]!;
    b.progressZ = view.position[e * 3 + 2]!;
    b.maxHp = view.health[e]!;
    b.coverPhase = COVER_PHASE.none;
    b.grenadePhase = GRENADE_PHASE.none;
    b.holdAngleUntil = 0;
    b.flankUntil = 0;
    b.wasTargetVisible = false;
    b.follower.clear();
    personaSpawn(view, b, e, tick);
  }
  const hp = view.health[e]!;
  if (hp < b.lastHealth - 0.01) {
    b.alertUntil = tick + t.alert;
    // M2 (fase 3c): sabe de onde veio; o N1 talvez corra para a cobertura.
    onDamaged(c, b, e, t);
    personaOnDamaged(c, b, e, t);
  }
  b.lastHealth = hp;

  // Percepção no ritmo do LOD, quando o orçamento de raios do tick deixa (senão fica para o próximo tick).
  if (tick >= b.nextPerceiveTick && c.raysLeft >= 2) {
    b.lodA = b.targetVisible || c.nearObserver(view.position[e * 3]!, view.position[e * 3 + 2]!);
    // M7 (fase 7): o LOD C do Royale (longe de todo humano).
    b.lodC =
      c.royaleMode && !b.lodA && !c.observerWithin(view.position[e * 3]!, view.position[e * 3 + 2]!, AI_LOD.farM);
    perceive(c, b, e, tick, t);
    b.nextPerceiveTick = tick + (b.lodA ? t.perceptionA : b.lodC ? t.perceptionC : t.perceptionB);
  }
  if (b.target >= 0 && !targetValid(view, b)) {
    b.target = -1;
    b.targetVisible = false;
  }
  // M12 (fase 7a): a memória do alvo conta de quando ele foi VISTO (a pista do som ou do dano não o segura).
  if (b.target >= 0 && !b.targetVisible && tick - b.targetSeenTick > t.memory) b.target = -1;
  // M12 (fase 7a): a regra "sabe a área" e o raio da bala até o alvo à vista (o vidro: não atira, contorna).
  areaKnowledge(c, b, e, t);
  checkBullet(c, b, e, t);
  personaTick(c, b, e, t);

  // M2 (fase 3e): o N3 avisa o time de onde está o inimigo que vê.
  if (c.board !== null && b.intelligence.callouts && b.targetVisible && b.target >= 0 && tick >= b.pingNextTick) {
    const t3 = b.target * 3;
    c.board.post(view.team[e]!, view.position[t3]!, view.position[t3 + 1]!, view.position[t3 + 2]!, tick);
    b.pingNextTick = tick + t.pingEvery;
  }
  // M2 (fase 3d): perdeu o alvo de vista agora (segura o ângulo, talvez flanqueie).
  if (b.wasTargetVisible && !b.targetVisible) onTargetLost(c, b, e, t);
  b.wasTargetVisible = b.targetVisible;
  let buttons: number;
  b.releaseCharge = false;
  updateCover(view, b, e, tick, t);
  const closeFight = b.targetVisible && b.target >= 0 && targetDistance(view, e, b.target) < AI_COVER.fightBelowM;
  // M3 (fase 3a): no Bobo Zombies, o colega caído mais perto (sem zumbi colado: aí atira primeiro).
  b.reviveTarget =
    (c.zombiesMode || (c.royaleMode && view.royale !== null && view.royale.squad > 1 && !closeFight)) &&
    (view.flags[e]! & F.downed) === 0 &&
    !zombieClose(c, view, b, e)
      ? (orderRevive(view, b, e) ?? downedAlly(c, e))
      : -1;
  // M7 (fase 3): o objetivo do BoboStrike (plantar, desarmar, pegar a bomba); com inimigo perto à vista, briga antes.
  const prevAct = b.strikeAct;
  b.strikeAct = STRIKE_ACT.none;
  if (c.strikeMode) {
    // O passeio muda quando a bomba muda de estado (plantada: todo mundo para ela).
    const bomb = view.strike !== null ? view.strike.data[STRIKE_DATA.bomb]! : -1;
    if (bomb !== b.strikeBomb) {
      b.strikeBomb = bomb;
      b.hasGoal = false;
    }
    // A rota até o objetivo falhou: larga por um tempo (o passeio e o Destravar resolvem) e tenta de novo.
    if (prevAct !== STRIKE_ACT.none && b.follower.failed) b.strikeBlockUntil = tick + t.wander;
    if (tick >= b.strikeBlockUntil && strikeObjective(c, e, prevAct)) {
      const odx = strikeGoal.x - view.position[e * 3]!;
      const odz = strikeGoal.z - view.position[e * 3 + 2]!;
      const there = odx * odx + odz * odz <= strikeGoal.reach * strikeGoal.reach;
      // Indo, briga com quem estiver à vista; chegando, só com quem estiver perto.
      const fight = there ? closeFight : b.targetVisible && b.target >= 0;
      if (!fight) {
        b.strikeAct = strikeGoal.act;
        b.objX = strikeGoal.x;
        b.objY = strikeGoal.y;
        b.objZ = strikeGoal.z;
        b.objReach = strikeGoal.reach;
      }
    }
  }
  if (b.strikeAct !== prevAct) b.follower.invalidate();
  // M7 (fase 7): o objetivo do Royale (a zona, a cura, o item); com inimigo à vista, briga antes (indo para a zona,
  // só com quem estiver perto).
  const prevRoyale = b.royaleAct;
  const prevItem = b.royaleItem;
  b.royaleAct = ROYALE_ACT.none;
  // RF (revisão): sem arma de fogo e levando tiro de quem ele vê fora do alcance da faca, foge: a cobertura do outro
  // lado do atirador (fora da linha de tiro) ou, sem ela (campo aberto), um ponto longe do outro lado, antes de voltar ao
  // loot; fugindo, o loot espera.
  const unarmedRoyale = c.royaleMode && b.reviveTarget < 0 && !royaleHasGun(view, e);
  if (
    unarmedRoyale &&
    tick < b.alertUntil &&
    b.coverPhase === COVER_PHASE.none &&
    tick >= b.coverCooldownUntil &&
    tick >= b.royaleFleeUntil &&
    b.targetVisible &&
    b.target >= 0 &&
    entityIndex(view.lastAttacker[e]!) === b.target &&
    targetDistance(view, e, b.target) >= royaleBareReachM(view, e)
  ) {
    const t3 = b.target * 3;
    b.threatX = view.position[t3]!;
    b.threatY = view.position[t3 + 1]!;
    b.threatZ = view.position[t3 + 2]!;
    if (!seekCover(c, b, e, t) && royaleFleeSpot(c, e, b.threatX, b.threatZ)) {
      b.objX = royaleGoal.x;
      b.objY = royaleGoal.y;
      b.objZ = royaleGoal.z;
      b.objReach = royaleGoal.reach;
      b.royaleFleeUntil = tick + Math.round(AI_ROYALE.fleeS * c.hz);
    }
  }
  const fleeing = unarmedRoyale && (b.coverPhase === COVER_PHASE.going || tick < b.royaleFleeUntil);
  // Fugindo para o ponto (sem cobertura): anda até ele como para a zona (chegando, fica).
  if (fleeing && b.coverPhase !== COVER_PHASE.going) b.royaleAct = ROYALE_ACT.zone;
  if (c.royaleMode && b.reviveTarget < 0 && !fleeing) {
    if ((prevRoyale === ROYALE_ACT.loot || prevRoyale === ROYALE_ACT.swap) && b.follower.failed) {
      b.royaleBlockUntil = tick + t.wander;
    }
    const enemyM = b.targetVisible && b.target >= 0 ? targetDistance(view, e, b.target) : Infinity;
    const enemy = b.targetVisible ? b.target : -1;
    if (royaleObjective(c, e, c.royaleClaims!, prevItem, enemyM, b.maxHp, enemy, tick < b.royaleBlockUntil)) {
      const act = royaleGoal.act;
      const fight =
        act === ROYALE_ACT.zone
          ? closeFight
          : b.targetVisible && b.target >= 0 && royaleEngage(view, e, enemyM, tick < b.alertUntil);
      if (!fight) {
        b.royaleAct = act;
        b.royaleItem = royaleGoal.item;
        if (royaleGoal.item >= 0) royaleClaim(c, c.royaleClaims!, e, royaleGoal.item);
        b.objX = royaleGoal.x;
        b.objY = royaleGoal.y;
        b.objZ = royaleGoal.z;
        b.objReach = royaleGoal.reach;
      }
    }
  }
  // M11 (fase 4): as armas no mapa: só com a pistola (ou quase sem munição), vai à arma que mais vale por perto (com
  // inimigo perto à vista, briga antes); anda e troca pelo passo do Royale. A rota que falhou larga a arma um tempo.
  if (c.mapWeapons && view.mapWeapons !== null && b.royaleAct === ROYALE_ACT.none && b.reviveTarget < 0) {
    if ((prevRoyale === ROYALE_ACT.loot || prevRoyale === ROYALE_ACT.swap) && b.follower.failed) {
      b.royaleBlockUntil = tick + t.wander;
    }
    const enemy = b.targetVisible ? b.target : -1;
    const enemyM = enemy >= 0 ? targetDistance(view, e, enemy) : Infinity;
    // Revisão: ferido agora há pouco (`alertUntil`), revida em vez de seguir andando (como o `royaleEngage`).
    const hurt = tick < b.alertUntil;
    if (tick >= b.royaleBlockUntil && mapWeaponObjective(c, e, c.weaponClaims!, prevItem, enemy, enemyM, hurt)) {
      b.royaleAct = royaleGoal.act;
      b.royaleItem = royaleGoal.item;
      royaleClaim(c, c.weaponClaims!, e, royaleGoal.item);
      b.objX = royaleGoal.x;
      b.objY = royaleGoal.y;
      b.objZ = royaleGoal.z;
      b.objReach = royaleGoal.reach;
    }
  }
  if (b.royaleAct === ROYALE_ACT.none) b.royaleItem = -1;
  // M7 (fase 7): no Royale, o inimigo longe (fora do alcance da briga e sem ter ferido o bot) fica para depois.
  const royaleIgnore =
    c.royaleMode &&
    b.targetVisible &&
    b.target >= 0 &&
    !royaleEngage(view, e, targetDistance(view, e, b.target), tick < b.alertUntil);
  // E não vai atrás de onde viu o inimigo enquanto o loot vem antes (a perseguição colava os bots no começo).
  if (c.royaleMode && b.hasLastKnown && (royaleIgnore || !royaleChase(view, e))) b.hasLastKnown = false;
  if (b.royaleAct !== prevRoyale || b.royaleItem !== prevItem) b.follower.invalidate();
  // M3 (fase 3d): sem ninguém para levantar e sem alvo à vista, conserta a janela mais perto.
  const repairWindow =
    c.zombiesMode && !c.hordeArmed && b.reviveTarget < 0 && !b.targetVisible && (view.flags[e]! & F.downed) === 0
      ? brokenWindow(view, e)
      : -1;
  if (repairWindow !== b.repairWindow) b.follower.invalidate();
  b.repairWindow = repairWindow;
  // M2 (fase 3g): fingir de morto e a dancinha tomam o tick inteiro.
  const override =
    b.strikeAct !== STRIKE_ACT.none || b.royaleAct !== ROYALE_ACT.none || b.reviveTarget >= 0 || b.repairWindow >= 0
      ? -1
      : personaOverride(view, b, e, tick, t, local);
  if (b.strikeAct !== STRIKE_ACT.none) {
    buttons = strikeStep(c, b, e, t, local);
  } else if (b.royaleAct !== ROYALE_ACT.none) {
    buttons = royaleStep(c, b, e, t, local);
  } else if (b.reviveTarget >= 0) {
    buttons = reviveStep(c, b, e, t, local);
    b.progressTick = tick;
  } else if (b.repairWindow >= 0) {
    buttons = repairStep(c, b, e, t, local);
    b.progressTick = tick;
  } else if (override >= 0) {
    buttons = override;
    b.progressTick = tick;
  } else if (b.grenadePhase !== GRENADE_PHASE.none) {
    // M2 (fase 3d): jogando granada (parado).
    buttons = stepGrenade(c, b, e, t, local);
    b.progressTick = tick;
  } else if (b.coverPhase === COVER_PHASE.going && !closeFight) {
    // M2 (fase 3c): correndo para a cobertura (de perto, troca tiro).
    buttons = travel(c, b, e, t);
    b.progressTick = tick;
  } else if (b.target >= 0 && b.targetVisible && !royaleIgnore && !b.bulletBlocked) {
    // M12 (fase 7a): com a bala batendo no caminho (o vidro), não briga: anda pela pista (contorna) olhando para ele.
    buttons = combat(c, b, e, tick, t);
    // M3 (fase 3a): no Bobo Zombies, zumbi perto: recua atirando (o golpe dele é de perto) e sem correr.
    if (
      c.zombiesMode &&
      view.kind[b.target] === ENTITY_KIND.zombie &&
      targetDistance(view, e, b.target) < AI_SUPPORT.kiteM
    ) {
      local.y = -1;
      buttons &= ~BUTTON.sprint;
    }
    // Trocando tiro não é estar preso.
    b.progressTick = tick;
    if (b.coverPhase === COVER_PHASE.holding) {
      // Atira da cobertura: agachado, sem strafe.
      local.x = 0;
      local.y = 0;
      buttons |= BUTTON.crouch;
    } else if (
      b.intelligence.retreat &&
      !c.noRegen &&
      b.coverPhase === COVER_PHASE.none &&
      tick >= b.coverCooldownUntil &&
      view.health[e]! < retreatBelow(b) * b.maxHp
    ) {
      // Vida baixa (N2): recua para longe e fora da vista até regenerar.
      const t3 = b.target * 3;
      b.threatX = view.position[t3]!;
      b.threatY = view.position[t3 + 1]!;
      b.threatZ = view.position[t3 + 2]!;
      // O Covarde (fase 3g) grita por ajuda ao fugir.
      if (seekCover(c, b, e, t, true)) personaFled(c, b, e);
    } else if (
      b.intelligence.learn &&
      b.coverPhase === COVER_PHASE.none &&
      tick >= b.fakeRetreatNextTick &&
      view.health[e]! > AI_TEAM.fakeRetreatHpFrac * b.maxHp
    ) {
      // N4 (fase 3f): às vezes finge recuar: vai para a cobertura sem precisar e embosca de lá.
      b.fakeRetreatNextTick = tick + t.fakeRetreatEvery;
      if (b.rng.chance(AI_TEAM.fakeRetreatChance)) {
        const t3 = b.target * 3;
        b.threatX = view.position[t3]!;
        b.threatY = view.position[t3 + 1]!;
        b.threatZ = view.position[t3 + 2]!;
        seekCover(c, b, e, t);
      }
    } else if (b.intelligence.useCover && clipOutWithReserve(view, e) && tick >= b.coverCooldownUntil) {
      // Pente vazio no meio do tiroteio: recarrega protegido (o N1 procura cobertura do alvo).
      const t3 = b.target * 3;
      b.threatX = view.position[t3]!;
      b.threatY = view.position[t3 + 1]!;
      b.threatZ = view.position[t3 + 2]!;
      seekCover(c, b, e, t);
    }
  } else if (b.coverPhase === COVER_PHASE.holding) {
    buttons = holdCover(view, b, e);
    b.progressTick = tick;
  } else if (tick < b.holdAngleUntil) {
    // M2 (fase 3d): segurando o ângulo de onde o alvo sumiu.
    buttons = holdAngle(view, b, e, local);
    b.progressTick = tick;
  } else {
    maybeStartGrenade(c, b, e, t);
    if (b.grenadePhase !== GRENADE_PHASE.none) buttons = stepGrenade(c, b, e, t, local);
    else {
      // M2 (fase 3g): parado por escolha (Camper no ponto, Suporte perto do humano).
      const held = personaHold(c, b, e, t, local);
      if (held >= 0) {
        buttons = held;
        b.progressTick = tick;
      } else buttons = travel(c, b, e, t);
    }
  }
  // M7 (fase 7, revisão): no Royale, o caído com um colega de pé perto fica parado (rastejando, escapava do reviver).
  if (c.royaleMode && (view.flags[e]! & F.downed) !== 0 && mateStandingNear(c, e)) {
    local.x = 0;
    local.y = 0;
    b.progressTick = tick;
  }
  // Pulo precisa de borda (a sim só pula ao apertar): solta um tick entre dois pulos.
  if ((buttons & BUTTON.jump) !== 0) {
    if (b.jumpHeld) buttons &= ~BUTTON.jump;
    b.jumpHeld = !b.jumpHeld;
  } else {
    b.jumpHeld = false;
  }
  // M14 (C): a carga e o giro valem em qualquer caminho acima (soltar o gatilho da Kettle é atirar).
  const inHand = weaponDef(view.weapon[e]!);
  if (inHand !== null && hasTriggerAct(inHand)) {
    const unseenS = b.targetVisible && b.target >= 0 ? 0 : (tick - b.lastSeenTick) / t.hz;
    buttons = holdTrigger(view, e, inHand, buttons, b.releaseCharge, unseenS, b.actHeld);
    b.actHeld = (buttons & BUTTON.fire) !== 0;
  } else b.actHeld = false;
  f.buttons = buttons;
  // M14 (G): no Gun Game, sem alvo à vista a mão volta à arma do nível (a faca da facada não fica nela).
  if (view.ladder !== null && (b.target < 0 || !b.targetVisible)) b.wantSlot = ladderSlot(view, e);
  // M14 (B): e quem sacou a secundária por causa da primária volta a ela (e recarrega) assim que o alvo some.
  else if (b.wantSlot === WEAPON_SLOT.secondary && !(b.target >= 0 && b.targetVisible) && backToPrimary(view, e))
    b.wantSlot = WEAPON_SLOT.primary;
  f.weapon = b.wantSlot;
  // M7 (fase 3): a compra do BoboStrike (uma por tick, só na compra).
  f.primary = c.strikeMode ? strikeBuy(c, e) : 0;
  f.moveX = quantizeAxis(local.x);
  f.moveY = quantizeAxis(local.y);
  f.yaw = yawToU16(b.aimYaw);
  f.pitch = pitchToI16(b.aimPitch);
}
