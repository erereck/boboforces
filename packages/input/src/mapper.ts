import { clamp, degToRad, pitchToI16, wrapAngle, yawToU16 } from '@boboforces/shared';
import {
  BUTTON,
  FRAME_BUTTONS,
  GAME_ACTION_INDEX,
  GAME_ACTIONS,
  MENU_ACTION_INDEX,
  MENU_ACTIONS,
  LOOK_DIRECTIONS,
  MELEE_SLOT,
  MOVE_DIRECTIONS,
  WEAPON_SLOT_COUNT,
  type GameAction,
  type MenuAction,
  FRAME_HUMAN,
} from './actions.ts';
import {
  samePhysicalSource,
  TOUCH_CONTROLS,
  type BindingSource,
  type DeviceBinding,
  type TouchControlId,
} from './bindings.ts';
import { quantizeAxis, type InputFrame } from './frame.ts';
import { isContextualUse, type ControlProfile } from './profiles.ts';
import { GAMEPAD_AXES, GAMEPAD_BUTTONS, MAX_TOUCHES, PAD_AXIS, type RawGamepad, type RawInputState } from './raw.ts';
import { createSprintAssist, resetSprintAssist, SPRINT_KEEP, stepDoubleTap, stepSprintKeep } from './sprint-assist.ts';
import { edgeAcceleration, shapeStick } from './stick.ts';
import {
  hitTouchButton,
  inJoystickHalf,
  inTouchEdgeMargin,
  placeTouchButton,
  touchControlIndex,
  type TouchButtonRect,
} from './touch.ts';

/** Pitch máximo da mira (89°): evita a câmera virar no polo; cabe com folga no i16 do InputFrame. */
export const MAX_PITCH = degToRad(89);

/** Auto-repetição das direções no menu: espera inicial e intervalo, em segundos. */
export const MENU_REPEAT_DELAY_S = 0.4;
export const MENU_REPEAT_INTERVAL_S = 0.1;

/** M14: quantos quadros da sim cada pedido de arma fica no `InputFrame.primary` antes de dar a vez ao próximo (0,2 s). */
export const PRIMARY_HOLD_FRAMES = 12;
/** M14: os slots que aceitam pedido de arma: a primária (0), a secundária (1) e o corpo a corpo (2). */
export const WEAPON_REQUEST_SLOTS = 3;
/** M14: daqui para cima o `primary` não é uma arma: são as compras do BoboStrike (`STRIKE_BUY_BASE` da sim). */
export const PRIMARY_DIRECT_BASE = 200;

/** Estado do joystick de toque, para a UI desenhar (px reais da superfície). */
export interface TouchJoystickState {
  readonly active: boolean;
  readonly baseX: number;
  readonly baseY: number;
  readonly knobX: number;
  readonly knobY: number;
}

/**
 * Mapeador de UM slot local: lê o estado bruto, aplica o perfil e produz ações e InputFrames.
 * Não importa `sim` (input fica abaixo da sim no grafo): a assistência de mira entra como `aimScale` e o `game`
 * calcula os alvos.
 *
 * Determinístico: a mesma sequência de `(raw, dt)` produz os mesmos frames (sem relógio, sem acaso). Sem alocação em
 * `update`/`writeFrame`: o perfil é compilado em typed arrays no `setProfile`.
 */
export interface InputMapper {
  readonly device: DeviceBinding;
  readonly profile: ControlProfile;
  /** Mira atual em radianos (yaw em [-π, π), pitch em ±`MAX_PITCH`), aplicada na câmera em TODO frame de render. */
  readonly yaw: number;
  readonly pitch: number;
  /** Movimento atual em [-1, 1] (módulo ≤ 1), antes da quantização. */
  readonly moveX: number;
  readonly moveY: number;
  /** Slot de arma desejado (0..`WEAPON_SLOT_COUNT`-1). */
  readonly weapon: number;
  /** M2: primária do próximo spawn (código + 1; 0 = manter). */
  readonly primary: number;
  /** Houve qualquer input deste dispositivo no último `update` (tela "aperte A", troca de glifos). */
  readonly active: boolean;
  /** O dispositivo está presente (controle desconectado = `false`; teclado e toque sempre `true`). */
  readonly connected: boolean;
  /** Joystick de toque (só no dispositivo `touch`). */
  readonly touchJoystick: TouchJoystickState;
  /**
   * Lê o estado bruto (1x por frame de render) e integra a mira. `aimScale` multiplica a sensibilidade: a
   * desaceleração da assistência de mira e, desde o M12 (fase 6), o ADS pelo zoom (`adsLookScale`, com o
   * `adsSensitivityMul` do perfil), que o `game` calcula pelo quanto o ADS já entrou.
   */
  update(raw: Readonly<RawInputState>, dtSeconds: number, aimScale?: number): void;
  /** A ação de jogo está segurada agora (com alternância, o estado alternado). */
  isDown(action: GameAction): boolean;
  /** A ação de jogo foi apertada neste frame (borda de descida). */
  wasPressed(action: GameAction): boolean;
  /** A ação de menu disparou neste frame (borda, com auto-repetição nas direções). */
  menuPressed(action: MenuAction): boolean;
  /**
   * Algum dedo segura este controle de toque, ou a ação dele está alternada (o ADS que alterna fica aceso; M12, fase
   * 6): para a UI acender o botão.
   */
  isTouchControlDown(control: TouchControlId): boolean;
  /**
   * Preenche o InputFrame do próximo tick (botões, movimento quantizado, ângulos absolutos, arma desejada). Um botão
   * apertado e solto entre dois ticks ainda aparece no frame seguinte (cliques rápidos não se perdem).
   */
  writeFrame(out: InputFrame, seq: number): void;
  /** Força a mira (spawn, teleporte, "destravar"). */
  setAngles(yaw: number, pitch: number): void;
  /** Sincroniza a arma desejada com a sim (troca automática, respawn): sem isso o próximo aperto não mudaria nada. */
  setWeapon(slot: number): void;
  /**
   * RF (o Royale de faca): os slots com arma (1 bit por slot; todos por padrão). A próxima e a anterior arma pulam os
   * vazios (de faca, o "próxima" não gasta apertos na pistola e na primária que não tem); sem nenhum outro, fica.
   */
  setUsableSlots(mask: number): void;
  /**
   * M2: primária do próximo spawn (código da arma + 1); o menu radial da tela de morte chama. M14: é o pedido do slot
   * da primária (`requestWeapon(0, …)`). Só o 0 (manter: esquece todos os pedidos) e as compras do BoboStrike
   * (`PRIMARY_DIRECT_BASE` para cima) valem na hora e ficam no `InputFrame.primary` até mudar.
   */
  setPrimary(codePlusOne: number): void;
  /**
   * M14 (A0): pede a arma (código + 1) do slot `slot` (0 a 2) para o próximo renascer. Há UM pedido por slot: o novo
   * do mesmo slot substitui o velho, e os dos outros slots ficam. O `InputFrame.primary` leva um por vez, cada um por
   * `PRIMARY_HOLD_FRAMES` quadros. Com o `confirmWeapons`, eles se repetem até a sim mostrar a escolha; sem ele, cada um
   * sai uma vez e o último fica no quadro.
   */
  requestWeapon(slot: number, codePlusOne: number): void;
  /** M14: o último pedido do slot (código + 1; 0 = nenhum desde o `setPrimary(0)`), confirmado ou não. */
  requestedWeapon(slot: number): number;
  /**
   * M14: as escolhas que a sim (no online, o host) já tem (`SimView.primaryChoice`, `secondaryChoice` e `meleeChoice`):
   * o pedido igual a ela para de ir no quadro, e o diferente vai (de novo, se preciso: um soluço da rede come quadros).
   * Uma vez por quadro de render. NÃO chamar onde o pedido age na borda (o Treino troca a arma da mão e o BoboStrike
   * compra): lá, repetir seria trocar de novo.
   */
  confirmWeapons(primary: number, secondary: number, melee: number): void;
  setProfile(profile: ControlProfile): void;
  /** Troca o dispositivo do slot (reconexão do controle em outro índice). Zera toques, alternâncias e travas. */
  setDevice(device: DeviceBinding): void;
  /**
   * M9 (fase 5, revisão): solta a ação agora (com alternância, desliga o alternado; e o que estava guardado para o
   * próximo quadro sai). As Ferramentas do Dono usam no ADS: armar e cancelar não deixam o bobo mirando.
   */
  release(action: GameAction): void;
  /**
   * M13 (C1): o papel do aperto da fonte do usar que divide o botão com a recarga (`isContextualUse`: o botão da
   * esquerda do controle), que o `game` decide pela HUD (`USE_READY`): `none` (nada para usar perto) recarrega no
   * aperto e usa segurando, como sempre; `tap` (há o que usar e recarregar não faria nada) é o usar já no aperto, sem
   * recarga; `hold` (há o que usar e a recarga faria algo) não recarrega no aperto: soltar antes de `holdS` recarrega,
   * passar dele usa. Nunca as duas no mesmo aperto perto de algo. Lido na descida: o que muda com o botão segurado não
   * troca o papel dele.
   */
  setUseReady(mode: UseReadyMode): void;
  /**
   * M13 (C1): o que está apertado agora não vale até ser solto (sem borda nem segurado; o que está guardado para o
   * próximo quadro sai). A volta da pausa: o confirmar do "Continuar" não pula, o voltar não agacha, o ombro das abas
   * não joga granada. As alternâncias ligadas (correr, mirar) ficam; a corrida dos dois toques e a janela deles, não.
   */
  holdUntilReleased(): void;
}

