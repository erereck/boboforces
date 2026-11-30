import { BitWriter, i16ToPitch, u16ToYaw } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { BUTTON, FRAME_HUMAN } from './actions.ts';
import { createInputFrame, INPUT_FRAME_BITS, writeInputFrame, type InputFrame } from './frame.ts';
import { keyIndex, type KeyCode } from './keys.ts';
import { createInputMapper, MAX_PITCH, MENU_REPEAT_DELAY_S, MENU_REPEAT_INTERVAL_S } from './mapper.ts';
import {
  createGamepadProfile,
  createKeyboardMouseProfile,
  createTouchProfile,
  type ControlProfile,
} from './profiles.ts';
import { createRawInputState, MOUSE_BUTTON, PAD_AXIS, PAD_BUTTON, type RawInputState } from './raw.ts';
import { createTouchFit, DEFAULT_TOUCH_LAYOUT, touchControlIndex } from './touch.ts';

const DT = 1 / 60;

function kbm(profile: ControlProfile = createKeyboardMouseProfile()) {
  return createInputMapper({ kind: 'keyboardMouse' }, profile);
}

function press(raw: RawInputState, ...codes: KeyCode[]): void {
  for (const c of codes) raw.keys[keyIndex(c)] = 1;
}

function release(raw: RawInputState, ...codes: KeyCode[]): void {
  for (const c of codes) raw.keys[keyIndex(c)] = 0;
}

function frameOf(m: ReturnType<typeof kbm>, seq = 0): InputFrame {
  const f = createInputFrame();
  m.writeFrame(f, seq);
  return f;
}

