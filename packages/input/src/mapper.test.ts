import { BitWriter, i16ToPitch, u16ToYaw } from '@boboforces/shared';
import { describe, expect, it } from 'vitest';
import { BUTTON, FRAME_HUMAN, MELEE_SLOT } from './actions.ts';
import { SPRINT_ASSIST } from './sprint-assist.ts';
import { createInputFrame, INPUT_FRAME_BITS, writeInputFrame, type InputFrame } from './frame.ts';
import { keyIndex, type KeyCode } from './keys.ts';
import {
  createInputMapper,
  MAX_PITCH,
  MENU_REPEAT_DELAY_S,
  MENU_REPEAT_INTERVAL_S,
  PRIMARY_DIRECT_BASE,
  PRIMARY_HOLD_FRAMES,
  USE_READY,
} from './mapper.ts';
import { pad as ctl } from './bindings.ts';
import {
  createGamepadProfile,
  createKeyboardMouseProfile,
  createTouchProfile,
  isContextualUse,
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

  describe('M14: os pedidos de arma (um por slot)', () => {
    const n = PRIMARY_HOLD_FRAMES;
    /** Os valores do `primary` nos próximos `count` quadros, sem as repetições seguidas: [valor, quantos]. */
    const runs = (m: ReturnType<typeof kbm>, count: number): [number, number][] => {
      const out: [number, number][] = [];
      for (let i = 0; i < count; i++) {
        const p = frameOf(m, i).primary;
        const last = out[out.length - 1];
        if (last && last[0] === p) last[1]++;
        else out.push([p, 1]);
      }
      return out;
    };

    it('sem confirmação: cada slot sai uma vez, na vez dele, e o último fica no quadro', () => {
      const m = kbm();
      m.requestWeapon(2, 47);
      m.requestWeapon(0, 33);
      m.requestWeapon(1, 39);
      expect(runs(m, n * 5)).toEqual([
        [33, n],
        [39, n],
        [47, n * 3],
      ]);
      expect([0, 1, 2].map((s) => m.requestedWeapon(s))).toEqual([33, 39, 47]);
    });

    it('o setPrimary no mesmo quadro ou no meio da fila é o pedido da primária: nenhum some', () => {
      const m = kbm();
      m.setPrimary(5);
      m.requestWeapon(1, 39);
      m.requestWeapon(2, 47);
      expect(runs(m, n + 3)).toEqual([
        [5, n],
        [39, 3],
      ]);
      // No meio da vez da secundária: ela acaba, o corpo a corpo vai, e a primária nova depois.
      m.setPrimary(33);
      expect(runs(m, n * 3)).toEqual([
        [39, n - 3],
        [47, n],
        [33, n + 3],
      ]);
    });

    it('o pedido novo do mesmo slot substitui o velho: 15 primárias na roda não fazem fila', () => {
      const m = kbm();
      m.requestWeapon(2, 47);
      for (let c = 1; c <= 15; c++) m.setPrimary(c);
      expect(runs(m, n * 3)).toEqual([
        [15, n],
        [47, n * 2],
      ]);
      // E o que estava saindo dá a vez já.
      m.setPrimary(8);
      frameOf(m);
      m.setPrimary(9);
      expect(frameOf(m).primary).toBe(9);
    });

    it('com a confirmação: repete até a sim mostrar a escolha, para no 0 e volta se ela mudar', () => {
      const m = kbm();
      m.confirmWeapons(0, 255, 255);
      m.setPrimary(33);
      m.requestWeapon(1, 39);
      expect(runs(m, n * 4)).toEqual([
        [33, n],
        [39, n],
        [33, n],
        [39, n],
      ]);
      m.confirmWeapons(32, 255, 255);
      expect(runs(m, n * 2)).toEqual([[39, n * 2]]);
      m.confirmWeapons(32, 38, 255);
      expect(runs(m, 5)).toEqual([[0, 5]]);
      // Um pedido velho que chegou atrasado ao host: a escolha volta a ser a do jogador.
      m.confirmWeapons(4, 38, 255);
      expect(frameOf(m).primary).toBe(33);
      // O que a sim já tem não vai.
      m.confirmWeapons(32, 38, 255);
      m.setPrimary(33);
      expect(runs(m, 5)).toEqual([[0, 5]]);
    });

    it('o 0 e as compras valem na hora: a compra segura os pedidos, o 0 esquece todos', () => {
      const m = kbm();
      m.confirmWeapons(0, 255, 255);
      m.requestWeapon(1, 39);
      m.setPrimary(PRIMARY_DIRECT_BASE + 3);
      expect(m.primary).toBe(PRIMARY_DIRECT_BASE + 3);
      expect(runs(m, n * 2)).toEqual([[PRIMARY_DIRECT_BASE + 3, n * 2]]);
      m.setPrimary(0);
      expect(m.primary).toBe(0);
      expect(runs(m, n)).toEqual([[0, n]]);
      expect(m.requestedWeapon(1)).toBe(0);
      // Slot que não existe: nada.
      m.requestWeapon(3, 8);
      expect(frameOf(m).primary).toBe(0);
    });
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

  it.each([false, true])(
    'refino R1 (#79) e M13 (C1): a corrida alternada aguenta a parada curta; a longa e de lado soltam (2 toques: %s)',
    (doubleTap) => {
      const raw = createRawInputState();
      const m = kbm({ ...createKeyboardMouseProfile(), toggleSprint: true, sprintDoubleTap: doubleTap });
      const run = (frames: number): void => {
        for (let i = 0; i < frames; i++) m.update(raw, DT);
      };
      press(raw, 'KeyW', 'ShiftLeft');
      m.update(raw, DT);
      release(raw, 'ShiftLeft');
      m.update(raw, DT);
      expect(m.isDown('sprint')).toBe(true);
      // Parada curta (0,25 s): de volta para a frente, segue correndo.
      release(raw, 'KeyW');
      run(15);
      press(raw, 'KeyW');
      run(2);
      expect(m.isDown('sprint')).toBe(true);
      // Parada longa (passa de `graceS`): cai.
      release(raw, 'KeyW');
      run(Math.ceil(SPRINT_ASSIST.graceS / DT) + 2);
      press(raw, 'KeyW');
      run(2);
      expect(m.isDown('sprint')).toBe(false);
      // De lado, sem frente: um instante (a diagonal que solta o W antes do D) não derruba; mais de `sideDropS`, cai.
      press(raw, 'ShiftLeft');
      m.update(raw, DT);
      release(raw, 'ShiftLeft', 'KeyW');
      press(raw, 'KeyD');
      m.update(raw, DT);
      release(raw, 'KeyD');
      m.update(raw, DT);
      press(raw, 'KeyW');
      run(2);
      expect(m.isDown('sprint')).toBe(true);
      release(raw, 'KeyW');
      press(raw, 'KeyD');
      run(Math.ceil(SPRINT_ASSIST.sideDropS / DT) + 2);
      expect(m.isDown('sprint')).toBe(false);
      // Na parada curta, mirar derruba (correndo um tempo antes: o W curto seria o 1º de dois toques).
      release(raw, 'KeyD');
      press(raw, 'KeyW', 'ShiftLeft');
      m.update(raw, DT);
      release(raw, 'ShiftLeft');
      run(20);
      release(raw, 'KeyW');
      m.update(raw, DT);
      raw.mouseButtons = MOUSE_BUTTON.right;
      m.update(raw, DT);
      raw.mouseButtons = 0;
      press(raw, 'KeyW');
      run(2);
      expect(m.isDown('sprint')).toBe(false);
    },
  );

  it('M13 (C1): dois toques no W correm; a parada curta mantém; a longa, o ADS e o agachar derrubam', () => {
    const raw = createRawInputState();
    const m = kbm();
    const run = (frames: number): void => {
      for (let i = 0; i < frames; i++) m.update(raw, DT);
    };
    const doubleTap = (): void => {
      press(raw, 'KeyW');
      run(4);
      release(raw, 'KeyW');
      run(6);
      press(raw, 'KeyW');
      m.update(raw, DT);
    };
    // Um toque só não corre; dois, sim (e o bit vai no quadro).
    press(raw, 'KeyW');
    run(10);
    expect(m.isDown('sprint')).toBe(false);
    release(raw, 'KeyW');
    run(30);
    doubleTap();
    expect(m.isDown('sprint')).toBe(true);
    expect(frameOf(m).buttons & BUTTON.sprint).toBe(BUTTON.sprint);
    run(30);
    expect(m.isDown('sprint')).toBe(true);
    // Parada curta: volta correndo sem tocar de novo (o 2º toque cai fora da janela, mas a corrida estava guardada).
    release(raw, 'KeyW');
    run(20);
    press(raw, 'KeyW');
    run(3);
    expect(m.isDown('sprint')).toBe(true);
    // Parada longa: cai.
    release(raw, 'KeyW');
    run(Math.ceil(SPRINT_ASSIST.graceS / DT) + 2);
    press(raw, 'KeyW');
    run(3);
    expect(m.isDown('sprint')).toBe(false);
    // O ADS derruba.
    release(raw, 'KeyW');
    run(30);
    doubleTap();
    raw.mouseButtons = MOUSE_BUTTON.right;
    m.update(raw, DT);
    raw.mouseButtons = 0;
    run(3);
    expect(m.isDown('sprint')).toBe(false);
    // O agachar derruba.
    release(raw, 'KeyW');
    run(30);
    doubleTap();
    press(raw, 'KeyC');
    m.update(raw, DT);
    release(raw, 'KeyC');
    run(3);
    expect(m.isDown('sprint')).toBe(false);
    // O Shift manda: apertar e soltar volta a andar.
    release(raw, 'KeyW');
    run(30);
    doubleTap();
    press(raw, 'ShiftLeft');
    m.update(raw, DT);
    release(raw, 'ShiftLeft');
    run(2);
    expect(m.isDown('sprint')).toBe(false);
    // Dois toques lentos (passa de `doubleTapS` entre eles) não correm.
    release(raw, 'KeyW');
    run(30);
    press(raw, 'KeyW');
    run(4);
    release(raw, 'KeyW');
    run(Math.ceil(SPRINT_ASSIST.doubleTapS / DT) + 2);
    press(raw, 'KeyW');
    run(2);
    expect(m.isDown('sprint')).toBe(false);
  });

  it('M13 (C1): sem o ajuste, os dois toques não correm; no toque, nunca', () => {
    const raw = createRawInputState();
    const m = kbm({ ...createKeyboardMouseProfile(), sprintDoubleTap: false });
    press(raw, 'KeyW');
    m.update(raw, DT);
    release(raw, 'KeyW');
    m.update(raw, DT);
    press(raw, 'KeyW');
    m.update(raw, DT);
    expect(m.isDown('sprint')).toBe(false);
    expect(createTouchProfile().sprintDoubleTap).toBeUndefined();
  });

  it('M13 (C1): a faca põe a faca na mão e, com ela na mão, volta para a de antes (sem faca, nada)', () => {
    const raw = createRawInputState();
    const m = kbm();
    m.setWeapon(1);
    press(raw, 'KeyV');
    m.update(raw, DT);
    expect(m.weapon).toBe(MELEE_SLOT);
    expect(frameOf(m).weapon).toBe(MELEE_SLOT);
    release(raw, 'KeyV');
    m.update(raw, DT);
    press(raw, 'KeyV');
    m.update(raw, DT);
    expect(m.weapon).toBe(1);
    release(raw, 'KeyV');
    m.update(raw, DT);
    // A de antes sem arma (o Zombies sem primária): a pistola, não a granada.
    m.setUsableSlots(0b1110);
    m.setWeapon(0);
    m.setWeapon(MELEE_SLOT);
    press(raw, 'KeyV');
    m.update(raw, DT);
    expect(m.weapon).toBe(1);
    release(raw, 'KeyV');
    m.update(raw, DT);
    // Só faca e granada (o Royale de faca): com a faca na mão, fica.
    m.setUsableSlots(0b1100);
    m.setWeapon(3);
    m.setWeapon(MELEE_SLOT);
    m.setWeapon(0);
    m.setWeapon(MELEE_SLOT);
    press(raw, 'KeyV');
    m.update(raw, DT);
    expect(m.weapon).toBe(MELEE_SLOT);
    release(raw, 'KeyV');
    m.update(raw, DT);
    // Caído (o `game` deixa usável só a da mão): o botão não muda o pedido.
    m.setUsableSlots(1 << 1);
    m.setWeapon(1);
    press(raw, 'KeyV');
    m.update(raw, DT);
    expect(m.weapon).toBe(1);
    release(raw, 'KeyV');
    m.update(raw, DT);
    // Sem faca no loadout: o botão não troca nada.
    m.setUsableSlots(0b0011);
    m.setWeapon(1);
    press(raw, 'KeyV');
    m.update(raw, DT);
    expect(m.weapon).toBe(1);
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

  it('M13 (C1): perto de algo, com a recarga inútil (tap), o toque é o usar sem recarregar; longe, recarrega', () => {
    const raw = rawWithPad();
    const m = pad();
    const left = (v: number): void => void (raw.gamepads[1]!.buttons[PAD_BUTTON.faceLeft] = v);
    m.setUseReady(USE_READY.tap);
    left(1);
    m.update(raw, DT);
    expect(m.wasPressed('use')).toBe(true);
    expect(m.isDown('reload')).toBe(false);
    left(0);
    m.update(raw, DT);
    // O toque de 1 quadro chega ao próximo InputFrame (a sim compra na borda) e a recarga não.
    expect(frameOf(m).buttons & (BUTTON.use | BUTTON.reload)).toBe(BUTTON.use);
    expect(frameOf(m).buttons & BUTTON.use).toBe(0);
    // Longe de tudo: recarrega no toque, como sempre.
    m.setUseReady(USE_READY.none);
    left(1);
    m.update(raw, DT);
    expect(m.wasPressed('reload')).toBe(true);
    expect(m.isDown('use')).toBe(false);
    left(0);
    m.update(raw, DT);
    frameOf(m);
    // Segurando no `tap`: o usar desde o aperto (consertar, levantar), sem esperar o `holdS`.
    m.setUseReady(USE_READY.tap);
    left(1);
    for (let i = 0; i < 30; i++) {
      m.update(raw, DT);
      expect(m.isDown('use')).toBe(true);
      expect(m.isDown('reload')).toBe(false);
    }
    // O papel é decidido na descida: a plaquinha que apaga no meio não vira recarga.
    m.setUseReady(USE_READY.none);
    m.update(raw, DT);
    expect(m.isDown('use')).toBe(true);
    expect(m.wasPressed('reload')).toBe(false);
    left(0);
    m.update(raw, DT);
    // E o aperto que começou longe continua recarga quando a plaquinha acende (e usa segurando, como sempre).
    left(1);
    m.update(raw, DT);
    m.setUseReady(USE_READY.tap);
    m.update(raw, DT);
    expect(m.isDown('reload')).toBe(true);
    expect(m.isDown('use')).toBe(false);
  });

  it('M13 (C1): perto, com a recarga útil (hold), o toque recarrega ao soltar e segurar usa, nunca os dois', () => {
    const raw = rawWithPad();
    const m = pad();
    const left = (v: number): void => void (raw.gamepads[1]!.buttons[PAD_BUTTON.faceLeft] = v);
    const holdFrames = Math.ceil(createGamepadProfile().holdS / DT);
    m.setUseReady(USE_READY.hold);
    // O toque curto: nada na descida; a recarga ao soltar (e no quadro), sem usar.
    left(1);
    m.update(raw, DT);
    m.update(raw, DT);
    expect(m.isDown('reload') || m.isDown('use')).toBe(false);
    expect(frameOf(m).buttons & (BUTTON.use | BUTTON.reload)).toBe(0);
    left(0);
    m.update(raw, DT);
    expect(m.wasPressed('reload')).toBe(true);
    expect(frameOf(m).buttons & (BUTTON.use | BUTTON.reload)).toBe(BUTTON.reload);
    // Segurando: o usar depois do `holdS`, e soltar não recarrega.
    left(1);
    let reloads = 0;
    for (let i = 0; i < holdFrames + 5; i++) {
      m.update(raw, DT);
      if (m.isDown('reload')) reloads++;
    }
    expect(m.isDown('use')).toBe(true);
    left(0);
    m.update(raw, DT);
    if (m.wasPressed('reload')) reloads++;
    expect(reloads).toBe(0);
    expect(frameOf(m).buttons & BUTTON.reload).toBe(0);
  });

  it('M13 (C1): o usar remapeado sozinho num botão não divide nada; no teclado, o E e o R seguem separados', () => {
    const raw = rawWithPad();
    const base = createGamepadProfile();
    const m = pad({ ...base, game: { ...base.game, reload: [ctl('faceUp')] } });
    m.setUseReady(USE_READY.tap);
    raw.gamepads[1]!.buttons[PAD_BUTTON.faceLeft] = 1;
    m.update(raw, DT);
    // Segurado e sem dividir: só depois do `holdS`, como antes.
    expect(m.isDown('use')).toBe(false);
    expect(isContextualUse(base, base.game.use![0]!)).toBe(true);
    const kb = createKeyboardMouseProfile();
    expect(isContextualUse(kb, kb.game.use![0]!)).toBe(false);
  });

  it('M13 (C1): dois toques no analógico ligam a corrida alternada; a parada curta mantém', () => {
    const raw = rawWithPad();
    const m = pad({ ...createGamepadProfile(), toggleSprint: true });
    const stick = (y: number): void => void (raw.gamepads[1]!.axes[PAD_AXIS.leftY] = y);
    const run = (frames: number): void => {
      for (let i = 0; i < frames; i++) m.update(raw, DT);
    };
    stick(-1);
    run(5);
    stick(0);
    run(5);
    stick(-1);
    run(2);
    expect(m.isDown('sprint')).toBe(true);
    stick(0);
    run(12);
    stick(-1);
    run(2);
    expect(m.isDown('sprint')).toBe(true);
    // O L3 desliga o alternado, como sempre.
    raw.gamepads[1]!.buttons[PAD_BUTTON.stickLeft] = 1;
    m.update(raw, DT);
    raw.gamepads[1]!.buttons[PAD_BUTTON.stickLeft] = 0;
    run(2);
    expect(m.isDown('sprint')).toBe(false);
  });

  it('M13 (C1): os falsos dois toques não correm (girar pela borda, andar e parar, W → A → W) nem soltam o ADS', () => {
    const run = (m: ReturnType<typeof pad>, raw: RawInputState, frames: number): void => {
      for (let i = 0; i < frames; i++) m.update(raw, DT);
    };
    // O analógico: frente → lado pela borda (0,1 s) → frente, com o ADS alternado ligado.
    const raw = rawWithPad();
    const p = raw.gamepads[1]!;
    const m = pad({ ...createGamepadProfile(), toggleSprint: true, toggleAds: true });
    p.buttons[PAD_BUTTON.triggerLeft] = 1;
    m.update(raw, DT);
    p.buttons[PAD_BUTTON.triggerLeft] = 0;
    p.axes[PAD_AXIS.leftY] = -1;
    run(m, raw, 5);
    p.axes[PAD_AXIS.leftY] = 0;
    p.axes[PAD_AXIS.leftX] = 1;
    run(m, raw, 6);
    p.axes[PAD_AXIS.leftX] = 0;
    p.axes[PAD_AXIS.leftY] = -1;
    run(m, raw, 2);
    expect(m.isDown('sprint')).toBe(false);
    expect(m.isDown('ads')).toBe(true);
    // 5 s andando, solta 0,2 s, volta.
    p.axes[PAD_AXIS.leftY] = -0.85;
    run(m, raw, 300);
    p.axes[PAD_AXIS.leftY] = 0;
    run(m, raw, 12);
    p.axes[PAD_AXIS.leftY] = -0.85;
    run(m, raw, 2);
    expect(m.isDown('sprint')).toBe(false);
    // No teclado: o mesmo andar e parar, e o W → A (0,15 s) → W com o W curto.
    const kraw = createRawInputState();
    const k = kbm();
    press(kraw, 'KeyW');
    for (let i = 0; i < 300; i++) k.update(kraw, DT);
    release(kraw, 'KeyW');
    for (let i = 0; i < 12; i++) k.update(kraw, DT);
    press(kraw, 'KeyW');
    k.update(kraw, DT);
    expect(k.isDown('sprint')).toBe(false);
    for (let i = 0; i < 3; i++) k.update(kraw, DT);
    release(kraw, 'KeyW');
    press(kraw, 'KeyA');
    for (let i = 0; i < 9; i++) k.update(kraw, DT);
    release(kraw, 'KeyA');
    press(kraw, 'KeyW');
    k.update(kraw, DT);
    expect(k.isDown('sprint')).toBe(false);
  });

  it('M13 (C1): o analógico na pausa (dt 0) não liga a corrida, e a volta da pausa zera os dois toques', () => {
    const raw = rawWithPad();
    const p = raw.gamepads[1]!;
    const m = pad();
    for (const y of [-1, 0, -1, 0, -1, 0]) {
      p.axes[PAD_AXIS.leftY] = y;
      m.update(raw, 0);
    }
    for (let i = 0; i < 180; i++) m.update(raw, 0);
    m.holdUntilReleased();
    expect(frameOf(m).buttons & BUTTON.sprint).toBe(0);
    p.axes[PAD_AXIS.leftY] = -0.8;
    for (let i = 0; i < 5; i++) m.update(raw, DT);
    expect(m.isDown('sprint')).toBe(false);
    // Correndo pelos dois toques no segurar, a pausa derruba a corrida (o jogador toca de novo).
    p.axes[PAD_AXIS.leftY] = 0;
    for (let i = 0; i < 30; i++) m.update(raw, DT);
    for (const y of [-1, 0, -1]) {
      p.axes[PAD_AXIS.leftY] = y;
      for (let i = 0; i < 4; i++) m.update(raw, DT);
    }
    expect(m.isDown('sprint')).toBe(true);
    m.holdUntilReleased();
    expect(frameOf(m).buttons & BUTTON.sprint).toBe(0);
    m.update(raw, DT);
    expect(m.isDown('sprint')).toBe(false);
  });

  it('M13 (C1): holdUntilReleased: o A do Continuar não pula nem fica no quadro; a corrida alternada fica', () => {
    const raw = rawWithPad();
    const m = pad({ ...createGamepadProfile(), toggleSprint: true });
    const p = raw.gamepads[1]!;
    p.axes[PAD_AXIS.leftY] = -1;
    p.buttons[PAD_BUTTON.stickLeft] = 1;
    m.update(raw, DT);
    p.buttons[PAD_BUTTON.stickLeft] = 0;
    m.update(raw, DT);
    frameOf(m);
    // O A (confirmar na web) e o RB (a aba do menu) apertados na pausa; a volta pede o portão.
    p.buttons[PAD_BUTTON.faceDown] = 1;
    p.buttons[PAD_BUTTON.bumperRight] = 1;
    m.update(raw, 0);
    m.holdUntilReleased();
    expect(frameOf(m).buttons & (BUTTON.jump | BUTTON.grenade | BUTTON.sprint)).toBe(BUTTON.sprint);
    m.update(raw, DT);
    expect(m.isDown('jump') || m.isDown('grenade')).toBe(false);
    expect(frameOf(m).buttons & (BUTTON.jump | BUTTON.grenade | BUTTON.sprint)).toBe(BUTTON.sprint);
    // Solto e apertado de novo, vale.
    p.buttons[PAD_BUTTON.faceDown] = 0;
    p.buttons[PAD_BUTTON.bumperRight] = 0;
    m.update(raw, DT);
    p.buttons[PAD_BUTTON.faceDown] = 1;
    m.update(raw, DT);
    expect(m.wasPressed('jump')).toBe(true);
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
