import {
  AIM_ASSIST_NAMES,
  CONTROL_DEVICES,
  CROSSHAIR_COLORS,
  CROSSHAIR_SIZES,
  DEFAULT_SETTINGS,
  QUALITY_NAMES,
  withSystemReducedMotion,
  type ControlDevice,
  type DeviceControls,
  type SettingsDocument,
} from '@boboforces/format';
import {
  AIM_ASSIST_LEVELS,
  applyBindings,
  createKeyboardMouseProfile,
  defaultProfileFor,
  isCtrlBinding,
  isReservedSource,
  KEY_CODES,
  MOUSE_BUTTON,
  PAD_AXIS,
  PAD_BUTTON,
  profileBindings,
  rebind,
  REMAP_ACTIONS,
  TOUCH_CONTROLS,
  type BindingSource,
  type ControlProfile,
  type RemapAction,
} from '@boboforces/input';
import { t, type StringKey, type TabbedRow } from '@boboforces/ui';

/**
 * M2 (fase 4f): os Ajustes (gameplay.md §10.5), lógica pura sobre o `settings@1`. As abas Controles (por dispositivo),
 * Vídeo e Acessibilidade são linhas de opção com passo; Dados e Sobre são montadas pela tela (`settings-flow.ts`, M9:
 * no pedaço dos editores; precisam da plataforma). A pausa mostra as 4 primeiras. `applyControls` leva os controles
 * salvos para o perfil do input. Botões (parte 2): uma linha por ação remapeável; confirmar abre a captura
 * (`createBindingCapture`, na tela dos Ajustes e na pausa).
 */

/**
 * Refino R3c (#79): a aba `video` se chama Tela e junta o que se vê (Câmera, Ombro, Campo de visão, Sofá com 2, e
 * depois Qualidade, Limite de quadros e Tamanho dos menus); o Indicador de som foi para a Acessibilidade. Uma 8ª aba
 * (Jogo) não cabia no celular de 640×360 (a fileira de 7 já encostava na borda).
 */
export const SETTINGS_TABS = ['controls', 'buttons', 'video', 'audio', 'access', 'data', 'about'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];
/** As abas que a pausa mostra (Dados e Sobre ficam no menu). */
export const PAUSE_SETTINGS_TABS = [
  'controls',
  'buttons',
  'video',
  'audio',
  'access',
] as const satisfies readonly SettingsTab[];

export const SETTINGS_TAB_LABELS: Readonly<Record<SettingsTab, StringKey>> = {
  controls: 'settings.tab.controls',
  buttons: 'settings.tab.buttons',
  video: 'settings.tab.video',
  audio: 'settings.tab.audio',
  access: 'settings.tab.access',
  data: 'settings.tab.data',
  about: 'settings.tab.about',
};

interface OptionDef {
  readonly id: string;
  readonly labelKey: StringKey;
  /** Refino R3c: a frase embaixo das linhas quando esta está com o foco. */
  readonly helpKey: StringKey;
  /** Só para estes dispositivos (as zonas mortas são do controle). */
  readonly devices?: readonly ControlDevice[];
  value(doc: SettingsDocument, device: ControlDevice): string;
  /** M13 (Q4): `ctx` = o que a linha precisa saber do aparelho (o teto da HUD no toque). */
  step(doc: SettingsDocument, device: ControlDevice, delta: number, ctx: SettingsContext): SettingsDocument;
}

const SENS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
const SENS_Y = [0.5, 0.75, 1, 1.25, 1.5, 2];
const ADS = [0.25, 0.5, 0.75, 1, 1.25, 1.5];
const DEAD_IN = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3];
const DEAD_OUT = [0.8, 0.85, 0.9, 0.95, 1];
/** FOV horizontal; 0 = o padrão da plataforma. */
const FOVS = [0, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105, 110];
const UI_SCALES = [0.8, 0.9, 1, 1.1, 1.2, 1.3];

function stepList(list: readonly number[], current: number, delta: number): number {
  let i = 0;
  for (let k = 1; k < list.length; k++) if (Math.abs(list[k]! - current) < Math.abs(list[i]! - current)) i = k;
  return list[Math.max(0, Math.min(list.length - 1, i + delta))]!;
}

const mult = (v: number): string => t('custom.mult', { n: v });
const onOff = (v: boolean): string => t(v ? 'custom.on' : 'custom.off');
const holdToggle = (v: boolean): string => t(v ? 'settings.toggle' : 'settings.hold');