describe('teclado e mouse', () => {
  it('WASD vira movimento quantizado em i8, diagonal normalizada', () => {
    const raw = createRawInputState();
    const m = kbm();
    press(raw, 'KeyW');
    m.update(raw, DT);
    expect(frameOf(m)).toMatchObject({ moveX: 0, moveY: 127 });
    press(raw, 'KeyD');
    m.update(raw, DT);
    // 1/√2 · 127 = 89,8 → 90: andar na diagonal não é mais rápido.
    expect(frameOf(m)).toMatchObject({ moveX: 90, moveY: 90 });
    press(raw, 'KeyA');
    m.update(raw, DT);
    expect(frameOf(m)).toMatchObject({ moveX: 0, moveY: 127 });
    release(raw, 'KeyW', 'KeyD', 'KeyA');
    press(raw, 'KeyS');
    m.update(raw, DT);
    expect(frameOf(m)).toMatchObject({ moveX: 0, moveY: -127 });
  });

  it('botões do frame: clique esquerdo atira, direito mira, Shift corre, C agacha', () => {
    const raw = createRawInputState();
    const m = kbm();
    raw.mouseButtons = MOUSE_BUTTON.left | MOUSE_BUTTON.right;
    press(raw, 'ShiftLeft', 'KeyC', 'Space', 'KeyR');
    m.update(raw, DT);
    const f = frameOf(m);
    // M8 (fase 7): mais a marca de quadro de jogador.
    expect(f.buttons).toBe(
      BUTTON.fire | BUTTON.ads | BUTTON.sprint | BUTTON.crouch | BUTTON.jump | BUTTON.reload | FRAME_HUMAN,
    );
    expect(m.isDown('crouch')).toBe(true);
    expect(m.wasPressed('jump')).toBe(true);
    m.update(raw, DT);
    expect(m.wasPressed('jump')).toBe(false);
    expect(m.isDown('jump')).toBe(true);
  });

  it('M13 (Q1b): com lockClicks, o clique sem pointer lock não atira até ser solto', () => {
    const raw = createRawInputState();
    const m = kbm({ ...createKeyboardMouseProfile(), lockClicks: true });
    // O clique que pede o lock: sem lock nesta leitura e o botão segurado depois que o lock chega.
    raw.mouseButtons = MOUSE_BUTTON.left;
    m.update(raw, DT);
    expect(m.isDown('fire')).toBe(false);
    raw.pointerLocked = true;
    m.update(raw, DT);
    expect(m.isDown('fire')).toBe(false);
    expect(frameOf(m).buttons & BUTTON.fire).toBe(0);
    // Soltou: o próximo clique, já com o lock, atira.
    raw.mouseButtons = 0;
    m.update(raw, DT);
    raw.mouseButtons = MOUSE_BUTTON.left;
    m.update(raw, DT);
    expect(m.wasPressed('fire')).toBe(true);
    // O lock que chega na MESMA leitura do aperto (o evento veio antes do quadro): o aperto também fica preso.
    const n = kbm({ ...createKeyboardMouseProfile(), lockClicks: true });
    const r2 = createRawInputState();
    n.update(r2, DT);
    r2.mouseButtons = MOUSE_BUTTON.left;
    r2.pointerLocked = true;
    n.update(r2, DT);
    expect(n.isDown('fire')).toBe(false);
    // Sem a opção (o perfil padrão), o clique sem lock vale como antes.
    const plain = kbm();
    raw.pointerLocked = false;
    plain.update(raw, DT);
    expect(plain.isDown('fire')).toBe(true);
  });

  it('Ctrl NUNCA agacha (nem nada) no perfil padrão', () => {
    const raw = createRawInputState();
    const m = kbm();
    press(raw, 'ControlLeft', 'ControlRight');
    m.update(raw, DT);
    // Só a marca de quadro de jogador (M8, fase 7).
    expect(frameOf(m).buttons).toBe(FRAME_HUMAN);
    expect(m.isDown('crouch')).toBe(false);
  });

  it('toque rápido entre dois ticks não se perde (latch até o próximo writeFrame)', () => {
    const raw = createRawInputState();
    const m = kbm();
    press(raw, 'Space');
    m.update(raw, DT / 3);
    release(raw, 'Space');
    m.update(raw, DT / 3);
    const f = frameOf(m, 1);
    expect(f.buttons & BUTTON.jump).toBe(BUTTON.jump);
    expect(frameOf(m, 2).buttons & BUTTON.jump).toBe(0);
  });

  it('mouse gira a câmera só com pointer lock; yaw positivo é para a esquerda', () => {
    const raw = createRawInputState();
    const m = kbm();
    raw.mouseDX = 100;
    raw.mouseDY = -50;
    m.update(raw, DT);
    expect(m.yaw).toBe(0);
    raw.pointerLocked = true;
    m.update(raw, DT);
    const sens = createKeyboardMouseProfile().lookSensitivity;
    expect(m.yaw).toBeCloseTo(-100 * sens, 9);
    expect(m.pitch).toBeCloseTo(50 * sens, 9);
  });

  it('Y invertido e aimScale (a assistência e, desde o M12, o ADS pelo zoom: o botão sozinho não muda nada)', () => {
    const raw = createRawInputState();
    raw.pointerLocked = true;
    raw.mouseDY = 10;
    const sens = createKeyboardMouseProfile().lookSensitivity;
    const inv = kbm({ ...createKeyboardMouseProfile(), invertY: true });
    inv.update(raw, DT);
    expect(inv.pitch).toBeCloseTo(10 * sens, 9);

    const ads = kbm();
    raw.mouseDY = 0;
    raw.mouseDX = 10;
    raw.mouseButtons = MOUSE_BUTTON.right;
    ads.update(raw, DT, 0.5);
    // M12 (fase 6): o mapeador não multiplica mais pelo ADS no aperto (era ×0,7): o `game` manda o do zoom no
    // `aimScale` (`adsLookScale`), seguindo o quanto o ADS já entrou.
    expect(ads.isDown('ads')).toBe(true);
    expect(ads.yaw).toBeCloseTo(-10 * sens * 0.5, 9);
    expect(createKeyboardMouseProfile().adsSensitivityMul).toBe(1);
  });

  it('pitch para no limite e yaw dá a volta', () => {
    const raw = createRawInputState();
    raw.pointerLocked = true;
    const m = kbm();
    raw.mouseDY = -1e6;
    m.update(raw, DT);
    expect(m.pitch).toBe(MAX_PITCH);
    m.setAngles(3.1, 0);
    raw.mouseDY = 0;
    raw.mouseDX = -100;
    m.update(raw, DT);
    expect(m.yaw).toBeLessThan(-3);
    const f = frameOf(m);
    expect(u16ToYaw(f.yaw)).toBeCloseTo(m.yaw + 2 * Math.PI, 3);
    expect(i16ToPitch(f.pitch)).toBeCloseTo(0, 6);
  });

  it('armas: 1-4 absolutas, roda cicla (um passo por frame), Q volta para a anterior', () => {
    const raw = createRawInputState();
    const m = kbm();
    press(raw, 'Digit3');
    m.update(raw, DT);
    expect(m.weapon).toBe(2);
    release(raw, 'Digit3');
    raw.wheel = 1;
    m.update(raw, DT);
    expect(m.weapon).toBe(3);
    m.update(raw, DT);
    expect(m.weapon).toBe(0);
    raw.wheel = -1;
    m.update(raw, DT);
    expect(m.weapon).toBe(3);
    raw.wheel = 0;
    press(raw, 'KeyQ');
    m.update(raw, DT);
    expect(m.weapon).toBe(0);
    m.update(raw, DT);
    expect(m.weapon).toBe(0);
    m.setWeapon(1);
    expect(frameOf(m).weapon).toBe(1);
  });

  it('RF: com os slots com arma, a roda pula os vazios (a tecla direta ainda pede o slot)', () => {
    const raw = createRawInputState();
    const m = kbm();
    // O Royale de faca: a faca (2) e a pistola (1); sem primária (0) e sem granada (3).
    m.setUsableSlots(0b0110);
    m.setWeapon(2);
    raw.wheel = 1;
    m.update(raw, DT);
    expect(m.weapon).toBe(1);
    m.update(raw, DT);
    expect(m.weapon).toBe(2);
    raw.wheel = -1;
    m.update(raw, DT);
    expect(m.weapon).toBe(1);
    // Só a faca: fica nela.
    m.setUsableSlots(0b0100);
    m.setWeapon(2);
    raw.wheel = 1;
    m.update(raw, DT);
    expect(m.weapon).toBe(2);
    raw.wheel = 0;
    // A tecla direta pede o slot (a sim ignora o vazio).
    press(raw, 'Digit1');
    m.update(raw, DT);
    expect(m.weapon).toBe(0);
    release(raw, 'Digit1');
    // Sem máscara (todos), como sempre.
    m.setUsableSlots(0b1111);
    raw.wheel = 1;
    m.update(raw, DT);
    expect(m.weapon).toBe(1);
  });

  it('alternância de agachar e de mirar', () => {
    const raw = createRawInputState();
    const m = kbm({ ...createKeyboardMouseProfile(), toggleCrouch: true });
    press(raw, 'KeyC');
    m.update(raw, DT);
    release(raw, 'KeyC');
    m.update(raw, DT);
    expect(m.isDown('crouch')).toBe(true);
    press(raw, 'KeyC');
    m.update(raw, DT);
    expect(m.isDown('crouch')).toBe(false);
  });

  it('M9 (fase 5, revisão): `release` desliga o ADS alternado (e o guardado); sem alternância, nada de borda falsa', () => {
    const raw = createRawInputState();
    const m = kbm({ ...createKeyboardMouseProfile(), toggleAds: true });
    raw.mouseButtons = MOUSE_BUTTON.right;
    m.update(raw, DT);
    raw.mouseButtons = 0;
    m.update(raw, DT);
    expect(m.isDown('ads')).toBe(true);
    m.release('ads');
    expect(m.isDown('ads')).toBe(false);
    expect(frameOf(m).buttons & BUTTON.ads).toBe(0);
    m.update(raw, DT);
    expect(m.isDown('ads')).toBe(false);
    // O próximo aperto liga de novo (é uma borda de verdade).
    raw.mouseButtons = MOUSE_BUTTON.right;
    m.update(raw, DT);
    expect([m.isDown('ads'), m.wasPressed('ads')]).toEqual([true, true]);
    // Sem alternância: segurado continua segurado (quem chama segura até soltar), e o próximo quadro não inventa outro
    // aperto.
    const h = kbm();
    h.update(raw, DT);
    h.release('ads');
    expect(frameOf(h).buttons & BUTTON.ads).toBe(BUTTON.ads);
    h.update(raw, DT);
    expect([h.isDown('ads'), h.wasPressed('ads')]).toEqual([true, false]);
  });

  it('M12 (fase 6, revisão): começar a correr solta o ADS alternado; o ADS segurado fica', () => {
    const raw = createRawInputState();
    const m = kbm({ ...createKeyboardMouseProfile(), toggleAds: true });
    raw.mouseButtons = MOUSE_BUTTON.right;
    m.update(raw, DT);
    raw.mouseButtons = 0;
    m.update(raw, DT);
    expect(m.isDown('ads')).toBe(true);
    press(raw, 'KeyW', 'ShiftLeft');
    m.update(raw, DT);
    expect(m.isDown('ads')).toBe(false);
    expect(frameOf(m).buttons & (BUTTON.ads | BUTTON.sprint)).toBe(BUTTON.sprint);
    // Segurando o Shift, mirar de novo liga (só a borda da corrida solta).
    raw.mouseButtons = MOUSE_BUTTON.right;
    m.update(raw, DT);
    expect(m.isDown('ads')).toBe(true);
    // Sem alternância, o ADS segurado não é solto pela corrida (a sim decide).
    release(raw, 'ShiftLeft');
    const h = kbm();
    h.update(raw, DT);
    press(raw, 'ShiftLeft');
    h.update(raw, DT);
    expect(h.isDown('ads')).toBe(true);
  });

  it('refino R1 (#79): a corrida alternada solta quando o jogador para de ir para a frente', () => {
    const raw = createRawInputState();
    const m = kbm({ ...createKeyboardMouseProfile(), toggleSprint: true });
    press(raw, 'KeyW', 'ShiftLeft');
    m.update(raw, DT);
    release(raw, 'ShiftLeft');
    m.update(raw, DT);
    expect(m.isDown('sprint')).toBe(true);
    release(raw, 'KeyW');
    m.update(raw, DT);
    press(raw, 'KeyW');
    m.update(raw, DT);
    m.update(raw, DT);
    expect(m.isDown('sprint')).toBe(false);
  });

  it('menu: setas e Enter, com auto-repetição só nas direções', () => {
    const raw = createRawInputState();
    const m = kbm();
    press(raw, 'ArrowDown', 'Enter');
    m.update(raw, DT);
    expect(m.menuPressed('down')).toBe(true);
    expect(m.menuPressed('confirm')).toBe(true);
    let downs = 0;
    let confirms = 0;
    const frames = Math.round((MENU_REPEAT_DELAY_S + 3 * MENU_REPEAT_INTERVAL_S) / DT) + 1;
    for (let i = 0; i < frames; i++) {
      m.update(raw, DT);
      if (m.menuPressed('down')) downs++;
      if (m.menuPressed('confirm')) confirms++;
    }
    expect(downs).toBe(4);
    expect(confirms).toBe(0);
  });

  it('detecta atividade (tela "aperte Enter")', () => {
    const raw = createRawInputState();
    const m = kbm();
    m.update(raw, DT);
    expect(m.active).toBe(false);
    press(raw, 'KeyK');
    m.update(raw, DT);
    expect(m.active).toBe(true);
  });

  it('as setas giram a mira sem pointer lock, com rampa até o giro máximo', () => {
    const raw = createRawInputState();
    const m = kbm();
    const rate = createKeyboardMouseProfile().keyLookRate;
    press(raw, 'ArrowRight');
    m.update(raw, DT);
    // 1º quadro: 35% do giro mais a rampa de 1 quadro em 0,3 s; para a direita o yaw diminui.
    const first = -rate * DT * (0.35 + 0.65 * (DT / 0.3));
    expect(m.yaw).toBeCloseTo(first, 9);
    for (let i = 0; i < 30; i++) m.update(raw, DT);
    const before = m.yaw;
    m.update(raw, DT);
    expect(m.yaw - before).toBeCloseTo(-rate * DT, 9);
    // Soltou: para e a rampa recomeça.
    release(raw, 'ArrowRight');
    const stopped = m.yaw;
    m.update(raw, DT);
    expect(m.yaw).toBe(stopped);
    press(raw, 'ArrowUp');
    m.update(raw, DT);
    expect(m.pitch).toBeCloseTo(rate * DT * (0.35 + 0.65 * (DT / 0.3)), 9);
  });

  it('sem mouse: Ctrl direito ou F atira, Shift direito ou Z mira, Shift esquerdo corre', () => {
    const raw = createRawInputState();
    const m = kbm(createKeyboardMouseProfile({ mouse: false }));
    press(raw, 'ControlRight', 'ShiftRight', 'ShiftLeft');
    m.update(raw, DT);
    const f = frameOf(m);
    expect(f.buttons & BUTTON.fire).not.toBe(0);
    expect(f.buttons & BUTTON.ads).not.toBe(0);
    expect(f.buttons & BUTTON.sprint).not.toBe(0);
    release(raw, 'ControlRight', 'ShiftRight', 'ShiftLeft');
    press(raw, 'KeyF', 'KeyZ');
    m.update(raw, DT);
    const g = frameOf(m, 1);
    expect(g.buttons & BUTTON.fire).not.toBe(0);
    expect(g.buttons & BUTTON.ads).not.toBe(0);
    expect(g.buttons & BUTTON.sprint).toBe(0);
    // Com mouse, o Shift direito continua correndo (e o Ctrl não atira: Ctrl+W fecha a aba).
    const web = kbm();
    web.update(raw, DT);
    release(raw, 'KeyF', 'KeyZ');
    press(raw, 'ControlRight', 'ShiftRight');
    web.update(raw, DT);
    const h = frameOf(web, 2);
    expect(h.buttons & BUTTON.fire).toBe(0);
    expect(h.buttons & BUTTON.sprint).not.toBe(0);
  });
});