/** M13 (C1): o papel do botão dividido entre o usar e a recarga (`InputMapper.setUseReady`). */
export const USE_READY = { none: 0, tap: 1, hold: 2 } as const;
export type UseReadyMode = (typeof USE_READY)[keyof typeof USE_READY];

// Fonte compilada: tipo de dispositivo.
const SRC_KEY = 0;
const SRC_MOUSE = 1;
const SRC_WHEEL = 2;
const SRC_PAD_BUTTON = 3;
const SRC_PAD_AXIS = 4;
const SRC_TOUCH = 5;
// Alvo compilado.
const TGT_GAME = 0;
const TGT_MENU = 1;
const TGT_MOVE = 2;
const TGT_LOOK = 3;
// Papel de um dedo.
const ROLE_NONE = 0;
const ROLE_IGNORED = 1;
const ROLE_JOYSTICK = 2;
const ROLE_LOOK = 3;
const ROLE_BUTTON = 4;
/**
 * M13 (Q1b, revisão): o dedo num botão com confirmação (TouchButtonDef.confirmS, o USAR): ainda não vale. Fica no raio
 * até confirmS (vira botão), ou solta antes dentro dele (um aperto de 1 quadro); se sai do raio antes, vira mira.
 */
const ROLE_PENDING = 5;

/** M13 (Q1b, revisão): rascunho do botão do dedo pendente. */
const pendingRect: TouchButtonRect = { control: 'use', x: 0, y: 0, radius: 0 };

const GAME_COUNT = GAME_ACTIONS.length;
const MENU_COUNT = MENU_ACTIONS.length;
const MOVE_COUNT = MOVE_DIRECTIONS.length;
const MOVE_FORWARD = 0;
const MOVE_BACK = 1;
const MOVE_LEFT = 2;
const MOVE_RIGHT = 3;
const LOOK_COUNT = LOOK_DIRECTIONS.length;
const LOOK_LEFT = 0;
const LOOK_RIGHT = 1;
const LOOK_UP = 2;
const LOOK_DOWN = 3;
/** Mira por teclas: começa em 35% do giro e chega ao máximo em 0,3 s segurando (o toque curto acerta o fino). */
const KEY_LOOK_RAMP = { start: 0.35, seconds: 0.3 } as const;
/** As 4 primeiras ações de menu são as direções (`up`, `down`, `left`, `right`): só elas repetem. */
const MENU_DIRECTION_COUNT = 4;

const A_ADS = GAME_ACTION_INDEX.ads;
const A_CROUCH = GAME_ACTION_INDEX.crouch;
const A_SPRINT = GAME_ACTION_INDEX.sprint;
/** M2 (fase 6e): correr no toque: joystick a 92% do raio ou mais, com 70% ou mais para a frente. */
export const TOUCH_SPRINT = { edge: 0.92, forward: 0.7 } as const;
const A_NEXT = GAME_ACTION_INDEX.nextWeapon;
/** RF: todos os slots (a máscara padrão de `setUsableSlots`). */
const ALL_SLOTS = (1 << WEAPON_SLOT_COUNT) - 1;
const A_PREV = GAME_ACTION_INDEX.prevWeapon;
const A_LAST = GAME_ACTION_INDEX.lastWeapon;
const A_SLOT = [GAME_ACTION_INDEX.slot1, GAME_ACTION_INDEX.slot2, GAME_ACTION_INDEX.slot3, GAME_ACTION_INDEX.slot4];
const A_USE = GAME_ACTION_INDEX.use;
const A_MELEE = GAME_ACTION_INDEX.melee;
/** M13 (C1): a primária e a pistola (`WEAPON_SLOT` da sim), a volta da faca quando a de antes não tem arma. */
const PRIMARY_SLOT = 0;
const SIDEARM_SLOT = 1;
const SPRINT_BIT = BUTTON.sprint;
/** Bit de `BUTTON` de cada ação de jogo (0 para as locais). */
const ACTION_BIT = new Uint32Array(GAME_COUNT);
for (const b of FRAME_BUTTONS) ACTION_BIT[GAME_ACTION_INDEX[b]] = BUTTON[b];