function withDevice(doc: SettingsDocument, device: ControlDevice, c: Partial<DeviceControls>): SettingsDocument {
  return { ...doc, controls: { ...doc.controls, [device]: { ...doc.controls[device], ...c } } };
}

function control(
  id: string,
  labelKey: StringKey,
  helpKey: StringKey,
  value: (c: DeviceControls) => string,
  step: (c: DeviceControls, delta: number) => Partial<DeviceControls>,
  devices?: readonly ControlDevice[],
): OptionDef {
  return {
    id,
    labelKey,
    helpKey,
    ...(devices ? { devices } : {}),
    value: (doc, device) => value(doc.controls[device]),
    step: (doc, device, delta) => withDevice(doc, device, step(doc.controls[device], delta)),
  };
}

const CONTROL_ROWS: readonly OptionDef[] = [
  control(
    'sens',
    'settings.row.sens',
    'settings.help.sens',
    (c) => mult(c.sensitivity),
    (c, d) => ({ sensitivity: stepList(SENS, c.sensitivity, d) }),
  ),
  control(
    'sensY',
    'settings.row.sensY',
    'settings.help.sensY',
    (c) => mult(c.sensitivityYMul),
    (c, d) => ({
      sensitivityYMul: stepList(SENS_Y, c.sensitivityYMul, d),
    }),
  ),
  control(
    'ads',
    'settings.row.ads',
    'settings.help.ads',
    (c) => mult(c.adsMul),
    (c, d) => ({ adsMul: stepList(ADS, c.adsMul, d) }),
  ),
  control(
    'invertY',
    'settings.row.invertY',
    'settings.help.invertY',
    (c) => onOff(c.invertY),
    (c) => ({ invertY: !c.invertY }),
  ),
  control(
    'assist',
    'settings.row.assist',
    'settings.help.assist',
    (c) => t(`settings.assist.${c.aimAssist}` as StringKey),
    (c, d) => {
      const i = AIM_ASSIST_NAMES.indexOf(c.aimAssist);
      return { aimAssist: AIM_ASSIST_NAMES[Math.max(0, Math.min(AIM_ASSIST_NAMES.length - 1, i + d))]! };
    },
  ),
  control(
    'toggleAds',
    'settings.row.toggleAds',
    'settings.help.toggleAds',
    (c) => holdToggle(c.toggleAds),
    (c) => ({ toggleAds: !c.toggleAds }),
  ),
  control(
    'toggleCrouch',
    'settings.row.toggleCrouch',
    'settings.help.toggleCrouch',
    (c) => holdToggle(c.toggleCrouch),
    (c) => ({
      toggleCrouch: !c.toggleCrouch,
    }),
  ),
  control(
    'toggleSprint',
    'settings.row.toggleSprint',
    'settings.help.toggleSprint',
    (c) => holdToggle(c.toggleSprint),
    (c) => ({
      toggleSprint: !c.toggleSprint,
    }),
  ),
  // M13 (C1): dois toques para a frente correm (teclado e controle; no toque, o joystick na borda já corre).
  control(
    'sprintTap',
    'settings.row.sprintTap',
    'settings.help.sprintTap',
    (c) => onOff(c.sprintDoubleTap !== false),
    (c) => ({ sprintDoubleTap: c.sprintDoubleTap === false }),
    ['keyboardMouse', 'gamepad'],
  ),
  control(
    'deadIn',
    'settings.row.deadIn',
    'settings.help.deadIn',
    (c) => t('settings.percent', { n: Math.round(c.deadzoneInner * 100) }),
    (c, d) => ({ deadzoneInner: stepList(DEAD_IN, c.deadzoneInner, d) }),
    ['gamepad'],
  ),
  control(
    'deadOut',
    'settings.row.deadOut',
    'settings.help.deadOut',
    (c) => t('settings.percent', { n: Math.round(c.deadzoneOuter * 100) }),
    (c, d) => ({ deadzoneOuter: Math.max(c.deadzoneInner + 0.1, stepList(DEAD_OUT, c.deadzoneOuter, d)) }),
    ['gamepad'],
  ),
  // M2 (fase 6e): só no toque.
  control(
    'autoFire',
    'settings.row.autoFire',
    'settings.help.autoFire',
    (c) => onOff(c.autoFire),
    (c) => ({ autoFire: !c.autoFire }),
    ['touch'],
  ),
  control(
    'leftHanded',
    'settings.row.leftHanded',
    'settings.help.leftHanded',
    (c) => onOff(c.leftHanded),
    (c) => ({ leftHanded: !c.leftHanded }),
    ['touch'],
  ),
];