describe('controle', () => {
  function pad(profile: ControlProfile = createGamepadProfile()) {
    return createInputMapper({ kind: 'gamepad', index: 1 }, profile);
  }

  function rawWithPad(): RawInputState {
    const raw = createRawInputState();
    raw.gamepads[1]!.connected = true;
    raw.gamepads[1]!.id = 'controle sintético';
    return raw;
  }

  it('lê só o controle do slot; desconectado não age', () => {
    const raw = createRawInputState();
    raw.gamepads[0]!.connected = true;
    raw.gamepads[0]!.buttons[PAD_BUTTON.faceDown] = 1;
    const m = pad();
    m.update(raw, DT);
    expect(m.connected).toBe(false);
    expect(m.isDown('jump')).toBe(false);
    raw.gamepads[1]!.connected = true;
    raw.gamepads[1]!.buttons[PAD_BUTTON.faceDown] = 1;
    m.update(raw, DT);
    expect(m.connected).toBe(true);
    expect(m.isDown('jump')).toBe(true);
  });

  it('zona morta radial e movimento linear depois dela; stick para cima = frente', () => {
    const raw = rawWithPad();
    const m = pad();
    raw.gamepads[1]!.axes[PAD_AXIS.leftX] = 0.1;
    raw.gamepads[1]!.axes[PAD_AXIS.leftY] = -0.1;
    m.update(raw, DT);
    expect(frameOf(m)).toMatchObject({ moveX: 0, moveY: 0 });
    raw.gamepads[1]!.axes[PAD_AXIS.leftX] = 0;
    raw.gamepads[1]!.axes[PAD_AXIS.leftY] = -1;
    m.update(raw, DT);
    expect(frameOf(m)).toMatchObject({ moveX: 0, moveY: 127 });
    raw.gamepads[1]!.axes[PAD_AXIS.leftY] = -0.55; // meio da faixa útil (0,15..0,95)
    m.update(raw, DT);
    expect(frameOf(m).moveY).toBe(64);
  });

  it('mira: curva ~2 e aceleração na borda depois de 0,3 s', () => {
    const raw = rawWithPad();
    const p = createGamepadProfile();
    const half = pad();
    raw.gamepads[1]!.axes[PAD_AXIS.rightX] = 0.55;
    half.update(raw, 1);
    expect(half.yaw).toBeCloseTo(-p.lookSensitivity * 0.25, 6);

    const edge = pad();
    raw.gamepads[1]!.axes[PAD_AXIS.rightX] = 1;
    const rates: number[] = [];
    let last = 0;
    for (let i = 0; i < 60; i++) {
      edge.update(raw, DT);
      rates.push((last - edge.yaw) / DT);
      last = edge.yaw;
    }
    expect(rates[5]).toBeCloseTo(p.lookSensitivity, 6);
    expect(rates[59]).toBeCloseTo(p.lookSensitivity * p.edgeAccelMul, 6);
  });

  it('gatilho analógico vale como botão a partir do limiar', () => {
    const raw = rawWithPad();
    const m = pad();
    raw.gamepads[1]!.buttons[PAD_BUTTON.triggerRight] = 0.3;
    m.update(raw, DT);
    expect(m.isDown('fire')).toBe(false);
    raw.gamepads[1]!.buttons[PAD_BUTTON.triggerRight] = 0.6;
    m.update(raw, DT);
    expect(frameOf(m).buttons & BUTTON.fire).toBe(BUTTON.fire);
  });

  it('botão da esquerda recarrega no toque e interage segurando', () => {
    const raw = rawWithPad();
    const m = pad();
    raw.gamepads[1]!.buttons[PAD_BUTTON.faceLeft] = 1;
    m.update(raw, DT);
    expect(m.isDown('reload')).toBe(true);
    expect(m.isDown('use')).toBe(false);
    for (let i = 0; i < 20; i++) m.update(raw, DT);
    expect(m.isDown('use')).toBe(true);
  });

  it('confirmar/voltar seguem a convenção (baixo na web, direita no Switch); pular é sempre o de baixo', () => {
    const raw = rawWithPad();
    raw.gamepads[1]!.buttons[PAD_BUTTON.faceDown] = 1;
    const web = pad(createGamepadProfile('bottom'));
    const sw = pad(createGamepadProfile('right'));
    web.update(raw, DT);
    sw.update(raw, DT);
    expect(web.menuPressed('confirm')).toBe(true);
    expect(sw.menuPressed('back')).toBe(true);
    expect(sw.menuPressed('confirm')).toBe(false);
    expect(web.isDown('jump') && sw.isDown('jump')).toBe(true);
  });

  it('D-pad e analógico esquerdo navegam o menu', () => {
    const raw = rawWithPad();
    const m = pad();
    raw.gamepads[1]!.axes[PAD_AXIS.leftX] = 0.9;
    m.update(raw, DT);
    expect(m.menuPressed('right')).toBe(true);
    raw.gamepads[1]!.axes[PAD_AXIS.leftX] = 0;
    raw.gamepads[1]!.buttons[PAD_BUTTON.dpadUp] = 1;
    m.update(raw, DT);
    expect(m.menuPressed('up')).toBe(true);
    expect(m.menuPressed('right')).toBe(false);
  });
});

