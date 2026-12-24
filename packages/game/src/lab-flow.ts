import { BOT_RANGES, type BotDocument } from '@boboforces/format';
import type { MenuInput, RawInputState } from '@boboforces/input';
import type { Platform } from '@boboforces/platform-api';
import type { Rng } from '@boboforces/shared';
import { LAB_ACTION, labScreen, t, TABBED_ROW_PREFIX, TABBED_TAB_PREFIX, type DrawList } from '@boboforces/ui';
import { botDisplayName, copyName, isBuiltinBot, newBotId } from './bot-card.ts';
import { LAB_TAB_LABELS, LAB_TABS, labHelp, labRows, labSummary, rollBotName, stepLab, withLabWeapons } from './lab.ts';
import { createMenuController, followTab, type UiFrame } from './menu.ts';
import { startNameEntry, type NameEntry } from './name-entry.ts';
import type { SaveStore } from './save-store.ts';
import type { TrainingReport } from './scene-api.ts';
import { createWeaponsPage } from './weapons-page.ts';

/**
 * M13 (Q3a): o Laboratório inteiro no pedaço dos editores, no molde da Oficina (`createWorkshopFlow`): antes, o
 * controlador morava no `game.ts` (~1,5–2 KB do menu da web, que precisa do espaço para o título novo). As abas e as
 * linhas, a frase de cada linha embaixo delas (`lab.help.*`), o nome pelo teclado (o do sistema ou o do jogo, como o do
 * time do Sandbox), o Voltar que pede confirmação com mudança e o Testar (o `game` abre o treino e devolve os números).
 */
export interface LabFlowDeps {
  readonly platform: Platform;
  readonly save: SaveStore;
  readonly rng: Rng;
  readonly factoryBots: readonly BotDocument[];
  /** O último aperto foi num controle (na web, o teclado do jogo no lugar do do sistema). */
  usesGamepad(): boolean;
}

export type LabOutcome =
  | { readonly kind: 'open' }
  /** Voltou para a Oficina: o bot a escolher lá (o salvo) e o aviso. */
  | { readonly kind: 'back'; readonly select: string | null; readonly note: string }
  /** Testar: o bot vai embutido no treino (sem salvar); na volta, `tested`. */
  | { readonly kind: 'test'; readonly bot: BotDocument };

export interface LabFlow {
  /** Abre o editor: de fábrica, numa cópia nova; dos seus, o próprio. `fresh` = um bot novo (o Voltar pergunta). */
  open(bot: BotDocument, fresh?: boolean): void;
  readonly doc: BotDocument;
  readonly tab: number;
  readonly note: string;
  /** Um botão ou linha (o `frame` chama pelo menu; os testes, direto). */
  act(action: string, delta?: number): LabOutcome;
  /** A volta do Testar: os números do treino no aviso. */
  tested(report: TrainingReport | null): void;
  frame(menu: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame, list: DrawList): LabOutcome;
}

const OPEN: LabOutcome = { kind: 'open' };