/** Refino R3c (#79): a Tela, com o que se vê: primeiro a câmera, depois os gráficos e o tamanho dos menus. */
const VIDEO_ROWS: readonly OptionDef[] = [
  // M2 (fase 6b): 1ª ou 3ª pessoa e o ombro (na partida: T e X no teclado, direcional dos lados no controle).
  {
    id: 'view',
    labelKey: 'settings.row.view',
    helpKey: 'settings.help.view',
    value: (doc) => t(doc.video.view === 'third' ? 'settings.view.third' : 'settings.view.first'),
    step: (doc) => ({ ...doc, video: { ...doc.video, view: doc.video.view === 'third' ? 'first' : 'third' } }),
  },
  {
    id: 'shoulder',
    labelKey: 'settings.row.shoulder',
    helpKey: 'settings.help.shoulder',
    value: (doc) => t(doc.video.shoulder === 'left' ? 'settings.shoulder.left' : 'settings.shoulder.right'),
    step: (doc) => ({ ...doc, video: { ...doc.video, shoulder: doc.video.shoulder === 'left' ? 'right' : 'left' } }),
  },
  {
    id: 'fov',
    labelKey: 'settings.row.fov',
    helpKey: 'settings.help.fov',
    value: (doc) => (doc.video.fovDeg === 0 ? t('settings.default') : t('settings.degrees', { n: doc.video.fovDeg })),
    step: (doc, _dev, d) => ({ ...doc, video: { ...doc.video, fovDeg: stepList(FOVS, doc.video.fovDeg, d) } }),
  },
  // M3 (fase 1d): com 2 jogadores no sofá, cima e baixo ou lado a lado.
  {
    id: 'split2',
    labelKey: 'settings.row.split2',
    helpKey: 'settings.help.split2',
    value: (doc) => t(doc.video.split2 === 'sideBySide' ? 'settings.split2.sideBySide' : 'settings.split2.stacked'),
    step: (doc) => ({
      ...doc,
      video: { ...doc.video, split2: doc.video.split2 === 'sideBySide' ? 'stacked' : 'sideBySide' },
    }),
  },
  // M2 (fase 8b): a qualidade (arte-ux.md §1.12). A Automática mostra o nível que a escolha da 1ª abertura deu.
  {
    id: 'quality',
    labelKey: 'settings.row.quality',
    helpKey: 'settings.help.quality',
    value: (doc) =>
      doc.video.quality !== 'auto'
        ? t(`settings.quality.${doc.video.quality}`)
        : doc.video.autoQuality === 'none'
          ? t('settings.quality.auto')
          : t('settings.quality.autoIs', { level: t(`settings.quality.${doc.video.autoQuality}`) }),
    step: (doc, _dev, d) => {
      const i = QUALITY_NAMES.indexOf(doc.video.quality);
      const next = QUALITY_NAMES[Math.max(0, Math.min(QUALITY_NAMES.length - 1, i + d))]!;
      return { ...doc, video: { ...doc.video, quality: next } };
    },
  },
  // M2 (fase 6e): 60 ou 30 quadros por segundo (o celular poupa bateria e esquenta menos).
  {
    id: 'fps',
    labelKey: 'settings.row.fps',
    helpKey: 'settings.help.fps',
    value: (doc) => t(doc.video.fpsCap === 30 ? 'settings.fps.30' : 'settings.fps.60'),
    step: (doc) => ({ ...doc, video: { ...doc.video, fpsCap: doc.video.fpsCap === 30 ? 60 : 30 } }),
  },
  {
    id: 'uiScale',
    labelKey: 'settings.row.uiScale',
    helpKey: 'settings.help.uiScale',
    value: (doc) => mult(doc.video.uiScale),
    step: (doc, _dev, d) => ({ ...doc, video: { ...doc.video, uiScale: stepList(UI_SCALES, doc.video.uiScale, d) } }),
  },
  // M13 (Q4): esconder a arma na mão (a vista limpa; a luneta e a 3ª pessoa não mudam). No fim da aba: as linhas de
  // antes não mudam de lugar (quem já sabia o caminho no D-pad).
  {
    id: 'viewmodel',
    labelKey: 'settings.row.viewmodel',
    helpKey: 'settings.help.viewmodel',
    value: (doc) => t(doc.video.viewmodel === false ? 'settings.viewmodel.hide' : 'settings.viewmodel.show'),
    step: (doc) => ({ ...doc, video: { ...doc.video, viewmodel: doc.video.viewmodel === false } }),
  },
];