const ZERO_PAD: RawGamepad = {
  connected: false,
  id: '',
  kind: 'unknown',
  axes: new Float32Array(GAMEPAD_AXES),
  buttons: new Float32Array(GAMEPAD_BUTTONS),
};

function sourceCode(s: BindingSource): [device: number, code: number, dir: number] {
  switch (s.device) {
    case 'key':
      return [SRC_KEY, s.key, 1];
    case 'mouseButton':
      return [SRC_MOUSE, s.button, 1];
    case 'wheel':
      return [SRC_WHEEL, 0, s.direction];
    case 'padButton':
      return [SRC_PAD_BUTTON, s.button, 1];
    case 'padAxis':
      return [SRC_PAD_AXIS, s.axis, s.direction];
    case 'touchControl':
      return [SRC_TOUCH, touchControlIndex(s.control), 1];
  }
}

/** Ligações do perfil em arrays planos (uma linha por fonte). */
interface CompiledBindings {
  readonly count: number;
  readonly target: Uint8Array;
  readonly index: Uint8Array;
  readonly device: Uint8Array;
  readonly code: Int16Array;
  readonly dir: Int8Array;
  readonly hold: Uint8Array;
  /** M8 (fase 6, revisão): 1 = a fonte vale o toque curto (ao soltar antes de `holdS`). */
  readonly tap: Uint8Array;
  /** Segundos segurando (fontes com `hold` ou `tap`). */
  readonly held: Float32Array;
  /** M12 (fase 6): a ação de jogo de cada controle de toque (-1 = nenhuma), para acender o botão alternado. */
  readonly touchAction: Int8Array;
  /** M13 (C1): `SHARE_USE` = o usar segurado que divide a entrada; `SHARE_YIELD` = a que cede a ele (a recarga). */
  readonly share: Uint8Array;
  /** M13 (C1): o papel do aperto de agora nas fontes divididas (`MODE_*`), decidido na descida. */
  readonly mode: Uint8Array;
  /** M13 (C1): 1 = a fonte estava apertada no `holdUntilReleased` e não vale até soltar. */
  readonly gate: Uint8Array;
}

// M13 (C1): as fontes divididas entre o usar e a recarga.
const SHARE_USE = 1;
const SHARE_YIELD = 2;
const MODE_UP = 0;
const MODE_NORMAL = 1;
const MODE_USE = 2;
/** O usar segurando e a recarga no toque curto (ao soltar antes de `holdS`): `USE_READY.hold`. */
const MODE_SPLIT = 3;

function compile(profile: ControlProfile): CompiledBindings {
  const rows: [number, number, BindingSource][] = [];
  GAME_ACTIONS.forEach((a, i) => profile.game[a]?.forEach((s) => rows.push([TGT_GAME, i, s])));
  MENU_ACTIONS.forEach((a, i) => profile.menu[a]?.forEach((s) => rows.push([TGT_MENU, i, s])));
  MOVE_DIRECTIONS.forEach((d, i) => profile.move[d]?.forEach((s) => rows.push([TGT_MOVE, i, s])));
  LOOK_DIRECTIONS.forEach((d, i) => profile.lookKeys[d]?.forEach((s) => rows.push([TGT_LOOK, i, s])));
  const n = rows.length;
  const c: CompiledBindings = {
    count: n,
    target: new Uint8Array(n),
    index: new Uint8Array(n),
    device: new Uint8Array(n),
    code: new Int16Array(n),
    dir: new Int8Array(n),
    hold: new Uint8Array(n),
    tap: new Uint8Array(n),
    held: new Float32Array(n),
    touchAction: new Int8Array(TOUCH_CONTROLS.length).fill(-1),
    share: new Uint8Array(n),
    mode: new Uint8Array(n),
    gate: new Uint8Array(n),
  };
  // M13 (C1): o usar segurado que divide a entrada com outra ação (e essa outra, que cede a ele com o que usar perto).
  const uses = (profile.game.use ?? []).filter((s) => isContextualUse(profile, s));
  rows.forEach(([target, index, s], r) => {
    const [device, code, dir] = sourceCode(s);
    c.target[r] = target;
    c.index[r] = index;
    c.device[r] = device;
    c.code[r] = code;
    c.dir[r] = dir;
    c.hold[r] = s.hold === true ? 1 : 0;
    c.tap[r] = s.tap === true ? 1 : 0;
    if (device === SRC_TOUCH && code >= 0 && target === TGT_GAME) c.touchAction[code] = index;
    if (target === TGT_GAME && uses.length > 0) {
      if (index === A_USE && uses.includes(s)) c.share[r] = SHARE_USE;
      else if (index !== A_USE && s.hold !== true && s.tap !== true && uses.some((u) => samePhysicalSource(u, s)))
        c.share[r] = SHARE_YIELD;
    }
  });
  return c;
}

export function createInputMapper(device: DeviceBinding, profile: ControlProfile): InputMapper {
  return new Mapper(device, profile);
}

class Mapper implements InputMapper {
  device: DeviceBinding;
  profile: ControlProfile;
  yaw = 0;
  pitch = 0;
  moveX = 0;
  moveY = 0;
  weapon = 0;
  primary = 0;
  /** M14: o pedido de cada slot (código + 1; 0 = nenhum), se ele já saiu uma vez e a escolha que a sim mostrou. */
  private readonly wanted = new Uint8Array(WEAPON_REQUEST_SLOTS);
  private readonly sent = new Uint8Array(WEAPON_REQUEST_SLOTS);
  private readonly known = new Uint8Array(WEAPON_REQUEST_SLOTS);
  private confirming = false;
  /** M14: o slot cujo pedido está no quadro (o último, no começo: a vez é da primária) e quantos quadros faltam dele. */
  private requestSlot = WEAPON_REQUEST_SLOTS - 1;
  private requestHold = 0;
  /** M14: uma compra no `primary`: os pedidos esperam. */
  private direct = false;
  active = false;
  connected = true;
  readonly touchJoystick = { active: false, baseX: 0, baseY: 0, knobX: 0, knobY: 0 };

  private bindings: CompiledBindings;
  private toggleMask = new Uint8Array(GAME_COUNT);

  // Valores de fonte acumulados por alvo no frame (máximo entre as fontes).
  private readonly gameValue = new Float32Array(GAME_COUNT);
  private readonly gamePulse = new Uint8Array(GAME_COUNT);
  private readonly menuValue = new Float32Array(MENU_COUNT);
  private readonly moveValue = new Float32Array(MOVE_COUNT);
  private readonly lookValue = new Float32Array(LOOK_COUNT);

  // Estado das ações de jogo.
  private readonly physicalPrev = new Uint8Array(GAME_COUNT);
  private readonly toggled = new Uint8Array(GAME_COUNT);
  private readonly down = new Uint8Array(GAME_COUNT);
  private readonly pressed = new Uint8Array(GAME_COUNT);
  private previousWeapon = 0;
  /** RF (o Royale de faca): os slots com arma (`setUsableSlots`). */
  private usableSlots = ALL_SLOTS;
  /** Bits de `BUTTON` vistos desde o último `writeFrame` (latch) e os segurados agora. */
  private latchBits = 0;
  private downBits = 0;

