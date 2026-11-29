import { GAME_CODENAME, GAME_VERSION, type BackupDocument, type ControlDevice } from '@boboforces/format';
import {
  createBindingCapture,
  type CaptureResult,
  type MenuInput,
  type RawInputState,
  type RemapAction,
} from '@boboforces/input';
import type { Platform } from '@boboforces/platform-api';
import type { Renderer } from '@boboforces/render/data';
import { decodeUtf8 } from '@boboforces/shared';
import {
  SETTINGS_ACTION,
  SETTINGS_ROW_PREFIX,
  SETTINGS_TAB_PREFIX,
  settingsScreen,
  t,
  type DrawList,
  type TabbedRow,
} from '@boboforces/ui';
import { createMenuController, followTab, type UiFrame } from './menu.ts';
import { applyBackup, exportBackup, readBackup } from './save-backup.ts';
import type { SaveStore } from './save-store.ts';
import { startNameEntry, type NameEntry } from './name-entry.ts';
import { PLAYER_NAME_MAX, playerDisplayName, readPlayerName, writePlayerName } from './player-name.ts';
import {
  actionLabel,
  bindRowAction,
  controlDevices,
  rebindSettings,
  SETTINGS_TAB_LABELS,
  SETTINGS_TABS,
  settingsHelp,
  settingsRows,
  stepSettings,
  TAB_RESET_ROW,
  type SettingsContext,
} from './settings-menu.ts';
import { statsLines } from './stats-lines.ts';
import { createTabsFit } from './tabs-fit.ts';
import { TIP_IDS } from './scene/tips.ts';
import { resetTips } from './stats.ts';

/**
 * M2 (fase 4f): os Ajustes do menu (gameplay.md §10.5): as abas de opção (`settings-menu.ts`), a captura do botão novo
 * (aba Botões), Dados (estatísticas e o backup em arquivo) e Sobre (versão, créditos, relatório e a Novidades).
 * M9 (fase 0): a tela inteira mora no pedaço dos editores (antes no `game.ts`; o menu da web estava no teto de 350 KB),
 * como a Oficina; o `game` só abre, desenha e segue o que ela pede (voltar, a Novidades, Calibrar mira).
 */
export interface SettingsDeps {
  readonly platform: Platform;
  readonly save: SaveStore;
  /** O renderer em uso agora (o relatório lê as estatísticas dele; na web ele troca na 1ª cena). */
  renderer(): Renderer;
  /** Uma linha no registro da plataforma (o relatório que não deu para copiar vai para lá). */
  log(line: string): void;
  /** O backup foi aplicado: o título refaz o resumo do JOGAR. */
  imported(): void;
  /** M13 (E, AN4): a linha "Cena-vitrine" no Sobre (a web com a cena; ela saiu do título). Ausente = sem a linha. */
  readonly vitrine?: boolean;
}

/**
 * O que o frame pede ao `game`: seguir aberto, voltar ao título, abrir a Novidades, o Calibrar mira ou (M13, E) a
 * Cena-vitrine.
 */
export type SettingsOutcome = 'open' | 'back' | 'news' | 'calibrate' | 'vitrine';

export interface SettingsFlow {
  /** Abre na 1ª aba, ajustando o dispositivo do último aperto (`null` = o mesmo da última vez). */
  open(lastDevice: ControlDevice | null): void;
  /** 1x por frame com os Ajustes abertos (desenha em `list`, inclusive no frame em que pede para sair). */
  frame(menu: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame, list: DrawList): SettingsOutcome;
}

/** M13 (Q4): põe a linha `row` antes do "Padrão desta aba" (que fica sempre por último). */
function withBefore(rows: TabbedRow[], row: TabbedRow): TabbedRow[] {
  const at = rows.findIndex((r) => r.id === TAB_RESET_ROW);
  return at < 0 ? [...rows, row] : [...rows.slice(0, at), row, ...rows.slice(at)];
}