/** M2 (fase 7c): um volume de 0 a 10, mostrado em %. */
function volumeRow(id: string, labelKey: StringKey, key: 'master' | 'sfx' | 'music' | 'ui'): OptionDef {
  return {
    id,
    labelKey,
    helpKey: `settings.help.${id}` as StringKey,
    value: (doc) => t('settings.percent', { n: doc.audio[key] * 10 }),
    step: (doc, _dev, d) => ({
      ...doc,
      audio: { ...doc.audio, [key]: Math.max(0, Math.min(10, doc.audio[key] + d)) },
    }),
  };
}

function audioToggle(id: string, labelKey: StringKey, key: 'mono' | 'musicInMatch' | 'soundIndicator'): OptionDef {
  return {
    id,
    labelKey,
    helpKey: `settings.help.${id}` as StringKey,
    value: (doc) => onOff(doc.audio[key]),
    step: (doc) => ({ ...doc, audio: { ...doc.audio, [key]: !doc.audio[key] } }),
  };
}

const AUDIO_ROWS: readonly OptionDef[] = [
  volumeRow('master', 'settings.row.master', 'master'),
  volumeRow('sfx', 'settings.row.sfx', 'sfx'),
  volumeRow('music', 'settings.row.music', 'music'),
  volumeRow('uiVolume', 'settings.row.uiVolume', 'ui'),
  audioToggle('musicInMatch', 'settings.row.musicInMatch', 'musicInMatch'),
  audioToggle('mono', 'settings.row.mono', 'mono'),
];

/** M13 (Q4): o tamanho da HUD (o teto no toque é 110%: os botões de toque dividem a tela com ela). */
const HUD_SCALES = [0.8, 0.9, 1, 1.1, 1.2, 1.3];
export const HUD_SCALE_TOUCH_MAX = 1.1;

/** M13 (Q4): uma linha de liga/desliga da Acessibilidade. */
function accessToggle(id: string, key: 'cameraBob' | 'highContrast' | 'colorblindTeams', fallback: boolean): OptionDef {
  return {
    id,
    labelKey: `settings.row.${id}` as StringKey,
    helpKey: `settings.help.${id}` as StringKey,
    value: (doc) => onOff(doc.accessibility[key] ?? fallback),
    step: (doc) => ({ ...doc, accessibility: { ...doc.accessibility, [key]: !(doc.accessibility[key] ?? fallback) } }),
  };
}

