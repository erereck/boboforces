import { DEFAULT_SETTINGS, withSystemReducedMotion } from '@boboforces/format';
import {
  AIM_ASSIST_LEVELS,
  createGamepadProfile,
  createKeyboardMouseProfile,
  key,
  KEY_CODES,
  keyIndex,
  MOUSE_BUTTON,
  pad,
  PAD_AXIS,
  PAD_BUTTON,
  REMAP_ACTIONS,
  wheel,
  type BindingSource,
} from '@boboforces/input';
import { t, type StringKey } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { createMenuController, followTab } from './menu.ts';
import {
  PAUSE_SETTINGS_TABS,
  SETTINGS_TABS,
  actionLabel,
  applyControls,
  bindingLabel,
  bindingsText,
  bindRowAction,
  controlDevices,
  HUD_SCALE_TOUCH_MAX,
  rebindSettings,
  resetSettingsTab,
  settingsHelp,
  settingsRows,
  stepSettings,
  TAB_RESET_ROW,
} from './settings-menu.ts';

/** M2, fase 4f: a lógica dos Ajustes e os controles salvos no perfil do input. */

describe('Ajustes: botões (parte 2)', () => {
  it('toda tecla, botão, eixo e ação tem nome na tabela', () => {
    const sources: BindingSource[] = [wheel(1), wheel(-1)];
    for (let k = 0; k < KEY_CODES.length; k++) sources.push({ device: 'key', key: k });
    for (const b of Object.values(MOUSE_BUTTON)) sources.push({ device: 'mouseButton', button: b });
    for (const b of Object.values(PAD_BUTTON)) sources.push({ device: 'padButton', button: b });
    for (const a of Object.values(PAD_AXIS)) sources.push({ device: 'padAxis', axis: a, direction: 1 });
    for (const s of sources) {
      const label = bindingLabel(s);
      expect(typeof label, JSON.stringify(s)).toBe('string');
      expect(label.length, JSON.stringify(s)).toBeGreaterThan(0);
    }
    expect(bindingLabel(key('KeyQ'))).toBe('Q');
    expect(bindingLabel(key('Digit7'))).toBe('7');
    expect(bindingLabel(key('F5'))).toBe('F5');
    expect(bindingLabel(key('Space'))).toBe('Espaço');
    expect(bindingLabel(pad('faceLeft', true))).toBe('Botão da esquerda (segurar)');
    expect(bindingsText([key('ShiftLeft'), key('ShiftRight')])).toBe('Shift esquerdo +1');
    expect(bindingsText([])).toBe('Nenhum');
    for (const a of [...REMAP_ACTIONS.keyboardMouse, ...REMAP_ACTIONS.gamepad]) {
      expect(t(actionLabel(a) as StringKey), a).not.toBe(actionLabel(a));
    }
  });

  it('a aba Botões lista as ações do dispositivo; no toque, só o aviso; Restaurar padrão limpa', () => {
    const kb = settingsRows('buttons', DEFAULT_SETTINGS, 'keyboardMouse', 'jump');
    expect(kb[0]!.id).toBe('device');
    expect(kb.filter((r) => r.kind === 'value')).toHaveLength(REMAP_ACTIONS.keyboardMouse.length);
    const jump = kb.find((r) => r.id === 'bind:jump');
    expect(jump?.kind === 'value' ? jump.value : '').toBe('Aperte...');
    const fire = kb.find((r) => r.id === 'bind:fire');
    expect(fire?.kind === 'value' ? fire.value : '').toBe('Mouse esquerdo');
    expect(kb.at(-1)!.id).toBe('reset');
    const touch = settingsRows('buttons', DEFAULT_SETTINGS, 'touch');
    expect(touch.map((r) => r.kind)).toEqual(['option', 'text']);
    expect(bindRowAction('bind:jump', 'gamepad')).toBe('jump');
    expect(bindRowAction('bind:forward', 'gamepad')).toBeNull();
    expect(bindRowAction('bind:jump', 'touch')).toBeNull();
    const bound = rebindSettings(DEFAULT_SETTINGS, 'keyboardMouse', 'jump', key('KeyF')).doc;
    const reset = stepSettings('buttons', bound, 'keyboardMouse', 'reset', 0).doc;
    expect(reset.controls.keyboardMouse.bindings).toEqual({});
  });

  it('teclado sem mouse (Switch): os botões padrão são os dele e o Ctrl não avisa nada', () => {
    const kb = settingsRows('buttons', DEFAULT_SETTINGS, 'keyboardMouse', null, false);
    const fire = kb.find((r) => r.id === 'bind:fire');
    expect(fire?.kind === 'value' ? fire.value : '').toBe('Ctrl direito +1');
    const ctrl = rebindSettings(DEFAULT_SETTINGS, 'keyboardMouse', 'crouch', key('ControlLeft'), false);
    expect(ctrl.note).toBe('');
    expect(ctrl.doc.controls.keyboardMouse.bindings['crouch']).toEqual(['key:ControlLeft']);
  });

  it('remapear avisa a troca, a ação sem botão, o Ctrl e recusa a pausa; o perfil da partida usa os botões', () => {
    const swap = rebindSettings(DEFAULT_SETTINGS, 'keyboardMouse', 'grenade', key('KeyQ'));
    expect(swap.note).toBe('Q era de Última arma usada: trocados.');
    const orphan = rebindSettings(DEFAULT_SETTINGS, 'gamepad', 'prevWeapon', pad('faceUp'));
    expect(orphan.note).toBe('Botão de cima era de Próxima arma, que ficou sem botão.');
    const ctrl = rebindSettings(DEFAULT_SETTINGS, 'keyboardMouse', 'crouch', key('ControlLeft'));
    expect(ctrl.note).toContain('Ctrl');
    const paused = rebindSettings(DEFAULT_SETTINGS, 'keyboardMouse', 'jump', key('KeyP'));
    expect(paused.doc).toBe(DEFAULT_SETTINGS);
    expect(paused.note).toBe('P é da pausa. Escolha outro.');
    const p = applyControls(createKeyboardMouseProfile(), swap.doc.controls.keyboardMouse);
    expect(p.game.grenade).toEqual([{ device: 'key', key: keyIndex('KeyQ') }]);
    expect(p.game.lastWeapon).toEqual([key('KeyG')]);
  });
});