describe('toque', () => {
  function touchRaw(): RawInputState {
    const raw = createRawInputState();
    raw.surfaceWidth = 1334;
    raw.surfaceHeight = 750;
    raw.pixelRatio = 2;
    return raw;
  }

  function finger(raw: RawInputState, slot: number, id: number, x: number, y: number, startX = x, startY = y): void {
    Object.assign(raw.touches[slot]!, { active: true, id, x, y, startX, startY });
  }

  it('M13 (Q1b, revisão): o USAR só vale segurado no raio (0,12 s) ou num toque curto; o arrasto que sai dele mira', () => {
    // O USAR em (300, 216) px de layout do canto de baixo à direita × DPR 2: (734, 318) numa tela de 1334×750.
    const ux = 1334 - 600;
    const uy = 750 - 432;
    // Toque curto dentro: um aperto (e só ele) no quadro em que solta.
    let raw = touchRaw();
    let m = createInputMapper({ kind: 'touch' }, createTouchProfile());
    finger(raw, 0, 1, ux, uy);
    m.update(raw, DT);
    expect(m.isDown('use')).toBe(false);
    raw.touches[0]!.active = false;
    m.update(raw, DT);
    expect(m.wasPressed('use')).toBe(true);
    m.update(raw, DT);
    expect(m.isDown('use')).toBe(false);
    // Segurando: vale depois de 0,12 s e continua (consertar, plantar, levantar).
    raw = touchRaw();
    m = createInputMapper({ kind: 'touch' }, createTouchProfile());
    finger(raw, 0, 2, ux, uy);
    for (let i = 0; i < 6; i++) m.update(raw, DT);
    expect(m.isDown('use')).toBe(false);
    for (let i = 0; i < 3; i++) m.update(raw, DT);
    expect(m.isDown('use')).toBe(true);
    // O polegar que começa no USAR e sai do raio antes: mira, sem apertar nada.
    raw = touchRaw();
    m = createInputMapper({ kind: 'touch' }, createTouchProfile());
    finger(raw, 0, 3, ux, uy);
    m.update(raw, DT);
    const yaw0 = m.yaw;
    finger(raw, 0, 3, ux - 100, uy, ux, uy);
    m.update(raw, DT);
    finger(raw, 0, 3, ux - 160, uy, ux, uy);
    m.update(raw, DT);
    expect(m.yaw).not.toBe(yaw0);
    raw.touches[0]!.active = false;
    m.update(raw, DT);
    expect(m.wasPressed('use')).toBe(false);
    expect(m.isDown('use')).toBe(false);
    // O USAR apagado (o aviso sumiu: `hidden` 2) não aceita o toque curto.
    const fit = createTouchFit();
    const p = createTouchProfile({ ...DEFAULT_TOUCH_LAYOUT, fit });
    raw = touchRaw();
    m = createInputMapper({ kind: 'touch' }, p);
    finger(raw, 0, 4, ux, uy);
    m.update(raw, DT);
    fit.hidden[touchControlIndex('use')] = 2;
    raw.touches[0]!.active = false;
    m.update(raw, DT);
    expect(m.wasPressed('use')).toBe(false);
  });

  it('joystick nasce onde o dedo encosta na metade esquerda', () => {
    const raw = touchRaw();
    const m = createInputMapper({ kind: 'touch' }, createTouchProfile());
    finger(raw, 0, 7, 300, 500);
    m.update(raw, DT);
    expect(m.touchJoystick).toMatchObject({ active: true, baseX: 300, baseY: 500 });
    expect(frameOf(m)).toMatchObject({ moveX: 0, moveY: 0 });
    // Raio 60 px de layout × DPR 2 = 120 px reais: arrastar 120 para cima = frente total.
    finger(raw, 0, 7, 300, 380, 300, 500);
    m.update(raw, DT);
    expect(frameOf(m)).toMatchObject({ moveX: 0, moveY: 127 });
    finger(raw, 0, 7, 600, 500, 300, 500);
    m.update(raw, DT);
    expect(frameOf(m)).toMatchObject({ moveX: 127, moveY: 0 });
    // M12 (fase 6): passando do raio, a base vem atrás do dedo (base = dedo − direção·raio; o pino fica no dedo).
    expect(m.touchJoystick).toMatchObject({ baseX: 480, baseY: 500, knobX: 600, knobY: 500 });
    raw.touches[0]!.active = false;
    m.update(raw, DT);
    expect(m.touchJoystick.active).toBe(false);
    expect(frameOf(m).moveX).toBe(0);
  });

  it('M2 (fase 6e): o joystick até a borda e para a frente corre; no meio, ou de lado, não', () => {
    const raw = touchRaw();
    const m = createInputMapper({ kind: 'touch' }, createTouchProfile());
    finger(raw, 0, 7, 300, 500);
    m.update(raw, DT);
    // Frente total (120 px reais = o raio): corre.
    finger(raw, 0, 7, 300, 380, 300, 500);
    m.update(raw, DT);
    expect(frameOf(m).buttons & BUTTON.sprint).toBe(BUTTON.sprint);
    // Meio caminho: anda.
    finger(raw, 0, 7, 300, 440, 300, 500);
    m.update(raw, DT);
    expect(frameOf(m).buttons & BUTTON.sprint).toBe(0);
    // Borda, mas de lado: anda.
    finger(raw, 0, 7, 420, 500, 300, 500);
    m.update(raw, DT);
    expect(frameOf(m).buttons & BUTTON.sprint).toBe(0);
  });

  it('M12 (fase 6): a base que segue o dedo: voltar freia na hora e o dedo longe segue correndo', () => {
    const raw = touchRaw();
    const m = createInputMapper({ kind: 'touch' }, createTouchProfile());
    finger(raw, 0, 7, 300, 500);
    m.update(raw, DT);
    // O dedo vai 300 px para cima (2,5 raios): a base sobe junto até ficar a 1 raio (120 px reais) dele.
    finger(raw, 0, 7, 300, 200, 300, 500);
    m.update(raw, DT);
    expect(m.touchJoystick).toMatchObject({ baseX: 300, baseY: 320, knobX: 300, knobY: 200 });
    expect(frameOf(m).buttons & BUTTON.sprint).toBe(BUTTON.sprint);
    // Voltando só 60 px (meio raio), o bobo já anda pela metade (antes ainda correria: 240 px da base parada).
    finger(raw, 0, 7, 300, 260, 300, 500);
    m.update(raw, DT);
    expect(m.touchJoystick).toMatchObject({ baseX: 300, baseY: 320 });
    const f = frameOf(m);
    expect(f.buttons & BUTTON.sprint).toBe(0);
    // (60 − 16) / (120 − 16) = 0,42 da frente.
    expect(f.moveY).toBe(Math.round(((60 - 16) / (120 - 16)) * 127));
    // O dedo novo nasce outra base onde encostou.
    raw.touches[0]!.active = false;
    m.update(raw, DT);
    finger(raw, 0, 8, 400, 450);
    m.update(raw, DT);
    expect(m.touchJoystick).toMatchObject({ baseX: 400, baseY: 450 });
  });

  it('M12 (fase 6): o PULO e o ADS também miram ao arrastar; o ADS alterna e o botão fica aceso', () => {
    const raw = touchRaw();
    const p = createTouchProfile();
    expect(p.toggleAds).toBe(true);
    const m = createInputMapper({ kind: 'touch' }, p);
    // ADS: centro a (224, 56) px de layout do canto inferior direito.
    const ax = 1334 - 224 * 2;
    const ay = 750 - 56 * 2;
    finger(raw, 2, 4, ax, ay);
    m.update(raw, DT);
    expect(m.isDown('ads')).toBe(true);
    finger(raw, 2, 4, ax - 30, ay, ax, ay);
    m.update(raw, DT);
    expect(m.yaw).toBeCloseTo(30 * (p.lookSensitivity / 2), 9);
    // Soltou: o ADS continua (alternância) e o botão aceso.
    raw.touches[2]!.active = false;
    m.update(raw, DT);
    expect(m.isDown('ads')).toBe(true);
    expect(m.isTouchControlDown('ads')).toBe(true);
    expect(m.isTouchControlDown('fire')).toBe(false);
    // Outro toque desliga.
    finger(raw, 2, 5, ax, ay);
    m.update(raw, DT);
    raw.touches[2]!.active = false;
    m.update(raw, DT);
    expect(m.isDown('ads')).toBe(false);
    expect(m.isTouchControlDown('ads')).toBe(false);
    // PULO: centro a (56, 56); arrastar para cima mira para cima.
    const jx = 1334 - 56 * 2;
    const jy = 750 - 56 * 2;
    const pitch0 = m.pitch;
    finger(raw, 1, 6, jx, jy);
    m.update(raw, DT);
    expect(m.wasPressed('jump')).toBe(true);
    finger(raw, 1, 6, jx, jy - 20, jx, jy);
    m.update(raw, DT);
    expect(m.pitch).toBeGreaterThan(pitch0);
  });

  it('arrastar na metade direita mira (em px de layout)', () => {
    const raw = touchRaw();
    const p = createTouchProfile();
    const m = createInputMapper({ kind: 'touch' }, p);
    finger(raw, 0, 1, 900, 300);
    m.update(raw, DT);
    finger(raw, 0, 1, 940, 300, 900, 300);
    m.update(raw, DT);
    expect(m.yaw).toBeCloseTo(-20 * p.lookSensitivity, 6);
  });

  it('botão de tiro atira e também mira enquanto o dedo arrasta', () => {
    const raw = touchRaw();
    const m = createInputMapper({ kind: 'touch' }, createTouchProfile());
    // Tiro: centro a (140, 100) px de layout do canto inferior direito.
    const fx = 1334 - 140 * 2;
    const fy = 750 - 100 * 2;
    finger(raw, 3, 9, fx, fy);
    m.update(raw, DT);
    expect(m.isDown('fire')).toBe(true);
    expect(m.isTouchControlDown('fire')).toBe(true);
    finger(raw, 3, 9, fx - 30, fy, fx, fy);
    m.update(raw, DT);
    expect(m.yaw).toBeGreaterThan(0);
    expect(frameOf(m).buttons & BUTTON.fire).toBe(BUTTON.fire);
  });

  it('toque na margem morta da borda é ignorado; pausa tem botão próprio', () => {
    const raw = touchRaw();
    const m = createInputMapper({ kind: 'touch' }, createTouchProfile());
    finger(raw, 0, 1, 10, 400);
    m.update(raw, DT);
    expect(m.touchJoystick.active).toBe(false);
    finger(raw, 1, 2, 1334 - 112, 112);
    m.update(raw, DT);
    expect(m.wasPressed('pause')).toBe(true);
  });

  it('canhoto espelha: joystick na metade direita', () => {
    const raw = touchRaw();
    const base = createTouchProfile();
    const m = createInputMapper({ kind: 'touch' }, createTouchProfile({ ...base.touch!, leftHanded: true }));
    finger(raw, 0, 1, 1000, 400);
    m.update(raw, DT);
    expect(m.touchJoystick.active).toBe(true);
  });
});