const ACCESS_ROWS: readonly OptionDef[] = [
  // M13 (Q4): o Reduzir efeitos diz quando está ligado pelo sistema (`prefers-reduced-motion`); mexer nele deixa de
  // seguir o sistema (antes era um OU escondido: com o sistema pedindo, não dava para desligar).
  {
    id: 'shake',
    labelKey: 'settings.row.reduceShake',
    helpKey: 'settings.help.shake',
    value: (doc) => {
      const a = doc.accessibility;
      return a.reduceShake && (a.reduceShakeSystem ?? false) ? t('settings.onBySystem') : onOff(a.reduceShake);
    },
    step: (doc) => ({
      ...doc,
      accessibility: { ...doc.accessibility, reduceShake: !doc.accessibility.reduceShake, reduceShakeSystem: false },
    }),
  },
  // M13 (Q4): o balanço da câmera ao andar e o FOV da corrida, separados do Reduzir efeitos.
  accessToggle('cameraBob', 'cameraBob', true),
  // M13 (Q4): o tamanho da HUD, a retícula, o alto contraste e as cores dos times (campos que existiam e ninguém lia).
  {
    id: 'hudScale',
    labelKey: 'settings.row.hudScale',
    helpKey: 'settings.help.hudScale',
    value: (doc) => t('settings.percent', { n: Math.round(doc.accessibility.hudScale * 100) }),
    step: (doc, _dev, d, ctx) => {
      // Revisão: o teto vem do toque de verdade (o aparelho), não do dispositivo da linha "Ajustando".
      const max = ctx.touchHud === true ? HUD_SCALE_TOUCH_MAX : 1.3;
      const next = Math.min(max, stepList(HUD_SCALES, doc.accessibility.hudScale, d));
      return { ...doc, accessibility: { ...doc.accessibility, hudScale: next } };
    },
  },
  {
    id: 'crosshairColor',
    labelKey: 'settings.row.crosshairColor',
    helpKey: 'settings.help.crosshairColor',
    value: (doc) => t(`settings.crosshair.${doc.accessibility.crosshairColor ?? 'white'}` as StringKey),
    step: (doc, _dev, d) => {
      const i = CROSSHAIR_COLORS.indexOf(doc.accessibility.crosshairColor ?? 'white');
      const n = CROSSHAIR_COLORS.length;
      return {
        ...doc,
        accessibility: { ...doc.accessibility, crosshairColor: CROSSHAIR_COLORS[(((i + d) % n) + n) % n]! },
      };
    },
  },
  {
    id: 'crosshairSize',
    labelKey: 'settings.row.crosshairSize',
    helpKey: 'settings.help.crosshairSize',
    value: (doc) => t('settings.percent', { n: Math.round((doc.accessibility.crosshairSize ?? 1) * 100) }),
    step: (doc, _dev, d) => ({
      ...doc,
      accessibility: {
        ...doc.accessibility,
        crosshairSize: stepList(CROSSHAIR_SIZES, doc.accessibility.crosshairSize ?? 1, d),
      },
    }),
  },
  accessToggle('highContrast', 'highContrast', false),
  accessToggle('colorblindTeams', 'colorblindTeams', false),
  // M3 (fase 1e): a vibração dos controles (dano, morte, explosão perto).
  {
    id: 'vibration',
    labelKey: 'settings.row.vibration',
    helpKey: 'settings.help.vibration',
    value: (doc) => onOff(doc.accessibility.vibration),
    step: (doc) => ({ ...doc, accessibility: { ...doc.accessibility, vibration: !doc.accessibility.vibration } }),
  },
  // M2 (fase 7c); refino R3c: saiu do Áudio (é um aviso na tela).
  audioToggle('soundIndicator', 'settings.row.soundIndicator', 'soundIndicator'),
  {
    id: 'tips',
    labelKey: 'settings.row.tips',
    helpKey: 'settings.help.tips',
    value: (doc) => onOff(doc.accessibility.tips),
    step: (doc) => ({ ...doc, accessibility: { ...doc.accessibility, tips: !doc.accessibility.tips } }),
  },
];

function optionDefs(tab: SettingsTab, device: ControlDevice): readonly OptionDef[] {
  if (tab === 'controls') return CONTROL_ROWS.filter((r) => !r.devices || r.devices.includes(device));
  if (tab === 'video') return VIDEO_ROWS;
  if (tab === 'audio') return AUDIO_ROWS;
  if (tab === 'access') return ACCESS_ROWS;
  return [];
}

/**
 * M13 (Q4): o que as linhas precisam saber do aparelho e da tela: os dispositivos que existem (a linha "Ajustando" só
 * anda por eles), o "Padrão desta aba" já apertado uma vez (o 2º aperto volta ao padrão) e o `prefers-reduced-motion`
 * do sistema (o padrão do Reduzir efeitos).
 */
export interface SettingsContext {
  readonly devices?: readonly ControlDevice[];
  readonly resetArmed?: boolean;
  readonly systemReducedMotion?: boolean;
  /** M13 (Q4, revisão): joga no toque (o celular; na pausa, o toque ativo): o tamanho da HUD vai até 110%. */
  readonly touchHud?: boolean;
}

/**
 * M13 (Q4): os dispositivos que existem: no Switch, o Controle e o Teclado (sem toque nem mouse, #73); no PC sem toque,
 * sem o Toque; no celular, o Toque e o Controle (e o teclado, se houver).
 */
export function controlDevices(platform: {
  readonly id: string;
  readonly features: { readonly touch: boolean; readonly keyboardMouse: boolean };
}): readonly ControlDevice[] {
  if (platform.id === 'switch') return ['gamepad', 'keyboardMouse'];
  return CONTROL_DEVICES.filter((d) =>
    d === 'touch' ? platform.features.touch : d === 'keyboardMouse' ? platform.features.keyboardMouse : true,
  );
}

/** M13 (Q4): as abas com "Padrão desta aba" (a de Botões tem o "Restaurar padrão" dela). */
const TAB_RESET: ReadonlySet<SettingsTab> = new Set(['controls', 'video', 'audio', 'access']);
export const TAB_RESET_ROW = 'tabReset';