  // Estado do menu.
  private readonly menuDown = new Uint8Array(MENU_COUNT);
  private readonly menuFired = new Uint8Array(MENU_COUNT);
  private readonly menuRepeat = new Float32Array(MENU_COUNT);

  // Mira no stick.
  private edgeTime = 0;
  /** Segundos com alguma tecla de mira apertada (a rampa do giro por teclas). */
  private keyLookTime = 0;
  private readonly stickOut = new Float64Array(2);

  // Toque: um registro por posição de `RawInputState.touches`.
  private readonly touchId = new Int32Array(MAX_TOUCHES).fill(-1);
  private readonly touchRole = new Uint8Array(MAX_TOUCHES);
  private readonly touchButton = new Int8Array(MAX_TOUCHES);
  private readonly touchAims = new Uint8Array(MAX_TOUCHES);
  /** M13 (Q1b, revisão): o botão do layout do dedo pendente e quanto ele já segurou (s). */
  private readonly touchBtnIdx = new Int8Array(MAX_TOUCHES);
  private readonly touchHeldS = new Float32Array(MAX_TOUCHES);
  private readonly touchLastX = new Float32Array(MAX_TOUCHES);
  private readonly touchLastY = new Float32Array(MAX_TOUCHES);
  private readonly touchControlDown = new Uint8Array(TOUCH_CONTROLS.length);
  private joystickMoveX = 0;
  private joystickMoveY = 0;
  /** M12 (fase 6): a base do joystick (nasce onde o dedo encostou e vem atrás dele além do raio), px reais. */
  private joyBaseX = 0;
  private joyBaseY = 0;
  private touchLookX = 0;
  private touchLookY = 0;
  /**
   * M13 (Q1b): os botões do mouse apertados sem o pointer lock (`ControlProfile.lockClicks`), que não valem até serem
   * soltos: o clique que prende o mouse (e o que volta da pausa) não vira tiro.
   */
  private mouseGate = 0;
  private mousePrev = 0;
  private mouseWasLocked = false;
  /** M13 (C1): há o que usar perto (`setUseReady`) e o `holdUntilReleased` pedido para a próxima leitura. */
  private useReady: UseReadyMode = USE_READY.none;
  private gateArm = false;
  /**
   * M13 (C1): a corrida dos dois toques no segurar (no alternar, ela liga o alternado), o estado dos toques e da parada
   * curta, e o botão de correr físico no quadro anterior (o aperto dele devolve a corrida ao botão).
   */
  private sprintAuto = false;
  private readonly sprint = createSprintAssist();
  private sprintPhysPrev = false;

  constructor(device: DeviceBinding, profile: ControlProfile) {
    this.device = device;
    this.profile = profile;
    this.bindings = compile(profile);
    this.applyToggles();
  }

  setProfile(profile: ControlProfile): void {
    this.profile = profile;
    this.bindings = compile(profile);
    this.applyToggles();
    this.toggled.fill(0);
    this.resetSprint();
  }

  setDevice(device: DeviceBinding): void {
    this.device = device;
    this.toggled.fill(0);
    this.physicalPrev.fill(0);
    this.bindings.held.fill(0);
    this.bindings.mode.fill(MODE_UP);
    this.bindings.gate.fill(0);
    this.resetSprint();
    this.releaseAllTouches();
  }

  setUseReady(mode: UseReadyMode): void {
    this.useReady = mode;
  }

  holdUntilReleased(): void {
    this.gateArm = true;
    this.latchBits = 0;
    let bits = 0;
    for (let a = 0; a < GAME_COUNT; a++) {
      this.pressed[a] = 0;
      if (this.toggleMask[a] === 1 && this.toggled[a] === 1) bits |= ACTION_BIT[a]!;
      else this.down[a] = 0;
    }
    this.downBits = bits;
    // A corrida dos dois toques e a janela deles saem (o analógico navegando a pausa contava como toque).
    this.sprintAuto = false;
    resetSprintAssist(this.sprint);
  }

  private resetSprint(): void {
    this.sprintAuto = false;
    this.sprintPhysPrev = false;
    resetSprintAssist(this.sprint);
  }

  setAngles(yaw: number, pitch: number): void {
    this.yaw = wrapAngle(yaw);
    this.pitch = clamp(pitch, -MAX_PITCH, MAX_PITCH);
  }

  setWeapon(slot: number): void {
    const s = clamp(Math.floor(slot), 0, WEAPON_SLOT_COUNT - 1);
    if (s !== this.weapon) {
      this.previousWeapon = this.weapon;
      this.weapon = s;
    }
  }

  setPrimary(codePlusOne: number): void {
    const want = clamp(Math.floor(codePlusOne), 0, 255);
    if (want > 0 && want < PRIMARY_DIRECT_BASE) {
      this.requestWeapon(0, want);
      return;
    }
    this.primary = want;
    this.direct = want !== 0;
    this.requestHold = 0;
    if (want === 0) {
      this.wanted.fill(0);
      this.sent.fill(0);
    }
  }

  requestWeapon(slot: number, codePlusOne: number): void {
    if (slot < 0 || slot >= WEAPON_REQUEST_SLOTS) return;
    this.wanted[slot] = clamp(Math.floor(codePlusOne), 0, PRIMARY_DIRECT_BASE - 1);
    this.sent[slot] = 0;
    // O do mesmo slot que estava saindo dá a vez já: o velho não segura o novo.
    if (slot === this.requestSlot) this.requestHold = 0;
  }

  requestedWeapon(slot: number): number {
    return this.wanted[slot] ?? 0;
  }

  confirmWeapons(primary: number, secondary: number, melee: number): void {
    this.confirming = true;
    this.known[0] = primary;
    this.known[1] = secondary;
    this.known[2] = melee;
  }

  /** M14: o pedido do slot ainda precisa ir (com a confirmação, até a sim mostrar; sem ela, uma vez). */
  private pendingRequest(slot: number): boolean {
    const w = this.wanted[slot]!;
    return w !== 0 && (this.confirming ? this.known[slot] !== w - 1 : this.sent[slot] === 0);
  }

  /** M14: o pedido que vai neste quadro (`primary`): o da vez até acabar o tempo dele, e aí o do próximo slot. */
  private stepRequests(): void {
    if (this.direct) return;
    if (this.requestHold > 0 && (!this.confirming || this.pendingRequest(this.requestSlot))) {
      this.requestHold--;
      return;
    }
    this.requestHold = 0;
    for (let i = 1; i <= WEAPON_REQUEST_SLOTS; i++) {
      const slot = (this.requestSlot + i) % WEAPON_REQUEST_SLOTS;
      if (!this.pendingRequest(slot)) continue;
      this.requestSlot = slot;
      this.primary = this.wanted[slot]!;
      this.sent[slot] = 1;
      this.requestHold = PRIMARY_HOLD_FRAMES - 1;
      return;
    }
    // Tudo confirmado: 0 (manter).
    if (this.confirming) this.primary = 0;
  }