describe('determinismo', () => {
  it('a mesma sequência de estados brutos dá os mesmos bytes de InputFrame', () => {
    function run(): Uint8Array {
      const raw = createRawInputState();
      raw.pointerLocked = true;
      raw.gamepads[0]!.connected = true;
      const a = kbm();
      const b = createInputMapper({ kind: 'gamepad', index: 0 }, createGamepadProfile());
      const w = new BitWriter((240 * 2 * INPUT_FRAME_BITS) / 8);
      const f = createInputFrame();
      let x = 12345;
      for (let tick = 0; tick < 240; tick++) {
        // Pseudoaleatório fixo (LCG) só para variar o estado bruto.
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        raw.keys[keyIndex('KeyW')] = x & 1;
        raw.keys[keyIndex('KeyA')] = (x >>> 1) & 1;
        raw.mouseButtons = (x >>> 2) & 3;
        raw.mouseDX = ((x >>> 4) & 31) - 16;
        raw.mouseDY = ((x >>> 9) & 15) - 8;
        raw.gamepads[0]!.axes[PAD_AXIS.rightX] = (((x >>> 13) & 255) - 128) / 128;
        raw.gamepads[0]!.buttons[PAD_BUTTON.triggerRight] = ((x >>> 21) & 7) / 7;
        a.update(raw, DT);
        b.update(raw, DT);
        a.writeFrame(f, tick);
        writeInputFrame(w, f);
        b.writeFrame(f, tick);
        writeInputFrame(w, f);
      }
      return w.bytes();
    }
    expect(run()).toEqual(run());
  });

  it('seq dá a volta em u16', () => {
    const m = kbm();
    expect(frameOf(m, 65536 + 5).seq).toBe(5);
  });
});

describe('M8 (fase 6): o aviso e a roda das ordens no mesmo botão', () => {
  it('o toque curto do meio dá o aviso ao soltar; segurando, a roda abre e o aviso não sai', () => {
    const raw = createRawInputState();
    const m = kbm();
    // Toque curto: nada enquanto aperta; o aviso no quadro depois de soltar.
    raw.mouseButtons = MOUSE_BUTTON.middle;
    m.update(raw, DT);
    expect(frameOf(m, 1).buttons & BUTTON.ping).toBe(0);
    raw.mouseButtons = 0;
    m.update(raw, DT);
    expect(frameOf(m, 2).buttons & BUTTON.ping).toBe(BUTTON.ping);
    expect(m.isDown('orders')).toBe(false);
    // Segurando além do `holdS`: a roda (as ordens) abaixa; soltando, nada de aviso.
    raw.mouseButtons = MOUSE_BUTTON.middle;
    for (let i = 0; i < 30; i++) m.update(raw, DT);
    expect(m.isDown('orders')).toBe(true);
    raw.mouseButtons = 0;
    m.update(raw, DT);
    expect(m.isDown('orders')).toBe(false);
    expect(frameOf(m, 3).buttons & BUTTON.ping).toBe(0);
  });
});