/**
 * M13 (Q4): a aba de volta ao padrão: nos Controles, os do dispositivo ajustado (os botões ficam: são da aba Botões);
 * na Tela, tudo menos o nível que a qualidade automática mediu; no Áudio e na Acessibilidade, tudo (o Reduzir efeitos
 * volta a seguir o sistema).
 */
export function resetSettingsTab(
  tab: SettingsTab,
  doc: SettingsDocument,
  device: ControlDevice,
  systemReducedMotion = false,
): SettingsDocument {
  const D = DEFAULT_SETTINGS;
  switch (tab) {
    case 'controls':
      return withDevice(doc, device, { ...D.controls[device], bindings: doc.controls[device].bindings });
    case 'video':
      return { ...doc, video: { ...D.video, autoQuality: doc.video.autoQuality } };
    case 'audio':
      return { ...doc, audio: D.audio };
    case 'access':
      return withSystemReducedMotion({ ...doc, accessibility: D.accessibility }, systemReducedMotion);
    default:
      return doc;
  }
}

/**
 * As linhas de opção da aba (Controles e Botões começam pela escolha do dispositivo que se está ajustando).
 * `capturing`: a ação cuja linha mostra "Aperte..." enquanto a captura espera. `mouse` = `false` no teclado sem mouse
 * (Switch, #73): os botões padrão são os dele.
 */
export function settingsRows(
  tab: SettingsTab,
  doc: SettingsDocument,
  device: ControlDevice,
  capturing: RemapAction | null = null,
  mouse = true,
  ctx: SettingsContext = {},
): TabbedRow[] {
  const rows: TabbedRow[] = [];
  if (tab === 'controls' || tab === 'buttons') {
    rows.push({
      kind: 'option',
      id: 'device',
      labelKey: 'settings.row.device',
      value: t(`settings.device.${device}` as StringKey),
    });
  }
  if (tab === 'buttons') {
    if (device === 'touch') rows.push({ kind: 'text', id: 'touch', text: t('settings.bind.touch'), dim: true });
    else {
      const profile = boundProfile(doc, device, mouse);
      for (const a of REMAP_ACTIONS[device]) {
        rows.push({
          kind: 'value',
          id: `${BIND_ROW_PREFIX}${a}`,
          labelKey: actionLabel(a),
          value: a === capturing ? t('settings.bind.waiting') : bindingsText(profileBindings(profile, a)),
        });
      }
      rows.push({ kind: 'action', id: 'reset', label: { key: 'settings.bind.reset' } });
    }
    return rows;
  }
  for (const r of optionDefs(tab, device)) {
    rows.push({ kind: 'option', id: r.id, labelKey: r.labelKey, value: r.value(doc, device) });
  }
  // M13 (Q4): "Padrão desta aba" em dois apertos (o 1º só avisa).
  if (TAB_RESET.has(tab)) {
    rows.push({
      kind: 'action',
      id: TAB_RESET_ROW,
      label: { key: ctx.resetArmed === true ? 'settings.tabReset.confirm' : 'settings.tabReset' },
      ...(ctx.resetArmed === true ? { variant: 'danger' as const } : {}),
    });
  }
  return rows;
}

/** Refino R3c: a frase de cada aba (com o foco na fileira de abas). */
export const SETTINGS_TAB_HELP: Readonly<Record<SettingsTab, StringKey>> = {
  controls: 'settings.help.tab.controls',
  buttons: 'settings.help.tab.buttons',
  video: 'settings.help.tab.video',
  audio: 'settings.help.tab.audio',
  access: 'settings.help.tab.access',
  data: 'settings.help.tab.data',
  about: 'settings.help.tab.about',
};

/** As linhas de ação (Dados, Sobre, Botões, Controles) com frase própria. */
const ACTION_HELP: Readonly<Record<string, StringKey>> = {
  device: 'settings.help.device',
  calibrate: 'settings.help.calibrate',
  reset: 'settings.help.reset',
  export: 'settings.help.export',
  import: 'settings.help.import',
  merge: 'settings.help.merge',
  replace: 'settings.help.replace',
  copy: 'settings.help.copy',
  news: 'settings.help.news',
  // M13 (Q4).
  tabReset: 'settings.help.tabReset',
  tipsReset: 'settings.help.tipsReset',
  playerName: 'settings.help.playerName',
  // M13 (E, AN4): a Cena-vitrine saiu do título da web para o Sobre.
  vitrine: 'settings.help.vitrine',
};

