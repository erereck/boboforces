import { AI_BUDGET, botPrimaries, type AiBudget } from '@boboforces/ai';
import {
  BOT_LEVELS,
  builtinBotRef,
  presetLevel,
  ENGINE_MAX_BOTS,
  FACE_EXPRESSION,
  FIGURE_BONE,
  FIGURE_BOT_ROTATION,
  FIGURE_GRIP,
  FIGURE_PITCH_SAMPLES,
  MANNEQUIN_KIND,
  MATCH_RECIPE_FORMAT,
  MODIFIERS,
  normalizeFigureLook,
  PLATFORM_PROFILES,
  recipeLimitsFor,
  selectPlatformProfile,
  validateMatchRecipe,
  GAME_CODENAME,
  GAME_VERSION,
  type FigureGrip,
  type FigureLook,
  type MapCamera,
  type MapCameraRoute,
  type MatchRecipe,
  type PlatformProfile,
  type PropDoseView,
  type TimeOfDay,
  type BotDocument,
  type VideoSettings,
  type BotLevel,
  type SettingsDocument,
  resolveBot,
  SETTINGS_RANGES,
  COUCH_PLAYER_KEYS,
  effectiveQuality,
  lowerQuality,
  QUALITY_PROBE,
  qualityKnobs,
  shouldLowerQuality,
  ZOMBIES_DEFAULTS,
  zombieRecordKey,
  isRoyaleMode,
} from '@boboforces/format';
import {
  AIM_ASSIST_LEVELS,
  createGamepadProfile,
  createBindingCapture,
  createInputFrame,
  createRawInputState,
  profileBindings,
  createInputMapper,
  createKeyboardMouseProfile,
  createTouchProfile,
  createTouchFit,
  touchControlIndex,
  isContextualUse,
  BUTTON,
  USE_READY,
  DEFAULT_TOUCH_LAYOUT,
  FRAME_HUMAN,
  keyIndex,
  MAX_GAMEPADS,
  PAD_BUTTON,
  WEAPON_SLOT_COUNT,
  type CaptureResult,
  type ControlProfile,
  type DeviceBinding,
  type DeviceKind,
  type InputFrame,
  type InputMapper,
  type UseReadyMode,
  type MenuInput,
  type RawInputState,
  type RemapAction,
  ORDER_WHEEL,
  withOrder,
  adsLookScale,
} from '@boboforces/input';
import {
  ACTOR_KIND,
  ACTOR_POSE,
  type ActorBuffer,
  createActorBuffer,
  createEnvironment,
  createFxQueue,
  createProjectileBuffer,
  createRenderDebug,
  createViewDesc,
  createViewItemDesc,
  type FxDeath,
  type MipFilterMode,
  NO_FIGURE,
  NO_MODEL,
  pushActorImpact,
  pushBlockImpact,
  pushDeath,
  pushDebris,
  pushDust,
  pushExplosion,
  pushMuzzleFlash,
  pushPaint,
  pushPaintBall,
  pushPropImpact,
  pushTracer,
  TRACER_STYLE,
  pushTrail,
  resetFxQueue,
  type ViewDesc,
  type ViewmodelDesc,
  VIEWMODEL_POSE,
  viewmodelAimOffset,
  viewmodelSocketOffset,
} from '@boboforces/render/data';
import {
  clamp,
  createLogger,
  DEG_TO_RAD,
  HALF_PI,
  lerp,
  lerpAngle,
  pitchToI16,
  wrapAngle,
  yawToU16,
} from '@boboforces/shared';
import {
  BOX,
  BOX_PHASE,
  CHAOS_MODS,
  DEFAULT_PRIMARY,
  ENTITY_FLAG,
  ENTITY_KIND,
  entityIndex,
  expandRecipe,
  chaosMaskScaleOf,
  chaosScaleOf,
  figurePostureOf,
  GRENADE_THROW,
  heldClip,
  heldReserve,
  isFfaMode,
  isPaintWeapon,
  juggernautHp,
  makeEntityId,
  MATCH_DEFAULTS,
  MAX_CONTROLLERS,
  MAX_ZOMBIES,
  METRICS,
  MOD,
  NO_TEAM,
  NULL_ENTITY,
  onLastRung,
  isOwnerDormant,
  ladderLeader,
  ladderLevel,
  ladderTop,
  PERK,
  PERK_IDS,
  PICKUP_KIND,
  PROJECTILE_STATE,
  predictThrow,
  resolveMapMovementProfile,
  type Sim,
  type SimEvent,
  type SimView,
  type WeaponDef,
  SPREAD_STATE_MULTIPLIER,
  SPREAD_WALKING_SPEED,
  viewEyeHeight,
  WEAPON_BIG_BRRT,
  WEAPON_CHAOS_BLAST,
  WEAPON_CODE,
  WEAPON_DESMONTADOR,
  WEAPON_FIRE,
  WEAPON_GOO,
  WEAPON_KILL_PLANE,
  WEAPON_NONE,
  WEAPON_PAINT_BUCKET,
  WEAPON_PAINT_MARKER,
  WEAPON_PAINT_PUMP,
  WEAPON_PAINT_SNIPER,
  WEAPON_SLOT,
  WEAPON_SPIT,
  WEAPON_ZONE,
  weaponBase,
  weaponDef,
  weaponFamily,
  weaponGrip,
  weaponRarity,
  weaponSlotOf,
  WEAPONS,
  ARSENAL,
  ROYALE_WEAPONS,
  ROYALE,
  CIRCLE,
  ZONE,
  pickupWeapon,
  ROYALE_AMMO_BASE,
  royaleSwapSlot,
  mapWeaponsDropPrimary,
  weaponMaskBit,
  ZOMBIE_BARRICADES,
  ZOMBIE_BOX,
  ZOMBIE_PERKS,
  ZOMBIE_SHOP,
  ZOMBIE_TYPE,
  ZOMBIES_DOWN,
  ROUND,
  ROUND_PHASE,
  BOMB,
  STRIKE,
  STRIKE_BUY_BASE,
  STRIKE_DATA,
  STRIKE_SHOP,
  matchLimits,
  weaponCodeOf,
} from '@boboforces/sim';
import {
  ageKillFeed,
  COLORS,
  createKillFeedModel,
  createScoreboardModel,
  createOverlayPlace,
  HUD_METRICS,
  LADDER_GOLD,
  paintCrown,
  drawCenterNotice,
  drawKillFeed,
  placeOverlay,
  drawMatchCountdown,
  drawMatchGo,
  drawScoreboard,
  directorShiftText,
  MAX_ALLY_MARKERS,
  MAX_TEAM_PINGS,
  MAX_CONTROL_POINTS,
  MAX_EMOTE_BUBBLES,
  MAX_GRENADE_ARC,
  MAX_GRENADE_WARNINGS,
  SETTINGS_ACTION,
  SETTINGS_ROW_PREFIX,
  SETTINGS_TAB_PREFIX,
  settingsScreen,
  PLAYER_COLORS,
  pushKillFeed,
  SCOREBOARD_MAX_ROWS,
  createDebugPanelModel,
  createDrawList,
  createHudModel,
  createHudSharedModel,
  drawDebugPanel,
  drawFontSpecimen,
  drawHud,
  drawHudShared,
  hudSpareTopBand,
  type HudSharedArea,
  hitPrimaryOption,
  PRIMARY_LAYOUT,
  drawText,
  HUD_AMMO,
  HUD_CROSSHAIR,
  HUD_DOWNED,
  HUD_INTERACT,
  HUD_OPTION,
  HUD_TOUCH_SIDE,
  layoutHudScreen,
  measureText,
  MIN_TEXT,
  MIN_TOUCH_TARGET,
  numberWidth,
  paintNumber,
  paintText,
  pushRect,
  resetDrawList,
  t,
  templateParts,
  textWidth,
  withAlpha,
  type DrawList,
  type HudModel,
  type MenuNavigation,
  type HudScreenLayout,
  type StringKey,
  type UiFonts,
} from '@boboforces/ui';
import { CELLS_PER_METER, isCellSolid, sampleLightGrid } from '@boboforces/world';
import { soloViewMode } from '../maps.ts';
import { seatRecipe, type EndSeat, type LocalSeat } from './seats.ts';
import {
  drawJoinHold,
  drawSeatBadge,
  drawWeakSignal,
  endSeats,
  freeSeatNumber,
  joinHoldProgress,
  nameSeats,
  seatName,
  seatNumbers,
  switchFaceLetter,
  type SeatAtEnd,
} from './couch-seats.ts';
import { createAimAssistState, findAimAssist, steerAim, type AimAssistState } from './aim-assist.ts';
import { createLoadoutMemory } from './loadout-memory.ts';
import { switchedSlot } from './switch-slot.ts';
import { approachScale, cameraInsideBody } from './body-scale.ts';
import {
  createTips,
  createTipSignals,
  stepTips,
  TIP_RULES,
  tipAlpha,
  TIPS,
  tipsActive,
  type TipId,
  type TipsState,
} from './tips.ts';
import {
  calibrationFactor,
  calibrationFit,
  calibrationTarget,
  createCalibration,
  stepCalibration,
  type CalibrationState,
} from './calibration.ts';
// M13 (Q1b): o toque e a mira (a lógica mora nos módulos; aqui, a cola).
import { createTouchFitKey, refitTouchLayout, TOUCH_FIT } from './touch-fit.ts';
import { actionKeyCap, createKeyCap } from './use-key.ts';
import {
  createDroppedWeapon,
  hudUseNear,
  isSwapBack,
  noteDroppedWeapon,
  reloadWouldAct,
  sharedUseMode,
  wallAmmoFull,
} from './use-ready.ts';
import { createReticleState, enemyAtReticle, RETICLE, stepReticle } from './reticle.ts';
import { createSpawnGuard, protectGlow, protectLeftS, trackSpawnGuard } from './spawn-guard.ts';
import { closeTapToggle, createTapToggle, stepTapToggle } from './touch-board.ts';
import { generatorRepairNear, royaleHealAvailable, useButtonState } from './use-near.ts';
import {
  primaryCaption,
  TRAINING_WEAPON_BACK,
  trainingWeaponPage,
  trainingWeaponPick,
  weaponSheets,
  type TrainingWeaponState,
} from './training-weapon.ts';
import { createPickerScene, feedLinesAbovePicker, type PickerFrame, type StartWeapons } from './picker-scene.ts';
import { formatBenchReport, heapWindow, type BenchReport } from '../bench/report.ts';
import { formatT0Line } from '../bench/t0.ts';
import type { BenchConfig, FigureClipFrame, GameDebugApi, MannequinOverride } from '../bench/types.ts';
import { ADS_BLEND_S, ADS_FOV_SCALE, defaultFovFor, HOR_FOV_LIMITS_DEG, verticalFov } from '../camera.ts';
import { createTouchOverlay } from '../hud.ts';
import { createSceneDriver, type SceneDriver } from './scene-driver.ts';
import { createMenuController, followTab, type UiFrame } from '../menu.ts';
import {
  CALIBRATED_ACTION,
  calibratedScreen,
  challengeLevel,
  challengeScreen,
  createQuitGuard,
  PAUSE_ACTION,
  pauseHelp,
  pauseScreen,
  PLAYERS_ACTION,
  playersScreen,
  type PlayerSeatLine,
} from '../pause.ts';
import {
  cascadeResult,
  createHoverGate,
  prizeLine,
  RESULT_ACTION,
  resultExtras,
  resultScreen,
  resultTight,
  zombiesResultScreen,
  type CouchResultRow,
  type ResultScreenData,
  type ZombiesResultData,
} from '../result-screen.ts';
import { zombieWaves } from '../presets-ui.ts';
import { zombieRecord } from '../stats.ts';
import {
  actionLabel,
  applyControls,
  bindingLabel,
  bindRowAction,
  controlDevices,
  HUD_SCALE_TOUCH_MAX,
  PAUSE_SETTINGS_TABS,
  rebindSettings,
  SETTINGS_TAB_LABELS,
  settingsHelp,
  settingsRows,
  stepSettings,
  TAB_RESET_ROW,
  type SettingsContext,
} from '../settings-menu.ts';
import type { RecordBreaks, SceneHost, SceneRequest, SceneSignal, TrainingReport } from '../scene-api.ts';
import {
  beginDeath,
  controllerNames,
  controllerRules,
  countdownLine,
  createDeathState,
  deathCamAngles,
  deathCamBackoff,
  deathTexts,
  DEATH_CAM,
  deathArmed,
  snapshotHeld,
  endDeath,
  fillDeathBanner,
  isCurrentEntity,
  HARD_TIME,
  losingBadly,
  moveRadialCursor,
  SLOT_ORDER,
  radialIndex,
  ringPick,
  stepCursor,
  stepPick,
  type DeathState,
} from './death.ts';
import { createFigureClip, type FigureClipRun } from './figure-clip.ts';
import { createPrintFreeze } from './print-freeze.ts';
import * as hf from './hud-feel.ts';
import type { CrownTarget, GunGameHud, LadderItem } from '../gun-game-hud.ts';
import { seesThrough } from './sight.ts';
import * as ag from './ammo-gain.ts';
import { usableSlotMask } from './usable-slots.ts';
import * as brief from './mode-brief.ts';
import { projectToEdge, projectToView, type ProjectCamera, type ProjectRect } from './markers.ts';
import {
  averageLine,
  createMatchStats,
  localMatchRecord,
  localRows,
  recordMatchEvent,
  summarizeMatch,
  trainingNumbers,
  zombiesRows,
  type TrainingNumbers,
} from './result.ts';
import { bareLookId, botLookIndices, FIGURE_ZOMBIE_LOOK, figureLookById, type SceneFigures } from './figures.ts';
import type { LoadedConstruto, LoadingTimes } from './load.ts';
import { createCameraPose, poseFromCamera, sampleRoute, type CameraPose } from './route.ts';
import { sameRival, showsRivalry, updateNemesis, type MatchBotTally } from './nemesis.ts';
import { botCopies, nameRepeatedBots } from './rival-names.ts';
import { applyHudContrast, crosshairRgba } from './hud-access.ts';
import { autoTrigger, dropCharge } from './trigger-guard.ts';
import { fillWeaponStateHud, shotTracerStyle } from './weapon-state-hud.ts';
import { playerDisplayName } from '../player-name.ts';
import {
  AQUARIUM,
  AQUARIUM_ACTION,
  AQUARIUM_CAMERA,
  aquariumMaxSpeed,
  aquariumPauseHelp,
  aquariumPauseItems,
  aquariumSpeedText,
  aquariumBarTop,
  drawAquariumBar,
  livingBobo,
  nextAquariumCamera,
  nextAquariumSpeed,
  nextLivingBobo,
  spectateRecipe,
  stepFlyCamera,
  type AquariumCamera,
  type FlyBounds,
  type FlyCamera,
} from './aquarium.ts';
import { createCurtain, CURTAIN } from './curtain.ts';
import { createSlideDust, createViewFlashes, landDustStrength, VISUAL_FX } from './visual-fx.ts';
import { createWardrobe, createWardrobePuppet, WARDROBE, type Wardrobe } from './wardrobe.ts';
import {
  aimFromCamera,
  AUTO_FIRE_RANGE_M,
  createShoulderPose,
  crosshairTarget,
  placeShoulderCamera,
  THIRD_PERSON,
  type ShoulderPose,
} from './third-person.ts';
import {
  createFeelFrameSample,
  createFeelOutput,
  createFeelTickSample,
  createViewFeel,
  feelFrame,
  feelHurt,
  feelShot,
  feelStab,
  feelStabHit,
  feelThrow,
  feelTick,
  feelTrauma,
  HURT_PUSH,
  resetViewFeel,
  shoulderSideStep,
  VIEW_FEEL,
  viewKick,
  wallForcesFirst,
  type FeelOutput,
  type ViewFeel,
} from './view-feel.ts';
import { VIEWMODEL_TWEAK_M14, viewmodelYawM14 } from './viewmodel-m14.ts';
import {
  animM14,
  BOOMERANG_TILT_RAD,
  boomerangSpin,
  createAnimM14,
  createAnimM14Sample,
  gumdropFlash,
  resetAnimM14,
  type AnimM14,
} from './viewmodel-anim-m14.ts';
import { weaponLabel } from '../bot-card.ts';
import { buildWeaponModels, hasScope, PROJECTILE_LOOK, projectileLook, reloadSeconds } from './weapon-models.ts';
import { createSamples } from './stats.ts';
import { cleanTypedName } from '../names.ts';
import { teamColorTable } from '../team-colors.ts';
import { teamName } from '../team-names.ts';
import { HOST_AWAY_END_S, waitsForHost, WEAK_PING_MS, type OnlineNetStats } from '../online-api.ts';
import { createMatchSound } from './sound.ts';
import { createZombieMusic } from './zombie-music.ts';
import { buildMinimapPlan, drawMinimap, type MinimapPlan } from './minimap.ts';
import {
  addReserveNames,
  createOwnerTools,
  drawFrozenMarks,
  OWNER_NO_TOOL,
  ownerHidden,
  type OwnerTools,
} from './owner-tools.ts';
import { resolveGunGame } from '../gun-game.ts';
import { ownerReserveFor } from '../owner-reserve.ts';
import { createMenuEntry } from '../menu-entry.ts';

/** Quanto o flash de dano, a retícula e o tiro duram (s). */
const FLASH_S = 0.25;
const RECOIL_S = 0.12;
const FIRING_S = 0.08;
const SPAWN_S = 0.4;
/** Velocidade com que o olho acompanha o agachar (1/s). */
const EYE_FOLLOW = 18;
/** Pitch máximo da câmera: um fio abaixo de 90° (no polo exato o yaw some na ordem de Euler YXZ). */
const CAMERA_MAX_PITCH = HALF_PI - 1e-3;
/**
 * Passada (m por ciclo) do `walkPhase`. M12 (fase 1): o balanço do viewmodel passou para a passada do som
 * (`view-feel.ts`); o `walkPhase` ficou sem leitor.
 */
const STRIDE_M = 1.2;
/** Bots do JOGAR (TDM 6 × 6 com o jogador), limitados pelo perfil. */
const PLAY_BOTS = 11;
/** M2 (fase 2d): regras do Bobo Warfare TDM no JOGAR (gameplay.md §7.4): 75 abates ou 10 min. */
const PLAY_SCORE_LIMIT = 75;
const PLAY_TIME_LIMIT_S = 600;
/** M2 (fase 2d): marcadores de aliado até esta distância (m), com a ponta este tanto acima dos pés (m). */
const ALLY_MARKER_MAX_M = 80;
const ALLY_MARKER_HEIGHT_M = 2.05;
/** M2 (fase 4f): com "Reduzir tremor", o tremor das explosões fica nesta fração. M12 (fase 1, AM1): zero. */
const REDUCED_SHAKE = 0;
/** M4 (fase 4a): os botões de face na ordem do glifo da dica (baixo, direita, esquerda, cima). */
const FACE_GLYPHS: readonly number[] = [
  PAD_BUTTON.faceDown,
  PAD_BUTTON.faceRight,
  PAD_BUTTON.faceLeft,
  PAD_BUTTON.faceUp,
];
/** M4 (fase 3): abaixo disto (0–1), sem carregar, a partida avisa uma vez (P5). */
const BATTERY_LOW = 0.2;
/** De quantos em quantos segundos da partida a bateria é lida, e quanto tempo o aviso fica na tela. */
const BATTERY_CHECK_S = 5;
const BATTERY_NOTICE_S = 6;
/** M2 (fase 3e): por quanto tempo o aviso de um aliado fica na tela (s). */
const PING_SHOW_S = 2.5;
/** Refino R2 (#79): aviso de granada dos outros até esta distância (m; o raio da explosão é 5). */
const GRENADE_WARN_M = 7;
/** Refino R2 (#79): um ponto do arco da granada a cada tantos ticks da previsão. */
const ARC_EVERY_TICKS = 3;
/** M2 (fase 3h, prints): avisos a menos desta fração da altura da vista um do outro viram um só. */
const PING_MERGE_FRAC = 0.04;
/** M5 (fase 5d): quanto o balão do emote fica no ar (s), e quantos pings de humanos a cena guarda. */
const EMOTE_SHOW_S = 2.5;
const MAX_HUMAN_PINGS = 8;
/** A base do balão fica acima dos pés (m): logo acima da cabeça. */
const EMOTE_HEIGHT_M = 2.35;
/** M2 (fase 2e): o resultado aparece este tempo depois do fim da partida (s). */
const RESULT_DELAY_S = 2.5;
/** M7 (fase 8, revisão): no Royale, o resultado de quem saiu vem depois da câmera de morte (s). */
const ROYALE_RESULT_DELAY_S = 4;
/** M12 (fase 2): o resultado com a trava, a cascata e a contagem já passadas (o gancho dos prints) (s). */
const RESULT_SETTLED_S = 10;
/** Cubinhos por impacto (o render limita pelo teto do perfil). */
const CUBES_BLOCK = 6;
const CUBES_ACTOR = 5;
/** Janela do F2 (2 s a até 240 fps). */
const F2_WINDOW = 480;
/** Clarão de tiro na luz ambiente (arte-ux.md §1.8): alcance, ganho por tiro e queda (s). */
const FLASH_RANGE_M = 30;
/** M2: até onde as explosões tremem a câmera (M12, fase 1: o trauma, a queda e a amplitude, no `view-feel.ts`). */
const SHAKE_RANGE_M = 14;
/** M2: projétil a menos disto (m) do olho de quem lançou não é desenhado (o foguete sai do olho). */
const PROJECTILE_HIDE_NEAR_EYE_M = 1.5;
/** M2 (fase 2b): o Destravar vira aviso (anel de recentes do relatório do F2), com o ponto para corrigir o mapa. */
const log = createLogger('partida');
/** M2 (fase 2b): giro da caixinha de munição no chão (rad/s). */
const PICKUP_SPIN_RAD_S = 1.2;
/** M2: projéteis desenhados por frame (foguetes e granadas em voo). */
/** Projéteis em voo e caixinhas no chão desenhados por frame (o resto fica de fora). */
// M3 (fase 3d): + as tábuas das janelas (até 6 por janela) e as portas fechadas no mesmo buffer.
const MAX_DRAWN_PROJECTILES = 384;
/**
 * M10 (fase 7): os virotes cravados (só do render): quantos ao mesmo tempo, quanto tempo ficam (s, "alguns segundos",
 * GDD §4.3.3) e quanto o meio do modelo (`crossbow-bolt`, ponta a 0,34 m do meio) fica atrás da ponta (m): a ponta
 * entra 4 cm no bloco (revisão: com 6 cm, ela passava das placas finas de 6,25 cm, os painéis e o corrimão).
 */
const STUCK_BOLT_MAX = 24;
const STUCK_BOLT_S = 5;
const STUCK_BOLT_BACK_M = 0.3;

/** M3 (fase 5c): rajadas de cubinhos da gosma e das faíscas: velocidade (x, y, z) e espalhamento de cada uma. */
const GOO_BURSTS: readonly number[] = [3, 4, 0, 1.2, -3, 4, 1, 1.2, 0, 5, -3, 1.2, 1, 3, 3, 1.5];
const GOO_COLORS: readonly number[] = [0x93ad57, 0x6e9444, 0x4f7a3a, 0x93ad57];
const SPARK_COLORS: readonly number[] = [0x3ddc97, 0x9ee8ff, 0x3ddc97, 0xfff1b8];

/** M3 (fase 4d): o anúncio de cada drop (na ordem de `PICKUP_KIND`, a partir de `maxAmmo`). */
const DROP_TEXT: readonly StringKey[] = [
  'drop.maxAmmo',
  'drop.nuke',
  'drop.doublePoints',
  'drop.instaKill',
  'drop.carpenter',
];
const FLASH_GAIN = 0.35;
/**
 * Grupos de manequins do mapa (`MANNEQUIN_KIND` do format): a vitrine (sempre) e os de print, só com a câmera nomeada
 * deles: `leitura:*` com as `print:leitura-*`, `densidade` com as `print:densidade-*`, a régua `altura:*` com a
 * `print:altura` e a `print:altura-45` (#53), a fila `linha:*` com as `print:linha-*`. O format põe o close junto da
 * fila (`line`); o jogo separa pela câmera: `close:*` só com a `print:close-1m` (no lugar do `densidade`, sem os dois
 * juntos).
 */
const MANNEQUIN_GROUP = { ...MANNEQUIN_KIND, close: 5 } as const;
/** Giro que as câmeras da fila dão aos `linha:*` (o FutBobo gira o boneco, não a câmera): 3/4 e de costas. */
const LINE_TURN_3_4 = Math.PI / 4;
const LINE_TURN_BACK = Math.PI;
/** Altura (m) em que atores e manequins amostram a grade de luz: o meio do corpo (#53; sem número fixo). */
const ACTOR_LIGHT_Y = METRICS.bodyHeight / 2;
/** Mira dos manequins no gancho dos prints: a faixa da tabela de jogo. */
const MANNEQUIN_PITCH_MIN = FIGURE_PITCH_SAMPLES[0];
const MANNEQUIN_PITCH_MAX = FIGURE_PITCH_SAMPLES[FIGURE_PITCH_SAMPLES.length - 1]!;
/**
 * Entidades sintéticas (nunca da sim: a geração 0xFFFC/0xFFFD não existe; a 0xFFFE é a chave do manequim no render).
 * Manequim com mira ≠ 0 usa uma (o rig ignora o pitch da entidade 0, `anim/rig.ts:418`); o boneco do clipe usa outra
 * por clipe, para o rig começar do zero.
 */
const MANNEQUIN_AIM_ENTITY = 0xfffd0000;
const CLIP_ENTITY = 0xfffc0000;
/** Chaves de clipe lembradas por partida (só o gancho dos prints usa). */
const CLIP_KEYS_MAX = 4096;
/** Empunhadura do modelo de arma de um manequim (o id do `.bfmodel`; o que está na sim vem do `WeaponDef.grip`). */
const MODEL_GRIP: ReadonlyMap<string, FigureGrip> = new Map<string, FigureGrip>([
  ['pistol', FIGURE_GRIP.pistol],
  ['rifle', FIGURE_GRIP.rifle],
  ['sniper', FIGURE_GRIP.sniper],
]);

function mannequinGroup(name: string): number {
  if (name.startsWith('leitura:')) return MANNEQUIN_GROUP.reading;
  if (name === 'densidade') return MANNEQUIN_GROUP.density;
  if (name.startsWith('altura:')) return MANNEQUIN_GROUP.height;
  if (name.startsWith('linha:')) return MANNEQUIN_GROUP.line;
  if (name.startsWith('close:')) return MANNEQUIN_GROUP.close;
  return MANNEQUIN_GROUP.always;
}

/** Grupo de manequins que a câmera nomeada mostra (`always` = só a vitrine). */
function cameraGroup(name: string): number {
  if (name.startsWith('print:leitura-')) return MANNEQUIN_GROUP.reading;
  if (name.startsWith('print:densidade-')) return MANNEQUIN_GROUP.density;
  if (name === 'print:altura' || name.startsWith('print:altura-')) return MANNEQUIN_GROUP.height;
  if (name.startsWith('print:linha-')) return MANNEQUIN_GROUP.line;
  if (name.startsWith('print:close-')) return MANNEQUIN_GROUP.close;
  return MANNEQUIN_GROUP.always;
}

/** Empunhadura do modelo de arma pelo id (`''` = sem arma; desconhecido = fuzil, a pose de duas mãos). */
/** M7 (fase 4): quem morre no BoboStrike passa a assistir um aliado depois de tantos segundos; a câmera atrás dele. */
const STRIKE_SPECTATE_S = 3;
/** M7 (fase 8): a cura e o alcance da troca do Royale (os da sim: `ROYALE`). */
const ROYALE_HEAL_S = ROYALE.healUseS;
const ROYALE_SWAP_REACH_M = ROYALE.swapReachM;

/** M7 (fase 4): o dinheiro com o ponto do milhar ("2.700"), sem `Intl` (regra 13). */
function moneyText(n: number): string {
  const v = Math.max(0, Math.floor(n));
  return v >= 1000 ? `${Math.floor(v / 1000)}.${String(v % 1000).padStart(3, '0')}` : String(v);
}

/** M7 (fase 4): o primeiro aliado vivo de `e` (índice), ou -1. */
function livingMate(v: SimView, e: number): number {
  const team = v.team[e];
  for (let i = 0; i < v.count; i++) {
    if (i === e || v.alive[i] !== 1 || v.kind[i] !== ENTITY_KIND.bobo || v.team[i] !== team) continue;
    if ((v.flags[i]! & ENTITY_FLAG.dead) === 0) return i;
  }
  return -1;
}

export function gripOfWeaponModel(id: string): FigureGrip {
  if (id === '') return FIGURE_GRIP.none;
  for (let c = 0; c < ARSENAL.length; c++) if (ARSENAL[c]!.id === id) return ARSENAL[c]!.grip;
  return MODEL_GRIP.get(id) ?? FIGURE_GRIP.rifle;
}

/**
 * M2: ajuste do viewmodel por código de arma (escala e deslocamento em m, só fora do ADS; +x direita, +y cima, −z
 * para longe). O lança-foguetes tem 19 cm de tubo e a traseira passa da mão: sem o ajuste tomava metade da tela.
 */
interface ViewmodelTweak {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
/** M4 (fase 7a): de quanto em quanto tempo (s de partida) o Switch grava a linha `[mem]`. */
const MEMORY_LOG_EVERY_S = 60;
/** M5 (fase 7a): de quanto em quanto tempo (s) a partida online grava a linha `[rede]` (vai no "Copiar relatório"). */
const NET_LOG_EVERY_S = 30;
/** M6 (fase 1): a letra do ponto do Domination fica a esta altura acima do anel (m). */
const POINT_MARK_HEIGHT_M = 2.2;
/** M6 (fase 5): o tamanho das manchas de tinta (m; a cor é a do time, M10 fase 8: da tabela da partida). */
const PAINT_BALL_SPLAT_M = 0.45;
const PAINT_BUCKET_SPLAT_M = 1.8;
/** Onde procurar o bloco da superfície (o chão primeiro) e a quantos metros do ponto da tinta. */
const PAINT_PROBES = [0, -1, 0, 1, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1, 0] as const;
const PAINT_PROBE_M = 0.12;
/** Acima disto (m) entre o snapshot anterior e o atual, a bola é outra no mesmo lugar do pool (sem interpolar). */
const PAINT_JUMP_M = 12;
/** M6 (fase 4b): pedidos de confete da Festa por quadro (cada um, 2 punhados de 4 cubinhos). */
const CONFETTI_PER_FRAME = 4;
/** M6 (fase 3): a altura da plaquinha JUGG acima dos pés do Jugg (m). */
const JUGG_MARK_HEIGHT_M = 2.4;
/** M6 (fase 6a): a altura da plaquinha do gerador acima da base dele (m). */
const GENERATOR_MARK_HEIGHT_M = 2;
/** M4 (fase 5b): depois de quantos frames conferir se algum programa de shader nasceu fora do aquecimento. */
const PROGRAM_CHECK_FRAMES = 120;

/** Refino R4 (#79): a escala do viewmodel com 1 ou 2 jogadores (era 0,8; com 3–4 e no lado a lado, 0,6). */
const VIEWMODEL_SCALE_1P = 0.68;

const VIEWMODEL_TWEAK: readonly (ViewmodelTweak | null)[] = WEAPONS.map((w) =>
  w.code === WEAPON_CODE.rocket
    ? { scale: 0.62, x: 0.13, y: -0.04, z: -0.1 }
    : w.code === WEAPON_CODE.lmg
      ? { scale: 0.9, x: 0.02, y: 0, z: -0.04 }
      : w.code === WEAPON_CODE.sniper
        ? { scale: 0.75, x: 0.05, y: -0.03, z: -0.1 }
        : null,
);

/**
 * M10 (fases 6 e 7): o ajuste das armas novas (os códigos 27 a 31, fora do índice de `VIEWMODEL_TWEAK`): o DMR é
 * comprido como a sniper; a besta, larga (o arco tem 0,69 m de ponta a ponta); a escopeta automática e o
 * lança-granadas, gordos (o carregador de caixa, o tambor). O revólver fica como está (pelos prints da 1ª pessoa).
 */
const VIEWMODEL_TWEAK_M10: ReadonlyMap<number, ViewmodelTweak> = new Map([
  [WEAPON_CODE.dmr, { scale: 0.8, x: 0.04, y: -0.02, z: -0.08 }],
  [WEAPON_CODE.autoShotgun, { scale: 0.82, x: 0.04, y: -0.03, z: -0.06 }],
  [WEAPON_CODE.crossbow, { scale: 0.82, x: 0.04, y: -0.02, z: -0.06 }],
  [WEAPON_CODE.grenadeLauncher, { scale: 0.82, x: 0.06, y: -0.03, z: -0.06 }],
]);

/** M14 (frente V): o pavio do chiclete grudado (s). */
const GUMDROP_FUSE_S = weaponDef(WEAPON_CODE.stickyLauncher)!.stickFuseS;

/** Primárias em rodízio do `weapons=mix` do bench. */
const MIX_PRIMARIES = [
  WEAPON_CODE.rifle,
  WEAPON_CODE.smg,
  WEAPON_CODE.shotgun,
  WEAPON_CODE.sniper,
  WEAPON_CODE.rocket,
  WEAPON_CODE.lmg,
  // M10 (revisão): as primárias novas, no fim (os 6 primeiros controladores ficam com as de antes).
  WEAPON_CODE.dmr,
  WEAPON_CODE.autoShotgun,
  WEAPON_CODE.crossbow,
  WEAPON_CODE.grenadeLauncher,
] as const;

/** Primária de cada controlador para o `weapons=` do bench (`mix` em rodízio; senão todos com a arma dada). */
export function benchPrimaries(weapons: string): number[] {
  const out: number[] = [];
  const fixed = ARSENAL.find((w) => w.id === weapons);
  for (let c = 0; c < MAX_CONTROLLERS; c++) {
    out.push(fixed ? fixed.code : MIX_PRIMARIES[c % MIX_PRIMARIES.length]!);
  }
  return out;
}

/** Bench: campos somados por vista (draws, triângulos, regiões, props, atores, draws de bonecos). */
const VIEW_SUM_FIELDS = 6;
/** Bench: frames do começo da partida medidos à parte (travada de shader, item 15 do T0). */
const STARTUP_FRAMES = 120;
/** Bench: no máximo uma linha `[bench] pico` por janela (a duração dividida nestas janelas), com o pior frame dela. */
const SPIKE_WINDOWS = 20;
/** Bench: frame acima disto (ms) é um vão do ciclo de vida (HOME, sleep): conta à parte, fora das estatísticas. */
const LIFECYCLE_GAP_MS = 1000;
/** Item 16 (thermal): o p50 do fim cobre os últimos 60 s POR TEMPO; abaixo de 180 s medidos o item é pulado. */
const THERMAL_WINDOW_S = 60;
const THERMAL_MIN_S = 180;

const F2_KEY = keyIndex('F2');

/** Orçamento da IA vindo do perfil da plataforma (decisão da integração do M1, `BotDirectorConfig.budget`). */
export function aiBudgetFor(profile: PlatformProfile): AiBudget {
  return {
    raysPerTick: profile.aiRaysPerTick,
    pathNodesPerTick: profile.aiPathNodesPerTick,
    pathSlice: AI_BUDGET.pathSlice,
  };
}

/** Perfil efetivo: o do bench (se não for `auto`) ou o da plataforma com N vistas locais. */
/**
 * As vistas locais do pedido (o bench pede as dele; a partida, uma por assento do sofá). M11 (fase 5, revisão): o
 * Royale Grande é sempre 1 vista (sem sofá): o perfil fica o de 1 vista (o `pc`, não o `pcSplit`, que recusa o modo).
 */
export function sceneViews(request: SceneRequest): number {
  if (request.kind === 'bench' && request.bench) return request.bench.views;
  if (request.kind !== 'play' || (request.recipe !== undefined && soloViewMode(request.recipe.mode))) return 1;
  return Math.max(1, Math.min(4, request.seats?.length ?? 0));
}

/**
 * M3 (fase 1c): a partida veio da tela do sofá (com 1 jogador, também), e quem segura A num controle livre entra no
 * meio. M11 (fase 5, revisão): no Royale Grande, não (1 vista só).
 */
export function couchJoinAllowed(request: SceneRequest, recipe: MatchRecipe, humans: number): boolean {
  return request.kind === 'play' && (request.seats?.length ?? 0) >= 1 && humans > 0 && !soloViewMode(recipe.mode);
}

export function profileFor(
  family: PlatformProfile['family'],
  views: number,
  bench: BenchConfig | null,
): PlatformProfile {
  if (bench && bench.profile !== 'auto') return PLATFORM_PROFILES[bench.profile];
  return selectPlatformProfile(family, views);
}

export interface SceneRecipe {
  readonly recipe: MatchRecipe;
  readonly humans: number;
  readonly warnings: readonly string[];
  /** M3 (fase 1a): o controlador da sim de cada assento local (o P1 é o 0); `[0]` com 1 jogador. */
  readonly seatControllers: readonly number[];
}

/**
 * Receita da cena. JOGAR: Bobo Warfare TDM no Construto, o jogador + bots N0 (6 × 6, dentro do teto do perfil).
 * Cena-vitrine: FFA só com o jogador (andar e olhar). Bench: TDM só de bots — os "jogadores locais" do bench são bots
 * no lugar dos humanos (PLANO_M1: tela dividida só no bench) — com `views + bots` bobos, sem limite de tempo.
 */
export function sceneRecipe(request: SceneRequest, profile: PlatformProfile): SceneRecipe {
  const warnings: string[] = [];
  const ref = builtinBotRef(request.kind === 'play' ? (request.level ?? 'normal') : 'normal');
  const bench = request.bench;
  let recipe: MatchRecipe;
  let humans = 1;
  let seatControllers: readonly number[] = [0];
  if (request.kind === 'bench' && bench) {
    humans = 0;
    seatControllers = [];
    let bots = bench.bots;
    if (bench.views + bots > ENGINE_MAX_BOTS) {
      bots = ENGINE_MAX_BOTS - bench.views;
      warnings.push(`bots limitado a ${bots} (${bench.views} jogadores locais também são bots)`);
    }
    if (!bench.armed) warnings.push('armed=0 ainda não existe no M1: os bots estão armados');
    if (bench.scene === 'zombies' || bench.scene === 'farm') {
      // M3 (fase 7b): o Bobo Zombies na Base, sem fim: as vistas são bots de apoio (o `bots=` não vale aqui) com 1000 de
      // vida (a horda se acumula sem derrubar o time), zumbis 3× mais numerosos e com 5× a vida (o pool enche). M10
      // (fase 5): o mesmo na Fazenda (`scene=farm`).
      recipe = {
        format: MATCH_RECIPE_FORMAT,
        mode: 'zombies',
        map: bench.scene === 'farm' ? 'farm' : 'base',
        seed: bench.seed >>> 0,
        match: { timeLimitS: 0, scoreLimit: 0, viewDistanceM: bench.viewDistanceM },
        players: { hp: 1000 },
        zombies: { waves: 0, quantity: 3, hpMul: 5, selfRevives: -1 },
        teams: [{ bots: [{ ref, count: bench.views }] }],
      };
    } else if (bench.scene === 'island' || bench.scene === 'archipelago') {
      // M7 (fase 5): a Ilha Tropical. Fase 8: o Royale solo (as vistas e os bots; a partida acaba no último vivo).
      // M11 (fase 5): o Arquipélago, com o Royale Grande.
      const grande = bench.scene === 'archipelago';
      recipe = {
        format: MATCH_RECIPE_FORMAT,
        mode: grande ? 'royale.grande' : 'royale.mini',
        map: grande ? 'archipelago' : 'island',
        seed: bench.seed >>> 0,
        match: { viewDistanceM: bench.viewDistanceM },
        // Muita vida para todos (como o bench do Zombies): a partida dura o bench todo e as vistas não morrem.
        players: { hp: 1000 },
        royale: { squad: 'solo' },
        teams: [{ bots: [{ ref, count: bench.views + bots }] }],
      };
    } else {
      const total = bench.views + bots;
      const a = Math.ceil(total / 2);
      const b = total - a;
      recipe = {
        format: MATCH_RECIPE_FORMAT,
        mode: 'warfare.tdm',
        // M7 (fase 1): o TDM na Base Bobo (`scene=airbase`). M10: no Canteiro (`scene=construction`), no Porto
        // (`scene=port`) e na Estação Lunar (`scene=moonbase`).
        map:
          bench.scene === 'airbase' ||
          bench.scene === 'construction' ||
          bench.scene === 'port' ||
          bench.scene === 'moonbase'
            ? bench.scene
            : 'construto',
        seed: bench.seed >>> 0,
        match: { timeLimitS: 0, viewDistanceM: bench.viewDistanceM },
        teams: [{ bots: [{ ref, count: a }] }, { bots: b > 0 ? [{ ref, count: b }] : [] }],
      };
    }
  } else if (request.kind === 'wardrobe' || request.kind === 'arsenal') {
    // M2 (fase 6c): o Meu Bobo: o Ringue sem ninguém (o bobo é um manequim). M14 (E): e o Arsenal.
    humans = 0;
    seatControllers = [];
    recipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'training',
      map: 'ringue',
      seed: request.seed >>> 0,
      match: { timeLimitS: 0, scoreLimit: 0 },
      teams: [{ bots: [] }],
    };
  } else if (request.kind === 'vitrine') {
    recipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.ffa',
      map: 'construto',
      seed: request.seed >>> 0,
      match: { timeLimitS: 0 },
      teams: [{ humans: 'all', bots: [] }],
    };
  } else if (request.kind === 'play' && request.online && request.recipe) {
    // M5 (fase 4b): a receita do host como veio (o lobby já pôs os amigos nos times); a semente é a do começo.
    recipe = { ...request.recipe, seed: request.seed >>> 0 };
    humans = request.online.humans;
    seatControllers = [request.online.localController];
  } else if (request.kind === 'play' && request.recipe) {
    // M2 (fase 4c): o preset pedido, com a semente desta partida (o validador abaixo corta no teto do aparelho).
    // M14 (G): a opção de escada do Gun Game vira a lista (no Online, a do host já veio pronta).
    recipe = resolveGunGame({ ...request.recipe, seed: request.seed >>> 0 }, request.seed);
    // M7 (fase 9): o Aquário: o lugar do jogador vira um bot do mesmo time (a partida é só de bots).
    if (request.spectate === true && recipe.mode !== 'training') {
      recipe = spectateRecipe(recipe, ref);
      humans = 0;
      seatControllers = [];
    }
  } else {
    const bots = Math.min(PLAY_BOTS, profile.maxBots);
    const enemies = Math.ceil(bots / 2);
    const allies = bots - enemies;
    recipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'construto',
      seed: request.seed >>> 0,
      match: { timeLimitS: PLAY_TIME_LIMIT_S, scoreLimit: PLAY_SCORE_LIMIT },
      teams: [{ humans: 'all', bots: allies > 0 ? [{ ref, count: allies }] : [] }, { bots: [{ ref, count: enemies }] }],
    };
  }
  // O bench mede além do perfil (é a ferramenta que acha o teto): limites do motor e visão do PC.
  // M11 (fase 5): o bench e o cliente online sem o teto do Royale Grande do aparelho (o do motor).
  const engineGrande = ENGINE_MAX_BOTS + 4;
  const limits =
    request.kind === 'bench'
      ? {
          maxBots: ENGINE_MAX_BOTS,
          maxLocalHumans: 4,
          maxViewDistanceM: PLATFORM_PROFILES.pc.maxViewDistanceM,
          maxRoyaleGrandeParticipants: engineGrande,
        }
      : request.online
        ? // M5: online, só os limites do motor nos bots: o cliente não pode cortar a receita do host (a sim mudaria);
          // a distância de visão é só do render (a sim usa a dela), então corta pelo aparelho.
          {
            ...recipeLimitsFor(profile),
            maxBots: ENGINE_MAX_BOTS,
            maxLocalHumans: 4,
            maxRoyaleGrandeParticipants: engineGrande,
          }
        : recipeLimitsFor(profile);
  // M3 (fase 1a): o sofá, até o teto de humanos locais do aparelho. M11 (fase 5): o Royale Grande não tem sofá (GDD
  // §4.1.3: "local web não"); a partida começa com 1 jogador e ninguém entra no meio.
  const seats =
    request.kind === 'play' && !request.online && humans > 0 && !soloViewMode(recipe.mode)
      ? (request.seats ?? []).slice(0, limits.maxLocalHumans)
      : [];
  if (seats.length >= 2) {
    const seated = seatRecipe(recipe, seats);
    recipe = seated.recipe;
    seatControllers = seated.controllers;
    humans = seats.length;
  }
  const checked = validateMatchRecipe(recipe, limits);
  if (!checked.ok) throw new Error(`cena: receita recusada (${checked.errors.map((e) => e.code).join(', ')})`);
  return { recipe: checked.value, humans, warnings, seatControllers };
}

/** Uma vista local: a câmera, a HUD dela e o que ela segue. */
interface ViewSlot {
  readonly desc: ViewDesc;
  readonly hud: DrawList;
  readonly model: HudModel;
  /** M3 (fase 1c): o jogador desta vista (0 = P1): a cor e o símbolo dela, estáveis quando alguém sai. */
  seat: number;
  /** Controlador seguido (humano 0 ou um bot); -1 = nenhum. */
  controller: number;
  eye: number;
  adsBlend: number;
  /** Clarão de tiro na luz ambiente desta vista, 0..1 (arte-ux.md §1.8; vai para `ViewDesc.flash`). */
  flash: number;
  /**
   * M12 (fase 1): a câmera e a arma na mão (`view-feel.ts`): o degrau, o pouso, o balanço, as molas da arma, o ADS
   * com curva, o tremor por trauma (era o `shake` do M2), o ombro da 3ª pessoa.
   */
  readonly feel: ViewFeel;
  /** M14 (frente V): o que a arma nova faz na mão desta vista. */
  readonly anim: AnimM14;
  /** M2 (fase 2c): a tela de morte desta vista (câmera, faixa, radial). */
  readonly death: DeathState;
  /** M12 (fase 2): os tempos da HUD com peso desta vista (`scene/hud-feel.ts`). */
  readonly hudFeel: hf.HudFeel;
  /** RF (o Royale de faca): o "+N" da munição do abate desta vista (`scene/ammo-gain.ts`). */
  readonly ammoGain: ag.AmmoGainFeel;
  /** M7 (fase 8): o Royale: a colocação e o texto de quem saiu, a arma da troca e o aviso dela (feitos ao mudar). */
  royalePlace: number;
  royaleOut: string;
  /** M13 (Q1a, revisão): o texto de quem saiu quando o Pular já leva ao resultado ("… · PULAR: RESULTADO"). */
  royaleOutWatch: string;
  royaleArmor: number;
  royaleArmorText: string;
  royaleSwapCode: number;
  royaleSwapText: string;
  /** M7 (fase 4): o cursor do anel da compra do BoboStrike e a opção apontada (-1 = nenhuma). */
  readonly buy: DeathState;
  buyPick: number;
  /**
   * M7 (fase 4, revisão): o anel aberto e a mira guardada na abertura (a câmera fica nela; o giro move o cursor), o
   * título por vista (o dinheiro de cada um) e o toque curto em curso (o dedo, a opção onde começou e a de agora).
   */
  buyOpen: boolean;
  buyYaw: number;
  buyPitch: number;
  buyMoney: number;
  buyTitle: string;
  tapId: number;
  tapOpt: number;
  tapNow: number;
  /**
   * M8 (fase 6): a roda das ordens (o aviso segurado): aberta, o cursor (o giro da mira move, como no anel da compra),
   * a ordem apontada (-1 = nenhuma), a mira guardada na abertura e o aviso da resposta ("Vem comigo: 2 de 3 bots").
   */
  orderOpen: boolean;
  readonly order: DeathState;
  orderPick: number;
  orderYaw: number;
  orderPitch: number;
  orderNotice: string;
  orderNoticeS: number;
  orderAnswerTick: number;
  /**
   * M2 (fase 6b): 3ª pessoa nesta vista no último frame, a câmera de ombro e onde ela ficou em relação ao olho (o
   * quadro do humano mira pelo raio da câmera).
   */
  third: boolean;
  readonly shoulder: ShoulderPose;
  camOffX: number;
  camOffY: number;
  camOffZ: number;
}

export interface ConstrutoMatch {
  readonly driver: SceneDriver;
  readonly debug: GameDebugApi;
  readonly paused: boolean;
  readonly wantsPointerLock: boolean;
  /** M2 (fase 7d): no resultado, a música do menu volta (GDD §5.10). */
  readonly wantsMusic: boolean;
  /** M3 (fase 6e): o Bobo Zombies toca a própria música (a do menu só volta no resultado). */
  readonly ownsMusic: boolean;
  /** M2 (fase 2e): nível rápido dos bots adversários agora. */
  readonly level: BotLevel;
  pause(): void;
  /** M2 (fase 5e): ver `Scene.trainingReport` e `Scene.nemesisBot`. */
  trainingReport(): TrainingReport | null;
  nemesisBot(): BotDocument | null;
  /** M13 (Q2): ver `Scene.couchSeats`. */
  couchSeats(): readonly EndSeat[] | null;
  /** M14 (E): ver `Scene.weapon`. */
  readonly weapon: number | undefined;
  frame(
    dt: number,
    raw: Readonly<RawInputState>,
    menu: MenuInput,
    ui: UiFrame,
    list: DrawList,
    frameMs?: number,
  ): SceneSignal;
  dispose(): void;
}

/** Avisos do relatório que a cena juntou (receita, loading). */
export interface MatchSetup {
  readonly host: SceneHost;
  readonly request: SceneRequest;
  readonly loaded: LoadedConstruto;
  /**
   * Bonecos da partida (#56; etapas "figuras" e "skins" do loading): tabela de jogo, gabaritos e skins. A partida é a
   * dona daqui em diante e solta tudo no `dispose` (regra 21).
   */
  readonly figures: SceneFigures;
  readonly recipe: SceneRecipe;
  readonly profile: PlatformProfile;
  readonly times: LoadingTimes;
  readonly warnings: readonly string[];
}

/**
 * A partida da cena (Construto carregado): passo fixo com bots N0 e zumbis, 1 a 4 vistas (cada uma seguindo um
 * jogador local; no bench, bots no lugar dos humanos), atores interpolados com a luz da grade de 2 m, eventos da sim
 * virando VFX, hora do dia por uniform, HUD por vista, painel F2, bench com relatório e o gancho dos prints.
 */
export function createConstrutoMatch(setup: MatchSetup): ConstrutoMatch {
  const { host, request, loaded, figures, profile } = setup;
  const { platform, renderer } = host;
  const now = (): number => platform.now();
  const doc = loaded.doc;
  const bench = request.kind === 'bench' ? request.bench : null;
  const recipe = setup.recipe.recipe;
  /**
   * Os jogadores locais (no online, todos os humanos da partida). M7 (fase 9): no Aquário começa em 0 e vira 1 enquanto
   * um bot está assumido (`pilot`); o resto da partida (nomes, regras, a expansão da receita) é de antes, com 0.
   */
  let humans = setup.recipe.humans;
  /** M7 (fase 9): o Aquário (só bots, fora do online). */
  const aquarium = request.kind === 'play' && request.spectate === true && !request.online && humans === 0;
  const ffa = isFfaMode(recipe.mode);
  /**
   * M6 (fase 3): o Juggernaut. Os caçadores são um time (sem fogo amigo, os marcadores dos aliados), mas o placar e o
   * vencedor são de cada um (os pontos de Jugg): `solo` vale para o resultado e o placar do alto.
   */
  const juggernaut = recipe.mode === 'juggernaut';
  /** M7 (fase 4): o BoboStrike (o dinheiro, a compra, a Boom Box e quem morre assiste um aliado). */
  const strikeMode = recipe.mode === 'strike';
  /** M7 (fase 8): o Bobo Royale (o `team` é o esquadrão: sem colete de time; a zona, o loot e a colocação). */
  const royaleMode = isRoyaleMode(recipe.mode);
  /** M9 (fase 3): o Bobo Sandbox (até 4 times; na eliminação, quem morre fica fora até o fim). */
  const sandboxMode = recipe.mode === 'sandbox';
  const sandboxElimination = sandboxMode && recipe.sandbox?.objective === 'elimination';
  const solo = ffa || juggernaut;
  const warnings: string[] = [...request.benchWarnings, ...setup.warnings, ...setup.recipe.warnings];
  // Alarme do orçamento de skins (#56, PLANO §B15): conjunto além da reserva veste o padrão do próprio time.
  if (figures.plan.overflow.length > 0) {
    warnings.push(`skins de boneco: ${figures.plan.overflow.length} conjuntos além da reserva vestem o padrão do time`);
  }

  // --- jogador humano (JOGAR e Cena-vitrine): mapeador que segue o último dispositivo usado (como no M0) ---
  // M2 (fase 4f): os perfis com os controles dos Ajustes (refeitos quando a pausa muda um ajuste).
  // M13 (Q1b): o encaixe dos botões de toque na tela (o mesmo objeto em todo perfil refeito; `syncTouchFit`).
  const touchFit = createTouchFit();
  const buildProfiles = (): Readonly<Record<DeviceKind, ControlProfile>> => {
    const c = host.settings.current.controls;
    // #73: sem mouse (o teclado USB do Switch) o teclado mira nas setas e usa a assistência do controle.
    // M13 (Q1b): na web, o clique que prende o mouse (e o que volta da pausa) não atira (`lockClicks`).
    const keyboardMouse = platform.features.keyboardMouse
      ? { ...applyControls(createKeyboardMouseProfile(), c.keyboardMouse), lockClicks: platform.id === 'web' }
      : {
          ...applyControls(createKeyboardMouseProfile({ mouse: false }), c.keyboardMouse),
          aimAssist: AIM_ASSIST_LEVELS[c.gamepad.aimAssist],
        };
    return {
      keyboardMouse,
      gamepad: applyControls(createGamepadProfile(request.convention), c.gamepad),
      touch: applyControls(createTouchProfile({ ...DEFAULT_TOUCH_LAYOUT, fit: touchFit }), c.touch),
    };
  };
  let profiles = buildProfiles();
  const keyboard: DeviceBinding = { kind: 'keyboardMouse' };
  const touch: DeviceBinding = { kind: 'touch' };
  const pads: readonly DeviceBinding[] = Array.from({ length: MAX_GAMEPADS }, (_, index) => ({
    kind: 'gamepad',
    index,
  }));
  const fallbackDevice: DeviceKind =
    platform.id === 'switch'
      ? 'gamepad'
      : platform.features.touch && !platform.features.keyboardMouse
        ? 'touch'
        : 'keyboardMouse';
  // M3 (fase 1a): no sofá, cada assento fica preso ao seu dispositivo (o P1 também). Fase 1c: da tela do sofá, mesmo
  // com 1 jogador, para os outros poderem entrar no meio.
  const seats: readonly LocalSeat[] =
    request.kind === 'play' && (request.seats?.length ?? 0) >= 1 ? request.seats!.slice(0, Math.max(1, humans)) : [];
  /** A partida veio da tela do sofá: quem segura A num controle livre entra no meio (fase 1c; nunca no Grande). */
  const couch = seats.length >= 1 && couchJoinAllowed(request, recipe, humans);
  const p1Seat = seats[0];
  let device: DeviceKind = p1Seat ? p1Seat.device.kind : (request.device ?? fallbackDevice);
  let padIndex = p1Seat?.device.kind === 'gamepad' ? p1Seat.device.index : Math.max(0, request.gamepad);
  const bindingFor = (kind: DeviceKind, pad: number): DeviceBinding =>
    kind === 'gamepad' ? pads[pad]! : kind === 'touch' ? touch : keyboard;
  const player: InputMapper = createInputMapper(bindingFor(device, padIndex), profiles[device]);
  /**
   * M3 (fase 1a): os jogadores locais 2..4 do sofá (`SceneRequest.seats`), um mapeador preso ao dispositivo de cada
   * assento. `seatControllers[k]` é o controlador da sim do assento `k` (o P1 é o 0; os do time adversário vêm depois
   * dos do time do P1).
   */
  /**
   * O controlador da sim de cada assento (o 0 é o P1). Fase 1c: cresce quando alguém entra no meio, no lugar de um bot.
   */
  const seatCtrl: number[] = humans > 0 ? setup.recipe.seatControllers.slice(0, Math.max(1, seats.length)) : [];
  /**
   * M5 (fase 4b): o controlador do jogador deste aparelho (o P1). No solo e no sofá é o 0; no online, o que o lobby deu
   * (o host pode estar no time 1, e cada cliente tem o seu).
   */
  let me = seatCtrl[0] ?? 0;
  /**
   * M3 (fase 1e): o perfil do jogador de número `num` (0 = P1, que usa os Ajustes): o do dispositivo com a mira e o Y do
   * ajuste dele (`settings.couch`, mudado na tela do sofá).
   */
  const seatProfile = (num: number, kind: DeviceKind): ControlProfile => {
    const base = profiles[kind];
    const key = COUCH_PLAYER_KEYS[num - 1];
    if (key === undefined) return base;
    const c = host.settings.current.couch[key];
    return {
      ...base,
      lookSensitivity: base.lookSensitivity * c.sensitivity,
      keyLookRate: base.keyLookRate * c.sensitivity,
      invertY: c.invertY,
    };
  };
  /**
   * O número de jogador de cada assento (0 = P1): quem entra no meio pega o menor livre. M13 (Q2): o que o sofá mandou
   * (`LocalSeat.player`): o P3 com o P2 vago continua P3 (a cor, o símbolo, o nome e o ajuste dele).
   */
  const seatNum: number[] = seatNumbers(seats, seatCtrl.length);
  const extras: InputMapper[] = seats
    .slice(1)
    .map((s, i) => createInputMapper(s.device, seatProfile(seatNum[i + 1] ?? i + 1, s.device.kind)));
  const extraDevices: DeviceBinding[] = seats.slice(1).map((s) => s.device);
  const extraAssists = extras.map(() => createAimAssistState());
  /** Id do controle de cada assento (para achar o mesmo controle se ele voltar em outro índice); '' = ainda não visto. */
  const seatPadId: string[] = seatCtrl.map(() => '');
  /** O assento cujo controle caiu (-1 = nenhum) e o que pausou (0 = o P1). */
  let lostSeat = -1;
  let pausedBy = 0;
  /** O `MenuInput` do frame (a pausa do P2–P4 passa os menus para o dispositivo dele). */
  let frameMenu: MenuInput | null = null;
  /** O assento do controlador `c` (0 = o P1), ou -1 (bot). */
  const seatOf = (c: number): number => {
    for (let k = 0; k < seatCtrl.length; k++) if (seatCtrl[k] === c) return k;
    return -1;
  };
  /** Mapeador do controlador `c` se ele for um jogador local; `null` para bots. */
  const mapperOf = (c: number): InputMapper | null => {
    const k = seatOf(c);
    return k === 0 ? player : k > 0 ? extras[k - 1]! : null;
  };
  /** M2 (fase 3h): assistência de mira do humano (controle e toque; o nível vem do perfil do dispositivo). */
  const assist = createAimAssistState();
  const assistAngles = new Float64Array(2);
  const drain = createInputFrame();

  // --- modelos: arma por código da sim (M2: `SimView.weapon` é o código) e o alvo do ADS do viewmodel ---
  const modelIndex = loaded.world.modelIndex;
  // No índice do código, o arsenal inteiro (o modelo tem o id da arma). M14: sem modelo próprio, o da arma-base.
  const weaponModels = buildWeaponModels(modelIndex, NO_MODEL);
  const weaponModel = weaponModels.model;
  const aimOffsets = loaded.modelDocs.map((m) => viewmodelAimOffset(m));
  // M2: nome e categoria de cada arma na tabela pt-BR, resolvidos uma vez (a HUD só guarda a referência).
  const weaponNames: string[] = [];
  for (const w of ARSENAL) weaponNames[w.code] = t(`weapon.${w.id}` as StringKey);
  // M3 (fase 4e): o Desmontador fica fora de `WEAPONS` (só da caixa), mas tem nome e categoria no HUD.
  weaponNames[WEAPON_DESMONTADOR] = t('weapon.desmontador');
  // M6 (fase 3): a Big Brrt (só do Jugg) também. Fase 4: a explosão do "tudo explode" no kill feed.
  weaponNames[WEAPON_BIG_BRRT] = t('weapon.big-brrt' as StringKey);
  weaponNames[WEAPON_CHAOS_BLAST] = t('weapon.chaos-blast' as StringKey);
  // M6 (fase 5): as armas de tinta do Paintball.
  for (const code of [WEAPON_PAINT_MARKER, WEAPON_PAINT_PUMP, WEAPON_PAINT_SNIPER, WEAPON_PAINT_BUCKET]) {
    weaponNames[code] = t(`weapon.${weaponDef(code)!.id}` as StringKey);
  }
  // M7 (fase 8): as armas raras e épicas do Royale: o nome da base com a raridade ("Rattler épica").
  for (const w of ROYALE_WEAPONS) {
    const key = weaponRarity(w.code) >= 2 ? 'weapon.rarity.epic' : 'weapon.rarity.rare';
    weaponNames[w.code] = t(key as StringKey, { name: weaponNames[weaponBase(w.code)] ?? '' });
  }
  /** M3 (fase 4a): os nomes em caixa alta do aviso da arma na parede (feitos uma vez). */
  const weaponNamesUpper = weaponNames.map((n) => n.toUpperCase());
  // M14: o tipo que o jogador lê é por arma ("Fuzil de rajada"), com o da categoria de reserva.
  const weaponCategories: string[] = [];
  for (const w of ARSENAL) weaponCategories[w.code] = weaponLabel(w.id, w.category);
  weaponCategories[WEAPON_DESMONTADOR] = t('weapon.category.explosive');
  weaponCategories[WEAPON_BIG_BRRT] = t('weapon.category.lmg');
  for (const code of [WEAPON_PAINT_MARKER, WEAPON_PAINT_PUMP, WEAPON_PAINT_SNIPER, WEAPON_PAINT_BUCKET]) {
    weaponCategories[code] = t('weapon.category.paint' as StringKey);
  }
  for (const w of ROYALE_WEAPONS) weaponCategories[w.code] = weaponCategories[weaponBase(w.code)] ?? '';
  // M2 (fase 2c): tela de morte. Nomes por controlador, textos da faixa e as opções do radial (resolvidos uma vez).
  const names = controllerNames(recipe, humans);
  // M5 (fase 4c): online, cada humano com o nome que escolheu na sala (o filtro do atlas: veio de outro aparelho).
  if (request.online) {
    request.online.names.forEach((name, c) => {
      const clean = name === undefined ? '' : cleanTypedName(name, 16).trim();
      if (clean !== '' && c < humans) names[c] = clean;
    });
  } else nameSeats(names, seatCtrl, seatNum);
  // M13 (Q2): ↑ no sofá, o nome pelo número do assento (o controlador segue o time: o P2 "Contra" virava "P3").
  // M13 (Q4): offline, o jogador sozinho tem o nome do perfil (o do online; sem nome, "Você"), não "P1".
  if (!request.online && humans === 1 && request.kind === 'play' && seatCtrl.length === 1) {
    names[seatCtrl[0]!] = playerDisplayName(platform.storage);
  }
  /**
   * M9 (fase 5): as Ferramentas do Dono (só no Sandbox): a reserva de bots dormentes. Offline, 8 no teto de bots do
   * aparelho (AH7); online, a que o host mandou no começo (a sim do amigo tem que ser a do host). Os bots da reserva
   * ganham nome (e, pelo nome, look) como os da receita, a mesma conta nos dois lados.
   */
  const ownerReserve =
    request.kind !== 'play'
      ? null
      : request.online
        ? (request.online.ownerReserve ?? null)
        : ownerReserveFor(recipe, humans, profile.maxBots);
  if (ownerReserve !== null) addReserveNames(names, recipe, humans, ownerReserve);
  /** M2 (fase 8a): o look de cada bot pelo nome (o mesmo bot veste o mesmo look em qualquer partida). */
  const botLook = botLookIndices(names, figures.botLooks);
  /** M2 (fase 4e): o que a regra da partida deixa a HUD mostrar (`MatchRecipe.hud`) e a assistência permitida. */
  const showKillFeed = recipe.hud?.killFeed ?? true;
  const showHitmarker = recipe.hud?.hitmarker ?? true;
  const showAllyMarkers = recipe.hud?.allyMarkers ?? true;
  const assistAllowed = recipe.weapons?.aimAssist ?? true;
  /** M2 (fase 7b): os sons da partida (o `sim` só existe depois do driver; as funções só rodam com a partida viva). */
  const matchSound = createMatchSound({
    mixer: host.audio.mixer,
    // M3 (fase 1e): os jogadores locais são os assentos (quem entrou no meio também).
    get humans(): number {
      return seatCtrl.length;
    },
    localEntity: (p) => (p < seatCtrl.length ? sim.controllerEntity(seatCtrl[p]!) : NULL_ENTITY),
    hitmarker: showHitmarker,
    ffa,
    soloWinner: juggernaut,
    // M12 (fase 4): a vida máxima da HUD da vista (o coração e a vinheta no mesmo limite) e o "Reduzir efeitos".
    maxHealth(entity) {
      for (let s = 0; s < slots.length; s++) {
        const sl = slots[s]!;
        if (sl.controller >= 0 && sim.controllerEntity(sl.controller) === entity) return sl.model.maxHealth;
      }
      return recipe.players?.hp ?? 100;
    },
    // M13 (Q4): o ajuste já traz o `reducedMotion` do sistema (no carregamento); o jogador pode desligar.
    reduceEffects: () => host.settings.current.accessibility.reduceShake,
    coop: recipe.mode === 'zombies',
    // O vento (não na Lua) e os grilos (à noite).
    ambient: {
      wind: (loaded.simMap.gravity ?? 1) > CHAOS_MODS.lowGravity,
      night: loaded.doc.light.timeOfDay === 'night',
    },
  });
  /** M2 (fecho da fase 3): as regras ativas de cada controlador (placar e tela de morte). */
  const ruleTexts = controllerRules(recipe, humans);
  // M13 (Q1a): no Paintball, "PINTADO POR" no lugar do "ABATIDO POR".
  const deathTx =
    recipe.mode === 'paintball'
      ? { ...deathTexts(), killedBy: t('death.paintedBy' as StringKey).toUpperCase() }
      : deathTexts();
  // M13 (Q1b): com munição infinita (a regra ou o modificador), a legenda da arma é só o tipo.
  const infiniteAmmo =
    (recipe.weapons?.ammo ?? 'normal') !== 'normal' || (recipe.modifiers ?? []).includes('infiniteAmmo');
  const NO_PRIMARIES: readonly string[] = [];
  const choicesOf = (team: number): number => (team >= 0 && team < recipe.teams.length ? team : 0);
  /** M14 (E): o seletor de arma em dois passos e a memória das armas de cada jogador local. */
  const picks = createPickerScene({
    recipe,
    weaponNames,
    weaponLabels: weaponCategories,
    infiniteAmmo,
    storage: request.kind === 'play' && humans > 0 ? platform.storage : null,
    keyOf: actionKey,
  });
  /** Derrota feia (GDD §3.8): mortes seguidas do humano sem abate e se a dica já saiu nesta partida. */
  let deathsWithoutKill = 0;
  let hardHintUsed = false;
  // M9 (fase 3): os limites que a sim joga (no Sandbox, os padrões e o objetivo), não os crus da receita.
  const { timeLimitS, scoreLimit } = matchLimits(recipe);
  const camAngles = { yaw: 0, pitch: 0 };
  /** M9 (fase 1b): a direção do recuo da câmera de morte (`deathCamBackoff`). */
  const camBack = { x: 0, z: 0 };
  // M2 (fase 2d): HUD da partida (kill feed, placar do Tab, contagem inicial e marcadores dos aliados).
  const killFeed = createKillFeedModel();
  const scoreboard = createScoreboardModel();
  // M10 (fase 8): a cor de cada time nesta partida (a do Sandbox, se escolhida): o placar do Tab, o do alto, o feed,
  // os marcadores e a tinta leem daqui.
  const teamColors = teamColorTable(recipe);
  for (let i = 0; i < scoreboard.teamColors.length; i++) scoreboard.teamColors[i] = teamColors[i]!;
  // M13 (Q1a): o nome do card (o Gun Game dizia "Bobo Warfare: Todos contra todos").
  scoreboard.title = brief.sceneModeTitle(recipe);
  // M13 (Q1a, revisão): no Gun Game a 1ª coluna do Tab é o nível.
  if ((recipe.weapons?.ladder?.length ?? 0) > 0) scoreboard.killsLabel = t('hud.level' as StringKey).toUpperCase();
  // M9 (fase 3): o nome de cada time no cabeçalho da tabela dele (o que o Sandbox deu, ou o da cor).
  for (let i = 0; i < recipe.teams.length && i < scoreboard.teamNames.length; i++) {
    scoreboard.teamNames[i] = teamName(recipe, i);
  }
  // A legenda das regras: um bot diferente por linha, embaixo do time dele.
  scoreboard.ruleCount = 0;
  for (const slot of expandRecipe(recipe, humans)) {
    const rules = ruleTexts[slot.controller] ?? '';
    if (rules === '' || scoreboard.ruleCount >= scoreboard.ruleLines.length) continue;
    const line = t('rule.line', { name: names[slot.controller] ?? '', rules });
    if (scoreboard.ruleLines.slice(0, scoreboard.ruleCount).includes(line)) continue;
    scoreboard.ruleLines[scoreboard.ruleCount] = line;
    scoreboard.ruleTeam[scoreboard.ruleCount] = slot.team;
    scoreboard.ruleCount++;
  }
  const scoreOrder = new Int16Array(SCOREBOARD_MAX_ROWS);
  const todayLine = countdownLine(recipe, humans, names, me);
  /**
   * M13 (Q1a): o time dos jogadores desta tela na largada: o papel no BoboStrike (o time 0 ataca primeiro). -1 = sem
   * jogador, ou (revisão) os locais em times diferentes (o sofá versus): as frases neutras.
   */
  const startTeam = ((): number => {
    if (humans <= 0 || seatCtrl.length === 0) return -1;
    const slots = expandRecipe(recipe, humans);
    const teamOf = (c: number): number => slots.find((sl) => sl.controller === c)?.team ?? 0;
    const first = teamOf(seatCtrl[0]!);
    return seatCtrl.every((c) => teamOf(c) === first) ? first : -1;
  })();
  /** M13 (Q1a): a 1ª linha da contagem, o objetivo do modo (`mode-brief.ts`). */
  const objectiveLine = brief.modeObjective(recipe, startTeam < 0 ? null : startTeam === 0);
  /**
   * M13 (Q4): as cópias dos bots de fábrica repetidos ganham nome sorteado (sempre o mesmo para a mesma cópia; o tipo
   * vai como etiqueta no Tab), os da Oficina ganham número (`scene/rival-names.ts`); e a cópia de cada bot da receita,
   * que é a identidade do Nêmesis.
   */
  const botTags = nameRepeatedBots(names, recipe, humans);
  /** M13 (Q4, revisão): a etiqueta do Tab já montada ("· Chill Bob"), por controlador (sem montar string por quadro). */
  const botTagLabels: string[] = [];
  botTags.forEach((type, c) => {
    botTagLabels[c] = t('scoreboard.botType', { type });
  });
  const botCopy = botCopies(recipe, humans);
  /** M8 (fase 4, revisão): os controladores que um jogador já assumiu (o sofá, o Aquário): não contam como bot. */
  const everHuman = new Set<number>();
  /**
   * M8 (fase 4): o Nêmesis voltou? Na contagem, a 2ª linha ("Seu Nêmesis voltou: Jorge · te pegou 7, você 3"). Só na
   * partida de verdade com jogador (o Aquário e o bench não têm rival).
   */
  const nemesisLine = ((): string => {
    const mem = host.stats.current.nemesis;
    if (mem === undefined || request.kind !== 'play' || humans === 0) return '';
    const slots = expandRecipe(recipe, humans);
    // Do lado de lá (o rival aliado, como o bot de apoio do Zombies, não conta); no FFA, na Infection (quem é infectado
    // muda) e no Royale (os esquadrões saem da largada), todos.
    const everyone = solo || recipe.infection !== undefined || royaleMode;
    const myTeam = slots.find((sl) => sl.controller === me)?.team ?? 0;
    for (const slot of slots) {
      const c = botCopy.get(slot.controller);
      // M13 (Q4): só o mesmo bot (o id e a cópia), com o nome dele nesta partida.
      if (c !== undefined && (everyone || slot.team !== myTeam) && sameRival(mem, c.id, c.copy)) {
        const name = names[slot.controller] ?? mem.name;
        return t('nemesis.back', { name, them: mem.killedYou, you: mem.youKilled });
      }
    }
    return '';
  })();
  const projected = new Float64Array(3);
  /** M2 (fase 3e): avisos do time (x, y, z) lidos do diretor. */
  const pingScratch = new Float64Array(MAX_TEAM_PINGS * 3);
  // M2 (fase 2e): pausa com páginas, nível dos bots adversários, Destravar e o resultado.
  let pausePage: 'main' | 'challenge' | 'settings' | 'calibrated' | 'players' | 'owner' | 'trainingWeapon' = 'main';
  // M2 (fase 5f): no Bobo Training, "Ajustar desafio" vira "Calibrar mira".
  const pauseState = {
    challenge: request.kind === 'play' && recipe.mode !== 'training' && request.online?.role !== 'client',
    calibrate: recipe.mode === 'training',
  };
  /** M2 (fase 5f): a calibração em andamento, a pedida pelos Ajustes (começa no fim da contagem) e o "Desfazer". */
  let calibration: CalibrationState | null = null;
  let calibrationPending = request.calibrate === true;
  let calibrationUndo: SettingsDocument | null = null;
  const calibrationAim = new Float64Array(2);
  const calibrationLines = [1, 2, 3].map((n) => t('calibrate.progress', { n }));
  let currentLevel: BotLevel =
    request.kind !== 'play'
      ? 'normal'
      : request.recipe
        ? (presetLevel(request.recipe) ?? 'normal')
        : (request.level ?? 'normal');
  /**
   * Times dos bots que o "Ajustar desafio" muda: o adversário no TDM (o humano é do time 0), todos no FFA (-1). M9 (fase
   * 3): no Sandbox, todos os times menos o seu.
   */
  const challengeTeams: readonly number[] =
    solo || royaleMode || aquarium
      ? [-1]
      : sandboxMode
        ? recipe.teams
            .map((_tm, i) => i)
            .filter((i) => i !== (expandRecipe(recipe, humans).find((sl) => sl.controller === me)?.team ?? 0))
        : [1];
  let unstuckPending = false;
  let matchStats = createMatchStats(1);
  let endedAt = -1;
  /** O fim chegou e a view ainda não sabe quem venceu (o amigo online): a faixa espera. */
  let endPending = false;
  /** M7 (fase 8, revisão): quando todo humano local ficou fora do Royale (-1 = ainda não). */
  let royaleOutAt = -1;
  let resultShown = false;
  const resultMenu = createMenuController();
  // M2 (fase 2b): a caixinha de munição no chão.
  const ammoBoxModel = modelIndex.get('ammo-box') ?? NO_MODEL;
  const plankModel = modelIndex.get('zombie-plank') ?? NO_MODEL;
  const doorModel = modelIndex.get('zombie-door') ?? NO_MODEL;
  const boxModel = modelIndex.get('mystery-box') ?? NO_MODEL;
  const chalkModel = modelIndex.get('chalk-outline') ?? NO_MODEL;
  /** M3 (fase 4c): as máquinas, pelo bit da vantagem (1 chonky, 2 speedy, 4 buddy). */
  const perkModels = [
    modelIndex.get('perk-chonky') ?? NO_MODEL,
    modelIndex.get('perk-speedy') ?? NO_MODEL,
    modelIndex.get('perk-buddy') ?? NO_MODEL,
  ];
  /** M3 (fase 4c): os nomes das vantagens em caixa alta (o aviso da máquina), pelo índice do bit. */
  const perkNamesUpper = PERK_IDS.map((id) => t(`perk.${id}` as StringKey).toUpperCase());
  /** M3 (fase 4b): as armas que passam em cima da caixa enquanto ela gira (só o desenho; o sorteio é da sim). */
  const boxReel = [...WEAPONS.filter((w) => w.slot === WEAPON_SLOT.primary).map((w) => w.code), WEAPON_DESMONTADOR];
  const projectiles = createProjectileBuffer(MAX_DRAWN_PROJECTILES);
  // M3 (fase 3b): o cuspe do Spitter usa o modelo da granada até a arte dos zumbis (fase 5).
  const desmontadorModel = modelIndex.get('desmontador') ?? NO_MODEL;
  const boltModel = modelIndex.get('desmontador-bolt') ?? NO_MODEL;
  /** M10 (fase 7): o virote da besta (em voo e cravado). */
  const crossbowBoltModel = modelIndex.get('crossbow-bolt') ?? NO_MODEL;
  const bigBrrtModel = modelIndex.get('big-brrt') ?? weaponModel[WEAPON_CODE.lmg]!;
  /** M6 (fase 5): as armas de tinta usam os modelos do arsenal (SMG, escopeta, sniper e granada) até a arte delas. */
  const paintModel = (code: number): number =>
    weaponModel[
      code === WEAPON_PAINT_MARKER
        ? WEAPON_CODE.smg
        : code === WEAPON_PAINT_PUMP
          ? WEAPON_CODE.shotgun
          : code === WEAPON_PAINT_SNIPER
            ? WEAPON_CODE.sniper
            : WEAPON_CODE.grenade
    ]!;
  const modelOf = (code: number): number =>
    code === WEAPON_DESMONTADOR
      ? desmontadorModel
      : isPaintWeapon(code)
        ? paintModel(code)
        : code === WEAPON_BIG_BRRT
          ? bigBrrtModel
          : code === WEAPON_SPIT
            ? weaponModel[WEAPON_CODE.grenade]!
            : weaponBase(code) !== code
              ? (weaponModel[weaponBase(code)] ?? NO_MODEL)
              : // O `weaponModel` tem o arsenal; as raras e épicas do Royale (19 a 26) usam o da base, acima.
                code >= 0 && code < weaponModel.length
                ? weaponModel[code]!
                : NO_MODEL;
  /** M7 (fase 8): o colete e o kit de cura do Royale no chão. */
  const armorVestModel = modelIndex.get('armor-vest') ?? NO_MODEL;
  const medkitModel = modelIndex.get('medkit') ?? NO_MODEL;
  /** M3 (fase 4d): o modelo de cada drop (munição cheia, bomba, pontos em dobro, insta-kill, carpinteiro). */
  const dropModels = [
    ammoBoxModel,
    modelOf(WEAPON_CODE.grenade),
    modelIndex.get('drop-double') ?? NO_MODEL,
    modelOf(WEAPON_CODE.knife),
    plankModel,
  ];

  // --- estado por entidade (fora da sim: cosmético) ---
  let flash = new Float32Array(1);
  let recoil = new Float32Array(1);
  let firing = new Float32Array(1);
  /** M6 (fase 4b): quando cada entidade atirou por último (s) e quem está invisível agora (1), para a mira assistida. */
  let shotAt = new Float32Array(1);
  let hiddenNow = new Uint8Array(1);
  let spawnT = new Float32Array(1);
  let reloadStart = new Float32Array(1);
  let reloadDur = new Float32Array(1);
  /** Fase do passo, só para o balanço do viewmodel (o boneco de 3ª pessoa anda pelo rig). */
  let walkPhase = new Float32Array(1);
  /** Skin (1ª das `FIGURE_SKIN_LAYERS` camadas; 0xffff = ainda não resolvida) e gabarito do boneco de cada entidade. */
  let skinLayer = new Uint16Array(1);
  let figureOf = new Uint8Array(1);
  /** M6 (fase 3): o time com que a figura foi resolvida (no Juggernaut a roupa troca quando o time muda). */
  let figureTeam = new Uint8Array(1);
  /**
   * Velocidade de cada entidade no tick anterior e no atual (m/s): o render recebe a interpolada pelo `alpha`, sem o
   * degrau do tick (o rig do boneco filtra a aceleração; saltos viram tranco nas molas, pedido da F4).
   */
  let velPrev = new Float32Array(3);
  let velCur = new Float32Array(3);
  /**
   * M9 (fase 1b): a escala dos modificadores desenhada de cada entidade (0 = fora do desenho): anda até a da sim
   * (`SimView.chaosScale`) pelo `approachScale`, para o gigante não estalar ao passar debaixo de uma porta. O boneco,
   * os marcadores em cima da cabeça, o clarão do tiro, o desmonte e a câmera de morte usam esta.
   */
  let shownScale = new Float32Array(1);
  /** M9 (revisão da fase 1b): a escala da MÁSCARA de cada entidade no último desenho (mudou = a Roleta: pula direto). */
  let shownMaskScale = new Float32Array(1);

  // --- vistas ---
  /** Fase 1c: cresce quando alguém entra no meio (o layout da HUD é refeito). */
  let viewCount = bench ? bench.views : 1 + extras.length;
  const slots: ViewSlot[] = [];
  const descs: ViewDesc[] = [];
  for (let i = 0; i < viewCount; i++) addViewSlot();
  function addViewSlot(): ViewSlot {
    const desc = createViewDesc();
    const hud = createDrawList(1024);
    slots.push({
      desc,
      hud,
      model: createHudModel(),
      seat: slots.length,
      controller: -1,
      eye: -1,
      adsBlend: 0,
      flash: 0,
      feel: createViewFeel(),
      anim: createAnimM14(),
      death: createDeathState(),
      hudFeel: hf.createHudFeel(),
      ammoGain: ag.createAmmoGain(),
      royalePlace: -1,
      royaleOut: '',
      royaleOutWatch: '',
      royaleArmor: -1,
      royaleArmorText: '',
      royaleSwapCode: -1,
      royaleSwapText: '',
      buy: createDeathState(),
      buyPick: -1,
      buyOpen: false,
      buyYaw: 0,
      buyPitch: 0,
      buyMoney: -1,
      buyTitle: '',
      tapId: -1,
      tapOpt: -1,
      tapNow: -1,
      orderOpen: false,
      order: createDeathState(),
      orderPick: -1,
      orderYaw: 0,
      orderPitch: 0,
      orderNotice: '',
      orderNoticeS: 0,
      orderAnswerTick: -1,
      third: false,
      shoulder: createShoulderPose(),
      camOffX: 0,
      camOffY: 0,
      camOffZ: 0,
    });
    descs.push(desc);
    return slots[slots.length - 1]!;
  }
  const sharedHud = createHudSharedModel();
  for (let i = 0; i < sharedHud.teamColors.length; i++) sharedHud.teamColors[i] = teamColors[i]!;

  // --- M12 (fase 2): a HUD com peso (a lógica em `hud-feel.ts`; aqui, só a cola com a sim e as vistas) ---
  const matchFeel = hf.createMatchFeel();
  const streakTx = hf.streakTexts();
  const momentTx = hf.momentTexts();
  /** "Reduzir efeitos": o ajuste (hoje "Reduzir tremor") ou o `prefers-reduced-motion` da plataforma. */
  const reduceFx = (): boolean => host.settings.current.accessibility.reduceShake;
  /** As explosões deste lote de eventos (até 4): o indicador de dano aponta para o centro delas. */
  const blasts = new Float32Array(16);
  let blastCount = 0;
  function noteBlast(x: number, y: number, z: number, r: number): void {
    if (blastCount >= 4) return;
    const o = blastCount++ * 4;
    blasts[o] = x;
    blasts[o + 1] = y;
    blasts[o + 2] = z;
    blasts[o + 3] = r;
  }
  const originScratch = new Float32Array(3);
  /**
   * De onde veio o dano em (px, py, pz) com a direção (dx, dy, dz): o centro da explosão deste lote que o explica, ou
   * quem atirou (a altura do peito), ou 4 m para trás da direção. `false` = sem direção (a queda).
   */
  function damageOrigin(
    v: SimView,
    shooter: number,
    target: number,
    px: number,
    py: number,
    pz: number,
    dx: number,
    dy: number,
    dz: number,
  ): boolean {
    for (let k = 0; k < blastCount; k++) {
      const o = k * 4;
      const ox = px - blasts[o]!;
      const oy = py - blasts[o + 1]!;
      const oz = pz - blasts[o + 2]!;
      const d = Math.hypot(ox, oy, oz);
      if (d <= blasts[o + 3]! + 0.5 && (d < 1e-3 || (ox * dx + oy * dy + oz * dz) / d > 0.8)) {
        originScratch[0] = blasts[o]!;
        originScratch[1] = blasts[o + 1]!;
        originScratch[2] = blasts[o + 2]!;
        return true;
      }
    }
    const si = entityIndex(shooter);
    if (shooter !== NULL_ENTITY && shooter !== target && si < v.count && v.alive[si] === 1) {
      originScratch[0] = v.position[si * 3]!;
      originScratch[1] = v.position[si * 3 + 1]! + 1.2;
      originScratch[2] = v.position[si * 3 + 2]!;
      return true;
    }
    if (dx * dx + dz * dz < 1e-4) return false;
    originScratch[0] = px - dx * 4;
    originScratch[1] = py - dy * 4;
    originScratch[2] = pz - dz * 4;
    return true;
  }
  /** Um abate: o X, o nome e a sequência na vista de quem matou; a vingança e a sequência zerada na de quem morreu. */
  function feelKills(s: Sim, v: SimView, victim: number, killer: number, head: boolean, assister: number): void {
    const vi = entityIndex(victim);
    for (let k = 0; k < slots.length; k++) {
      const slot = slots[k]!;
      if (slot.controller < 0) continue;
      const mine = s.controllerEntity(slot.controller);
      if (mine === victim) hf.feelDeath(slot.hudFeel, killer, victim);
      else if (mine === killer && vi < v.count) {
        hf.feelKill(slot.hudFeel, timeS, nameOf(v, vi).toUpperCase(), head, victim, !zombiesMode, streakTx);
      } else if (mine === assister && assister !== NULL_ENTITY && !zombiesMode) {
        hf.feelAssist(slot.hudFeel, streakTx); // M13 (Q1a)
      }
    }
  }
  /** A partida acabou: a faixa de cada vista ("VITÓRIA!", "DERROTA", "EMPATE", "Fulano venceu"; no Zombies, a onda). */
  function feelEnded(s: Sim, v: SimView): void {
    hf.feelEnd(matchFeel);
    for (let k = 0; k < slots.length; k++) {
      const f = slots[k]!.hudFeel;
      const c = slots[k]!.controller;
      const watching = k === 0 && aquarium && pilot < 0;
      f.endText = '';
      if (c < 0 || (seatOf(c) < 0 && !watching)) continue;
      const sum = summarizeMatch(matchStats, v, watching ? -1 : entityIndex(s.controllerEntity(c)), solo, juggernaut);
      const wave = v.match.zombieWave;
      const text = watching
        ? aquariumResultTitle(v, sum.winner)
        : zombiesMode
          ? // M12 (fase 2, prints): a mesma escolha do resultado (solo, "Caiu na onda 1").
            t(
              sum.outcome === 'win'
                ? humans === 1
                  ? 'result.zombiesWinSolo'
                  : 'result.zombiesWin'
                : humans === 1
                  ? 'result.zombiesLossSolo'
                  : 'result.zombiesLoss',
              { waves: wave, wave },
            )
          : sum.outcome === 'win'
            ? t('result.win')
            : sum.outcome === 'draw'
              ? t('result.draw')
              : solo && sum.winner >= 0
                ? t('result.ffaWinner', { name: nameOf(v, sum.winner) })
                : t('result.loss');
      f.endText = text.toUpperCase();
      f.endColor = watching
        ? COLORS.texto
        : sum.outcome === 'win'
          ? COLORS.acao
          : sum.outcome === 'loss'
            ? COLORS.perigo
            : COLORS.texto;
    }
  }
  /** O placar do alto: a plaquinha desenhada (o kill feed não passa dela). */
  const sharedBounds = new Float32Array(5);
  const overlayPlace = createOverlayPlace();
  /** M12 (fase 2, revisão): a entrada do quadro (a morte guarda o que estava apertado nela). */
  let frameRaw: Readonly<RawInputState> | null = null;
  /**
   * M12 (fase 2, playtest): na morte, a arma em destaque é exatamente a que vai nascer (a escolhida antes, se o time
   * ainda pode pegar), e ela vai para o quadro.
   */
  function syncPrimary(v: SimView, victim: number, controller: number): void {
    const seat = seatOf(controller);
    const m = mapperOf(controller);
    if (seat < 0 || m === null || sandboxElimination) return;
    picks.died(v, entityIndex(victim), seatNum[seat]!, m, ownerTools !== null);
  }
  /** M14 (E): a tecla de uma ação no aparelho: o nome, ou o botão de face pelo índice do glifo (no Switch, a letra). */
  function actionKey(kind: DeviceKind, action: RemapAction): { key: string; glyph: number } {
    const src = profileBindings(profiles[kind], action)[0];
    if (src === undefined) return { key: '', glyph: -1 };
    const face = src.device === 'padButton' && !src.hold ? FACE_GLYPHS.indexOf(src.button) : -1;
    if (face < 0) return { key: bindingLabel(src), glyph: -1 };
    return platform.id === 'switch' && src.device === 'padButton'
      ? { key: switchFaceLetter(src.button), glyph: -1 }
      : { key: '', glyph: face };
  }
  /**
   * O "R recarrega" do pente vazio: a tecla do dispositivo de cada vista (como a da dica; refeita só quando ele muda;
   * revisão: uma por vista, o sofá mistura aparelhos).
   */
  const reloadKind: (DeviceKind | null)[] = [null, null, null, null];
  const reloadKey = ['', '', '', ''];
  const reloadGlyph = [-1, -1, -1, -1];
  const reloadText = t('tip.reload');
  function reloadLabel(s: number, kind: DeviceKind): void {
    if (kind === reloadKind[s]) return;
    reloadKind[s] = kind;
    const sources = profileBindings(profiles[kind], TIPS.reload.action);
    const src = sources[0];
    reloadKey[s] = src !== undefined ? bindingLabel(src) : '';
    reloadGlyph[s] =
      src !== undefined && src.device === 'padButton' && !src.hold ? FACE_GLYPHS.indexOf(src.button) : -1;
    // M13 (Q2): no Switch, a letra da Nintendo na tecla no lugar da cruz genérica.
    if (reloadGlyph[s]! >= 0 && platform.id === 'switch' && src !== undefined && src.device === 'padButton') {
      reloadKey[s] = switchFaceLetter(src.button);
      reloadGlyph[s] = -1;
    }
  }
  /** Revisão: o indicador de dano olha do bobo da vista (na 3ª pessoa a câmera fica 2,6 m atrás), com o yaw da câmera. */
  const feelCam = { x: 0, z: 0, yaw: 0 };
  const touchArea = hf.createTouchBounds();
  /** Os campos da HUD com peso da vista `s` (o fim do `fillHud`): os tempos, a munição, o toque e a faixa do fim. */
  function fillFeel(s: number, m: HudModel, v: SimView, e: number, held: WeaponDef | null): void {
    const slot = slots[s]!;
    const reduce = reduceFx();
    const id = sim.controllerEntity(slot.controller);
    if (slot.hudFeel.entity !== id) {
      hf.resetHudFeel(slot.hudFeel);
      ag.resetAmmoGain(slot.ammoGain);
      slot.hudFeel.entity = id;
    }
    hf.feelPoints(slot.hudFeel, (zombiesMode || strikeMode) && !m.dead ? v.points[e]! : -1);
    feelCam.x = v.position[e * 3]!;
    feelCam.z = v.position[e * 3 + 2]!;
    feelCam.yaw = slot.desc.camera.yaw;
    hf.fillFeelHud(m, slot.hudFeel, feelCam, reduce);
    ag.fillAmmoGainHud(m, slot.ammoGain, v.weapon[e]!, weaponNames, reduce);
    // A regra que desliga o hitmarker desliga o X de abate também.
    if (!showHitmarker) m.killMarker = 0;
    m.clipSize = held !== null ? held.clipSize : 0;
    // A recarga só com a sim recarregando (revisão: a troca de arma no meio dela zera a da sim e não avisa); por
    // cartucho (a escopeta), o pente que enche; senão, o tempo desde o começo.
    const reloading = !m.dead && held !== null && (v.flags[e]! & ENTITY_FLAG.reloading) !== 0;
    const perRound = held !== null && held.reloadPerRoundS > 0;
    const r0 = e < reloadStart.length ? reloadStart[e]! : -1;
    const dur = e < reloadDur.length ? reloadDur[e]! : 1;
    const reload = hf.reloadProgress(reloading, perRound, m.clip, m.clipSize, r0, dur, timeS);
    m.reload = reload;
    // Morto: o véu só com a câmera de morte e o seletor na tela (não no espectador do Strike, Royale e Zombies).
    const st = slot.death;
    m.deathVeil =
      m.dead && st.t >= 0 && (st.t < DEATH_CAM.turnS + DEATH_CAM.holdS || m.primaryNames.length > 0) ? 1 : 0;
    // "R recarrega" (prints: a sim recarrega sozinha com o pente vazio): pente a ≤ 25% com reserva, parado há 0,6 s sem
    // atirar, uma vez por pente (`reloadPrompt`), sem dobrar com a dica `reload` na tela.
    const seat = seatOf(slot.controller);
    const gun = !m.dead && held !== null && held.clipSize > 0 && held.fire !== WEAPON_FIRE.thrown;
    const empty = hf.reloadPrompt(
      slot.hudFeel,
      gun ? held.code : -1,
      m.clip,
      gun ? held.clipSize : 0,
      m.reserve,
      reloading,
    );
    m.reloadKey = '';
    m.reloadGlyph = -1;
    if (empty && seat >= 0 && !(tipsOfSeat(seat).current === 'reload' && m.tipAlpha > 0.01)) {
      reloadLabel(s, seat === 0 ? device : (extraDevices[seat - 1]?.kind ?? device));
      m.reloadKey = reloadKey[s]!;
      m.reloadGlyph = reloadGlyph[s]!;
      m.reloadText = reloadText;
    }
    // No toque: a munição ao lado da vida, e a tela de morte fora da coluna dos botões (espelha no canhoto).
    if (s === 0 && humans > 0 && device === 'touch') {
      const layout = player.profile.touch ?? DEFAULT_TOUCH_LAYOUT;
      m.touchSide = layout.leftHanded ? HUD_TOUCH_SIDE.leftHanded : HUD_TOUCH_SIDE.rightHanded;
      m.touchReserve = hf.touchBounds(layout, platform.graphics.pixelRatio, touchArea).reserve;
    } else m.touchSide = HUD_TOUCH_SIDE.none;
    // A faixa do fim (a retícula, a munição e as dicas saem com ela).
    m.endBanner = matchFeel.endAge >= 0 && !resultShown ? slot.hudFeel.endText : '';
    m.endBannerColor = slot.hudFeel.endColor;
    if (m.endBanner !== '') gg?.end(m, v, e);
    m.endBannerIn = hf.endBannerIn(matchFeel, reduce);
  }
  /** O time de todos os jogadores locais (o traço do placar), ou -1: FFA, versus do sofá, sem humanos. */
  function ownTeamOfLocals(): number {
    if (ffa || humans <= 0) return -1;
    const v = sim.view();
    let team = -1;
    for (let k = 0; k < seatCtrl.length; k++) {
      const i = entityIndex(sim.controllerEntity(seatCtrl[k]!));
      if (i >= v.count) continue;
      if (team < 0) team = v.team[i]!;
      else if (team !== v.team[i]) return -1;
    }
    return team;
  }
  /**
   * Por cima das vistas, uma vez por quadro: o kill feed (no 1–2P no alto à direita, sem passar da plaquinha do placar
   * nem dos botões de toque; no 3–4P, 2 linhas no cruzamento central), a contagem (a da partida e os 3 s finais do
   * descanso do Zombies), o "VALENDO!" e o aviso central (no 3–4P no cruzamento, menor). Devolve se a contagem ou o
   * "VALENDO!" estão na tela.
   */
  function drawMatchOverlay(
    list: DrawList,
    fonts: UiFonts | null,
    w: number,
    h: number,
    hs: number,
    minText: number,
    lay: HudScreenLayout,
    mv: SimView['match'],
  ): boolean {
    const reduce = reduceFx();
    // O lugar do feed e do aviso (`placeOverlay`): no toque destro, o feed entre os botões de cima e os de baixo.
    const layout = player.profile.touch ?? DEFAULT_TOUCH_LAYOUT;
    const touchOn = humans > 0 && device === 'touch' && !layout.leftHanded;
    const tb = touchOn ? hf.touchBounds(layout, platform.graphics.pixelRatio, touchArea) : null;
    const spareTop = lay.shared.mode === 'spare' ? hudSpareTopBand(lay.shared, sharedHud) : 0;
    const p = placeOverlay(
      overlayPlace,
      fonts,
      killFeed,
      lay,
      sharedBounds,
      spareTop,
      w,
      h,
      minText,
      tb?.top ?? 0,
      tb?.bottom ?? 0,
      strip,
    );
    drawKillFeed(
      list,
      fonts,
      killFeed,
      p.feedX,
      p.feedTop,
      p.feedScale,
      minText,
      // R37: com a pausa aberta, sem o feed (o "Trocar arma" e as Ferramentas do Dono ficam no canto dele).
      paused ? 0 : feedLinesAbovePicker(p, lay.rects, slots, fonts, minText),
      p.feedMaxW,
      reduce,
      p.feedAlign,
    );
    const countdown = mv.phase === 'warmup' && mv.countdownTicks > 0;
    const rest = zombiesMode && mv.zombieRestTicks > 0 && mv.zombieRestTicks <= 3 * sim.hz;
    // M13 (Q2): na contagem da tela dividida, cada vista se apresenta (o símbolo grande e o "P2"), por baixo dela.
    if (countdown && humans > 0 && slots.length >= 2) {
      const alpha = Math.min(1, mv.countdownTicks / sim.hz / 0.4);
      for (let s = 0; s < slots.length; s++) {
        const r = lay.rects[s];
        if (r) drawSeatBadge(list, fonts?.display ?? null, slots[s]!.seat, r, w, h, alpha);
      }
    }
    if (countdown) {
      const n = mv.countdownTicks / sim.hz;
      const line = todayLine;
      drawMatchCountdown(list, fonts, n, line, w, h, minText, nemesisLine, reduce, undefined, objectiveLine, p);
    } else if (rest) {
      drawMatchCountdown(list, fonts, mv.zombieRestTicks / sim.hz, '', w, h, minText, '', reduce, undefined, '', p);
    } else if (matchFeel.goAge >= 0) {
      drawMatchGo(list, fonts, momentTx.go, matchFeel.goAge, w, h, minText, reduce, undefined, p);
    } else if (matchFeel.noticeAge >= 0 && matchFeel.endAge < 0) {
      // 1P: no meio, a 32% da altura; 2P e 4P: à esquerda da plaquinha do cruzamento, menor; 3P: no quadrante livre.
      // M14 (T): com a tira do Gun Game, embaixo dela (o aviso de subir a deixa mais alta); morto, no eixo do renascer.
      const under = strip.foot > 0;
      const deadX = under && slots[0]!.model.dead ? slots[0]!.model.primaryHit.countX : 0;
      const underY = Math.max(p.noticeY - 0.053 * h, strip.foot > 0.35 * h ? 0.6 * h : 0, strip.foot);
      drawCenterNotice(
        list,
        fonts,
        matchFeel.notice,
        matchFeel.noticeAge,
        deadX > 0 ? deadX : p.noticeX,
        under ? underY : p.noticeY,
        // (o eixo é o meio do espaço livre dos botões)
        deadX > 0 ? Math.min(p.noticeMaxW, Math.min(deadX, w - deadX) * 1.9) : p.noticeMaxW,
        p.noticeScale,
        minText,
        p.noticeSmall,
        reduce,
        under ? 0 : p.noticeVAlign,
        p.noticeHAlign,
        p.noticeMinX,
      );
    }
    return countdown || rest || matchFeel.goAge >= 0;
  }
  // M2 (fase 5d): Bobo Training: sem placar nem relógio; a linha dos números, refeita só quando eles mudam.
  const training = recipe.mode === 'training';
  /** M3 (fase 2d): Bobo Zombies: a linha da onda no lugar do placar, refeita só quando a onda ou os números mudam. */
  const zombiesMode = recipe.mode === 'zombies';
  /** M6 (fase 6b): a Horda armada (a horda são os bots do time 1; eles ficam fora do placar). */
  const hordeArmed = zombiesMode && recipe.zombies?.variant === 'armed';
  /** M6 (fase 2): o Gun Game (a escada) e o Infection; nos dois, a arma é do modo (sem o radial da morte). */
  const gunGame = (recipe.weapons?.ladder?.length ?? 0) > 0;
  const infection = recipe.infection !== undefined;
  const fixedLoadout = gunGame || infection;
  /** A figura do infectado (a do bobo-zumbi comum). */
  const infectedFigure = figures.zombieFigureOf(ZOMBIE_TYPE.walker);
  // Refino R1 (#79): quanto o perfil da partida abre a mira andando e no ar (a retícula da HUD segue).
  // M10 (fase 4, revisão): o mesmo perfil da sim (num mapa de gravidade baixa, sem o Arcade).
  const moveProfile = resolveMapMovementProfile(recipe.players, recipe.modifiers ?? [], loaded.simMap.gravity ?? 1);
  const moveSpreadMul = moveProfile.moveSpreadMul ?? 1;
  // M8 (fase 7): no Arcade, correndo a mira abre como no ar (atira correndo).
  const sprintSpread = moveProfile.fireWhileSprinting === true;
  // M3 (fase 6e): a música do Bobo Zombies em 2 camadas (a cena manda nela; o núcleo volta no resultado).
  const zombieMusic = zombiesMode ? createZombieMusic(host.audio.mixer, host.platform.assets, host.log) : null;
  const musicLocals: number[] = [];
  // Refino R2 (#79): o arco da granada (pontos no mundo; um a cada `ARC_EVERY_TICKS` ticks).
  const arcWorld = new Float32Array(MAX_GRENADE_ARC * 3);
  // M3 (fase 7a): o minimapa do quadrante livre (3 jogadores): a planta sai na 1ª vez que o quadrante aparece.
  let minimapPlan: MinimapPlan | null = null;
  const minimapLocals: number[] = [];
  const minimapColors: number[] = [];
  /** M13 (Q2): o símbolo de cada vista no minimapa e as letras dos pontos e sítios. */
  const minimapIcons: number[] = [];
  const minimapLetters: readonly string[] = [...t('hud.pointLetters')];
  const zombieLineKey = new Int32Array(7).fill(-2);
  /** M3 (fase 4d): o anúncio do último drop pego (tipo e até quando, em s de relógio da cena). */
  let dropAnnounce = 0;
  let dropAnnounceUntil = 0;
  const trainingNow: TrainingNumbers = { accuracy: -1, headPct: -1, ttkS: -1, kills: 0 };
  let lastTraining = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
  /**
   * M13 (Q2): os assentos do sofá como a partida termina (quem entrou no meio, quem saiu, o controle de agora e o lado
   * pelo time de agora), para o "De novo" e a volta ao lobby; `null` fora do sofá.
   */
  function couchSeats(): readonly EndSeat[] | null {
    if (!couch || humans === 0) return null;
    const list: SeatAtEnd[] = [];
    for (let k = 0; k < seatCtrl.length; k++) {
      const d = seatDevice(k);
      if (d === null) continue;
      // Revisão: o time do boneco na receita (o lado escolhido), não o de agora (na Infection o time muda; e vale para
      // o assento sem boneco no fim).
      list.push({ device: d, num: seatNum[k]!, padId: seatPadId[k] ?? '', team: recipeTeamOf(seatCtrl[k]!) });
    }
    const p1 = list.find((s) => s.num === 0);
    // O lado só vale onde o sofá escolhe lado (`couchTeams` do `game`): no Jugg o time muda sozinho, fica o de antes.
    const sided = !ffa && !zombiesMode && !juggernaut && recipe.mode !== 'training' && recipe.teams.length >= 2;
    const teams = sided ? recipe.teams.length : 1;
    return endSeats(list, p1?.team ?? 0, teams, seats);
  }
  /** M2 (fase 5e): os números do treino para o Testar (a precisão é a dos bots que não são Alvo). */
  function trainingReport(): TrainingReport | null {
    if (!training) return null;
    const v = sim.view();
    const h = humans > 0 ? entityIndex(sim.controllerEntity(me)) : -1;
    trainingNumbers(matchStats, v, h, sim.hz, trainingNow);
    let shots = 0;
    let hits = 0;
    for (const slot of expandRecipe(recipe, humans)) {
      if (slot.bot === null || resolveBot(recipe, slot.bot).personality.preset === 'dummy') continue;
      const e = entityIndex(sim.controllerEntity(slot.controller));
      if (e < 0 || e >= matchStats.capacity) continue;
      shots += matchStats.shots[e]!;
      hits += Math.min(matchStats.hits[e]!, matchStats.shots[e]!);
    }
    return {
      botAccuracy: shots > 0 ? Math.round((hits * 100) / shots) : -1,
      // M13 (Q1a, revisão): depois do "Zerar números", os abates e as mortes contam desde ali (como a precisão).
      kills: h >= 0 ? Math.max(0, v.kills[h]! - trainingKillsBase) : 0,
      deaths: h >= 0 ? Math.max(0, v.deaths[h]! - trainingDeathsBase) : 0,
      ttkS: trainingNow.ttkS,
    };
  }
  /** M2 (fase 5e): o Nêmesis do resultado (índice da entidade; -1 = nenhum) e o documento do bot dele. */
  let resultNemesis = -1;
  function nemesisBot(): BotDocument | null {
    if (resultNemesis < 0) return null;
    for (const slot of expandRecipe(recipe, humans)) {
      if (slot.bot !== null && entityIndex(sim.controllerEntity(slot.controller)) === resultNemesis) {
        const doc = resolveBot(recipe, slot.bot);
        // M13 (Q4, revisão): a cópia de nome sorteado vai para a Oficina com ele ("Major Toast", não "Chill Bob").
        const rolled = botTags[slot.controller] !== undefined ? names[slot.controller] : undefined;
        return rolled !== undefined ? { ...doc, name: rolled } : doc;
      }
    }
    return null;
  }

  /** M3 (fase 2d): "Onda 3 · 12 zumbis", "Onda 4 em 7 s" ou "Onda 3 · o último!". */
  function refreshZombieLine(): void {
    const mv = sim.view().match;
    const rest = mv.zombieRestTicks >= 0 ? Math.ceil(mv.zombieRestTicks / sim.hz) : -1;
    const last = mv.lastZombie !== NULL_ENTITY ? 1 : 0;
    // M3 (fase 4d): os tempos dos drops e o anúncio do último pego (só refaz a linha quando um número muda).
    const double = Math.ceil(mv.doublePointsTicks / sim.hz);
    const insta = Math.ceil(mv.instaKillTicks / sim.hz);
    const announce = timeS < dropAnnounceUntil ? dropAnnounce : 0;
    // M6 (fase 6a): a vida do gerador do Fortress, em %.
    const fort = sim.view().fortress;
    const genPct = fort !== null ? Math.ceil((fort.hp[0]! / fort.maxHp) * 100) : -1;
    const k = zombieLineKey;
    if (
      k[0] === mv.zombieWave &&
      k[1] === (rest >= 0 ? rest : mv.zombiesLeft) &&
      k[2] === (rest >= 0 ? -1 : last) &&
      k[3] === double &&
      k[4] === insta &&
      k[5] === announce &&
      k[6] === genPct
    )
      return;
    k[0] = mv.zombieWave;
    k[1] = rest >= 0 ? rest : mv.zombiesLeft;
    k[2] = rest >= 0 ? -1 : last;
    k[3] = double;
    k[4] = insta;
    k[5] = announce;
    k[6] = genPct;
    const base =
      rest >= 0
        ? t('hud.zombies.rest', { wave: mv.zombieWave + 1, s: rest })
        : last === 1
          ? t('hud.zombies.last', { wave: mv.zombieWave })
          : hordeArmed
            ? t('hud.horde.wave' as StringKey, { wave: mv.zombieWave, left: mv.zombiesLeft })
            : t('hud.zombies.wave', { wave: mv.zombieWave, left: mv.zombiesLeft });
    const parts = [base];
    if (announce > 0) parts.unshift(t(DROP_TEXT[announce - 1]!));
    if (double > 0) parts.push(t('hud.zombies.double', { s: double }));
    if (insta > 0) parts.push(t('hud.zombies.insta', { s: insta }));
    if (genPct >= 0) parts.push(t('hud.zombies.generator' as StringKey, { pct: genPct }));
    sharedHud.trainingLine = parts.join(' · ');
  }

  /** M7 (fase 0): a chave da linha da rodada (refeita só quando a rodada, a fase ou os segundos mudam). */
  const roundLineKey = new Int32Array(4).fill(-2);
  /** M7 (fase 0): "Rodada 2 de 4 · 2:31", "Rodada 2 de 4 · começa em 3" ou o resultado da rodada. */
  function refreshRoundLine(): void {
    const rv = sim.view().rounds;
    if (rv === null) return;
    const d = rv.data;
    const round = d[ROUND.round]!;
    const phase = d[ROUND.phase]!;
    const secs = Math.ceil(d[ROUND.ticks]! / sim.hz);
    const k = roundLineKey;
    if (k[0] === round && k[1] === phase && k[2] === secs && k[3] === d[ROUND.winner]) return;
    k[0] = round;
    k[1] = phase;
    k[2] = secs;
    k[3] = d[ROUND.winner]!;
    if (round === 0) {
      sharedHud.trainingLine = '';
      return;
    }
    const total = rv.totalRounds;
    if (phase === ROUND_PHASE.buy) {
      sharedHud.trainingLine = t('hud.round.start' as StringKey, { round, total, s: secs });
    } else if (phase === ROUND_PHASE.live) {
      const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      sharedHud.trainingLine = t('hud.round.live' as StringKey, { round, total, time: clock });
    } else {
      const juggWon = d[ROUND.winner] === 1;
      sharedHud.trainingLine = t((juggWon ? 'hud.round.juggHeld' : 'hud.round.juggDown') as StringKey);
    }
  }

  /** M7 (fase 4): no BoboStrike, o relógio da rodada (o da bomba plantada) e o estado embaixo do placar. */
  const strikeLineKey = new Int32Array(4).fill(-2);
  function refreshStrikeLine(): void {
    const v = sim.view();
    const rv = v.rounds!;
    const d = rv.data;
    const phase = d[ROUND.phase]!;
    sharedHud.trainingLine = '';
    sharedHud.timeLeftS = phase === ROUND_PHASE.over || d[ROUND.round] === 0 ? -1 : d[ROUND.ticks]! / sim.hz;
    const bomb = v.strike !== null ? v.strike.data[STRIKE_DATA.bomb]! : -1;
    const site = v.strike !== null ? v.strike.data[STRIKE_DATA.site]! : -1;
    const k = strikeLineKey;
    if (k[0] === d[ROUND.round] && k[1] === phase && k[2] === bomb && k[3] === d[ROUND.winner]) return;
    k[0] = d[ROUND.round]!;
    k[1] = phase;
    k[2] = bomb;
    k[3] = d[ROUND.winner]!;
    const round = d[ROUND.round]!;
    const atk = d[ROUND.swapped] === 1 ? 1 : 0;
    // M13 (Q1a): "Rodada 3 de 12 · Você ataca" (o papel pelo time do jogador 1; sem jogador, a linha de antes).
    const role = startTeam < 0 ? '' : t((startTeam === atk ? 'hud.strike.roleAtk' : 'hud.strike.roleDef') as StringKey);
    const total = rv.totalRounds;
    let line: string;
    if (round === 0) line = '';
    else if (phase === ROUND_PHASE.buy) {
      line =
        role !== ''
          ? t('hud.strike.lineBuy' as StringKey, { round, total, role })
          : t('hud.strike.buy' as StringKey, { round });
    } else if (phase === ROUND_PHASE.over) {
      line = t((d[ROUND.winner] === atk ? 'hud.strike.atkWon' : 'hud.strike.defWon') as StringKey);
      if (rv.swapAfter > 0 && round === rv.swapAfter) line += ` · ${t('hud.strike.half' as StringKey)}`;
    } else if (bomb === BOMB.planted) {
      line = t('hud.strike.planted' as StringKey, { site: String.fromCharCode(65 + Math.max(0, site)) });
    } else if (role !== '') line = t('hud.strike.lineLive' as StringKey, { round, total, role });
    else line = t('hud.strike.live' as StringKey, { round });
    sharedHud.modsLine = line.toUpperCase();
    sharedHud.modsWarn = bomb === BOMB.planted && phase === ROUND_PHASE.live;
  }

  function refreshTrainingLine(): void {
    const h = humans > 0 ? entityIndex(sim.controllerEntity(me)) : -1;
    trainingNumbers(matchStats, sim.view(), h, sim.hz, trainingNow);
    // M13 (Q1a): depois do "Zerar números", os abates contam a partir dali.
    trainingNow.kills = Math.max(0, trainingNow.kills - trainingKillsBase);
    const n = trainingNow;
    const prev = lastTraining;
    if (prev[0] === n.accuracy && prev[1] === n.headPct && prev[2] === n.ttkS && prev[3] === n.kills) return;
    lastTraining = [n.accuracy, n.headPct, n.ttkS, n.kills];
    const none = t('result.noAccuracy');
    sharedHud.trainingLine = t('training.line', {
      accuracy: n.accuracy >= 0 ? t('settings.percent', { n: n.accuracy }) : none,
      ttk: n.ttkS >= 0 ? t('lab.seconds', { n: Math.round(n.ttkS * 10) / 10 }) : none,
      head: n.headPct >= 0 ? t('settings.percent', { n: n.headPct }) : none,
      kills: n.kills,
    });
  }
  let layout: HudScreenLayout | null = null;
  /** Entradas do último `layoutHudScreen` (comparadas número a número: nada de chave em string por frame). */
  const layoutKey = new Float64Array(7).fill(-1);
  let layoutVertical = false;
  let layoutHudScale = 1;

  /** M13 (Q2): `let`: quem entra ou sai do sofá no meio muda o perfil das vistas (`refitViewProfile`). */
  let far = Math.min(
    recipe.match?.viewDistanceM ?? MATCH_DEFAULTS.viewDistanceM,
    bench ? 140 : profile.maxViewDistanceM,
  );
  let viewProfileId = profile.id;
  /**
   * M13 (Q2): o perfil do número de vistas de agora: quem entra ou sai no meio muda a visão e o teto de detritos (o
   * Switch com 3 vistas não desenha a distância de 1). A receita (os bots) fica como está: a sim não muda no meio.
   */
  function refitViewProfile(): void {
    if (bench || request.online || request.kind !== 'play') return;
    const next = profileFor(platform.features.profileHint, Math.max(1, slots.length), null);
    if (next.id === viewProfileId) return;
    viewProfileId = next.id;
    far = Math.min(recipe.match?.viewDistanceM ?? MATCH_DEFAULTS.viewDistanceM, next.maxViewDistanceM);
    env.viewDistanceM = far;
    panel.viewDistanceM = far;
    renderer.setDebrisBudget(qualityKnobs(next, effectiveQuality(host.settings.current.video, next.family)).maxDebris);
    host.log(`[partida] sofá: ${slots.length} vistas, perfil ${next.id} (visão ${far} m)`);
  }
  // M2 (fase 4f): o campo de visão dos Ajustes (0 = o padrão da plataforma) e o tremor reduzido.
  const fovFromSettings = (): number => host.settings.current.video.fovDeg || defaultFovFor(platform.features);
  let fovDeg = fovFromSettings();
  // M12 (fase 1): "Reduzir efeitos" é o ajuste ou o `reducedMotion` da plataforma: sem tremor, balanço, FOV de
  // velocidade nem mergulho de pouso, e as molas da arma pela metade.
  // M13 (Q4): o ajuste já traz o do sistema (no carregamento, `withSystemReducedMotion`); o jogador pode desligar.
  const reducedFromSettings = (): boolean => host.settings.current.accessibility.reduceShake;
  const shakeFromSettings = (): number => (reducedFromSettings() ? REDUCED_SHAKE : 1);
  let shakeMul = shakeFromSettings();
  let reducedFx = reducedFromSettings();
  // M2 (fase 6b): 1ª ou 3ª pessoa e o ombro, dos Ajustes; a regra "Câmera permitida" da partida pode forçar a 1ª.
  const thirdAllowed = (recipe.players?.camera ?? 'any') === 'any';
  const thirdFromSettings = (): boolean => thirdAllowed && host.settings.current.video.view === 'third';
  const sideFromSettings = (): number => (host.settings.current.video.shoulder === 'left' ? -1 : 1);
  let thirdPerson = thirdFromSettings();
  let shoulderSide = sideFromSettings();
  const thirdAim = new Float64Array(2);
  // M2 (fase 6e): o fantasma dos dedos nas 2 primeiras partidas no celular, até o jogador andar e mirar (ou 10 s).
  const GHOST = { matches: 2, maxS: 10, fadeS: 0.4, moveS: 0.6 } as const;
  let ghostT = 0;
  let ghostMoved = 0;
  let ghostLooked = false;
  let ghostDone = humans === 0 || host.stats.current.totals.matches >= GHOST.matches;
  let ghostAlpha = 0;
  const env = createEnvironment();
  // M3 (fase 7b): o bench do Zombies fica com a luz do mapa (a Base é à noite; M10, fase 5: a Fazenda também).
  env.timeOfDay = bench && bench.scene !== 'zombies' && bench.scene !== 'farm' ? bench.timeOfDay : doc.light.timeOfDay;
  const sun = doc.light.sunDir;
  const sunLen = Math.hypot(sun[0], sun[1], sun[2]) || 1;
  env.sunDirX = sun[0] / sunLen;
  env.sunDirY = sun[1] / sunLen;
  env.sunDirZ = sun[2] / sunLen;
  env.viewDistanceM = far;
  env.wind = profile.family === 'mobile' ? 0 : 1;
  const debugState = createRenderDebug();
  debugState.gpuFinish = bench?.gpuFinish ?? false;
  // Bissecção do bench: sem viewmodel (as outras chaves ficam no frame).
  if (bench && !bench.viewmodel) debugState.hideViewmodel = true;
  renderer.setDebug(debugState);
  // Teto de detritos do perfil da cena (o renderer nasce antes, no boot, com o padrão).
  // M2 (fase 8b): os detritos da qualidade (o bench mede com o teto do perfil, comparável ao M1).
  renderer.setDebrisBudget(
    bench
      ? profile.maxDebris
      : qualityKnobs(profile, effectiveQuality(host.settings.current.video, profile.family)).maxDebris,
  );
  /**
   * M2 (fase 8b): reavaliação da qualidade automática (tecnico.md §17.2 e §17.3). Nos primeiros `QUALITY_PROBE.windowS`
   * de partida depois da contagem, conta os quadros lentos (acima de 1,5× o alvo do perfil, ou do limite de 30 quadros);
   * com mais de 10% lentos, baixa um nível para as próximas partidas. Só com a Automática e fora do Switch (720p fixo).
   */
  const qualityProbe = {
    active:
      request.kind === 'play' &&
      platform.id !== 'switch' &&
      host.settings.current.video.quality === 'auto' &&
      effectiveQuality(host.settings.current.video, profile.family) !== 'low',
    t: 0,
    frames: 0,
    slow: 0,
    slowS: QUALITY_PROBE.slowFactor / Math.min(profile.targetFps, host.settings.current.video.fpsCap),
  };
  function probeQuality(dt: number): void {
    if (!qualityProbe.active || sim.view().match.phase !== 'playing') return;
    qualityProbe.t += dt;
    qualityProbe.frames++;
    if (dt > qualityProbe.slowS) qualityProbe.slow++;
    if (qualityProbe.t < QUALITY_PROBE.windowS) return;
    qualityProbe.active = false;
    const doc = host.settings.current;
    const from = effectiveQuality(doc.video, profile.family);
    const counts = `${qualityProbe.slow}/${qualityProbe.frames} quadros lentos`;
    if (doc.video.quality !== 'auto' || !shouldLowerQuality(qualityProbe.frames, qualityProbe.slow)) {
      host.log(`[partida] qualidade ${from} aguenta (${counts})`);
      return;
    }
    const to = lowerQuality(from);
    host.settings.save({ ...doc, video: { ...doc.video, autoQuality: to } });
    host.log(`[partida] qualidade automática: ${from} → ${to} (${counts})`);
  }

  const actors: ActorBuffer = createActorBuffer(192);
  const fx = createFxQueue(512);
  const deathScratch: { -readonly [K in keyof FxDeath]: FxDeath[K] } = {
    victim: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    dirX: 0,
    dirY: 0,
    dirZ: 0,
    force: 0,
    bodyPart: 0,
    skin: 0,
    scale: 1,
    kind: 0,
    figure: NO_FIGURE,
    headshot: false,
    ownerSlot: -1,
  };
  const lightScratch = new Float32Array(3);
  // M12 (fase 5): o clarão das vistas (a explosão segura; o teto do "Reduzir efeitos") e o pó do deslize.
  const viewFlashes = createViewFlashes();
  const slideDust = createSlideDust();

  // --- manequins do mapa: gabarito, skin, postura, arma e luz resolvidos no loading e no gancho dos prints (nada por
  // frame, regra 11). Os de print só aparecem com a câmera do print deles; bench e partida desenham só a vitrine
  // (verificação do M1: a pista de leitura tapava a si mesma e somava 9 atores à carga do bench).
  const mannequins = doc.markers.mannequins;
  const mqCount = mannequins.length;
  const mqGroup = new Uint8Array(mqCount);
  const mqFigure = new Uint8Array(mqCount).fill(NO_FIGURE);
  const mqSkin = new Uint16Array(mqCount);
  const mqTeam = new Uint8Array(mqCount).fill(255);
  const mqWeapon = new Uint8Array(mqCount).fill(NO_MODEL);
  /** Bits da sim da pose (agachado, ADS, deslizando) e a empunhadura: a postura sai de `figurePostureOf`. */
  const mqFlags = new Uint32Array(mqCount);
  const mqGrip = new Uint8Array(mqCount);
  const mqPosture = new Uint8Array(mqCount);
  const mqPose = new Uint8Array(mqCount);
  const mqZombie = new Uint8Array(mqCount);
  const mqPitch = new Float32Array(mqCount);
  /** Expressão pedida pelo gancho (−1 = a da câmera ou neutra) e giro somado ao yaw do mapa (rad). */
  const mqExpression = new Int8Array(mqCount).fill(-1);
  const mqTurn = new Float32Array(mqCount);
  /** n − 1 dos `linha:n` (−1 fora da fila): o visual n da fila e a expressão n − 1 da câmera de expressões. */
  const mqLine = new Int8Array(mqCount).fill(-1);
  const mqLight = new Float32Array(mqCount * 3);
  const mannequinByName = new Map<string, number>();
  const printsLoading = bench?.prints ?? false;
  let vitrineMannequins = 0;

  interface MannequinLook {
    readonly id: string;
    readonly look: FigureLook;
    readonly zombie: boolean;
  }

  /** Ajuste do gancho válido: pose, arma e time conhecidos e números finitos (um NaN no giro some com o manequim). */
  function validOverride(o: MannequinOverride): boolean {
    if (o.pose !== undefined && o.pose !== 'stand' && o.pose !== 'crouch' && o.pose !== 'aim' && o.pose !== 'slide')
      return false;
    if (o.weapon !== undefined && o.weapon !== '' && !modelIndex.has(o.weapon)) return false;
    const teams = Math.max(2, figures.teamColors.length);
    if (o.team !== undefined && (!Number.isInteger(o.team) || o.team < -1 || o.team >= teams)) return false;
    if (o.expression !== undefined && (!Number.isInteger(o.expression) || o.expression < 0 || o.expression > 7))
      return false;
    for (const x of [o.pitch, o.turnDeg, o.hairStyle, o.headwear])
      if (x !== undefined && !Number.isFinite(x)) return false;
    return true;
  }

  /** Look do manequim: o do gancho, o da fila (com o pedido de prints) ou o do mapa; `null` = id desconhecido. */
  function mannequinLook(m: number, o: MannequinOverride | null): MannequinLook | null {
    const q = mannequins[m]!;
    // M2 (fase 6c): o look inteiro (o Meu Bobo sendo editado), com o id que veio junto.
    if (o?.lookData) return { id: o.look ?? WARDROBE.lookId, look: normalizeFigureLook(o.lookData), zombie: false };
    let id: string;
    if (o?.look !== undefined) id = bareLookId(o.look);
    else if (q.zombie) id = FIGURE_ZOMBIE_LOOK;
    else if (printsLoading && mqLine[m]! >= 0) id = FIGURE_BOT_ROTATION[mqLine[m]!] ?? bareLookId(q.look);
    else id = bareLookId(q.look);
    let look = figureLookById(id);
    if (!look) return null;
    if (o && (o.hairStyle !== undefined || o.headwear !== undefined)) {
      const base = look;
      look = normalizeFigureLook({
        ...look,
        ...(o.hairStyle !== undefined ? { hairStyle: o.hairStyle } : {}),
        ...(o.headwear !== undefined ? { headwear: o.headwear } : {}),
      });
      // Igual ao look de base (o boné do mecânico já é o 4): fica o id dele, sem gastar skin sob demanda.
      if (look.hairStyle === base.hairStyle && look.headwear === base.headwear) look = base;
      else id = `${id}~h${look.hairStyle}~c${look.headwear}`;
    }
    return { id, look, zombie: q.zombie || look.zombie !== null };
  }

  /** Aplica o manequim m (o mapa com o ajuste `o` por cima). `false` = look desconhecido (nada muda). */
  function applyMannequin(m: number, o: MannequinOverride | null): boolean {
    const q = mannequins[m]!;
    const r = mannequinLook(m, o);
    if (!r) return false;
    const team = r.zombie ? -1 : (o?.team ?? q.team);
    const slot = figures.resolve(r.id, r.look, team);
    mqFigure[m] = slot ? slot.figure : NO_FIGURE;
    mqSkin[m] = slot ? slot.skin : 0;
    mqTeam[m] = !r.zombie && team >= 0 && team < 255 ? team : 255;
    mqZombie[m] = r.zombie ? 1 : 0;
    const pose = o?.pose ?? q.pose;
    mqFlags[m] =
      pose === 'crouch'
        ? ENTITY_FLAG.crouching
        : pose === 'aim'
          ? ENTITY_FLAG.ads
          : pose === 'slide'
            ? ENTITY_FLAG.sliding | ENTITY_FLAG.crouching
            : 0;
    mqPose[m] =
      pose === 'crouch'
        ? ACTOR_POSE.crouch
        : pose === 'aim'
          ? ACTOR_POSE.ads
          : pose === 'slide'
            ? ACTOR_POSE.sliding | ACTOR_POSE.crouch
            : 0;
    const weapon = r.zombie ? '' : (o?.weapon ?? q.weapon);
    mqWeapon[m] = weapon ? (modelIndex.get(weapon) ?? NO_MODEL) : NO_MODEL;
    mqGrip[m] = mqWeapon[m] === NO_MODEL ? FIGURE_GRIP.none : gripOfWeaponModel(weapon);
    mqPosture[m] = figurePostureOf(
      mqFlags[m]!,
      mqGrip[m]! as FigureGrip,
      r.zombie ? ENTITY_KIND.zombie : ENTITY_KIND.bobo,
    );
    mqPitch[m] = clamp(o?.pitch ?? 0, MANNEQUIN_PITCH_MIN, MANNEQUIN_PITCH_MAX);
    mqExpression[m] = o?.expression !== undefined ? clamp(Math.round(o.expression), 0, 7) : -1;
    mqTurn[m] = ((o?.turnDeg ?? 0) * Math.PI) / 180;
    return true;
  }

  for (let m = 0; m < mqCount; m++) {
    const q = mannequins[m]!;
    const group = mannequinGroup(q.name);
    mqGroup[m] = group;
    if (group === MANNEQUIN_GROUP.always) vitrineMannequins++;
    mannequinByName.set(q.name, m);
    const line = /^linha:(\d+)$/.exec(q.name);
    if (line) mqLine[m] = Math.max(-1, Math.min(127, Number(line[1]) - 1));
    // Look fora dos presets no mapa: o recruta (o mapc já recusa; aqui só não quebra).
    if (!applyMannequin(m, null)) applyMannequin(m, { name: q.name, look: 'recruit' });
    sampleLightGrid(loaded.lightGrid, q.x, q.y + ACTOR_LIGHT_Y, q.z, mqLight, m * 3);
  }
  /** Qual grupo de manequins de print a câmera nomeada atual mostra (`MANNEQUIN_GROUP`; `always` = só a vitrine). */
  let printFocus: number = MANNEQUIN_GROUP.always;
  /** Giro e expressões que a câmera da fila dá aos `linha:*` (o jogo gira os bonecos; as 4 câmeras são a mesma). */
  let lineTurn = 0;
  let lineExpressions = false;

  // --- clipe do gancho dos prints (`setFigureClip`): um manequim posado pelo motor com dt fixo ---
  let clipRun: FigureClipRun | null = null;
  let clipMannequin = -1;
  let clipEntity = 0;
  /** Relógio somado ao do ambiente: cada passo do clipe anda `dtS` no render, com a cena congelada. */
  let clipClock = 0;
  let clipSerial = 0;
  const clipKeysUsed = new Set<number>();

  // --- câmeras nomeadas e rotas (prints, bench) ---
  const cameraByName = new Map<string, MapCamera>();
  for (const c of doc.markers.cameras) cameraByName.set(c.name, c);
  const routeByName = new Map<string, MapCameraRoute>();
  for (const r of doc.markers.routes) routeByName.set(r.name, r);
  const cameraNames: readonly string[] = [...cameraByName.keys(), ...routeByName.keys()];
  let overrideCamera: MapCamera | null = null;
  let overrideRoute: MapCameraRoute | null = null;
  let routeTime = 0;
  const pose: CameraPose = createCameraPose();
  if (bench?.route) {
    const r = routeByName.get(bench.route);
    if (r) overrideRoute = r;
    else warnings.push(`rota desconhecida: ${bench.route}`);
  } else if (bench?.scene === 'vitrine') {
    overrideCamera = cameraByName.get('print:dia') ?? null;
  }

  // --- M2 (fase 6c): o Meu Bobo (o editor; o bobo é o manequim do meio do Ringue) ---
  const wardrobeMq = request.kind === 'wardrobe' ? (mannequinByName.get(WARDROBE.mannequin) ?? -1) : -1;
  let wardrobe: Wardrobe | null = null;
  // M12 (fase 5): o nascer do Meu Bobo a cada troca de peça.
  const wardrobePuppet = createWardrobePuppet();
  if (wardrobeMq >= 0) {
    wardrobe = createWardrobe({
      bobo: host.bobo,
      seed: request.seed,
      log: (line) => host.log(line),
      apply(look, team) {
        figures.restyle(WARDROBE.lookId, look);
        const turn = mqTurn[wardrobeMq]!;
        // Sem arma na mão: a roupa aparece inteira.
        applyMannequin(wardrobeMq, {
          name: WARDROBE.mannequin,
          look: WARDROBE.lookId,
          lookData: look,
          team,
          weapon: '',
        });
        mqTurn[wardrobeMq] = turn;
        if (figures.takeTemplatesChanged()) renderer.setFigures(figures.templates, figures.table);
        wardrobePuppet.restart();
      },
      turn(deg) {
        mqTurn[wardrobeMq] = (deg * Math.PI) / 180;
      },
    });
    // M13 (Q3a): a câmera do editor (a do corpo ou a da cabeça, com o bobo à esquerda do painel), refeita a cada quadro.
    overrideCamera = wardrobe.camera;
  }

  // --- M14 (E): o Arsenal (a arma no ar do Ringue, girando) ---
  const arsenal =
    request.arsenal?.({
      weapons: weaponSheets(weaponNames, weaponCategories),
      modelOf: (code) => weaponModel[code] ?? NO_MODEL,
      models: loaded.modelDocs,
      noModel: NO_MODEL,
      memory: createLoadoutMemory(platform.storage),
      ...(request.weapon !== undefined ? { weapon: request.weapon } : {}),
      reduced: () => reduceFx() || platform.features.reducedMotion,
    }) ?? null;
  if (arsenal !== null) {
    overrideCamera = arsenal.camera;
    Object.assign(env, arsenal.env);
  }

  // --- eventos da sim → VFX, HUD e estado cosmético ---
  let timeS = 0;
  // M5 (fase 5d): os pings dos humanos (x, y, z, o time e quem mandou) e os balões de emote (quem, o texto e até quando).
  const humanPings = new Float64Array(MAX_HUMAN_PINGS * 3);
  const humanPingTeam = new Int8Array(MAX_HUMAN_PINGS);
  const humanPingBy = new Float64Array(MAX_HUMAN_PINGS);
  const humanPingUntil = new Float64Array(MAX_HUMAN_PINGS);
  let humanPingNext = 0;
  const emoteBy = new Float64Array(MAX_EMOTE_BUBBLES).fill(-1);
  const emoteKind = new Uint8Array(MAX_EMOTE_BUBBLES);
  const emoteUntil = new Float64Array(MAX_EMOTE_BUBBLES);
  // M8 (fase 6): as ordens (o nome muda no Zombies e no Royale em grupo, onde o "Me cobre" levanta quem mandou) e os
  // balões delas depois dos 4 emotes (os tipos 5 a 8 do aviso da sim).
  const reviveOrders = zombiesMode || (royaleMode && (recipe.royale?.squad ?? 'solo') !== 'solo');
  const orderName = (o: number): string => t((o === 4 && reviveOrders ? 'order.4.revive' : `order.${o}`) as StringKey);
  const ORDER_BALLOON_KIND = 5;
  const emoteTexts = [
    ...[1, 2, 3, 4].map((k) => t(`emote.${k}` as StringKey)),
    ...[1, 2, 3, 4].map((o) => t('order.balloon', { order: orderName(o) })),
  ];
  /** Um sinal da sim: o ping vai para a lista do time; o emote troca o balão de quem mandou (ou ocupa um vago). */
  function onSignal(v: SimView, by: number, kind: number, x: number, y: number, z: number): void {
    const i = entityIndex(by);
    if (i >= v.count) return;
    if (kind === 0) {
      const k = humanPingNext;
      humanPingNext = (humanPingNext + 1) % MAX_HUMAN_PINGS;
      humanPings[k * 3] = x;
      humanPings[k * 3 + 1] = y;
      humanPings[k * 3 + 2] = z;
      humanPingTeam[k] = v.team[i]!;
      humanPingBy[k] = by;
      humanPingUntil[k] = timeS + PING_SHOW_S;
      return;
    }
    let slot = -1;
    for (let b = 0; b < MAX_EMOTE_BUBBLES; b++) {
      if (emoteBy[b] === by) slot = b;
      else if (slot < 0 && emoteUntil[b]! <= timeS) slot = b;
    }
    if (slot < 0) return;
    emoteBy[slot] = by;
    emoteKind[slot] = kind;
    emoteUntil[slot] = timeS + EMOTE_SHOW_S;
  }
  /**
   * Gabarito e skin do boneco da entidade i: zumbi; o jogador 1 com o Meu Bobo (fase 6c); senão o look da rotação
   * pelo controlador no time dele (sem time no FFA). Tabelas prontas do loading: sem alocação.
   */
  function resolveEntityFigure(v: SimView, i: number): void {
    figureTeam[i] = v.team[i]!;
    // M6 (fase 2): o infectado tem a cara do bobo-zumbi.
    if (infection && v.kind[i] === ENTITY_KIND.bobo && v.team[i] === 1) {
      figureOf[i] = figures.zombieFigureOf(ZOMBIE_TYPE.walker);
      skinLayer[i] = figures.zombieSkinOf(ZOMBIE_TYPE.walker);
      return;
    }
    if (v.kind[i] === ENTITY_KIND.zombie) {
      // M3 (fase 5b): a skin do tipo (o zumbi do pool troca de tipo a cada vez que entra; o `spawn` resolve de novo).
      const type = v.zombieType[i]!;
      figureOf[i] = figures.zombieFigureOf(type);
      skinLayer[i] = figures.zombieSkinOf(type);
      return;
    }
    const team = ffa || royaleMode || v.team[i] === NO_TEAM ? -1 : v.team[i]!;
    // M2 (fase 6c): o jogador 1 veste o Meu Bobo.
    if (humans > 0 && !aquarium && v.controller[i] === me) {
      // M6 (fase 3): o Meu Bobo só existe no time 0; o P1 que vira o Jugg continua com ele.
      figureOf[i] = figures.playerFigure(juggernaut ? 0 : team);
      skinLayer[i] = figures.playerSkin(juggernaut ? 0 : team);
      return;
    }
    const c = Math.max(0, v.controller[i]!);
    const p = c < botLook.length ? botLook[c]! : c % figures.botLooks;
    figureOf[i] = figures.botFigure(p, team);
    skinLayer[i] = figures.botSkin(p, team);
  }
  function ensureCapacity(capacity: number): void {
    if (flash.length >= capacity) return;
    flash = new Float32Array(capacity);
    recoil = new Float32Array(capacity);
    firing = new Float32Array(capacity);
    spawnT = new Float32Array(capacity).fill(-10);
    reloadStart = new Float32Array(capacity).fill(-1);
    reloadDur = new Float32Array(capacity).fill(1);
    walkPhase = new Float32Array(capacity);
    skinLayer = new Uint16Array(capacity).fill(0xffff);
    figureOf = new Uint8Array(capacity).fill(NO_FIGURE);
    shotAt = new Float32Array(capacity).fill(-1e9);
    hiddenNow = new Uint8Array(capacity);
    figureTeam = new Uint8Array(capacity);
    velPrev = new Float32Array(capacity * 3);
    velCur = new Float32Array(capacity * 3);
    shownScale = new Float32Array(capacity);
    shownMaskScale = new Float32Array(capacity);
  }
  /** M9 (fase 1b): a escala dos modificadores desenhada da entidade `i` (a da sim, se ela ainda não foi desenhada). */
  function drawnScale(v: SimView, i: number): number {
    if (i >= v.count) return 1;
    const k = i < shownScale.length ? shownScale[i]! : 0;
    return k > 0 ? k : chaosScaleOf(v, i);
  }
  /** Vista em 1ª pessoa que segue a entidade (a câmera nomeada da vista 0 não conta); -1 = nenhuma. */
  function viewOfEntity(entity: number): number {
    if (entity === NULL_ENTITY) return -1;
    for (let s = 0; s < slots.length; s++) {
      const c = slots[s]!.controller;
      if (s === 0 && (overrideCamera !== null || overrideRoute !== null)) continue;
      if (slots[s]!.third) continue;
      if (c >= 0 && sim.controllerEntity(c) === entity) return s;
    }
    return -1;
  }

  /**
   * Clarão de tiro na luz ambiente das vistas que veem o evento a até 30 m, proporcional à distância (arte-ux.md §1.8);
   * a vista do atirador recebe o clarão inteiro. Antes era um uniform global: um tiro clareava as 4 vistas. M12 (fase
   * 5): a explosão passa `gain` ~1 e `holdS` ~150 ms; com "Reduzir efeitos", no máximo 3 clarões por segundo por vista.
   */
  function flashViews(x: number, y: number, z: number, owner: number, gain = FLASH_GAIN, holdS = 0): void {
    const reduced = reducedFx;
    for (let s = 0; s < slots.length; s++) {
      const slot = slots[s]!;
      let d = 0;
      if (s !== owner) {
        const c = slot.desc.camera;
        const dx = c.x - x;
        const dy = c.y - y;
        const dz = c.z - z;
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      if (d >= FLASH_RANGE_M) continue;
      slot.flash = viewFlashes.bump(s, slot.flash, gain * (1 - d / FLASH_RANGE_M), holdS, timeS, reduced);
    }
  }

  /** M12 (consertos dos prints): a vista local (0..3) que segue `entity` (viva, morta ou na câmera da morte); −1 = nenhuma. */
  function localViewOf(s: Sim, entity: number): number {
    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const c = slots[sIdx]!.controller;
      if (c >= 0 && s.controllerEntity(c) === entity) return sIdx;
    }
    return -1;
  }

  const onEvents = (events: readonly SimEvent[], s: Sim): void => {
    const v = s.view();
    ensureCapacity(v.capacity);
    // Velocidade: a janela anda a cada TICK (anterior ← atual ← sim), como a posição da sim. Com 2 ticks num frame
    // (Switch a 30 fps) o anterior é o tick T−1, e não o do frame passado.
    for (let i = 0; i < v.count; i++) {
      if (v.alive[i] !== 1) continue;
      const o = i * 3;
      for (let c = 0; c < 3; c++) {
        velPrev[o + c] = velCur[o + c]!;
        velCur[o + c] = v.velocity[o + c]!;
      }
    }
    const human = humans > 0 ? s.controllerEntity(me) : NULL_ENTITY;
    if (matchStats.capacity < v.capacity) matchStats = createMatchStats(v.capacity);
    if (endPending && v.match.phase === 'ended') {
      endPending = false;
      feelEnded(s, v);
    }
    blastCount = 0;
    for (let k = 0; k < events.length; k++) {
      const ev = events[k]!;
      matchSound.event(ev, v, timeS);
      recordMatchEvent(matchStats, ev, human);
      if (ev.type === 'matchPhase' && ev.phase === 'ended' && endedAt < 0) {
        endedAt = timeS;
        // No online, o evento pode chegar ao amigo antes de a view saber quem venceu (a faixa dizia EMPATE).
        if (v.match.phase === 'ended') feelEnded(s, v);
        else endPending = true;
      }
      // M10 (revisão): os virotes cravados saem quando a partida muda de fase e quando uma porta do Zombies abre (o
      // virote podia estar nela). A rodada nova do BoboStrike e do Jugg Fixo limpa em `fillStuckBolts`.
      if (ev.type === 'matchPhase' || (ev.type === 'door' && ev.action === 'open')) clearStuckBolts();
      switch (ev.type) {
        case 'shot': {
          const i = entityIndex(ev.shooter);
          if (i < recoil.length) {
            recoil[i] = 1;
            firing[i] = FIRING_S;
            shotAt[i] = timeS;
          }
          // Boca do cano aproximada (o render usa a do viewmodel para o dono em 1ª pessoa). M9 (fase 1): no Mini e no
          // gigante, a arma fica na escala do corpo (fase 1b: a desenhada, e o clarão também).
          const size = drawnScale(v, i);
          const yaw = Math.atan2(-ev.dirX, -ev.dirZ);
          const rx = Math.cos(yaw) * size;
          const rz = -Math.sin(yaw) * size;
          const mx = ev.originX + ev.dirX * 0.7 * size + rx * 0.16;
          const my = ev.originY + ev.dirY * 0.7 * size - 0.14 * size;
          const mz = ev.originZ + ev.dirZ * 0.7 * size + rz * 0.16;
          const owner = viewOfEntity(ev.shooter);
          const weapon = modelOf(ev.weapon);
          pushMuzzleFlash(fx, ev.shooter, mx, my, mz, ev.dirX, ev.dirY, ev.dirZ, owner, weapon, size);
          if (ev.distance > 1.5 * size) {
            const d = ev.distance;
            const x1 = ev.originX + ev.dirX * d;
            const y1 = ev.originY + ev.dirY * d;
            const z1 = ev.originZ + ev.dirZ * d;
            pushTracer(fx, mx, my, mz, x1, y1, z1, shotTracerStyle(ev.weapon));
          }
          flashViews(mx, my, mz, owner);
          ejectCasing(v, i, ev.tick, ev.weapon, ev.originX, ev.originY, ev.originZ, ev.dirX, ev.dirZ, owner);
          break;
        }
        case 'ricochet': {
          // M9 (fase 1): o Ricochete: o rastro sai do ponto do quique (fase 1b: no estilo dele, que dá para ver).
          if (ev.distance > 0.5) {
            const d = ev.distance;
            const x1 = ev.x + ev.dirX * d;
            const y1 = ev.y + ev.dirY * d;
            const z1 = ev.z + ev.dirZ * d;
            pushTracer(fx, ev.x, ev.y, ev.z, x1, y1, z1, TRACER_STYLE.ricochet);
          }
          break;
        }
        case 'impact': {
          if (chaosOn(MOD.confetti)) confetti(ev.x, ev.y, ev.z);
          if (ev.prop >= 0) {
            const owner = loaded.world.colliders.owner[ev.prop] ?? -1;
            const prop = owner >= 0 ? (loaded.propRenderIndex[owner] ?? -1) : -1;
            if (prop >= 0) pushPropImpact(fx, ev.x, ev.y, ev.z, ev.normalX, ev.normalY, ev.normalZ, prop, CUBES_BLOCK);
          } else {
            pushBlockImpact(fx, ev.x, ev.y, ev.z, ev.normalX, ev.normalY, ev.normalZ, ev.block, ev.face, CUBES_BLOCK);
          }
          break;
        }
        case 'hit': {
          const i = entityIndex(ev.target);
          if (i < flash.length) flash[i] = 1;
          // `bodyPart` é a `FigurePart` (0..11, o osso da hitbox atingida): o cubinho sai da caixa desse osso.
          // M12 (consertos dos prints): os cubinhos do acerto em quem é uma vista local somem na vista dele (nasciam no olho).
          pushActorImpact(
            fx,
            ev.target,
            ev.x,
            ev.y,
            ev.z,
            ev.dirX,
            ev.dirY,
            ev.dirZ,
            ev.bodyPart,
            CUBES_ACTOR,
            localViewOf(s, ev.target),
          );
          // M6 (fase 4b): a Festa solta confete em cada acerto.
          if (chaosOn(MOD.confetti)) confetti(ev.x, ev.y, ev.z);
          for (let sIdx = 0; sIdx < slots.length; sIdx++) {
            const slot = slots[sIdx]!;
            if (slot.controller < 0) continue;
            const mine = s.controllerEntity(slot.controller);
            // M2 (fase 4e): a regra da partida pode desligar o hitmarker. M12 (fase 2): com peso e cinza sem dano.
            if (mine === ev.shooter && showHitmarker) hf.feelHit(slot.hudFeel, ev.part === 'head', ev.damage <= 0);
            if (mine === ev.target && ev.damage > 0) {
              rumble(sIdx, Math.min(1, ev.damage / 60), 0.35, 120);
              // M12 (fase 2): o indicador guarda a origem no mundo (o centro da explosão ou quem atirou).
              if (damageOrigin(v, ev.shooter, ev.target, ev.x, ev.y, ev.z, ev.dirX, ev.dirY, ev.dirZ))
                hf.feelDamage(
                  slot.hudFeel,
                  originScratch[0]!,
                  originScratch[1]!,
                  originScratch[2]!,
                  ev.damage,
                  slot.model.maxHealth,
                  ev.shooter,
                );
              // M12 (fase 1): o solavanco de quem levou (trauma pequeno e o empurrão para longe do tiro). Sem direção:
              // a queda (no pé; M14: de quem o empurrou, com o nome dele) empurra para baixo; a zona e o sangrar, só o trauma. O ângulo de onde veio
              // o tiro (o contrário da direção), relativo à mira (positivo = à esquerda, como o yaw).
              const hurtAngle = wrapAngle(Math.atan2(ev.dirX, ev.dirZ) - slot.desc.camera.yaw);
              const aimed = ev.dirX * ev.dirX + ev.dirZ * ev.dirZ > 1e-6;
              const fall = !aimed && ev.bodyPart === FIGURE_BONE.footR;
              const push = aimed ? HURT_PUSH.away : fall ? HURT_PUSH.down : HURT_PUSH.none;
              feelHurt(slot.feel, ev.damage, hurtAngle, push, reducedFx);
            }
          }
          break;
        }
        case 'kill': {
          const i = entityIndex(ev.victim);
          if (i >= v.count) break;
          for (let sIdx = 0; sIdx < slots.length; sIdx++) {
            const c = slots[sIdx]!.controller;
            if (c >= 0 && s.controllerEntity(c) === ev.victim) {
              rumble(sIdx, 0.9, 0.6, 320, true);
              // M12 (fase 1): o 2º pulso de um abate pendente não corta a vibração da própria morte.
              if (sIdx < rumbleAgain.length) rumbleAgain[sIdx] = 0;
            }
            // M12 (fase 1): quem abateu sente um pulso duplo (o 2º sai no `updateView`).
            else if (c >= 0 && ev.killer !== ev.victim && s.controllerEntity(c) === ev.killer) {
              rumble(sIdx, 0.5, 0.3, 60, true);
              if (sIdx < rumbleAgain.length) rumbleAgain[sIdx] = timeS + 0.12;
            }
          }
          // M12 (fase 6, revisão): o ADS alternado (o padrão no toque) solta na morte, no renascer e na troca de arma
          // (senão o bobo renasce mirando: a sim não deixa correr e ele anda a 0,75×).
          for (let k = 0; k < seatCtrl.length; k++) {
            const m = mapperOf(seatCtrl[k]!);
            if (m !== null && s.controllerEntity(seatCtrl[k]!) === ev.victim) m.release('ads');
          }
          const o = i * 3;
          const zombie = v.kind[i] === ENTITY_KIND.zombie;
          const d = deathScratch;
          d.victim = ev.victim;
          d.x = v.position[o]!;
          d.y = v.position[o + 1]!;
          d.z = v.position[o + 2]!;
          d.yaw = v.yaw[i]!;
          d.dirX = ev.dirX;
          d.dirY = ev.dirY;
          d.dirZ = ev.dirZ;
          d.force = ev.force;
          // Parte do golpe final como `FigurePart` (0..11): o desmonte solta o grupo desse osso.
          d.bodyPart = ev.bodyPart;
          ensureCapacity(v.capacity);
          if (skinLayer[i] === 0xffff) resolveEntityFigure(v, i);
          d.skin = skinLayer[i]!;
          // M6 (fase 4b): o invisível que morre não tem pose recente para desmontar: só o "poof", no lugar certo.
          d.figure = hiddenNow[i] === 1 ? NO_FIGURE : figureOf[i]!;
          // M9 (fase 1): o tamanho de quem caiu (o Mini e o gigante desmontam do tamanho que tinham).
          d.scale = v.bodyScale[i]! * drawnScale(v, i);
          d.kind = zombie ? ACTOR_KIND.zombie : ACTOR_KIND.bobo;
          // M12 (fase 5): no tiro na cabeça, a cabeça voa com confete.
          d.headshot = ev.headshot;
          // M12 (consertos dos prints): o desmonte de quem é uma vista local some na câmera da morte dele (nascia na lente).
          d.ownerSlot = localViewOf(s, ev.victim);
          pushDeath(fx, d);
          onDeath(s, ev.victim, ev.killer, ev.weapon, ev.headshot);
          feedKill(v, ev.victim, ev.killer, ev.weapon, ev.headshot);
          feelKills(s, v, ev.victim, ev.killer, ev.headshot, ev.assister);
          break;
        }
        case 'signal':
          onSignal(v, ev.entity, ev.kind, ev.x, ev.y, ev.z);
          break;
        case 'move': {
          // M12 (fase 5): o pouso forte levanta pó do chão (`visual-fx.ts`).
          // M14 (C): e o baque do empurrado na parede.
          const strength = ev.move === 'land' ? landDustStrength(ev.speed) : ev.move === 'slam' ? 1 : 0;
          const i = strength > 0 ? entityIndex(ev.entity) : -1;
          if (i >= 0 && i < v.count && hiddenNow[i] !== 1) {
            pushDust(fx, v.position[i * 3]!, v.position[i * 3 + 1]!, v.position[i * 3 + 2]!, strength);
          }
          break;
        }
        case 'point':
          feedPoint(ev.index, ev.team, ev.action === 'captured');
          break;
        case 'ammo':
          // RF (o Royale de faca): a munição do abate, o "+N" na vista de quem matou.
          for (let k = 0; k < slots.length; k++) {
            const slot = slots[k]!;
            if (slot.controller >= 0 && s.controllerEntity(slot.controller) === ev.entity) {
              ag.feelAmmoGain(slot.ammoGain, ev.weapon, ev.amount);
            }
          }
          break;
        case 'spawn': {
          const i = entityIndex(ev.entity);
          ensureCapacity(v.capacity);
          spawnT[i] = timeS;
          resolveEntityFigure(v, i);
          // Velocidade do boneco novo começa do zero (sem herdar a do dono anterior do índice).
          velPrev.fill(0, i * 3, i * 3 + 3);
          velCur.fill(0, i * 3, i * 3 + 3);
          reloadStart[i] = -1;
          for (let k = 0; k < seatCtrl.length; k++) {
            const h = seatCtrl[k]!;
            const m = mapperOf(h);
            if (m === null || ev.entity !== s.controllerEntity(h)) continue;
            m.setAngles(v.yaw[i]!, 0);
            m.setWeapon(v.slot[i]!);
            m.release('ads');
            picks.spawned(v, i, seatNum[k]!);
          }
          for (let sIdx = 0; sIdx < slots.length; sIdx++) {
            const slot = slots[sIdx]!;
            if (slot.death.t >= 0 && slot.death.victim === ev.entity) endDeath(slot.death);
          }
          break;
        }
        case 'weapon': {
          const i = entityIndex(ev.entity);
          if (i >= reloadStart.length) break;
          // A sim pôs uma arma na mão (acabou a granada, a arma do mapa, o loot, a compra): o mapeador do humano passa a
          // pedir o slot dela. M11 (fase 4, revisão): o evento traz o código da arma, não o slot (`switchedSlot`); um
          // 2º laço mandava o código direto ao mapeador e a mão ia para a faca ou a granada.
          // RF (revisão): só a troca FORÇADA (a da sim, `ev.forced`); a pedida o mapeador já sabe, e seguir uma troca
          // velha (o amigo recebe ~RTT depois) puxava a mão de volta e o host repetia, sem fim. O caído (a pistola) não
          // puxa mais o mapeador: levantado, a mão volta sozinha para a arma pedida.
          if (ev.action === 'switch') {
            const slot = switchedSlot(ev.weapon, v.slot[i]!);
            for (let k = 0; k < seatCtrl.length; k++) {
              const h = seatCtrl[k]!;
              const m = mapperOf(h);
              if (m === null || ev.entity !== s.controllerEntity(h)) continue;
              if (ev.forced && m.weapon !== slot) m.setWeapon(slot);
              m.release('ads');
            }
          }
          if (ev.action === 'reloadStart') {
            reloadStart[i] = timeS;
            reloadDur[i] = reloadSeconds(weaponDef(ev.weapon), zombiesMode && (v.perks[i]! & PERK.speedy) !== 0);
          } else if (ev.action === 'reloadEnd') {
            reloadStart[i] = -1;
          }
          break;
        }
        case 'melee': {
          const i = entityIndex(ev.attacker);
          if (i < firing.length) {
            firing[i] = FIRING_S * 3;
            shotAt[i] = timeS;
          }
          // M12 (fase 1): o tranco da faca que acertou, na 1ª pessoa de quem golpeou.
          const sv = ev.target !== NULL_ENTITY ? viewOfEntity(ev.attacker) : -1;
          if (sv >= 0) feelStabHit(slots[sv]!.feel);
          break;
        }
        case 'explosion': {
          // M6 (fase 5): a tinta: a mancha na superfície (sem fogo, sem tremer a tela) e um respingo da cor do time.
          if (isPaintWeapon(ev.weapon)) {
            paintSplat(v, ev.x, ev.y, ev.z, entityIndex(ev.owner), ev.radius);
            break;
          }
          // M3 (fase 5c): a gosma do Chonker é uma chuva de cubinhos verdes (sem fogo); o raio do Desmontador solta
          // faíscas verdes além da explosão.
          if (ev.weapon === WEAPON_GOO || ev.weapon === WEAPON_DESMONTADOR) {
            for (let k = 0; k < GOO_BURSTS.length; k += 4) {
              pushDebris(
                fx,
                ev.x,
                ev.y,
                ev.z,
                GOO_BURSTS[k]!,
                GOO_BURSTS[k + 1]!,
                GOO_BURSTS[k + 2]!,
                ev.weapon === WEAPON_GOO ? GOO_COLORS[k >> 2]! : SPARK_COLORS[k >> 2]!,
                10,
                GOO_BURSTS[k + 3]!,
              );
            }
          }
          if (ev.weapon !== WEAPON_GOO) pushExplosion(fx, ev.x, ev.y, ev.z, ev.radius);
          noteBlast(ev.x, ev.y, ev.z, ev.radius);
          // M12 (fase 5): a explosão clareia de verdade e segura; a gosma do Chonker clareia como um tiro.
          if (ev.weapon === WEAPON_GOO) flashViews(ev.x, ev.y, ev.z, -1);
          else flashViews(ev.x, ev.y, ev.z, -1, VISUAL_FX.explosionFlashGain, VISUAL_FX.explosionFlashHoldS);
          for (let sIdx = 0; sIdx < slots.length; sIdx++) {
            const slot = slots[sIdx]!;
            const c = slot.desc.camera;
            const d = Math.hypot(c.x - ev.x, c.y - ev.y, c.z - ev.z);
            if (d < SHAKE_RANGE_M) {
              feelTrauma(slot.feel, (1 - d / SHAKE_RANGE_M) * shakeMul);
              rumble(sIdx, (1 - d / SHAKE_RANGE_M) * 0.8, 0.5, 220);
            }
          }
          break;
        }
        case 'projectile': {
          // M6 (fase 4b): o foguete e a granada também mostram o invisível (como o último tiro da sim).
          if (ev.action === 'launch') {
            const j = entityIndex(ev.owner);
            if (j < shotAt.length) shotAt[j] = timeS;
          }
          // M6 (fase 5): o marcador de tinta recua e põe o boneco atirando, sem o clarão do foguete.
          if (ev.action === 'launch' && isPaintWeapon(ev.weapon) && ev.weapon !== WEAPON_PAINT_BUCKET) {
            const j = entityIndex(ev.owner);
            if (j < recoil.length) {
              recoil[j] = 1;
              firing[j] = FIRING_S;
            }
            break;
          }
          // M10 (fase 7): o virote cravado fica no bloco alguns segundos (só do render; `fillStuckBolts`).
          // M14 (C): o chiclete que gruda não é virote: segue vivo no pool até estourar.
          if (ev.action === 'stick') {
            if ((weaponDef(ev.weapon)?.stickFuseS ?? 0) > 0) {
              gumStuckTick[ev.index] = ev.tick;
              break;
            }
            stickBolt(ev.x, ev.y, ev.z, ev.vx, ev.vy, ev.vz);
            break;
          }
          // M10 (fase 7): a besta recua e põe o boneco atirando, sem clarão; o lança-granadas, como o foguete.
          if (ev.action === 'launch' && ev.weapon === WEAPON_CODE.crossbow) {
            const j = entityIndex(ev.owner);
            if (j < recoil.length) {
              recoil[j] = 1;
              firing[j] = FIRING_S;
            }
            break;
          }
          // M14: a família do lança-foguetes inteira (os foguetinhos, o chiclete).
          if (ev.action !== 'launch' || weaponFamily(ev.weapon) !== WEAPON_CODE.rocket) break;
          const i = entityIndex(ev.owner);
          if (i < recoil.length) {
            recoil[i] = 1;
            firing[i] = FIRING_S;
          }
          const speed = Math.hypot(ev.vx, ev.vy, ev.vz);
          if (speed > 1e-6) {
            const dx = ev.vx / speed;
            const dy = ev.vy / speed;
            const dz = ev.vz / speed;
            // M9 (fase 1b): a boca do lança-foguetes e o clarão na escala do corpo de quem atirou.
            const size = drawnScale(v, i);
            const mx = ev.x + dx * 0.8 * size;
            const my = ev.y + (dy * 0.8 - 0.1) * size;
            const mz = ev.z + dz * 0.8 * size;
            const owner = viewOfEntity(ev.owner);
            pushMuzzleFlash(fx, ev.owner, mx, my, mz, dx, dy, dz, owner, modelOf(ev.weapon), size);
            flashViews(mx, my, mz, owner);
          }
          break;
        }
        case 'pickup':
          // M13 (C1): a arma que o jogador da vista largou na troca do Royale (a troca de volta não vale no toque).
          if (ev.action === 'drop' && royaleMode) {
            for (let s = 0; s < slots.length; s++) {
              const c = slots[s]!.controller;
              if (c >= 0 && sim.controllerEntity(c) === ev.entity)
                noteDroppedWeapon(droppedWeapon[s]!, ev.index, ev.x, ev.z, timeS);
            }
          }
          // M3 (fase 4d): pegou um drop do Bobo Zombies: o anúncio na linha das ondas por 2,5 s.
          if (ev.action === 'take' && ev.kind >= PICKUP_KIND.maxAmmo && ev.kind <= PICKUP_KIND.carpenter) {
            dropAnnounce = ev.kind;
            dropAnnounceUntil = timeS + 2.5;
          }
          break;
        case 'unstuck':
          // Raro (anti-frustração): pode montar a string aqui.
          log.warn(
            `destravar: bobo ${entityIndex(ev.entity)} preso em (${ev.fromX.toFixed(1)}, ${ev.fromY.toFixed(1)}, ` +
              `${ev.fromZ.toFixed(1)})${ev.respawned ? ' → spawn' : ''}`,
          );
          break;
        case 'owner':
          // M9 (fase 5): a resposta a um comando do dono (só no host): o aviso na tela.
          ownerTools?.onEvent(ev, v);
          break;
        default:
          break;
      }
    }
    gg?.events(events, v, timeS);
    // M6 (fase 3): o Jugg trocou de mãos (ou foi sorteado): o kill feed avisa.
    if (juggernaut) {
      const j = juggIndex(v);
      if (j !== lastJugg) {
        lastJugg = j;
        if (j >= 0) {
          feedJugg(v, j);
          // M12 (fase 2): o Jugg novo também no aviso central ("FULANO VIROU O JUGG").
          const waiting = v.match.phase === 'warmup' && v.match.countdownTicks > 0;
          hf.showNotice(matchFeel, `${nameOf(v, j)} ${juggFeed.is} ${juggFeed.jugg}`.toUpperCase(), waiting);
        }
      }
    }
  };

  // M14 (C): os jogadores do sofá (um bit cada) de quem o jogo tirou o gatilho até o próximo quadro (a volta da pausa, o
  // bobo que o Aquário assumiu): a carga da Kettle some em vez de virar tiro.
  let chargeDrop = 0;
  /** M14 (C): o último quadro do P1 apertava o gatilho (no online, a carga da tela atrasa). */
  let firedLast = false;
  const guardCharge = (seat: number, out: InputFrame, taken: boolean): void => {
    const bit = 1 << seat;
    if (taken || (chargeDrop & bit) !== 0) {
      const v = sim.view();
      const e = entityIndex(sim.controllerEntity(seat === 0 ? me : seatCtrl[seat]!));
      if (e >= 0 && e < v.count) {
        const late = driver.online && seat === 0 && firedLast;
        out.buttons = dropCharge(out.buttons, weaponDef(v.weapon[e]!), v.charge[e]!, late);
      }
      chargeDrop &= ~bit;
    }
    if (seat === 0) firedLast = (out.buttons & BUTTON.fire) !== 0;
  };

  const recipeSlots = expandRecipe(recipe, humans);
  /** M14 (E): as armas do 1º nascer com as últimas escolhas de cada jogador local, se há alguma. */
  const savedWeapons = ((): StartWeapons | null => {
    if (request.online || request.kind !== 'play' || humans === 0) return null;
    const seated = seatCtrl.map((controller, k) => ({
      controller,
      player: seatNum[k]!,
      team: recipeTeamOf(controller),
    }));
    return picks.startWeapons(botPrimaries(recipe, humans, ownerReserve ?? 0), seated);
  })();
  const driver = createSceneDriver(
    {
      recipe,
      map: loaded.simMap,
      humans,
      // M3 (fase 1c): os jogadores 2–4 do sofá ganham um cérebro de reserva (um bot assume quem sai).
      ...(seatCtrl.length > 1 ? { standby: seatCtrl.slice(1) } : {}),
      writeHumanFrame: (slot, out, seq) => {
        const seat = seatOf(slot);
        if (seat !== 0) {
          // Sofá: os jogadores 2..4 só pelo dispositivo de cada um (sem 3ª pessoa, toque nem Destravar).
          if (seat > 0) {
            extras[seat - 1]!.writeFrame(out, seq);
            guardCharge(seat, out, false);
            writeOrder(seat, out);
          }
          return;
        }
        player.writeFrame(out, seq);
        // M9 (fase 5, revisão): no online a sim anda com a pausa aberta: o que se aperta no menu (o clique num item, o
        // confirmar do controle) não chega ao bobo.
        const menuOpen = paused && pausedBy === 0 && driver.online;
        if (menuOpen) {
          out.buttons &= FRAME_HUMAN;
          out.moveX = 0;
          out.moveY = 0;
        }
        if (aqUseLock) {
          if (player.isDown('use')) out.buttons &= ~BUTTON.use;
          else aqUseLock = false;
        }
        // M2 (fase 6b): em 3ª pessoa, o tiro mira o ponto que a câmera mira (do olho).
        if (thirdPersonAim()) {
          out.yaw = yawToU16(thirdAim[0]!);
          out.pitch = pitchToI16(thirdAim[1]!);
        }
        // M2 (fase 6e): no toque, "atirar sozinho" aperta o gatilho com a retícula num inimigo.
        // M14 (C): a de carga solta cheia e com ele na mira (`autoTrigger`).
        if (device === 'touch' && host.settings.current.controls.touch.autoFire && !menuOpen) {
          const v = sim.view();
          const e = entityIndex(sim.controllerEntity(me));
          out.buttons = autoTrigger(out.buttons, weaponDef(v.weapon[e]!), v.charge[e]!, enemyUnderCrosshair());
        }
        // M9 (fase 5): com uma ferramenta do dono armada, o tiro e a mira são dela (o bobo não atira nem mira). Revisão:
        // a mira que cancelou fica fora até soltar (senão o aperto do cancelar vira um ADS).
        if (ownerTools !== null) {
          if (ownerTools.armed !== OWNER_NO_TOOL) out.buttons &= ~(BUTTON.fire | BUTTON.ads);
          else if (ownerAdsLock) out.buttons &= ~BUTTON.ads;
        }
        guardCharge(0, out, menuOpen || (ownerTools !== null && ownerTools.armed !== OWNER_NO_TOOL));
        // M2 (fase 2e): "Destravar" da pausa vira o botão por um tick (a sim age na borda).
        if (unstuckPending) {
          out.buttons |= BUTTON.unstuck;
          unstuckPending = false;
        }
        writeOrder(0, out);
      },
      onEvents,
      ...(bench ? { hz: bench.simHz, zombies: bench.zombies, zombieRamp: false } : {}),
      // M3 (fase 2d): no Bobo Zombies o pool é o teto de zumbis do aparelho (gameplay.md §6.11); no bench do Zombies
      // (fase 7b), o `zombies=` da URL ou o mesmo teto. M5 (fase 6b): no online, o pool que o host escolheu (o menor
      // teto da sala), igual nos dois lados.
      // M6 (fase 6b): na Horda armada a horda são os bots do time 1 (sem pool de zumbis).
      ...(zombiesMode && (!bench || bench.zombies <= 0)
        ? {
            zombies: hordeArmed ? 0 : Math.min(MAX_ZOMBIES, request.online?.zombiePool ?? setup.profile.maxZombies),
          }
        : {}),
      budget: aiBudgetFor(profile),
      now,
      // A MESMA tabela que o render recebeu no `setFigures` (a hitbox e a pose de 3ª pessoa saem dela).
      figureTable: figures.table,
      // Bench: a primária fixa do `weapons=` (fuzil por padrão, comparável ao M1); fora dele, o sorteio dos bots.
      // M14 (E): e as últimas armas de cada jogador local (offline; a sala do Online começa todo mundo igual).
      ...(bench ? { primaries: benchPrimaries(bench.weapons) } : (savedWeapons ?? {})),
      // M2 (fase 2d): a contagem de 3 s só nas partidas de verdade (o bench, a vitrine e os prints começam jogando).
      // M13 (Q1a): o Treino começa sem a contagem 3-2-1 (os alvos não atiram de volta).
      ...(request.kind === 'play' && !training ? { countdownS: MATCH_DEFAULTS.countdownS } : {}),
      // M9 (fase 5): as Ferramentas do Dono (o Sandbox): a reserva vai à sim, à IA e ao log do replay.
      ...(ownerReserve !== null ? { owner: { reserve: ownerReserve } } : {}),
    },
    request.online ?? null,
  );
  const sim = driver.sim;
  // M14 (E): no online, as armas guardadas vão no pedido, que vale a partir do 2º nascer (offline, a sim já nasce com
  // elas). No Treino, não: lá o pedido põe a arma na mão na hora.
  for (let k = 0; k < seatCtrl.length; k++) {
    const m = mapperOf(seatCtrl[k]!);
    if (m !== null && !training) picks.requestSaved(m, seatNum[k]!, recipeTeamOf(seatCtrl[k]!));
    picks.spawned(sim.view(), entityIndex(sim.controllerEntity(seatCtrl[k]!)), seatNum[k]!);
  }
  /**
   * M11 (fase 4): as armas no mapa (a regra ligada e o mapa com pontos; a mesma conta no amigo online): sem o radial
   * da morte (todo mundo nasce sem a primária) e com a dica da troca.
   */
  const mapWeapons = sim.view().mapWeapons !== null;
  {
    const v = sim.view();
    ensureCapacity(v.capacity);
    for (let i = 0; i < v.count; i++) {
      if (v.alive[i] !== 1) continue;
      resolveEntityFigure(v, i);
    }
  }

  // Quem cada vista segue: o humano 0, ou (bench) bots espalhados pelos dois times.
  if (humans > 0) {
    slots[0]!.controller = me;
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(me));
    player.setAngles(v.yaw[e]!, 0);
    player.setWeapon(v.slot[e]!);
    for (let k = 1; k <= extras.length; k++) {
      const c = seatCtrl[k]!;
      slots[k]!.controller = c;
      // M13 (Q2): a cor e o símbolo da vista são os do número do jogador (o P3 com o P2 vago continua P3).
      slots[k]!.seat = seatNum[k]!;
      const eh = entityIndex(sim.controllerEntity(c));
      extras[k - 1]!.setAngles(v.yaw[eh]!, 0);
      extras[k - 1]!.setWeapon(v.slot[eh]!);
    }
  } else {
    const byTeam: number[][] = [[], [], [], []];
    for (const slot of expandRecipe(recipe, 0)) if (slot.bot !== null) byTeam[slot.team]?.push(slot.controller);
    for (let i = 0; i < slots.length; i++) {
      const team = byTeam[i % 2]!.length > Math.floor(i / 2) ? i % 2 : (i + 1) % 2;
      slots[i]!.controller = byTeam[team]![Math.floor(i / 2)] ?? byTeam[0]![i] ?? -1;
    }
  }

  // M14 (E): o Testar do Arsenal: o Treino começa com a arma na mão (a mesma troca na hora do "Trocar arma"). A granada
  // não se pede: ela já está no bolso, e a mão vai para o slot dela.
  if (training && request.weapon !== undefined && weaponSlotOf(request.weapon) >= 0) {
    player.setWeapon(weaponSlotOf(request.weapon));
    player.requestWeapon(weaponSlotOf(request.weapon), request.weapon + 1);
    picks.memory?.used(seatNum[0] ?? 0, request.weapon);
  }

  // --- M7 (fase 9): o Aquário ---
  let aqCam: AquariumCamera = AQUARIUM_CAMERA.follow;
  let aqSpeed = 1;
  const aqMaxSpeed = aquariumMaxSpeed(profile.family);
  /** A lista de jogadores grande (o botão do placar liga e desliga). */
  let aqList = false;
  /** Há quanto tempo (s, do relógio do render) o bobo seguido está morto, e quem o matou (`NULL_ENTITY` = ninguém). */
  let aqDeadS = 0;
  let aqKiller: number = NULL_ENTITY;
  /** O bot assumido (controlador; -1 = assistindo). */
  let pilot = -1;
  /** M7 (fase 9, revisão): o usar que assumiu o bot ainda apertado (o bot não usa nada até ele ser solto). */
  let aqUseLock = false;
  const fly: FlyCamera = { x: 0, y: 0, z: 0 };
  const flyBounds: FlyBounds = (() => {
    const v = sim.view();
    const pa = v.playArea;
    const m = AQUARIUM.flyMarginM;
    return {
      minX: (pa?.minX ?? 0) - m,
      maxX: (pa?.maxX ?? v.world.sizeX / CELLS_PER_METER) + m,
      minY: 0.5,
      maxY: v.world.sizeY / CELLS_PER_METER + m,
      minZ: (pa?.minZ ?? 0) - m,
      maxZ: (pa?.maxZ ?? v.world.sizeZ / CELLS_PER_METER) + m,
    };
  })();
  /** Os textos da faixa (refeitos só quando a câmera, o bobo seguido, a velocidade ou o dispositivo mudam). */
  let aqStatus = '';
  let aqShownCam = -1;
  let aqShownCtrl = -2;
  let aqShownSpeed = -1;
  let aqHint = '';
  let aqHintDevice: DeviceKind | null = null;
  const AQ_HINTS = [
    ['camera', 'aquarium.hint.camera'],
    ['nextWeapon', 'aquarium.hint.next'],
    ['use', 'aquarium.hint.take'],
    ['scoreboard', 'aquarium.hint.list'],
    ['pause', 'aquarium.hint.pause'],
  ] as const;

  // --- M9 (fase 5): as Ferramentas do Dono (o Sandbox; só quem manda: offline, o P1 do sofá ou o host online) ---
  const ownerTools: OwnerTools | null =
    ownerReserve !== null && request.online?.role !== 'client'
      ? createOwnerTools({
          recipe,
          command: (cmd) => driver.command(cmd),
          view: () => sim.view(),
          nameOf: (v, i) => nameOf(v, i),
          primaries: SLOT_ORDER[WEAPON_SLOT.primary]!,
          weaponNames,
          // A câmera lenta só offline; no Aquário assistindo, a velocidade dele já faz isso (de 0,25× a 4×).
          slowAllowed: !driver.online && !aquarium,
          log: (line) => host.log(line),
          logFull: () => driver.ownerLogFull,
        })
      : null;
  /** M9 (fase 5b): o texto da plaquinha dos congelados (feito uma vez). */
  const frozenTag = t('owner.frozenTag').toUpperCase();
  /**
   * M9 (fase 5b, prints): a plaquinha "CONGELADO" em cima dos bots congelados da vista `s` (o congelado vai no
   * snapshot: o amigo online e o sofá também veem), na lista `out`. Revisão: na lista da HUD da vista (`fillHud`, antes
   * das plaquinhas dela, como os balões); só a câmera livre e a de cima do Aquário, que vão sem HUD, desenham na lista
   * da tela. A vista nos olhos de um bobo não marca ele mesmo; a posição é a desenhada (`alpha`, como o ator).
   */
  function drawFrozen(
    out: DrawList,
    fonts: UiFonts | null,
    s: number,
    rect: ProjectRect,
    minText: number,
    alpha: number,
  ) {
    const v = sim.view();
    if (v.owner === null || paused) return;
    const slot = slots[s]!;
    const watching = s === 0 && aquarium && pilot < 0 && aqCam !== AQUARIUM_CAMERA.eyes;
    const self = slot.controller >= 0 && !watching ? entityIndex(sim.controllerEntity(slot.controller)) : -1;
    const font = fonts?.hud ?? null;
    drawFrozenMarks(out, font, v, slot.desc.camera, rect, minText, frozenTag, self, drawnScale, hiddenNow, alpha);
  }
  /** O tiro que armou a ferramenta (o clique em "Criar bot") não vale: só o próximo, depois de soltar. */
  let ownerFireLock = false;
  /** M9 (fase 5, revisão): a mira (ADS) que cancelou fica fora do bobo até soltar. */
  let ownerAdsLock = false;
  /** A ferramenta (ou a trava do ADS do cancelar) segura o tiro e a mira do P1: sem ADS, sem zoom e sem assistência. */
  function ownerHolds(): boolean {
    return ownerTools !== null && (ownerTools.armed !== OWNER_NO_TOOL || ownerAdsLock);
  }
  /** Armou pela página: o tiro que armou não vale e o ADS alternado (os Ajustes) solta. */
  function ownerArmed(): void {
    ownerFireLock = true;
    player.release('ads');
  }
  /** A dica dos botões da ferramenta armada (refeita quando o dispositivo ou os botões mudam). */
  let ownerHint = '';
  let ownerHintDevice: DeviceKind | null = null;
  function ownerHintText(): string {
    if (device !== ownerHintDevice) {
      ownerHintDevice = device;
      const fire = profiles[device].game.fire?.[0];
      const ads = profiles[device].game.ads?.[0];
      ownerHint =
        fire !== undefined && ads !== undefined
          ? t('owner.hint', { apply: bindingLabel(fire), cancel: bindingLabel(ads) })
          : '';
    }
    return ownerHint;
  }
  /**
   * Com uma ferramenta armada (jogando ou assistindo): a mira (ADS) cancela e o tiro aplica no que a câmera do P1 mira.
   * Revisão: o cancelar solta o ADS alternado e trava o ADS até soltar; morto (a câmera é a da morte ou a de um aliado)
   * não aplica; no Aquário seguindo um bobo (ou nos olhos dele), ele não conta; e na web, o clique sem o ponteiro preso
   * só devolve o mouse ao jogo.
   */
  function ownerInput(): void {
    const tools = ownerTools;
    if (tools === null) return;
    if (ownerAdsLock && !player.isDown('ads')) ownerAdsLock = false;
    if (tools.armed === OWNER_NO_TOOL) return;
    if (player.wasPressed('ads')) {
      tools.cancel();
      player.release('ads');
      ownerAdsLock = true;
      return;
    }
    if (ownerFireLock) {
      if (!player.isDown('fire')) ownerFireLock = false;
      return;
    }
    if (!player.wasPressed('fire')) return;
    if (device === 'keyboardMouse' && platform.id === 'web' && !lastPointerLocked) return;
    const v = sim.view();
    let self = -1;
    if (humans > 0) {
      self = entityIndex(sim.controllerEntity(me));
      if ((v.flags[self]! & ENTITY_FLAG.dead) !== 0) {
        tools.fail('dead');
        return;
      }
    } else if (aquarium && (aqCam === AQUARIUM_CAMERA.follow || aqCam === AQUARIUM_CAMERA.eyes)) self = aqFollowed();
    const c = slots[0]!.desc.camera;
    tools.apply(v, c.x, c.y, c.z, c.yaw, c.pitch, self, (ctrl) => seatOf(ctrl) >= 0);
  }

  /** Assistindo no Aquário, com um bobo vivo seguido: o usar assume ele (o USAR do toque, o toque do controle). */
  function aqCanTake(): boolean {
    return aquarium && pilot < 0 && aqFollowed() >= 0 && livingBobo(sim.view(), aqFollowed());
  }
  /** O bobo que a vista do Aquário segue (índice; -1 = nenhum). */
  function aqFollowed(): number {
    const c = slots[0]!.controller;
    if (c < 0) return -1;
    const id = sim.controllerEntity(c);
    return id === NULL_ENTITY ? -1 : entityIndex(id);
  }
  /** Passa a seguir o bobo `i` (índice): a câmera de morte e o braço da câmera de ombro recomeçam. */
  function aqFollow(i: number): void {
    const v = sim.view();
    if (i < 0 || i >= v.count) return;
    const slot = slots[0]!;
    aqDeadS = 0;
    aqKiller = NULL_ENTITY;
    if (slot.controller === v.controller[i]) return;
    slot.controller = v.controller[i]!;
    endDeath(slot.death);
    slot.shoulder.arm = -1;
    slot.eye = -1;
  }
  /** A entrada do Aquário assistindo (fora da pausa): câmeras, o bobo seguido, a lista, assumir e pausar. */
  function aquariumInput(raw: Readonly<RawInputState>, dt: number): void {
    // M13 (C1): com um bobo vivo para assumir, o toque do botão da esquerda do controle assume.
    player.setUseReady(aqCanTake() ? USE_READY.tap : USE_READY.none);
    player.update(raw, dt);
    const slot = slots[0]!;
    const v = sim.view();
    if (player.wasPressed('camera')) {
      const c = slot.desc.camera;
      aqCam = nextAquariumCamera(aqCam);
      // A câmera livre sai de onde a câmera estava; a de cima gira com a mira (começa no rumo atual).
      if (aqCam === AQUARIUM_CAMERA.free) {
        fly.x = c.x;
        fly.y = c.y;
        fly.z = c.z;
        player.setAngles(c.yaw, c.pitch);
      } else if (aqCam === AQUARIUM_CAMERA.top) player.setAngles(c.yaw, 0);
      slot.shoulder.arm = -1;
    }
    const dir = player.wasPressed('nextWeapon') ? 1 : player.wasPressed('prevWeapon') ? -1 : 0;
    if (dir !== 0) {
      aqFollow(nextLivingBobo(v, aqFollowed(), dir));
      if (aqCam === AQUARIUM_CAMERA.free) aqCam = AQUARIUM_CAMERA.follow;
    }
    if (player.wasPressed('scoreboard')) aqList = !aqList;
    // M9 (fase 5): a ferramenta do dono também vale assistindo (o raio sai da câmera).
    ownerInput();
    if (player.wasPressed('use')) takeBot();
    else if (player.wasPressed('pause')) pause();
    if (aqCam === AQUARIUM_CAMERA.free) {
      const up = (player.isDown('jump') ? 1 : 0) - (player.isDown('crouch') ? 1 : 0);
      const fast = player.isDown('sprint');
      stepFlyCamera(fly, player.yaw, player.pitch, player.moveX, player.moveY, up, fast, dt, flyBounds);
    }
    // O bobo seguido morto: passada a câmera de morte, quem matou (vivo) ou o próximo vivo; sem ninguém, o 1º vivo.
    const i = aqFollowed();
    if (i >= 0 && livingBobo(v, i)) aqDeadS = 0;
    else {
      aqDeadS += dt * aqSpeed;
      if (i < 0 || aqDeadS >= AQUARIUM.switchAfterDeadS) {
        const k = aqKiller !== NULL_ENTITY && isCurrentEntity(v, aqKiller) ? entityIndex(aqKiller) : -1;
        const next = k >= 0 && livingBobo(v, k) ? k : nextLivingBobo(v, i, 1);
        if (next >= 0 && next !== i) aqFollow(next);
      }
    }
  }
  /**
   * M7 (fase 9, revisão): zera o mapeador do P1 (os toggles, o que está apertado e os apertos guardados enquanto se
   * assistia, sem `writeFrame`), a escolha do radial e a compra da vista; o usar fica de fora até ser solto.
   */
  function aqResetInput(): void {
    player.setDevice(bindingFor(device, padIndex));
    // M13 (C1): o botão que assumiu (ou devolveu) não age até ser solto (o botão da esquerda não recarrega o bot).
    player.holdUntilReleased();
    player.writeFrame(drain, 0);
    chargeDrop |= 1;
    player.setPrimary(0);
    picks.reset(0);
    const slot = slots[0]!;
    slot.buyOpen = false;
    slot.buyPick = -1;
    slot.tapId = -1;
    aqUseLock = true;
  }
  /**
   * Assume o bobo seguido (vivo): ele vira o jogador local (o P1, no lugar do bot) com a posição, a vida e a arma dele;
   * a IA para de pensar por ele (`setHumanControlled`, o mesmo do "entrar no meio" do sofá).
   */
  function takeBot(): void {
    if (!aquarium || pilot >= 0 || resultShown) return;
    const v = sim.view();
    const i = aqFollowed();
    if (i < 0 || !livingBobo(v, i)) return;
    const c = slots[0]!.controller;
    // M9 (fase 5, revisão): o bot congelado pelo dono volta a se mexer (a sim ignoraria a entrada de quem assume, e o
    // dono não mira em quem pilota). Vale no próximo passo, como todo comando.
    if (v.owner?.frozen[i] === 1) driver.command({ kind: 'freeze', entity: sim.controllerEntity(c), on: false });
    pilot = c;
    me = c;
    humans = 1;
    seatCtrl.length = 0;
    seatCtrl.push(c);
    seatNum.length = 0;
    seatNum.push(0);
    seatPadId.length = 0;
    seatPadId.push('');
    aqResetInput();
    player.setAngles(v.yaw[i]!, v.pitch[i]!);
    player.setWeapon(v.slot[i]!);
    const slot = slots[0]!;
    endDeath(slot.death);
    slot.shoulder.arm = -1;
    driver.setHumanControlled(c, true);
    everHuman.add(c);
    aqList = false;
    aqDeadS = 0;
    host.log(`[partida] aquário: assumiu ${nameOf(v, i)}`);
  }
  /** Devolve o bot para a IA e volta a assistir, seguindo ele. */
  function releaseBot(): void {
    if (pilot < 0) return;
    driver.setHumanControlled(pilot, false);
    host.log('[partida] aquário: voltou a assistir');
    pilot = -1;
    humans = 0;
    me = 0;
    seatCtrl.length = 0;
    seatNum.length = 0;
    seatPadId.length = 0;
    aqResetInput();
    aqCam = AQUARIUM_CAMERA.follow;
    slots[0]!.shoulder.arm = -1;
  }
  /**
   * Com um bot assumido no Royale (ninguém volta), morto e sem colega vivo para assistir: passada a câmera de morte,
   * volta a assistir (seguindo quem matou). No BoboStrike o mesmo bot volta na próxima rodada.
   */
  function checkPilotOut(dt: number): void {
    if (pilot < 0 || !royaleMode) return;
    const v = sim.view();
    const i = aqFollowed();
    if (i < 0 || livingBobo(v, i) || livingMate(v, i) >= 0) {
      aqDeadS = 0;
      return;
    }
    aqDeadS += dt;
    if (aqDeadS >= AQUARIUM.switchAfterDeadS) releaseBot();
  }
  /** A faixa do Aquário: o estado ("AQUÁRIO · 2× · SEGUINDO JORGE") e os botões do dispositivo. */
  function refreshAquariumTexts(): void {
    const ctrl = slots[0]!.controller;
    if (aqCam !== aqShownCam || ctrl !== aqShownCtrl || aqSpeed !== aqShownSpeed) {
      aqShownCam = aqCam;
      aqShownCtrl = ctrl;
      aqShownSpeed = aqSpeed;
      const i = aqFollowed();
      const name = i >= 0 ? nameOf(sim.view(), i) : '';
      const cam =
        aqCam === AQUARIUM_CAMERA.free
          ? t('aquarium.cam.free')
          : aqCam === AQUARIUM_CAMERA.eyes
            ? t('aquarium.cam.eyes', { name })
            : aqCam === AQUARIUM_CAMERA.top
              ? t('aquarium.cam.top', { name })
              : t('aquarium.cam.follow', { name });
      aqStatus = `${t('aquarium.title')} · ${aquariumSpeedText(aqSpeed)} · ${cam}`.toUpperCase();
    }
    if (device !== aqHintDevice) {
      aqHintDevice = device;
      const parts: string[] = [];
      for (const [action, key] of AQ_HINTS) {
        const src = profiles[device].game[action]?.[0];
        // M13 (C1): o usar do controle assume no toque (sem o "(segurar)").
        const tap = src !== undefined && action === 'use' && isContextualUse(profiles[device], src);
        if (src !== undefined)
          parts.push(
            t('aquarium.hint.item', { key: bindingLabel(tap ? { ...src, hold: false } : src), action: t(key) }),
          );
      }
      aqHint = parts.join(' · ');
    }
  }
  /** O título do resultado assistindo: quem venceu (o bobo, o esquadrão ou o time), sem "vitória" nem "derrota". */
  function aquariumResultTitle(v: SimView, winner: number): string {
    const rv = v.royale;
    if (rv !== null) {
      for (let i = 0; i < v.count; i++) {
        if (v.alive[i] === 1 && v.kind[i] === ENTITY_KIND.bobo && rv.place[v.team[i]!] === 1) {
          return t('result.ffaWinner', { name: nameOf(v, i) });
        }
      }
    } else if (solo) {
      if (winner >= 0) return t('result.ffaWinner', { name: nameOf(v, winner) });
    } else if (v.match.winnerTeam >= 0 && v.match.winnerTeam < recipe.teams.length) {
      // M9 (fase 3): os 4 times do Sandbox, com o nome que a receita deu.
      return t('result.aquarium.team', { team: teamName(recipe, v.match.winnerTeam) });
    }
    return t('result.draw');
  }

  // --- mapeador, pausa, painel F2 ---
  const pauseMenu = createMenuController();
  pauseMenu.setRoot(pauseScreen.build(pauseState));
  // M12 (fase 3): o Sair da partida em dois apertos e a entrada seca de cada página da pausa (`menu-entry.ts`).
  const quitGuard = createQuitGuard();
  const pauseEntry = createMenuEntry();
  const touchOverlay = createTouchOverlay();
  /** Rascunho do quadro do overlay de toque (preenchido por frame, sem objeto novo). */
  const touchFrame = { width: 0, height: 0, pixelRatio: 1, minTextPx: 0 };
  const panel = createDebugPanelModel();
  panel.profile = profile.id;
  panel.textureMode = renderer.info.textureMode;
  panel.vertexAttributes = renderer.info.vertexAttributes;
  panel.viewDistanceM = far;
  panel.gpuFinish = debugState.gpuFinish;
  panel.simHz = sim.hz;
  panel.zombies = bench?.zombies ?? 0;
  let f2Down = false;
  const f2Frames = createSamples(F2_WINDOW);
  let heapMaxMb = -1;
  let heapLimitMb = -1;
  let heapCheckS = 0;
  let paused = false;
  let frozen = false;
  // M13 (frente B): o congelar no tick do gancho dos prints (as miniaturas).
  const printFreeze = createPrintFreeze();
  // M12 (fase 5): a pré-rodada e a cortina da entrada (fora do online: lá a sim não pode esperar).
  const curtain = createCurtain(driver.online ? 0 : CURTAIN.prerollFrames);
  let disposed = false;
  let hudVisible = bench ? bench.hud : true;
  let lastPointerLocked = false;
  platform.lifecycle.setInMatch(request.kind !== 'bench');

  // --- bench ---
  const benchState = bench
    ? {
        phase: 'warmup' as 'warmup' | 'measure' | 'done',
        t: 0,
        frames: createSamples(Math.min(1 << 20, Math.ceil(bench.durationS * 240) + 16), false),
        cpu: createSamples(Math.min(1 << 20, Math.ceil(bench.durationS * 240) + 16), false),
        gpu: createSamples(Math.min(1 << 20, Math.ceil(bench.durationS * 240) + 16), false),
        sim: createSamples(Math.min(1 << 20, Math.ceil(bench.durationS * 240) + 16), false),
        ai: createSamples(Math.min(1 << 20, Math.ceil(bench.durationS * 240) + 16), false),
        render: createSamples(Math.min(1 << 20, Math.ceil(bench.durationS * 240) + 16), false),
        ui: createSamples(Math.min(1 << 20, Math.ceil(bench.durationS * 240) + 16), false),
        /** Por vista: draws, triângulos, regiões, grupos de props, atores e draws de bonecos (#56). */
        viewSums: new Float64Array(4 * VIEW_SUM_FIELDS),
        viewFrames: 0,
        /** Bonecos por nível de animação (L0, L1, L2), somados por frame medido (#56). */
        lodSums: new Float64Array(3),
        /** Maior número de bonecos fora da capacidade da malha num frame medido (somem da tela). */
        bodiesOut: 0,
        gcPauses: 0,
        // M3 (fase 7b): zumbis vivos por frame medido (Bobo Zombies).
        zSum: 0,
        zMax: 0,
        zFrames: 0,
        ema: 0,
        stalls: 0,
        firstMinute: createSamples(240 * THERMAL_WINDOW_S, false),
        /** Só os frames dos últimos 60 s POR TEMPO (antes eram as últimas 14.400 amostras: 8 min a 30 fps). */
        lastFrames: createSamples(240 * THERMAL_WINDOW_S, true),
        lastStartT: -1,
        // Sim e IA por frame: soma (média sem viés com relógio em ms inteiros), máximo e ticks rodados.
        simSum: 0,
        aiSum: 0,
        simMax: 0,
        aiMax: 0,
        ticks: 0,
        // Frames lentos por faixa (40–60, 60–100, 100–250, 250+ ms) e vãos de ciclo de vida (> 1 s, fora das stats).
        slow: new Uint32Array(4),
        gaps: 0,
        // Começo da partida (desde o 1º frame, aquecimento incluído): o item 15 sai daqui.
        startFrames: 0,
        startFirst: -1,
        startMax: 0,
        startStalls: 0,
        // M12 (fase 5): quantas dessas travadas caíram na pré-rodada (atrás da cortina preta, sem a sim andar).
        curtainStalls: 0,
        // Pior frame lento da janela atual (vira UMA linha `[bench] pico` no fim da janela).
        windowEnd: 0,
        spikeT: -1,
        spikeFrame: 0,
        spikeCpu: 0,
        spikeSim: 0,
        spikeAi: 0,
        spikeRender: 0,
        spikeUi: 0,
        spikeTicks: 0,
        // Heap usado (MB) no frame do pico; -1 = a plataforma não informa.
        spikeHeap: -1,
        spikeHeap1s: -1,
        report: null as string | null,
      }
    : null;
  const frameTarget = 1000 / profile.targetFps;
  /** Pico = frame (ou CPU) acima de 1,5× o alvo do perfil (Switch 30 fps: 50 ms; PC 60 fps: 25 ms). */
  const spikeLimitMs = frameTarget * 1.5;
  const spikeWindowS = bench ? Math.max(1, bench.durationS / SPIKE_WINDOWS) : 1;
  let system = platform.id as string;
  let gpuName = 'desconhecida';
  platform.diagnostics.collectReport().then(
    (r) => {
      system = r.system;
      gpuName = r.gpu;
    },
    () => undefined,
  );

  // --- gancho dos prints ---
  let stableFrames = 0;
  let framesDrawn = 0;
  // Folha das fontes em uso (#54): o atlas é o `ui-fonts` de sempre, sem carga à parte.
  let fontSpecimen = false;
  const waiters: { target: number; resolve: () => void }[] = [];
  const changed = (): void => {
    stableFrames = 0;
  };
  function applyDebug(): void {
    renderer.setDebug(debugState);
    changed();
  }
  /** O clipe do gancho ainda está andando (os prints esperam). */
  const clipPending = (): boolean => clipRun !== null && !clipRun.done;
  const debugApi: GameDebugApi = {
    get readyForPrint(): boolean {
      return !disposed && stableFrames >= 3 && !clipPending() && curtain.done;
    },
    cameras: cameraNames,
    setZone(cx: number, cz: number, r: number): void {
      const rv = sim.view().royale;
      if (rv === null || request.online) return;
      const c = rv.circle;
      c[CIRCLE.cx] = c[CIRCLE.fromCx] = c[CIRCLE.toCx] = cx;
      c[CIRCLE.cz] = c[CIRCLE.fromCz] = c[CIRCLE.toCz] = cz;
      c[CIRCLE.r] = c[CIRCLE.fromR] = c[CIRCLE.toR] = r;
      rv.data[ZONE.shrinking] = 0;
      rv.data[ZONE.ticks] = 45 * sim.hz;
      changed();
    },
    setCamera(name: string | null): boolean {
      if (name === null) {
        overrideCamera = null;
        overrideRoute = null;
        printFocus = MANNEQUIN_GROUP.always;
        lineTurn = 0;
        lineExpressions = false;
        changed();
        return true;
      }
      const cam = cameraByName.get(name);
      const route = routeByName.get(name);
      if (!cam && !route) return false;
      overrideCamera = cam ?? null;
      overrideRoute = cam ? null : (route ?? null);
      printFocus = cameraGroup(name);
      lineTurn = name === 'print:linha-3-4' ? LINE_TURN_3_4 : name === 'print:linha-costas' ? LINE_TURN_BACK : 0;
      lineExpressions = name === 'print:linha-expressoes';
      routeTime = 0;
      changed();
      return true;
    },
    setTimeOfDay(timeOfDay: TimeOfDay): void {
      env.timeOfDay = timeOfDay;
      changed();
    },
    setPropDose(dose: PropDoseView): void {
      debugState.propDose = dose;
      applyDebug();
    },
    setGrayscale(on: boolean): void {
      debugState.grayscale = on;
      applyDebug();
    },
    setMipFilter(filter: MipFilterMode): void {
      debugState.mipFilter = filter;
      applyDebug();
    },
    setHudVisible(visible: boolean): void {
      hudVisible = visible;
      changed();
    },
    setViewmodelVisible(visible: boolean): void {
      debugState.hideViewmodel = !visible;
      applyDebug();
    },
    showResult(previewRecord): void {
      // Os prints não gravam estatística (o recorde, quando pedido, é só a prévia do título).
      if (humans > 0 && !resultShown) {
        showResult(false, previewRecord ?? null);
        // M12 (fase 2): o dos prints já entra assentado (sem a trava, a cascata e a contagem no meio do print).
        resultAge = RESULT_SETTLED_S;
        rebuildResult();
      }
      changed();
    },
    setFrozen(on: boolean): void {
      frozen = on;
      changed();
    },
    showFontSpecimen(on: boolean): void {
      fontSpecimen = on;
      changed();
    },
    whenReady(frames = 3): Promise<void> {
      return new Promise((resolve) => waiters.push({ target: framesDrawn + Math.max(1, frames), resolve }));
    },
    setMannequins(overrides: readonly MannequinOverride[]): boolean {
      if (disposed) return false;
      // Confere tudo antes de mudar qualquer coisa: nome, campos e look de cada ajuste.
      const byIndex = new Map<number, MannequinOverride>();
      for (const o of overrides) {
        const m = mannequinByName.get(o.name);
        if (m === undefined || !validOverride(o) || !mannequinLook(m, o)) return false;
        byIndex.set(m, o);
      }
      // As skins pedidas sob demanda pela lista anterior saem antes (a vaga volta para a lista nova).
      figures.releaseOnDemand();
      for (let m = 0; m < mqCount; m++) {
        const o = byIndex.get(m) ?? null;
        if (!applyMannequin(m, o) && o) applyMannequin(m, null);
      }
      // Look novo (cabelo ou chapéu por cima): os gabaritos cresceram; os índices de antes continuam valendo.
      if (figures.takeTemplatesChanged()) renderer.setFigures(figures.templates, figures.table);
      changed();
      return true;
    },
    setFigureClip(clip: FigureClipFrame | null): boolean {
      if (disposed) return false;
      if (clip === null) {
        clipRun = null;
        clipMannequin = -1;
        changed();
        return true;
      }
      const m = mannequinByName.get(clip.mannequin);
      const run = createFigureClip(clip.clip, clip.frame, clip.dtS);
      if (m === undefined || !run) return false;
      // Entidade nova por pedido: o rig começa do zero. A mesma chave para o mesmo pedido (a respiração do boneco sai
      // dela e o print repete igual); um pedido repetido na sessão ganha outra (o rig ainda lembraria da anterior).
      const text = `${m}|${clip.clip}|${clip.frame}|${clip.dtS}`;
      let h = 0x811c9dc5;
      for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
      let key = (CLIP_ENTITY | ((h >>> 0) & 0x7fff)) >>> 0;
      if (clipKeysUsed.has(key)) key = (CLIP_ENTITY | 0x8000 | (clipSerial++ & 0x7fff)) >>> 0;
      // Teto do registro (regra 21): passou, esquece (no pior caso um pedido repetido reaproveita a chave).
      if (clipKeysUsed.size >= CLIP_KEYS_MAX) clipKeysUsed.clear();
      clipKeysUsed.add(key);
      clipRun = run;
      clipMannequin = m;
      clipEntity = key;
      frozen = true;
      changed();
      return true;
    },
    // M13 (frente B, as miniaturas): a pose livre e o congelar no tick (`print-freeze.ts`).
    setCameraPose(x, y, z, yaw, pitch, fovYDeg, group): boolean {
      if (![x, y, z, yaw, pitch, fovYDeg].every(Number.isFinite) || fovYDeg < 0) return false;
      overrideCamera = { name: 'print:pose', x, y, z, yaw, pitch, fovYDeg };
      overrideRoute = null;
      printFocus = group === undefined ? MANNEQUIN_GROUP.always : cameraGroup(group);
      lineTurn = 0;
      lineExpressions = false;
      changed();
      return true;
    },
    freezeAtTick(tick, speed = 4): Promise<number> {
      if (disposed) return Promise.resolve(-1);
      frozen = false;
      changed();
      return printFreeze.request(tick, speed, sim.tick);
    },
  };

  /**
   * Rastro dos 2 primeiros frames da partida no log (`runtime.log` no Switch, gravado na hora): se o app cair no
   * primeiro frame (GL do nx.js, emulador), a última linha diz em que etapa.
   */
  const trace = (stage: string, a = -1, b = -1): void => {
    // Os números vêm separados e o texto só é montado aqui dentro: depois do 3º frame não aloca nada (regra 11).
    if (framesDrawn >= 3) return;
    const m = platform.diagnostics.memoryUsage?.() ?? null;
    const heap = m ? ` heap=${Math.round(m.usedHeapBytes / 1e5) / 10}MB` : '';
    const detail = b >= 0 ? ` (${a} draws, ${b} programas)` : a >= 0 ? ` (${a})` : '';
    host.log(`[cena] frame ${framesDrawn + 1}: ${stage}${detail}${heap}`);
  };
  /** Tempos dos 3 primeiros frames no log (item 15: a travada de shader aparece no começo). */
  const traceTimes = (cpuMs: number, frameMs: number): void => {
    if (framesDrawn >= 3) return;
    host.log(`[cena] frame ${framesDrawn + 1}: fim cpu_ms=${cpuMs.toFixed(1)} intervalo_ms=${frameMs.toFixed(1)}`);
  };

  /** Ticks rodados no último frame (o diagnóstico de picos do bench). */
  let lastTicks = 0;

  // --- funções do frame ---
  function useDevice(next: DeviceKind, pad: number): void {
    if (next === device && (next !== 'gamepad' || pad === padIndex)) return;
    const changedKind = next !== device;
    device = next;
    padIndex = pad;
    player.setDevice(bindingFor(next, pad));
    if (changedKind) player.setProfile(profiles[next]);
  }

  /**
   * M2 (fase 3h): antes do `update` do mapeador, procura o alvo da assistência pela mira atual (olho e alvos no estado
   * interpolado do último quadro) e devolve a fricção (multiplicador da sensibilidade).
   */
  function aimAssistBefore(m: InputMapper = player, controller = 0, st: AimAssistState = assist): number {
    const level = assistAllowed ? m.profile.aimAssist : 0;
    st.target = -1;
    st.scale = 1;
    if (level <= 0) return 1;
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(controller));
    if (e < 0 || v.alive[e] !== 1 || (v.flags[e]! & ENTITY_FLAG.dead) !== 0) return 1;
    const a = driver.alpha;
    const o = e * 3;
    const ex = v.prevPosition[o]! + (v.position[o]! - v.prevPosition[o]!) * a;
    const ey =
      v.prevPosition[o + 1]! + (v.position[o + 1]! - v.prevPosition[o + 1]!) * a + viewEyeHeight(v, e, v.flags[e]!);
    const ez = v.prevPosition[o + 2]! + (v.position[o + 2]! - v.prevPosition[o + 2]!) * a;
    findAimAssist(v, e, ffa, ex, ey, ez, m.yaw, m.pitch, level, a, far, st, hiddenNow);
    return st.scale;
  }

  /**
   * Depois do `update`: o ímã (mexendo a mira ou andando), o acompanhar e, no Forte, a trava ao apertar o ADS (M12,
   * fase 6: a lógica é do `steerAim`).
   */
  function aimAssistAfter(dt: number, looked: boolean, m: InputMapper = player, st: AimAssistState = assist): void {
    const level = assistAllowed ? m.profile.aimAssist : 0;
    const moving = m.moveX !== 0 || m.moveY !== 0;
    steerAim(st, level, dt, looked, moving, m.wasPressed('ads'), m.yaw, m.pitch, assistAngles);
    if (assistAngles[0] !== m.yaw || assistAngles[1] !== m.pitch) {
      m.setAngles(assistAngles[0]!, assistAngles[1]!);
    }
  }

  /**
   * M12 (fase 6): a sensibilidade do ADS pelo zoom da arma na mão (`adsLookScale`), pelo quanto o ADS da vista do
   * jogador já entrou (o `adsBlend` do quadro anterior, o mesmo que encolhe o FOV). Vai no `aimScale` do mapeador.
   */
  function adsAimScale(m: InputMapper, controller: number): number {
    for (let s = 0; s < slots.length; s++) {
      const slot = slots[s]!;
      if (slot.controller !== controller || slot.adsBlend <= 0) continue;
      const v = sim.view();
      const e = entityIndex(sim.controllerEntity(controller));
      const held = e < v.count ? weaponDef(v.weapon[e]!) : null;
      return adsLookScale(m.profile.adsSensitivityMul, slot.adsBlend, held !== null ? held.adsZoom : 1 / ADS_FOV_SCALE);
    }
    return 1;
  }

  // --- M3 (fase 1c): entrar no meio ---
  /** Segundos segurando o confirmar em cada controle livre (o último índice é o Enter do teclado); -1 = já entrou. */
  const joinHold = new Float32Array(MAX_GAMEPADS + 1);
  const JOIN_HOLD_S = 1;
  const KEY_ENTER = keyIndex('Enter');
  const joinButton = request.convention === 'right' ? PAD_BUTTON.faceRight : PAD_BUTTON.faceDown;
  let p1Device: DeviceBinding | null = seats[0]?.device ?? null;

  function seated(kind: DeviceKind, pad: number): boolean {
    const same = (d: DeviceBinding | null): boolean =>
      d !== null && d.kind === kind && (d.kind !== 'gamepad' || d.index === pad);
    if (same(p1Device)) return true;
    for (let k = 0; k < extraDevices.length; k++) if (same(extraDevices[k]!)) return true;
    return false;
  }

  /** Segurar A (o confirmar) por 1 s num controle livre, ou o Enter com o teclado livre, entra no meio (até 4). */
  function checkMidJoin(raw: Readonly<RawInputState>, dt: number): void {
    if (extras.length >= 3 || resultShown) return;
    for (let i = 0; i <= MAX_GAMEPADS; i++) {
      let held: boolean;
      if (i < MAX_GAMEPADS) {
        const p = raw.gamepads[i];
        held = p !== undefined && p.connected && (p.buttons[joinButton] ?? 0) >= 0.5 && !seated('gamepad', i);
        // M13 (Q2): o Joy-Con sozinho não entra (decisão #32): o aviso central, uma vez por aperto.
        if (held && p!.kind === 'joyConSingle') {
          if (joinHold[i] === 0) hf.showNotice(matchFeel, joyConText, countdownNow());
          joinHold[i] = -1;
          continue;
        }
      } else held = raw.keys[KEY_ENTER] === 1 && !seated('keyboardMouse', -1);
      const was = joinHold[i]!;
      joinHold[i] = !held ? 0 : was < 0 ? was : was + dt;
      if (joinHold[i]! >= JOIN_HOLD_S) {
        joinHold[i] = -1;
        joinMidMatch(i < MAX_GAMEPADS ? pads[i]! : keyboard);
      }
    }
  }

  /**
   * O bot que um jogador do sofá assume: do time com menos humanos locais (no FFA, qualquer um), de preferência vivo.
   * M13 (Q2): `onlyTeam` ≥ 0 = só bots desse time (o "Trocar de time" da pausa). -1 = nenhum.
   */
  function pickSeatBot(onlyTeam = -1): number {
    const v = sim.view();
    const humansIn = [0, 0, 0, 0];
    for (let k = 0; k < seatCtrl.length; k++) {
      const e = entityIndex(sim.controllerEntity(seatCtrl[k]!));
      if (e >= 0) humansIn[v.team[e]!]!++;
    }
    let pick = -1;
    let best = Number.POSITIVE_INFINITY;
    for (const s of recipeSlots) {
      if (s.bot === null || seatOf(s.controller) >= 0 || !seatableBot(s.team)) continue;
      const be0 = entityIndex(sim.controllerEntity(s.controller));
      if (onlyTeam >= 0 && (be0 >= 0 ? v.team[be0]! : s.team) !== onlyTeam) continue;
      // M9 (fase 3): de preferência um bot vivo; na eliminação do Sandbox, só vivo (quem morreu não volta).
      const be = entityIndex(sim.controllerEntity(s.controller));
      const dead = be < 0 || (v.flags[be]! & ENTITY_FLAG.dead) !== 0;
      if (dead && sandboxElimination) continue;
      // M9 (fase 5): o bot que o dono tirou da partida (dormente) não recebe ninguém; revisão: nem o congelado (a sim
      // ignora a entrada dele, e o dono não mira em quem é do sofá para soltar).
      if (be >= 0 && (ownerHidden(v, be) || v.owner?.frozen[be] === 1)) continue;
      const n = (ffa ? 0 : (humansIn[s.team] ?? 0)) * 2 + (dead ? 1 : 0);
      if (n < best) {
        best = n;
        pick = s.controller;
      }
    }
    return pick;
  }

  /**
   * M13 (Q2): o nome do bot no lugar de quem o jogador assumiu (o feed diz "P3" enquanto ele joga; volta ao do bot
   * quando ele sai ou troca de time).
   */
  const seatBotNames = new Map<number, string>();
  function takeBotName(c: number, num: number): string {
    const bot = names[c] ?? '?';
    if (!seatBotNames.has(c)) seatBotNames.set(c, bot);
    names[c] = seatName(num);
    return seatBotNames.get(c)!;
  }
  function giveBackBotName(c: number): void {
    const bot = seatBotNames.get(c);
    if (bot === undefined) return;
    names[c] = bot;
    seatBotNames.delete(c);
  }
  /** M13 (Q2, revisão): o boneco com que cada número de jogador começou (quem sai ou troca de time pode voltar a ele). */
  const homeCtrl = new Map<number, number>();
  if (couch && !request.online) {
    // Revisão: o boneco de um P2–P4 que sai (ou troca de time) fica com o cérebro de reserva (nível Normal): ganha um
    // nome de bot que ninguém tem, senão o "P2" de antes e o P2 de agora apareciam os dois no feed.
    const base = t('bot.name.normal-bob' as StringKey);
    const taken = new Set<string>();
    for (const n of names) if (n !== undefined) taken.add(n);
    let next = 1;
    for (let k = 1; k < seatCtrl.length; k++) {
      const c = seatCtrl[k]!;
      homeCtrl.set(seatNum[k]!, c);
      let name = base;
      while (taken.has(name)) name = `${base} ${++next}`;
      taken.add(name);
      seatBotNames.set(c, name);
    }
  }
  /** O time do controlador `c` na receita (o lado escolhido, não o de agora: na Infection o time muda), ou -1. */
  function recipeTeamOf(c: number): number {
    for (const s of recipeSlots) if (s.controller === c) return s.team;
    return -1;
  }
  /**
   * O boneco que o jogador `num` assume (entrando no meio ou trocando para o time `team`; -1 = qualquer): o dele mesmo
   * do começo da partida, se está livre (e no time, e vivo na eliminação), senão um bot (`pickSeatBot`).
   */
  function seatPick(num: number, team: number): number {
    const home = homeCtrl.get(num);
    if (home !== undefined && seatOf(home) < 0 && (team < 0 || recipeTeamOf(home) === team)) {
      const v = sim.view();
      const e = entityIndex(sim.controllerEntity(home));
      const dead = e < 0 || (v.flags[e]! & ENTITY_FLAG.dead) !== 0;
      if (!(dead && sandboxElimination)) return home;
    }
    return pickSeatBot(team);
  }
  const joyConText = t('couch.joyConSingle' as StringKey);
  /** A contagem está na tela (o aviso central espera ela sair). */
  function countdownNow(): boolean {
    const mv = sim.view().match;
    return mv.phase === 'warmup' && mv.countdownTicks > 0;
  }

  /** O jogador novo assume um bot do time com menos humanos locais (no FFA, qualquer um) e ganha uma vista. */
  function joinMidMatch(d: DeviceBinding): void {
    const v = sim.view();
    const num = freeSeatNumber(seatNum);
    if (num < 0) return;
    // Revisão: o P2 que saiu e volta pega o boneco dele de novo (se está livre).
    const pick = seatPick(num, -1);
    if (pick < 0) {
      if (sandboxElimination) host.log('[partida] sofá: sem bot vivo para entrar (eliminação); entra na próxima');
      return;
    }
    // O 1º boneco de quem entrou no meio também é o "dele" (trocando de time e voltando, ele volta a este).
    if (!homeCtrl.has(num)) homeCtrl.set(num, pick);
    const m = createInputMapper(d, seatProfile(num, d.kind));
    // M13 (C1): o A segurado para entrar não pula o bobo novo (vale depois de solto).
    m.holdUntilReleased();
    const e = entityIndex(sim.controllerEntity(pick));
    if (e >= 0) {
      m.setAngles(v.yaw[e]!, 0);
      m.setWeapon(v.slot[e]!);
    }
    if (!training) picks.requestSaved(m, num, recipeTeamOf(pick));
    extras.push(m);
    extraDevices.push(d);
    extraAssists.push(createAimAssistState());
    seatCtrl.push(pick);
    seatNum.push(num);
    seatPadId.push('');
    const view = addViewSlot();
    view.controller = pick;
    view.seat = num;
    viewCount = slots.length;
    layout = null;
    driver.setHumanControlled(pick, true);
    everHuman.add(pick);
    // M13 (Q2): o boneco passa a se chamar "P3" e todo mundo vê quem entrou no lugar de quem; a visão e os detritos
    // seguem o perfil do número novo de vistas.
    const name = takeBotName(pick, num);
    hf.showNotice(matchFeel, t('couch.joinedNotice' as StringKey, { n: num + 1, name }), countdownNow());
    refitViewProfile();
    const label = d.kind === 'gamepad' ? `controle ${d.index + 1}` : 'teclado';
    host.log(`[partida] sofá: P${num + 1} entrou no meio (${label}) no lugar de ${name}`);
    // M13 (Q4, revisão): o P1 sozinho era "Você"; com mais alguém no sofá, o P2 leria "ABATIDO POR Você": vira "P1".
    const p1 = seatCtrl[0]!;
    if (names[p1] === t('player.you')) names[p1] = seatName(seatNum[0] ?? 0);
  }

  /**
   * M13 (Q2): no Trocar de time da pausa, a partida tem times para trocar (some no FFA, no Zombies e afins). Revisão: no
   * BoboStrike, só na fase de compra (quem morreu na rodada voltaria a jogar nela pelo boneco vivo do outro time).
   */
  function teamSwitchAllowed(): boolean {
    return (
      couch &&
      !ffa &&
      !zombiesMode &&
      !royaleMode &&
      !juggernaut &&
      !sandboxElimination &&
      recipe.infection === undefined &&
      recipe.mode !== 'training' &&
      recipe.teams.length >= 2 &&
      (!strikeMode || sim.view().rounds?.data[ROUND.phase] === ROUND_PHASE.buy)
    );
  }
  /** O time seguinte (dando a volta) com um boneco livre para o assento `k`, ou -1. */
  function switchTarget(k: number): number {
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(seatCtrl[k] ?? -1));
    const from = e >= 0 ? v.team[e]! : 0;
    const n = recipe.teams.length;
    const num = seatNum[k] ?? -1;
    for (let step = 1; step < n; step++) {
      const team = (from + step) % n;
      if (seatPick(num, team) >= 0) return team;
    }
    return -1;
  }
  /**
   * M13 (Q2): o assento `k` (P2–P4) troca de time pelo caminho de entrar no meio: o bot de antes volta a jogar sozinho
   * e ele assume um bot do outro time (a vista, o controle e o número ficam).
   */
  function switchSeatTeam(k: number): void {
    if (k <= 0 || k >= seatCtrl.length || !teamSwitchAllowed()) return;
    const team = switchTarget(k);
    // Revisão: voltando ao time de antes, o boneco dele mesmo (o cérebro de reserva devolve).
    const pick = team >= 0 ? seatPick(seatNum[k]!, team) : -1;
    if (pick < 0) return;
    const v = sim.view();
    const old = seatCtrl[k]!;
    driver.setHumanControlled(old, false);
    giveBackBotName(old);
    seatCtrl[k] = pick;
    const slot = slots[k];
    if (slot) slot.controller = pick;
    driver.setHumanControlled(pick, true);
    everHuman.add(pick);
    const num = seatNum[k]!;
    const bot = takeBotName(pick, num);
    const e = entityIndex(sim.controllerEntity(pick));
    const m = extras[k - 1];
    if (m && e >= 0) {
      m.setAngles(v.yaw[e]!, 0);
      m.setWeapon(v.slot[e]!);
    }
    hf.showNotice(matchFeel, t('couch.switchedNotice' as StringKey, { n: num + 1, team: teamName(recipe, team) }));
    host.log(`[partida] sofá: P${num + 1} trocou para o time ${team} no lugar de ${bot}`);
  }

  /** M3 (fase 1c): o assento `k` (P2–P4) sai do sofá: um bot assume o lugar e a vista dele some. */
  function leaveSeat(k: number): void {
    if (k <= 0 || k >= seatCtrl.length) return;
    const num = seatNum[k]!;
    driver.setHumanControlled(seatCtrl[k]!, false);
    // M13 (Q2): o bot volta com o nome dele; a visão volta ao perfil de menos vistas.
    giveBackBotName(seatCtrl[k]!);
    seatCtrl.splice(k, 1);
    seatNum.splice(k, 1);
    seatPadId.splice(k, 1);
    extras.splice(k - 1, 1);
    extraDevices.splice(k - 1, 1);
    extraAssists.splice(k - 1, 1);
    slots.splice(k, 1);
    descs.splice(k, 1);
    viewCount = slots.length;
    layout = null;
    if (lostSeat === k) lostSeat = -1;
    else if (lostSeat > k) lostSeat--;
    refitViewProfile();
    host.log(`[partida] sofá: P${num + 1} saiu; um bot assume`);
  }

  /** M3 (fase 1e): até quando (s da partida) cada vista não vibra de novo: o dano em rajada não vira zumbido. */
  const rumbleUntil = new Float64Array(4);
  /** M12 (fase 1): o pulso que está tocando é o fraco do tiro (1; o dano passa por cima) e o 2º pulso do abate (s). */
  const rumbleLow = new Uint8Array(4);
  const rumbleAgain = new Float64Array(4);
  /**
   * M3 (fase 1e): vibra o controle do jogador da vista `s` (se for controle e a Vibração estiver ligada). `force` passa
   * por cima da espera (a morte). M12 (fase 1): `low` é o pulso do próprio tiro: não passa por cima de nada e qualquer
   * outro passa por cima dele (o dano tem prioridade).
   */
  function rumble(s: number, strong: number, weak: number, ms: number, force = false, low = false): void {
    if (humans === 0 || !host.settings.current.accessibility.vibration || s >= rumbleUntil.length) return;
    const slot = slots[s];
    if (!slot || slot.controller < 0) return;
    const k = seatOf(slot.controller);
    if (k < 0) return;
    const d = k === 0 ? (device === 'gamepad' ? pads[padIndex]! : null) : (extraDevices[k - 1] ?? null);
    if (d === null || d.kind !== 'gamepad') return;
    if (!force && timeS < rumbleUntil[s]! && (low || rumbleLow[s] === 0)) return;
    rumbleUntil[s] = timeS + ms / 1000;
    rumbleLow[s] = low ? 1 : 0;
    platform.input.vibrate(d.index, strong, weak, ms);
  }

  /** O dispositivo do assento `k` (0 = o P1). */
  function seatDevice(k: number): DeviceBinding | null {
    return k === 0 ? p1Device : (extraDevices[k - 1] ?? null);
  }

  /**
   * M3 (fase 1c): controle de um assento caiu: pausa e avisa; o assento fica guardado. Volta sozinho no mesmo índice
   * ou, pelo id, em outro índice livre (o mapeador passa a ler o novo).
   */
  function checkLostPads(raw: Readonly<RawInputState>): void {
    let lost = -1;
    for (let k = 0; k < seatCtrl.length; k++) {
      const d = seatDevice(k);
      if (d === null || d.kind !== 'gamepad') continue;
      const p = raw.gamepads[d.index];
      if (p !== undefined && p.connected) {
        if (seatPadId[k] === '') seatPadId[k] = p.id;
        continue;
      }
      let moved = -1;
      for (let i = 0; i < MAX_GAMEPADS && seatPadId[k] !== ''; i++) {
        const q = raw.gamepads[i];
        if (q !== undefined && q.connected && q.id === seatPadId[k] && !seated('gamepad', i)) moved = i;
      }
      if (moved >= 0) {
        const nd = pads[moved]!;
        if (k === 0) {
          p1Device = nd;
          padIndex = moved;
          player.setDevice(nd);
        } else {
          extraDevices[k - 1] = nd;
          extras[k - 1]!.setDevice(nd);
        }
        host.log(`[partida] sofá: o controle do P${seatNum[k]! + 1} voltou (controle ${moved + 1})`);
        menuOwnerFor(paused ? pausedBy : 0);
        continue;
      }
      if (lost < 0) lost = k;
    }
    if (lost === lostSeat) return;
    const was = lostSeat;
    lostSeat = lost;
    if (lost >= 0) {
      host.log(`[partida] sofá: controle do P${seatNum[lost]! + 1} desconectado`);
      // M4 (fase 3): a pausa abre na página Jogadores (A em outro controle fica no lugar dele).
      if (!paused) pause();
      if (paused && (pausePage === 'main' || pausePage === 'players')) openPlayers();
    } else if (was >= 0 && paused) {
      if (pausePage === 'main') pauseMain();
      else if (pausePage === 'players') openPlayers();
    }
  }

  // --- M4 (fase 3): a página Jogadores da pausa ---
  /** Linhas da página (pré-alocadas; a página só é refeita quando algo muda). */
  const seatLines: { player: number; state: PlayerSeatLine['state']; pad: number }[] = [0, 1, 2, 3].map((player) => ({
    player,
    state: 'free',
    pad: -1,
  }));
  /** Há um bot no lugar do qual alguém pode entrar. */
  function botSeatFree(): boolean {
    for (const s of recipeSlots) if (s.bot !== null && seatOf(s.controller) < 0 && seatableBot(s.team)) return true;
    return false;
  }
  /** M6 (fase 6b): no Bobo Zombies, só o bot de apoio (time 0) cede o lugar (o time 1 da Horda armada é a horda). */
  function seatableBot(team: number): boolean {
    return !zombiesMode || team === 0;
  }
  /** Abre (ou refaz) a página: a pausa passa a ser do P1. */
  function openPlayers(): void {
    pausePage = 'players';
    pausedBy = 0;
    menuOwnerFor(0);
    for (const line of seatLines) {
      const k = seatNum.indexOf(line.player);
      const d = k >= 0 ? seatDevice(k) : null;
      line.state = k < 0 ? 'free' : k === lostSeat ? 'lost' : d !== null && d.kind === 'gamepad' ? 'pad' : 'keyboard';
      line.pad = line.state === 'pad' && d !== null && d.kind === 'gamepad' ? d.index : -1;
    }
    pauseMenu.setRoot(
      playersScreen.build({
        seats: seatLines,
        lost: lostSeat >= 0 ? (seatNum[lostSeat] ?? -1) : -1,
        canJoin: extras.length < 3 && botSeatFree(),
        canLeave: extras.length > 0,
      }),
    );
  }
  /** O controle `d` passa a ser o do assento `k`, cujo controle caiu (Joy-Con que mudou de índice, outro controle). */
  function takeSeat(k: number, d: DeviceBinding & { kind: 'gamepad' }, raw: Readonly<RawInputState>): void {
    if (k === 0) {
      p1Device = d;
      padIndex = d.index;
      player.setDevice(d);
    } else {
      extraDevices[k - 1] = d;
      extras[k - 1]!.setDevice(d);
    }
    seatPadId[k] = raw.gamepads[d.index]?.id ?? '';
    lostSeat = -1;
    host.log(`[partida] sofá: o P${seatNum[k]! + 1} agora joga no controle ${d.index + 1}`);
  }
  /**
   * A entrada da página além do menu (que é do P1): A num controle livre fica no lugar de quem caiu ou entra no meio; B
   * no controle de um P2–P4 sai do sofá. Devolve `true` quando algo mudou (o menu não lê este frame: o A que sentou
   * alguém não vira Continuar).
   */
  function playersInput(raw: Readonly<RawInputState>): boolean {
    const menu = frameMenu;
    if (menu === null) return false;
    let changed = false;
    for (let k = seatCtrl.length - 1; k >= 1; k--) {
      const d = seatDevice(k);
      if (d === null || k === lostSeat || !menu.pressedBy(d, 'back')) continue;
      leaveSeat(k);
      changed = true;
    }
    for (let i = 0; i <= MAX_GAMEPADS; i++) {
      const pad = i < MAX_GAMEPADS;
      const d = pad ? pads[i]! : keyboard;
      if (pad && raw.gamepads[i]?.connected !== true) continue;
      if (seated(d.kind, i) || !menu.pressedBy(d, 'confirm')) continue;
      const lostDevice = lostSeat >= 0 ? seatDevice(lostSeat) : null;
      if (lostSeat >= 0 && d.kind === 'gamepad' && lostDevice !== null && lostDevice.kind === 'gamepad') {
        takeSeat(lostSeat, d, raw);
        changed = true;
      } else if (lostSeat < 0 && extras.length < 3) {
        const before = extras.length;
        joinMidMatch(d);
        if (extras.length > before) changed = true;
      }
    }
    if (changed) openPlayers();
    return changed;
  }
  /** A pausa do sistema (dock↔portátil, HOME, sleep): na LOCAL EDITION, abre a página Jogadores (GDD §3.6). */
  function systemPause(): void {
    const was = paused;
    pause();
    if (!paused || host.localEdition !== true || !couch) return;
    if (!was || pausePage === 'main') openPlayers();
  }

  /** M3 (fase 1c): o assento que pausou passa a ser o dono dos menus; ao continuar, volta o P1. */
  function menuOwnerFor(k: number): void {
    if (!couch || frameMenu === null) return;
    const d = seatDevice(k) ?? p1Device;
    if (d !== null) frameMenu.setOwner(d);
  }

  /**
   * RF (o Royale de faca): a próxima e a anterior arma pulam os slots vazios (`scene/usable-slots.ts`). M13 (C1): em
   * todo modo (no Zombies sem primária, um aperto em quatro do "próxima arma" caía no slot vazio e não trocava nada), e
   * o que usar perto da vista do jogador (`use-ready.ts`: o toque do botão da esquerda do controle usa).
   */
  function syncUsableSlots(m: InputMapper, controller: number): void {
    if (controller < 0) return;
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(controller));
    // Caído, só a da mão: a faca e a próxima arma não mudam o pedido (de pé, ele volta para a arma que usava).
    const downed = e >= 0 && e < v.count && (v.flags[e]! & ENTITY_FLAG.downed) !== 0;
    m.setUsableSlots(downed ? 1 << m.weapon : usableSlotMask(v, e));
    // M14: as escolhas que a sim (no online, o host) já tem: o pedido de arma se repete até aparecer aqui. No Treino e no
    // BoboStrike não: lá o pedido age na borda (a arma na mão, a compra).
    if (e >= 0 && e < v.count && !strikeMode && recipe.mode !== 'training') {
      m.confirmWeapons(v.primaryChoice[e]!, v.secondaryChoice[e]!, v.meleeChoice[e]!);
    }
    const seat = seatOf(controller);
    m.setUseReady(seat >= 0 ? (seatUseReady[seat] as UseReadyMode) : USE_READY.none);
  }

  /**
   * Teste do sofá: os jogadores 2..4 no quadro (mira, assistência e o `+` que pausa). Pausado, só os botões: a mira
   * fica onde estava. Devolve se algum deles apertou pausa.
   */
  function updateExtras(raw: RawInputState, dt: number, frozen: boolean, pausedNow: boolean): number {
    let pauser = -1;
    for (let k = 0; k < extras.length; k++) {
      const m = extras[k]!;
      const yaw0 = m.yaw;
      const pitch0 = m.pitch;
      if (pausedNow || frozen) {
        m.update(raw, 0);
        m.setAngles(yaw0, pitch0);
      } else {
        const st = extraAssists[k]!;
        // M12 (fase 6): a fricção da assistência vezes o ADS pelo zoom.
        const scale = aimAssistBefore(m, seatCtrl[k + 1]!, st) * adsAimScale(m, seatCtrl[k + 1]!);
        syncUsableSlots(m, seatCtrl[k + 1]!);
        m.update(raw, dt, scale);
        aimAssistAfter(dt, m.yaw !== yaw0 || m.pitch !== pitch0, m, st);
      }
      if (m.wasPressed('pause') && pauser < 0) pauser = k + 1;
    }
    return pauser;
  }

  // M2 (fase 4h): dicas de 1 linha (gameplay.md §2.5): só na partida de verdade, nas 2 primeiras partidas do aparelho
  // e com "Dicas" ligado nos Ajustes; cada uma no máximo 1 vez (o `stats@1` lembra). M13 (Q4): também nas 2 depois do
  // "Rever as dicas", sempre no Training (as que faltam), e no sofá por vista: cada jogador (pelo número, P1–P4) vê as
  // dicas dele, com o botão do controle dele.
  const tipsOn =
    request.kind === 'play' &&
    humans > 0 &&
    host.settings.current.accessibility.tips &&
    tipsActive(host.stats.current, recipe.mode === 'training');
  const seatTips = [0, 1, 2, 3].map(() => createTips(tipsOn, host.stats.current.onboarding.tipsSeen));
  /** A dica do jogador que está no assento `k` (pelo número dele: quem sai e volta mantém as suas). */
  const tipsOfSeat = (k: number): TipsState => seatTips[seatNum[k] ?? 0] ?? seatTips[0]!;
  const tipSignals = createTipSignals();
  const tipAssist = createAimAssistState();
  /** O perfil do jogador da vez (o `canShow` das dicas, sem criar função por quadro). */
  let tipProfile: ControlProfile = player.profile;
  const tipCanShow = (id: TipId): boolean => profileBindings(tipProfile, TIPS[id].action).length > 0;
  /** M13 (Q4): há bots aliados (as ordens); a arma do começo de cada jogador e se ele já trocou. */
  const tipSlots = expandRecipe(recipe, humans);
  const tipMyTeam = tipSlots.find((h) => h.controller === me)?.team ?? 0;
  const tipAllyBots = !ffa && !royaleMode && tipSlots.some((sl) => sl.bot !== null && sl.team === tipMyTeam);
  const tipWeapon0 = new Int32Array(4).fill(-1);
  const tipSwitched = new Uint8Array(4);
  const seatMapper = (k: number): InputMapper => (k === 0 ? player : (extras[k - 1] ?? player));
  /** O nome da tecla da dica de cada jogador, refeito só quando a dica ou o perfil mudam. */
  const tipLabelId: (TipId | null)[] = [null, null, null, null];
  const tipLabelProfile: (ControlProfile | null)[] = [null, null, null, null];
  const tipKeys = ['', '', '', ''];
  const tipTexts = ['', '', '', ''];
  /** M4 (fase 4a): o botão de face da dica como glifo (0 baixo, 1 direita, 2 esquerda, 3 cima), ou -1. */
  const tipGlyphs = new Int8Array(4).fill(-1);
  function refreshTipLabel(k: number): void {
    const n = seatNum[k] ?? 0;
    const id = tipsOfSeat(k).current;
    const profile = seatMapper(k).profile;
    if (id === null || (id === tipLabelId[n] && profile === tipLabelProfile[n])) return;
    tipLabelId[n] = id;
    tipLabelProfile[n] = profile;
    const sources = profileBindings(profile, TIPS[id].action);
    const src = sources[0];
    // M13 (Q4): a dica já diz "segure" quando é de segurar (sem o "(segurar)" do nome da tecla).
    tipKeys[n] = src !== undefined ? bindingLabel(src.hold === true ? { ...src, hold: false } : src) : '';
    tipGlyphs[n] = src !== undefined && src.device === 'padButton' && !src.hold ? FACE_GLYPHS.indexOf(src.button) : -1;
    // M13 (Q2): no Switch, a letra da Nintendo na tecla no lugar da cruz genérica (M13, Q4: por jogador).
    if (tipGlyphs[n]! >= 0 && platform.id === 'switch' && src !== undefined && src.device === 'padButton') {
      tipKeys[n] = switchFaceLetter(src.button);
      tipGlyphs[n] = -1;
    }
    tipTexts[n] = t(TIPS[id].textKey);
  }
  function updateTips(dt: number): void {
    for (let k = 0; k < seatCtrl.length; k++) updateSeatTips(k, dt);
  }
  function updateSeatTips(k: number, dt: number): void {
    const tips = tipsOfSeat(k);
    if (tips.pending.size === 0 && tips.current === null) return;
    const n = seatNum[k] ?? 0;
    const mp = seatMapper(k);
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(seatCtrl[k]!));
    if (e >= v.count) return;
    const fl = e >= 0 ? v.flags[e]! : 0;
    tipSignals.alive = e >= 0 && v.alive[e] === 1 && (fl & ENTITY_FLAG.dead) === 0;
    tipSignals.farEnemy = false;
    tipSignals.magEmpty = false;
    tipSignals.allyBots = tipAllyBots;
    // Refino R2 (#79): com granada no slot e o pente de granadas cheio (ainda não jogou nenhuma).
    const kT = e * WEAPON_SLOT_COUNT + WEAPON_SLOT.throwable;
    const nade = e >= 0 ? weaponDef(v.loadout[kT]!) : null;
    tipSignals.grenadeUnused =
      nade !== null && nade.fire === WEAPON_FIRE.thrown && v.slotClip[kT] === nade.clipSize && v.cookTicks[e]! < 0;
    // M13 (Q4): a primária e a secundária no bolso e a mesma arma na mão desde o começo.
    const w = v.weapon[e]!;
    if (tipSignals.alive) {
      if (tipWeapon0[n]! < 0) tipWeapon0[n] = w;
      else if (w !== tipWeapon0[n]) tipSwitched[n] = 1;
    }
    const o4 = e * WEAPON_SLOT_COUNT;
    tipSignals.weaponUnswitched =
      tipSwitched[n] === 0 &&
      weaponDef(v.loadout[o4 + WEAPON_SLOT.primary]!) !== null &&
      weaponDef(v.loadout[o4 + WEAPON_SLOT.secondary]!) !== null;
    if (tipSignals.alive) {
      const speed = Math.hypot(v.velocity[e * 3]!, v.velocity[e * 3 + 2]!);
      tipSignals.moving = speed > 1 && (fl & ENTITY_FLAG.onGround) !== 0;
      tipSignals.sprinting = (fl & ENTITY_FLAG.sprinting) !== 0;
      const held = weaponDef(w);
      tipSignals.magEmpty =
        held !== null &&
        held.clipSize > 0 &&
        held.fire !== WEAPON_FIRE.thrown &&
        heldClip(v, e) === 0 &&
        heldReserve(v, e) > 0 &&
        (fl & ENTITY_FLAG.reloading) === 0;
      // Inimigo longe na mira (sem ADS): o cone da assistência no nível 1, só enquanto a dica do ADS espera.
      if (tips.pending.has('ads') && (fl & ENTITY_FLAG.ads) === 0) {
        const a = driver.alpha;
        const o = e * 3;
        const ex = v.prevPosition[o]! + (v.position[o]! - v.prevPosition[o]!) * a;
        const ey = v.prevPosition[o + 1]! + (v.position[o + 1]! - v.prevPosition[o + 1]!) * a + viewEyeHeight(v, e, fl);
        const ez = v.prevPosition[o + 2]! + (v.position[o + 2]! - v.prevPosition[o + 2]!) * a;
        findAimAssist(v, e, ffa, ex, ey, ez, mp.yaw, mp.pitch, 1, a, far, tipAssist);
        const j = tipAssist.target;
        if (j >= 0) {
          const dx = v.position[j * 3]! - ex;
          const dz = v.position[j * 3 + 2]! - ez;
          tipSignals.farEnemy = dx * dx + dz * dz > TIP_RULES.farM * TIP_RULES.farM;
        }
      }
    }
    tipProfile = mp.profile;
    const started = stepTips(tips, tipSignals, dt, tipCanShow);
    if (started !== null) {
      host.stats.tipSeen(started);
      host.log(`[partida] dica: ${started} (P${n + 1})`);
    }
  }

  function pause(seat = 0): void {
    // M14: os laços (o secador, o motor) só param dentro do `frame()`: já pausada, ou no resultado, uma pausa da
    // plataforma (a aba trocada, o celular em pé, o erro) também para os frames, e eles ficariam soando.
    matchSound.arsenal.silence();
    if (paused || disposed || (humans === 0 && !aquarium) || resultShown) return;
    paused = true;
    pausedBy = seat > 0 && seat < seatCtrl.length ? seat : 0;
    menuOwnerFor(pausedBy);
    quitGuard.reset();
    matchSound.silence();
    // M2 (fase 5f): refeita ao abrir (calibrando, o item é "Pular calibração").
    if (pausePage === 'main') pauseMain();
    // M13 (Q2, revisão): a pausa do P2–P4 abre no Continuar (o foco lembrado do Trocar de time trocava de novo sem querer).
    if (pausedBy > 0) pauseMenu.focus(PAUSE_ACTION.resume);
    // M9 (fase 5): pausar com uma ferramenta do dono armada desarma e abre a página dela (para escolher outra).
    if (ownerTools !== null && ownerTools.armed !== OWNER_NO_TOOL && pausedBy === 0) {
      ownerTools.cancel();
      player.release('ads');
      ownerTools.openTools();
      pauseMenu.focus(null);
      ownerPage();
    }
  }

  // --- M5 (fase 5a): o host online ausente (só no cliente) ---
  let hostAwayText = '';
  /** Os segundos que a faixa mostra (o texto só é refeito quando eles mudam). */
  let hostAwayShown = -2;
  /**
   * 1x por frame no cliente online: a faixa "O host saiu do jogo"; no PvP, a contagem de 10 s e, sem o host, o
   * resultado do último snapshot (tecnico.md §13.4). No coop, a partida espera (a predição já parou no `net`).
   */
  function checkHostAway(): void {
    const absent = driver.hostAbsentS;
    if (absent <= 0) {
      hostAwayText = '';
      hostAwayShown = -2;
      return;
    }
    if (resultShown) return;
    // Só o aviso do host conta os 10 s do PvP: o silêncio sozinho pode ser a minha conexão caindo (aí a sala tenta
    // voltar, e a partida não deve acabar antes).
    const coop = waitsForHost(recipe.mode) || !driver.hostAwayNotified;
    // M13 (Q2): sem o aviso do host é só silêncio (a conexão, a minha ou a dele): "Sem sinal do host", e não "saiu".
    const silent = !driver.hostAwayNotified;
    const left = silent ? -3 : coop ? -1 : Math.max(0, Math.ceil(HOST_AWAY_END_S - absent));
    if (left !== hostAwayShown) {
      if (hostAwayShown === -2)
        host.log(`[partida] host ausente (${silent ? 'sem sinal' : coop ? 'espera' : 'PvP: 10 s'})`);
      hostAwayShown = left;
      hostAwayText = silent ? t('match.hostSilent') : coop ? t('match.hostAway') : t('match.hostAwayEnds', { s: left });
    }
    if (!coop && absent >= HOST_AWAY_END_S && humans > 0) {
      host.log('[partida] o host não voltou em 10 s: resultado do último snapshot');
      hostAwayText = '';
      showResult(true);
    }
  }

  // --- M13 (Q2): a espera do loading (online) e o ping do amigo ---
  /** O que a plaquinha diz enquanto a partida espera: -2 = nada, -1 = o host, ≥ 0 = o controlador que carrega. */
  let netWaitKey = -2;
  let netWaitText = '';
  function refreshNetWait(): void {
    const c = driver.waitingFor;
    const key = c >= 0 ? c : driver.waitingHost ? -1 : -2;
    if (key === netWaitKey) return;
    netWaitKey = key;
    netWaitText =
      key >= 0
        ? t('match.waitLoad' as StringKey, { name: names[key] ?? '?' })
        : key === -1
          ? t('match.waitHost' as StringKey)
          : '';
    if (key >= 0) host.log(`[partida] esperando ${names[key] ?? '?'} carregar`);
    else if (key === -1) host.log('[partida] esperando o host');
  }
  /** O ping do amigo online (ms; -1 no host, fora do online ou antes da 1ª medida). */
  function pingMs(): number {
    return request.online?.role === 'client' ? (driver.net?.pingMs ?? -1) : -1;
  }
  let pingShown = -1;
  let pingText = '';
  /** "Ping 80 ms" (de 10 em 10 ms; refeita só quando o número muda), ou `''`. */
  function pingLine(): string {
    const raw = pingMs();
    if (raw < 0) return '';
    const ms = Math.round(raw / 10) * 10;
    if (ms !== pingShown) {
      pingShown = ms;
      pingText = t('pause.ping' as StringKey, { n: ms });
    }
    return pingText;
  }

  // --- M4 (fase 3): a bateria (Switch; P5: o nível na pausa e um aviso só abaixo de 20%, sem carregar) ---
  let batteryWarned = false;
  let batteryCheckS = 0;
  let batteryNoticeS = 0;
  let batteryNotice = '';
  /** A linha da pausa ("Bateria 64%"), ou `''` sem leitura. */
  function batteryLine(): string {
    const b = host.battery?.() ?? null;
    if (b === null) return '';
    return t(b.charging ? 'pause.batteryCharging' : 'pause.battery', { n: Math.round(b.level * 100) });
  }
  /** A cada 5 s da partida: abaixo de 20% e sem carregar, o aviso aparece uma vez (na vista do P1). */
  function checkBattery(dt: number): void {
    if (batteryNoticeS > 0) batteryNoticeS = Math.max(0, batteryNoticeS - dt);
    if (batteryWarned || !host.battery || humans === 0) return;
    batteryCheckS -= dt;
    if (batteryCheckS > 0) return;
    batteryCheckS = BATTERY_CHECK_S;
    const b = host.battery();
    if (b === null || b.charging || b.level >= BATTERY_LOW) return;
    const n = Math.round(b.level * 100);
    batteryWarned = true;
    batteryNoticeS = BATTERY_NOTICE_S;
    batteryNotice = t('match.batteryLow', { n });
    host.log(`[partida] bateria em ${n}% sem carregar: aviso`);
  }

  // --- M8 (fase 5): o Diretor de Partida (o ajuste vem do diretor dos bots; o cliente online não tem: sem linha) ---
  let directorShown = Number.NaN;
  /** O ajuste de agora (quartos de nível) ou `null` com o Diretor desligado. */
  function directorShift(): number | null {
    return driver.director?.directorShift() ?? null;
  }
  /** A linha da pausa, ou `''` com o Diretor desligado. */
  function directorPauseLine(): string {
    const shift = directorShift();
    if (shift === null) return '';
    const goal = t(`director.goal.${recipe.director?.goal ?? 'balanced'}` as StringKey);
    return t('director.pause', { goal, shift: directorShiftText(shift) });
  }
  /** A linha do placar: refeita só quando o ajuste muda (a cada 30 s no máximo). */
  function refreshDirectorNote(): void {
    const shift = directorShift();
    if (shift === null) {
      scoreboard.note = '';
      return;
    }
    if (shift === directorShown) return;
    directorShown = shift;
    scoreboard.note = t('director.badge', { shift: directorShiftText(shift) });
  }

  /** Refino R4: o foco com que a pausa foi montada (a frase de ajuda é dele). */
  let pauseMainFocus: string | null = null;
  function pauseMain(): void {
    pausePage = 'main';
    pauseMainFocus = pauseMenu.focusedId;
    const st = {
      ...pauseState,
      calibrating: calibration !== null,
      player: seatNum[pausedBy] ?? 0,
      lost: lostSeat >= 0 ? (seatNum[lostSeat] ?? -1) : -1,
      // O item Jogadores é da LOCAL EDITION (na web, a página abre sozinha quando um controle cai). M13 (Q2): na web
      // também, com o P1 fora do toque (quem joga no celular não tem controle para sentar ninguém).
      players: couch && (host.localEdition === true || device !== 'touch'),
      // M13 (Q2): o P2–P4 troca de time daqui; o amigo online vê o ping.
      switchTeam: pausedBy > 0 && teamSwitchAllowed() && switchTarget(pausedBy) >= 0,
      ping: pingLine(),
      battery: batteryLine(),
      director: directorPauseLine(),
      // M9 (fase 5): as Ferramentas do Dono (o Sandbox), no alto da pausa do P1.
      owner: ownerTools !== null,
      // R37: no toque (os alvos de 44 px esticam a coluna), sem o título: ele cobria a linha do placar ou do Treino.
      compact: device === 'touch',
      quitArmed: quitGuard.armed,
      // M7 (fase 9): os itens do Aquário (a velocidade, assumir e voltar a assistir).
      ...(aquarium
        ? {
            items: aquariumPauseItems({
              speed: aquariumSpeedText(aqSpeed),
              piloting: pilot >= 0,
              canTake: aqFollowed() >= 0 && livingBobo(sim.view(), aqFollowed()),
              list: aqList,
              challenge: pauseState.challenge,
            }),
          }
        : {}),
      // M13 (Q1a): no Treino, o "Zerar números" depois do Calibrar mira.
      ...(training && !aquarium
        ? {
            items: brief.trainingPauseItems(calibration !== null, couch && host.localEdition === true),
            // M13 (Q1b): o "Trocar arma" no canto de cima.
            corner: brief.TRAINING_WEAPON_CORNER,
          }
        : {}),
    };
    const help =
      (aquarium && !quitGuard.armed ? aquariumPauseHelp(pauseMainFocus) : null) ??
      (training && !quitGuard.armed ? brief.trainingPauseHelp(pauseMainFocus) : null) ??
      pauseHelp(pauseMainFocus, st);
    pauseMenu.setRoot(pauseScreen.build({ ...st, help }));
  }

  /** M9 (fase 5): a página das Ferramentas do Dono (ou a dos modificadores), montada pelo `owner-tools`. */
  let ownerFocus: string | null = null;
  function ownerPage(): void {
    pausePage = 'owner';
    ownerFocus = pauseMenu.focusedId;
    pauseMenu.setRoot(ownerTools!.build(ownerFocus));
  }
  /** Uma navegação da página do dono: armou (fecha a pausa), voltou à pausa ou mudou um valor (refaz a página). */
  function ownerPageAction(nav: MenuNavigation): void {
    const tools = ownerTools!;
    const before = tools.page;
    const r = tools.action(nav);
    if (r === 'resume') {
      resume();
      ownerArmed();
    } else if (r === 'back') {
      // O foco volta para o item das ferramentas na pausa.
      pauseMenu.focus('owner');
      pauseMain();
    } else if (r === 'rebuild') {
      // Trocou de página: o foco vai para o inicial dela (o último item usado).
      if (tools.page !== before) pauseMenu.focus(null);
      ownerPage();
    } else if (pauseMenu.focusedId !== ownerFocus) ownerPage();
  }

  /** M13 (Q1b, revisão): a mesma arma pedida de novo: o pedido depois que a sim passou do tick do 0. */
  let trainingRepick = 0;
  let trainingRepickTick = 0;
  /**
   * M13 (Q1b): a página "Trocar arma" do Treino, com a arma da mão em destaque. M14 (E): as dos três slots, em classe →
   * arma; a ficha e a coluna das armas seguem o foco (`trainingFocus`).
   */
  let trainingFocus: string | null = null;
  function trainingState(): TrainingWeaponState {
    const v = sim.view();
    const e = humans > 0 ? entityIndex(sim.controllerEntity(me)) : -1;
    const alive = e >= 0 && e < v.count;
    const list = picks.picker.list(choicesOf(alive ? v.team[e]! : 0));
    return {
      codes: list.choices.flat(),
      nameOf: (c) => weaponNames[c] ?? '',
      captionOf: (c) => primaryCaption(c, weaponCategories[c] ?? '', false, infiniteAmmo),
      held: alive ? v.weapon[e]! : -1,
      lastOf: (cls) => picks.memory?.last(seatNum[0] ?? 0, cls) ?? -1,
      focus: trainingFocus,
    };
  }
  function openTrainingWeapon(focus: string | null = null): void {
    pausePage = 'trainingWeapon';
    trainingFocus = focus;
    pauseMenu.setRoot(trainingWeaponPage(trainingState()));
  }
  /** M13 (Q1b): o espaço livre da vista do P1 para os alvos da calibração (sem a coluna dos botões de toque). */
  const calibrationRoom = { tanLeft: 1, tanRight: 1, tanUp: 0.4, tanDown: 0.4 };
  function startCalibration(): void {
    const r = layout?.rects[0];
    const touchLayout = device === 'touch' ? player.profile.touch : null;
    const reserve =
      touchLayout !== null ? hf.touchBounds(touchLayout, platform.graphics.pixelRatio, touchArea).reserve : 0;
    const leftHand = touchLayout?.leftHanded === true;
    if (r !== undefined) {
      calibrationFit(
        slots[0]!.desc.camera.fovY,
        r.width,
        r.height,
        leftHand ? reserve : 0,
        leftHand ? 0 : reserve,
        calibrationRoom,
      );
    }
    calibration = createCalibration(player.yaw, player.pitch, calibrationRoom);
    calibrationUndo = null;
    host.log('[partida] calibrar mira: começou');
  }

  /** Fim da calibração: aplica o ajuste na sensibilidade do dispositivo (na hora) e mostra o resultado, com Desfazer. */
  function finishCalibration(): void {
    const st = calibration!;
    calibration = null;
    lastTraining = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
    const factor = calibrationFactor(st);
    const before = host.settings.current;
    const c = before.controls[device];
    const from = c.sensitivity;
    const range = SETTINGS_RANGES.sensitivity;
    const to = Math.max(range.min, Math.min(range.max, Math.round(from * factor * 100) / 100));
    let message: string;
    if (to === from) message = t('calibrate.same', { from });
    else {
      calibrationUndo = before;
      host.settings.save({ ...before, controls: { ...before.controls, [device]: { ...c, sensitivity: to } } });
      applySettings();
      message = t(factor < 1 ? 'calibrate.lower' : 'calibrate.higher', { from, to });
    }
    host.log(`[partida] calibrar mira: ×${from} → ×${to} (passou ${st.overshoots}, não chegou ${st.undershoots})`);
    pause();
    pausePage = 'calibrated';
    pauseMenu.setRoot(calibratedScreen.build({ message, changed: calibrationUndo !== null }));
  }

  /** M2 (fase 4f): a página de Ajustes da pausa (Controles, Botões, Vídeo, Acessibilidade), que vale na hora. */
  let pauseSettingsTab = 0;
  let pauseSettingsDevice: DeviceKind = device;
  let pauseNote = '';
  /** M2 (fase 4f, parte 2): a captura do novo botão de uma ação (aba Botões). */
  const capture = createBindingCapture();
  let capturing: RemapAction | null = null;
  /** Refino R3c: o foco com que a página foi montada (a frase de ajuda é dele). */
  let pauseHelpFocus: string | null = null;
  /** M13 (Q4): os dispositivos que existem e o "Padrão desta aba" apertado uma vez. */
  const pauseDevices = controlDevices(platform);
  let pauseResetArmed = false;
  const pauseCtx = (): SettingsContext => ({
    devices: pauseDevices,
    resetArmed: pauseResetArmed,
    systemReducedMotion: platform.features.reducedMotion,
    // Revisão: o teto de 110% da HUD vale jogando no toque (o dispositivo ativo da partida).
    touchHud: device === 'touch',
  });
  function pauseSettings(): void {
    const tab = PAUSE_SETTINGS_TABS[pauseSettingsTab]!;
    if (pauseResetArmed && pauseMenu.focusedId !== SETTINGS_ROW_PREFIX + TAB_RESET_ROW) pauseResetArmed = false;
    pauseHelpFocus = pauseMenu.focusedId;
    pauseMenu.setRoot(
      settingsScreen.build({
        tabs: PAUSE_SETTINGS_TABS.map((id) => SETTINGS_TAB_LABELS[id]),
        tab: pauseSettingsTab,
        rows: settingsRows(
          tab,
          host.settings.current,
          pauseSettingsDevice,
          capturing,
          platform.features.keyboardMouse,
          pauseCtx(),
        ),
        note: pauseNote,
        help: settingsHelp(PAUSE_SETTINGS_TABS, tab, pauseHelpFocus, pauseSettingsDevice),
      }),
    );
  }
  /** Fim da captura: liga a fonte nova e aplica na hora (com o aviso de troca, se houver) ou cancela. */
  function finishCapture(result: CaptureResult): void {
    if (capturing === null || result === 'none') return;
    if (result === 'cancel') pauseNote = '';
    else {
      const next = rebindSettings(
        host.settings.current,
        pauseSettingsDevice,
        capturing,
        result,
        platform.features.keyboardMouse,
      );
      if (next.doc !== host.settings.current) {
        host.settings.save(next.doc);
        applySettings();
      }
      pauseNote = next.note;
    }
    capturing = null;
    pauseSettings();
  }
  /** Leva os ajustes novos para a partida: perfis, campo de visão e tremor. */
  function applySettings(): void {
    profiles = buildProfiles();
    player.setProfile(profiles[device]);
    aqHintDevice = null;
    ownerHintDevice = null;
    for (let k = 0; k < extras.length; k++) extras[k]!.setProfile(seatProfile(seatNum[k + 1]!, extraDevices[k]!.kind));
    fovDeg = fovFromSettings();
    shakeMul = shakeFromSettings();
    reducedFx = reducedFromSettings();
    thirdPerson = thirdFromSettings();
    shoulderSide = sideFromSettings();
  }

  /** M2 (fase 6b): a troca de câmera e de ombro na partida vale para sempre (vai para os Ajustes). */
  function saveVideo(patch: Partial<VideoSettings>): void {
    const doc = host.settings.current;
    host.settings.save({ ...doc, video: { ...doc.video, ...patch } });
    applySettings();
    host.log(
      `[partida] câmera: ${thirdPerson ? '3ª' : '1ª'} pessoa, ombro ${shoulderSide > 0 ? 'direito' : 'esquerdo'}`,
    );
  }

  /**
   * M2 (fase 6b): com a vista do humano em 3ª pessoa, o tiro sai do olho na direção do ponto que o raio da câmera
   * acerta (`aimFromCamera`). A câmera fica onde o último frame a pôs, em relação ao olho do tick atual.
   */
  /** M2 (fase 6e): a retícula do jogador 1 está num inimigo vivo e à vista (o "atirar sozinho" do toque)? */
  function enemyUnderCrosshair(): boolean {
    if (humans === 0) return false;
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(me));
    const fl = v.flags[e]!;
    if (v.alive[e] !== 1 || (fl & ENTITY_FLAG.dead) !== 0) return false;
    const ex = v.position[e * 3]!;
    const ey = v.position[e * 3 + 1]! + viewEyeHeight(v, e, fl);
    const ez = v.position[e * 3 + 2]!;
    let third: ViewSlot | null = null;
    for (let i = 0; i < slots.length; i++) if (slots[i]!.controller === me && slots[i]!.third) third = slots[i]!;
    const cx = third ? ex + third.camOffX : ex;
    const cy = third ? ey + third.camOffY : ey;
    const cz = third ? ez + third.camOffZ : ez;
    const j = crosshairTarget(v, e, ex, ey, ez, cx, cy, cz, player.yaw, player.pitch, AUTO_FIRE_RANGE_M);
    return j >= 0 && (ffa || v.team[j] !== v.team[e]);
  }

  function thirdPersonAim(): boolean {
    if (humans === 0) return false;
    let slot: ViewSlot | null = null;
    for (let i = 0; i < slots.length; i++) if (slots[i]!.controller === me && slots[i]!.third) slot = slots[i]!;
    if (slot === null) return false;
    const v = sim.view();
    const e = entityIndex(sim.controllerEntity(me));
    const fl = v.flags[e]!;
    if (v.alive[e] !== 1 || (fl & ENTITY_FLAG.dead) !== 0) return false;
    const ex = v.position[e * 3]!;
    const ey = v.position[e * 3 + 1]! + viewEyeHeight(v, e, fl);
    const ez = v.position[e * 3 + 2]!;
    aimFromCamera(
      v,
      e,
      ex,
      ey,
      ez,
      ex + slot.camOffX,
      ey + slot.camOffY,
      ez + slot.camOffZ,
      player.yaw,
      player.pitch,
      thirdAim,
    );
    return true;
  }

  /** M2 (fase 2e): uma ação da pausa (Continuar, Ajustar desafio, Ajustes, Destravar, Sair) ou das páginas dela. */
  function pauseAction(nav: MenuNavigation, raw: Readonly<RawInputState>): SceneSignal {
    const a = nav.activated;
    if (pausePage === 'main') {
      // M12 (fase 3): o Sair arma no 1º aperto e sai no 2º; outra ação ou o foco fora dele desarma (a frase volta).
      const quit = quitGuard.step(a, nav.back, pauseMenu.focusedId);
      if (quit === 'armed' || quit === 'disarmed') pauseMain();
      if (quit === 'armed') return 'none';
      if (nav.back || a === PAUSE_ACTION.resume) resume();
      else if (a === PAUSE_ACTION.challenge) {
        pausePage = 'challenge';
        pauseMenu.setRoot(challengeScreen.build(currentLevel));
      } else if (a === PAUSE_ACTION.settings) {
        pausePage = 'settings';
        pauseSettingsDevice = device;
        pauseNote = '';
        pauseSettings();
      } else if (a === PAUSE_ACTION.calibrate) {
        // Calibrando: o item é "Pular calibração".
        if (calibration !== null) {
          calibration = null;
          lastTraining = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
          host.log('[partida] calibrar mira: pulou');
        } else startCalibration();
        resume();
      } else if (a === brief.TRAINING_ACTION.reset) {
        // M13 (Q1a): o Treino conta de novo a partir daqui.
        resetTrainingNumbers();
        resume();
      } else if (a === brief.TRAINING_ACTION.weapon) {
        // M13 (Q1b): a página das armas do Treino.
        openTrainingWeapon();
        return 'none';
      } else if (a === PAUSE_ACTION.unstuck) {
        unstuckPending = true;
        resume();
      } else if (a === PAUSE_ACTION.leave) {
        const k = pausedBy;
        resume();
        leaveSeat(k);
      } else if (a === PAUSE_ACTION.switchTeam) {
        const k = pausedBy;
        resume();
        switchSeatTeam(k);
      } else if (a === PAUSE_ACTION.players) {
        openPlayers();
        return 'none';
      } else if (a === PAUSE_ACTION.owner && ownerTools !== null) {
        ownerTools.openTools();
        ownerPage();
        return 'none';
      } else if (a === AQUARIUM_ACTION.speed) {
        // M7 (fase 9): a próxima velocidade (a pausa fica aberta, com o foco no item).
        aqSpeed = nextAquariumSpeed(aqSpeed, aqMaxSpeed);
        host.log(`[partida] aquário: velocidade ${aquariumSpeedText(aqSpeed)}`);
        pauseMain();
        return 'none';
      } else if (a === AQUARIUM_ACTION.list) {
        aqList = !aqList;
        resume();
      } else if (a === AQUARIUM_ACTION.take) {
        resume();
        takeBot();
      } else if (a === AQUARIUM_ACTION.watch) {
        resume();
        releaseBot();
      } else if (quit === 'quit') return request.online?.role === 'client' ? 'leave' : 'quit';
      // Refino R4: a frase de ajuda segue o foco.
      if (paused && pausePage === 'main' && pauseMenu.focusedId !== pauseMainFocus) pauseMain();
      return 'none';
    }
    if (pausePage === 'players') {
      if (a === PLAYERS_ACTION.resume) resume();
      else if (nav.back) pauseMain();
      return 'none';
    }
    if (pausePage === 'owner') {
      ownerPageAction(nav);
      return 'none';
    }
    if (pausePage === 'trainingWeapon') {
      // M13 (Q1b): a arma escolhida vai no `InputFrame.primary` e a sim do Treino a põe na mão na hora.
      // M14 (E): a secundária e o corpo a corpo também (o slot vem da arma).
      const code = a !== null ? trainingWeaponPick(a, trainingState()) : -1;
      if (code >= 0) {
        // Revisão: a mão vai para o slot da arma (com a pistola na mão, a sim voltava para ela); a sim troca na borda do
        // pedido, então a mesma arma de novo manda 0 por um passo antes (`trainingRepick`) e enche.
        const want = code + 1;
        player.setWeapon(weaponSlotOf(code));
        if (player.primary === want) {
          player.setPrimary(0);
          trainingRepick = want;
          trainingRepickTick = sim.view().tick;
        } else player.requestWeapon(weaponSlotOf(code), want);
        picks.memory?.used(seatNum[0] ?? 0, code);
        host.log(`[partida] treino: arma ${weaponNames[code] ?? ''}`);
        resume();
      } else if (nav.back || a === TRAINING_WEAPON_BACK) pauseMain();
      else if (pauseMenu.focusedId !== trainingFocus && !raw.touches.some((x) => x.active))
        openTrainingWeapon(pauseMenu.focusedId);
      return 'none';
    }
    if (pausePage === 'calibrated') {
      if (a === CALIBRATED_ACTION.undo && calibrationUndo !== null) {
        host.settings.save(calibrationUndo);
        applySettings();
      }
      calibrationUndo = null;
      if (a !== null || nav.back) resume();
      return 'none';
    }
    if (pausePage === 'challenge') {
      const level = challengeLevel(a);
      if (level !== null) {
        currentLevel = level;
        let n = 0;
        for (const team of challengeTeams) n += driver.director?.setLevel(level, team) ?? 0;
        host.log(`[partida] desafio: ${level} (${n} bots)`);
        pauseMain();
      } else if (nav.back || a === 'back') pauseMain();
      return 'none';
    }
    if (nav.tab !== 0) {
      pauseSettingsTab = (pauseSettingsTab + nav.tab + PAUSE_SETTINGS_TABS.length) % PAUSE_SETTINGS_TABS.length;
      followTab(pauseMenu, pauseSettingsTab);
      pauseNote = '';
      pauseSettings();
    } else if (nav.back || a === SETTINGS_ACTION.back) pauseMain();
    else if (a !== null && a.startsWith(SETTINGS_TAB_PREFIX)) {
      pauseSettingsTab = Number(a.slice(SETTINGS_TAB_PREFIX.length));
      pauseNote = '';
      pauseSettings();
    } else if (a !== null && a.startsWith(SETTINGS_ROW_PREFIX)) {
      const tab = PAUSE_SETTINGS_TABS[pauseSettingsTab]!;
      const id = a.slice(SETTINGS_ROW_PREFIX.length);
      const bind = tab === 'buttons' ? bindRowAction(id, pauseSettingsDevice) : null;
      if (bind !== null) {
        capturing = bind;
        capture.start(raw, pauseSettingsDevice === 'gamepad' ? 'gamepad' : 'keyboardMouse');
        pauseNote = t('settings.bind.press', { action: t(actionLabel(bind)) });
      } else {
        const next = stepSettings(tab, host.settings.current, pauseSettingsDevice, id, nav.delta, pauseCtx());
        pauseSettingsDevice = next.device;
        pauseResetArmed = next.armed;
        if (next.doc !== host.settings.current) {
          host.settings.save(next.doc);
          applySettings();
        }
        pauseNote = tab === 'buttons' && id === 'reset' ? t('settings.bind.resetDone') : '';
      }
      pauseSettings();
    }
    // Refino R3c: a frase de ajuda segue o foco (a página continua a dos Ajustes se nada acima a trocou).
    if (pausePage === 'settings' && pauseMenu.focusedId !== pauseHelpFocus) pauseSettings();
    return 'none';
  }

  /**
   * M8 (fase 4): a memória do Nêmesis depois da partida (`scene/nemesis.ts`): cada bot com quantas vezes te pegou e
   * você a ele, pelo id do documento. Devolve a linha da rivalidade quando o Nêmesis da partida é o rival guardado.
   */
  function recordNemesis(v: SimView, human: number): string {
    const tallies: MatchBotTally[] = [];
    for (const slot of expandRecipe(recipe, humans)) {
      // O lugar que um jogador do sofá assumiu (mesmo que tenha saído depois) não é bot: os abates dele não contam.
      if (slot.bot === null || everHuman.has(slot.controller)) continue;
      const e = entityIndex(sim.controllerEntity(slot.controller));
      if (e >= v.count || e >= matchStats.capacity) continue;
      // Só os do lado de lá: no FFA e na Infection (quem é infectado muda), todos; no Royale, o esquadrão é o time.
      if (!solo && !infection && v.team[e] === v.team[human]) continue;
      const c = botCopy.get(slot.controller);
      if (c === undefined) continue;
      const id = c.id;
      // O id longo demais não volta igual do save (o teto é 64): fica de fora.
      if (id.length > 48) continue;
      tallies.push({
        id,
        // M13 (Q4): a memória é DESTE bot (o id e a cópia), com o nome que ele tem na partida.
        slot: c.copy,
        name: Array.from(names[slot.controller] ?? nameOf(v, e))
          .slice(0, 24)
          .join(''),
        killedYou: matchStats.killedHuman[e]!,
        youKilled: matchStats.killedByHuman[e]!,
      });
    }
    const prev = host.stats.current.nemesis ?? null;
    const mem = updateNemesis(prev, tallies);
    if (mem !== prev) host.stats.setNemesis(mem);
    if (mem === null || !showsRivalry(mem, tallies)) return '';
    return t('result.rivalry', { name: mem.name, them: mem.killedYou, you: mem.youKilled, n: mem.matches });
  }

  /** M2 (fase 2e): monta a tela de resultado com as contas da partida (uma vez, no fim). */
  /** M2 (fase 4e): o que o resultado mostra (para refazer a tela ao salvar o preset). */
  let resultData: ResultScreenData | null = null;
  /**
   * M13 (Q4): a partida já foi para o `stats@1` (a que sai antes do resultado soma só o tempo, no `dispose`); o portão
   * do hover do resultado (o foco abria no botão debaixo do ponteiro parado) e a tela apertada (toque, tela baixa).
   */
  let matchRecorded = false;
  const resultGate = createHoverGate();
  let resultTightNow = false;
  /**
   * M13 (Q4): uma linha por jogador local do sofá (o símbolo e a cor do número do jogador, como a vista e o minimapa:
   * com o P2 saindo no meio, o P3 continua com a cor e o ■ dele; o MVP em âmbar).
   */
  function couchResultRows(v: SimView, mvp: number): CouchResultRow[] {
    const rows: CouchResultRow[] = [];
    for (let k = 0; k < seatCtrl.length; k++) {
      const r = localRows(matchStats, v, [entityIndex(sim.controllerEntity(seatCtrl[k]!))])[0];
      if (r === undefined) continue;
      const num = seatNum[k] ?? k;
      rows.push({
        seat: num,
        name: nameOf(v, r.entity),
        color: PLAYER_COLORS[num] ?? COLORS.texto,
        kills: r.kills,
        deaths: r.deaths,
        accuracy: r.accuracy >= 0 ? `${r.accuracy}%` : t('result.noAccuracy'),
        streak: r.streak,
        ...(r.entity === mvp ? { best: true } : {}),
        ...(gg !== null ? gg.couch(r.entity, v.tick) : {}),
      });
    }
    return rows;
  }
  /**
   * M13 (Q4): o título do sofá quando os locais não jogam juntos: no FFA, quem venceu ("P2 venceu"); nos times, o time
   * que venceu ("Laranja venceu"). `''` = os locais num time só (fica o Vitória/Derrota de sempre).
   */
  function couchWinnerTitle(v: SimView, winner: number): string {
    if (solo) return winner >= 0 ? t('result.ffaWinner', { name: nameOf(v, winner) }) : t('result.draw');
    if (ownTeamOfLocals() >= 0) return '';
    const w = v.match.winnerTeam;
    return w >= 0 && w < recipe.teams.length ? t('result.ffaWinner', { name: teamName(recipe, w) }) : t('result.draw');
  }
  /** M12 (fase 2): há quanto tempo (s) o resultado está na tela (-1 = não está) e a precisão dele (para contar). */
  let resultAge = -1;
  let resultAccuracy = -1;
  /**
   * M12 (fase 2): a tela do resultado como ela está agora: nos primeiros 0,5 s os botões travados e esmaecidos (o
   * pulo e o agachar que vinham da partida acionavam o "De novo"); nos primeiros 0,4 s os 3 números contando de 0.
   */
  /** Revisão: a chave da última tela montada (trava e os 3 números): só refaz a árvore quando algo dela muda. */
  const resultBuilt = new Int32Array(6).fill(-1);
  /** M13 (Q2): o amigo online volta sozinho para a sala depois disto no resultado (o host pode começar a próxima). */
  // Revisão: 12 s (menos que os 15 s que o host espera um amigo carregar); e a sala que volta ao lobby traz ele na hora.
  const ONLINE_RETURN_S = 12;
  /** Os segundos que faltam para o amigo voltar à sala (-1 = não volta sozinho: o host, o sofá, o solo). */
  function onlineReturnLeft(): number {
    return request.online?.role === 'client' && resultAge >= 0
      ? Math.max(0, Math.ceil(ONLINE_RETURN_S - resultAge))
      : -1;
  }
  function rebuildResult(): void {
    const locked = resultAge >= 0 && resultAge < hf.HUD_FEEL.resultLockS;
    const p = resultData !== null ? hf.resultCount(resultAge, reduceFx()) : 1;
    const kills = resultData !== null ? Math.round(resultData.kills * p) : 0;
    const streak = resultData !== null ? Math.round(resultData.bestStreak * p) : 0;
    const accuracy = resultAccuracy >= 0 ? Math.round(resultAccuracy * p) : -1;
    const back = onlineReturnLeft();
    const k = resultBuilt;
    const tight = resultTightNow ? 1 : 0;
    if (
      k[0] === (locked ? 1 : 0) &&
      k[1] === kills &&
      k[2] === streak &&
      k[3] === accuracy &&
      k[4] === back &&
      k[5] === tight
    ) {
      return;
    }
    k[0] = locked ? 1 : 0;
    k[1] = kills;
    k[2] = streak;
    k[3] = accuracy;
    k[4] = back;
    k[5] = tight;
    // M13 (Q4, revisão): a cópia com o `tight` só depois da chave (sem criar objeto nos quadros em que nada mudou).
    const d = resultData === null ? null : resultTightNow ? { ...resultData, tight: true } : resultData;
    // M13 (Q2): "Voltando à sala em 20 s" embaixo do Voltar à sala (o amigo online).
    const ret = back >= 0 ? { onlineReturn: t('result.backToRoomIn', { s: back }) } : {};
    if (d !== null) {
      resultMenu.setRoot(
        resultScreen.build(
          p >= 1 && !locked
            ? { ...d, ...ret }
            : {
                ...d,
                ...ret,
                locked,
                kills,
                bestStreak: streak,
                accuracy: accuracy >= 0 ? `${accuracy}%` : d.accuracy,
              },
        ),
      );
    } else if (zombiesData !== null) {
      resultMenu.setRoot(zombiesResultScreen.build({ ...zombiesData, ...ret, ...(locked ? { locked } : {}) }));
    }
  }
  /** O relógio do resultado: refaz a tela só quando um número que conta ou a trava mudam. */
  function stepResult(dt: number): void {
    if (resultAge < 0) return;
    const before = resultAge;
    resultAge += dt;
    if (
      before < hf.HUD_FEEL.resultLockS ||
      (resultData !== null && before < hf.HUD_FEEL.resultCountS) ||
      onlineReturnLeft() !== resultBuilt[4]
    ) {
      rebuildResult();
    }
  }
  /** M13 (Q1a, revisão): o que a gravação da partida devolveu (os recordes batidos e a rivalidade); `null` = não gravou. */
  let recordedMatch: { readonly breaks: RecordBreaks; readonly rivalry: string } | null = null;
  /** M13 (Q4): os totais do `stats@1` de antes desta partida (a média e a 1ª partida do resultado). */
  let totalsBefore = host.stats.current.totals;
  let versusBefore = host.stats.current.versus;
  /**
   * M2 (fase 4g): a partida vai para o `stats@1` (o bench não tem humano). Rodada 8 (D5): em tela dividida, todos os
   * jogadores locais somados (os humanos são os controladores 0..humans-1). M13 (Q1a, revisão): uma vez só; no Royale
   * offline, quando o último local sai (assistindo depois, sair pela pausa não perdia mais a partida, e o tempo não
   * conta o assistir).
   */
  function recordMatchOnce(): void {
    const v = sim.view();
    const human = humans > 0 ? entityIndex(sim.controllerEntity(me)) : -1;
    if (recordedMatch !== null || human < 0 || benchState || aquarium) return;
    // M13 (Q4): os totais de antes de somar esta partida (a média do resultado não conta a própria partida).
    totalsBefore = host.stats.current.totals;
    versusBefore = host.stats.current.versus;
    matchRecorded = true;
    const locals: number[] = [];
    for (let p = 0; p < humans; p++) locals.push(entityIndex(sim.controllerEntity(p)));
    const zombies = zombiesMode ? { key: zombieRecordKey(recipe, humans), wave: v.match.zombieWave } : undefined;
    const breaks = host.stats.record(localMatchRecord(matchStats, v, locals, solo, Math.round(timeS), zombies));
    recordedMatch = { breaks, rivalry: recordNemesis(v, human) };
  }
  function showResult(record: boolean, previewRecord: 'kills' | 'streak' | 'both' | null = null): void {
    const v = sim.view();
    const human = humans > 0 ? entityIndex(sim.controllerEntity(me)) : -1;
    // M13 (Q1a): no Gun Game o placar do resultado é o nível da HUD (revisão: "NÍVEL 3 DE 7" é 3, não os 2 pontos).
    const sum = summarizeMatch(matchStats, v, human, solo, juggernaut, gunGame ? briefLadder.length : 0);
    resultNemesis = sum.nemesis;
    // M13 (Q4): o hover só volta quando o ponteiro andar (o foco abria no botão debaixo do ponteiro parado).
    resultGate.arm();
    // M3 (fase 6a): a onda máxima desta configuração antes da partida (o recorde é por mapa, regras e jogadores).
    const zombieKey = zombiesMode ? zombieRecordKey(recipe, humans) : '';
    const previousWave = zombiesMode ? zombieRecord(host.stats.current, zombieKey) : 0;
    // M13 (Q1a, revisão): gravada uma vez só (o Royale grava quando o último local sai, `recordMatchOnce`).
    if (record) recordMatchOnce();
    picks.memory?.flush();
    const breaks: RecordBreaks | null = record ? (recordedMatch?.breaks ?? null) : null;
    /** M8 (fase 4): a rivalidade com o Nêmesis guardado (`''` = nenhuma). */
    const rivalry = record ? (recordedMatch?.rivalry ?? '') : '';
    if (zombiesMode) {
      showZombiesResult(sum.outcome === 'win', previousWave, breaks !== null, breaks?.zombieWave === true);
      host.log(`[partida] fim do Bobo Zombies: ${sum.outcome} onda=${v.match.zombieWave} recorde=${previousWave}`);
      return;
    }
    const recordKind =
      breaks === null
        ? previewRecord
        : breaks.mostKills && breaks.bestStreak
          ? 'both'
          : breaks.mostKills
            ? 'kills'
            : breaks.bestStreak
              ? 'streak'
              : null;
    const nm = (i: number): string => (i >= 0 ? nameOf(v, i) : '');
    const wave = v.match.zombieWave;
    const watching = aquarium && human < 0;
    // M13 (Q4): o sofá por jogador (`scene/result.ts`), e o título neutro quando os locais não são um time só.
    const couchRows = !watching && !request.online && seatCtrl.length > 1 ? couchResultRows(v, sum.mvp) : undefined;
    const couchTitle = couchRows !== undefined ? couchWinnerTitle(v, sum.winner) : '';
    const title =
      couchTitle !== ''
        ? couchTitle
        : watching
          ? aquariumResultTitle(v, sum.winner)
          : zombiesMode
            ? sum.outcome === 'win'
              ? t('result.zombiesWin', { waves: wave })
              : t('result.zombiesLoss', { wave })
            : sum.outcome === 'win'
              ? t('result.win')
              : sum.outcome === 'draw'
                ? t('result.draw')
                : solo && sum.winner >= 0
                  ? t('result.ffaWinner', { name: nm(sum.winner) })
                  : t('result.loss');
    // M7 (fase 8): no Royale, a colocação do esquadrão do jogador ("3º de 24").
    const rov = v.royale;
    const royalePlace = rov !== null && human >= 0 ? (rov.place[v.team[human]!] ?? 0) : 0;
    const royalePlaceLine =
      royalePlace > 0 ? t('result.royalePlace' as StringKey, { place: royalePlace, squads: rov!.squads }) : '';
    // M9 (fase 3): no Sandbox com outro time na frente, quem venceu (pelo nome) junto do placar.
    const winnerTeam = v.match.winnerTeam;
    const sandboxLine =
      sandboxMode && !watching && sum.outcome === 'loss' && winnerTeam >= 0 && winnerTeam < recipe.teams.length
        ? t('result.sandboxWinner' as StringKey, {
            team: teamName(recipe, winnerTeam),
            own: sum.ownScore,
            // M9 (fase 3, revisão): o placar de quem venceu (na eliminação, nem sempre o maior).
            other: v.match.teamScore[winnerTeam] ?? 0,
          })
        : '';
    const data: ResultScreenData = {
      title,
      titleColor:
        watching || couchTitle !== ''
          ? COLORS.texto
          : sum.outcome === 'win'
            ? COLORS.acao
            : sum.outcome === 'loss'
              ? COLORS.perigo
              : COLORS.texto,
      own: sum.ownScore,
      other: sum.otherScore,
      ...(zombiesMode ? { scoreLine: t('result.zombiesWave', { wave }) } : {}),
      ...(royalePlaceLine !== '' ? { scoreLine: royalePlaceLine } : {}),
      ...(sandboxLine !== '' ? { scoreLine: sandboxLine } : {}),
      // M14 (T): no Gun Game, até onde você subiu ("7 × 7" não dizia quem fechou a escada); no sofá, só se um de vocês
      // a fechou (até onde cada um foi está na tabela).
      ...(gg !== null && human >= 0 && !watching ? { scoreLine: ladderScore(v, human, couchRows !== undefined) } : {}),
      ...(sandboxMode ? { scenario: true } : {}),
      // M7 (fase 9): assistindo, sem os números pessoais; no FFA e no Royale, sem o placar.
      ...(watching ? { watching: true } : {}),
      ...(watching && (solo || rov !== null) ? { scoreLine: '' } : {}),
      mvp: nm(sum.mvp),
      // M12 (fase 2): a linha do MVP em âmbar quando o MVP é você.
      ...(human >= 0 && sum.mvp === human && !watching ? { mvpIsYou: true } : {}),
      ...(!solo && !watching && ownTeamOfLocals() >= 0 ? { teamScore: true } : {}),
      nemesis: nm(sum.nemesis),
      ...(currentLevel === BOT_LEVELS[BOT_LEVELS.length - 1] ? { openLab: true } : {}),
      nemesisKills: sum.nemesisKills,
      ...(rivalry !== '' ? { rivalry } : {}),
      victim: nm(sum.victim),
      victimKills: sum.victimKills,
      kills: sum.kills,
      accuracy: sum.accuracy >= 0 ? `${sum.accuracy}%` : t('result.noAccuracy'),
      bestStreak: sum.bestStreak,
      prizes: sum.prizes.map((p) => prizeLine(p.prize, nm(p.entity))),
      level: t(`level.${currentLevel}` as StringKey),
      canEasier: currentLevel !== BOT_LEVELS[0],
      canHarder: currentLevel !== BOT_LEVELS[BOT_LEVELS.length - 1],
      focusEasier: sum.uglyLoss || hardHintUsed,
      ...(recordKind !== null ? { record: recordKind } : {}),
      ...(request.online ? { online: true } : {}),
      // M13 (Q4): a média de antes, o passeio, o Outro modo, o Calibrar mira (1ª partida no controle ou no toque) e o
      // sofá por jogador.
      ...resultExtras({
        average: matchRecorded && seatCtrl.length === 1 ? averageLine(versusBefore) : null,
        stomp: sum.stomp && !watching && seatCtrl.length === 1,
        offline: !request.online && !watching,
        firstMatch: matchRecorded && totalsBefore.matches === 0 && seatCtrl.length === 1,
        aimDevice: device === 'gamepad' || device === 'touch',
        couch: couchRows,
      }),
      ...(gg !== null && human >= 0 && !watching ? { ladder: gg.result(human, v.tick) } : {}),
    };
    resultData = data;
    // M12 (fase 2): entra travado, com os números contando de 0 (`stepResult`).
    resultAccuracy = sum.accuracy;
    resultAge = 0;
    rebuildResult();
    resultShown = true;
    host.log(`[partida] fim: ${sum.outcome} ${sum.ownScore}×${sum.otherScore} abates=${sum.kills}`);
  }

  /** M3 (fase 7a): o minimapa no quadrante livre, embaixo do placar (se houver). */
  function drawSpareMinimap(list: DrawList, area: HudSharedArea): void {
    const v = sim.view();
    if (minimapPlan === null) {
      const t0 = now();
      minimapPlan = buildMinimapPlan(v.world, v.blocks, v.playArea, v.colliders);
      host.log(
        `[partida] minimapa: ${minimapPlan.walls} paredes e ${minimapPlan.count - minimapPlan.walls} props em ${(now() - t0).toFixed(1)} ms`,
      );
    }
    minimapLocals.length = 0;
    minimapColors.length = 0;
    minimapIcons.length = 0;
    let team = -2;
    for (let s = 0; s < slots.length; s++) {
      const c = slots[s]!.controller;
      const i = entityIndex(sim.controllerEntity(c));
      minimapLocals.push(i);
      // M13 (Q2): a cor e o símbolo do número do jogador da vista (antes: a posição do assento, que muda quando alguém
      // sai do meio).
      const seat = slots[s]!.seat;
      minimapColors.push(PLAYER_COLORS[Math.max(0, seat)] ?? COLORS.texto);
      minimapIcons.push(Math.max(0, seat));
      const t = i < v.count ? v.team[i]! : -1;
      team = team === -2 || team === t ? t : -1;
    }
    const top = hudSpareTopBand(area, sharedHud);
    const hs = Math.min(area.width / 320, area.height / 180);
    drawMinimap(list, minimapPlan, v, {
      x: area.x,
      y: area.y + top,
      width: area.width,
      height: area.height - top,
      scale: Math.max(0.75, hs),
      locals: minimapLocals,
      localColors: minimapColors,
      // Aliados: o time dos locais (no versus do sofá, ninguém; no FFA também não).
      allyTeam: ffa ? -1 : team,
      zombies: zombiesMode,
      hordeTeam: hordeArmed ? 1 : -1,
      // M13 (Q2): os símbolos ▲ ● ■ ◆, os pontos do Domination, os sítios da Boom Box e a zona do Royale.
      localIcons: minimapIcons,
      teamColors,
      font: host.fonts?.hud ?? null,
      letters: minimapLetters,
    });
  }

  /** M3 (fase 6a): o resultado do Bobo Zombies (a tabela do time e o recorde de onda). */
  let zombiesData: ZombiesResultData | null = null;
  function showZombiesResult(win: boolean, previousWave: number, recorded: boolean, newRecord: boolean): void {
    const v = sim.view();
    const wave = v.match.zombieWave;
    const z = recipe.zombies ?? {};
    const D = ZOMBIES_DEFAULTS;
    const customRules =
      (z.quantity ?? D.quantity) !== D.quantity ||
      (z.hpMul ?? D.hpMul) !== D.hpMul ||
      (z.speed ?? D.speed) !== D.speed ||
      (z.specials ?? D.specials) !== D.specials ||
      (z.bosses ?? D.bosses) !== D.bosses ||
      (z.economy ?? D.economy) !== D.economy ||
      (z.selfRevives ?? D.selfRevives) !== D.selfRevives;
    const config = [
      t(`map.${recipe.map}` as StringKey),
      zombieWaves(recipe),
      aquarium
        ? t('aquarium.title')
        : humans === 1
          ? t('result.zombies.onePlayer')
          : t('result.zombies.players', { n: humans }),
      ...(customRules ? [t('result.zombies.customRules')] : []),
    ].join(' · ');
    const best = recorded ? Math.max(previousWave, wave) : previousWave;
    const recordLine = newRecord
      ? t('result.zombies.newRecord', { wave: previousWave })
      : best === 0 || (recorded && previousWave === 0)
        ? t('result.zombies.firstRecord')
        : t('result.zombies.record', { wave: best });
    const data: ZombiesResultData = {
      // Solo: "Caiu na onda 7" (o plural é do time).
      title: win
        ? t(humans === 1 ? 'result.zombiesWinSolo' : 'result.zombiesWin', { waves: wave })
        : t(humans === 1 ? 'result.zombiesLossSolo' : 'result.zombiesLoss', { wave }),
      titleColor: win ? COLORS.acao : COLORS.perigo,
      config,
      // M7 (fase 9, revisão): o Aquário não grava recorde.
      record: aquarium ? '' : recordLine,
      newRecord: newRecord && !aquarium,
      ...(request.online ? { online: true } : {}),
      rows: zombiesRows(matchStats, v).map((r) => {
        const c = v.controller[r.entity]!;
        return {
          name: nameOf(v, r.entity),
          color: aquarium
            ? seatOf(c) === 0
              ? (PLAYER_COLORS[0] as number)
              : COLORS.texto
            : c < humans
              ? (PLAYER_COLORS[c] ?? COLORS.texto)
              : COLORS.texto,
          points: r.points,
          kills: r.kills,
          headKills: r.headKills,
          downs: r.downs,
          revives: r.revives,
        };
      }),
    };
    zombiesData = data;
    resultAge = 0;
    rebuildResult();
    resultShown = true;
  }

  function resume(): void {
    if (!paused || disposed) return;
    paused = false;
    pausedBy = 0;
    menuOwnerFor(0);
    if (pausePage !== 'main') pauseMain();
    // Botões apertados no menu de pausa (o clique em "Continuar") não podem virar tiro no primeiro tick. M13 (C1):
    // nem o que ainda está apertado (o A do Continuar pulava na web e agachava no Switch; o ombro das abas jogava
    // granada), de nenhum jogador do sofá, até ser solto.
    player.writeFrame(drain, 0);
    player.holdUntilReleased();
    for (let k = 0; k < extras.length; k++) extras[k]!.holdUntilReleased();
    // M14 (C): e o que estava apertado antes da pausa e o jogo soltou não é soltar a carga.
    chargeDrop = 15;
  }

  /** M9 (fase 1b): quantos atores do frame são entidades da sim (os primeiros; depois vêm os manequins). */
  let entityActors = 0;

  /**
   * M9 (fase 1b): o corpo dos modificadores maior que o normal (o bot gigante) com a câmera de uma vista em 1ª pessoa
   * dentro dele (`cameraInsideBody`) some nessa vista, pelo mesmo caminho do próprio corpo (o `localSlot` do ator vira
   * o da vista; nenhum programa novo). Com a colisão normal o gigante encosta no jogador e a tela virava perna. Depois
   * das câmeras do frame, antes do desenho. Limites (o `localSlot` é um só por ator e só vale em 1ª pessoa):
   * - um ator só some numa vista: no sofá, a primeira cuja câmera está dentro dele;
   * - o gigante que já é o corpo de uma vista (o jogador do sofá num lugar de bot, o piloto do Aquário) fica como está:
   *   na vista de outro jogador com a câmera dentro dele, ele aparece;
   * - as vistas em 3ª pessoa e as câmeras do Aquário (de cima e seguindo: `localSlot` −1) nunca escondem ninguém; a de
   *   ombro já se afasta do corpo seguido, e a de cima fica acima de todos.
   */
  function hideBodiesAroundCameras(): void {
    // quente:
    const pos = actors.position;
    for (let n = 0; n < entityActors && n < actors.count; n++) {
      if (actors.localSlot[n] !== 255) continue;
      const i = entityIndex(actors.entity[n]!);
      if (i >= shownScale.length || shownScale[i]! <= 1) continue;
      const sc = actors.scale[n]!;
      const k = n * 3;
      for (let s = 0; s < slots.length; s++) {
        const desc = slots[s]!.desc;
        if (desc.thirdPerson || desc.localSlot !== s) continue;
        const c = desc.camera;
        if (cameraInsideBody(c.x, c.y, c.z, pos[k]!, pos[k + 1]!, pos[k + 2]!, sc)) {
          actors.localSlot[n] = s;
          break;
        }
      }
    }
    // fim-quente
  }

  /**
   * O `ActorBuffer` do frame (#56): o boneco do FutBobo de cada entidade viva (gabarito, skin de 2 camadas, postura da
   * MESMA `figurePostureOf` da sim, expressão e velocidade interpolada) e os manequins do grupo da câmera. A piscada, a
   * passada e o resto da animação são do rig do render.
   */
  function fillActors(alpha: number, dt: number): void {
    // quente:
    const v = sim.view();
    ensureCapacity(v.capacity);
    // M13 (Q1b): o começo de cada nascer protegido (o aviso da HUD e o brilho no boneco).
    trackSpawnGuard(spawnGuard, v);
    const guardGlow = protectGlow(timeS, reduceFx());
    const grid = loaded.lightGrid;
    // M6 (fase 4b): o Cabeção (a cabeça de todos em dobro) e os Invisíveis (ninguém aparece, só logo depois de atirar).
    actors.headScale = chaosOn(MOD.bigHead) ? CHAOS_MODS.bigHead : 1;
    confettiLeft = CONFETTI_PER_FRAME;
    const invisible = chaosOn(MOD.invisible);
    let n = 0;
    for (let i = 0; i < v.count && n < actors.capacity; i++) {
      hiddenNow[i] = 0;
      // M9 (fase 1b): fora do desenho, a escala desenhada esquece (o próximo desenho começa na da sim, sem crescer).
      const lastScale = shownScale[i]!;
      shownScale[i] = 0;
      if (v.alive[i] !== 1) continue;
      const kind = v.kind[i]!;
      if (kind !== ENTITY_KIND.bobo && kind !== ENTITY_KIND.zombie) continue;
      const flags = v.flags[i]!;
      if (flags & ENTITY_FLAG.dead) continue;
      if (invisible && kind === ENTITY_KIND.bobo && timeS - shotAt[i]! > CHAOS_MODS.invisibleShowS && !localBody(i)) {
        hiddenNow[i] = 1;
        continue;
      }
      const o = i * 3;
      const k = n * 3;
      const x = lerp(v.prevPosition[o]!, v.position[o]!, alpha);
      const y = lerp(v.prevPosition[o + 1]!, v.position[o + 1]!, alpha);
      const z = lerp(v.prevPosition[o + 2]!, v.position[o + 2]!, alpha);
      actors.position[k] = x;
      actors.position[k + 1] = y;
      actors.position[k + 2] = z;
      actors.yaw[n] = lerpAngle(v.prevYaw[i]!, v.yaw[i]!, alpha);
      actors.pitch[n] = lerp(v.prevPitch[i]!, v.pitch[i]!, alpha);
      let pose = 0;
      if (flags & ENTITY_FLAG.crouching) pose |= ACTOR_POSE.crouch;
      if (flags & ENTITY_FLAG.ads) pose |= ACTOR_POSE.ads;
      if (flags & ENTITY_FLAG.sprinting) pose |= ACTOR_POSE.sprint;
      if (flags & ENTITY_FLAG.sliding) pose |= ACTOR_POSE.sliding;
      if ((flags & ENTITY_FLAG.onGround) === 0) pose |= ACTOR_POSE.airborne;
      if (firing[i]! > 0) pose |= ACTOR_POSE.firing;
      if (timeS - spawnT[i]! < SPAWN_S) pose |= ACTOR_POSE.spawning;
      actors.pose[n] = pose;
      // M6 (fase 2): o 1º infectado muda de time vivo (sem o evento de spawn): a cara troca aqui. Fase 3: o Jugg também
      // muda de time vivo (quem derruba o Jugg), e a roupa é a do time. M9 (fase 5): o "trocar de time" do dono também.
      if (
        skinLayer[i] === 0xffff ||
        (infection && (v.team[i] === 1) !== (figureOf[i] === infectedFigure)) ||
        ((juggernaut || v.owner !== null) && figureTeam[i] !== v.team[i])
      ) {
        resolveEntityFigure(v, i);
      }
      actors.skin[n] = skinLayer[i]!;
      actors.figure[n] = figureOf[i]!;
      // A mesma função e a mesma empunhadura (`WeaponDef.grip`) da hitbox da sim (E.12).
      actors.posture[n] = figurePostureOf(flags, weaponGrip(v.weapon[i]!), kind);
      actors.team[n] = ffa ? 255 : v.team[i]!;
      const zombie = kind === ENTITY_KIND.zombie;
      // M14 (C): com o bumerangue no ar, a mão fica vazia.
      const empty = v.weaponAway[i] === 1 && v.weapon[i] === WEAPON_CODE.boomerang;
      actors.weapon[n] = zombie || empty ? NO_MODEL : modelOf(v.weapon[i]!);
      actors.damageFlash[n] = flash[i]!;
      // M13 (Q1b): o protegido brilha de leve (a piscada branca do dano, abaixo do limiar do encolher).
      if (spawnGuard.on[i] === 1 && flash[i]! < guardGlow) actors.damageFlash[n] = guardGlow;
      const id = makeEntityId(i, v.generation[i]!);
      const local = viewOfEntity(id);
      actors.localSlot[n] = local >= 0 ? local : 255;
      actors.entity[n] = id;
      actors.kind[n] = zombie ? ACTOR_KIND.zombie : ACTOR_KIND.bobo;
      // M3 (fase 3b): Chonker e chefão maiores (a hitbox da sim cresce junto). M9 (fase 1): o Mini e os Bots gigantes
      // (fase 1b: a escala da sim, apertada debaixo de teto, com o desenho andando até ela sem estalo; a Roleta, que
      // troca a escala da máscara e a hitbox inteira de uma vez, pula direto).
      const maskK = chaosMaskScaleOf(v, i);
      const chaosK = approachScale(lastScale, chaosScaleOf(v, i), dt, maskK !== shownMaskScale[i]);
      shownMaskScale[i] = maskK;
      shownScale[i] = chaosK;
      actors.scale[n] = v.bodyScale[i]! * chaosK;
      let expression: number = FACE_EXPRESSION.neutral;
      if (flash[i]! > 0.3) expression = FACE_EXPRESSION.pain;
      else if (zombie) expression = FACE_EXPRESSION.angry;
      else if (flags & ENTITY_FLAG.ads) expression = FACE_EXPRESSION.aiming;
      else if (firing[i]! > 0) expression = FACE_EXPRESSION.angry;
      actors.expression[n] = expression;
      // A luz do meio do corpo; no gigante, a do tamanho normal (dentro de casa, o meio dele fica no teto).
      sampleLightGrid(grid, x, y + ACTOR_LIGHT_Y * Math.min(1, chaosK), z, actors.light, k);
      const vx = lerp(velPrev[o]!, velCur[o]!, alpha);
      const vz = lerp(velPrev[o + 2]!, velCur[o + 2]!, alpha);
      actors.velocity[k] = vx;
      actors.velocity[k + 1] = lerp(velPrev[o + 1]!, velCur[o + 1]!, alpha);
      actors.velocity[k + 2] = vz;
      // M12 (fase 5): o deslize levanta pó a cada 0,1 s (`visual-fx.ts`).
      if (slideDust.step(i, (flags & ENTITY_FLAG.sliding) !== 0, dt, reducedFx)) {
        pushDust(fx, x, y, z, VISUAL_FX.slideDustStrength, vx, vz, true);
      }
      // Balanço do viewmodel (1ª pessoa) pela distância andada; o boneco de 3ª pessoa anda pelo rig.
      const speed = (flags & ENTITY_FLAG.onGround) !== 0 ? Math.sqrt(vx * vx + vz * vz) : 0;
      walkPhase[i] = (walkPhase[i]! + ((speed * dt) / STRIDE_M) * Math.PI * 2) % (Math.PI * 64);
      const r0 = reloadStart[i]!;
      actors.reload[n] = r0 >= 0 ? clamp((timeS - r0) / Math.max(0.1, reloadDur[i]!), 0, 1) : 0;
      actors.recoil[n] = recoil[i]!;
      n++;
    }
    entityActors = n;
    // Manequins do mapa (vitrine sempre; os de print com a câmera deles): não são entidades da sim.
    for (let m = 0; m < mqCount && n < actors.capacity; m++) {
      const group = mqGroup[m]!;
      if (group !== MANNEQUIN_GROUP.always && group !== printFocus) continue;
      const q = mannequins[m]!;
      const k = n * 3;
      const line = mqLine[m]!;
      const clip = clipRun !== null && clipMannequin === m ? clipRun : null;
      const zombie = mqZombie[m] === 1;
      actors.position[k] = q.x;
      actors.position[k + 1] = q.y;
      actors.position[k + 2] = q.z;
      actors.yaw[n] = q.yaw + mqTurn[m]! + (line >= 0 ? lineTurn : 0);
      actors.pitch[n] = mqPitch[m]!;
      actors.figure[n] = mqFigure[m]!;
      actors.skin[n] = mqSkin[m]!;
      actors.team[n] = mqTeam[m]!;
      actors.weapon[n] = mqWeapon[m]!;
      actors.localSlot[n] = 255;
      actors.scale[n] = 1;
      actors.light[k] = mqLight[m * 3]!;
      actors.light[k + 1] = mqLight[m * 3 + 1]!;
      actors.light[k + 2] = mqLight[m * 3 + 2]!;
      actors.reload[n] = 0;
      actors.recoil[n] = 0;
      let expression = mqExpression[m]!;
      if (expression < 0) expression = lineExpressions && line >= 0 ? line & 7 : FACE_EXPRESSION.neutral;
      if (clip) {
        // Boneco do clipe: entidade própria (o rig anima com o motor), parado no lugar; velocidade, correr, no ar e
        // dano só no rig.
        const flags = mqFlags[m]! | (clip.sprint ? ENTITY_FLAG.sprinting : 0);
        actors.posture[n] = figurePostureOf(
          flags,
          mqGrip[m]! as FigureGrip,
          zombie ? ENTITY_KIND.zombie : ENTITY_KIND.bobo,
        );
        actors.pose[n] = mqPose[m]! | (clip.sprint ? ACTOR_POSE.sprint : 0) | (clip.airborne ? ACTOR_POSE.airborne : 0);
        actors.velocity[k] = clip.vx;
        actors.velocity[k + 1] = clip.vy;
        actors.velocity[k + 2] = clip.vz;
        actors.damageFlash[n] = clip.flash;
        if (clip.flash > 0.3) expression = FACE_EXPRESSION.pain;
        actors.entity[n] = clipEntity;
        actors.kind[n] = zombie ? ACTOR_KIND.zombie : ACTOR_KIND.bobo;
      } else {
        actors.posture[n] = mqPosture[m]!;
        actors.pose[n] = mqPose[m]!;
        actors.velocity[k] = 0;
        actors.velocity[k + 1] = 0;
        actors.velocity[k + 2] = 0;
        actors.damageFlash[n] = 0;
        // Mira ≠ 0: entidade sintética (o rig zera o pitch da entidade 0). O kind continua manequim, mas o rig a anima
        // como entidade (respira e pisca pela chave dela).
        actors.entity[n] = mqPitch[m] !== 0 ? (MANNEQUIN_AIM_ENTITY | m) >>> 0 : 0;
        actors.kind[n] = zombie ? ACTOR_KIND.zombie : ACTOR_KIND.mannequin;
        // M12 (fase 5): o Meu Bobo vivo (entidade própria: respira, pisca, passinho no giro; nasce a cada troca).
        if (m === wardrobeMq) {
          actors.entity[n] = WARDROBE.entity;
          actors.kind[n] = WARDROBE.actorKind;
          if (wardrobePuppet.take(dt)) actors.pose[n] = mqPose[m]! | ACTOR_POSE.spawning;
        }
      }
      actors.expression[n] = expression;
      n++;
    }
    actors.count = n;
    // fim-quente
  }

  function syncLayout(ui: UiFrame): HudScreenLayout {
    const g = platform.graphics;
    const minText =
      viewCount >= 3
        ? Math.min(ui.options.minTextPx ?? MIN_TEXT.phone, MIN_TEXT.switchSplit)
        : (ui.options.minTextPx ?? MIN_TEXT.phone);
    const safe = g.safeArea;
    const key = layoutKey;
    // M3 (fase 1d): com 2 jogadores, lado a lado se o Ajuste pedir (a troca no meio da partida refaz o layout).
    const vertical = viewCount === 2 && host.settings.current.video.split2 === 'sideBySide';
    if (layoutVertical !== vertical) layout = null;
    layoutVertical = vertical;
    // M13 (Q4): o tamanho da HUD dos Ajustes (no toque, até 110%: os botões de toque dividem a tela com ela).
    const hudScale = Math.min(
      device === 'touch' ? HUD_SCALE_TOUCH_MAX : 2,
      host.settings.current.accessibility.hudScale,
    );
    if (layoutHudScale !== hudScale) layout = null;
    layoutHudScale = hudScale;
    if (
      layout &&
      key[0] === ui.width &&
      key[1] === ui.height &&
      key[2] === minText &&
      key[3] === safe.top &&
      key[4] === safe.right &&
      key[5] === safe.bottom &&
      key[6] === safe.left
    ) {
      return layout;
    }
    key[0] = ui.width;
    key[1] = ui.height;
    key[2] = minText;
    key[3] = safe.top;
    key[4] = safe.right;
    key[5] = safe.bottom;
    key[6] = safe.left;
    layout = layoutHudScreen(viewCount, ui.width, ui.height, {
      minTextPx: minText,
      safeArea: { top: safe.top, right: safe.right, bottom: safe.bottom, left: safe.left },
      viewLocal: true,
      vertical,
      hudScale,
    });
    return layout;
  }

  /** M14 (frente V): o tick em que cada chiclete do pool grudou (o evento `stick`). */
  const gumStuckTick = new Float64Array(sim.view().projectiles.alive.length);
  /**
   * M2: foguetes e granadas em voo, da `SimView.projectiles` (posição interpolada). O foguete aponta para a velocidade e
   * gira em volta dela, soltando o rastro; a granada rola enquanto voa e fica em pé parada.
   */
  function fillProjectiles(alpha: number, running: boolean): void {
    const v = sim.view();
    const pv = v.projectiles;
    let n = 0;
    // M12 (fase 5): todo item com sombra, salvo os que a cena marca (arma na parede, arma da Caixa Misteriosa).
    projectiles.noShadow.fill(0);
    projectiles.flash.fill(0);
    for (let p = 0; p < pv.count && n < projectiles.capacity; p++) {
      if (pv.alive[p] !== 1) continue;
      const code = pv.weapon[p]!;
      // M6 (fase 5): a bola de tinta é um ponto na cor do time de quem atirou (o balde voa com o modelo).
      if (isPaintWeapon(code) && code !== WEAPON_PAINT_BUCKET) {
        const o3 = p * 3;
        // Um salto grande do anterior para o atual é outra bola no mesmo lugar do pool (no amigo online): sem lerp.
        const jx = pv.position[o3]! - pv.prevPosition[o3]!;
        const jy = pv.position[o3 + 1]! - pv.prevPosition[o3 + 1]!;
        const jz = pv.position[o3 + 2]! - pv.prevPosition[o3 + 2]!;
        const a = jx * jx + jy * jy + jz * jz > PAINT_JUMP_M * PAINT_JUMP_M ? 1 : alpha;
        const bx = lerp(pv.prevPosition[o3]!, pv.position[o3]!, a);
        const by = lerp(pv.prevPosition[o3 + 1]!, pv.position[o3 + 1]!, a);
        const bz = lerp(pv.prevPosition[o3 + 2]!, pv.position[o3 + 2]!, a);
        // A bola recém-saída do olho de quem atirou fica escondida até 1,5 m (senão tapa a mira dele), como o foguete.
        const shooter = entityIndex(pv.owner[p]!);
        if (shooter < v.count && v.alive[shooter] === 1) {
          const ox = v.position[shooter * 3]! - bx;
          const oy = v.position[shooter * 3 + 1]! + viewEyeHeight(v, shooter, v.flags[shooter]!) - by;
          const oz = v.position[shooter * 3 + 2]! - bz;
          if (ox * ox + oy * oy + oz * oz < PROJECTILE_HIDE_NEAR_EYE_M * PROJECTILE_HIDE_NEAR_EYE_M) continue;
        }
        pushPaintBall(fx, bx, by, bz, paintColorOf(v, shooter));
        continue;
      }
      // O foguete, o virote, a granada do lança-granadas… têm modelo próprio (`PROJECTILE_MODELS`; M14: ou o da família).
      const model =
        code === WEAPON_DESMONTADOR
          ? boltModel
          : weaponSlotOf(code) >= 0
            ? weaponModels.projectile[code]!
            : modelOf(code);
      if (model === NO_MODEL) continue;
      const o = p * 3;
      const x = lerp(pv.prevPosition[o]!, pv.position[o]!, alpha);
      const y = lerp(pv.prevPosition[o + 1]!, pv.position[o + 1]!, alpha);
      const z = lerp(pv.prevPosition[o + 2]!, pv.position[o + 2]!, alpha);
      // Recém-saído do olho de quem lançou: escondido até 1,5 m (senão o fundo do foguete tapa a câmera dele).
      const owner = entityIndex(pv.owner[p]!);
      if (owner < v.count && v.alive[owner] === 1) {
        const ox = v.position[owner * 3]! - x;
        const oy = v.position[owner * 3 + 1]! + viewEyeHeight(v, owner, v.flags[owner]!) - y;
        const oz = v.position[owner * 3 + 2]! - z;
        if (ox * ox + oy * oy + oz * oz < PROJECTILE_HIDE_NEAR_EYE_M * PROJECTILE_HIDE_NEAR_EYE_M) continue;
      }
      const vx = pv.velocity[o]!;
      const vy = pv.velocity[o + 1]!;
      const vz = pv.velocity[o + 2]!;
      const speed = Math.hypot(vx, vy, vz);
      const flat = Math.hypot(vx, vz);
      projectiles.model[n] = model;
      projectiles.position[n * 3] = x;
      projectiles.position[n * 3 + 1] = y;
      projectiles.position[n * 3 + 2] = z;
      projectiles.yaw[n] = flat > 1e-6 ? Math.atan2(-vx, -vz) : 0;
      const look = projectileLook(code);
      if (look === PROJECTILE_LOOK.rocket) {
        projectiles.pitch[n] = Math.atan2(vy, Math.max(flat, 1e-6));
        projectiles.roll[n] = timeS * 10 + p;
        if (running && speed > 1e-6) pushTrail(fx, x, y, z, vx / speed, vy / speed, vz / speed);
      } else if (look === PROJECTILE_LOOK.bolt) {
        // O virote aponta para onde voa (o arco), sem girar.
        projectiles.pitch[n] = Math.atan2(vy, Math.max(flat, 1e-6));
        projectiles.roll[n] = 0;
      } else if (look === PROJECTILE_LOOK.spin) {
        // M14 (frente V): o bumerangue gira num disco inclinado para quem joga (deitado, era uma linha); caído, para.
        const rest = pv.state[p] === PROJECTILE_STATE.resting;
        const back = pv.state[p] === PROJECTILE_STATE.returning ? -1 : 1;
        const spin = rest ? p : boomerangSpin(timeS, reducedFx) + p;
        const tilt = rest ? 0 : back * BOOMERANG_TILT_RAD + Math.atan2(vy, Math.max(flat, 1e-6));
        projectiles.yaw[n] = projectiles.yaw[n]! + Math.atan2(Math.sin(spin), Math.cos(tilt) * Math.cos(spin));
        projectiles.pitch[n] = Math.asin(Math.sin(tilt) * Math.cos(spin));
        projectiles.roll[n] = Math.atan2(Math.sin(tilt) * Math.sin(spin), Math.cos(tilt));
      } else {
        projectiles.pitch[n] = speed > 0.5 ? timeS * 9 + p : 0;
        projectiles.roll[n] = 0;
        // M14 (frente V): o chiclete grudado (parado) pisca até explodir.
        if (code === WEAPON_CODE.stickyLauncher && pv.state[p] !== PROJECTILE_STATE.flying) {
          projectiles.flash[n] = gumdropFlash((v.tick + alpha - gumStuckTick[p]!) / sim.hz, GUMDROP_FUSE_S, reducedFx);
        }
      }
      sampleLightGrid(loaded.lightGrid, x, y, z, lightScratch, 0);
      projectiles.light[n * 3] = lightScratch[0]!;
      projectiles.light[n * 3 + 1] = lightScratch[1]!;
      projectiles.light[n * 3 + 2] = lightScratch[2]!;
      n++;
    }
    n = fillPickups(alpha, n);
    n = fillMapObjects(n);
    n = fillFortress(n);
    n = fillBomb(n);
    n = fillStuckBolts(n);
    if (arsenal !== null) n = arsenal.place(projectiles);
    projectiles.count = n;
  }

  /**
   * M10 (fase 7): os virotes cravados nos blocos (o evento `stick` da sim; só do render, o mundo não muda): ficam
   * `STUCK_BOLT_S` segundos, no máximo `STUCK_BOLT_MAX` (o mais antigo dá lugar), com a ponta na superfície.
   */
  const stuckPos = new Float32Array(STUCK_BOLT_MAX * 3);
  const stuckYaw = new Float32Array(STUCK_BOLT_MAX);
  const stuckPitch = new Float32Array(STUCK_BOLT_MAX);
  const stuckAt = new Float64Array(STUCK_BOLT_MAX).fill(-1e9);
  let stuckNext = 0;
  /** A rodada (BoboStrike, Jugg Fixo) em que os virotes cravaram: na rodada nova o mapa volta ao começo e eles saem. */
  let stuckRound = -1;
  /** Tira todos os virotes cravados (o relógio deles é o `timeS`, que para na pausa: lá eles ficam). */
  function clearStuckBolts(): void {
    stuckAt.fill(-1e9);
    stuckNext = 0;
  }
  function stickBolt(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const speed = Math.hypot(vx, vy, vz);
    if (speed < 1e-6) return;
    const flat = Math.hypot(vx, vz);
    const k = stuckNext;
    stuckNext = (stuckNext + 1) % STUCK_BOLT_MAX;
    // O meio do virote fica para trás da ponta, para fora do bloco.
    stuckPos[k * 3] = x - (vx / speed) * STUCK_BOLT_BACK_M;
    stuckPos[k * 3 + 1] = y - (vy / speed) * STUCK_BOLT_BACK_M;
    stuckPos[k * 3 + 2] = z - (vz / speed) * STUCK_BOLT_BACK_M;
    stuckYaw[k] = flat > 1e-6 ? Math.atan2(-vx, -vz) : 0;
    stuckPitch[k] = Math.atan2(vy, Math.max(flat, 1e-6));
    stuckAt[k] = timeS;
  }
  function fillStuckBolts(first: number): number {
    let n = first;
    const rounds = sim.view().rounds;
    const round = rounds === null ? -1 : rounds.data[ROUND.round]!;
    if (round !== stuckRound) {
      stuckRound = round;
      clearStuckBolts();
    }
    if (crossbowBoltModel === NO_MODEL) return n;
    for (let k = 0; k < STUCK_BOLT_MAX && n < projectiles.capacity; k++) {
      if (timeS - stuckAt[k]! > STUCK_BOLT_S) continue;
      const x = stuckPos[k * 3]!;
      const y = stuckPos[k * 3 + 1]!;
      const z = stuckPos[k * 3 + 2]!;
      projectiles.model[n] = crossbowBoltModel;
      projectiles.position[n * 3] = x;
      projectiles.position[n * 3 + 1] = y;
      projectiles.position[n * 3 + 2] = z;
      projectiles.yaw[n] = stuckYaw[k]!;
      projectiles.pitch[n] = stuckPitch[k]!;
      projectiles.roll[n] = 0;
      sampleLightGrid(loaded.lightGrid, x, y, z, lightScratch, 0);
      projectiles.light[n * 3] = lightScratch[0]!;
      projectiles.light[n * 3 + 1] = lightScratch[1]!;
      projectiles.light[n * 3 + 2] = lightScratch[2]!;
      n++;
    }
    return n;
  }

  /** M6 (fase 6a): o gerador do Fortress (o modelo de prop), no mesmo buffer das caixinhas. */
  const generatorModel = modelIndex.get('generator') ?? NO_MODEL;
  /** M7 (fase 4): a Boom Box no chão (largada ou plantada; com o portador, não aparece). */
  const boomBoxModel = modelIndex.get('boom-box') ?? NO_MODEL;
  function fillBomb(first: number): number {
    const sv = sim.view().strike;
    if (sv === null || boomBoxModel === NO_MODEL || first >= projectiles.capacity) return first;
    const bomb = sv.data[STRIKE_DATA.bomb];
    if (bomb !== BOMB.dropped && bomb !== BOMB.planted && bomb !== BOMB.defused) return first;
    const n = first;
    projectiles.model[n] = boomBoxModel;
    projectiles.position[n * 3] = sv.pos[0]!;
    projectiles.position[n * 3 + 1] = sv.pos[1]!;
    projectiles.position[n * 3 + 2] = sv.pos[2]!;
    projectiles.yaw[n] = 0;
    projectiles.pitch[n] = 0;
    projectiles.roll[n] = 0;
    sampleLightGrid(loaded.lightGrid, sv.pos[0]!, sv.pos[1]! + 0.3, sv.pos[2]!, lightScratch, 0);
    projectiles.light[n * 3] = lightScratch[0]!;
    projectiles.light[n * 3 + 1] = lightScratch[1]!;
    projectiles.light[n * 3 + 2] = lightScratch[2]!;
    return n + 1;
  }
  function fillFortress(first: number): number {
    const f = sim.view().fortress;
    if (f === null || generatorModel === NO_MODEL || first >= projectiles.capacity) return first;
    const n = first;
    projectiles.model[n] = generatorModel;
    projectiles.position[n * 3] = f.x;
    projectiles.position[n * 3 + 1] = f.y;
    projectiles.position[n * 3 + 2] = f.z;
    projectiles.yaw[n] = 0;
    projectiles.pitch[n] = 0;
    projectiles.roll[n] = 0;
    sampleLightGrid(loaded.lightGrid, f.x, f.y + 0.5, f.z, lightScratch, 0);
    projectiles.light[n * 3] = lightScratch[0]!;
    projectiles.light[n * 3 + 1] = lightScratch[1]!;
    projectiles.light[n * 3 + 2] = lightScratch[2]!;
    return n + 1;
  }

  /**
   * M2 (fase 2b): as caixinhas de munição, depois dos projéteis no mesmo buffer. Giram devagar no lugar (leitura de
   * "pegue-me") e piscam nos últimos 3 s antes de sumir.
   */
  function fillPickups(alpha: number, first: number): number {
    const pv = sim.view().pickups;
    let n = first;
    if (ammoBoxModel === NO_MODEL) return n;
    const blinkTicks = 3 * sim.hz;
    for (let i = 0; i < pv.count && n < projectiles.capacity; i++) {
      if (pv.alive[i] !== 1) continue;
      const left = pv.ticksLeft[i]!;
      if (left < blinkTicks && Math.floor(timeS * 6) % 2 === 1) continue;
      const o = i * 3;
      const x = pv.position[o]!;
      let y = lerp(pv.prevPosition[o + 1]!, pv.position[o + 1]!, alpha);
      const z = pv.position[o + 2]!;
      // M3 (fase 4d): os drops do Zombies flutuam, giram mais rápido e brilham (o modelo pelo tipo).
      const kind = pv.kind[i]!;
      // M11 (fase 4): o ponto vazio da arma no mapa: o contorno de giz deitado no chão (pisca nos 3 s antes da volta).
      if (kind >= PICKUP_KIND.spotBase) {
        if (chalkModel === NO_MODEL) continue;
        projectiles.model[n] = chalkModel;
        projectiles.position[n * 3] = x;
        projectiles.position[n * 3 + 1] = y + 0.03;
        projectiles.position[n * 3 + 2] = z;
        projectiles.yaw[n] = i * 1.7;
        projectiles.pitch[n] = -Math.PI / 2;
        projectiles.roll[n] = 0;
        sampleLightGrid(loaded.lightGrid, x, y + 0.3, z, lightScratch, 0);
        projectiles.light[n * 3] = Math.min(1.4, lightScratch[0]! * 1.3 + 0.3);
        projectiles.light[n * 3 + 1] = Math.min(1.4, lightScratch[1]! * 1.3 + 0.3);
        projectiles.light[n * 3 + 2] = Math.min(1.4, lightScratch[2]! * 1.3 + 0.3);
        n++;
        continue;
      }
      const drop = kind !== PICKUP_KIND.ammoBox;
      // M7 (fase 8): os itens do Royale (a arma pelo modelo dela, o colete, o kit); a arma rara e a épica brilham mais.
      const royaleItem = kind >= PICKUP_KIND.armor50;
      const code = pickupWeapon(kind);
      const model = royaleItem
        ? code !== WEAPON_NONE
          ? modelOf(code)
          : kind === PICKUP_KIND.heal
            ? medkitModel
            : armorVestModel
        : drop
          ? (dropModels[kind - 1] ?? NO_MODEL)
          : ammoBoxModel;
      if (model === NO_MODEL) continue;
      if (drop) y += (royaleItem ? 0.3 : 0.55) + Math.sin(timeS * 3 + i) * 0.08;
      projectiles.model[n] = model;
      projectiles.position[n * 3] = x;
      projectiles.position[n * 3 + 1] = y;
      projectiles.position[n * 3 + 2] = z;
      projectiles.yaw[n] = timeS * PICKUP_SPIN_RAD_S * (drop ? 2.5 : 1) + i * 1.7;
      projectiles.pitch[n] = 0;
      projectiles.roll[n] = 0;
      sampleLightGrid(loaded.lightGrid, x, y + 0.2, z, lightScratch, 0);
      const rarity = code !== WEAPON_NONE ? weaponRarity(code) : kind === PICKUP_KIND.armor100 ? 1 : 0;
      const glow = royaleItem ? 0.15 + rarity * 0.3 : drop ? 0.35 : 0;
      // A épica puxa para o roxo; a rara, para o azul (o brilho do "pegue-me").
      projectiles.light[n * 3] = Math.min(1.6, lightScratch[0]! + glow * (rarity === 1 ? 0.5 : 1));
      projectiles.light[n * 3 + 1] = Math.min(1.6, lightScratch[1]! + glow * (rarity >= 1 ? 0.5 : 1));
      projectiles.light[n * 3 + 2] = Math.min(1.6, lightScratch[2]! + glow * (rarity >= 1 ? 1 : 0.6));
      n++;
    }
    return n;
  }

  /**
   * M3 (fase 3d): as tábuas das janelas (uma por fileira de 1 m de vão, de baixo para cima, com a inclinação alternada
   * do cartoon; a de cima some quando o zumbi arranca) e as portas pagas fechadas, no mesmo buffer das caixinhas.
   */
  function fillMapObjects(first: number): number {
    const mo = sim.view().mapObjects;
    let n = first;
    if (mo === null) return n;
    const cap = projectiles.capacity;
    if (plankModel !== NO_MODEL) {
      for (let i = 0; i < mo.barricades; i++) {
        const nx = mo.bnx[i]!;
        const nz = mo.bnz[i]!;
        const across = Math.max(1, Math.round(mo.bhw[i]! * 2));
        for (let k = 0; k < mo.planks[i]! && n < cap; k++) {
          for (let a = 0; a < across && n < cap; a++) {
            const off = a - (across - 1) / 2;
            const x = mo.bx[i]! + (nz !== 0 ? off : 0) + nx * 0.04;
            const y = mo.by[i]! + 0.35 + k * 0.27;
            const z = mo.bz[i]! + (nx !== 0 ? off : 0) + nz * 0.04;
            projectiles.model[n] = plankModel;
            projectiles.position[n * 3] = x;
            projectiles.position[n * 3 + 1] = y;
            projectiles.position[n * 3 + 2] = z;
            projectiles.yaw[n] = nx !== 0 ? Math.PI / 2 : 0;
            projectiles.pitch[n] = 0;
            projectiles.roll[n] = (((i * 5 + k * 3 + a) % 3) - 1) * 0.13;
            sampleLightGrid(loaded.lightGrid, x - nx * 0.3, y, z - nz * 0.3, lightScratch, 0);
            projectiles.light[n * 3] = lightScratch[0]!;
            projectiles.light[n * 3 + 1] = lightScratch[1]!;
            projectiles.light[n * 3 + 2] = lightScratch[2]!;
            n++;
          }
        }
      }
    }
    // M3 (fase 4a): as armas na parede, deitadas na face da parede a 1,3 m do chão (o cano ao longo do muro). Fase 5c:
    // com o contorno de giz atrás, um pouco mais claro que o lugar (lê à noite).
    for (let w = 0; w < mo.wallBuys && n + 1 < cap; w++) {
      const model = modelOf(mo.wbWeapon[w]!);
      if (model === NO_MODEL) continue;
      const nx = mo.wbnx[w]!;
      const nz = mo.wbnz[w]!;
      const x = mo.wbx[w]! + nx * 0.06;
      const y = mo.wby[w]! + 1.3;
      const z = mo.wbz[w]! + nz * 0.06;
      if (chalkModel !== NO_MODEL) {
        sampleLightGrid(loaded.lightGrid, x + nx * 0.4, y, z + nz * 0.4, lightScratch, 0);
        projectiles.model[n] = chalkModel;
        projectiles.position[n * 3] = mo.wbx[w]! + nx * 0.02;
        projectiles.position[n * 3 + 1] = y;
        projectiles.position[n * 3 + 2] = mo.wbz[w]! + nz * 0.02;
        projectiles.yaw[n] = nx !== 0 ? Math.PI / 2 : 0;
        projectiles.pitch[n] = 0;
        projectiles.roll[n] = 0;
        projectiles.light[n * 3] = Math.min(1.4, lightScratch[0]! * 1.3 + 0.3);
        projectiles.light[n * 3 + 1] = Math.min(1.4, lightScratch[1]! * 1.3 + 0.3);
        projectiles.light[n * 3 + 2] = Math.min(1.4, lightScratch[2]! * 1.3 + 0.3);
        n++;
      }
      projectiles.model[n] = model;
      projectiles.position[n * 3] = x;
      projectiles.position[n * 3 + 1] = y;
      projectiles.position[n * 3 + 2] = z;
      projectiles.yaw[n] = nx !== 0 ? 0 : Math.PI / 2;
      projectiles.pitch[n] = 0;
      projectiles.roll[n] = 0;
      // M12 (fase 5): pendurada na parede, sem sombra no chão.
      projectiles.noShadow[n] = 1;
      sampleLightGrid(loaded.lightGrid, x + nx * 0.4, y, z + nz * 0.4, lightScratch, 0);
      projectiles.light[n * 3] = lightScratch[0]!;
      projectiles.light[n * 3 + 1] = lightScratch[1]!;
      projectiles.light[n * 3 + 2] = lightScratch[2]!;
      n++;
    }
    // M3 (fase 4c): as máquinas de vantagem (a frente para o lado da normal; a caixa fica atrás da frente).
    for (let q = 0; q < mo.machines && n < cap; q++) {
      const model = perkModels[Math.log2(mo.pmPerk[q]!)] ?? NO_MODEL;
      if (model === NO_MODEL) continue;
      const nx = mo.pmnx[q]!;
      const nz = mo.pmnz[q]!;
      const x = mo.pmx[q]! - nx * ZOMBIE_PERKS.depthM * 0.5;
      const y = mo.pmy[q]!;
      const z = mo.pmz[q]! - nz * ZOMBIE_PERKS.depthM * 0.5;
      projectiles.model[n] = model;
      projectiles.position[n * 3] = x;
      projectiles.position[n * 3 + 1] = y;
      projectiles.position[n * 3 + 2] = z;
      projectiles.yaw[n] = Math.atan2(-nx, -nz);
      projectiles.pitch[n] = 0;
      projectiles.roll[n] = 0;
      sampleLightGrid(loaded.lightGrid, mo.pmx[q]! + nx * 0.4, y + 1.2, mo.pmz[q]! + nz * 0.4, lightScratch, 0);
      // A máquina brilha um pouco (tem luz própria, como as do gênero).
      projectiles.light[n * 3] = Math.min(1.5, lightScratch[0]! * 1.2 + 0.15);
      projectiles.light[n * 3 + 1] = Math.min(1.5, lightScratch[1]! * 1.2 + 0.15);
      projectiles.light[n * 3 + 2] = Math.min(1.5, lightScratch[2]! * 1.2 + 0.15);
      n++;
    }
    // M3 (fase 4b): a Caixa Misteriosa na posição ativa e, girando ou oferecendo, a arma flutuando em cima.
    if (boxModel !== NO_MODEL && mo.boxSpots > 0 && n + 1 < cap) {
      const st = mo.boxState;
      const i = st[BOX.active]!;
      const x = mo.boxX[i]!;
      const y = mo.boxY[i]!;
      const z = mo.boxZ[i]!;
      const yaw = mo.boxNx[i] !== 0 ? Math.PI / 2 : 0;
      sampleLightGrid(loaded.lightGrid, x + mo.boxNx[i]! * 0.6, y + 0.5, z + mo.boxNz[i]! * 0.6, lightScratch, 0);
      projectiles.model[n] = boxModel;
      projectiles.position[n * 3] = x;
      projectiles.position[n * 3 + 1] = y;
      projectiles.position[n * 3 + 2] = z;
      projectiles.yaw[n] = yaw;
      projectiles.pitch[n] = 0;
      projectiles.roll[n] = 0;
      // M3 (fase 5c): a caixa tem um brilho próprio (os "?" amarelos leem no escuro), como as máquinas.
      projectiles.light[n * 3] = Math.min(1.5, lightScratch[0]! * 1.2 + 0.25);
      projectiles.light[n * 3 + 1] = Math.min(1.5, lightScratch[1]! * 1.2 + 0.22);
      projectiles.light[n * 3 + 2] = Math.min(1.5, lightScratch[2]! * 1.2 + 0.12);
      n++;
      const phase = st[BOX.phase]!;
      if (phase !== BOX_PHASE.idle) {
        const rollTicks = ZOMBIE_BOX.rollS * sim.hz;
        // Girando: troca de arma a cada 0,12 s e sobe; oferecendo: a sorteada, parada no alto, girando devagar.
        const code =
          phase === BOX_PHASE.rolling ? boxReel[Math.floor(timeS / 0.12) % boxReel.length]! : st[BOX.weapon]!;
        const rise = phase === BOX_PHASE.rolling ? 1 - st[BOX.ticks]! / rollTicks : 1;
        const model = modelOf(code);
        if (model !== NO_MODEL) {
          projectiles.model[n] = model;
          projectiles.position[n * 3] = x;
          projectiles.position[n * 3 + 1] = y + 0.7 + rise * 0.35;
          projectiles.position[n * 3 + 2] = z;
          projectiles.yaw[n] =
            phase === BOX_PHASE.offering ? yaw + Math.PI / 2 + Math.sin(timeS * 1.5) * 0.4 : yaw + Math.PI / 2;
          projectiles.pitch[n] = 0;
          projectiles.roll[n] = 0;
          // M12 (fase 5): em cima da caixa, sem sombra (o disco cairia dentro dela).
          projectiles.noShadow[n] = 1;
          // A arma brilha um pouco (leitura de "pegue-me" no escuro).
          projectiles.light[n * 3] = Math.min(1.5, lightScratch[0]! * 1.4 + 0.2);
          projectiles.light[n * 3 + 1] = Math.min(1.5, lightScratch[1]! * 1.4 + 0.2);
          projectiles.light[n * 3 + 2] = Math.min(1.5, lightScratch[2]! * 1.4 + 0.2);
          n++;
        }
      }
    }
    if (doorModel !== NO_MODEL) {
      for (let d = 0; d < mo.doors && n < cap; d++) {
        if (mo.doorOpen[d] === 1) continue;
        const o = d * 6;
        const wx = mo.doorBox[o + 3]! - mo.doorBox[o]!;
        const wz = mo.doorBox[o + 5]! - mo.doorBox[o + 2]!;
        const alongX = wx >= wz;
        const count = Math.max(1, Math.round(alongX ? wx : wz));
        const cx = (mo.doorBox[o]! + mo.doorBox[o + 3]!) / 2;
        const cz = (mo.doorBox[o + 2]! + mo.doorBox[o + 5]!) / 2;
        for (let a = 0; a < count && n < cap; a++) {
          const off = a - (count - 1) / 2;
          const x = cx + (alongX ? off : 0);
          const y = mo.doorBox[o + 1]!;
          const z = cz + (alongX ? 0 : off);
          projectiles.model[n] = doorModel;
          projectiles.position[n * 3] = x;
          projectiles.position[n * 3 + 1] = y;
          projectiles.position[n * 3 + 2] = z;
          projectiles.yaw[n] = alongX ? 0 : Math.PI / 2;
          projectiles.pitch[n] = 0;
          projectiles.roll[n] = 0;
          sampleLightGrid(loaded.lightGrid, x, y + 1, z, lightScratch, 0);
          projectiles.light[n * 3] = lightScratch[0]!;
          projectiles.light[n * 3 + 1] = lightScratch[1]!;
          projectiles.light[n * 3 + 2] = lightScratch[2]!;
          n++;
        }
      }
    }
    return n;
  }

  /** Nome e cor de um bobo no feed e no placar: o nome do controlador; a cor do time (TDM) ou a sua (FFA). */
  function nameOf(v: SimView, i: number): string {
    return v.kind[i] === ENTITY_KIND.zombie ? deathTx.zombie : (names[v.controller[i]!] ?? deathTx.zombie);
  }
  function colorOf(v: SimView, i: number): number {
    // M12 (fase 2): um jogador local sempre na cor dele (P1–P4), também no TDM.
    const local = localSeatOf(i);
    if (local >= 0) return PLAYER_COLORS[local] as number;
    if (!ffa && !royaleMode && v.kind[i] !== ENTITY_KIND.zombie) return teamColors[v.team[i]!] ?? COLORS.texto;
    return COLORS.texto;
  }
  /** M12 (fase 2): o número do jogador local (0..3) que é a entidade de índice `i`, ou -1 (bot, ou sem humanos). */
  function localSeatOf(i: number): number {
    if (humans <= 0) return -1;
    for (let k = 0; k < slots.length; k++) {
      const c = slots[k]!.controller;
      if (c >= 0 && seatOf(c) >= 0 && entityIndex(sim.controllerEntity(c)) === i) return slots[k]!.seat;
    }
    return -1;
  }

  /** M2 (fase 2d): uma morte no kill feed ("Normal Bob  Rattler  P1"; sem matador, "P1  Caiu no vazio"). */
  function feedKill(v: SimView, victim: number, killer: number, weapon: number, headshot: boolean): void {
    if (!showKillFeed) return;
    const vi = entityIndex(victim);
    if (vi >= v.count) return;
    const ki = entityIndex(killer);
    if (killer === NULL_ENTITY || killer === victim || ki >= v.count) {
      const cause =
        killer === victim
          ? deathTx.self
          : weapon === WEAPON_KILL_PLANE
            ? deathTx.void
            : weapon === WEAPON_ZONE
              ? deathTx.zone
              : deathTx.fall;
      pushKillFeed(killFeed, '', COLORS.texto, cause, nameOf(v, vi), colorOf(v, vi), false, localSeatOf(vi) >= 0);
      return;
    }
    const label =
      weapon === WEAPON_KILL_PLANE
        ? deathTx.pushedVoid
        : weapon === WEAPON_NONE
          ? deathTx.bite
          : (weaponNames[weapon] ?? '');
    const mine = localSeatOf(ki) >= 0 || localSeatOf(vi) >= 0;
    pushKillFeed(killFeed, nameOf(v, ki), colorOf(v, ki), label, nameOf(v, vi), colorOf(v, vi), headshot, mine);
  }

  /** M6 (fase 1): os textos do Domination no kill feed (resolvidos uma vez: o evento não cria string). */
  const pointFeed = {
    // M9 (fase 3): o nome que a receita deu ao time (ou o da cor).
    teams: recipe.teams.map((_tm, i) => teamName(recipe, i)),
    captured: t('feed.pointCaptured'),
    lost: t('feed.pointLost'),
    points: [...t('hud.pointLetters')].map((letter) => t('feed.point', { letter })),
  };
  /** M6 (fase 5): a cor da tinta de quem atirou (a do time; sem time, a do Laranja). */
  function paintColorOf(v: SimView, owner: number): number {
    const team = owner >= 0 && owner < v.count ? v.team[owner]! : 0;
    return (teamColors[team] ?? teamColors[0]!) >>> 8;
  }
  /** O teto de manchas da plataforma (U6: 96 no PC, 48 no celular, 32 no Switch). */
  const paintCap = profile.family === 'switch' ? 32 : profile.family === 'mobile' ? 48 : 96;
  const paintNormal = new Float32Array(3);
  /**
   * A normal da superfície onde a tinta bateu: a explosão da bola fica 5 cm para fora dela, então o bloco vizinho
   * sólido mais perto diz a face (o chão primeiro). Sem bloco por perto (no ar, num bobo ou numa prop), `false`.
   */
  function surfaceNormal(v: SimView, x: number, y: number, z: number): boolean {
    for (let k = 0; k < PAINT_PROBES.length; k += 3) {
      const dx = PAINT_PROBES[k]!;
      const dy = PAINT_PROBES[k + 1]!;
      const dz = PAINT_PROBES[k + 2]!;
      const cx = Math.floor((x + dx * PAINT_PROBE_M) * CELLS_PER_METER);
      const cy = Math.floor((y + dy * PAINT_PROBE_M) * CELLS_PER_METER);
      const cz = Math.floor((z + dz * PAINT_PROBE_M) * CELLS_PER_METER);
      if (cx < 0 || cz < 0 || cx >= v.world.sizeX || cz >= v.world.sizeZ) return false;
      if (isCellSolid(v.world, v.blocks, cx, cy, cz)) {
        paintNormal[0] = -dx;
        paintNormal[1] = -dy;
        paintNormal[2] = -dz;
        return true;
      }
    }
    return false;
  }
  /** A tinta que estourou: a mancha (bola pequena, balde grande) e o respingo. */
  function paintSplat(v: SimView, x: number, y: number, z: number, owner: number, radius: number): void {
    const color = paintColorOf(v, owner);
    if (surfaceNormal(v, x, y, z)) {
      pushPaint(
        fx,
        x - paintNormal[0]! * 0.04,
        y - paintNormal[1]! * 0.04,
        z - paintNormal[2]! * 0.04,
        paintNormal[0]!,
        paintNormal[1]!,
        paintNormal[2]!,
        color,
        radius > 0 ? PAINT_BUCKET_SPLAT_M : PAINT_BALL_SPLAT_M,
        paintCap,
      );
    }
    pushDebris(fx, x, y, z, 0, 1.5, 0, color, radius > 0 ? 14 : 5, radius > 0 ? 3 : 1.6);
  }
  /** M6 (fase 6a): o rótulo da plaquinha do gerador. */
  const generatorLabel = t('hud.generator' as StringKey).toUpperCase();
  // M7 (fase 4): os textos do BoboStrike e a loja (os nomes e os preços, prontos).
  const sk = (key: string): string => t(key as StringKey);
  const strikeTx = {
    money: sk('hud.strike.money'),
    plant: sk('hud.strike.plant').toUpperCase(),
    defuse: sk('hud.strike.defuse').toUpperCase(),
    planting: sk('hud.strike.planting').toUpperCase(),
    defusing: sk('hud.strike.defusing').toUpperCase(),
    wait: sk('hud.strike.waitRound').toUpperCase(),
    bomb: sk('hud.strike.bomb').toUpperCase(),
  };
  const strikeItems = STRIKE_SHOP.map((it) => sk(`strike.item.${it.id}`));
  /** M9 (fase 3): morto na eliminação do Sandbox (no lugar do "Renascendo"). */
  const sandboxOutText = sk('hud.sandbox.out').toUpperCase();
  // M7 (fase 8): os textos do Bobo Royale.
  const royaleTx = {
    kits: sk('hud.royale.kits').toUpperCase(),
    armor50: t('hud.royale.armorKits' as StringKey, { armor: 50 }).toUpperCase(),
    armor100: t('hud.royale.armorKits' as StringKey, { armor: 100 }).toUpperCase(),
    healing: sk('hud.royale.healing').toUpperCase(),
    zone: sk('hud.royale.zone').toUpperCase(),
    spectate: sk('hud.royale.spectate').toUpperCase(),
    // M12 (fase 2, playtest): o rótulo do relógio da zona (o "1:30" sozinho não dizia o que era).
    clockWait: sk('hud.royale.clockWait').toUpperCase(),
    clockShrink: sk('hud.royale.clockShrink').toUpperCase(),
  };
  const strikePrices = STRIKE_SHOP.map((it) => `$${moneyText(it.price)}`);

  /** M6 (fase 4b): o modificador está ligado agora (pela máscara que a view mostra)? */
  function chaosOn(bit: number): boolean {
    const c = sim.view().chaos;
    return c !== null && (c.masks[0]! & bit) !== 0;
  }
  /** M6 (fase 4b): as cores do confete da Festa (as do "poof" da morte) e a próxima a sair. */
  const CONFETTI_COLORS = [0xff7a1a, 0x2e8bff, 0x3ddc97, 0xa66bff, 0xffd23f, 0xff6fb5, 0xffffff] as const;
  let confettiNext = 0;
  /** Pedidos de confete que ainda cabem neste quadro (a Big Brrt são 20 tiros por segundo). */
  let confettiLeft = CONFETTI_PER_FRAME;
  /** O próprio corpo de um jogador local (em 3ª pessoa e no sofá ele não some para ninguém da tela). */
  function localBody(i: number): boolean {
    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const c = slots[sIdx]!.controller;
      if (c >= 0 && entityIndex(sim.controllerEntity(c)) === i) return true;
    }
    return false;
  }
  function confetti(x: number, y: number, z: number): void {
    if (confettiLeft <= 0) return;
    confettiLeft--;
    for (let k = 0; k < 2; k++) {
      const color = CONFETTI_COLORS[confettiNext++ % CONFETTI_COLORS.length]!;
      pushDebris(fx, x, y, z, 0, 2.5, 0, color, 4, 2.2);
    }
  }
  /** M6 (fase 4): os nomes dos modificadores (pelo bit) e a chave da última linha montada. */
  const modNames = MODIFIERS.map((id) => t(`mod.${id}` as StringKey).toUpperCase());
  /**
   * M10 (fase 4): no mapa com a gravidade da Lua de série (a Estação Lunar), "LUA" fica fixa na linha dos modificadores
   * em todo modo (é assim que o jogador sabe por que pula tão alto); a Roleta nunca a sorteia lá.
   */
  const lunarMap = (loaded.simMap.gravity ?? 1) <= CHAOS_MODS.lowGravity;
  const lunarName = modNames[MODIFIERS.indexOf('lowGravity')]!;
  if (lunarMap) sharedHud.modsLine = lunarName;
  let modsKey = -1;
  /** Remonta a linha dos modificadores só quando a máscara (ou o aviso) muda. */
  function refreshModsLine(masks: Int32Array): void {
    const active = masks[0]!;
    const next = masks[1]!;
    const key = active * 65536 + next;
    if (key === modsKey) return;
    modsKey = key;
    const nameOf = (mask: number): string => {
      for (let i = 0; i < modNames.length; i++) if ((mask & (1 << i)) !== 0) return modNames[i]!;
      return '';
    };
    if (next !== active) {
      sharedHud.modsLine = t('hud.chaosSwap' as StringKey, {
        out: nameOf(active & ~next),
        in: nameOf(next & ~active),
      }).toUpperCase();
      sharedHud.modsWarn = true;
      return;
    }
    const names: string[] = [];
    if (lunarMap && (active & MOD.lowGravity) === 0) names.push(lunarName);
    for (let i = 0; i < modNames.length; i++) if ((active & (1 << i)) !== 0) names.push(modNames[i]!);
    sharedHud.modsLine = names.join(' · ');
    sharedHud.modsWarn = false;
  }
  /** M6 (fase 3): o Jugg vivo agora (índice), ou -1. */
  function juggIndex(v: SimView): number {
    for (let i = 0; i < v.count; i++) {
      if (
        v.alive[i] === 1 &&
        v.kind[i] === ENTITY_KIND.bobo &&
        v.team[i] === 1 &&
        (v.flags[i]! & ENTITY_FLAG.dead) === 0
      )
        return i;
    }
    return -1;
  }
  /** M6 (fase 3): quantos caçam o Jugg (a conta da vida dele, a mesma da sim). */
  function huntersOf(v: SimView): number {
    let n = 0;
    for (let i = 0; i < v.count; i++) if (v.alive[i] === 1 && v.kind[i] === ENTITY_KIND.bobo && v.team[i] !== 1) n++;
    return n;
  }
  /** O Jugg da última olhada (para o kill feed avisar quando ele muda). */
  let lastJugg = -1;
  const juggFeed = { is: t('feed.juggIs' as StringKey), jugg: t('feed.jugg' as StringKey) };
  /** M6 (fase 3): "Fulano  virou o  Jugg". */
  function feedJugg(v: SimView, j: number): void {
    if (!showKillFeed) return;
    pushKillFeed(killFeed, nameOf(v, j), teamColors[1] ?? COLORS.texto, juggFeed.is, juggFeed.jugg, COLORS.acao, false);
  }
  /** M6 (fase 1): um ponto do Domination mudou de dono ("Laranja  capturou  Ponto B"). */
  function feedPoint(index: number, team: number, captured: boolean): void {
    if (!showKillFeed) return;
    const color = teamColors[team] ?? COLORS.texto;
    pushKillFeed(
      killFeed,
      pointFeed.teams[team] ?? '',
      color,
      captured ? pointFeed.captured : pointFeed.lost,
      pointFeed.points[index] ?? '',
      COLORS.acao,
      false,
    );
  }

  /** M2 (fase 2d): preenche o placar do Tab (bobos por abates, depois menos mortes; ordenação sem alocar). */
  function fillScoreboard(v: SimView): void {
    let n = 0;
    for (let i = 0; i < v.count && n < SCOREBOARD_MAX_ROWS; i++) {
      if (v.alive[i] !== 1 || v.kind[i] !== ENTITY_KIND.bobo) continue;
      if (hordeArmed && v.team[i] === 1) continue;
      // M9 (fase 5): os bots fora de jogo pelo dono (a reserva, os tirados) não estão na partida.
      if (ownerHidden(v, i)) continue;
      let k = n++;
      while (k > 0) {
        const p = scoreOrder[k - 1]!;
        // M6 (fase 3): no Juggernaut a ordem é a dos pontos de Jugg (depois os abates). M13 (Q1a): no Gun Game, a do
        // nível (os pontos).
        const pi = juggernaut || gunGame ? v.points[i]! - v.points[p]! : 0;
        const better =
          pi > 0 ||
          (pi === 0 && (v.kills[i]! > v.kills[p]! || (v.kills[i] === v.kills[p] && v.deaths[i]! < v.deaths[p]!)));
        if (!better) break;
        scoreOrder[k] = p;
        k--;
      }
      scoreOrder[k] = i;
    }
    scoreboard.rowCount = n;
    refreshDirectorNote();
    scoreboard.teamCount = solo ? 0 : hordeArmed ? 1 : recipe.teams.length;
    for (let tIdx = 0; tIdx < scoreboard.teamScores.length; tIdx++)
      scoreboard.teamScores[tIdx] = v.match.teamScore[tIdx] ?? 0;
    const human = humans > 0 ? entityIndex(sim.controllerEntity(me)) : aquarium ? aqFollowed() : -1;
    // O líder da escada é sempre a primeira linha.
    if (gunGame) scoreboard.crownRow = ladderLeader(v) >= 0 ? 0 : -1;
    for (let r = 0; r < n; r++) {
      const i = scoreOrder[r]!;
      scoreboard.name[r] = nameOf(v, i);
      // M13 (Q4): o tipo do bot de nome sorteado ("· Chill Bob").
      // M13 (Q4, revisão): nunca para quem é ou foi jogador (o lugar que um jogador assumiu muda de nome).
      if (scoreboard.tag) {
        const c = v.controller[i]!;
        scoreboard.tag[r] = v.kind[i] === ENTITY_KIND.bobo && !everHuman.has(c) ? (botTagLabels[c] ?? '') : '';
      }
      scoreboard.team[r] = v.team[i]!;
      // M13 (Q1a, revisão): no Gun Game a 1ª coluna é o NÍVEL (o mesmo número da HUD).
      scoreboard.kills[r] = gunGame ? brief.ladderLevel(v.points[i]!, briefLadder.length) : v.kills[i]!;
      // M14 (T): a arma de cada um ao lado do nível, e a coroa do líder.
      if (gunGame) (scoreboard.detail ??= [])[r] = weaponNames[briefLadder[ladderLevel(v, i)]!] ?? '';
      scoreboard.deaths[r] = v.deaths[i]!;
      scoreboard.assists[r] = v.assists[i]!;
      scoreboard.local[r] = i === human ? 1 : 0;
      scoreboard.dead[r] = (v.flags[i]! & ENTITY_FLAG.dead) !== 0 ? 1 : 0;
    }
  }

  /**
   * M2 (fase 2c): alguém morreu. A vista que seguia a vítima entra na tela de morte (câmera parte da mira atual). Para o
   * humano: a conta da derrota feia, a dica (1 vez por partida) e a mira zerada, que vira o cursor do radial.
   */
  function onDeath(s: Sim, victim: number, killer: number, weapon: number, headshot = false): void {
    const human = humans > 0 ? s.controllerEntity(me) : NULL_ENTITY;
    if (human !== NULL_ENTITY && killer === human && victim !== human) deathsWithoutKill = 0;
    // M7 (fase 9): no Aquário, quem matou o bobo seguido (a câmera passa para ele depois da câmera de morte).
    if (aquarium && slots[0]!.controller >= 0 && s.controllerEntity(slots[0]!.controller) === victim) aqKiller = killer;
    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const slot = slots[sIdx]!;
      if (slot.controller < 0 || s.controllerEntity(slot.controller) !== victim) continue;
      const c = slot.desc.camera;
      beginDeath(slot.death, victim, killer, weapon, c.yaw, c.pitch, headshot);
      syncPrimary(s.view(), victim, slot.controller);
      // M12 (fase 2, revisão): o que o jogador segurava na morte (só isso segura o seletor).
      const seat = seatOf(slot.controller);
      if (seat >= 0 && frameRaw !== null) {
        const b = seat > 0 ? extraDevices[seat - 1] : undefined;
        const pad = b === undefined ? padIndex : b.kind === 'gamepad' ? b.index : 0;
        snapshotHeld(slot.death, frameRaw, b !== undefined ? b.kind : device, pad);
      }
      if (victim !== human || slot.controller !== me) continue;
      deathsWithoutKill++;
      if (
        !hardHintUsed &&
        (deathsWithoutKill >= HARD_TIME.deathsWithoutKill ||
          losingBadly(s.view(), entityIndex(victim), ffa, timeLimitS * s.hz, scoreLimit))
      ) {
        slot.death.hint = true;
        hardHintUsed = true;
      }
      player.setAngles(0, 0);
    }
  }

  /**
   * M2 (fase 2c): o relógio das telas de morte e o radial do humano. O giro de mira do quadro (mouse ou analógico) move
   * o cursor (a mira volta a zero a cada quadro; a câmera de morte não usa a do mapeador); a roda e os botões de troca
   * de arma passam a opção; no toque, tocar numa opção escolhe. A escolha vai para `InputFrame.primary` e vale no
   * próximo spawn.
   */
  const pickFrame: PickerFrame = {
    st: slots[0]!.death,
    hud: slots[0]!.model,
    m: player,
    raw: createRawInputState(),
    player: 0,
    kind: device,
    pad: 0,
    dt: 0,
  };
  function updateDeaths(dt: number, raw: RawInputState): void {
    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const st = slots[sIdx]!.death;
      if (st.t < 0) continue;
      st.t += dt;
      const seat = humans > 0 ? seatOf(slots[sIdx]!.controller) : -1;
      if (seat < 0 || paused) continue;
      const m = seat === 0 ? player : extras[seat - 1]!;
      // M9 (fase 3b): na eliminação não há próxima vida; e o radial só anda nas armas que o time pode pegar.
      if (sandboxElimination) continue;
      const ent = sim.controllerEntity(slots[sIdx]!.controller);
      if (ent === NULL_ENTITY || picks.listFor(sim.view(), entityIndex(ent)) < 0) continue;
      // M12 (fase 2, playtest): o seletor só destrava depois de soltar o que estava apertado na hora da morte (ou
      // sozinho em 1,5 s).
      if (!st.armed) st.armed = deathArmed(st, raw);
      const b = seat > 0 ? extraDevices[seat - 1] : undefined;
      const f = pickFrame;
      f.st = st;
      f.hud = slots[sIdx]!.model;
      f.m = m;
      f.raw = raw;
      f.player = seatNum[seat]!;
      f.kind = b !== undefined ? b.kind : device;
      f.pad = b === undefined ? padIndex : b.kind === 'gamepad' ? b.index : 0;
      f.dt = dt;
      picks.update(f);
    }
  }

  // --- M13 (Q1a): a partida que se explica (a lógica em `mode-brief.ts`; aqui só a cola) ---
  const briefKindNow = brief.briefKind(recipe);
  const zombieWavesGoal = zombiesMode ? (recipe.zombies?.waves ?? ZOMBIES_DEFAULTS.waves) : 0;
  const momentExtras: hf.MomentExtras = { strikeTeam: strikeMode ? startTeam : -1, zombieWaves: zombieWavesGoal };
  const briefLocals: number[] = [];
  const briefLadder = (recipe.weapons?.ladder ?? []).map(weaponCodeOf).filter((c) => c >= 0);
  const briefCtx: brief.BriefContext = {
    kind: briefKindNow,
    locals: briefLocals,
    nameOf: (i) => nameOf(sim.view(), i),
    zombieWaves: zombieWavesGoal,
    // A maior onda desta configuração antes da partida (o "NOVO RECORDE!" quando passa dela).
    zombieRecord:
      zombiesMode && request.kind === 'play' && humans > 0 && !aquarium
        ? zombieRecord(host.stats.current, zombieRecordKey(recipe, humans))
        : 0,
  };
  const briefWatch = brief.createBriefWatch(sim.view().capacity);
  let briefWaiting = false;
  const briefNotice = (text: string): void => hf.showNotice(matchFeel, text, briefWaiting);
  /** Os avisos de momento do modo (o 1º infectado, o nível, a Boom Box na mão, a caixa, o recorde). */
  function watchModeBrief(waiting: boolean): void {
    briefWaiting = waiting;
    briefLocals.length = 0;
    for (let k = 0; k < slots.length; k++) {
      const c = slots[k]!.controller;
      if (c >= 0 && humans > 0 && seatOf(c) >= 0) briefLocals.push(entityIndex(sim.controllerEntity(c)));
    }
    brief.watchBrief(briefWatch, sim.view(), briefCtx, timeS, briefNotice);
  }
  // --- M14 (T): o Gun Game na tela (a lógica em `../gun-game-hud.ts`, que vem no pedido; aqui só a cola) ---
  const gg =
    gunGame && request.gunGame !== undefined
      ? request.gunGame(
          {
            sim: {
              ENTITY_FLAG,
              ENTITY_KIND,
              NULL_ENTITY,
              WEAPON_CODE,
              entityIndex,
              isOwnerDormant,
              ladderLeader,
              ladderLevel,
              ladderTop,
              onLastRung,
            },
            sees: seesThrough,
            ladder: briefLadder,
            hz: sim.hz,
            views: () => slots.length,
            ffa,
            viewEntity: (s) => {
              const c = s < slots.length ? slots[s]!.controller : -1;
              return c >= 0 ? sim.controllerEntity(c) : NULL_ENTITY;
            },
            hidden: (i) => hiddenNow[i] === 1,
            seatOf: localSeatOf,
            nameOf: (i) => nameOf(sim.view(), i),
            weaponName: (code) => weaponNames[code] ?? '',
            notice: briefNotice,
            level: matchSound.gunGame.level,
            leader: matchSound.gunGame.leader,
          },
          sim.view().capacity,
        )
      : null;
  const ggItem: LadderItem = { weapon: -1, yaw: 0, grow: 0 };
  const ggCrown: CrownTarget = { entity: -1, last: false };
  /**
   * A tira neste quadro com 1 vista (px; 0 = sem ela): o kill feed fica ao lado ou embaixo, o aviso central embaixo, e a
   * tabela do Tab embaixo de `base` (o pé sem o aviso: ela não pula com ele).
   */
  const strip = { right: 0, top: 0, foot: 0, base: 0 };
  /** O Tab estava aberto no quadro anterior: a tira fica sem o aviso. */
  let boardOpen = false;
  /** A coroa em cima do líder que a vista enxerga; quem está na última arma, na marca do Jugg (sempre à vista). */
  function fillGunGameMarks(g: GunGameHud, s: number, m: HudModel, v: SimView, e: number, lay: HudScreenLayout): void {
    const cam = slots[s]!.desc.camera;
    const view = lay.views[s]!;
    if (m.dead) return;
    g.crown(s, v, e, cam.x, cam.y, cam.z, ggCrown);
    const i = ggCrown.entity;
    if (i < 0) return;
    const x = v.position[i * 3]!;
    const y = v.position[i * 3 + 1]! + JUGG_MARK_HEIGHT_M * drawnScale(v, i);
    const z = v.position[i * 3 + 2]!;
    if (ggCrown.last) {
      projectToEdge(cam, view, x, y, z, Math.max(16, view.height * 0.06), projected);
      m.juggMark[0] = projected[0]!;
      m.juggMark[1] = projected[1]!;
      // Embaixo da tira, não atrás dela (o lugar dela no quadro anterior).
      const strip = g.models[s]!;
      const half = 26 * view.scale;
      if (strip.bottom > 0 && projected[0]! > strip.left - half && projected[0]! < strip.right + half)
        m.juggMark[1] = Math.max(projected[1]!, strip.bottom + half * 0.6);
      m.juggMarkOn = true;
      m.juggMarkLabel = g.mark;
      m.juggMarkColor = LADDER_GOLD;
    } else if (projectToView(cam, view, x, y, z, projected)) {
      const u = Math.max(2, Math.round(1.5 * view.scale));
      paintCrown(slots[s]!.hud, projected[0]! - u * 3.5, projected[1]! - u * 5, u, LADDER_GOLD, true);
    }
  }
  /** A tira de fichas da vista (e o aviso), e a arma que gira ao lado dela. */
  function drawGunGame(
    g: GunGameHud,
    s: number,
    v: SimView,
    e: number,
    fonts: UiFonts | null,
    lay: HudScreenLayout,
  ): void {
    const slot = slots[s]!;
    const item = (slot.desc.item ??= createViewItemDesc());
    if (matchFeel.endAge >= 0 || !g.fill(s, v, e, reduceFx(), boardOpen)) return;
    const view = lay.views[s]!;
    const m = g.models[s]!;
    const single = lay.views.length === 1;
    const counting = v.match.phase === 'warmup' && v.match.countdownTicks > 0;
    const gap = HUD_METRICS.gap * view.scale;
    let top = g.top(fonts, view);
    const hit = slot.model.primaryHit;
    // Morto, o aviso da queda fica embaixo da contagem de renascer (no toque, ela sai do meio).
    if (slot.model.dead) top = hit.countFoot + gap;
    // Na contagem, no lugar do relógio (que está parado e não aparece): embaixo dela, cobria a mira.
    else if (single && counting) top = view.y + Math.max(view.insetTop, HUD_METRICS.marginY * view.scale);
    else if (single)
      top = Math.max(HUD_METRICS.marginY * view.scale, sharedBounds[4]!, sharedBounds[1]! + sharedBounds[3]! + gap);
    g.draw(slot.hud, fonts, s, view, top, slot.model.dead ? hit.countX : undefined);
    if (single) {
      strip.right = m.clear;
      strip.top = top;
      strip.foot = m.bottom + gap;
      strip.base = m.foot + gap;
    }
    g.item(s, v, reduceFx(), ggItem);
    if (ggItem.weapon < 0 || m.itemSize <= 0) return;
    item.model = modelOf(ggItem.weapon);
    item.x = m.itemX;
    item.y = m.itemY;
    item.size = m.itemSize * ggItem.grow;
    item.yaw = ggItem.yaw;
    item.gold = ggItem.weapon === WEAPON_CODE.knife;
  }
  /** A linha do placar no resultado. */
  function ladderScore(v: SimView, human: number, couch: boolean): string {
    if (!couch) return gg!.scoreLine(v.points[human]!);
    const won = seatCtrl.some((c) => v.points[entityIndex(sim.controllerEntity(c))]! >= briefLadder.length);
    return won ? gg!.scoreLine(briefLadder.length) : '';
  }
  /** A linha do FFA ("2º de 8 · 7/15"); a do Gun Game ("Líder: Jorge · Nível 3 de 15"), só nas câmeras sem HUD. */
  const modeLineKey = new Int32Array(6).fill(-2);
  const modeStanding: brief.Standing = { place: 0, count: 0 };
  function refreshModeLine(): void {
    if (briefKindNow !== 'gunGame' && briefKindNow !== 'ffa') return;
    const v = sim.view();
    if (v.chaos !== null) return;
    const rungs = briefKindNow === 'gunGame' ? briefLadder.length : 0;
    const score = rungs > 0 ? v.points : v.kills;
    // M14 (T): cada vista tem a tira dela.
    const hasStrip =
      rungs > 0 && !(aquarium && pilot < 0 && (aqCam === AQUARIUM_CAMERA.free || aqCam === AQUARIUM_CAMERA.top));
    const leader = brief.leaderOf(v, score);
    // Com 1 jogador nesta tela, a posição dele; no sofá (e no Aquário), quem lidera. Revisão: os assentos locais (no
    // online o `humans` conta todo mundo da sala).
    const h = seatCtrl.length === 1 ? entityIndex(sim.controllerEntity(me)) : -1;
    const single = h >= 0 && h < v.count;
    if (single) brief.standingOf(v, h, score, modeStanding);
    const k = modeLineKey;
    const a = single ? modeStanding.place : -1;
    const b = single ? modeStanding.count : -1;
    const c = single ? score[h]! : -1;
    const d = leader;
    const e = leader >= 0 ? score[leader]! : -1;
    // Morto, a linha sai (a faixa de quem matou fica logo embaixo do placar); na contagem também (a plaquinha dela
    // cresceu com o objetivo e subia até a linha).
    const mv = v.match;
    const hidden =
      hasStrip || (single && (v.flags[h]! & ENTITY_FLAG.dead) !== 0) || (mv.phase === 'warmup' && mv.countdownTicks > 0)
        ? 1
        : 0;
    if (k[0] === a && k[1] === b && k[2] === c && k[3] === d && k[4] === e && k[5] === hidden) return;
    k[0] = a;
    k[1] = b;
    k[2] = c;
    k[3] = d;
    k[4] = e;
    k[5] = hidden;
    const line =
      hidden === 1
        ? ''
        : brief.modeLine({
            rungs,
            mine: c,
            place: a,
            count: b,
            leaderName: leader >= 0 ? nameOf(v, leader) : '',
            leaderScore: e,
            goal: scoreLimit,
          });
    sharedHud.modsLine = lunarMap && line !== '' ? `${lunarName} · ${line}` : lunarMap ? lunarName : line;
    sharedHud.modsWarn = false;
  }
  /** O nome do botão de usar por vista (como o do "R recarrega"), para "SEGURE [E] LEVANTAR". */
  const useKind: (DeviceKind | null)[] = [null, null, null, null];
  const useKey = ['', '', '', ''];
  const useGlyph = [-1, -1, -1, -1];
  const reviveHoldText = t('hud.revive.hold' as StringKey);
  const healHoldText = t('hud.royale.healHold' as StringKey);
  const reviveDoing = t('hud.revive.doing' as StringKey).toUpperCase();
  const reviveHoldUpper = reviveHoldText.toUpperCase();
  const healHoldUpper = healHoldText.toUpperCase();
  /** M13 (Q1b): a tecla do usar de cada vista pelo `use-key.ts` (a letra no Switch, o USAR no toque, sem o "(segurar)"). */
  const useCaps = [createKeyCap(), createKeyCap(), createKeyCap(), createKeyCap()];
  const useProfile: (ControlProfile | null)[] = [null, null, null, null];
  function useLabel(s: number, kind: DeviceKind): void {
    if (kind === useKind[s] && profiles[kind] === useProfile[s]) return;
    useKind[s] = kind;
    useProfile[s] = profiles[kind];
    const cap = actionKeyCap(profiles[kind], 'use', platform.id === 'switch', useCaps[s]!);
    useKey[s] = cap.key;
    useGlyph[s] = cap.glyph;
  }
  /** Mostra "SEGURE [botão] <texto>" embaixo da retícula (no lugar do "R recarrega"); sem botão (o toque), a plaquinha. */
  function usePrompt(s: number, seat: number, m: HudModel, text: string, upper: string): void {
    useLabel(s, seat === 0 ? device : (extraDevices[seat - 1]?.kind ?? device));
    if (useKey[s] === '' && useGlyph[s]! < 0) {
      m.interact = HUD_INTERACT.text;
      m.interactName = upper;
      return;
    }
    m.reloadKey = useKey[s]!;
    m.reloadGlyph = useGlyph[s]!;
    m.reloadText = text;
  }
  /**
   * Perto do colega caído (Zombies, Royale): "SEGURE [E] LEVANTAR" e, segurando, "LEVANTANDO" com o tempo que falta
   * (pelo `reviveTicks` dele); no Royale, com vida ≤ 70% e kit, "SEGURE [E] CURAR".
   */
  function fillHelpPrompt(s: number, m: HudModel, v: SimView, e: number): void {
    if ((!zombiesMode && !royaleMode) || m.dead || m.downed !== HUD_DOWNED.none || (m.endBanner ?? '') !== '') return;
    if (m.centerLabel !== '' || m.buyTitle !== '') return;
    const seat = humans > 0 ? seatOf(slots[s]!.controller) : -1;
    if (seat < 0) return;
    const mate = brief.downedMateNear(v, e, ZOMBIES_DOWN.reviveRangeM);
    if (mate >= 0) {
      const done = v.reviveTicks[mate]!;
      const mapper = seat === 0 ? player : extras[seat - 1];
      if (done > 0 && mapper !== undefined && mapper.isDown('use')) {
        const buddy = (v.perks[e]! & PERK.buddy) !== 0;
        const need = ZOMBIES_DOWN.reviveS * (buddy ? ZOMBIE_PERKS.buddyReviveMul : 1) * sim.hz;
        m.centerLabel = reviveDoing;
        m.centerValue = Math.max(0, need - done) / sim.hz;
        m.reloadKey = '';
        m.reloadGlyph = -1;
        return;
      }
      usePrompt(s, seat, m, reviveHoldText, reviveHoldUpper);
      return;
    }
    if (
      royaleMode &&
      m.interact === HUD_INTERACT.none &&
      v.heals[e]! > 0 &&
      v.healTicks[e] === 0 &&
      m.health <= m.maxHealth * 0.7
    ) {
      usePrompt(s, seat, m, healHoldText, healHoldUpper);
    }
  }
  // --- M13 (Q1b): a tecla na plaquinha de interagir, o nascer protegido e a retícula que reage (a cola) ---
  const reticles = [createReticleState(), createReticleState(), createReticleState(), createReticleState()];
  const spawnGuard = createSpawnGuard(1);
  const protectTotalS = recipe.players?.spawnProtectionS ?? MATCH_DEFAULTS.spawnProtectionS;
  /** O P1 no toque tem o que usar perto (o botão USAR aparece no próximo quadro) e o tempo da HUD deste quadro. */
  let touchUseWanted = false;
  /**
   * M13 (C1): o papel do botão dividido de cada assento (`USE_READY`, `sharedUseMode` em `use-ready.ts`), refeito a
   * cada HUD; o mapeador lê no quadro seguinte. Por vista: o que a HUD bloqueia (a munição da parede já cheia, a troca
   * de volta pela arma que o jogador largou) e a arma que ele largou na última troca.
   */
  const seatUseReady = new Uint8Array(4);
  const viewUseBlocked = new Uint8Array(4);
  const droppedWeapon = [createDroppedWeapon(), createDroppedWeapon(), createDroppedWeapon(), createDroppedWeapon()];
  /** O item do chão da última `swapWeaponNear` (-1 = nenhum). */
  let swapNearIndex = -1;
  let hudDt = 0;
  /** O placar do toque (o toque na plaquinha do alto). */
  const touchBoard = createTapToggle();
  function fillAimHud(s: number, m: HudModel, v: SimView, e: number, held: WeaponDef | null): void {
    const slot = slots[s]!;
    const seat = humans > 0 ? seatOf(slot.controller) : -1;
    // Revisão: o gerador da Fortaleza (o conserto é segurar o usar perto dele) também tem o aviso de interagir.
    const free = !m.dead && m.downed === HUD_DOWNED.none && m.centerLabel === '' && (m.endBanner ?? '') === '';
    if (free && seat >= 0 && m.interact === HUD_INTERACT.none && generatorRepairNear(v, e)) {
      m.interact = HUD_INTERACT.repair;
    }
    // M13 (C1): o papel do botão do usar dividido com a recarga (a mesma conta na plaquinha e no mapeador do jogador).
    const reloading = (v.flags[e]! & ENTITY_FLAG.reloading) !== 0;
    const blocked = viewUseBlocked[s] === 1;
    const mode = seat >= 0 ? sharedUseMode(m, reviveHoldText, blocked, reloadWouldAct(m, held, reloading)) : 0;
    if (seat >= 0) seatUseReady[seat] = mode;
    if (m.interact !== HUD_INTERACT.none && seat >= 0) {
      useLabel(s, seat === 0 ? device : (extraDevices[seat - 1]?.kind ?? device));
      const cap = useCaps[s]!;
      m.interactKey = cap.key;
      m.interactGlyph = cap.glyph;
      // O "SEGURE:" do botão dividido: só quando o toque não basta (recarregaria, ou nada a usar no toque).
      m.interactHold = cap.hold || (cap.shared && mode !== USE_READY.tap);
    } else {
      m.interactKey = '';
      m.interactGlyph = -1;
      m.interactHold = false;
    }
    // O USAR do toque (botão próprio): a plaquinha ou o colega caído, e a cura.
    const near = seat >= 0 && hudUseNear(m, reviveHoldText);
    if (s === 0 && seat === 0) {
      const healOn = (m.reloadKey !== '' || (m.reloadGlyph ?? -1) >= 0) && m.reloadText === healHoldText;
      // Revisão: no Royale, o USAR também sempre que o kit cura (a plaquinha só abaixo de 70%).
      const heal = royaleMode && m.interact === HUD_INTERACT.none && royaleHealAvailable(v, e, m.health, m.maxHealth);
      touchUseWanted = near || (!m.dead && (healOn || heal));
    }
    const left = seat >= 0 && !m.dead ? protectLeftS(spawnGuard, v, e, protectTotalS, sim.hz) : 0;
    m.protectS = left;
    m.protectFrac = protectTotalS > 0 ? left / protectTotalS : 0;
    let onEnemy = false;
    if (seat >= 0 && !m.dead && held !== null && held.fire !== WEAPON_FIRE.thrown && m.scope < 0.5) {
      const fl = v.flags[e]!;
      const cam = slot.desc.camera;
      onEnemy = enemyAtReticle(
        v,
        e,
        ffa,
        v.position[e * 3]!,
        v.position[e * 3 + 1]! + viewEyeHeight(v, e, fl),
        v.position[e * 3 + 2]!,
        cam.x,
        cam.y,
        cam.z,
        cam.yaw,
        cam.pitch,
        Math.min(held.rangeM, far * RETICLE.farFrac),
        hiddenNow,
      );
    }
    if (stepReticle(reticles[s]!, onEnemy, hudDt, reduceFx())) m.crosshairColor = COLORS.perigo;
  }
  /** O encaixe dos botões de toque (refeito quando a tela muda) e o USAR, que só aparece com o que usar perto. */
  const touchFitKey = createTouchFitKey();
  let plateKeepOut = 0;
  const useControl = touchControlIndex('use');
  function syncTouchFit(width: number, height: number): void {
    const layout = player.profile.touch;
    if (layout === null) return;
    const g = platform.graphics;
    // Revisão: longe da plaquinha do placar do alto pela meia largura de verdade dela (a maior da partida: sem vaivém).
    const b = sharedBounds;
    if (b[2]! > 0) {
      const halfW = Math.max(Math.abs(b[0]! - width / 2), Math.abs(b[0]! + b[2]! - width / 2));
      plateKeepOut = Math.max(plateKeepOut, Math.ceil(halfW + TOUCH_FIT.gapPx * g.pixelRatio));
    }
    const scale = refitTouchLayout(
      touchFitKey,
      layout,
      touchFit,
      width,
      height,
      g.pixelRatio,
      g.safeArea,
      plateKeepOut,
    );
    if (scale >= 0)
      host.log(`[partida] toque: encaixe ${width}×${height} ×${g.pixelRatio} (escala ${scale.toFixed(2)})`);
    // Segurando o USAR (plantando, levantando o colega), ele fica até soltar; revisão: no Aquário, o "Usar: assumir";
    // e na borda do alcance ele fica apagado `USE_NEAR.ghostS` (sem aceitar aperto) em vez de piscar.
    const wanted = touchUseWanted || aqCanTake();
    if (wanted) useSeenS = timeS;
    touchFit.hidden[useControl] = useButtonState(wanted, player.isTouchControlDown('use'), timeS - useSeenS);
  }
  let useSeenS = -1e9;

  /** O último zumbi da onda e a caixa que mudou de lugar (por `BOX_MARK_S`), na borda da vista (a marca do Jugg). */
  const zombieLastLabel = t('hud.zombies.lastMark' as StringKey).toUpperCase();
  const zombieBoxLabel = t('hud.zombies.boxMark' as StringKey).toUpperCase();
  function fillZombieMarks(m: HudModel, v: SimView, cam: ProjectCamera, rect: ProjectRect): void {
    const last = v.match.lastZombie;
    const mo = v.mapObjects;
    let x: number;
    let y: number;
    let z: number;
    let label: string;
    if (last !== NULL_ENTITY && isCurrentEntity(v, last)) {
      const i = entityIndex(last);
      x = v.position[i * 3]!;
      y = v.position[i * 3 + 1]! + JUGG_MARK_HEIGHT_M * drawnScale(v, i);
      z = v.position[i * 3 + 2]!;
      label = zombieLastLabel;
    } else if (mo !== null && mo.boxSpots > 0 && brief.boxMarkOn(briefWatch, timeS)) {
      const i = mo.boxState[BOX.active]!;
      x = mo.boxX[i]!;
      y = mo.boxY[i]! + 1.4;
      z = mo.boxZ[i]!;
      label = zombieBoxLabel;
    } else return;
    projectToEdge(cam, rect, x, y, z, Math.max(16, rect.height * 0.06), projected);
    m.juggMark[0] = projected[0]!;
    m.juggMark[1] = projected[1]!;
    m.juggMarkOn = true;
    m.juggMarkLabel = label;
  }
  /** "JUGG 62%" na marca do Jugg (montada só quando a porcentagem muda). */
  const juggPct: brief.PctLabel = { pct: -1, text: '' };
  /**
   * A loja do BoboStrike: o estado de cada item e o preço (ou "Já tem") por vista. Revisão: a lista dos preços é uma
   * por combinação de estados (nunca alterada no lugar): o anel largo guarda o encaixe pela identidade dela, e vistas
   * com a mesma combinação dividem a mesma lista.
   */
  const shopCatsByKey = new Map<number, readonly string[]>();
  const shopKey = new Float64Array(4).fill(-1);
  const shopCatsOf: (readonly string[])[] = [strikePrices, strikePrices, strikePrices, strikePrices];
  const shopScratch = new Uint8Array(STRIKE_SHOP.length);
  const strikeOwned = t('hud.strike.owned' as StringKey);
  const strikeBuyHint = t('hud.strike.buyHint' as StringKey).toUpperCase();
  const strikeDefOnly = t('hud.strike.defOnly' as StringKey);
  function fillShopStates(s: number, m: HudModel, v: SimView, e: number): void {
    const states = m.primaryState;
    if (states === undefined) return;
    brief.strikeShopStates(v, e, brief.strikeAttackers(v), states);
    m.primaryStateCount = STRIKE_SHOP.length;
    // A chave: 2 bits por item (13 itens cabem num número exato).
    let key = 0;
    for (let i = STRIKE_SHOP.length - 1; i >= 0; i--) key = key * 4 + states[i]!;
    if (key !== shopKey[s]) {
      shopKey[s] = key;
      let cats = shopCatsByKey.get(key);
      if (cats === undefined) {
        cats = STRIKE_SHOP.map((_, i) =>
          states[i] === brief.SHOP_ITEM.owned
            ? strikeOwned
            : states[i] === brief.SHOP_ITEM.otherSide
              ? strikeDefOnly
              : strikePrices[i]!,
        );
        shopCatsByKey.set(key, cats);
      }
      shopCatsOf[s] = cats;
    }
    // A HUD só conhece "já tem" e "sem dinheiro": o kit do ataque fica apagado como o que já tem.
    for (let i = 0; i < STRIKE_SHOP.length; i++) {
      if (states[i] === brief.SHOP_ITEM.otherSide) states[i] = HUD_OPTION.owned;
    }
    m.primaryCategories = shopCatsOf[s]!;
  }
  /** O som da compra na hora do aperto (a sim não avisa): o item que dá ou o "não dá". */
  function buySound(v: SimView, e: number, pick: number): void {
    brief.strikeShopStates(v, e, brief.strikeAttackers(v), shopScratch);
    matchSound.cue?.(shopScratch[pick] === brief.SHOP_ITEM.ok ? 'compra' : 'compra-negada', timeS);
  }
  /** O Royale: quem saiu assiste (`royaleWatch` por vista: o bobo seguido) e o resultado sai no Pular. */
  const royaleWatch = new Int16Array(4).fill(-1);
  function royaleWatchTarget(s: number, v: SimView, killer: number): number {
    const cur = royaleWatch[s]!;
    if (cur >= 0 && brief.standing(v, cur)) return cur;
    const k = killer !== NULL_ENTITY && isCurrentEntity(v, killer) ? entityIndex(killer) : -1;
    let pick = k >= 0 && brief.standing(v, k) ? k : -1;
    for (let i = 0; i < v.count && pick < 0; i++) if (brief.standing(v, i)) pick = i;
    royaleWatch[s] = pick;
    return pick;
  }
  function royaleResultAsked(): boolean {
    if (player.wasPressed('jump')) return true;
    for (let k = 0; k < extras.length; k++) if (extras[k]!.wasPressed('jump')) return true;
    return false;
  }
  /** O Treino: "Zerar números" (a precisão, o TTK e os abates contam de novo a partir daqui). */
  let trainingKillsBase = 0;
  let trainingDeathsBase = 0;
  function resetTrainingNumbers(): void {
    const h = humans > 0 ? entityIndex(sim.controllerEntity(me)) : -1;
    matchStats = createMatchStats(matchStats.capacity);
    trainingKillsBase = h >= 0 ? sim.view().kills[h]! : 0;
    trainingDeathsBase = h >= 0 ? sim.view().deaths[h]! : 0;
    lastTraining = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
    host.log('[partida] treino: números zerados');
  }

  /**
   * M7 (fase 4): o HUD do BoboStrike desta vista: plantar (o portador no site) e desarmar (o defensor perto da bomba
   * plantada) embaixo da mira; a plaquinha do meio enquanto planta ou desarma; o anel da compra (o humano vivo, na
   * compra).
   */
  function fillStrikeHud(m: HudModel, v: SimView, e: number, slot: ViewSlot): void {
    const sv = v.strike;
    const rv = v.rounds;
    if (sv === null || rv === null || m.dead) return;
    const d = sv.data;
    const me = (v.generation[e]! * 65536 + e) >>> 0;
    const phase = rv.data[ROUND.phase];
    const atk = rv.data[ROUND.swapped] === 1 ? 1 : 0;
    // A contagem antes da 1ª rodada também é a fase 0 (a compra): o anel só com a rodada valendo.
    if (phase === ROUND_PHASE.buy && rv.data[ROUND.round]! > 0 && humans > 0 && seatOf(slot.controller) >= 0) {
      const money = v.points[e]!;
      if (money !== slot.buyMoney) {
        slot.buyMoney = money;
        slot.buyTitle = t('hud.strike.buyTitle' as StringKey, { money: moneyText(money) }).toUpperCase();
        // M13 (Q1a): o que compra (no toque, o toque na opção: sem a dica).
        if (!(slot.seat === 0 && device === 'touch')) slot.buyTitle += ` · ${strikeBuyHint}`;
      }
      m.buyTitle = slot.buyTitle;
      return;
    }
    if (phase !== ROUND_PHASE.live) return;
    const x = v.position[e * 3]!;
    const y = v.position[e * 3 + 1]!;
    const z = v.position[e * 3 + 2]!;
    if (d[STRIKE_DATA.planter]! >>> 0 === me && d[STRIKE_DATA.plantTicks]! > 0) {
      m.centerLabel = strikeTx.planting;
      m.centerValue = (STRIKE.plantS * sim.hz - d[STRIKE_DATA.plantTicks]!) / sim.hz;
      return;
    }
    if (d[STRIKE_DATA.defuser]! >>> 0 === me && d[STRIKE_DATA.defuseTicks]! > 0) {
      const need = (v.kit[e] === 1 ? STRIKE.kitDefuseS : STRIKE.defuseS) * sim.hz;
      m.centerLabel = strikeTx.defusing;
      m.centerValue = (need - d[STRIKE_DATA.defuseTicks]!) / sim.hz;
      return;
    }
    const bomb = d[STRIKE_DATA.bomb];
    if (bomb === BOMB.carried && d[STRIKE_DATA.carrier]! >>> 0 === me) {
      for (const site of sv.sites) {
        const dx = x - site.x;
        const dz = z - site.z;
        if (dx * dx + dz * dz <= site.radius * site.radius && Math.abs(y - site.y) < 2) {
          m.interact = HUD_INTERACT.text;
          m.interactName = strikeTx.plant;
        }
      }
    } else if (bomb === BOMB.planted && v.team[e] !== atk) {
      const dx = x - sv.pos[0]!;
      const dy = y - sv.pos[1]!;
      const dz = z - sv.pos[2]!;
      if (dx * dx + dy * dy + dz * dz <= STRIKE.defuseReachM * STRIKE.defuseReachM) {
        m.interact = HUD_INTERACT.text;
        m.interactName = strikeTx.defuse;
      }
    }
  }

  /**
   * M7 (fase 8): o HUD do Royale desta vista: o colete e os kits no lugar dos pontos; a troca de arma embaixo da mira
   * (com a arma do chão ao alcance); a cura em curso na plaquinha do meio; fora da zona (ou com ela para fechar), a
   * marca da zona na borda da tela; morto, a colocação.
   */
  function fillRoyaleHud(m: HudModel, v: SimView, e: number, slot: ViewSlot): void {
    const rv = v.royale;
    if (rv === null) return;
    // O colete se gasta (o do BoboStrike): o valor que sobra, montado só quando muda.
    const armor = v.armor[e]!;
    if (armor !== slot.royaleArmor) {
      slot.royaleArmor = armor;
      slot.royaleArmorText =
        armor > 0 ? t('hud.royale.armorKits' as StringKey, { armor }).toUpperCase() : royaleTx.kits;
    }
    m.points = v.heals[e]!;
    m.pointsLabel = slot.royaleArmorText;
    if (m.dead) {
      const place = rv.place[v.team[e]!] ?? 0;
      if (place !== slot.royalePlace) {
        slot.royalePlace = place;
        // Com o esquadrão ainda vivo (o colega de pé), assiste ele; fora, a colocação.
        slot.royaleOut = place > 0 ? t('hud.royale.out' as StringKey, { place }).toUpperCase() : royaleTx.spectate;
        slot.royaleOutWatch =
          place > 0 ? t('hud.royale.outWatch' as StringKey, { place }).toUpperCase() : royaleTx.spectate;
      }
      // M13 (Q1a): fora, assistindo, o "PULAR: RESULTADO" só quando o Pular já leva ao resultado (revisão: todo local
      // fora há `ROYALE_RESULT_DELAY_S`, na partida local).
      const resultReady = royaleOutAt >= 0 && timeS - royaleOutAt >= ROYALE_RESULT_DELAY_S;
      m.waitText = resultReady && !request.online && !aquarium ? slot.royaleOutWatch : slot.royaleOut;
      return;
    }
    if (v.healTicks[e]! > 0) {
      m.centerLabel = royaleTx.healing;
      m.centerValue = (ROYALE_HEAL_S * sim.hz - v.healTicks[e]!) / sim.hz;
    }
    // A troca: a arma do chão que a sim trocaria pelo usar (com a primária ocupada; RF, revisão: ou a pistola sem
    // reserva por uma com mais bala).
    if ((v.flags[e]! & ENTITY_FLAG.downed) === 0 && v.cookTicks[e]! < 0) {
      const code = swapWeaponNear(v, e);
      if (code !== WEAPON_NONE) {
        if (code !== slot.royaleSwapCode) {
          slot.royaleSwapCode = code;
          slot.royaleSwapText = t('hud.royale.swap' as StringKey, { name: weaponNames[code] ?? '' }).toUpperCase();
        }
        m.interact = HUD_INTERACT.text;
        m.interactName = slot.royaleSwapText;
      }
    }
  }

  /**
   * M11 (fase 4): a dica da troca das armas no mapa: a arma do chão ao alcance, outra que a primária de agora (a igual
   * entra passando por cima) e que ele pode ter (a regra de armas; o Jugg não pega), como a troca do Royale.
   */
  function fillMapWeaponHud(m: HudModel, v: SimView, e: number, slot: ViewSlot): void {
    const primary = v.loadout[e * WEAPON_SLOT_COUNT + WEAPON_SLOT.primary]!;
    if (primary === WEAPON_NONE || v.cookTicks[e]! >= 0 || (juggernaut && v.team[e] === 1)) return;
    const code = swapWeaponNear(v, e);
    const mask = v.weaponMask[e]!;
    if (code === WEAPON_NONE || code === primary || (mask !== 0 && (mask & weaponMaskBit(code)) === 0)) return;
    if (code !== slot.royaleSwapCode) {
      slot.royaleSwapCode = code;
      slot.royaleSwapText = t('hud.royale.swap' as StringKey, { name: weaponNames[code] ?? '' }).toUpperCase();
    }
    m.interact = HUD_INTERACT.text;
    m.interactName = slot.royaleSwapText;
  }

  /**
   * M7 (fase 8): a arma do chão que a sim trocaria agora pelo usar de `e` (a mais perto ao alcance), ou nenhuma. RF: a
   * mesma conta da sim (`royaleSwapSlot`).
   */
  function swapWeaponNear(v: SimView, e: number): number {
    const p = v.pickups;
    let best = WEAPON_NONE;
    let bestD = ROYALE_SWAP_REACH_M * ROYALE_SWAP_REACH_M;
    for (let i = 0; i < p.count; i++) {
      if (p.alive[i] !== 1) continue;
      const kind = p.kind[i]!;
      if (royaleSwapSlot(v.loadout, v.slotClip, v.slotReserve, e, kind, p.ticksLeft[i]! - ROYALE_AMMO_BASE) < 0)
        continue;
      const code = pickupWeapon(kind);
      const dx = p.position[i * 3]! - v.position[e * 3]!;
      const dy = p.position[i * 3 + 1]! - v.position[e * 3 + 1]!;
      const dz = p.position[i * 3 + 2]! - v.position[e * 3 + 2]!;
      const d = dx * dx + dz * dz;
      if (d <= bestD && dy > -0.6 && dy < 1.8) {
        bestD = d;
        best = code;
        swapNearIndex = i;
      }
    }
    return best;
  }

  /** M7 (fase 8, revisão): o esquadrão de todo humano local já tem colocação (está fora ou venceu). */
  function royaleLocalsOut(): boolean {
    const v = sim.view();
    const rv = v.royale;
    if (rv === null) return false;
    for (let p = 0; p < humans; p++) {
      const h = entityIndex(sim.controllerEntity(p));
      if (h >= v.count || (rv.place[v.team[h]!] ?? 0) === 0) return false;
    }
    return true;
  }

  /** M7 (fase 8): no Royale, os vivos e a zona (o relógio é o da espera ou do encolher). */
  const royaleLineKey = new Int32Array(3).fill(-2);
  function refreshRoyaleLine(): void {
    const v = sim.view();
    const rv = v.royale!;
    const d = rv.data;
    const stage = d[ZONE.stage]!;
    sharedHud.trainingLine = '';
    sharedHud.timeLeftS = stage < rv.zone.length ? d[ZONE.ticks]! / sim.hz : -1;
    sharedHud.clockLabel = d[ZONE.shrinking] === 1 ? royaleTx.clockShrink : royaleTx.clockWait;
    let alive = 0;
    for (let i = 0; i < v.count; i++) {
      if (v.alive[i] === 1 && v.kind[i] === ENTITY_KIND.bobo && (v.flags[i]! & ENTITY_FLAG.dead) === 0) alive++;
    }
    const state = stage >= rv.zone.length ? 2 : d[ZONE.shrinking]!;
    // O aviso: a zona fechando, ou o jogador (o 1º humano) fora dela.
    const h = humans > 0 ? entityIndex(sim.controllerEntity(me)) : -1;
    let outside = false;
    if (h >= 0 && h < v.count && (v.flags[h]! & ENTITY_FLAG.dead) === 0) {
      const c = rv.circle;
      const dx = v.position[h * 3]! - c[CIRCLE.cx]!;
      const dz = v.position[h * 3 + 2]! - c[CIRCLE.cz]!;
      outside = dx * dx + dz * dz >= c[CIRCLE.r]! * c[CIRCLE.r]!;
    }
    sharedHud.modsWarn = state === 1 || outside;
    const k = royaleLineKey;
    if (k[0] === alive && k[1] === state && k[2] === stage) return;
    k[0] = alive;
    k[1] = state;
    k[2] = stage;
    const key = state === 2 ? 'hud.royale.closed' : state === 1 ? 'hud.royale.shrink' : 'hud.royale.wait';
    sharedHud.modsLine = t(key as StringKey, { alive, stage: stage + 1, stages: rv.zone.length }).toUpperCase();
  }

  // --- M8 (fase 6): as ordens aos bots aliados (gameplay.md §6.10) ---
  /** A ordem que vai no quadro de cada assento e por quantos ticks ainda (a sim e a IA agem na borda). */
  const seatOrder = new Uint8Array(4);
  const seatOrderTicks = new Uint8Array(4);
  /** Os ticks com a ordem no quadro (a rede pode perder um; a borda só conta uma vez). */
  const ORDER_HOLD_TICKS = 6;
  /** Quanto tempo o aviso da resposta fica na tela (s). */
  const ORDER_NOTICE_S = 2.5;
  const ordersTitle = t('orders.title').toUpperCase();
  const orderNames = ORDER_WHEEL.map(orderName);
  const orderHints = ORDER_WHEEL.map((o) =>
    t((o === 4 && reviveOrders ? 'order.hint.4.revive' : `order.hint.${o}`) as StringKey),
  );
  /**
   * M8 (fase 6, revisão): com a roda aberta e enquanto a ordem sai, o quadro leva a mira da abertura (o giro do quadro
   * move só o cursor: o boneco não treme para os outros, o tiro não sai torto e o Ataca ali cai onde a mira estava).
   */
  const seatLock = new Uint8Array(4);
  const seatLockYaw = new Float64Array(4);
  const seatLockPitch = new Float64Array(4);
  function writeOrder(seat: number, out: InputFrame): void {
    const sending = seatOrderTicks[seat]! > 0;
    if (seatLock[seat] === 1 || sending) {
      out.yaw = yawToU16(seatLockYaw[seat]!);
      out.pitch = pitchToI16(seatLockPitch[seat]!);
    }
    if (!sending) return;
    out.buttons = withOrder(out.buttons, seatOrder[seat]!);
    seatOrderTicks[seat] = seatOrderTicks[seat]! - 1;
  }
  function closeOrders(slot: ViewSlot): void {
    slot.orderOpen = false;
    slot.orderPick = -1;
    slot.tapId = -1;
    const seat = seatOf(slot.controller);
    if (seat >= 0) seatLock[seat] = 0;
  }
  function sendOrder(slot: ViewSlot, seat: number, pick: number): void {
    const o = ORDER_WHEEL[pick]!;
    seatOrder[seat] = o;
    seatOrderTicks[seat] = ORDER_HOLD_TICKS;
    host.log(`[partida] ordem do P${seat + 1}: ${orderName(o)}`);
    // No cliente online os bots são do host: a resposta não chega, então o aviso só confirma a ordem.
    if (driver.director === null) {
      slot.orderNotice = t('order.sent', { order: orderName(o) });
      slot.orderNoticeS = ORDER_NOTICE_S;
    }
  }
  /** A resposta da última ordem (o diretor dos bots conta quem ouviu e quem obedeceu; no cliente online, nada). */
  function pollOrderAnswer(slot: ViewSlot): void {
    const a = driver.director?.orderAnswer(slot.controller) ?? null;
    if (a === null || a.tick === slot.orderAnswerTick) return;
    slot.orderAnswerTick = a.tick;
    const order = orderName(a.order);
    slot.orderNotice = a.nowhere
      ? t('order.answer.nowhere', { order })
      : a.asked === 0
        ? t('order.answer.none', { order })
        : a.obeyed === 0 && a.lowLevel === a.asked
          ? // M12 (fase 2, prints): os N0 e N1 (Pela vibe e De boa) nunca obedecem: dizer por quê.
            t('order.answer.lowLevel' as StringKey, { order, vibe: t('level.vibe'), chill: t('level.chill') })
          : a.obeyed === 0
            ? t('order.answer.ignored', { order })
            : t('order.answer', { order, n: a.obeyed, asked: a.asked });
    slot.orderNoticeS = ORDER_NOTICE_S;
  }
  /**
   * A roda de cada humano vivo. Segurando o aviso, ela abre: a câmera fica na mira da abertura e o giro move o cursor
   * (como no anel da compra); soltando com uma ordem apontada, a ordem vai no quadro. No toque, o botão Ordens abre e
   * fecha, e tocar numa ordem manda. Fora dos times (FFA, Juggernaut), na compra do BoboStrike e na pausa, fechada.
   */
  function updateOrders(raw: RawInputState, dt: number): void {
    const v = sim.view();
    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const slot = slots[sIdx]!;
      if (slot.orderNoticeS > 0) slot.orderNoticeS = Math.max(0, slot.orderNoticeS - dt);
      const seat = seatOf(slot.controller);
      if (seat < 0) continue;
      pollOrderAnswer(slot);
      const m = seat === 0 ? player : extras[seat - 1]!;
      const e = entityIndex(sim.controllerEntity(slot.controller));
      const alive = e >= 0 && e < v.count && (v.flags[e]! & ENTITY_FLAG.dead) === 0;
      const touchSeat = seat === 0 && device === 'touch';
      if (solo || !alive || slot.buyOpen || paused) {
        if (slot.orderOpen) closeOrders(slot);
        continue;
      }
      if (!slot.orderOpen) {
        if (!(touchSeat ? m.wasPressed('orders') : m.isDown('orders'))) continue;
        slot.orderOpen = true;
        slot.orderYaw = m.yaw;
        slot.orderPitch = m.pitch;
        seatLock[seat] = 1;
        seatLockYaw[seat] = m.yaw;
        seatLockPitch[seat] = m.pitch;
        slot.order.cursorX = 0;
        slot.order.cursorY = 0;
        slot.orderPick = -1;
        slot.tapId = -1;
        continue;
      }
      if (touchSeat) {
        if (m.wasPressed('orders')) {
          closeOrders(slot);
          continue;
        }
        // Só o toque curto que começa e termina na mesma ordem (arrastar o dedo não manda).
        const hit = slot.model.primaryHit;
        let still = false;
        let pick = -1;
        for (let k = 0; k < raw.touches.length; k++) {
          const touch = raw.touches[k]!;
          if (!touch.active) continue;
          if (slot.tapId < 0) {
            const at = hitPrimaryOption(hit, touch.startX, touch.startY);
            if (at >= 0) {
              slot.tapId = touch.id;
              slot.tapOpt = at;
            }
          }
          if (touch.id === slot.tapId) {
            still = true;
            slot.tapNow = hitPrimaryOption(hit, touch.x, touch.y);
          }
        }
        if (slot.tapId >= 0 && !still) {
          if (slot.tapNow === slot.tapOpt) pick = slot.tapOpt;
          slot.tapId = -1;
        }
        if (pick >= 0) {
          sendOrder(slot, seat, pick);
          closeOrders(slot);
        }
        continue;
      }
      const dyaw = wrapAngle(m.yaw - slot.orderYaw);
      const dpitch = m.pitch - slot.orderPitch;
      m.setAngles(slot.orderYaw, slot.orderPitch);
      if (dyaw !== 0 || dpitch !== 0) {
        moveRadialCursor(slot.order, dyaw, dpitch);
        const aimed = radialIndex(slot.order.cursorX, slot.order.cursorY, ORDER_WHEEL.length);
        if (aimed >= 0) slot.orderPick = aimed;
      }
      if (!m.isDown('orders')) {
        if (slot.orderPick >= 0) sendOrder(slot, seat, slot.orderPick);
        closeOrders(slot);
      }
    }
  }

  /**
   * M7 (fase 4): o anel da compra de cada humano vivo, na compra: o giro de mira move o cursor (como o radial da morte),
   * o tiro compra a opção apontada (no toque, tocar nela compra). O pedido vai no `InputFrame.primary` e a sim compra
   * na borda: fora da compra o quadro volta a 0. A mão do mapeador acompanha a da sim (a arma comprada).
   */
  function updateBuys(raw: RawInputState): void {
    const v = sim.view();
    const rv = v.rounds;
    if (!strikeMode || rv === null || humans <= 0) return;
    const buying = rv.data[ROUND.phase] === ROUND_PHASE.buy && rv.data[ROUND.round]! > 0;
    const n = STRIKE_SHOP.length;
    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const slot = slots[sIdx]!;
      const seat = seatOf(slot.controller);
      if (seat < 0) continue;
      const m = seat === 0 ? player : extras[seat - 1]!;
      const e = entityIndex(sim.controllerEntity(slot.controller));
      const alive = e >= 0 && (v.flags[e]! & ENTITY_FLAG.dead) === 0;
      if (!buying || !alive) {
        if (m.primary >= STRIKE_BUY_BASE) m.setPrimary(0);
        slot.buy.cursorX = 0;
        slot.buy.cursorY = 0;
        slot.buyPick = -1;
        slot.buyOpen = false;
        slot.tapId = -1;
        continue;
      }
      if (paused) continue;
      // Na abertura, guarda a mira (a do spawn da rodada): a câmera fica nela e o giro do quadro move o cursor.
      if (!slot.buyOpen) {
        slot.buyOpen = true;
        slot.buyYaw = m.yaw;
        slot.buyPitch = m.pitch;
        slot.buy.cursorX = 0;
        slot.buy.cursorY = 0;
      }
      const dyaw = wrapAngle(m.yaw - slot.buyYaw);
      const dpitch = m.pitch - slot.buyPitch;
      m.setAngles(slot.buyYaw, slot.buyPitch);
      // M10: o formato que a HUD desenhou no quadro anterior (revisão: a loja aparece inteira em todo formato): no anel
      // (o redondo ou o largo dos 13 itens), o giro de mira aponta; na fileira e na linha (a vista pequena), anda passo a
      // passo, como o radial da morte.
      const shopHit = slot.model.primaryHit;
      if (dyaw !== 0 || dpitch !== 0) {
        if (shopHit.layout === PRIMARY_LAYOUT.ring) {
          moveRadialCursor(slot.buy, dyaw, dpitch);
          const aimed = ringPick(shopHit, slot.buy.cursorX, slot.buy.cursorY, n);
          if (aimed >= 0) slot.buyPick = aimed;
        } else {
          const step = stepCursor(slot.buy, dyaw);
          if (step !== 0) slot.buyPick = stepPick(slot.buyPick, step, n);
        }
      }
      // A troca de arma (e o D-pad) anda pelas opções; o tiro ou o usar compra a apontada.
      if (m.wasPressed('nextWeapon')) slot.buyPick = stepPick(slot.buyPick, 1, n);
      if (m.wasPressed('prevWeapon')) slot.buyPick = stepPick(slot.buyPick, -1, n);
      let pick = m.wasPressed('fire') || m.wasPressed('use') ? slot.buyPick : -1;
      if (seat === 0 && device === 'touch') {
        // No toque, só o toque curto que começa e termina na mesma opção (arrastar o dedo não compra).
        const hit = slot.model.primaryHit;
        let still = false;
        for (let k = 0; k < raw.touches.length; k++) {
          const touch = raw.touches[k]!;
          if (!touch.active) continue;
          if (slot.tapId < 0) {
            const at = hitPrimaryOption(hit, touch.startX, touch.startY);
            if (at >= 0) {
              slot.tapId = touch.id;
              slot.tapOpt = at;
            }
          }
          if (touch.id === slot.tapId) {
            still = true;
            slot.tapNow = hitPrimaryOption(hit, touch.x, touch.y);
          }
        }
        if (slot.tapId >= 0 && !still) {
          if (slot.tapNow === slot.tapOpt) pick = slot.tapOpt;
          slot.tapId = -1;
        }
      }
      if (pick >= 0) {
        m.setPrimary(STRIKE_BUY_BASE + pick);
        // M13 (Q1a): o som da compra (ou o "não dá": sem dinheiro, ou já tem).
        buySound(v, e, pick);
      }
      // A mão segue a da sim (a arma comprada vai para a mão).
      if (m.weapon !== v.slot[e]) m.setWeapon(v.slot[e]!);
    }
  }

  // --- M12 (fase 1): a cola da câmera e da arma na mão (a lógica mora em `view-feel.ts`) ---
  const feelTickSample = createFeelTickSample();
  /**
   * Os passos da sim deste lado (os `lastTicks` do `driver.update` somados): o relógio dos ticks da câmera. No local é
   * o `SimView.tick`; no cliente online o `tick` só anda com o snapshot (20–30 Hz) enquanto a predição move o próprio
   * boneco a cada passo, e o degrau saía em tranco duplo.
   */
  let feelTicks = 0;
  const feelSample = createFeelFrameSample();
  const animSample = createAnimM14Sample();
  const feelOut = createFeelOutput();
  /** O soquete `mag` de cada modelo em relação ao `hand_r` (m), para o pente que cai na recarga. */
  const magOffsets = loaded.modelDocs.map((m) => viewmodelSocketOffset(m, 'mag'));
  let casingTurn = 0;
  /** O tick da última cápsula de cada entidade (a escopeta emite um `shot` por chumbo: uma cápsula por tiro). */
  let casingTick = new Int32Array(0);

  /** O tick novo da entidade seguida para o `feelTick` (sem alocar). */
  function feelTickFrom(feel: ViewFeel, v: SimView, e: number, entity: number): void {
    const t = feelTickSample;
    const o = e * 3;
    t.tick = feelTicks;
    t.entity = entity;
    t.prevX = v.prevPosition[o]!;
    t.prevY = v.prevPosition[o + 1]!;
    t.prevZ = v.prevPosition[o + 2]!;
    t.x = v.position[o]!;
    t.y = v.position[o + 1]!;
    t.z = v.position[o + 2]!;
    t.vx = v.velocity[o]!;
    t.vy = v.velocity[o + 1]!;
    t.vz = v.velocity[o + 2]!;
    t.grounded = (v.flags[e]! & ENTITY_FLAG.onGround) !== 0;
    t.recoilPitch = v.recoilPitch[e]!;
    t.recoilYaw = v.recoilYaw[e]!;
    t.tickDt = 1 / sim.hz;
    const fresh = feel.entity !== entity;
    feelTick(feel, t);
    // Entidade nova (renasceu, a vista passou para outro bobo): o último tiro e a granada dela não são novidade.
    if (fresh) {
      feel.shotAt = e < shotAt.length ? shotAt[e]! : -1e9;
      feel.cooking = 0;
    }
  }

  /**
   * O frame da câmera e da arma da vista `s`: o tiro novo da entidade (pelo `shotAt`: o coice na força da arma, a
   * estocada da faca e o pulso da vibração, fraco e sem passar por cima do dano), o fim do arremesso (o pavio que
   * acabou com a granada na mão) e as molas e as curvas do `feelFrame`.
   */
  function feelFrameFor(
    s: number,
    feel: ViewFeel,
    v: SimView,
    e: number,
    dt: number,
    alpha: number,
    yaw: number,
    pitch: number,
    ads: boolean,
    held: WeaponDef | null,
  ): FeelOutput {
    const flags = v.flags[e]!;
    const cook = v.cookTicks[e]! >= 0 ? (v.quickNade[e] === 1 ? 2 : 1) : 0;
    if (cook === 2) feel.nadeCode = v.loadout[e * WEAPON_SLOT_COUNT + WEAPON_SLOT.throwable]!;
    const threw = feel.cooking !== 0 && cook === 0;
    if (threw) feelThrow(feel, feel.cooking === 2);
    feel.cooking = cook;
    const at = e < shotAt.length ? shotAt[e]! : -1e9;
    animSample.shot = at !== feel.shotAt && !threw;
    if (at !== feel.shotAt) {
      feel.shotAt = at;
      if (!threw && held !== null) {
        const kick = viewKick(held);
        if (held.category === 'melee') feelStab(feel);
        else if (held.fire !== WEAPON_FIRE.thrown) feelShot(feel, kick.force, kick.punch);
        rumble(s, kick.rumble, kick.rumble * 0.6, kick.ms, false, true);
      }
    }
    const fs = feelSample;
    const o = e * 3;
    fs.dt = dt;
    fs.alpha = alpha;
    fs.grounded = (flags & ENTITY_FLAG.onGround) !== 0;
    fs.sliding = (flags & ENTITY_FLAG.sliding) !== 0;
    fs.sprinting = (flags & ENTITY_FLAG.sprinting) !== 0;
    fs.speed = Math.hypot(v.velocity[o]!, v.velocity[o + 2]!);
    fs.yaw = yaw;
    fs.pitch = pitch;
    fs.adsTarget = ads ? 1 : 0;
    fs.adsInS = held !== null && held.adsInS > 0 ? held.adsInS : ADS_BLEND_S;
    fs.weapon = v.weapon[e]!;
    const r0 = e < reloadStart.length ? reloadStart[e]! : -1;
    fs.reload = r0 >= 0 ? clamp((timeS - r0) / Math.max(0.1, reloadDur[e]!), 0, 1) : -1;
    // Trocar de arma no meio da recarga zera a da sim sem `reloadEnd`: quem diz se ainda recarrega é a flag.
    animSample.reload = (flags & ENTITY_FLAG.reloading) !== 0 ? fs.reload : -1;
    fs.quietSwitch = slots[s]!.buyOpen;
    fs.reduced = reducedFx;
    // M13 (Q4): o "Balanço da câmera" desligado (a passada e o FOV da corrida), sem mexer no resto do Reduzir efeitos.
    fs.noBob = host.settings.current.accessibility.cameraBob === false;
    feelFrame(feel, fs, yaw, feelOut);
    return feelOut;
  }

  /**
   * Quanto a câmera pode subir acima do olho (até `max`) sem entrar no teto: o degrau para baixo agachado num túnel
   * baixo segurava a câmera acima do teto por uns frames. Anda pelas células da grade acima do olho (só com o degrau
   * para baixo, poucas células).
   */
  function headroomAbove(v: SimView, x: number, y: number, z: number, max: number): number {
    const margin = 0.08;
    const cx = Math.floor(x * CELLS_PER_METER);
    const cz = Math.floor(z * CELLS_PER_METER);
    if (cx < 0 || cz < 0 || cx >= v.world.sizeX || cz >= v.world.sizeZ) return max;
    const top = Math.floor((y + max + margin) * CELLS_PER_METER);
    for (let cy = Math.max(0, Math.floor(y * CELLS_PER_METER)); cy <= top; cy++) {
      if (isCellSolid(v.world, v.blocks, cx, cy, cz)) return Math.max(0, cy / CELLS_PER_METER - margin - y);
    }
    return max;
  }

  /** A base da câmera (frente, direita, cima) em `camBasis` (yaw 0 olha para −Z). */
  const camBasis = new Float64Array(9);
  function basisOf(yaw: number, pitch: number): void {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    camBasis[0] = -sy * cp;
    camBasis[1] = sp;
    camBasis[2] = -cy * cp;
    camBasis[3] = cy;
    camBasis[4] = 0;
    camBasis[5] = -sy;
    camBasis[6] = sy * sp;
    camBasis[7] = cp;
    camBasis[8] = cy * sp;
  }

  /**
   * O pente que cai na recarga: um cubinho cinza-escuro do tamanho de um pente. Rodada 36: nascido no soquete `mag`, ele
   * ficava atrás da arma (o viewmodel é desenhado por cima do mundo) e não aparecia. Agora o soquete (a pose sem os
   * giros) é projetado pela câmera do viewmodel (`vm.fovY`), o ponto da tela é puxado para a esquerda da arma e para a
   * faixa de baixo (`magScreen*`), e o cubinho nasce nesse ponto da tela a `magDepthM` à frente, pela câmera do mundo
   * (`c.fovY`, `aspect`), jogado para cima, para a frente e para a esquerda, e cai.
   */
  function dropMagazine(
    c: ViewDesc['camera'],
    vm: ViewmodelDesc,
    mag: { readonly x: number; readonly y: number; readonly z: number } | null,
    v: SimView,
    o: number,
    aspect: number,
  ): void {
    if (mag === null) return;
    const F = VIEW_FEEL;
    const hand = VIEWMODEL_POSE.hand;
    const k = vm.scale > 0 ? vm.scale : 1;
    // No espaço da câmera (X direita, Y cima, −Z frente), como a render-atores monta o viewmodel.
    const px = hand[0] + vm.offsetX + mag.x * k;
    const py = hand[1] + vm.offsetY + mag.y * k;
    const pz = Math.min(-0.05, hand[2] + vm.offsetZ + mag.z * k);
    const a = aspect > 0 ? aspect : 16 / 9;
    const vmTan = Math.tan(vm.fovY / 2);
    const sx = Math.min(F.magScreenMaxX, px / -pz / (vmTan * a));
    const sy = clamp(py / -pz / vmTan, F.magScreenMinY, F.magScreenMaxY);
    const tan = Math.tan(c.fovY / 2);
    const d = F.magDepthM;
    const qx = sx * tan * a * d;
    const qy = sy * tan * d;
    basisOf(c.yaw, c.pitch);
    const b = camBasis;
    pushDebris(
      fx,
      c.x + b[3]! * qx + b[6]! * qy + b[0]! * d,
      c.y + b[7]! * qy + b[1]! * d,
      c.z + b[5]! * qx + b[8]! * qy + b[2]! * d,
      v.velocity[o]! + b[0]! * F.magForwardMs - b[3]! * F.magLeftMs + b[6]! * F.magUpMs,
      v.velocity[o + 1]! + b[1]! * F.magForwardMs + b[7]! * F.magUpMs,
      v.velocity[o + 2]! + b[2]! * F.magForwardMs - b[5]! * F.magLeftMs + b[8]! * F.magUpMs,
      F.magColor,
      1,
      0.15,
      F.magSizeM,
      F.magLifeS,
    );
  }

  /**
   * A cápsula dourada de cada tiro (GDD §5.5): do lado direito da arma, para a direita e para cima, por ~0,8 s. A do
   * tiro em 1ª pessoa (a vista com o viewmodel na tela) sai da câmera; a dos outros (e a do bot seguido no Aquário), do
   * corpo, só a até 12 m de alguma câmera; no 3–4P, uma a cada duas; uma por tick por entidade.
   */
  function ejectCasing(
    v: SimView,
    i: number,
    tick: number,
    weapon: number,
    ox: number,
    oy: number,
    oz: number,
    dirX: number,
    dirZ: number,
    owner: number,
  ): void {
    const def = weaponDef(weapon);
    if (def === null || i >= v.count) return;
    const kick = viewKick(def);
    if (!kick.casing) return;
    if (casingTick.length < v.capacity) casingTick = new Int32Array(v.capacity).fill(-1);
    if (casingTick[i] === tick) return;
    casingTick[i] = tick;
    const F = VIEW_FEEL;
    let x: number;
    let y: number;
    let z: number;
    let rx: number;
    let rz: number;
    let ux = 0;
    let uy = 1;
    let uz = 0;
    if (owner >= 0 && slots[owner]!.desc.viewmodel.visible) {
      const c = slots[owner]!.desc.camera;
      basisOf(c.yaw, c.pitch);
      const b = camBasis;
      rx = b[3]!;
      rz = b[5]!;
      ux = b[6]!;
      uy = b[7]!;
      uz = b[8]!;
      // Por cima da arma (o viewmodel é desenhado por cima do mundo: mais baixo, a cápsula sumia atrás dele).
      x = c.x + rx * 0.1 - ux * 0.03 + b[0]! * 0.35;
      y = c.y - uy * 0.03 + b[1]! * 0.35;
      z = c.z + rz * 0.1 - uz * 0.03 + b[2]! * 0.35;
    } else {
      let near = false;
      const r2 = F.casingRangeM * F.casingRangeM;
      for (let k = 0; k < slots.length && !near; k++) {
        const c = slots[k]!.desc.camera;
        const dx = c.x - ox;
        const dy = c.y - oy;
        const dz = c.z - oz;
        near = dx * dx + dy * dy + dz * dz < r2;
      }
      if (!near) return;
      const size = drawnScale(v, i);
      const yaw = Math.atan2(-dirX, -dirZ);
      rx = Math.cos(yaw);
      rz = -Math.sin(yaw);
      x = ox + (dirX * 0.3 + rx * 0.16) * size;
      y = oy - 0.2 * size;
      z = oz + (dirZ * 0.3 + rz * 0.16) * size;
    }
    // No 3–4P, uma a cada duas (o teto de cubinhos do Switch é de 120 a 200).
    if (viewCount >= 3 && (casingTurn++ & 1) === 1) return;
    const o = i * 3;
    pushDebris(
      fx,
      x,
      y,
      z,
      v.velocity[o]! + rx * F.casingRightMs + ux * F.casingUpMs,
      v.velocity[o + 1]! + uy * F.casingUpMs,
      v.velocity[o + 2]! + rz * F.casingRightMs + uz * F.casingUpMs,
      kick.casingColor ?? F.casingColor,
      1,
      F.casingSpreadMs,
      kick.casingSizeM ?? F.casingSizeM,
      F.casingLifeS,
    );
  }

  function updateView(s: number, dt: number, alpha: number, lay: HudScreenLayout): void {
    const slot = slots[s]!;
    // M12 (fase 1): o 2º pulso do abate.
    if (s < rumbleAgain.length && rumbleAgain[s]! > 0 && timeS >= rumbleAgain[s]!) {
      rumbleAgain[s] = 0;
      rumble(s, 0.7, 0.45, 80, true);
    }
    const desc = slot.desc;
    const c = desc.camera;
    const rect = lay.rects[s]!;
    desc.x = rect.x;
    desc.y = rect.y;
    desc.width = rect.width;
    desc.height = rect.height;
    c.far = far;
    c.near = 0.05;
    desc.flash = slot.flash;
    desc.lowCamera = false;
    const aspect = rect.width / Math.max(1, rect.height);
    const vm = desc.viewmodel;
    const override = s === 0 && (overrideCamera !== null || overrideRoute !== null);
    if (override) {
      resetViewFeel(slot.feel);
      if (overrideCamera) poseFromCamera(overrideCamera, pose);
      else sampleRoute(overrideRoute!, routeTime, pose);
      c.x = pose.x;
      c.y = pose.y;
      c.z = pose.z;
      c.yaw = pose.yaw;
      c.pitch = clamp(pose.pitch, -CAMERA_MAX_PITCH, CAMERA_MAX_PITCH);
      c.fovY = pose.fovY > 0 ? pose.fovY : verticalFov(fovDeg, aspect);
      desc.localSlot = -1;
      desc.team = 255;
      vm.visible = false;
      return;
    }
    // M7 (fase 9): o Aquário assistindo: a câmera livre voa com o mapeador do P1 (sem bobo nenhum).
    const watching = s === 0 && aquarium && pilot < 0;
    if (watching && aqCam === AQUARIUM_CAMERA.free) {
      // M12 (fase 1): sem o `feelFrame` aqui; ao voltar (assumir o bot, renascer) a câmera começa do zero, sem o
      // trauma, o solavanco e o tiro guardados enquanto assistia.
      resetViewFeel(slot.feel);
      c.x = fly.x;
      c.y = fly.y;
      c.z = fly.z;
      c.yaw = player.yaw;
      c.pitch = clamp(player.pitch, -CAMERA_MAX_PITCH, CAMERA_MAX_PITCH);
      c.fovY = verticalFov(fovDeg, aspect);
      slot.adsBlend = 0;
      desc.localSlot = -1;
      desc.team = 255;
      desc.thirdPerson = false;
      slot.third = false;
      vm.visible = false;
      return;
    }
    const v = sim.view();
    const entity = slot.controller >= 0 ? sim.controllerEntity(slot.controller) : NULL_ENTITY;
    if (entity === NULL_ENTITY) {
      vm.visible = false;
      desc.localSlot = -1;
      return;
    }
    const e = entityIndex(entity);
    const o = e * 3;
    const flags = v.flags[e]!;
    const dead = (flags & ENTITY_FLAG.dead) !== 0;
    // M13 (Q1a, revisão): o caído olha de baixo (o zumbi em pé por cima dele some da vista: `ViewDesc.lowCamera`).
    desc.lowCamera = !dead && (flags & ENTITY_FLAG.downed) !== 0;
    // M12 (fase 1): a câmera e a arma na mão (`view-feel.ts`); o tick novo anda o degrau, o pouso, o recuo e a
    // velocidade da entidade seguida.
    const feel = slot.feel;
    if (dead || entity !== feel.entity) resetAnimM14(slot.anim);
    if (dead) resetViewFeel(feel);
    else if (feelTicks !== feel.tick || entity !== feel.entity) feelTickFrom(feel, v, e, entity);
    const targetEye = viewEyeHeight(v, e, dead ? 0 : flags);
    // M12 (fase 1): a altura do olho segue o agachar igual em qualquer FPS.
    slot.eye = slot.eye < 0 ? targetEye : slot.eye + (targetEye - slot.eye) * (1 - Math.exp(-dt * EYE_FOLLOW));
    c.x = lerp(v.prevPosition[o]!, v.position[o]!, alpha);
    c.y = lerp(v.prevPosition[o + 1]!, v.position[o + 1]!, alpha) + slot.eye;
    c.z = lerp(v.prevPosition[o + 2]!, v.position[o + 2]!, alpha);
    const st = slot.death;
    // M7 (fase 9): o Aquário de cima (sobre o bobo seguido, um pouco para trás, girando com a mira) e seguindo (a câmera
    // de ombro atrás dele, no rumo dele).
    if (watching && aqCam === AQUARIUM_CAMERA.top) {
      resetViewFeel(feel);
      const back = AQUARIUM.topHeightM / Math.tan(-AQUARIUM.topPitch);
      c.x += Math.sin(player.yaw) * back;
      c.y += AQUARIUM.topHeightM - slot.eye;
      c.z += Math.cos(player.yaw) * back;
      c.yaw = player.yaw;
      c.pitch = AQUARIUM.topPitch;
      c.fovY = verticalFov(fovDeg, aspect);
      slot.adsBlend = 0;
      desc.localSlot = -1;
      desc.team = ffa ? 255 : v.team[e]!;
      desc.thirdPerson = false;
      slot.third = false;
      vm.visible = false;
      return;
    }
    if (watching && aqCam === AQUARIUM_CAMERA.follow && !dead) {
      resetViewFeel(feel);
      const fyaw = lerpAngle(v.prevYaw[e]!, v.yaw[e]!, alpha);
      const fpitch = lerp(v.prevPitch[e]!, v.pitch[e]!, alpha) * 0.5;
      placeShoulderCamera(v, c.x, c.y, c.z, fyaw, fpitch, 0, dt, slot.shoulder);
      c.x = slot.shoulder.x;
      c.y = slot.shoulder.y;
      c.z = slot.shoulder.z;
      c.yaw = fyaw;
      c.pitch = clamp(fpitch, -CAMERA_MAX_PITCH, CAMERA_MAX_PITCH);
      c.fovY = verticalFov(fovDeg, aspect);
      slot.adsBlend = 0;
      desc.localSlot = -1;
      desc.team = ffa ? 255 : v.team[e]!;
      desc.thirdPerson = false;
      slot.third = false;
      vm.visible = false;
      return;
    }
    // M7 (fase 4): no BoboStrike, passada a câmera de morte, assiste um aliado vivo (em 3ª pessoa, atrás dele).
    // Fase 9: no Aquário assistindo, não (a câmera passa para quem matou).
    let mate =
      dead && (strikeMode || royaleMode || sandboxElimination) && st.t >= STRIKE_SPECTATE_S && !watching
        ? livingMate(v, e)
        : -1;
    // M13 (Q1a): no Royale, o esquadrão que saiu assiste quem o tirou (ou outro de pé) até pedir o resultado.
    if (mate < 0 && dead && royaleMode && humans > 0 && st.t >= STRIKE_SPECTATE_S && !watching) {
      mate = royaleWatchTarget(s, v, st.killer);
    }
    if (mate >= 0) {
      resetViewFeel(feel);
      const q = mate * 3;
      const mx = lerp(v.prevPosition[q]!, v.position[q]!, alpha);
      const my = lerp(v.prevPosition[q + 1]!, v.position[q + 1]!, alpha) + viewEyeHeight(v, mate, v.flags[mate]!);
      const mz = lerp(v.prevPosition[q + 2]!, v.position[q + 2]!, alpha);
      const myaw = lerpAngle(v.prevYaw[mate]!, v.yaw[mate]!, alpha);
      const mpitch = lerp(v.prevPitch[mate]!, v.pitch[mate]!, alpha) * 0.5;
      placeShoulderCamera(v, mx, my, mz, myaw, mpitch, 0, dt, slot.shoulder);
      c.x = slot.shoulder.x;
      c.y = slot.shoulder.y;
      c.z = slot.shoulder.z;
      c.yaw = myaw;
      c.pitch = clamp(mpitch, -CAMERA_MAX_PITCH, CAMERA_MAX_PITCH);
      c.fovY = verticalFov(fovDeg, aspect);
      slot.adsBlend = 0;
      desc.localSlot = -1;
      desc.team = v.team[e]!;
      desc.thirdPerson = false;
      slot.third = false;
      vm.visible = false;
      return;
    }
    if (dead && st.t >= 0) {
      // M2 (fase 2c): câmera de morte, um pouco acima do olho, virando para quem matou.
      c.y += DEATH_CAM.riseM * Math.min(1, st.t / DEATH_CAM.turnS);
      c.fovY = verticalFov(fovDeg, aspect);
      // M9 (fase 1b): o peito de quem matou na escala dele (a desenhada) e, se ele é grande (o gigante colado na
      // vítima enchia a tela com a perna), a câmera recua no plano até ele caber (parando antes da parede).
      const killerScale = isCurrentEntity(v, st.killer) ? drawnScale(v, entityIndex(st.killer)) : 1;
      const back = deathCamBackoff(st, v, c.x, c.y, c.z, alpha, c.fovY, killerScale, camBack);
      c.x += camBack.x * back;
      c.z += camBack.z * back;
      const lift = Math.atan(Math.tan(c.fovY / 2) * DEATH_CAM.killerLift);
      deathCamAngles(st, v, c.x, c.y, c.z, alpha, lift, camAngles, killerScale);
      c.yaw = camAngles.yaw;
      c.pitch = clamp(camAngles.pitch, -CAMERA_MAX_PITCH, CAMERA_MAX_PITCH);
      slot.adsBlend = 0;
      desc.localSlot = s;
      desc.team = ffa ? 255 : v.team[e]!;
      desc.thirdPerson = false;
      slot.third = false;
      slot.shoulder.arm = -1;
      vm.visible = false;
      return;
    }
    const human = humans > 0 && slot.controller === me;
    // Humano: a mira vem do mapeador em todo frame de render (sem esperar o tick); bot: a da sim, interpolada.
    // Teste do sofá: os jogadores 2..4 também, cada um pelo seu mapeador.
    const local = mapperOf(slot.controller);
    const yaw = local !== null ? local.yaw : lerpAngle(v.prevYaw[e]!, v.yaw[e]!, alpha);
    const pitch = local !== null ? local.pitch : lerp(v.prevPitch[e]!, v.pitch[e]!, alpha);
    // M9 (fase 5, revisão): com a ferramenta do dono (ou a trava do cancelar), o P1 não mira (nem o zoom).
    const adsWanted =
      local !== null
        ? !dead && !paused && local.isDown('ads') && !(local === player && ownerHolds())
        : (flags & ENTITY_FLAG.ads) !== 0;
    // M2: o ADS entra no tempo da arma na mão (`adsInS`) e o zoom é o dela (`adsZoom`; a sniper tem 4x). M12 (fase 1):
    // com curva (smoothstep), saindo em 0,7× o tempo; o tremor por trauma, o recuo interpolado entre ticks, o degrau, o
    // pouso, o balanço e o FOV de velocidade vêm do `feelFrame`.
    const held = weaponDef(v.weapon[e]!);
    const fo = feelFrameFor(s, feel, v, e, dt, alpha, yaw, pitch, adsWanted && !dead, held);
    slot.adsBlend = fo.ads;
    // O degrau para baixo não leva a câmera para dentro do teto (agachado num túnel baixo).
    const stepShown = fo.stepY > 0 ? Math.min(fo.stepY, headroomAbove(v, c.x, c.y, c.z, fo.stepY)) : fo.stepY;
    c.y += stepShown;
    c.yaw = yaw + fo.recoilYaw + fo.shakeYaw;
    c.pitch = clamp(pitch + fo.recoilPitch + fo.shakePitch, -CAMERA_MAX_PITCH, CAMERA_MAX_PITCH);
    const zoom = 1 + ((held !== null ? held.adsZoom : 1 / ADS_FOV_SCALE) - 1) * slot.adsBlend;
    // O "punch" também respeita o teto do Hor+ (110° na horizontal).
    const capTan = Math.tan((HOR_FOV_LIMITS_DEG.max * DEG_TO_RAD) / 2) / aspect;
    const baseTan = Math.tan(verticalFov(fovDeg + fo.fovAddDeg, aspect) / 2);
    c.fovY = 2 * Math.atan(Math.max(baseTan, Math.min(capTan, baseTan * fo.fovMul)) / zoom);
    desc.localSlot = s;
    desc.team = ffa ? 255 : v.team[e]!;
    desc.thirdPerson = false;
    // Viewmodel: a arma da mão (molas do `view-feel.ts`); luz amostrada no olho. Refino R2 (#79): no arremesso rápido,
    // a granada aparece na mão enquanto cozinha (M12: e até o fim do arremesso).
    const model = modelOf(
      v.quickNade[e] === 1 && v.cookTicks[e]! >= 0
        ? v.loadout[e * WEAPON_SLOT_COUNT + WEAPON_SLOT.throwable]!
        : fo.throwing && feel.throwQuick
          ? feel.nadeCode
          : v.weapon[e]!,
    );
    // Na luneta (zoom ≥ 3x, ou o DMR: `hasScope`; quase todo dentro) a arma sai da frente; a moldura da luneta é da HUD
    // (fase 1e).
    const scoped = held !== null && hasScope(held) && slot.adsBlend > 0.85;
    // M13 (Q4): a arma na mão pode ficar escondida (Ajustes › Tela).
    vm.visible = !dead && model !== NO_MODEL && !scoped && host.settings.current.video.viewmodel !== false;
    // M2 (fase 6b): 3ª pessoa (na luneta volta à 1ª): a câmera vai para o ombro, o bobo aparece e o viewmodel some.
    // M12 (fase 1): o ombro desliza na troca, o braço encurta no ADS e a parede tem histerese (0,9 m / 1,2 m).
    slot.third = false;
    if (human && thirdPerson && !dead && !scoped) {
      feel.side = slot.shoulder.arm < 0 ? shoulderSide : shoulderSideStep(feel.side, shoulderSide, dt);
      placeShoulderCamera(v, c.x, c.y, c.z, yaw, pitch, feel.side, dt, slot.shoulder, slot.adsBlend);
      // Braço curto demais (de costas para a parede): fica a 1ª pessoa (o braço segue esticando).
      const T = THIRD_PERSON;
      feel.wallFirst = wallForcesFirst(feel.wallFirst, slot.shoulder.arm, T.minVisibleArmM, T.exitFirstArmM);
      slot.third = !feel.wallFirst;
    } else {
      slot.shoulder.arm = -1;
      feel.wallFirst = false;
    }
    if (!slot.third) {
      // M12 (fase 1): só na 1ª pessoa, o balanço da cabeça, o pouso e o tremor que desloca.
      c.x += fo.camX;
      c.y += fo.camY;
      c.z += fo.camZ;
      c.pitch = clamp(c.pitch + fo.camPitch, -CAMERA_MAX_PITCH, CAMERA_MAX_PITCH);
    }
    if (slot.third) {
      const eyeX = c.x;
      // M12 (fase 1): em relação ao olho de verdade (sem o degrau suavizado): a mira sai de onde a câmera está.
      const eyeY = c.y - stepShown;
      const eyeZ = c.z;
      c.x = slot.shoulder.x;
      c.y = slot.shoulder.y;
      c.z = slot.shoulder.z;
      slot.camOffX = c.x - eyeX;
      slot.camOffY = c.y - eyeY;
      slot.camOffZ = c.z - eyeZ;
      desc.thirdPerson = true;
      vm.visible = false;
    }
    vm.model = model;
    const aim = model !== NO_MODEL ? aimOffsets[model] : null;
    const ads = slot.adsBlend;
    // M2: ajuste por arma fora do ADS (o lança-foguetes é grosso e vai mais longe e menor).
    // M6 (fase 5): a sniper de tinta usa o modelo (e o ajuste) da sniper.
    // M14: com o modelo emprestado da arma-base, o ajuste dela (`weaponModels.tweak`).
    const vmBase = v.weapon[e] === WEAPON_PAINT_SNIPER ? WEAPON_CODE.sniper : weaponBase(v.weapon[e]!);
    const vmCode = weaponModels.tweak[vmBase] ?? vmBase;
    // M10: as armas novas (códigos 27 a 31) têm o ajuste delas (`VIEWMODEL_TWEAK_M10`); M14: as 32 a 47 também.
    const tweak = VIEWMODEL_TWEAK[vmCode] ?? VIEWMODEL_TWEAK_M10.get(vmCode) ?? VIEWMODEL_TWEAK_M14.get(vmCode) ?? null;
    const away = 1 - ads;
    // [PROPOSTA] da integração: a pose da render-atores com a arma inteira passava de 40% da tela; 0,8 em 1–2P e
    // 0,6 em 3–4P deixavam a arma no canto (arte-ux.md §3.3: no máximo 25% da vista no 3–4P). M3 (fase 1d): a vista
    // estreita do lado a lado usa a escala do 3–4P. Refino R4 (#79): 0,8 → 0,68 em 1–2P (o fuzil tampava um terço da
    // tela e escondia quem vinha pela direita).
    const scale = (viewCount >= 3 || layoutVertical ? 0.6 : VIEWMODEL_SCALE_1P) * (tweak ? tweak.scale : 1);
    // O alvo do ADS com a escala: a arma encolhe em torno da mão, então a mira (`sight`) chega mais perto dela; sem
    // isto, quanto menor a escala, mais a mira do ADS sai do centro (alvo = −(mão + escala · (mira − mão))).
    const aimX = aim ? aim.x - (1 - scale) * (aim.x + VIEWMODEL_POSE.hand[0]) : 0;
    const aimY = aim ? aim.y - (1 - scale) * (aim.y + VIEWMODEL_POSE.hand[1]) : 0;
    // M12 (fase 1): o passo (na passada do som), o atraso no giro, a inclinação, a corrida, o coice por arma, a troca,
    // a recarga, a faca, o arremesso e o pouso vêm do `feelFrame`.
    vm.offsetX = aimX * ads + (tweak ? tweak.x * away : 0) + fo.vmX;
    vm.offsetY = aimY * ads + (tweak ? tweak.y * away : 0) + fo.vmY;
    vm.offsetZ = (tweak ? tweak.z * away : 0) + fo.vmZ;
    vm.pitch = fo.vmPitch;
    // M14: o giro fixo é da arma da mão: a granada do arremesso rápido aparece no lugar dela e fica reta.
    const inHand = model === modelOf(v.weapon[e]!);
    vm.yaw = fo.vmYaw + (inHand ? viewmodelYawM14(vmCode, away) : 0);
    vm.roll = fo.vmRoll;
    // M14 (frente V): o que a arma nova faz na mão, por cima do `feelFrame`. O tiro e a recarga vêm do `feelFrameFor`.
    // O giro, a carga (0..1) e o bumerangue fora da mão são da sim.
    const an = animSample;
    an.dt = dt;
    an.code = inHand && vmCode === vmBase ? vmBase : -1;
    an.ads = ads;
    an.spin = v.spin[e]!;
    an.charge = v.charge[e]!;
    an.away = v.weaponAway[e] === 1;
    an.reduced = reducedFx;
    animM14(slot.anim, an, vm);
    // Braços do viewmodel com a skin do boneco do dono (1ª das 2 camadas, a mesma do `ActorBuffer.skin`). M12 (fase 1):
    // no FFA e no Royale (sem time na roupa), a luva na cor do jogador da vista (P1–P4).
    vm.skin = skinLayer[e] !== 0xffff ? skinLayer[e]! : 0;
    vm.glove = (ffa || royaleMode) && local !== null ? PLAYER_COLORS[slot.seat]! >>> 8 : -1;
    // M14 (T): a faca dourada de quem está no último degrau.
    vm.gold = gunGame && v.weapon[e] === WEAPON_CODE.knife && onLastRung(v, e);
    // M9 (fase 1b): de propósito, o viewmodel NÃO acompanha a escala do corpo (`SimView.chaosScale`): no Mini (e no
    // humano que assume um bot gigante) a arma em 1ª pessoa fica do tamanho de sempre. O olho já desce ou sobe com o
    // corpo; a arma encolhida sumiria no canto e a gigante taparia a tela. O mundo (o clarão, o traçado) é que escala.
    vm.scale = scale;
    sampleLightGrid(loaded.lightGrid, c.x, c.y, c.z, lightScratch, 0);
    vm.lightSky = lightScratch[0]!;
    vm.lightSun = lightScratch[1]!;
    // M12 (fase 1): o clarão do próprio tiro ilumina a arma.
    // Com Reduzir efeitos, sem o clarão na arma (com a SMG ele piscava a ~14 Hz).
    vm.lightEmissive = reducedFx ? lightScratch[2]! : Math.max(lightScratch[2]!, slot.flash * 0.6);
    if (fo.dropMag && vm.visible && held !== null && held.reloadPerRoundS === 0 && viewKick(held).mag) {
      dropMagazine(c, vm, magOffsets[model] ?? null, v, o, aspect);
    }
  }

  /**
   * Refino R2 (#79): o pavio (fração que falta) e o arco da granada que vai sair agora, previsto pela `predictThrow`
   * da sim (gravidade, quiques e parada iguais aos de verdade) a partir do olho, com a mira e a herança da velocidade
   * do arremesso, e projetado na vista. `+1` tick: a granada já anda no tick do lançamento.
   */
  function fillGrenadeArc(m: HudModel, v: SimView, e: number, cam: ProjectCamera, rect: ProjectRect): void {
    m.cook = -1;
    m.arcCount = 0;
    const cook = v.cookTicks[e]!;
    if (cook < 0) return;
    const code = v.quickNade[e] === 1 ? v.loadout[e * WEAPON_SLOT_COUNT + WEAPON_SLOT.throwable]! : v.weapon[e]!;
    const def = weaponDef(code);
    if (def === null || def.fire !== WEAPON_FIRE.thrown) return;
    m.cook = cook / Math.max(1, Math.round(def.fuseS * sim.hz));
    const o = e * 3;
    const yaw = v.yaw[e]!;
    const pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, v.pitch[e]! + GRENADE_THROW.lift));
    const cp = Math.cos(pitch);
    const spd = def.projectileSpeed;
    const n = predictThrow(
      v.world,
      v.blocks,
      v.colliders,
      def,
      v.position[o]!,
      v.position[o + 1]! + viewEyeHeight(v, e, v.flags[e]!),
      v.position[o + 2]!,
      -Math.sin(yaw) * cp * spd + v.velocity[o]! * GRENADE_THROW.inherit,
      Math.sin(pitch) * spd + v.velocity[o + 1]! * GRENADE_THROW.inherit,
      -Math.cos(yaw) * cp * spd + v.velocity[o + 2]! * GRENADE_THROW.inherit,
      sim.hz,
      cook + 1,
      ARC_EVERY_TICKS,
      arcWorld,
    );
    for (let i = 0; i < n && m.arcCount < MAX_GRENADE_ARC; i++) {
      if (!projectToView(cam, rect, arcWorld[i * 3]!, arcWorld[i * 3 + 1]!, arcWorld[i * 3 + 2]!, projected)) continue;
      m.arc[m.arcCount * 2] = projected[0]!;
      m.arc[m.arcCount * 2 + 1] = projected[1]!;
      m.arcCount++;
    }
  }

  /** Refino R2 (#79): as granadas vivas dos outros a até `GRENADE_WARN_M`, no anel em volta da mira. */
  function fillGrenadeWarnings(m: HudModel, v: SimView, e: number, me: number, yaw: number): void {
    m.nadeCount = 0;
    const p = v.projectiles;
    const ex = v.position[e * 3]!;
    const ey = v.position[e * 3 + 1]! + 1;
    const ez = v.position[e * 3 + 2]!;
    for (let i = 0; i < p.count && m.nadeCount < MAX_GRENADE_WARNINGS; i++) {
      if (p.alive[i] !== 1 || p.owner[i] === me) continue;
      if (p.weapon[i] !== WEAPON_CODE.grenade && p.weapon[i] !== WEAPON_PAINT_BUCKET) continue;
      const dx = p.position[i * 3]! - ex;
      const dy = p.position[i * 3 + 1]! - ey;
      const dz = p.position[i * 3 + 2]! - ez;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > GRENADE_WARN_M) continue;
      let a = Math.atan2(-dx, -dz) - yaw;
      a -= Math.round(a / (Math.PI * 2)) * Math.PI * 2;
      m.nadeAngle[m.nadeCount] = a;
      m.nadeAlpha[m.nadeCount] = 1 - d / GRENADE_WARN_M;
      m.nadeCount++;
    }
  }

  function fillHud(
    s: number,
    fonts: UiFonts | null,
    lay: HudScreenLayout,
    ui: UiFrame,
    rawLocked: boolean,
    alpha: number,
  ): void {
    const slot = slots[s]!;
    const m = slot.model;
    const desc = slot.desc;
    resetDrawList(slot.hud, desc.width, desc.height);
    if (desc.item !== undefined) desc.item.model = NO_MODEL;
    strip.right = strip.top = strip.foot = strip.base = 0;
    const entity = slot.controller >= 0 ? sim.controllerEntity(slot.controller) : NULL_ENTITY;
    const override = s === 0 && (overrideCamera !== null || overrideRoute !== null);
    // M2 (fase 2e): com o resultado na tela, a HUD sai (o véu e os botões ficam limpos).
    const aqNoHud =
      s === 0 && aquarium && pilot < 0 && (aqCam === AQUARIUM_CAMERA.free || aqCam === AQUARIUM_CAMERA.top);
    // M9 (fase 5b, prints): sob as páginas do dono (a tela inteira), a HUD do P1 sai: o Voltar compacto do canto de
    // cima fica no lugar da plaquinha de abates e mortes, que aparecia em volta dele.
    // M14 (E): e sob o "Trocar arma" do Treino.
    const fullPage = s === 0 && paused && (pausePage === 'owner' || pausePage === 'trainingWeapon');
    if (!hudVisible || entity === NULL_ENTITY || override || fontSpecimen || resultShown || aqNoHud || fullPage) {
      desc.hud = null;
      return;
    }
    const v = sim.view();
    const e = entityIndex(entity);
    const flags = v.flags[e]!;
    m.health = v.health[e]!;
    // M9 (fase 3): no Sandbox, a vida do time (a sim dá a mesma a humanos e bots; a regra do bot ganha: o `max`).
    m.maxHealth = sandboxMode
      ? Math.max(recipe.teams[v.team[e]!]?.hp ?? recipe.players?.hp ?? 100, m.health)
      : (recipe.players?.hp ?? 100);
    m.clip = heldClip(v, e);
    m.reserve = heldReserve(v, e);
    m.kills = v.kills[e]!;
    m.deaths = v.deaths[e]!;
    m.dead = (flags & ENTITY_FLAG.dead) !== 0;
    m.respawnS = m.dead ? v.respawnTicks[e]! / sim.hz : 0;
    // M3 (fase 2d): Bobo Zombies.
    // M6 (fase 2): no Gun Game, o nível (de 1 até o tamanho da escada).
    // M6 (fase 3): no Juggernaut, os pontos de Jugg; a vida do Jugg é a dele (300 por caçador).
    m.points =
      zombiesMode || juggernaut || strikeMode
        ? v.points[e]!
        : gunGame
          ? brief.ladderLevel(v.points[e]!, briefLadder.length)
          : -1;
    m.pointsLabel = strikeMode ? strikeTx.money : '';
    if (juggernaut && v.team[e] === 1) m.maxHealth = Math.max(juggernautHp(huntersOf(v)), m.health);
    m.pointsIsLevel = gunGame;
    // M3 (fase 4c): as vantagens e a vida máxima com a Chonky Cola.
    m.perks = zombiesMode ? v.perks[e]! : 0;
    if ((m.perks & PERK.chonky) !== 0) m.maxHealth = Math.round(m.maxHealth * ZOMBIE_PERKS.chonkyHpMul);
    // M9 (fase 3): na eliminação do Sandbox ninguém volta: "fora até o fim" no lugar da contagem do renascer.
    m.waitWave = (zombiesMode || strikeMode || royaleMode || sandboxElimination) && m.dead;
    m.waitText = strikeMode ? strikeTx.wait : sandboxElimination ? sandboxOutText : '';
    if ((zombiesMode || royaleMode) && (flags & ENTITY_FLAG.downed) !== 0 && !m.dead) {
      if (v.selfUp[e] === 1) {
        m.downed = HUD_DOWNED.selfUp;
        m.downedValue = v.downTicks[e]! / sim.hz;
      } else if (v.reviveTicks[e]! > 0) {
        m.downed = HUD_DOWNED.reviving;
        m.downedValue = (100 * v.reviveTicks[e]!) / (ZOMBIES_DOWN.reviveS * sim.hz);
      } else {
        m.downed = HUD_DOWNED.bleeding;
        m.downedValue = v.downTicks[e]! / sim.hz;
      }
    } else m.downed = HUD_DOWNED.none;
    // M3 (fase 3d): o aviso de consertar a janela ou abrir a porta paga (as mesmas regras de `barricadesSystem`).
    m.interact = HUD_INTERACT.none;
    viewUseBlocked[s] = 0;
    swapNearIndex = -1;
    m.centerLabel = '';
    m.buyTitle = '';
    if (strikeMode) fillStrikeHud(m, v, e, slot);
    if (royaleMode) {
      fillRoyaleHud(m, v, e, slot);
      // M13 (C1): a troca de volta pela arma que ele acabou de largar não vale no toque.
      if (
        swapNearIndex >= 0 &&
        isSwapBack(droppedWeapon[s]!, swapNearIndex, v.position[e * 3]!, v.position[e * 3 + 2]!, timeS)
      )
        viewUseBlocked[s] = 1;
    }
    if (mapWeapons && !m.dead) fillMapWeaponHud(m, v, e, slot);
    const mo = v.mapObjects;
    if (zombiesMode && mo !== null && !m.dead && m.downed === HUD_DOWNED.none) {
      const x = v.position[e * 3]!;
      const y = v.position[e * 3 + 1]!;
      const z = v.position[e * 3 + 2]!;
      const B = ZOMBIE_BARRICADES;
      for (let i = 0; i < mo.barricades && m.interact === HUD_INTERACT.none; i++) {
        if (mo.openWindows || mo.planks[i]! >= B.planks || Math.abs(y - mo.by[i]!) > 1) continue;
        const dx = x - mo.bx[i]!;
        const dz = z - mo.bz[i]!;
        const dn = dx * mo.bnx[i]! + dz * mo.bnz[i]!;
        const dt = Math.abs(dx * mo.bnz[i]! - dz * mo.bnx[i]!);
        if (dn < 0 && dn >= -B.repairReachM && dt <= mo.bhw[i]! + B.sideSlackM) m.interact = HUD_INTERACT.repair;
      }
      for (let d = 0; d < mo.doors && m.interact === HUD_INTERACT.none; d++) {
        if (mo.doorOpen[d] === 1) continue;
        const o = d * 6;
        if (y < mo.doorBox[o + 1]! - 1 || y > mo.doorBox[o + 4]!) continue;
        const ddx = Math.max(mo.doorBox[o]! - x, 0, x - mo.doorBox[o + 3]!);
        const ddz = Math.max(mo.doorBox[o + 2]! - z, 0, z - mo.doorBox[o + 5]!);
        if (ddx * ddx + ddz * ddz > B.doorReachM * B.doorReachM) continue;
        m.interact = HUD_INTERACT.door;
        m.interactCost = mo.doorCost[d]!;
        m.interactAfford = v.points[e]! >= mo.doorCost[d]!;
      }
      // M3 (fase 4a): arma na parede (as regras do `wallBuySystem`): a nova, ou a munição da que já tem.
      for (let w = 0; w < mo.wallBuys && m.interact === HUD_INTERACT.none; w++) {
        if (Math.abs(y - mo.wby[w]!) > 1) continue;
        const dx = x - mo.wbx[w]!;
        const dz = z - mo.wbz[w]!;
        const dn = dx * mo.wbnx[w]! + dz * mo.wbnz[w]!;
        const dt = Math.abs(dx * mo.wbnz[w]! - dz * mo.wbnx[w]!);
        if (dn < -0.25 || dn > ZOMBIE_SHOP.wallReachM || dt > ZOMBIE_SHOP.wallSideM) continue;
        const code = mo.wbWeapon[w]!;
        const k = e * WEAPON_SLOT_COUNT;
        let owned = false;
        for (let slot = 0; slot < WEAPON_SLOT_COUNT; slot++) if (v.loadout[k + slot] === code) owned = true;
        const cost = owned ? Math.round(mo.wbCost[w]! * ZOMBIE_SHOP.ammoCostFrac) : mo.wbCost[w]!;
        m.interact = owned ? HUD_INTERACT.buyAmmo : HUD_INTERACT.buy;
        // M13 (C1): a munição já cheia não é o que usar (a sim não faz nada).
        if (owned && wallAmmoFull(v, e, code)) viewUseBlocked[s] = 1;
        m.interactCost = cost;
        m.interactAfford = v.points[e]! >= cost;
        m.interactName = weaponNamesUpper[code] ?? '';
      }
      // M3 (fase 4c): máquina de vantagem que ele ainda não tem (as regras do `perkSystem`).
      for (let q = 0; q < mo.machines && m.interact === HUD_INTERACT.none; q++) {
        if ((v.perks[e]! & mo.pmPerk[q]!) !== 0 || Math.abs(y - mo.pmy[q]!) > 1) continue;
        const dx = x - mo.pmx[q]!;
        const dz = z - mo.pmz[q]!;
        const dn = dx * mo.pmnx[q]! + dz * mo.pmnz[q]!;
        const dt = Math.abs(dx * mo.pmnz[q]! - dz * mo.pmnx[q]!);
        if (dn < 0 || dn > ZOMBIE_PERKS.reachM || dt > ZOMBIE_PERKS.sideM) continue;
        m.interact = HUD_INTERACT.buy;
        m.interactCost = mo.pmCost[q]!;
        m.interactAfford = v.points[e]! >= mo.pmCost[q]!;
        m.interactName = perkNamesUpper[Math.log2(mo.pmPerk[q]!)] ?? '';
      }
      // M3 (fase 4b): a Caixa Misteriosa (as regras do `mysteryBoxSystem`): pagar, ou pegar a arma de quem pagou.
      if (mo.boxSpots > 0 && m.interact === HUD_INTERACT.none) {
        const st = mo.boxState;
        const i = st[BOX.active]!;
        const dx = x - mo.boxX[i]!;
        const dz = z - mo.boxZ[i]!;
        const dn = dx * mo.boxNx[i]! + dz * mo.boxNz[i]!;
        const dt = Math.abs(dx * mo.boxNz[i]! - dz * mo.boxNx[i]!);
        if (dn >= 0 && dn <= ZOMBIE_BOX.reachM && dt <= ZOMBIE_BOX.sideM && Math.abs(y - mo.boxY[i]!) <= 1) {
          if (st[BOX.phase] === BOX_PHASE.idle) {
            m.interact = HUD_INTERACT.box;
            m.interactCost = ZOMBIE_BOX.cost;
            m.interactAfford = v.points[e]! >= ZOMBIE_BOX.cost;
          } else if (st[BOX.phase] === BOX_PHASE.offering && mo.boxUser[0] === entity) {
            m.interact = HUD_INTERACT.boxTake;
            m.interactName = weaponNamesUpper[st[BOX.weapon]!] ?? '';
          }
        }
      }
    }
    // Refino R2 (#79): a granada cozinhando na mão: o pavio e o arco previsto (a mesma conta da sim); e as granadas
    // dos outros perto.
    fillGrenadeArc(m, v, e, desc.camera, lay.rects[s]!);
    fillGrenadeWarnings(m, v, e, entity, desc.camera.yaw);
    // M2 (fase 3e): avisos dos bots aliados N3 ("inimigo aqui"), só na vista do humano.
    m.pingCount = 0;
    if (calibration !== null && slot.controller === me) {
      // M2 (fase 5f): o alvo da calibração, um losango a 10 m na direção dele.
      calibrationTarget(calibration, calibration.index, calibrationAim);
      const ty = calibrationAim[0]!;
      const tp = calibrationAim[1]!;
      const cam = desc.camera;
      const px = cam.x - Math.sin(ty) * Math.cos(tp) * 10;
      const py = cam.y + Math.sin(tp) * 10;
      const pz = cam.z - Math.cos(ty) * Math.cos(tp) * 10;
      if (projectToView(cam, lay.rects[s]!, px, py, pz, projected)) {
        m.pings[0] = projected[0]!;
        m.pings[1] = projected[1]!;
        m.pingCount = 1;
      }
    } else if (!ffa && humans > 0 && slot.controller === me) {
      const n = driver.director?.pings(v.team[e]!, Math.round(PING_SHOW_S * sim.hz), pingScratch) ?? 0;
      for (let k = 0; k < n && m.pingCount < MAX_TEAM_PINGS; k++) {
        const o = k * 3;
        if (
          !projectToView(
            desc.camera,
            lay.rects[s]!,
            pingScratch[o]!,
            pingScratch[o + 1]! + 1.2,
            pingScratch[o + 2]!,
            projected,
          )
        ) {
          continue;
        }
        // Avisos quase no mesmo lugar da tela viram um losango só (vários bots avisam o mesmo inimigo).
        const near = PING_MERGE_FRAC * lay.rects[s]!.height;
        let dup = false;
        for (let q = 0; q < m.pingCount && !dup; q++) {
          dup =
            Math.abs(m.pings[q * 2]! - projected[0]!) < near && Math.abs(m.pings[q * 2 + 1]! - projected[1]!) < near;
        }
        if (dup) continue;
        m.pings[m.pingCount * 2] = projected[0]!;
        m.pings[m.pingCount * 2 + 1] = projected[1]!;
        m.pingCount++;
      }
    }
    // M5 (fase 5d): os pings dos humanos do time (no FFA, só os meus) e os balões de emote de todo mundo.
    if (calibration === null && slot.controller >= 0) {
      const mine = sim.controllerEntity(slot.controller);
      for (let k = 0; k < MAX_HUMAN_PINGS && m.pingCount < MAX_TEAM_PINGS; k++) {
        if (humanPingUntil[k]! <= timeS) continue;
        if (ffa ? humanPingBy[k] !== mine : humanPingTeam[k] !== v.team[e]) continue;
        if (
          !projectToView(
            desc.camera,
            lay.rects[s]!,
            humanPings[k * 3]!,
            humanPings[k * 3 + 1]!,
            humanPings[k * 3 + 2]!,
            projected,
          )
        ) {
          continue;
        }
        m.pings[m.pingCount * 2] = projected[0]!;
        m.pings[m.pingCount * 2 + 1] = projected[1]!;
        m.pingCount++;
      }
    }
    m.bubbleCount = 0;
    for (let b = 0; b < MAX_EMOTE_BUBBLES; b++) {
      if (emoteUntil[b]! <= timeS) continue;
      const i = entityIndex(emoteBy[b]!);
      if (i >= v.count || v.alive[i] !== 1 || (v.flags[i]! & ENTITY_FLAG.dead) !== 0) continue;
      // M6 (fase 4b): o balão não entrega o invisível.
      if (hiddenNow[i] === 1) continue;
      // M8 (fase 6): o balão da ordem é só do time de quem mandou.
      if (emoteKind[b]! >= ORDER_BALLOON_KIND && (ffa || e < 0 || v.team[i] !== v.team[e])) continue;
      const o = i * 3;
      if (
        !projectToView(
          desc.camera,
          lay.rects[s]!,
          v.position[o]!,
          v.position[o + 1]! + EMOTE_HEIGHT_M * drawnScale(v, i),
          v.position[o + 2]!,
          projected,
        )
      ) {
        continue;
      }
      m.bubbles[m.bubbleCount * 2] = projected[0]!;
      m.bubbles[m.bubbleCount * 2 + 1] = projected[1]!;
      m.bubbleText[m.bubbleCount] = emoteTexts[emoteKind[b]! - 1] ?? '';
      m.bubbleCount++;
    }
    // M6 (fase 1): as letras dos pontos do Domination em cima de cada anel.
    m.pointMarkCount = 0;
    const cp = v.controlPoints;
    if (cp !== null) {
      for (let i = 0; i < cp.count && m.pointMarkCount < MAX_CONTROL_POINTS; i++) {
        if (!projectToView(desc.camera, lay.rects[s]!, cp.x[i]!, cp.y[i]! + POINT_MARK_HEIGHT_M, cp.z[i]!, projected)) {
          continue;
        }
        const k = m.pointMarkCount++;
        m.pointMarks[k * 2] = projected[0]!;
        m.pointMarks[k * 2 + 1] = projected[1]!;
        m.pointMarkIndex[k] = i;
        m.pointMarkOwner[k] = cp.owner[i]!;
      }
    }
    // M13 (Q1a): os sítios do BoboStrike (A e B) com as letras do Domination, presos na borda; o da Boom Box plantada
    // na cor de quem ataca.
    const sites = v.strike;
    if (sites !== null && cp === null && !m.dead && v.rounds !== null && v.rounds.data[ROUND.round]! > 0) {
      const rect = lay.rects[s]!;
      const planted = sites.data[STRIKE_DATA.bomb] === BOMB.planted ? sites.data[STRIKE_DATA.site]! : -1;
      for (let i = 0; i < sites.sites.length && m.pointMarkCount < MAX_CONTROL_POINTS; i++) {
        const site = sites.sites[i]!;
        const edge = Math.max(16, rect.height * 0.06);
        projectToEdge(desc.camera, rect, site.x, site.y + POINT_MARK_HEIGHT_M, site.z, edge, projected);
        const k = m.pointMarkCount++;
        m.pointMarks[k * 2] = projected[0]!;
        m.pointMarks[k * 2 + 1] = projected[1]!;
        m.pointMarkIndex[k] = i;
        m.pointMarkOwner[k] = i === planted ? brief.strikeAttackers(v) : -1;
      }
    }
    // M6 (fase 3): o Jugg aparece sempre para quem caça (na borda da vista quando está fora dela). Fase 6a: no
    // Fortress, a mesma plaquinha mostra o gerador.
    m.juggMarkOn = false;
    m.juggMarkLabel = '';
    const fortMark = v.fortress;
    if (fortMark !== null) {
      const rect = lay.rects[s]!;
      projectToEdge(
        desc.camera,
        rect,
        fortMark.x,
        fortMark.y + GENERATOR_MARK_HEIGHT_M,
        fortMark.z,
        Math.max(16, rect.height * 0.06),
        projected,
      );
      m.juggMark[0] = projected[0]!;
      m.juggMark[1] = projected[1]!;
      m.juggMarkOn = true;
      m.juggMarkLabel = generatorLabel;
    }
    const rov = v.royale;
    if (rov !== null && (flags & ENTITY_FLAG.dead) === 0) {
      const c = rov.circle;
      const px = v.position[e * 3]!;
      const pz = v.position[e * 3 + 2]!;
      const dx = px - c[CIRCLE.cx]!;
      const dz = pz - c[CIRCLE.cz]!;
      const tx = px - c[CIRCLE.toCx]!;
      const tz = pz - c[CIRCLE.toCz]!;
      const outsideNow = dx * dx + dz * dz >= c[CIRCLE.r]! * c[CIRCLE.r]!;
      // M13 (Q1a): fora da zona que vem já durante a espera (antes, só com ela fechando).
      const outsideNext = tx * tx + tz * tz >= c[CIRCLE.toR]! * c[CIRCLE.toR]!;
      // M12 (fase 2, playtest): perto da borda também (a direção do centro da zona antes de sair dela).
      const edge = Math.max(0, c[CIRCLE.r]! - Math.max(6, c[CIRCLE.r]! * 0.1));
      const nearEdge = dx * dx + dz * dz >= edge * edge;
      if (outsideNow || outsideNext || nearEdge) {
        const rect = lay.rects[s]!;
        projectToEdge(
          desc.camera,
          rect,
          c[CIRCLE.toCx]!,
          v.position[e * 3 + 1]! + 1.5,
          c[CIRCLE.toCz]!,
          Math.max(16, rect.height * 0.06),
          projected,
        );
        m.juggMark[0] = projected[0]!;
        m.juggMark[1] = projected[1]!;
        m.juggMarkOn = true;
        m.juggMarkLabel = royaleTx.zone;
      }
    }
    const sv = v.strike;
    if (sv !== null && v.rounds !== null) {
      const bomb = sv.data[STRIKE_DATA.bomb];
      const atk = v.rounds.data[ROUND.swapped] === 1 ? 1 : 0;
      if (bomb === BOMB.planted || (bomb === BOMB.dropped && v.team[e] === atk)) {
        const rect = lay.rects[s]!;
        projectToEdge(
          desc.camera,
          rect,
          sv.pos[0]!,
          sv.pos[1]! + 0.9,
          sv.pos[2]!,
          Math.max(16, rect.height * 0.06),
          projected,
        );
        m.juggMark[0] = projected[0]!;
        m.juggMark[1] = projected[1]!;
        m.juggMarkOn = true;
        m.juggMarkLabel = strikeTx.bomb;
      }
    }
    if (juggernaut && v.team[e] !== 1) {
      const j = juggIndex(v);
      if (j >= 0) {
        const rect = lay.rects[s]!;
        projectToEdge(
          desc.camera,
          rect,
          v.position[j * 3]!,
          v.position[j * 3 + 1]! + JUGG_MARK_HEIGHT_M * drawnScale(v, j),
          v.position[j * 3 + 2]!,
          Math.max(16, rect.height * 0.06),
          projected,
        );
        m.juggMark[0] = projected[0]!;
        m.juggMark[1] = projected[1]!;
        m.juggMarkOn = true;
        // M13 (Q1a): "JUGG 62%" (a vida que falta derrubar).
        const juggMax = Math.max(juggernautHp(huntersOf(v)), v.health[j]!, 1);
        m.juggMarkLabel = brief.pctLabel(juggPct, 'hud.jugg.pct', (100 * Math.max(0, v.health[j]!)) / juggMax);
      }
    }
    // M13 (Q1a): o último zumbi da onda e a caixa que mudou de lugar, na borda (revisão: no Fortress a marca é do
    // gerador, que não pode virar "ÚLTIMO").
    if (zombiesMode && !m.dead && v.fortress === null) fillZombieMarks(m, v, desc.camera, lay.rects[s]!);
    // M2 (fase 2d): marcadores dos aliados (TDM), projetados com a câmera desta vista.
    m.markerCount = 0;
    if (!ffa && showAllyMarkers) {
      const team = v.team[e]!;
      m.markerColor = royaleMode ? teamColors[0]! : (teamColors[team] ?? COLORS.texto);
      const c = desc.camera;
      const rect = lay.rects[s]!;
      for (let j = 0; j < v.count && m.markerCount < MAX_ALLY_MARKERS; j++) {
        if (j === e || v.alive[j] !== 1 || v.kind[j] !== ENTITY_KIND.bobo || v.team[j] !== team) continue;
        if ((v.flags[j]! & ENTITY_FLAG.dead) !== 0) continue;
        // M3 (fase 1d): um jogador local leva o símbolo e a cor dele (e aparece a qualquer distância).
        let seat = -1;
        for (let k = 0; k < seatCtrl.length; k++) {
          if (entityIndex(sim.controllerEntity(seatCtrl[k]!)) === j) seat = seatNum[k]!;
        }
        const o = j * 3;
        const top = v.position[o + 1]! + ALLY_MARKER_HEIGHT_M * drawnScale(v, j);
        // M12 (fase 2): o aliado caído (Zombies, Royale) a qualquer distância, preso na borda quando fora da vista.
        const down = (zombiesMode || royaleMode) && (v.flags[j]! & ENTITY_FLAG.downed) !== 0;
        if (down)
          projectToEdge(c, rect, v.position[o]!, top, v.position[o + 2]!, Math.max(16, rect.height * 0.06), projected);
        else if (!projectToView(c, rect, v.position[o]!, top, v.position[o + 2]!, projected)) continue;
        else if (seat < 0 && projected[2]! > ALLY_MARKER_MAX_M) continue;
        m.markers[m.markerCount * 2] = projected[0]!;
        m.markers[m.markerCount * 2 + 1] = projected[1]!;
        m.markerSeat[m.markerCount] = seat;
        m.markerDowned![m.markerCount] = down ? 1 : 0;
        m.markerCount++;
      }
    }
    // M2 (fase 2c): faixa de quem matou, o radial (só a vista do humano) e a dica da derrota feia.
    const st = slot.death;
    if (m.dead && st.t >= 0) {
      fillDeathBanner(m, st, v, names, weaponNames, deathTx, ruleTexts);
      const seat = humans > 0 ? seatOf(slot.controller) : -1;
      const human = seat >= 0;
      // M6 (fase 2): no Gun Game e no Infection a arma é do modo: sem o radial.
      // M7 (fase 4): no BoboStrike a arma se compra (sem o radial da morte).
      // M9 (fase 3b): na eliminação do Sandbox também não (ninguém volta); e só as armas que o time pode pegar.
      // M11 (fase 4): com as armas no mapa também não a primária (ela está no chão); M14: a pistola e a faca, sim.
      // M14 (E): em dois passos, classe → arma (`picker-scene.ts`).
      const kind = seat > 0 ? (extraDevices[seat - 1]?.kind ?? device) : device;
      const touchPx = MIN_TOUCH_TARGET * platform.graphics.pixelRatio;
      const picking = human && !royaleMode && !sandboxElimination && picks.fill(m, v, e, seatNum[seat]!, kind, touchPx);
      if (!picking) {
        m.primaryNames = NO_PRIMARIES;
        m.primaryShort = NO_PRIMARIES;
        if (m.picker !== undefined) m.picker.active = false;
      }
      m.hardTimeHint = st.hint;
    } else {
      m.deathName = '';
      m.primaryNames = NO_PRIMARIES;
      m.primaryShort = NO_PRIMARIES;
      if (m.picker !== undefined) m.picker.active = false;
      m.hardTimeHint = false;
    }
    // M7 (fase 4): o anel da compra (vivo, na compra) usa as opções do radial.
    m.primaryStateCount = 0;
    if (m.buyTitle !== '') {
      m.primaryNames = strikeItems;
      m.primaryCategories = strikePrices;
      m.primarySelected = slot.buyPick;
      // M13 (Q1a): o que já tem e o que não dá para pagar, apagados ("Já tem" no lugar do preço).
      fillShopStates(s, m, v, e);
    } else if (slot.orderOpen && !m.dead) {
      // M8 (fase 6): a roda das ordens usa o mesmo anel (a compra fecha a roda).
      m.buyTitle = ordersTitle;
      m.primaryNames = orderNames;
      m.primaryCategories = orderHints;
      m.primarySelected = slot.orderPick;
    }
    m.playerSlot = slot.seat;
    m.team = ffa ? 255 : v.team[e]!;
    const held = weaponDef(v.weapon[e]!);
    m.weaponName = held ? (weaponNames[held.code] ?? '') : '';
    m.weaponCategory = held ? (weaponCategories[held.code] ?? '') : '';
    m.ammoMode = !held || held.clipSize === 0 ? HUD_AMMO.none : held.reserve === 0 ? HUD_AMMO.clip : HUD_AMMO.full;
    m.grenades =
      held && held.fire === WEAPON_FIRE.thrown
        ? -1
        : weaponDef(v.loadout[e * WEAPON_SLOT_COUNT + WEAPON_SLOT.throwable]!)?.fire === WEAPON_FIRE.thrown
          ? v.slotClip[e * WEAPON_SLOT_COUNT + WEAPON_SLOT.throwable]!
          : -1;
    m.crosshair =
      held && (held.fire === WEAPON_FIRE.melee || held.fire === WEAPON_FIRE.thrown || held.adsZoom >= 3)
        ? HUD_CROSSHAIR.dot
        : HUD_CROSSHAIR.cross;
    m.scope = held && hasScope(held) && slot.adsBlend > 0.85 ? 1 : 0;
    // A retícula abre com a dispersão da arma no quadril (chumbos inclusive), fecha no ADS, e abre com o movimento.
    const hip = held ? Math.min(1, (held.hipSpreadDeg + held.pelletSpreadDeg) / 6) * (1 - slot.adsBlend) : 0;
    // Refino R1 (#79): o movimento abre a retícula pelo que a sim abre de verdade (o perfil: no Bobo quase nada
    // andando), não pela velocidade, que fazia a mira pulsar a cada passo.
    const speed = Math.hypot(v.velocity[e * 3]!, v.velocity[e * 3 + 2]!);
    const fl = v.flags[e]!;
    const moveOpen =
      (fl & ENTITY_FLAG.onGround) === 0 || (sprintSpread && (fl & ENTITY_FLAG.sprinting) !== 0)
        ? SPREAD_STATE_MULTIPLIER.air * moveSpreadMul - 1
        : speed > SPREAD_WALKING_SPEED && (fl & ENTITY_FLAG.crouching) === 0
          ? SPREAD_STATE_MULTIPLIER.walking * moveSpreadMul - 1
          : 0;
    m.spread = Math.min(1, hip * 0.7 + Math.min(0.6, moveOpen * 0.6) * (1 - slot.adsBlend) + (recoil[e] ?? 0) * 0.5);
    m.clickToAim =
      humans > 0 && s === 0 && !paused && device === 'keyboardMouse' && platform.id === 'web' && !rawLocked;
    // M13 (Q4): a dica do jogador desta vista (no sofá, cada um a sua).
    const tipSeat = humans > 0 ? seatOf(slot.controller) : -1;
    m.tipAlpha = tipSeat >= 0 ? tipAlpha(tipsOfSeat(tipSeat)) : 0;
    if (m.tipAlpha > 0) {
      refreshTipLabel(tipSeat);
      const n = seatNum[tipSeat] ?? 0;
      m.tipKey = tipKeys[n]!;
      m.tipText = tipTexts[n]!;
      m.tipGlyph = tipGlyphs[n]!;
    }
    // M4 (fase 3): o aviso da bateria usa a plaquinha da dica (passa na frente dela).
    if (s === 0 && hostAwayText !== '') {
      m.tipAlpha = 1;
      m.tipKey = '!';
      m.tipText = hostAwayText;
      m.tipGlyph = -1;
    } else if (s === 0 && netWaitText !== '') {
      // M13 (Q2): a partida online espera todos carregarem ("Esperando Bia carregar…", "Esperando o host…").
      m.tipAlpha = 1;
      m.tipKey = '!';
      m.tipText = netWaitText;
      m.tipGlyph = -1;
    } else if (s === 0 && batteryNoticeS > 0) {
      m.tipAlpha = Math.min(1, batteryNoticeS);
      m.tipKey = '!';
      m.tipText = batteryNotice;
      m.tipGlyph = -1;
    } else if (slot.orderNoticeS > 0) {
      // M8 (fase 6): a resposta da ordem na plaquinha da dica.
      m.tipAlpha = Math.min(1, slot.orderNoticeS);
      m.tipKey = '!';
      m.tipText = slot.orderNotice;
      m.tipGlyph = -1;
    }
    // M12 (fase 2): a HUD com peso (os tempos em `hud-feel.ts`).
    fillFeel(s, m, v, e, held);
    // M14 (C): o calor no lugar do pente e a carga em volta da mira.
    fillWeaponStateHud(m, v, e, held, timeS, reduceFx());
    // M13 (Q1a): "SEGURE [E] LEVANTAR" perto do colega caído; no Royale, "SEGURE [E] CURAR".
    fillHelpPrompt(s, m, v, e);
    // M13 (Q4): a retícula (cor e tamanho) e o alto contraste dos Ajustes.
    const acc = host.settings.current.accessibility;
    m.crosshairColor = crosshairRgba(acc.crosshairColor);
    m.crosshairScale = acc.crosshairSize ?? 1;
    // M13 (Q1b): a tecla do usar na plaquinha, o nascer protegido e a retícula na cor de perigo sobre o inimigo.
    fillAimHud(s, m, v, e, held);
    const hudFrom = slot.hud.count;
    // M9 (fase 5b, revisão): a plaquinha dos congelados por baixo das plaquinhas da HUD desta vista (como os balões).
    drawFrozen(slot.hud, fonts, s, lay.rects[s]!, lay.views[s]!.minTextPx, alpha);
    if (gg !== null) fillGunGameMarks(gg, s, m, v, e, lay);
    drawHud(slot.hud, fonts, m, lay.views[s]!);
    if (gg !== null) drawGunGame(gg, s, v, e, fonts, lay);
    if (acc.highContrast === true) applyHudContrast(slot.hud, hudFrom);
    desc.hud = slot.hud;
    void ui;
  }

  function decay(dt: number): void {
    ageKillFeed(killFeed, dt);
    const fade = dt / FLASH_S;
    for (let i = 0; i < flash.length; i++) {
      if (flash[i]! > 0) flash[i] = Math.max(0, flash[i]! - fade);
      if (recoil[i]! > 0) recoil[i] = Math.max(0, recoil[i]! - dt / RECOIL_S);
      if (firing[i]! > 0) firing[i] = Math.max(0, firing[i]! - dt);
    }
    // Laço por índice: no interpretador do Switch o for-of aloca um iterador (regra 11).
    // M12 (fase 2): os tempos da HUD com peso (o hitmarker e o dano saem de `fillFeelHud`) e os avisos de momento.
    const mv = sim.view().match;
    hf.stepMatchFeel(matchFeel, dt, mv.phase === 'warmup' && mv.countdownTicks > 0);
    hf.detectMoments(matchFeel, sim.view(), sim.hz, momentTx, momentExtras);
    watchModeBrief(mv.phase === 'warmup' && mv.countdownTicks > 0);
    gg?.step(dt);
    for (let s = 0; s < slots.length; s++) {
      const slot = slots[s]!;
      const m = slot.model;
      hf.stepHudFeel(slot.hudFeel, dt);
      ag.stepAmmoGain(slot.ammoGain, dt);
      // M2 (fase 7c): o indicador visual de som, se ligado nos Ajustes.
      m.soundCount = host.settings.current.audio.soundIndicator
        ? matchSound.fillIndicator(s, m.soundAngle, m.soundAlpha)
        : 0;
      // M12 (fase 5): o clarão da explosão segura antes de cair (`visual-fx.ts`).
      slot.flash = viewFlashes.decay(s, slot.flash, dt);
    }
  }

  // --- bench: medição e relatório ---
  /** Grava o pior frame lento da janela que acabou (uma linha `[bench] pico` por janela, distribuídas pelo bench). */
  function flushSpike(): void {
    const b = benchState;
    if (!b || b.spikeT < 0) return;
    host.log(
      `[bench] pico t=${Math.round(b.spikeT)} frame_ms=${Math.round(b.spikeFrame)} cpu_ms=${Math.round(b.spikeCpu)}` +
        ` sim=${Math.round(b.spikeSim)} ia=${Math.round(b.spikeAi)} render=${Math.round(b.spikeRender)}` +
        ` ui=${Math.round(b.spikeUi)}` +
        ` resto=${Math.round(b.spikeCpu - b.spikeSim - b.spikeAi - b.spikeRender - b.spikeUi)} ticks=${b.spikeTicks}` +
        // Heap no pico e na última amostra de 1 s: queda grande entre os dois = coleta do V8 do nx.js fora do frame (o
        // `cpu_ms` só mede o código do jogo).
        ` heap_mb=${b.spikeHeap < 0 ? '-' : b.spikeHeap.toFixed(1)} heap_1s_mb=${b.spikeHeap1s < 0 ? '-' : b.spikeHeap1s.toFixed(1)}`,
    );
    b.spikeT = -1;
    b.spikeFrame = 0;
  }

  /** M3 (fase 7b): a linha dos zumbis do relatório do bench (o pool é a contagem de entidades zumbi da sim). */
  function benchZombies(b: { zSum: number; zMax: number; zFrames: number }): {
    avgAlive: number;
    maxAlive: number;
    pool: number;
    wave: number;
  } {
    const zv = sim.view();
    let pool = 0;
    for (let i = 0; i < zv.count; i++) if (zv.kind[i] === ENTITY_KIND.zombie) pool++;
    return { avgAlive: b.zFrames > 0 ? b.zSum / b.zFrames : 0, maxAlive: b.zMax, pool, wave: zv.match.zombieWave };
  }

  /**
   * Começo da partida (item 15): os primeiros `STARTUP_FRAMES` frames desenhados, a pré-rodada da cortina incluída
   * (M12, fase 5: a travada que a cortina esconde continua contando; `hidden` = o frame foi da pré-rodada, e conta
   * também em `travadas_cortina`). Os 2 primeiros intervalos ainda carregam o fim do loading: valem só pela CPU.
   */
  function benchStartSample(frameMs: number, cpuMs: number, hidden: boolean): void {
    const b = benchState;
    if (!b || !bench || b.startFrames >= STARTUP_FRAMES || b.phase === 'done') return;
    const v = b.startFrames < 2 ? cpuMs : Math.max(cpuMs, frameMs);
    if (b.startFirst < 0) b.startFirst = v;
    if (v > b.startMax) b.startMax = v;
    if (v >= 100) {
      b.startStalls++;
      if (hidden) b.curtainStalls++;
    }
    b.startFrames++;
  }

  function benchSample(frameMs: number, cpuMs: number, renderMs: number, uiMs: number): void {
    const b = benchState;
    if (!b || !bench) return;
    if (b.phase === 'warmup') {
      if (b.t >= bench.warmupS) {
        b.phase = 'measure';
        b.t = 0;
        b.windowEnd = spikeWindowS;
        host.log(`[bench] medindo ${bench.durationS} s`);
      }
      return;
    }
    if (b.phase !== 'measure') return;
    // Vão de ciclo de vida (HOME, sleep, aba escondida): fora das estatísticas, contado à parte.
    if (frameMs > LIFECYCLE_GAP_MS) {
      b.gaps++;
      return;
    }
    b.frames.push(frameMs);
    if (zombiesMode) {
      const zv = sim.view();
      let alive = 0;
      for (let i = 0; i < zv.count; i++) {
        if (zv.kind[i] === ENTITY_KIND.zombie && zv.alive[i] === 1 && !(zv.flags[i]! & ENTITY_FLAG.dead)) alive++;
      }
      b.zSum += alive;
      b.zFrames++;
      if (alive > b.zMax) b.zMax = alive;
    }
    if (frameMs >= 40) {
      const k = frameMs < 60 ? 0 : frameMs < 100 ? 1 : frameMs < 250 ? 2 : 3;
      b.slow[k] = b.slow[k]! + 1;
    }
    const simMs = driver.lastSimMs;
    const aiMs = driver.lastAiMs;
    // Picos (Teste Zero): o pior frame lento de cada janela vai para o log com a quebra por fase.
    if ((frameMs > spikeLimitMs || cpuMs > spikeLimitMs) && frameMs > b.spikeFrame) {
      b.spikeT = b.t;
      b.spikeFrame = frameMs;
      b.spikeCpu = cpuMs;
      b.spikeSim = simMs;
      b.spikeAi = aiMs;
      b.spikeRender = renderMs;
      b.spikeUi = uiMs;
      b.spikeTicks = lastTicks;
      // Só nos frames lentos (no máximo alguns por janela): a leitura aloca um objeto.
      const mem = platform.diagnostics.memoryUsage?.() ?? null;
      b.spikeHeap = mem ? mem.usedHeapBytes / 1e6 : -1;
      b.spikeHeap1s = heapNowMb;
    }
    if (b.t >= b.windowEnd) {
      flushSpike();
      b.windowEnd += spikeWindowS;
    }
    b.cpu.push(cpuMs);
    const gpu = renderer.stats.gpuMs;
    if (gpu >= 0) b.gpu.push(gpu);
    b.sim.push(simMs);
    b.ai.push(aiMs);
    b.simSum += simMs;
    b.aiSum += aiMs;
    if (simMs > b.simMax) b.simMax = simMs;
    if (aiMs > b.aiMax) b.aiMax = aiMs;
    b.ticks += lastTicks;
    b.render.push(renderMs);
    b.ui.push(uiMs);
    if (b.t < THERMAL_WINDOW_S) b.firstMinute.push(frameMs);
    if (b.t >= bench.durationS - THERMAL_WINDOW_S) {
      if (b.lastStartT < 0) b.lastStartT = b.t;
      b.lastFrames.push(frameMs);
    }
    // Pausa provável de GC: frame acima de 2× a média recente sem CPU do jogo que explique (o resto é do navegador,
    // do coletor ou do sistema). Média exponencial: nada de ordenar por frame.
    if (b.ema > 0 && frameMs > b.ema * 2 && cpuMs < b.ema) b.gcPauses++;
    b.ema = b.ema > 0 ? b.ema * 0.95 + frameMs * 0.05 : frameMs;
    if (frameMs >= 100) b.stalls++;
    const rs = renderer.stats;
    const views = rs.views;
    for (let i = 0; i < views.length && i < 4; i++) {
      const vs = views[i]!;
      const sums = b.viewSums;
      const o = i * VIEW_SUM_FIELDS;
      sums[o] = sums[o]! + vs.drawCalls;
      sums[o + 1] = sums[o + 1]! + vs.triangles;
      sums[o + 2] = sums[o + 2]! + vs.regions;
      sums[o + 3] = sums[o + 3]! + vs.propGroups;
      sums[o + 4] = sums[o + 4]! + vs.actors;
      sums[o + 5] = sums[o + 5]! + vs.actorDraws;
    }
    b.lodSums[0] = b.lodSums[0]! + rs.figureL0;
    b.lodSums[1] = b.lodSums[1]! + rs.figureL1;
    b.lodSums[2] = b.lodSums[2]! + rs.figureL2;
    if (rs.figureOverflow > b.bodiesOut) b.bodiesOut = rs.figureOverflow;
    b.viewFrames++;
    if (b.t >= bench.durationS) finishBench(false);
  }

  function finishBench(interrupted: boolean): void {
    const b = benchState;
    if (!b || !bench || b.phase === 'done') return;
    const measuredS = b.phase === 'measure' ? b.t : 0;
    b.phase = 'done';
    flushSpike();
    if (interrupted) warnings.push('bench interrompido antes do fim');
    const mem = renderer.memory();
    const frames = b.frames.count;
    const viewReports = [];
    let drawMax = 0;
    let triMax = 0;
    const f = Math.max(1, b.viewFrames);
    const avg1 = (sum: number): number => Math.round((sum / f) * 10) / 10;
    for (let i = 0; i < viewCount; i++) {
      const o = i * VIEW_SUM_FIELDS;
      const view = {
        drawCalls: avg1(b.viewSums[o]!),
        triangles: Math.round(b.viewSums[o + 1]! / f),
        regions: avg1(b.viewSums[o + 2]!),
        propGroups: avg1(b.viewSums[o + 3]!),
        actors: avg1(b.viewSums[o + 4]!),
        actorDraws: avg1(b.viewSums[o + 5]!),
      };
      drawMax = Math.max(drawMax, view.drawCalls);
      triMax = Math.max(triMax, view.triangles);
      viewReports.push(view);
    }
    const g = platform.graphics;
    const fs = b.frames.stats();
    const seconds = (fs.avg * frames) / 1000;
    // Erros do three (`console.error`: compilação/link de shader…) vão para `erros=`; o resto fica nos avisos.
    const threeErrors: string[] = [];
    const threeWarnings: string[] = [];
    for (const w of renderer.info.warnings) (w.startsWith('error:') ? threeErrors : threeWarnings).push(`three: ${w}`);
    const ticks = Math.max(1, b.ticks);
    const n = Math.max(1, frames);
    const botsTotal = driver.director?.botCount ?? 0;
    const report: BenchReport = {
      version: GAME_VERSION,
      codename: GAME_CODENAME,
      platform: platform.id,
      profile: profile.id,
      system,
      gpu: gpuName,
      screenWidth: g.width,
      screenHeight: g.height,
      pixelRatio: g.pixelRatio,
      threeRevision: renderer.info.threeRevision,
      config: bench,
      effectiveBots: Math.max(0, botsTotal - viewCount),
      ...(zombiesMode ? { zombies: benchZombies(b) } : {}),
      mannequins: bench.actors ? vitrineMannequins : 0,
      maxDebris: profile.maxDebris,
      loadingMs: { ...setup.times },
      frames,
      seconds,
      frameMs: fs,
      slowFrames: { from40: b.slow[0]!, from60: b.slow[1]!, from100: b.slow[2]!, from250: b.slow[3]!, gaps: b.gaps },
      startupMs: {
        first: Math.max(0, b.startFirst),
        max: b.startMax,
        stalls: b.startStalls,
        curtainStalls: b.curtainStalls,
        frames: b.startFrames,
      },
      cpuMs: { p50: b.cpu.percentile(0.5), p99: b.cpu.percentile(0.99) },
      gpuMs: b.gpu.count > 0 ? { p50: b.gpu.percentile(0.5), p99: b.gpu.percentile(0.99) } : null,
      phasesMs: {
        sim: b.sim.percentile(0.5),
        ai: b.ai.percentile(0.5),
        render: b.render.percentile(0.5),
        ui: b.ui.percentile(0.5),
      },
      simAiMs: {
        simAvg: b.simSum / n,
        simP99: b.sim.percentile(0.99),
        simMax: b.simMax,
        aiAvg: b.aiSum / n,
        aiP99: b.ai.percentile(0.99),
        aiMax: b.aiMax,
        ticks: b.ticks,
        simPerTick: b.simSum / ticks,
        aiPerTick: b.aiSum / ticks,
      },
      views: viewReports,
      figureLod: { l0: avg1(b.lodSums[0]!), l1: avg1(b.lodSums[1]!), l2: avg1(b.lodSums[2]!) },
      figures: {
        skins: figures.plan.sets.length,
        overflow: figures.plan.overflow.length,
        templates: figures.templates.count,
        bodiesOut: b.bodiesOut,
      },
      programs: renderer.stats.programs,
      memoryMb: {
        heapMax: heapMaxMb,
        heapLimit: heapLimitMb,
        textures: Math.round((mem.textureBytes / 1e6) * 10) / 10,
        meshes: Math.round((mem.worldMeshBytes / 1e6) * 10) / 10,
        heapEarly: heapWindow(heapByMinute, 5, 10),
        heapLate: heapWindow(heapByMinute, 15, 20),
      },
      gcPauses: b.gcPauses,
      warnings: [...warnings, ...threeWarnings],
      errors: threeErrors,
    };
    const text = formatBenchReport(report);
    b.report = text;

    // Sondas do Teste Zero que dependem do jogo (itens 10–16; a casca grava as de plataforma: 1–9 e 17–21). Sem
    // amostra não há medição: `pulado`, nunca `ok` com zeros. Bench interrompido diz quantos segundos mediu.
    const cut: Record<string, number> = interrupted ? { interrompido: 1, segundos_medidos: Math.round(measuredS) } : {};
    const none = frames === 0;
    const skip = { motivo: 'sem_amostras' };
    host.log(
      none
        ? formatT0Line(10, 'pulado', { ...skip, ...cut })
        : formatT0Line(10, fs.p99 <= frameTarget * 1.2 ? 'ok' : 'falha', {
            p50: fs.p50.toFixed(2),
            p99: fs.p99.toFixed(2),
            max: fs.max.toFixed(2),
            alvo: frameTarget.toFixed(2),
            vistas: viewCount,
            bots: botsTotal,
            frames,
            vaos_1s: b.gaps,
            ...cut,
          }),
    );
    // Item 11: programas (≤ 7) e a meta de render POR VISTA (tecnico.md §24.1: 3–4P ≤ 45 draws e 120 mil triângulos;
    // 1–2P ≤ 60 e 200 mil). O pior caso é a vista mais cara (média de cada vista ao longo da medição).
    const metaDraw = viewCount >= 3 ? 45 : 60;
    const metaTri = viewCount >= 3 ? 120_000 : 200_000;
    const programsOk = renderer.stats.programs <= 7;
    host.log(
      b.viewFrames === 0
        ? formatT0Line(11, programsOk ? 'pulado' : 'falha', { ...skip, programas: renderer.stats.programs, ...cut })
        : formatT0Line(11, programsOk && drawMax <= metaDraw && triMax <= metaTri ? 'ok' : 'falha', {
            programas: renderer.stats.programs,
            draw_max_vista: drawMax,
            tri_max_vista: triMax,
            meta_draw: metaDraw,
            meta_tri: metaTri,
            textura: renderer.info.textureMode,
            atributos: renderer.info.vertexAttributes,
            ...cut,
          }),
    );
    host.log(
      none
        ? formatT0Line(12, 'pulado', { ...skip, ...cut })
        : formatT0Line(12, 'info', {
            sim_media: report.simAiMs.simAvg.toFixed(2),
            sim_p99: report.simAiMs.simP99.toFixed(2),
            sim_max: report.simAiMs.simMax.toFixed(2),
            ia_media: report.simAiMs.aiAvg.toFixed(2),
            ia_p99: report.simAiMs.aiP99.toFixed(2),
            ia_max: report.simAiMs.aiMax.toFixed(2),
            sim_por_tick: report.simAiMs.simPerTick.toFixed(3),
            ia_por_tick: report.simAiMs.aiPerTick.toFixed(3),
            bots: botsTotal,
            zumbis: bench.zombies,
            hz: sim.hz,
            ...cut,
          }),
    );
    const t = setup.times;
    host.log(
      formatT0Line(13, t.total <= 4000 ? 'ok' : 'falha', {
        total_ms: Math.round(t.total),
        assets: Math.round(t.assets),
        texturas: Math.round(t.textures),
        malha: Math.round(t.mesh),
        luz: Math.round(t.light),
        nav: Math.round(t.nav),
        // M12 (fase 7b): o índice de lugares da IA (0 sem IA na partida: o amigo online, o provador).
        indice_ia: Math.round(t.aiIndex),
        figuras: Math.round(t.figures),
        skins: Math.round(t.skins),
        shaders: Math.round(t.shaders),
      }),
    );
    host.log(
      heapMaxMb < 0
        ? formatT0Line(14, 'pulado', { motivo: 'heap_desconhecido', gc_pausas: b.gcPauses, ...cut })
        : formatT0Line(14, heapMaxMb < 200 ? 'ok' : 'falha', {
            heap_max_mb: heapMaxMb,
            heap_limite_mb: heapLimitMb,
            gc_pausas: b.gcPauses,
            ...cut,
          }),
    );
    // Item 15 (tecnico.md §24.2: "primeiro frame e troca de cena"): os primeiros frames da partida, aquecimento
    // incluído. Os frames ≥ 100 ms da medição (picos de regime) ficam só como informação.
    host.log(
      b.startFrames === 0
        ? formatT0Line(15, 'pulado', { ...skip, ...cut })
        : formatT0Line(15, b.startStalls === 0 ? 'ok' : 'falha', {
            primeiro_frame_ms: b.startFirst.toFixed(1),
            max_inicio_ms: b.startMax.toFixed(1),
            travadas_inicio: b.startStalls,
            frames_inicio: b.startFrames,
            travadas_100ms: b.stalls,
            travadas_cortina: b.curtainStalls,
            ...cut,
          }),
    );
    // Item 16 (frame depois de 10 min): p50 do primeiro minuto × p50 dos últimos 60 s, por tempo.
    const first = b.firstMinute.percentile(0.5);
    const last = b.lastFrames.percentile(0.5);
    const coveredS = b.lastStartT >= 0 ? Math.round(measuredS - b.lastStartT) : 0;
    host.log(
      none || interrupted || measuredS < THERMAL_MIN_S || b.lastFrames.count === 0
        ? formatT0Line(16, 'pulado', {
            motivo: none ? 'sem_amostras' : 'curto',
            segundos: Math.round(measuredS),
            minimo: THERMAL_MIN_S,
            ...cut,
          })
        : formatT0Line(16, last <= first * 1.15 ? 'ok' : 'falha', {
            p50_inicio: first.toFixed(2),
            p50_fim: last.toFixed(2),
            segundos_fim: coveredS,
            segundos: Math.round(measuredS),
          }),
    );
    host.benchReport(text);
  }

  // --- texto do bench na tela (fora dos prints: some com o HUD) ---
  const benchTexts = {
    warmup: t('test.bench.warmup'),
    running: t('test.bench.running'),
    done: platform.id === 'switch' ? t('test.bench.done') : t('bench.webDone'),
    // No Switch o B interrompe (na web é o Esc; a tela de relatório da web tem as teclas dela).
    hint: platform.id === 'switch' ? t('test.bench.hint') : '',
    // " · faltam {minutes}:{seconds}" ao lado de "Aquecendo"/"Medindo": quem roda no celular sabe quanto falta.
    left: templateParts('test.bench.timeLeft', ['minutes', 'seconds']),
  };
  /** Largura do " · faltam m:ss" (sem string por frame, como o relógio do HUD). */
  function benchLeftWidth(font: UiFonts['hud'], total: number, px: number): number {
    const p = benchTexts.left;
    return (
      textWidth(font, p[0] as string, px, 0.04) +
      numberWidth(font, Math.floor(total / 60), 0, px, 1, 0.04) +
      textWidth(font, p[1] as string, px, 0.04) +
      numberWidth(font, total % 60, 0, px, 2, 0.04) +
      textWidth(font, p[2] as string, px, 0.04)
    );
  }
  function paintBenchLeft(
    out: DrawList,
    font: UiFonts['hud'],
    total: number,
    x: number,
    capTop: number,
    px: number,
  ): void {
    const p = benchTexts.left;
    const c = COLORS.texto;
    let pen = x;
    pen += paintText(out, font, p[0] as string, pen, capTop, px, c, 0.04);
    pen += paintNumber(out, font, Math.floor(total / 60), 0, pen, capTop, px, c, 0, 1, 0.04);
    pen += paintText(out, font, p[1] as string, pen, capTop, px, c, 0.04);
    pen += paintNumber(out, font, total % 60, 0, pen, capTop, px, c, 0, 2, 0.04);
    paintText(out, font, p[2] as string, pen, capTop, px, c, 0.04);
  }
  function drawBenchStatus(out: DrawList, fonts: UiFonts | null, ui: UiFrame): void {
    const b = benchState;
    const font = fonts?.hud;
    if (!b || !font || !hudVisible || fontSpecimen || !bench) return;
    const text =
      b.phase === 'warmup' ? benchTexts.warmup : b.phase === 'measure' ? benchTexts.running : benchTexts.done;
    // Segundos que faltam na fase (aquecimento ou medição); −1 no relatório pronto.
    const left =
      b.phase === 'done' ? -1 : Math.max(0, Math.ceil((b.phase === 'warmup' ? bench.warmupS : bench.durationS) - b.t));
    const px = Math.max(Math.round(16 * ui.scale), ui.options.minTextPx ?? 12);
    const labelW = measureText(font, text, px, 0.04);
    const w = labelW + (left >= 0 ? benchLeftWidth(font, left, px) : 0) + px;
    const h = Math.round(px * 1.8);
    const x = Math.round((ui.width - w) / 2);
    // 1–2 vistas: no alto, no meio; 3–4: no cruzamento central (longe da HUD de cada vista).
    const y = viewCount >= 3 ? Math.round((ui.height - h) / 2) : Math.round(px * 0.8);
    pushRect(out, x, y, w, h, withAlpha(COLORS.bunker, 0.85));
    drawText(out, font, text, x + px / 2, y + px * 0.45, px, b.phase === 'done' ? COLORS.acao : COLORS.texto, 0.04);
    if (left >= 0) paintBenchLeft(out, font, left, Math.ceil(x + px / 2 + labelW), y + px * 0.45, px);
    if (b.phase === 'done' || benchTexts.hint === '') return;
    const hw = measureText(font, benchTexts.hint, px, 0.04) + px;
    const hx = Math.round((ui.width - hw) / 2);
    pushRect(out, hx, y + h, hw, h, withAlpha(COLORS.bunker, 0.85));
    drawText(out, font, benchTexts.hint, hx + px / 2, y + h + px * 0.45, px, COLORS.texto, 0.04);
  }

  function fillPanel(): void {
    const s = renderer.stats;
    panel.fps = f2Frames.count > 0 ? 1000 / Math.max(0.001, f2Frames.percentile(0.5)) : 0;
    panel.frameP50 = f2Frames.percentile(0.5);
    panel.frameP99 = f2Frames.percentile(0.99);
    panel.frameMax = f2Frames.percentile(1);
    panel.gpuMs = s.gpuMs;
    panel.simMs = driver.lastSimMs;
    panel.aiMs = driver.lastAiMs;
    panel.drawCalls = s.drawCalls;
    panel.triangles = s.triangles;
    panel.programs = s.programs;
    panel.viewCount = Math.min(4, s.views.length);
    for (let i = 0; i < panel.viewCount; i++) {
      const src = s.views[i]!;
      const dst = panel.views[i]!;
      dst.drawCalls = src.drawCalls;
      dst.triangles = src.triangles;
      dst.regions = src.regions;
      dst.propGroups = src.propGroups;
      dst.actors = src.actors;
    }
    panel.heapMb = heapMaxMb < 0 ? -1 : heapNowMb;
    panel.heapLimitMb = heapLimitMb;
    panel.bots = driver.director?.botCount ?? 0;
    panel.tick = sim.tick;
    panel.gcPauses = benchState?.gcPauses ?? panel.gcPauses;
    panel.voices = host.audio.mixer.stats.activeVoices;
    panel.voicesPeak = host.audio.mixer.stats.peakVoices;
    // M5 (fase 7a): a rede (as taxas por segundo saem do `sampleNet`).
    panel.netRole = driver.net === null ? 0 : driver.director !== null ? 1 : 2;
    panel.netMs = driver.lastNetMs;
  }
  // M5 (fase 7a): a rede da partida online, uma vez por segundo (o F2) e a cada 30 s no registro. As janelas usam o
  // relógio da plataforma (KB/s de verdade): o `dt` da cena tem teto, e a aba de trás andaria devagar.
  let netSent = 0;
  let netReceived = 0;
  let netSnapshots = 0;
  let netLogSent = 0;
  let netLogReceived = 0;
  let netLogSnapshots = 0;
  /** Quando foram a última amostra e a última linha (ms da plataforma; -1 = sem base ainda). */
  let netSampleAt = -1;
  let netLogAt = 0;
  /** O tempo desde a 1ª base (s), somado só nas janelas que valeram (a aba de trás não conta). */
  let netClockS = 0;
  /** Amigos × segundos na janela da linha (o "por amigo" com quem estava em cada segundo). */
  let netPeerS = 0;
  let netMsSum = 0;
  let netMsFrames = 0;
  /** A sim e a IA do host na janela da linha (a CPU do host no celular contra o tecnico.md §13.4). */
  let netSimSum = 0;
  let netAiSum = 0;
  /** Uma amostra que chega depois disto (ms) veio de uma parada (a aba atrás, o app trocado): a janela recomeça. */
  const NET_GAP_MS = 2500;
  /** A base das contas: tudo o que veio antes dela não entra (as janelas recomeçam daqui). */
  function netBaseline(n: OnlineNetStats, t: number): void {
    netSampleAt = netLogAt = t;
    netSent = netLogSent = n.sentBytes;
    netReceived = netLogReceived = n.receivedBytes;
    netSnapshots = netLogSnapshots = n.snapshots;
    netPeerS = 0;
    netMsSum = 0;
    netSimSum = 0;
    netAiSum = 0;
    netMsFrames = 0;
  }
  function sampleNet(): void {
    const n = driver.net;
    if (n === null) return;
    const t = platform.now();
    const isHost = driver.director !== null;
    // A 1ª base só com a partida andando (o host mandou o 1º snapshot; o amigo já mostra um): a carga de cada lado e o
    // 1º snapshot completo não entram. Uma parada longa (a aba atrás) também recomeça a janela, senão a média do fps e
    // dos KB/s sairia diluída pelo tempo parado.
    if (netSampleAt < 0 || t - netSampleAt > NET_GAP_MS) {
      if (isHost ? n.snapshots > 0 : n.lagTicks >= 0) netBaseline(n, t);
      return;
    }
    const dtS = Math.max(0.001, (t - netSampleAt) / 1000);
    netClockS += dtS;
    // Host: bytes por amigo; os snapshots são do host (um por vez, para todos), sem dividir.
    const friends = isHost ? Math.max(1, n.peers) : 1;
    netPeerS += friends * dtS;
    panel.netUpKBps = (n.sentBytes - netSent) / 1024 / dtS / friends;
    panel.netDownKBps = (n.receivedBytes - netReceived) / 1024 / dtS / friends;
    panel.netSnapshotsPerS = (n.snapshots - netSnapshots) / dtS;
    panel.netPeers = n.peers;
    panel.netLagTicks = n.lagTicks;
    panel.netMispredicts = n.mispredicts;
    netSampleAt = t;
    netSent = n.sentBytes;
    netReceived = n.receivedBytes;
    netSnapshots = n.snapshots;
    if (t - netLogAt < NET_LOG_EVERY_S * 1000) return;
    // A cada 30 s: as médias da janela (o texto pode alocar).
    const spanS = (t - netLogAt) / 1000;
    const peerS = Math.max(0.001, netPeerS);
    const up = (n.sentBytes - netLogSent) / 1024 / peerS;
    const down = (n.receivedBytes - netLogReceived) / 1024 / peerS;
    const snaps = (n.snapshots - netLogSnapshots) / spanS;
    const frames = Math.max(1, netMsFrames);
    const ms = netMsSum / frames;
    const fps = netMsFrames / spanS;
    const clock = Math.round(netClockS);
    host.log(
      isHost
        ? `[rede] host t=${clock}s rede_ms=${ms.toFixed(3)} sobe_kbs=${up.toFixed(1)} desce_kbs=${down.toFixed(1)}` +
            ` amigos=${n.peers} snapshots_s=${snaps.toFixed(1)} sim_ms=${(netSimSum / frames).toFixed(2)}` +
            ` ia_ms=${(netAiSum / frames).toFixed(2)} fps=${fps.toFixed(1)}`
        : `[rede] amigo t=${clock}s desce_kbs=${down.toFixed(1)} sobe_kbs=${up.toFixed(1)} snapshots_s=${snaps.toFixed(1)}` +
            ` atraso_ticks=${n.lagTicks.toFixed(1)} predicao_errada=${n.mispredicts}/${n.reconciles}` +
            ` host_ausente_s=${driver.hostAbsentS.toFixed(1)} fps=${fps.toFixed(1)}`,
    );
    netLogAt = t;
    netLogSent = n.sentBytes;
    netLogReceived = n.receivedBytes;
    netLogSnapshots = n.snapshots;
    netPeerS = 0;
    netMsSum = 0;
    netSimSum = 0;
    netAiSum = 0;
    netMsFrames = 0;
  }
  let heapNowMb = -1;
  let memoryCheckS = 0;
  /**
   * M4 (fase 7a): no Switch, uma linha `[mem]` por minuto de partida no `runtime.log` (o heap de agora, o pico e o
   * teto), para provar o "heap estável" dos 20 min com 4 no Zombies (P8) com o jogo de verdade, não só no bench.
   */
  let memoryLogS = MEMORY_LOG_EVERY_S;
  let memoryLogMin = 0;
  /** M4 (fase 5b): os programas de shader no fim do aquecimento (a partida nasce logo depois dele) e os frames feitos. */
  const warmPrograms = renderer.stats.programs;
  let renderedFrames = 0;
  /** M4 (fase 7b): o heap (MB) no fim de cada minuto (o índice é o minuto); -1 = sem amostra. */
  const heapByMinute = new Float32Array(64).fill(-1);
  function sampleMemory(dt: number): void {
    if (driver.net !== null) {
      netMsSum += driver.lastNetMs;
      netSimSum += driver.lastSimMs;
      netAiSum += driver.lastAiMs;
      netMsFrames++;
    }
    heapCheckS -= dt;
    if (heapCheckS > 0) return;
    heapCheckS = 1;
    sampleNet();
    const m = platform.diagnostics.memoryUsage?.() ?? null;
    if (m) {
      heapNowMb = Math.round((m.usedHeapBytes / 1e6) * 10) / 10;
      heapMaxMb = Math.max(heapMaxMb, heapNowMb);
      heapLimitMb = m.heapLimitBytes > 0 ? Math.round((m.heapLimitBytes / 1e6) * 10) / 10 : -1;
    }
    memoryLogS -= 1;
    if (memoryLogS <= 0 && heapNowMb >= 0) {
      memoryLogS = MEMORY_LOG_EVERY_S;
      memoryLogMin++;
      // M4 (fase 7b): a amostra do minuto (a tendência do relatório do bench de 20 min).
      if (memoryLogMin < heapByMinute.length) heapByMinute[memoryLogMin] = heapNowMb;
      // Uma vez por minuto: o texto pode alocar.
      if (platform.id === 'switch') {
        host.log(
          `[mem] t=${memoryLogMin}min heap_mb=${heapNowMb} max_mb=${heapMaxMb}` +
            (heapLimitMb > 0 ? ` limite_mb=${heapLimitMb}` : ''),
        );
      }
    }
    memoryCheckS -= 1;
    if (memoryCheckS <= 0 && panel.visible) {
      memoryCheckS = 2;
      const mem = renderer.memory();
      panel.textureMb = Math.round((mem.textureBytes / 1e6) * 10) / 10;
      panel.meshMb = Math.round((mem.worldMeshBytes / 1e6) * 10) / 10;
    }
  }

  return {
    driver,
    debug: debugApi,
    get paused(): boolean {
      return paused;
    },
    get wantsMusic(): boolean {
      return resultShown;
    },
    get ownsMusic(): boolean {
      return zombieMusic?.owns ?? false;
    },
    get wantsPointerLock(): boolean {
      return (
        (humans > 0 || aquarium) &&
        !paused &&
        !resultShown &&
        !disposed &&
        device === 'keyboardMouse' &&
        platform.features.keyboardMouse
      );
    },
    get level(): BotLevel {
      return currentLevel;
    },
    pause: systemPause,
    trainingReport,
    nemesisBot,
    couchSeats,
    get weapon() {
      return arsenal?.weapon;
    },
    frame(dt, raw, menu, ui, list, rawFrameMs): SceneSignal {
      if (disposed) return 'none';
      frameMenu = menu;
      if (couch) checkLostPads(raw);
      const t0 = now();
      // F2 (borda de subida): painel de depuração.
      const f2 = F2_KEY >= 0 && raw.keys[F2_KEY] === 1;
      if (f2 && !f2Down) panel.visible = !panel.visible;
      f2Down = f2;
      lastPointerLocked = raw.pointerLocked;
      frameRaw = raw;
      // M13 (Q1b): o encaixe dos botões de toque e o USAR (antes do mapeador ler os dedos).
      hudDt = paused ? 0 : dt;
      if (device === 'touch') syncTouchFit(ui.width, ui.height);

      // --- entrada e sim ---
      let signal: SceneSignal = 'none';
      // M5: a sala acabou (o host saiu, fui expulso, a conexão caiu): de volta ao menu.
      // M13 (Q2, revisão): no resultado, o amigo volta na hora em que o host reabre a sala (a partida dele fecha).
      if (driver.closed && (!resultShown || request.online?.role === 'client')) signal = 'quit';
      checkHostAway();
      refreshNetWait();
      // Revisão: a linha do ping acompanha com a pausa aberta (refeita só quando o número de 10 em 10 ms muda).
      if (paused && pausePage === 'main' && request.online?.role === 'client') {
        const before = pingShown;
        pingLine();
        if (pingShown !== before) pauseMain();
      }
      if (humans > 0 || aquarium) {
        const last = menu.lastDevice;
        if (last !== null && !couch) useDevice(last, last === 'gamepad' ? Math.max(0, menu.lastGamepad) : padIndex);
        if (resultShown) {
          // M2 (fase 2e): o resultado é um menu (D-pad, mouse, toque); o jogador não anda por trás dele. M12 (fase 2): o
          // relógio dele (a trava e a contagem) e o B (voltar) leva o foco ao Sair.
          // M13 (Q4): a tela apertada no toque e na tela baixa; o portão do hover até o ponteiro andar.
          const tight = resultTight(ui.height, ui.options.minTarget ?? 0);
          if (tight !== resultTightNow) {
            resultTightNow = tight;
            rebuildResult();
          }
          stepResult(dt);
          const nav = resultMenu.update(menu, resultGate.filter(raw), ui);
          if (nav.back) resultMenu.focus('quit');
          const a = nav.activated;
          // M13 (Q2): o amigo online volta sozinho para a sala (o host não espera ele sair do resultado).
          if (onlineReturnLeft() === 0) signal = 'quit';
          else if (a === RESULT_ACTION.again) signal = 'again';
          else if (a === RESULT_ACTION.easier) signal = 'easier';
          else if (a === RESULT_ACTION.harder) signal = 'harder';
          else if (a === RESULT_ACTION.quit) signal = 'quit';
          else if (a === RESULT_ACTION.changeRules) signal = 'rules';
          // M13 (Q4): Outro modo e Calibrar mira (quem abre é o `game`).
          else if (a === RESULT_ACTION.otherMode) signal = 'modes';
          else if (a === RESULT_ACTION.calibrate) signal = 'calibrate';
          // M2 (fase 5e): Abrir Laboratório (no Tryhard) e Salvar na Oficina (o Nêmesis; quem salva é o `game`).
          else if (a === RESULT_ACTION.lab) signal = 'lab';
          else if (a === RESULT_ACTION.saveWorkshop && resultData !== null && !resultData.nemesisSaved) {
            signal = 'nemesis';
            resultData = { ...resultData, nemesisSaved: true };
            resultBuilt.fill(-1);
            rebuildResult();
          } else if (a === RESULT_ACTION.savePreset && resultData !== null && !resultData.presetSaved) {
            // M2 (fase 4e): quem salva é o `game` (o save é dele); aqui o botão vira "Preset salvo".
            signal = 'save';
            resultData = { ...resultData, presetSaved: true };
            resultBuilt.fill(-1);
            rebuildResult();
            // M13 (Q4): o "Preset salvo" fica desligado; o foco vai para o vizinho da mesma fileira (antes caía no
            // De novo, lá em cima).
            resultMenu.focus('changeRules');
          } else if (a === RESULT_ACTION.savePreset && zombiesData !== null && !zombiesData.presetSaved) {
            // M3 (fase 6a): o mesmo no resultado do Bobo Zombies.
            signal = 'save';
            zombiesData = { ...zombiesData, presetSaved: true };
            resultMenu.setRoot(zombiesResultScreen.build(zombiesData));
          }
        } else if (!paused && humans === 0) {
          // M7 (fase 9): o Aquário assistindo.
          aquariumInput(raw, dt);
        } else if (!paused) {
          // M13 (Q1b, revisão): o Treino pediu a mesma arma de novo: o 0 já passou pela sim; agora o pedido (a borda).
          if (trainingRepick > 0 && sim.view().tick > trainingRepickTick) {
            player.requestWeapon(weaponSlotOf(trainingRepick - 1), trainingRepick);
            trainingRepick = 0;
          }
          const yaw0 = player.yaw;
          const pitch0 = player.pitch;
          // M7 (fase 9): a assistência mira do bobo do P1 (no Aquário, o bot assumido; no online, o da sala). M9 (fase
          // 5, revisão): não com a ferramenta do dono (o ADS que cancela não puxa a mira para um inimigo).
          const noAssist = frozen || ownerHolds();
          // M12 (fase 6): a fricção da assistência vezes o ADS pelo zoom (que segue o quanto o ADS entrou).
          const scale = (noAssist ? 1 : aimAssistBefore(player, me)) * adsAimScale(player, me);
          syncUsableSlots(player, me);
          player.update(raw, frozen ? 0 : dt, scale);
          if (!noAssist) aimAssistAfter(dt, player.yaw !== yaw0 || player.pitch !== pitch0);
          if (!ghostDone && device === 'touch' && !frozen) {
            ghostT += dt;
            if (player.moveX !== 0 || player.moveY !== 0) ghostMoved += dt;
            if (player.yaw !== yaw0 || player.pitch !== pitch0) ghostLooked = true;
            const learned = ghostMoved >= GHOST.moveS && ghostLooked;
            if (learned || ghostT >= GHOST.maxS) {
              ghostDone = true;
              host.log(`[partida] fantasma dos dedos: ${learned ? 'aprendeu' : 'tempo'}`);
            }
          }
          ghostAlpha =
            !ghostDone && device === 'touch'
              ? Math.min(1, ghostT / GHOST.fadeS)
              : Math.max(0, ghostAlpha - dt / GHOST.fadeS);
          // M9 (fase 5): com uma ferramenta do dono armada, o tiro aplica e a mira cancela.
          if (!frozen) ownerInput();
          // M14 (E): morto, com o seletor na tela, o direcional do controle escolhe a arma (não troca a câmera nem o ombro).
          const dpadFree = !picks.busy(seatNum[0] ?? 0, device);
          if (player.wasPressed('camera') && thirdAllowed && dpadFree)
            saveVideo({ view: thirdPerson ? 'first' : 'third' });
          if (player.wasPressed('shoulder') && thirdPerson && dpadFree)
            saveVideo({ shoulder: shoulderSide > 0 ? 'left' : 'right' });
          // M2 (fase 5f): a calibração anda com a mira (a pedida pelos Ajustes começa no fim da contagem).
          if (calibrationPending && sim.view().match.phase === 'playing') {
            calibrationPending = false;
            startCalibration();
          }
          if (calibration !== null && !frozen) {
            if (stepCalibration(calibration, player.yaw, player.pitch, player.wasPressed('fire'), dt))
              finishCalibration();
          }
          if (couch) checkMidJoin(raw, dt);
          checkBattery(dt);
          const pauser = updateExtras(raw, dt, frozen, false);
          if (pauser > 0) pause(pauser);
          else if (player.wasPressed('pause')) pause();
          if (aquarium) checkPilotOut(dt);
        } else {
          // Pausado: a sim não anda e a mira não gira (o mapeador lê só os botões).
          const yaw = player.yaw;
          const pitch = player.pitch;
          player.update(raw, 0);
          player.setAngles(yaw, pitch);
          const extraPause = updateExtras(raw, 0, false, true);
          // Capturando um botão (e esperando soltar tudo depois): nem a pausa nem o menu andam.
          if (capture.active) finishCapture(capture.update(raw));
          // M12 (fase 3): numa página da pausa (Ajustes, Dificuldade…), o Esc (pausa e voltar ao mesmo tempo) volta um
          // nível pelo menu, em vez de fechar tudo; o + continua fechando.
          else if ((player.wasPressed('pause') && (pausePage === 'main' || !menu.pressed('back'))) || extraPause > 0)
            resume();
          else if (pausePage !== 'players' || !playersInput(raw)) {
            // M9 (fase 5, revisão): no online a sim anda com a pausa aberta: a resposta do dono refaz a página (um
            // modificador recusado apaga, a reserva muda).
            if (ownerTools !== null && ownerTools.takeChanged() && pausePage === 'owner') ownerPage();
            signal = pauseAction(pauseMenu.update(menu, raw, ui), raw);
          }
        }
      } else if (wardrobe) {
        signal = wardrobe.frame(dt, menu, raw, ui);
      } else if (arsenal !== null) {
        signal = arsenal.frame(dt, menu, raw, ui);
      } else if (menu.pressed('back')) {
        // Bench: B (Switch) ou Esc interrompe; o relatório sai com o que foi medido.
        if (benchState && benchState.phase !== 'done') finishBench(true);
        signal = 'quit';
      }
      // M12 (fase 5): na pré-rodada da cortina a cena desenha sem dar passo na sim.
      const preroll = curtain.prerolling;
      const running = (!paused || driver.online) && !frozen && !preroll;
      trace('entrada');
      if (running) {
        // M7 (fase 9): o Aquário acelera a sim (o resto da cena anda no relógio do render). M9 (fase 5): a câmera lenta
        // do dono (só offline) desacelera do mesmo jeito.
        // M12 (fase 2, AM9): o fim da partida em câmera lenta (~0,35× por 0,8 s), pelo mesmo caminho; só offline.
        const endSlow = hf.endSlowFactor(matchFeel, !driver.online && !aquarium && humans > 0 && !benchState);
        lastTicks = driver.update(
          printFreeze.active
            ? printFreeze.frameSeconds(sim.tick, dt, sim.hz)
            : (aquarium && pilot < 0 ? dt * aqSpeed : dt) * (ownerTools?.slow ?? 1) * endSlow,
        );
        // M13 (frente B): chegou no tick do print, congela.
        if (printFreeze.settle(sim.tick)) frozen = true;
        feelTicks += lastTicks;
        trace('sim e IA');
        timeS += dt;
        ownerTools?.update(dt);
        // M7 (fase 9, revisão): acelerado, o frame faz mais ticks: a sonda da qualidade não conta. M9 (fase 5, revisão):
        // na câmera lenta do dono, menos ticks por frame: também não.
        if (!(aquarium && pilot < 0 && aqSpeed > 1) && (ownerTools?.slow ?? 1) >= 1 && endSlow >= 1) probeQuality(dt);
        decay(dt);
        if (!resultShown && endedAt < 0) updateTips(dt);
        if (overrideRoute) routeTime += dt;
        if (benchState) benchState.t += dt;
      }
      // Clipe do gancho dos prints: um passo por frame desenhado, com `dtS` fixo no relógio do render (a cena fica
      // congelada; o passo 0 é o boneco novo, que o rig posa sem dt).
      if (clipRun !== null && !clipRun.done) {
        if (clipRun.steps > 0) clipClock += clipRun.dtS;
        // O mesmo yaw que o `fillActors` dá ao boneco (com o giro da câmera da fila), senão ele anda de lado.
        clipRun.advance(
          mannequins[clipMannequin]!.yaw + mqTurn[clipMannequin]! + (mqLine[clipMannequin]! >= 0 ? lineTurn : 0),
        );
        changed();
      }
      env.timeS = timeS + clipClock;
      sampleMemory(dt);

      // --- render ---
      const alpha = running ? driver.alpha : paused ? 1 : driver.alpha;
      // Bissecção do bench: `actors=0` tira bobos, manequins e sombras; `fx=0` descarta os VFX do frame.
      if (bench && !bench.actors) actors.count = 0;
      else fillActors(alpha, running ? dt : 0);
      renderer.setActors(actors);
      if (bench && !bench.actors) projectiles.count = 0;
      else fillProjectiles(alpha, running);
      renderer.setProjectiles(projectiles);
      renderer.setEnvironment(env);
      // M7 (fase 8): a parede da zona do Royale (o render só reescreve quando o círculo muda).
      const zoneView = sim.view().royale;
      if (zoneView !== null) {
        const zc = zoneView.circle;
        renderer.setZone(zc[CIRCLE.cx]!, zc[CIRCLE.cz]!, zc[CIRCLE.r]!);
      }
      trace('atores', actors.count);
      if (fx.count > 0) {
        if (!bench || bench.fx) renderer.submitFx(fx);
        resetFxQueue(fx);
      }
      const lay = syncLayout(ui);
      updateDeaths(running ? dt : 0, raw);
      updateBuys(raw);
      updateOrders(raw, dt);
      for (let s = 0; s < slots.length; s++) updateView(s, running ? dt : 0, alpha, lay);
      // M12 (fase 2, playtest): a arma na mão não aparece atrás do resultado.
      if (resultShown) for (let s = 0; s < slots.length; s++) slots[s]!.desc.viewmodel.visible = false;
      hideBodiesAroundCameras();
      // M2 (fase 7b): cada vista ouve da própria câmera; passos, coração e contagem andam com a partida.
      matchSound.setListenerCount(slots.length);
      for (let s = 0; s < slots.length; s++) {
        const c = slots[s]!.desc.camera;
        matchSound.setListener(s, c.x, c.y, c.z, c.yaw);
      }
      if (running) matchSound.frame(sim.view(), dt, timeS);
      if (zombieMusic !== null) {
        const zv = sim.view();
        musicLocals.length = 0;
        for (let p = 0; p < humans; p++) musicLocals.push(entityIndex(sim.controllerEntity(aquarium ? me : p)));
        zombieMusic.frame(zv, running ? dt : 0, {
          live: zv.match.phase !== 'ended',
          result: resultShown,
          musicInMatch: host.settings.current.audio.musicInMatch,
          locals: musicLocals,
          hordeTeam: hordeArmed ? 1 : -1,
        });
      }
      trace('vfx e câmeras');
      const fonts = host.fonts;
      const tUi0 = now();
      touchUseWanted = false;
      seatUseReady.fill(0);
      for (let s = 0; s < slots.length; s++) fillHud(s, fonts, lay, ui, lastPointerLocked, alpha);
      let uiMs = now() - tUi0;
      const tr0 = now();
      if (fontSpecimen) {
        renderer.renderViews(NO_VIEWS);
      } else {
        renderer.renderViews(descs);
      }
      const renderMs = now() - tr0;
      trace('render', renderer.stats.drawCalls, renderer.stats.programs);
      // M4 (fase 5b): programa compilado depois do aquecimento é travada no 1º uso (o Switch não compila em paralelo).
      if (renderedFrames < PROGRAM_CHECK_FRAMES && ++renderedFrames === PROGRAM_CHECK_FRAMES) {
        const after = renderer.stats.programs;
        host.log(
          `[partida] programas: ${warmPrograms} no aquecimento, ${after} em ${PROGRAM_CHECK_FRAMES} frames` +
            (after > warmPrograms ? ' (compilou depois do aquecimento)' : ''),
        );
      }
      const tUi1 = now();
      if (fontSpecimen) {
        pushRect(list, 0, 0, ui.width, ui.height, COLORS.bunker);
        drawFontSpecimen(list, fonts, ui.width, ui.height);
      } else {
        if (hudVisible && !resultShown && !(overrideCamera || overrideRoute)) {
          // M9 (fase 5b, revisão): a câmera livre e a de cima do Aquário vão sem HUD: a plaquinha dos congelados vai
          // na lista da tela, antes do resto (as vistas com HUD desenham a delas no `fillHud`).
          if (aquarium && pilot < 0 && (aqCam === AQUARIUM_CAMERA.free || aqCam === AQUARIUM_CAMERA.top)) {
            drawFrozen(list, fonts, 0, lay.rects[0]!, ui.options.minTextPx ?? 0, alpha);
          }
          const sharedArea = lay.shared;
          if (training) {
            sharedHud.teamCount = 0;
            if (calibration !== null) sharedHud.trainingLine = calibrationLines[calibration.index] ?? '';
            else refreshTrainingLine();
          } else if (zombiesMode) {
            sharedHud.teamCount = 0;
            refreshZombieLine();
          } else if (royaleMode) {
            sharedHud.teamCount = 0;
          } else if (!ffa && !juggernaut && request.kind === 'play') {
            // M9 (fase 3): o Sandbox mostra os seus 3 ou 4 times.
            const teams = sandboxMode ? Math.min(recipe.teams.length, sharedHud.teamScores.length) : 2;
            sharedHud.teamCount = teams;
            const score = sim.view().match.teamScore;
            for (let i = 0; i < teams; i++) sharedHud.teamScores[i] = score[i]!;
          } else {
            sharedHud.teamCount = 0;
          }
          const mv = sim.view().match;
          // M2 (fase 2d): o relógio da partida (na morte súbita, os 60 s dela) e o aviso de morte súbita.
          sharedHud.timeLeftS = request.kind === 'play' && !training && mv.ticksLeft >= 0 ? mv.ticksLeft / sim.hz : -1;
          // M7 (fase 0): nas rodadas, a linha da rodada (com o relógio dela) no lugar do relógio da partida.
          if (sim.view().rounds !== null) {
            if (strikeMode) refreshStrikeLine();
            else {
              sharedHud.timeLeftS = -1;
              refreshRoundLine();
            }
          }
          // M7 (fase 8): no Royale, os vivos e a zona.
          if (royaleMode && sim.view().royale !== null) refreshRoyaleLine();
          sharedHud.suddenDeath = mv.phase === 'suddenDeath';
          // M6 (fase 1): os pontos do Domination embaixo do placar.
          const cpv = sim.view().controlPoints;
          sharedHud.points = cpv === null ? 0 : Math.min(cpv.count, MAX_CONTROL_POINTS);
          for (let i = 0; i < sharedHud.points; i++) {
            sharedHud.pointOwner[i] = cpv!.owner[i]!;
            sharedHud.pointProgress[i] = cpv!.progress[i]!;
          }
          // M6 (fase 4): os modificadores ligados (ou o aviso da Roleta) embaixo do placar.
          const chv = sim.view().chaos;
          if (chv !== null) refreshModsLine(chv.masks);
          // M13 (Q1a): o nível do Gun Game e a posição no Todos contra todos, embaixo do relógio.
          refreshModeLine();
          sharedHud.spareMap = viewCount === 3 && sharedArea.mode === 'spare';
          // M13 (Q4): de onde o alto contraste vale nesta lista (o placar do alto, o feed, a contagem e o Tab).
          const hudFrom = list.count;
          if (
            !(paused && pausePage === 'trainingWeapon') &&
            !(gg !== null && viewCount === 1 && mv.phase === 'warmup' && mv.countdownTicks > 0) &&
            (viewCount === 3 ||
              sharedHud.teamCount > 0 ||
              sharedHud.timeLeftS >= 0 ||
              training ||
              zombiesMode ||
              sharedHud.trainingLine !== '' ||
              sharedHud.modsLine !== '')
          ) {
            // M12 (fase 2): o traço do seu time e a batida do placar que mudou.
            sharedHud.ownTeam = ownTeamOfLocals();
            hf.feelScores(matchFeel, sharedHud.teamScores, sharedHud.teamCount, sharedHud.teamBeat, reduceFx());
            drawHudShared(list, fonts, sharedHud, sharedArea, sharedBounds);
          } else sharedBounds.fill(0);
          if (sharedHud.spareMap) drawSpareMinimap(list, sharedArea);
          const hs = Math.min(ui.width / 640, ui.height / 360);
          const minText = ui.options.minTextPx ?? 0;
          // M12 (fase 2): o kill feed (com o lugar dele em cada layout), a contagem, o "VALENDO!" e o aviso central.
          const countShown = drawMatchOverlay(list, fonts, ui.width, ui.height, hs, minText, lay, mv);
          // M13 (Q2): "P3 entrando…" enquanto alguém segura A num controle livre; o sinal fraco do amigo online.
          if (couch && !paused && !resultShown && extras.length < 3) {
            const hold = joinHoldProgress(joinHold);
            if (hold > 0)
              drawJoinHold(list, fonts?.hud ?? null, freeSeatNumber(seatNum), hold, ui.width, ui.height, minText);
          }
          if (!paused && pingMs() > WEAK_PING_MS) drawWeakSignal(list, fonts?.hud ?? null, lay.views[0]!);
          let wantsScoreboard = (humans > 0 && player.isDown('scoreboard')) || (aquarium && pilot < 0 && aqList);
          for (let k = 0; k < extras.length; k++) if (extras[k]!.isDown('scoreboard')) wantsScoreboard = true;
          // M13 (Q1b): no toque, tocar na plaquinha do placar do alto abre e fecha a tabela.
          // Revisão: fecha quando o P1 morre (a tabela ficava por cima do seletor da tela de morte).
          const p1 = humans > 0 ? entityIndex(sim.controllerEntity(me)) : -1;
          const p1Dead = p1 < 0 || p1 >= sim.view().count || (sim.view().flags[p1]! & ENTITY_FLAG.dead) !== 0;
          // (sem a plaquinha, a contagem do Gun Game, não há onde tocar: o canto da tela abria a tabela)
          if (humans > 0 && device === 'touch' && !paused && !p1Dead && sharedBounds[2]! > 0) {
            const b = sharedBounds;
            const minPx = 44 * platform.graphics.pixelRatio;
            if (stepTapToggle(touchBoard, raw.touches, b[0]!, b[1]!, b[2]!, b[3]!, minPx)) wantsScoreboard = true;
          } else closeTapToggle(touchBoard);
          // M13 (Q1b): o aberto pelo toque vai por cima dos botões de toque (embaixo do `touchOverlay`).
          const boardFloor = sharedArea.mode === 'top' ? Math.max(sharedBounds[4]!, strip.base) : 0;
          boardOpen = !paused && (wantsScoreboard || touchBoard.open);
          if (!paused && wantsScoreboard && !touchBoard.open) {
            fillScoreboard(sim.view());
            // M13 (Q1a): abaixo de tudo o que a HUD compartilhada pôs no alto (a linha do Royale ficava atrás do título).
            drawScoreboard(list, fonts, scoreboard, ui.width, ui.height, minText, boardFloor);
          }
          if (host.settings.current.accessibility.highContrast === true) applyHudContrast(list, hudFrom);
          // M7 (fase 9): a faixa do Aquário (o estado e os botões).
          if (aquarium && pilot < 0 && !paused) {
            refreshAquariumTexts();
            drawAquariumBar(list, fonts?.hud ?? null, aqStatus, aqHint, ui.width, ui.height, hs, minText);
          }
          // M9 (fase 5): a ferramenta do dono armada e as respostas, na vista do P1 (na câmera livre e na de cima do
          // Aquário, sem HUD, com uma cruz no meio).
          if (ownerTools !== null && !paused) {
            const r0 = lay.rects[0]!;
            const noHud = aquarium && pilot < 0 && (aqCam === AQUARIUM_CAMERA.free || aqCam === AQUARIUM_CAMERA.top);
            const font = fonts?.hud ?? null;
            // Revisão: assistindo, acima da faixa do Aquário.
            const limit = aquarium && pilot < 0 ? aquariumBarTop(aqHint, ui.height, hs, minText) : Infinity;
            ownerTools.draw(list, font, r0.x, r0.y, r0.width, r0.height, minText, ownerHintText(), noHud, limit);
          }
          // M14 (T): no fim do Gun Game, sem os botões: cobriam o fim do "FULANO FECHOU A ESCADA!".
          const ggOver = gg !== null && matchFeel.endAge >= 0;
          if ((humans > 0 || aquarium) && device === 'touch' && !paused && !ggOver) {
            const tf = touchFrame;
            tf.width = ui.width;
            tf.height = ui.height;
            tf.pixelRatio = platform.graphics.pixelRatio;
            tf.minTextPx = ui.options.minTextPx ?? 0;
            touchOverlay.draw(list, fonts, tf, player);
            // M12 (fase 2, playtest): sem o fantasma dos dedos por cima da contagem (o "3" cortava o "ARRASTE PARA MIRAR").
            if (ghostAlpha > 0 && !countShown) {
              const left = host.settings.current.controls.touch.leftHanded;
              touchOverlay.drawGhost(list, fonts, tf, left, ghostAlpha, timeS);
            }
          }
          if (!paused && touchBoard.open) {
            const n0 = list.count;
            fillScoreboard(sim.view());
            drawScoreboard(list, fonts, scoreboard, ui.width, ui.height, minText, boardFloor);
            if (host.settings.current.accessibility.highContrast === true) applyHudContrast(list, n0);
          }
        }
        drawBenchStatus(list, fonts, ui);
        if (wardrobe) wardrobe.draw(list, ui);
        arsenal?.draw(list, ui);
        if (paused) {
          const from = list.count;
          pauseMenu.draw(list, ui);
          pauseEntry.apply(list, from, pausePage, dt * 1000, reduceFx(), ui.scale);
        } else pauseEntry.clear();
        // M2 (fase 2e): o resultado entra 2,5 s depois do fim (dá para ver o último abate).
        if (!resultShown && endedAt >= 0 && (humans > 0 || aquarium) && timeS - endedAt >= RESULT_DELAY_S)
          showResult(true);
        // M7 (fase 8, revisão): no Royale (fora do online), com todo humano local fora, o resultado sai depois da câmera
        // de morte, sem esperar os bots acabarem (a partida segue por trás, como depois do fim). M13 (Q1a): só no Pular;
        // até lá, assiste quem o tirou (`royaleWatchTarget`).
        if (!resultShown && endedAt < 0 && royaleMode && !request.online && humans > 0 && !benchState && !aquarium) {
          if (!royaleLocalsOut()) royaleOutAt = -1;
          else if (royaleOutAt < 0) {
            royaleOutAt = timeS;
            // M13 (Q1a, revisão): a partida já vai para as estatísticas (sair pela pausa assistindo não a perde).
            recordMatchOnce();
          } else if (timeS - royaleOutAt >= ROYALE_RESULT_DELAY_S && royaleResultAsked()) showResult(true);
        }
        if (resultShown) {
          // M12 (fase 2): as linhas entram em cascata (40 ms cada; instantâneo com Reduzir efeitos).
          const n0 = list.count;
          resultMenu.draw(list, ui);
          cascadeResult(list, n0, resultMenu.layout, Math.max(0, resultAge) * 1000, ui.scale, reduceFx());
        }
        if (panel.visible) {
          fillPanel();
          drawDebugPanel(list, fonts, panel, ui.width, ui.height);
        }
      }
      // M12 (fase 5): a cortina da entrada (preta na pré-rodada, sai em 0,3 s; `curtain.ts`), por cima de tudo.
      const curtainAlpha = curtain.frame(dt, reducedFx);
      if (curtainAlpha > 0) pushRect(list, 0, 0, ui.width, ui.height, Math.round(curtainAlpha * 255) & 0xff);
      renderer.drawUi(list);
      uiMs += now() - tUi1;
      trace('ui');

      // --- medições do frame ---
      const cpuMs = now() - t0;
      const frameMs = rawFrameMs ?? dt * 1000;
      if (frameMs > 0) f2Frames.push(frameMs);
      panel.cpuMs = cpuMs;
      panel.renderMs = renderMs;
      panel.uiMs = uiMs;
      if (running || preroll) benchStartSample(frameMs, cpuMs, preroll);
      if (running) benchSample(frameMs, cpuMs, renderMs, uiMs);
      traceTimes(cpuMs, frameMs);

      // --- prints: frames estáveis desde a última mudança ---
      framesDrawn++;
      stableFrames++;
      const clipBusy = clipPending();
      for (let i = waiters.length - 1; i >= 0; i--) {
        const w = waiters[i]!;
        if (framesDrawn >= w.target && stableFrames >= 1 && !clipBusy && curtain.done) {
          waiters.splice(i, 1);
          w.resolve();
        }
      }
      return signal;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      // M13 (Q4): a partida abandonada (o Sair da pausa, o Mudar regras) também conta no tempo de jogo.
      if (!matchRecorded && request.kind === 'play' && humans > 0 && !benchState && !aquarium && timeS >= 1) {
        host.stats.playTime?.(Math.round(timeS));
      }
      platform.lifecycle.setInMatch(false);
      for (const w of waiters) w.resolve();
      waiters.length = 0;
      printFreeze.cancel();
      picks.memory?.flush();
      driver.dispose();
      matchSound.dispose();
      zombieMusic?.dispose();
      actors.count = 0;
      renderer.setActors(actors);
      renderer.setProjectiles(null);
      // Bonecos (#56): o render solta gabaritos e tabela; o cache de skins solta o pintor (regra 21).
      renderer.setFigures(null, null);
      figures.dispose();
      clipRun = null;
    },
  };
}

const NO_VIEWS: readonly ViewDesc[] = [];