describe('Ajustes', () => {
  it('Controles começa pelo dispositivo; as zonas mortas só aparecem no controle', () => {
    const kb = settingsRows('controls', DEFAULT_SETTINGS, 'keyboardMouse').map((r) => r.id);
    const pad = settingsRows('controls', DEFAULT_SETTINGS, 'gamepad').map((r) => r.id);
    expect(kb[0]).toBe('device');
    expect(kb).not.toContain('deadIn');
    expect(pad).toContain('deadIn');
    expect(pad).toContain('deadOut');
  });

  it('os passos mudam só o dispositivo ajustado; a linha "Ajustando" troca o dispositivo', () => {
    let doc = DEFAULT_SETTINGS;
    let device = 'gamepad' as const as 'keyboardMouse' | 'gamepad' | 'touch';
    ({ doc, device } = stepSettings('controls', doc, device, 'sens', 1));
    ({ doc, device } = stepSettings('controls', doc, device, 'assist', 1));
    ({ doc, device } = stepSettings('controls', doc, device, 'toggleAds', 0));
    expect(doc.controls.gamepad.sensitivity).toBe(1.25);
    expect(doc.controls.gamepad.aimAssist).toBe('strong');
    expect(doc.controls.gamepad.toggleAds).toBe(true);
    expect(doc.controls.keyboardMouse).toEqual(DEFAULT_SETTINGS.controls.keyboardMouse);
    // A assistência para no Forte; a linha do dispositivo dá a volta.
    expect(stepSettings('controls', doc, device, 'assist', 1).doc.controls.gamepad.aimAssist).toBe('strong');
    expect(stepSettings('controls', doc, 'touch', 'device', 1).device).toBe('keyboardMouse');
    // Tela e acessibilidade.
    const fov = stepSettings('video', doc, device, 'fov', 1).doc;
    expect(fov.video.fovDeg).toBe(60);
    const shake = stepSettings('access', doc, device, 'shake', 0).doc;
    expect(shake.accessibility.reduceShake).toBe(true);
  });

  it('os controles salvos vão para o perfil: sensibilidades multiplicam, assistência pelo nível, zonas só no controle', () => {
    const pad = createGamepadProfile('bottom');
    const c = { ...DEFAULT_SETTINGS.controls.gamepad, sensitivity: 2, aimAssist: 'light' as const, deadzoneInner: 0.3 };
    const p = applyControls(pad, c);
    expect(p.lookSensitivity).toBeCloseTo(pad.lookSensitivity * 2, 9);
    expect(p.aimAssist).toBe(AIM_ASSIST_LEVELS.light);
    expect(p.deadzoneInner).toBe(0.3);
    const kb = createKeyboardMouseProfile();
    const k = applyControls(kb, { ...DEFAULT_SETTINGS.controls.keyboardMouse, deadzoneInner: 0.3, invertY: true });
    expect(k.deadzoneInner).toBe(kb.deadzoneInner);
    expect(k.invertY).toBe(true);
    expect(k.aimAssist).toBe(0);
  });

  it('trocar de aba leva o foco de uma linha ou aba para a aba nova; um botão de baixo fica', () => {
    const menu = createMenuController();
    menu.focus('row:sens');
    followTab(menu, 3);
    expect(menu.focusedId).toBe('tab:3');
    followTab(menu, 4);
    expect(menu.focusedId).toBe('tab:4');
    menu.focus('back');
    followTab(menu, 0);
    expect(menu.focusedId).toBe('back');
  });
});