/**
 * Refino R3c (#79): a frase embaixo das linhas para o foco atual (`tab:<i>` ou `row:<id>`): o que a opção faz, em
 * pt-BR curto. Sem frase (o Voltar, um texto), `''`.
 */
export function settingsHelp(
  tabs: readonly SettingsTab[],
  tab: SettingsTab,
  focusedId: string | null,
  device: ControlDevice,
): string {
  if (focusedId === null) return '';
  if (focusedId.startsWith('tab:')) {
    const other = tabs[Number(focusedId.slice(4))];
    return other !== undefined ? t(SETTINGS_TAB_HELP[other]) : '';
  }
  if (!focusedId.startsWith('row:')) return '';
  const id = focusedId.slice(4);
  if (tab === 'buttons' && bindRowAction(id, device) !== null) return t('settings.help.bind');
  const action = ACTION_HELP[id];
  if (action !== undefined) return t(action);
  const row = optionDefs(tab, device).find((r) => r.id === id);
  return row ? t(row.helpKey) : '';
}

/**
 * Um passo numa linha (`delta` 0 = o confirmar, que avança). A linha `device` troca o dispositivo ajustado (M13: só
 * entre os que existem, `ctx.devices`). M13 (Q4): `armed` = o "Padrão desta aba" foi apertado uma vez e espera o 2º
 * (qualquer outra linha desarma).
 */
export function stepSettings(
  tab: SettingsTab,
  doc: SettingsDocument,
  device: ControlDevice,
  id: string,
  delta: number,
  ctx: SettingsContext = {},
): { doc: SettingsDocument; device: ControlDevice; armed: boolean } {
  const d = delta === 0 ? 1 : delta;
  if (id === TAB_RESET_ROW && TAB_RESET.has(tab)) {
    if (ctx.resetArmed !== true) return { doc, device, armed: true };
    return { doc: resetSettingsTab(tab, doc, device, ctx.systemReducedMotion === true), device, armed: false };
  }
  if (tab === 'buttons' && id === 'reset') {
    return { doc: withDevice(doc, device, { bindings: {} }), device, armed: false };
  }
  if ((tab === 'controls' || tab === 'buttons') && id === 'device') {
    const list = ctx.devices !== undefined && ctx.devices.length > 0 ? ctx.devices : CONTROL_DEVICES;
    const i = Math.max(0, list.indexOf(device));
    return { doc, device: list[(i + d + list.length) % list.length]!, armed: false };
  }
  const row = optionDefs(tab, device).find((r) => r.id === id);
  return { doc: row ? row.step(doc, device, d, ctx) : doc, device, armed: false };
}

/**
 * Os controles salvos de um dispositivo sobre o perfil padrão dele (sensibilidades multiplicam o padrão; os botões
 * salvos trocam os do perfil).
 */
export function applyControls(base: ControlProfile, c: DeviceControls): ControlProfile {
  return {
    ...applyBindings(base, c.bindings),
    lookSensitivity: base.lookSensitivity * c.sensitivity,
    keyLookRate: base.keyLookRate * c.sensitivity,
    lookSensitivityYMul: base.lookSensitivityYMul * c.sensitivityYMul,
    // M12 (fase 6): a base é 1 e o zoom da arma entra na cena (`adsLookScale`): ×1 = a mira anda na tela como no quadril.
    adsSensitivityMul: base.adsSensitivityMul * c.adsMul,
    invertY: c.invertY,
    aimAssist: AIM_ASSIST_LEVELS[c.aimAssist],
    toggleAds: c.toggleAds,
    toggleCrouch: c.toggleCrouch,
    toggleSprint: c.toggleSprint,
    // M13 (C1): os dois toques para a frente (o toque não tem).
    ...(base.device !== 'touch' ? { sprintDoubleTap: c.sprintDoubleTap !== false } : {}),
    ...(base.device === 'gamepad' ? { deadzoneInner: c.deadzoneInner, deadzoneOuter: c.deadzoneOuter } : {}),
    // M2 (fase 6e): o layout canhoto espelha os botões e o joystick.
    ...(base.device === 'touch' && base.touch ? { touch: { ...base.touch, leftHanded: c.leftHanded } } : {}),
  };
}

// --- Botões (M2, fase 4f, parte 2) ---

/** As linhas de botão são `row:bind:<ação>`. */
export const BIND_ROW_PREFIX = 'bind:';