export function createLabFlow(deps: LabFlowDeps): LabFlow {
  const { save, factoryBots } = deps;
  const menu = createMenuController();
  let doc: BotDocument = factoryBots[0]!;
  let tab = 0;
  let note = '';
  /** Mudou algo desde que abriu (Voltar pede confirmação); `discardAsked` = já pediu. */
  let dirty = false;
  let discardAsked = false;
  let typing: NameEntry | null = null;
  /** M14 (E): a página das armas do bot aberta por cima. */
  const arms = createWeaponsPage();
  let arming = false;
  /** O foco com que a tela foi montada (a frase de ajuda é dele). */
  let builtFocus: string | null = null;
  const allNames = (): Set<string> => new Set([...save.bots, ...factoryBots].map(botDisplayName));

  function rebuild(): void {
    builtFocus = menu.focusedId;
    menu.setRoot(
      labScreen.build({
        tabs: LAB_TABS.map((id) => LAB_TAB_LABELS[id]),
        tab,
        rows: labRows(LAB_TABS[tab]!, doc),
        summary: labSummary(doc),
        note,
        help: labHelp(builtFocus),
      }),
    );
  }

  function startTyping(): void {
    const before = doc;
    const dirtyBefore = dirty;
    typing = startNameEntry({
      platform: deps.platform,
      gamepad: deps.usesGamepad(),
      title: t('lab.keyboardTitle'),
      initial: doc.name,
      maxLength: BOT_RANGES.nameMaxLength,
      set: (name) => {
        doc = { ...doc, name };
        dirty = true;
        rebuild();
      },
      cancel: () => {
        doc = before;
        dirty = dirtyBefore;
        rebuild();
      },
    });
    note = typing.system ? t('lab.typing') : '';
  }

  function closeArms(): void {
    if (arms.changed) {
      doc = withLabWeapons(doc, arms.weapons);
      dirty = true;
    }
    note = arms.kept ? t('weapons.page.kept') : '';
    arming = false;
    rebuild();
  }

  function act(a: string, delta = 0): LabOutcome {
    if (arming) {
      if (!arms.act(a, delta)) closeArms();
      return OPEN;
    }
    if (a === LAB_ACTION.back) {
      if (dirty && !discardAsked) {
        discardAsked = true;
        note = t('lab.discardAsk');
        rebuild();
        return OPEN;
      }
      return { kind: 'back', select: null, note: '' };
    }
    if (a === LAB_ACTION.test) return { kind: 'test', bot: doc };
    if (a === LAB_ACTION.save) {
      if (save.saveBot(doc)) return { kind: 'back', select: doc.id, note: t('lab.saved', { name: doc.name }) };
      note = t('workshop.full', { n: save.bots.length });
    } else if (a.startsWith(TABBED_TAB_PREFIX)) {
      tab = Number(a.slice(TABBED_TAB_PREFIX.length));
      note = '';
    } else if (a.startsWith(TABBED_ROW_PREFIX)) {
      const id = a.slice(TABBED_ROW_PREFIX.length);
      const tabId = LAB_TABS[tab]!;
      note = '';
      discardAsked = false;
      if (tabId === 'name' && id === 'roll') {
        doc = { ...doc, name: rollBotName(deps.rng, allNames()) };
        dirty = true;
      } else if (tabId === 'name' && id === 'name') startTyping();
      else if (id === 'weapons' && delta === 0) {
        arming = true;
        arms.open(doc.rules.weapons, 'weapons.page.bot');
        return OPEN;
      } else {
        const next = stepLab(tabId, doc, id, delta);
        if (next !== doc) {
          doc = next;
          dirty = true;
        }
      }
    }
    rebuild();
    return OPEN;
  }

  return {
    get doc() {
      return doc;
    },
    get tab() {
      return tab;
    },
    get note() {
      return note;
    },
    open(bot, fresh = false) {
      typing?.close();
      typing = null;
      arming = false;
      if (isBuiltinBot(bot)) {
        const ids = new Set([...save.bots.map((b) => b.id), ...factoryBots.map((b) => b.id)]);
        doc = { ...bot, id: newBotId(deps.rng, ids), name: copyName(botDisplayName(bot), allNames()) };
      } else doc = bot;
      tab = 0;
      note = '';
      dirty = fresh;
      discardAsked = false;
      menu.focus(null);
      rebuild();
    },
    act,
    tested(report) {
      const none = t('result.noAccuracy');
      note =
        report === null
          ? ''
          : t('lab.tested', {
              accuracy: report.botAccuracy >= 0 ? t('settings.percent', { n: report.botAccuracy }) : none,
              kills: report.kills,
              deaths: report.deaths,
              ttk: report.ttkS >= 0 ? t('lab.seconds', { n: Math.round(report.ttkS * 10) / 10 }) : none,
            });
      rebuild();
    },
    frame(input, raw, ui, list) {
      // M4 (fase 4d): o teclado do jogo no lugar do Laboratório (OK grava o nome; B volta o de antes); com o do
      // sistema, ou até soltar o aperto que fechou, a tela fica parada.
      if (typing !== null) {
        const r = typing.frame(input, raw, ui, list);
        if (r !== 'done') {
          if (r === 'system') menu.draw(list, ui);
          return OPEN;
        }
        typing = null;
        if (note === t('lab.typing')) note = '';
        rebuild();
      }
      if (arming) {
        if (!arms.frame(input, raw, ui, list)) {
          closeArms();
          menu.draw(list, ui);
        }
        return OPEN;
      }
      const nav = menu.update(input, raw, ui);
      let out = OPEN;
      if (nav.tab !== 0) {
        tab = (tab + nav.tab + LAB_TABS.length) % LAB_TABS.length;
        followTab(menu, tab);
        note = '';
        rebuild();
      } else if (nav.back) out = act(LAB_ACTION.back);
      else if (nav.activated !== null) out = act(nav.activated, nav.delta);
      if (out.kind !== 'open') return out;
      // M13 (Q3a): a frase da linha com o foco.
      if (menu.focusedId !== builtFocus) rebuild();
      menu.draw(list, ui);
      return OPEN;
    },
  };
}