describe('Ajustes: Áudio (M2, fase 7c)', () => {
  it('a aba vem depois de Vídeo, no menu e na pausa', () => {
    expect(SETTINGS_TABS.indexOf('audio')).toBe(SETTINGS_TABS.indexOf('video') + 1);
    expect(PAUSE_SETTINGS_TABS).toContain('audio');
  });

  it('volumes em % de 0 a 100, em passos de 10; mono, música na partida e indicador ligam e desligam', () => {
    const rows = settingsRows('audio', DEFAULT_SETTINGS, 'keyboardMouse');
    expect(rows.map((r) => r.id)).toEqual([
      'master',
      'sfx',
      'music',
      'uiVolume',
      'musicInMatch',
      'mono',
      TAB_RESET_ROW,
    ]);
    // Refino R3c: o indicador de som é um aviso na tela; mora na Acessibilidade.
    expect(settingsRows('access', DEFAULT_SETTINGS, 'keyboardMouse').map((r) => r.id)).toContain('soundIndicator');
    expect(rows[0]).toMatchObject({ value: '90%' });
    let doc = DEFAULT_SETTINGS;
    doc = stepSettings('audio', doc, 'keyboardMouse', 'master', 1).doc;
    doc = stepSettings('audio', doc, 'keyboardMouse', 'master', 1).doc;
    expect(doc.audio.master).toBe(10);
    for (let i = 0; i < 12; i++) doc = stepSettings('audio', doc, 'keyboardMouse', 'music', -1).doc;
    expect(doc.audio.music).toBe(0);
    doc = stepSettings('audio', doc, 'keyboardMouse', 'uiVolume', -1).doc;
    expect(doc.audio.ui).toBe(7);
    doc = stepSettings('access', doc, 'keyboardMouse', 'soundIndicator', 0).doc;
    doc = stepSettings('audio', doc, 'keyboardMouse', 'mono', 1).doc;
    expect([doc.audio.soundIndicator, doc.audio.mono, doc.audio.musicInMatch]).toEqual([true, true, false]);
  });
});