/** A ação de uma linha de botão (`bind:<ação>`), ou `null`. */
export function bindRowAction(id: string, device: ControlDevice): RemapAction | null {
  if (device === 'touch' || !id.startsWith(BIND_ROW_PREFIX)) return null;
  const a = id.slice(BIND_ROW_PREFIX.length);
  return (REMAP_ACTIONS[device] as readonly string[]).includes(a) ? (a as RemapAction) : null;
}

export function actionLabel(a: RemapAction): StringKey {
  return `bind.action.${a}` as StringKey;
}

/** O perfil padrão do dispositivo (o teclado sem mouse tem o seu, #73). */
function baseProfile(device: ControlDevice, mouse: boolean): ControlProfile {
  return device === 'keyboardMouse' && !mouse
    ? createKeyboardMouseProfile({ mouse: false })
    : defaultProfileFor(device);
}

/** O perfil padrão do dispositivo com os botões salvos (só os botões importam aqui). */
function boundProfile(doc: SettingsDocument, device: ControlDevice, mouse: boolean): ControlProfile {
  return applyBindings(baseProfile(device, mouse), doc.controls[device].bindings);
}

/** Os controles de toque com nome na tabela (`touch.*`). */
const TOUCH_LABELS: ReadonlySet<string> = new Set(TOUCH_CONTROLS);

function nameOf(table: Readonly<Record<string, number>>, v: number): string {
  return Object.keys(table).find((k) => table[k] === v) ?? '';
}

/** O nome de uma fonte na tela: letras e números direto; o resto pela tabela (os do controle, pela posição). */
export function bindingLabel(s: BindingSource): string {
  let name: string;
  switch (s.device) {
    case 'key': {
      const code = KEY_CODES[s.key] ?? 'Unknown';
      if (/^Key[A-Z]$/.test(code)) name = code.slice(3);
      else if (/^Digit[0-9]$/.test(code)) name = code.slice(5);
      else if (/^F[0-9]{1,2}$/.test(code)) name = code;
      else name = t(`bind.key.${code}` as StringKey);
      break;
    }
    case 'mouseButton':
      name = t(`bind.mouse.${nameOf(MOUSE_BUTTON, s.button)}` as StringKey);
      break;
    case 'wheel':
      name = t(s.direction > 0 ? 'bind.wheel.down' : 'bind.wheel.up');
      break;
    case 'padButton':
      name = t(`bind.pad.${nameOf(PAD_BUTTON, s.button)}` as StringKey);
      break;
    case 'padAxis':
      name = t(`bind.axis.${nameOf(PAD_AXIS, s.axis)}` as StringKey);
      break;
    case 'touchControl':
      // O nome do botão desenhado na tela ("Recarga").
      name = TOUCH_LABELS.has(s.control) ? t(`touch.${s.control}` as StringKey) : t('bind.touch');
      break;
  }
  return s.hold ? t('settings.bind.hold', { name }) : name;
}

/** O valor da linha: a primeira fonte e "+N" para as outras; "Nenhum" sem nada. */
export function bindingsText(list: readonly BindingSource[]): string {
  if (list.length === 0) return t('settings.bind.none');
  const first = bindingLabel(list[0]!);
  return list.length === 1 ? first : t('settings.bind.more', { name: first, n: list.length - 1 });
}

/**
 * Liga a ação à fonte capturada e devolve o documento novo e o aviso: a troca com outra ação, a ação que ficou sem
 * botão, o Ctrl do navegador ou a recusa (a fonte é da pausa; o documento não muda). Sem mouse (Switch) não há navegador
 * e o Ctrl não avisa nada.
 */
export function rebindSettings(
  doc: SettingsDocument,
  device: ControlDevice,
  action: RemapAction,
  source: BindingSource,
  mouse = true,
): { doc: SettingsDocument; note: string } {
  if (device === 'touch') return { doc, note: '' };
  const base = baseProfile(device, mouse);
  const label = bindingLabel(source);
  if (isReservedSource(base, source)) return { doc, note: t('settings.bind.reserved', { source: label }) };
  const r = rebind(base, doc.controls[device].bindings, action, source);
  const next = withDevice(doc, device, { bindings: r.bindings });
  let note = '';
  if (r.swapped !== null) {
    const other = t(actionLabel(r.swapped));
    note = t(r.orphaned ? 'settings.bind.orphaned' : 'settings.bind.swapped', { source: label, other });
  } else if (mouse && isCtrlBinding(source)) note = t('binding.ctrlReserved');
  return { doc: next, note };
}