  setUsableSlots(mask: number): void {
    this.usableSlots = mask & ALL_SLOTS;
  }

  /** RF: o slot depois do de agora na direção `dir` (±1), pulando os sem arma; sem nenhum com arma, o vizinho. */
  private stepSlot(dir: number): number {
    let s = this.weapon;
    for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
      s = (s + dir + WEAPON_SLOT_COUNT) % WEAPON_SLOT_COUNT;
      if ((this.usableSlots & (1 << s)) !== 0) return s;
    }
    return (this.weapon + dir + WEAPON_SLOT_COUNT) % WEAPON_SLOT_COUNT;
  }

  release(action: GameAction): void {
    const a = GAME_ACTION_INDEX[action];
    const bit = ACTION_BIT[a] ?? 0;
    this.pressed[a] = 0;
    this.latchBits &= ~bit;
    // Sem alternância, o botão segurado continua segurado (soltar à força faria uma borda falsa no próximo quadro).
    if (this.toggleMask[a] !== 1) return;
    this.toggled[a] = 0;
    this.down[a] = 0;
    this.downBits &= ~bit;
  }

  isDown(action: GameAction): boolean {
    return this.down[GAME_ACTION_INDEX[action]] === 1;
  }

  wasPressed(action: GameAction): boolean {
    return this.pressed[GAME_ACTION_INDEX[action]] === 1;
  }

  menuPressed(action: MenuAction): boolean {
    return this.menuFired[MENU_ACTION_INDEX[action]] === 1;
  }

  isTouchControlDown(control: TouchControlId): boolean {
    const c = touchControlIndex(control);
    if (c < 0) return false;
    if (this.touchControlDown[c] === 1) return true;
    const a = this.bindings.touchAction[c]!;
    return a >= 0 && this.toggleMask[a] === 1 && this.toggled[a] === 1;
  }

  writeFrame(out: InputFrame, seq: number): void {
    out.seq = seq & 0xffff;
    // M8 (fase 7, revisão): a marca de quadro de jogador (`FRAME_HUMAN`).
    out.buttons = ((this.latchBits | this.downBits) & 0xffff) | FRAME_HUMAN;
    out.moveX = quantizeAxis(this.moveX);
    out.moveY = quantizeAxis(this.moveY);
    out.yaw = yawToU16(this.yaw);
    out.pitch = pitchToI16(this.pitch);
    out.weapon = this.weapon & 0xff;
    this.stepRequests();
    out.primary = this.primary & 0xff;
    this.latchBits = 0;
  }

  update(raw: Readonly<RawInputState>, dtSeconds: number, aimScale = 1): void {
    const dt = dtSeconds > 0 ? dtSeconds : 0;
    const p = this.profile;
    const pad = this.device.kind === 'gamepad' ? (raw.gamepads[this.device.index] ?? ZERO_PAD) : ZERO_PAD;
    this.connected = this.device.kind !== 'gamepad' || pad.connected;

    if (this.device.kind === 'touch') this.updateTouches(raw, dt);
    // M13 (Q1b): o que soltou sai da trava; sem o lock, tudo o que está apertado entra nela (e fica até soltar). O lock
    // pode chegar antes da leitura seguinte ao clique que o pediu: o aperto novo na leitura em que ele acabou de chegar
    // também entra.
    const mb = raw.mouseButtons;
    if (this.device.kind === 'keyboardMouse' && p.lockClicks === true) {
      this.mouseGate &= mb;
      if (!raw.pointerLocked) this.mouseGate |= mb;
      else if (!this.mouseWasLocked) this.mouseGate |= mb & ~this.mousePrev;
    } else this.mouseGate = 0;
    this.mousePrev = mb;
    this.mouseWasLocked = raw.pointerLocked;
    this.gatherSources(raw, pad, dt);
    this.updateGameActions();
    this.updateWeapon();
    this.updateMenu(dt);
    this.updateMove(pad);
    // Refino R1 (#79) e M13 (C1): a corrida guardada, os dois toques e a parada curta.
    this.updateSprint(dt);
    this.updateLook(raw, pad, dt, aimScale);

    this.active = this.detectActivity(raw, pad, p.pressThreshold, p.deadzoneInner);
  }

  // --- etapas do update ---

  private applyToggles(): void {
    const p = this.profile;
    this.toggleMask.fill(0);
    if (p.toggleAds) this.toggleMask[A_ADS] = 1;
    if (p.toggleCrouch) this.toggleMask[A_CROUCH] = 1;
    if (p.toggleSprint) this.toggleMask[A_SPRINT] = 1;
  }

  /** Valor de cada fonte (0..1) acumulado no alvo, com travas de "segurar". */
  private gatherSources(raw: Readonly<RawInputState>, pad: RawGamepad, dt: number): void {
    this.gameValue.fill(0);
    this.gamePulse.fill(0);
    this.menuValue.fill(0);
    this.moveValue.fill(0);
    this.lookValue.fill(0);
    const b = this.bindings;
    const kind = this.device.kind;
    const threshold = this.profile.pressThreshold;
    for (let r = 0; r < b.count; r++) {
      const dev = b.device[r]!;
      const code = b.code[r]!;
      let v = 0;
      let pulse = false;
      if (dev === SRC_KEY) {
        if (kind === 'keyboardMouse') v = raw.keys[code] ? 1 : 0;
      } else if (dev === SRC_MOUSE) {
        if (kind === 'keyboardMouse') v = (raw.mouseButtons & code & ~this.mouseGate) !== 0 ? 1 : 0;
      } else if (dev === SRC_WHEEL) {
        if (kind === 'keyboardMouse' && raw.wheel * b.dir[r]! > 0) {
          v = 1;
          pulse = true;
        }
      } else if (dev === SRC_PAD_BUTTON) {
        if (kind === 'gamepad') v = pad.buttons[code] ?? 0;
      } else if (dev === SRC_PAD_AXIS) {
        if (kind === 'gamepad') v = Math.max(0, (pad.axes[code] ?? 0) * b.dir[r]!);
      } else if (dev === SRC_TOUCH) {
        if (kind === 'touch' && code >= 0) v = this.touchControlDown[code]!;
      }
      // M13 (C1): o botão de jogo apertado no `holdUntilReleased` não vale até soltar (o movimento e a mira seguem).
      if (b.target[r] === TGT_GAME && (this.gateArm || b.gate[r] === 1)) {
        b.gate[r] = v >= threshold ? 1 : 0;
        if (b.gate[r] === 1) {
          v = 0;
          b.held[r] = 0;
        }
      }
      // M13 (C1): a fonte dividida entre o usar e a recarga decide o papel na descida (`setUseReady`): no `tap`, o
      // usar já no aperto e a recarga de fora; no `hold`, a recarga vira o toque curto (ao soltar antes de `holdS`) e o
      // usar segue o segurado de sempre; no `none`, como sempre.
      const share = b.share[r]!;
      if (share !== 0) {
        const prev = b.mode[r]!;
        if (v < threshold) b.mode[r] = MODE_UP;
        else if (prev === MODE_UP) {
          const ready = this.useReady;
          b.mode[r] = ready === USE_READY.tap ? MODE_USE : ready === USE_READY.hold ? MODE_SPLIT : MODE_NORMAL;
        }
        if (share === SHARE_YIELD) {
          if (b.mode[r] === MODE_USE) v = 0;
          else if (b.mode[r] === MODE_SPLIT) {
            b.held[r]! += dt;
            v = 0;
          } else if (prev === MODE_SPLIT) {
            const held = b.held[r]!;
            b.held[r] = 0;
            if (held > 0 && held < this.profile.holdS) {
              v = 1;
              pulse = true;
            }
          }
        }
      }
      if (share === SHARE_USE && b.mode[r] === MODE_USE) {
        b.held[r] = 0;
      } else if (b.hold[r]) {
        if (v >= threshold) {
          b.held[r]! += dt;
          if (b.held[r]! < this.profile.holdS) v = 0;
        } else {
          b.held[r] = 0;
          v = 0;
        }
      } else if (b.tap[r]) {
        // O toque curto: segurando, nada; soltando antes de `holdS`, um pulso (passou disso, era a roda).
        if (v >= threshold) {
          b.held[r]! += dt;
          v = 0;
        } else {
          const held = b.held[r]!;
          b.held[r] = 0;
          v = 0;
          if (held > 0 && held < this.profile.holdS) {
            v = 1;
            pulse = true;
          }
        }
      }
      const idx = b.index[r]!;
      const tgt = b.target[r]!;
      if (tgt === TGT_GAME) {
        if (v > this.gameValue[idx]!) this.gameValue[idx] = v;
        if (pulse) this.gamePulse[idx] = 1;
      } else if (tgt === TGT_MENU) {
        if (v > this.menuValue[idx]!) this.menuValue[idx] = v;
      } else if (tgt === TGT_LOOK) {
        if (v > this.lookValue[idx]!) this.lookValue[idx] = v;
      } else if (v > this.moveValue[idx]!) this.moveValue[idx] = v;
    }
    this.gateArm = false;
    // M2 (fase 6e): no toque, o joystick empurrado até a borda e para a frente corre (não há botão de correr).
    if (kind === 'touch') {
      const jx = this.joystickMoveX;
      const jy = this.joystickMoveY;
      if (jy >= TOUCH_SPRINT.forward && jx * jx + jy * jy >= TOUCH_SPRINT.edge * TOUCH_SPRINT.edge) {
        this.gameValue[A_SPRINT] = 1;
      }
    }
  }

  private updateGameActions(): void {
    const threshold = this.profile.pressThreshold;
    let bits = 0;
    for (let a = 0; a < GAME_COUNT; a++) {
      const pulse = this.gamePulse[a] === 1;
      const physical = this.gameValue[a]! >= threshold;
      const physicalPressed = pulse || (physical && this.physicalPrev[a] === 0);
      this.physicalPrev[a] = physical && !pulse ? 1 : 0;
      let down: boolean;
      if (this.toggleMask[a] === 1) {
        if (physicalPressed) this.toggled[a] = this.toggled[a] === 1 ? 0 : 1;
        down = this.toggled[a] === 1;
      } else down = physical;
      this.pressed[a] = (down && this.down[a] === 0) || (pulse && this.toggleMask[a] === 0) ? 1 : 0;
      this.down[a] = down ? 1 : 0;
      if (down) bits |= ACTION_BIT[a]!;
    }
    this.downBits = bits;
    this.latchBits |= bits;
  }

  private updateWeapon(): void {
    for (let s = 0; s < WEAPON_SLOT_COUNT; s++) {
      if (this.pressed[A_SLOT[s]!] === 1) {
        this.setWeapon(s);
        return;
      }
    }
    if (this.pressed[A_NEXT] === 1) this.setWeapon(this.stepSlot(1));
    else if (this.pressed[A_PREV] === 1) this.setWeapon(this.stepSlot(-1));
    else if (this.pressed[A_LAST] === 1) this.setWeapon(this.previousWeapon);
    // M13 (C1): a faca (a sim não tem golpe rápido para o bobo: o botão põe a faca na mão, e com ela na mão volta para
    // a arma de antes; o tiro golpeia). Sem faca usável (o slot vazio; caído, o `game` deixa só a da mão), nada. A de
    // antes sem arma: a primária ou a pistola (nunca a granada por engano); sem nenhuma, fica.
    else if (this.pressed[A_MELEE] === 1) {
      const usable = this.usableSlots;
      if (this.weapon !== MELEE_SLOT) {
        if ((usable & (1 << MELEE_SLOT)) !== 0) this.setWeapon(MELEE_SLOT);
      } else {
        const back = this.previousWeapon;
        if (back !== MELEE_SLOT && (usable & (1 << back)) !== 0) this.setWeapon(back);
        else if ((usable & (1 << PRIMARY_SLOT)) !== 0) this.setWeapon(PRIMARY_SLOT);
        else if ((usable & (1 << SIDEARM_SLOT)) !== 0) this.setWeapon(SIDEARM_SLOT);
      }
    }
  }

  private updateMenu(dt: number): void {
    const threshold = this.profile.pressThreshold;
    for (let m = 0; m < MENU_COUNT; m++) {
      const down = this.menuValue[m]! >= threshold;
      let fired = false;
      if (down && this.menuDown[m] === 0) {
        fired = true;
        this.menuRepeat[m] = MENU_REPEAT_DELAY_S;
      } else if (down && m < MENU_DIRECTION_COUNT) {
        this.menuRepeat[m]! -= dt;
        if (this.menuRepeat[m]! <= 0) {
          fired = true;
          this.menuRepeat[m]! += MENU_REPEAT_INTERVAL_S;
          // Frame muito longo não dispara uma rajada: no máximo 1 repetição por update.
          if (this.menuRepeat[m]! <= 0) this.menuRepeat[m] = MENU_REPEAT_INTERVAL_S;
        }
      }
      this.menuDown[m] = down ? 1 : 0;
      this.menuFired[m] = fired ? 1 : 0;
    }
  }

  private updateMove(pad: RawGamepad): void {
    const p = this.profile;
    let x = this.moveValue[MOVE_RIGHT]! - this.moveValue[MOVE_LEFT]!;
    let y = this.moveValue[MOVE_FORWARD]! - this.moveValue[MOVE_BACK]!;
    if (this.device.kind === 'gamepad' && p.moveStick !== null) {
      const ax = p.moveStick === 'left' ? PAD_AXIS.leftX : PAD_AXIS.rightX;
      const ay = p.moveStick === 'left' ? PAD_AXIS.leftY : PAD_AXIS.rightY;
      // Movimento é linear depois da zona morta (a curva é só da mira). Y do stick é para baixo.
      shapeStick(pad.axes[ax] ?? 0, pad.axes[ay] ?? 0, p.deadzoneInner, p.deadzoneOuter, 1, this.stickOut);
      x += this.stickOut[0]!;
      y -= this.stickOut[1]!;
    } else if (this.device.kind === 'touch') {
      x += this.joystickMoveX;
      y += this.joystickMoveY;
    }
    // Diagonal digital (e soma de fontes) limitada ao círculo unitário: andar na diagonal não é mais rápido.
    const len2 = x * x + y * y;
    if (len2 > 1) {
      const k = 1 / Math.sqrt(len2);
      x *= k;
      y *= k;
    }
    this.moveX = x;
    this.moveY = y;
  }

  /**
   * Refino R1 (#79) e M13 (C1): a corrida guardada (a alternada; no segurar, a dos dois toques). Para a frente, segue;
   * parada, espera até `SPRINT_ASSIST.graceS` (a parada curta: voltar para a frente continua correndo); passou disso,
   * ou andando sem frente (de lado, para trás), cai. Mirar ou agachar derruba a dos dois toques e a da parada curta (a
   * alternada andando fica como era: a sim pausa a corrida e ela volta); o tiro só pausa (a sim decide pela regra).
   * Os dois toques para a frente (`ControlProfile.sprintDoubleTap`) ligam o alternado ou, no segurar, a dos dois
   * toques, que vale até cair ou até o botão de correr ser apertado (aí ele manda).
   */
  private updateSprint(dt: number): void {
    const toggle = this.toggleMask[A_SPRINT] === 1;
    const a = this.sprint;
    const physical = this.gameValue[A_SPRINT]! >= this.profile.pressThreshold;
    if (!toggle && physical && !this.sprintPhysPrev) this.sprintAuto = false;
    this.sprintPhysPrev = physical;
    let started = false;
    if (
      stepDoubleTap(a, this.moveX, this.moveY, dt) &&
      this.profile.sprintDoubleTap === true &&
      this.device.kind !== 'touch'
    ) {
      if (toggle ? this.toggled[A_SPRINT] === 0 : !physical && !this.sprintAuto) {
        if (toggle) this.toggled[A_SPRINT] = 1;
        else this.sprintAuto = true;
        started = true;
      }
    }
    // M12 (fase 6, revisão): começar a correr solta o ADS alternado (a sim não corre mirando; no toque, o joystick na
    // borda para a frente corre e o ADS alternado, agora o padrão, prendia o bobo a 0,75×).
    if ((this.pressed[A_SPRINT] === 1 || started) && this.toggleMask[A_ADS] === 1 && this.toggled[A_ADS] === 1) {
      this.release('ads');
    }
    if (toggle ? this.toggled[A_SPRINT] === 1 : this.sprintAuto) {
      const keep = stepSprintKeep(a, this.moveX, this.moveY, dt);
      const acting = this.down[A_ADS] === 1 || this.down[A_CROUCH] === 1;
      if (keep === SPRINT_KEEP.drop || (acting && (keep === SPRINT_KEEP.stopped || !toggle))) {
        if (toggle) this.toggled[A_SPRINT] = 0;
        else this.sprintAuto = false;
        a.stoppedS = 0;
      }
    } else a.stoppedS = 0;
    if (!toggle && this.sprintAuto) {
      this.down[A_SPRINT] = 1;
      this.downBits |= SPRINT_BIT;
      this.latchBits |= SPRINT_BIT;
    }
  }

  private updateLook(raw: Readonly<RawInputState>, pad: RawGamepad, dt: number, aimScale: number): void {
    const p = this.profile;
    // M12 (fase 6): o ADS não multiplica mais aqui no aperto do botão: o `game` manda o do zoom (`adsLookScale`), que
    // segue o quanto o ADS já entrou, dentro do `aimScale`.
    const scale = aimScale;
    const ySign = p.invertY ? -1 : 1;
    let dYaw = 0;
    let dPitch = 0;
    if (this.device.kind === 'keyboardMouse') {
      // Sem pointer lock o mouse é cursor de menu: não gira a câmera.
      if (raw.pointerLocked) {
        const s = p.lookSensitivity * scale;
        dYaw = -raw.mouseDX * s;
        dPitch = -raw.mouseDY * s * p.lookSensitivityYMul * ySign;
      }
      // As setas giram como um stick digital (o teclado sem mouse do Switch mira só por elas).
      const kx = this.lookValue[LOOK_RIGHT]! - this.lookValue[LOOK_LEFT]!;
      const ky = this.lookValue[LOOK_DOWN]! - this.lookValue[LOOK_UP]!;
      if (kx !== 0 || ky !== 0) {
        this.keyLookTime += dt;
        const t = this.keyLookTime / KEY_LOOK_RAMP.seconds;
        const ramp = t >= 1 ? 1 : KEY_LOOK_RAMP.start + (1 - KEY_LOOK_RAMP.start) * t;
        const rate = p.keyLookRate * scale * dt * ramp;
        dYaw -= kx * rate;
        dPitch -= ky * rate * p.lookSensitivityYMul * ySign;
      } else this.keyLookTime = 0;
    } else if (this.device.kind === 'gamepad') {
      if (p.lookStick !== null) {
        const ax = p.lookStick === 'right' ? PAD_AXIS.rightX : PAD_AXIS.leftX;
        const ay = p.lookStick === 'right' ? PAD_AXIS.rightY : PAD_AXIS.leftY;
        const out = this.stickOut;
        const mag = shapeStick(
          pad.axes[ax] ?? 0,
          pad.axes[ay] ?? 0,
          p.deadzoneInner,
          p.deadzoneOuter,
          p.curveExponent,
          out,
        );
        this.edgeTime = mag >= 1 ? this.edgeTime + dt : 0;
        const accel = edgeAcceleration(this.edgeTime, p.edgeAccelDelayS, p.edgeAccelRampS, p.edgeAccelMul);
        const rate = p.lookSensitivity * scale * dt;
        dYaw = -out[0]! * rate * accel;
        dPitch = -out[1]! * rate * p.lookSensitivityYMul * ySign;
      }
    } else {
      const pr = raw.pixelRatio > 0 ? raw.pixelRatio : 1;
      const s = (p.lookSensitivity * scale) / pr;
      dYaw = -this.touchLookX * s;
      dPitch = -this.touchLookY * s * p.lookSensitivityYMul * ySign;
    }
    if (dYaw !== 0) this.yaw = wrapAngle(this.yaw + dYaw);
    if (dPitch !== 0) this.pitch = clamp(this.pitch + dPitch, -MAX_PITCH, MAX_PITCH);
  }

  /** Classifica dedos novos, solta os que saíram e calcula joystick, arrasto de mira e botões apertados. */
  private updateTouches(raw: Readonly<RawInputState>, dt: number): void {
    const layout = this.profile.touch;
    const w = raw.surfaceWidth;
    const h = raw.surfaceHeight;
    const pr = raw.pixelRatio > 0 ? raw.pixelRatio : 1;
    this.touchControlDown.fill(0);
    this.joystickMoveX = 0;
    this.joystickMoveY = 0;
    this.touchLookX = 0;
    this.touchLookY = 0;
    const js = this.touchJoystick;
    js.active = false;
    if (layout === null) return;
    let joystickTaken = false;
    for (let i = 0; i < MAX_TOUCHES; i++) {
      if (this.touchRole[i] === ROLE_JOYSTICK && raw.touches[i]?.active && raw.touches[i]!.id === this.touchId[i]) {
        joystickTaken = true;
      }
    }
    for (let i = 0; i < MAX_TOUCHES; i++) {
      const t = raw.touches[i];
      // M13 (Q1b, revisão): o dedo pendente que soltou (ou cujo lugar já é de outro dedo) foi um toque curto dentro do
      // botão: um aperto de 1 quadro.
      if (this.touchRole[i] === ROLE_PENDING && (!t || !t.active || this.touchId[i] !== t.id)) {
        // O botão que saiu de cena (o USAR sem o aviso) não aceita o aperto.
        if ((layout.fit?.hidden[this.touchButton[i]!] ?? 0) === 0) this.touchControlDown[this.touchButton[i]!] = 1;
        this.touchRole[i] = ROLE_NONE;
      }
      if (!t || !t.active) {
        this.touchId[i] = -1;
        this.touchRole[i] = ROLE_NONE;
        continue;
      }
      if (this.touchId[i] !== t.id) {
        // Dedo novo: decide o papel pelo ponto onde ele ENCOSTOU.
        this.touchId[i] = t.id;
        this.touchLastX[i] = t.startX;
        this.touchLastY[i] = t.startY;
        this.touchAims[i] = 0;
        if (inTouchEdgeMargin(layout, t.startX, t.startY, w, h, pr)) this.touchRole[i] = ROLE_IGNORED;
        else {
          const hit = hitTouchButton(layout, t.startX, t.startY, w, h, pr);
          if (hit >= 0) {
            const def = layout.buttons[hit]!;
            this.touchRole[i] = (def.confirmS ?? 0) > 0 ? ROLE_PENDING : ROLE_BUTTON;
            this.touchButton[i] = touchControlIndex(def.control);
            this.touchAims[i] = def.aims ? 1 : 0;
            this.touchBtnIdx[i] = hit;
            this.touchHeldS[i] = 0;
          } else if (inJoystickHalf(layout, t.startX, w)) {
            this.touchRole[i] = joystickTaken ? ROLE_IGNORED : ROLE_JOYSTICK;
            if (!joystickTaken) {
              this.joyBaseX = t.startX;
              this.joyBaseY = t.startY;
            }
            joystickTaken = true;
          } else this.touchRole[i] = ROLE_LOOK;
        }
      }
      if (this.touchRole[i] === ROLE_PENDING) {
        // Fora do raio (com a folga do acerto) antes de valer: era o polegar indo mirar (o movimento até aqui não gira).
        const b = placeTouchButton(layout, this.touchBtnIdx[i]!, w, h, pr, pendingRect);
        const reach = b.radius + layout.hitSlop * pr;
        const dx = t.x - b.x;
        const dy = t.y - b.y;
        const gone = (layout.fit?.hidden[this.touchButton[i]!] ?? 0) !== 0;
        if (gone || dx * dx + dy * dy > reach * reach) this.touchRole[i] = ROLE_LOOK;
        else {
          this.touchHeldS[i]! += dt;
          if (this.touchHeldS[i]! >= (layout.buttons[this.touchBtnIdx[i]!]!.confirmS ?? 0)) {
            this.touchRole[i] = ROLE_BUTTON;
          }
        }
      }
      const role = this.touchRole[i];
      if (role === ROLE_BUTTON) this.touchControlDown[this.touchButton[i]!] = 1;
      if (role === ROLE_LOOK || (role === ROLE_BUTTON && this.touchAims[i] === 1)) {
        this.touchLookX += t.x - this.touchLastX[i]!;
        this.touchLookY += t.y - this.touchLastY[i]!;
      }
      this.touchLastX[i] = t.x;
      this.touchLastY[i] = t.y;
      if (role === ROLE_JOYSTICK) {
        const radius = layout.joystickRadius * pr;
        const dead = layout.joystickDeadzone * pr;
        let dx = t.x - this.joyBaseX;
        let dy = t.y - this.joyBaseY;
        let len = Math.sqrt(dx * dx + dy * dy);
        // M12 (fase 6): passando do raio, a base vem atrás do dedo (base = dedo − direção·raio): voltar o dedo freia
        // na hora, sem atravessar o caminho todo de volta, e correr (92% do raio) fica fácil de manter.
        if (len > radius) {
          const k = radius / len;
          dx *= k;
          dy *= k;
          len = radius;
          this.joyBaseX = t.x - dx;
          this.joyBaseY = t.y - dy;
        }
        js.active = true;
        js.baseX = this.joyBaseX;
        js.baseY = this.joyBaseY;
        js.knobX = this.joyBaseX + dx;
        js.knobY = this.joyBaseY + dy;
        if (len > dead) {
          const m = Math.min(1, (len - dead) / (radius - dead)) / len;
          this.joystickMoveX = dx * m;
          this.joystickMoveY = -dy * m;
        }
      }
    }
  }

  private releaseAllTouches(): void {
    this.touchId.fill(-1);
    this.touchRole.fill(ROLE_NONE);
    this.touchControlDown.fill(0);
    this.touchJoystick.active = false;
    this.joystickMoveX = 0;
    this.joystickMoveY = 0;
  }

  private detectActivity(raw: Readonly<RawInputState>, pad: RawGamepad, threshold: number, inner: number): boolean {
    const kind = this.device.kind;
    if (kind === 'keyboardMouse') {
      if (raw.mouseButtons !== 0 || raw.wheel !== 0 || raw.mouseDX !== 0 || raw.mouseDY !== 0) return true;
      for (let k = 1; k < raw.keys.length; k++) if (raw.keys[k] !== 0) return true;
      return false;
    }
    if (kind === 'gamepad') {
      if (!pad.connected) return false;
      for (let b = 0; b < pad.buttons.length; b++) if (pad.buttons[b]! >= threshold) return true;
      for (let a = 0; a < pad.axes.length; a++) if (Math.abs(pad.axes[a]!) > inner) return true;
      return false;
    }
    for (let i = 0; i < MAX_TOUCHES; i++) if (raw.touches[i]?.active) return true;
    return false;
  }
}