export function createSettingsFlow(deps: SettingsDeps): SettingsFlow {
  const { platform, save } = deps;
  const menu = createMenuController();
  const tabsFit = createTabsFit(SETTINGS_TABS.map((s) => SETTINGS_TAB_LABELS[s]));
  let tab = 0;
  /** M13 (Q4): só os dispositivos que existem (Switch: Controle e Teclado; PC sem toque: sem Toque). */
  const devices = controlDevices(platform);
  let device: ControlDevice = devices[0] ?? (platform.id === 'switch' ? 'gamepad' : 'keyboardMouse');
  /** M13 (Q4): o "Padrão desta aba" apertado uma vez; o nome sendo digitado (aba Dados). */
  let resetArmed = false;
  let nameEntry: NameEntry | null = null;
  const ctx = (): SettingsContext => ({
    devices,
    resetArmed,
    systemReducedMotion: platform.features.reducedMotion,
    // Revisão: o teto de 110% da HUD é do celular (o toque de verdade), não da linha "Ajustando".
    touchHud: platform.features.profileHint === 'mobile',
  });
  let note = '';
  /** O backup lido do arquivo, esperando "Juntar" ou "Substituir". */
  let pendingBackup: BackupDocument | null = null;
  /** Refino R3c: o foco com que a tela foi montada (a frase de ajuda é dele). */
  let helpFocus: string | null = null;
  /** M2 (fase 4f, parte 2): a captura do novo botão de uma ação (aba Botões). */
  const capture = createBindingCapture();
  let capturing: RemapAction | null = null;

  function dataRows(): TabbedRow[] {
    // M2 (fase 4g): as estatísticas e os recordes do aparelho em cima. M13 (Q4): "Seus números", com o nome do jogador
    // (o do perfil do online; vazio = "Você") na 1ª linha, que abre o teclado.
    const stats: TabbedRow[] = [
      {
        kind: 'value',
        id: 'playerName',
        labelKey: 'settings.row.playerName',
        value: playerDisplayName(platform.storage),
      },
      // A aba continua "Dados" (com "Seus números", as 7 abas passavam da borda no celular de 640×360): o título vai
      // na linha de cima dos números.
      { kind: 'text', id: 'statsTitle', text: t('stats.title'), dim: true },
      ...statsLines(save.stats).map((text, i): TabbedRow => ({ kind: 'text', id: `stats${i}`, text })),
    ];
    if (platform.files === null) {
      return [...stats, { kind: 'text', id: 'none', text: t('settings.data.none'), dim: true }];
    }
    const rows: TabbedRow[] = [
      ...stats,
      { kind: 'text', id: 'warning', text: t('settings.data.warning'), dim: true },
      { kind: 'text', id: 'warning2', text: t('settings.data.warning2'), dim: true },
      { kind: 'action', id: 'export', label: { key: 'settings.data.export' } },
      { kind: 'action', id: 'import', label: { key: 'settings.data.import' } },
    ];
    if (pendingBackup !== null) {
      rows.push(
        {
          kind: 'text',
          id: 'found',
          text: t('settings.data.found', {
            presets: pendingBackup.presets.saved.length,
            bots: pendingBackup.bots.length,
          }),
        },
        { kind: 'action', id: 'merge', label: { key: 'settings.data.merge' } },
        { kind: 'action', id: 'replace', label: { key: 'settings.data.replace' }, variant: 'danger' },
        { kind: 'action', id: 'cancel', label: { key: 'settings.data.cancel' } },
      );
    }
    return rows;
  }

  function aboutRows(): TabbedRow[] {
    return [
      { kind: 'text', id: 'version', text: t('title.version', { version: GAME_VERSION, codename: GAME_CODENAME }) },
      { kind: 'text', id: 'credit', text: t('title.credit') },
      { kind: 'text', id: 'fonts', text: t('settings.about.fonts'), dim: true },
      { kind: 'text', id: 'fonts2', text: t('settings.about.fonts2'), dim: true },
      { kind: 'text', id: 'three', text: t('settings.about.three'), dim: true },
      { kind: 'action', id: 'copy', label: { key: 'settings.about.copy' } },
      // Refino R3b (#79): a Novidades mora aqui (saiu do menu principal).
      { kind: 'action', id: 'news', label: { key: 'menu.news' } },
      // M13 (E, AN4): a Cena-vitrine (o TESTES saiu do título da web).
      ...(deps.vitrine === true ? [{ kind: 'action', id: 'vitrine', label: { key: 'title.vitrine' } } as const] : []),
    ];
  }

  function rebuild(): void {
    const id = SETTINGS_TABS[tab]!;
    helpFocus = menu.focusedId;
    menu.setRoot(
      settingsScreen.build({
        tabs: SETTINGS_TABS.map((s) => SETTINGS_TAB_LABELS[s]),
        tab,
        rows:
          id === 'data'
            ? dataRows()
            : id === 'about'
              ? aboutRows()
              : id === 'controls'
                ? [
                    // M2 (fase 5f): abre o Bobo Training já calibrando a mira (M13: antes do "Padrão desta aba").
                    ...withBefore(
                      settingsRows(id, save.settings, device, capturing, platform.features.keyboardMouse, ctx()),
                      { kind: 'action', id: 'calibrate', label: { key: 'settings.row.calibrate' } },
                    ),
                  ]
                : id === 'access'
                  ? // M13 (Q4): o "Rever as dicas" (as dicas moram no `stats@1`, então só aqui, não na pausa).
                    withBefore(
                      settingsRows(id, save.settings, device, capturing, platform.features.keyboardMouse, ctx()),
                      {
                        kind: 'action',
                        id: 'tipsReset',
                        label: { key: 'settings.tipsReset' },
                      },
                    )
                  : settingsRows(id, save.settings, device, capturing, platform.features.keyboardMouse, ctx()),
        note,
        help: settingsHelp(SETTINGS_TABS, id, helpFocus, device),
      }),
    );
  }

  /** Fim da captura: liga a fonte nova (com o aviso de troca, se houver) ou cancela. */
  function finishCapture(result: CaptureResult): void {
    if (capturing === null || result === 'none') return;
    if (result === 'cancel') note = '';
    else {
      const next = rebindSettings(save.settings, device, capturing, result, platform.features.keyboardMouse);
      if (next.doc !== save.settings) save.setSettings(next.doc);
      note = next.note;
    }
    capturing = null;
    rebuild();
  }

  /** Texto do relatório (#42): versão, plataforma, render e as últimas linhas do registro. */
  function reportText(): string {
    const renderer = deps.renderer();
    const stats = renderer.stats;
    return [
      `BoboForces ${GAME_VERSION} (${GAME_CODENAME})`,
      `plataforma: ${platform.id} · perfil: ${platform.features.profileHint}`,
      `render: ${renderer.info.textureMode} · programas ${stats.programs} · draw calls ${stats.drawCalls}`,
      'registro:',
      ...(platform.diagnostics.recentLog?.(40) ?? []),
    ].join('\n');
  }

  /** As linhas de ação de Dados e Sobre; `news` pede a Novidades ao `game`. */
  function dataAction(id: string): SettingsOutcome {
    const show = (text: string): void => {
      note = text;
      rebuild();
    };
    if (id === 'export' && platform.files !== null) {
      const date = new Date().toISOString();
      const name = `boboforces-backup-${date.slice(0, 10)}.json`;
      void platform.files
        .save(name, exportBackup(save, date, GAME_VERSION), 'application/json')
        .then((ok) => show(ok ? t('settings.data.exported', { name }) : t('settings.data.exportFailed')));
    } else if (id === 'import' && platform.files !== null) {
      void platform.files.pick(['.json']).then((file) => {
        if (file === null) return;
        const read = readBackup(save, decodeUtf8(file.bytes));
        pendingBackup = read.ok ? read.value : null;
        show(read.ok ? '' : t('settings.data.invalid'));
      });
    } else if ((id === 'merge' || id === 'replace') && pendingBackup !== null) {
      applyBackup(save, pendingBackup, id);
      pendingBackup = null;
      deps.imported();
      show(t('settings.data.imported'));
    } else if (id === 'cancel') {
      pendingBackup = null;
      show('');
    } else if (id === 'news') {
      return 'news';
    } else if (id === 'vitrine' && deps.vitrine === true) {
      return 'vitrine';
    } else if (id === 'copy') {
      const text = reportText();
      const clip = platform.clipboard;
      if (clip === undefined) {
        deps.log(text);
        show(t('settings.about.copyFailed'));
      } else {
        void clip.writeText(text).then((ok) => {
          if (!ok) deps.log(text);
          show(t(ok ? 'settings.about.copied' : 'settings.about.copyFailed'));
        });
      }
    }
    return 'open';
  }

  return {
    open(lastDevice) {
      // M12 (fase 3): a aba da última visita fica (na sessão); antes, abria sempre na 1ª.
      capture.stop();
      capturing = null;
      note = '';
      pendingBackup = null;
      resetArmed = false;
      nameEntry?.close();
      nameEntry = null;
      // M13 (Q4): só um dispositivo que existe aqui.
      if (lastDevice !== null && devices.includes(lastDevice)) device = lastDevice;
      rebuild();
    },
    frame(input, raw, ui, list) {
      // R37: no Tamanho da interface que a fileira das 7 abas aguenta (no ×1,3 ela passava da tela).
      const fit = tabsFit.frame(ui);
      // Capturando um botão (e esperando soltar tudo depois): o menu não anda.
      if (capture.active) {
        finishCapture(capture.update(raw));
        menu.draw(list, fit);
        return 'open';
      }
      // M13 (Q4): digitando o nome (o teclado do jogo desenha a tela inteira; o do sistema, por cima dos Ajustes).
      if (nameEntry !== null) {
        const r = nameEntry.frame(input, raw, ui, list);
        if (r === 'own') return 'open';
        if (r === 'system') {
          menu.draw(list, fit);
          return 'open';
        }
        nameEntry = null;
        rebuild();
      }
      const nav = menu.update(input, raw, fit);
      const a = nav.activated;
      let outcome: SettingsOutcome = 'open';
      if (nav.tab !== 0) {
        tab = (tab + nav.tab + SETTINGS_TABS.length) % SETTINGS_TABS.length;
        followTab(menu, tab);
        note = '';
        rebuild();
      } else if (nav.back || a === SETTINGS_ACTION.back) outcome = 'back';
      else if (a !== null && a.startsWith(SETTINGS_TAB_PREFIX)) {
        tab = Number(a.slice(SETTINGS_TAB_PREFIX.length));
        note = '';
        rebuild();
      } else if (a !== null && a.startsWith(SETTINGS_ROW_PREFIX)) {
        const id = a.slice(SETTINGS_ROW_PREFIX.length);
        const current = SETTINGS_TABS[tab]!;
        const bind = current === 'buttons' ? bindRowAction(id, device) : null;
        if (current === 'data' && id === 'playerName') {
          // M13 (Q4): o nome do jogador (o do perfil do online), no teclado do sistema ou no do jogo.
          nameEntry = startNameEntry({
            platform,
            gamepad: input.lastDevice === 'gamepad',
            title: t('settings.playerName.title'),
            initial: readPlayerName(platform.storage),
            maxLength: PLAYER_NAME_MAX,
            allowEmpty: true,
            set: (name) => {
              writePlayerName(platform.storage, name);
              rebuild();
            },
          });
        } else if (current === 'data' || current === 'about') outcome = dataAction(id);
        else if (current === 'controls' && id === 'calibrate') outcome = 'calibrate';
        else if (current === 'access' && id === 'tipsReset') {
          // M13 (Q4): as dicas voltam (o card da Oficina não).
          save.setStats(resetTips(save.stats, TIP_IDS));
          note = t('settings.tipsReset.done');
          resetArmed = false;
          rebuild();
        } else if (bind !== null) {
          capturing = bind;
          capture.start(raw, device === 'gamepad' ? 'gamepad' : 'keyboardMouse');
          note = t('settings.bind.press', { action: t(actionLabel(bind)) });
          rebuild();
        } else {
          const next = stepSettings(current, save.settings, device, id, nav.delta, ctx());
          device = next.device;
          resetArmed = next.armed;
          if (next.doc !== save.settings) save.setSettings(next.doc);
          note = current === 'buttons' && id === 'reset' ? t('settings.bind.resetDone') : '';
          rebuild();
        }
      }
      // M13 (Q4): o "Padrão desta aba" desarma quando o foco sai dele.
      if (resetArmed && menu.focusedId !== SETTINGS_ROW_PREFIX + TAB_RESET_ROW) {
        resetArmed = false;
        rebuild();
      }
      // Refino R3c: a frase de ajuda segue o foco.
      if (outcome === 'open' && menu.focusedId !== helpFocus) rebuild();
      // Como antes: o frame que sai ainda desenha os Ajustes (a próxima tela desenha no frame seguinte).
      menu.draw(list, fit);
      return outcome;
    },
  };
}