describe('Ajustes: a Tela e a frase de ajuda (refino R3c, #79)', () => {
  it('a Tela (ex-Vídeo) junta câmera e gráficos; o indicador de som e as dicas ficam na Acessibilidade', () => {
    expect(SETTINGS_TABS).toEqual(['controls', 'buttons', 'video', 'audio', 'access', 'data', 'about']);
    expect(t('settings.tab.video')).toBe('Tela');
    // M13 (Q4): a arma na mão na Tela; o "Padrão desta aba" no fim de cada aba de opções.
    expect(settingsRows('video', DEFAULT_SETTINGS, 'gamepad').map((r) => r.id)).toEqual([
      'view',
      'shoulder',
      'fov',
      'split2',
      'quality',
      'fps',
      'uiScale',
      'viewmodel',
      TAB_RESET_ROW,
    ]);
    // M13 (Q4): o balanço da câmera, a HUD, a retícula, o alto contraste e os times para daltônicos.
    expect(settingsRows('access', DEFAULT_SETTINGS, 'gamepad').map((r) => r.id)).toEqual([
      'shake',
      'cameraBob',
      'hudScale',
      'crosshairColor',
      'crosshairSize',
      'highContrast',
      'colorblindTeams',
      'vibration',
      'soundIndicator',
      'tips',
      TAB_RESET_ROW,
    ]);
    const tips = stepSettings('access', DEFAULT_SETTINGS, 'gamepad', 'tips', 0).doc;
    expect(tips.accessibility.tips).toBe(!DEFAULT_SETTINGS.accessibility.tips);
  });

  it('M13 (Q4): o Reduzir efeitos pelo sistema, o tamanho da HUD (110% no toque), a retícula e o padrão em 2 apertos', () => {
    const system = withSystemReducedMotion(DEFAULT_SETTINGS, true);
    const shakeRow = (doc: typeof DEFAULT_SETTINGS): unknown =>
      settingsRows('access', doc, 'gamepad').find((r) => r.id === 'shake');
    expect(shakeRow(system)).toMatchObject({ value: 'Ligado (pelo sistema)' });
    // Mexer nele deixa de seguir o sistema (e desliga de verdade: o OU escondido saiu).
    const off = stepSettings('access', system, 'gamepad', 'shake', 0).doc;
    expect(off.accessibility).toMatchObject({ reduceShake: false, reduceShakeSystem: false });
    expect(shakeRow(off)).toMatchObject({ value: 'Desligado' });
    expect(withSystemReducedMotion(off, true)).toBe(off);
    // O tamanho da HUD: 80% a 130%, e no toque até 110%.
    let doc = DEFAULT_SETTINGS;
    for (let i = 0; i < 6; i++) doc = stepSettings('access', doc, 'gamepad', 'hudScale', 1).doc;
    expect(doc.accessibility.hudScale).toBe(1.3);
    // Revisão: o teto vem do toque de verdade (`ctx.touchHud`), não da linha "Ajustando".
    doc = DEFAULT_SETTINGS;
    for (let i = 0; i < 6; i++) doc = stepSettings('access', doc, 'gamepad', 'hudScale', 1, { touchHud: true }).doc;
    expect(doc.accessibility.hudScale).toBe(HUD_SCALE_TOUCH_MAX);
    for (let i = 0; i < 6; i++) doc = stepSettings('access', doc, 'touch', 'hudScale', -1).doc;
    expect(doc.accessibility.hudScale).toBe(0.8);
    for (let i = 0; i < 6; i++) doc = stepSettings('access', doc, 'touch', 'hudScale', 1).doc;
    expect(doc.accessibility.hudScale).toBe(1.3);
    // A cor da retícula dá a volta; o tamanho anda em passos.
    let c = DEFAULT_SETTINGS;
    const colors: string[] = [];
    for (let i = 0; i < 4; i++) {
      c = stepSettings('access', c, 'gamepad', 'crosshairColor', 1).doc;
      colors.push(c.accessibility.crosshairColor!);
    }
    expect(colors).toEqual(['cyan', 'green', 'magenta', 'white']);
    expect(stepSettings('access', c, 'gamepad', 'crosshairSize', 1).doc.accessibility.crosshairSize).toBe(1.25);
    // O padrão da aba: o 1º aperto só arma (nada muda); o 2º volta ao padrão.
    const changed = stepSettings('access', system, 'gamepad', 'hudScale', 1).doc;
    const first = stepSettings('access', changed, 'gamepad', TAB_RESET_ROW, 0);
    expect([first.doc, first.armed]).toEqual([changed, true]);
    expect(settingsRows('access', changed, 'gamepad', null, true, { resetArmed: true }).at(-1)).toMatchObject({
      label: { key: 'settings.tabReset.confirm' },
    });
    const second = stepSettings('access', changed, 'gamepad', TAB_RESET_ROW, 0, {
      resetArmed: true,
      systemReducedMotion: true,
    });
    expect(second.armed).toBe(false);
    expect(second.doc.accessibility).toEqual(system.accessibility);
    // Nos Controles, os botões trocados ficam (são da aba Botões).
    const bound = {
      ...DEFAULT_SETTINGS,
      controls: {
        ...DEFAULT_SETTINGS.controls,
        gamepad: { ...DEFAULT_SETTINGS.controls.gamepad, sensitivity: 2, bindings: { jump: ['pad:faceDown'] } },
      },
    };
    const reset = resetSettingsTab('controls', bound, 'gamepad').controls.gamepad;
    expect([reset.sensitivity, reset.bindings]).toEqual([1, { jump: ['pad:faceDown'] }]);
  });

  it('M13 (Q4): "Ajustando" só anda pelos dispositivos que existem', () => {
    const sw = controlDevices({ id: 'switch', features: { touch: false, keyboardMouse: false } });
    expect(sw).toEqual(['gamepad', 'keyboardMouse']);
    const pc = controlDevices({ id: 'web', features: { touch: false, keyboardMouse: true } });
    expect(pc).toEqual(['keyboardMouse', 'gamepad']);
    expect(controlDevices({ id: 'web', features: { touch: true, keyboardMouse: false } })).toEqual([
      'gamepad',
      'touch',
    ]);
    const step = (device: 'keyboardMouse' | 'gamepad' | 'touch') =>
      stepSettings('controls', DEFAULT_SETTINGS, device, 'device', 1, { devices: pc }).device;
    expect(step('keyboardMouse')).toBe('gamepad');
    expect(step('gamepad')).toBe('keyboardMouse');
  });

  it('toda linha de opção, toda aba e as ações têm frase; o Voltar e os textos não', () => {
    for (const tab of SETTINGS_TABS) {
      expect(settingsHelp(SETTINGS_TABS, 'controls', `tab:${SETTINGS_TABS.indexOf(tab)}`, 'gamepad')).not.toBe('');
      for (const device of ['keyboardMouse', 'gamepad', 'touch'] as const) {
        for (const r of settingsRows(tab, DEFAULT_SETTINGS, device)) {
          if (r.kind === 'text') continue;
          const help = settingsHelp(SETTINGS_TABS, tab, `row:${r.id}`, device);
          expect(help, `${tab}/${device}/${r.id}`).not.toBe('');
          expect(help, `${tab}/${device}/${r.id}`).not.toContain('settings.help.');
        }
      }
    }
    for (const id of ['calibrate', 'export', 'import', 'merge', 'replace', 'copy', 'news', 'playerName', 'tipsReset']) {
      expect(settingsHelp(SETTINGS_TABS, 'data', `row:${id}`, 'gamepad')).not.toBe('');
    }
    expect(settingsHelp(SETTINGS_TABS, 'controls', 'back', 'gamepad')).toBe('');
    expect(settingsHelp(SETTINGS_TABS, 'controls', null, 'gamepad')).toBe('');
    // A frase da linha de botão é a da captura, em qualquer ação.
    expect(settingsHelp(SETTINGS_TABS, 'buttons', 'row:bind:fire', 'gamepad')).toBe(
      settingsHelp(SETTINGS_TABS, 'buttons', 'row:bind:jump', 'gamepad'),
    );
  });
});
