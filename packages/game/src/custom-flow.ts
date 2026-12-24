import { DEBUT_PRESET, type MatchRecipe } from '@boboforces/format';
import type { MenuInput, RawInputState } from '@boboforces/input';
import type { Platform } from '@boboforces/platform-api';
import {
  CUSTOM_ACTION,
  CUSTOM_ROW_PREFIX,
  CUSTOM_SHARE_ROW,
  CUSTOM_TAB_PREFIX,
  CUSTOM_LAYOUT,
  CUSTOM_SIDE,
  customMatchScreen,
  SCREEN_MARGIN,
  t,
  type DrawList,
  type StringKey,
} from '@boboforces/ui';
import {
  CUSTOM_EDIT_TEAM_ROW,
  CUSTOM_RESET_ROW,
  CUSTOM_TAB_LABELS,
  customCanReset,
  customHelp,
  customMapCap,
  customModsOn,
  customCard,
  customFromBase,
  customRows,
  customRowViews,
  isBaseCard,
  customSide,
  customSummaryFirst,
  customTabs,
  presetName,
  recipeKey,
  refitBots,
  stepCustom,
  viewTeam,
  type CustomLimits,
  customWeapons,
  withCustomWeapons,
} from './custom-match.ts';
import { mapName } from './maps.ts';
import { createMenuController, followTab, type UiFrame } from './menu.ts';
import type { CustomDraft } from './menu-memory.ts';
import { customNameEntry, type NameEntry } from './name-entry.ts';
import { presetShortcut, presetSummary } from './presets-ui.ts';
import type { SaveStore } from './save-store.ts';
import { shareAvailable, type ShareFlow } from './share.ts';
import { createTabsFit } from './tabs-fit.ts';
import { createWeaponsPage } from './weapons-page.ts';

/**
 * M13 (Q3a): a Personalizada inteira no pedaço dos editores (antes, o controlador morava no `game.ts`, no menu da web):
 * as abas e as linhas (`custom-match.ts`), a ficha do mapa à direita, o aviso do corte de bots ao trocar de mapa (e o
 * pedido que volta no mapa maior), "Voltar ao padrão" por aba, o nome do time do Sandbox pelo teclado, o compartilhar
 * por cima e o rascunho: o Voltar com mexida pede um 2º aperto e guarda a mexida na sessão (`CustomDraft`), de qualquer
 * origem menos a sala do Online (lá, o 2º aperto descarta). O `game` só abre e segue o que ela devolve.
 */
export interface CustomFlowDeps {
  readonly platform: Platform;
  readonly save: SaveStore;
  /** Os tetos do aparelho e a Oficina (lidos na hora: os bots e os esquadrões mudam). */
  readonly limits: CustomLimits;
  /** O rascunho da sessão (o `game` limpa ao começar qualquer partida). */
  readonly draft: CustomDraft;
  /** A tela de compartilhar (a mesma da Oficina; o `game` cria). */
  share(): ShareFlow;
  /** O último aperto foi num controle (na web, o teclado do jogo no lugar do do sistema). */
  usesGamepad(): boolean;
}

export interface CustomOpenOptions {
  readonly recipe: MatchRecipe;
  readonly tab?: number;
  /** Aberta pela sala do Online: o Começar vira "Usar na sala"; o Voltar não guarda rascunho. */
  readonly room?: boolean;
  /** Editando uma partida salva (o nome dela, aberta pela Oficina): o Salvar grava por cima. */
  readonly editing?: string;
  /** M13 (Q3a, revisão): aberta pelos Modos: a aba sozinha também vira rascunho (de outra origem, só a receita). */
  readonly fromModes?: boolean;
}

export type CustomOutcome =
  | { readonly kind: 'open' }
  | { readonly kind: 'back' }
  | { readonly kind: 'start'; readonly recipe: MatchRecipe }
  | { readonly kind: 'watch'; readonly recipe: MatchRecipe };

export interface CustomFlow {
  open(options: CustomOpenOptions): void;
  readonly recipe: MatchRecipe;
  readonly tab: number;
  readonly note: string;
  /** O time aberto na aba Times do Sandbox. */
  readonly team: number;
  /** M13 (Q3a, revisão): a largura da ficha (px de referência; 0 = não cabe e sai). */
  readonly sideWidth: number;
  /** O id com o foco (os testes). */
  readonly focus: string | null;
  /** Um botão ou linha (o `frame` chama pelo menu; os testes, direto). */
  act(action: string, delta?: number): CustomOutcome;
  /** 1x por frame com a tela aberta; `start` = o +/Start (o `game` lê, com o dono do sofá). */
  frame(menu: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame, list: DrawList, start: boolean): CustomOutcome;
}

const OPEN: CustomOutcome = { kind: 'open' };

/** M13 (Q3a, revisão): a ficha mais estreita que ainda vale (a miniatura a ~1,2×); abaixo, ela sai. */
export const CUSTOM_SIDE_MIN = 200;

/**
 * M13 (Q3a, revisão): a largura da ficha para a tela de `refWidth` px de referência (a largura real dividida pela escala da
 * UI, que leva o "Tamanho da interface"): o que sobra das margens, das linhas e do vão, até a de sempre; 0 = não cabe.
 */
export function customSideWidth(refWidth: number): number {
  const room = Math.floor(refWidth - 2 * SCREEN_MARGIN.x - CUSTOM_LAYOUT.rowsWidth - CUSTOM_SIDE.gap);
  return room >= CUSTOM_SIDE_MIN ? Math.min(CUSTOM_SIDE.width, room) : 0;
}

/** Quantas letras cabem numa linha da ficha (as linhas de 22 px de referência têm ~11 px por letra). */
function sideLineChars(width: number): number {
  return Math.max(16, Math.floor(width / 11));
}
const BACK: CustomOutcome = { kind: 'back' };

/**
 * Salva o preset com nome do gerador ("Times 4×4 De boa"; repetido, " 2"); devolve o aviso para a tela. M13 (Q3a): saiu
 * do `game.ts` (o resultado também salva por aqui).
 */
export function saveCustomPreset(save: SaveStore, recipe: MatchRecipe): string {
  const short = presetShortcut({ ...recipe, name: '' }).label;
  // M9 (fase 3): o preset do Sandbox é um Cenário ("Cenário 3×3×2").
  const scenario = recipe.mode === 'sandbox';
  const base = `${t(scenario ? 'custom.scenario' : (`mode.short.${recipe.mode}` as StringKey))} ${short}`;
  const name = presetName(base, (n) => save.presets.saved.some((p) => p.name === n));
  const ok = save.savePreset({ ...recipe, name, seed: 0 });
  return ok ? t(scenario ? 'custom.savedScenario' : 'custom.saved', { name }) : t('custom.full');
}

/** "Ligados: Vampiro, Lua (0,35x)"; com mais de 3, os 2 primeiros e quantos a mais. */
function modsLine(mods: readonly string[]): string {
  const list =
    mods.length <= 3
      ? mods.join(', ')
      : t('custom.modsMore', { list: mods.slice(0, 2).join(', '), n: mods.length - 2 });
  return t('custom.modsOn', { list });
}

export function createCustomFlow(deps: CustomFlowDeps): CustomFlow {
  const { platform, save, limits } = deps;
  const menu = createMenuController();
  let recipe: MatchRecipe = DEBUT_PRESET;
  let tab = 0;
  let note = '';
  let team = 0;
  let room = false;
  let editing: string | null = null;
  /** A receita da abertura (o Voltar pergunta só se ela mudou). */
  let openedKey = '';
  /** O 1º Voltar com mexida já avisou. */
  let backArmed = false;
  /** Os times de antes do corte do mapa (voltam no mapa que couber); `null` = nada cortado. */
  let wanted: MatchRecipe['teams'] | null = null;
  let typing: NameEntry | null = null;
  let sharing = false;
  /** M14 (E): a página das armas aberta por cima, e a linha que a abriu. */
  const arms = createWeaponsPage();
  let armsRow: string | null = null;
  /** O foco com que a tela foi montada (a frase de ajuda e a ficha seguem o foco). */
  let builtFocus: string | null = null;
  let openedTab = 0;
  let fromModes = false;
  /**
   * M13 (Q3a, revisão): a receita de antes de a linha Modo passar por um card (as regras, os bots e a tela do jogador):
   * voltando a um dos 5 modos da tela, ela volta (antes, passar pelo Gun Game apagava tudo).
   */
  let baseMemory: MatchRecipe | null = null;
  /** M13 (Q3a, revisão): a ficha na largura que cabe (o "Tamanho da interface" maior que ×1 aperta a tela). */
  let sideWidth: number = CUSTOM_SIDE.width;
  /**
   * R37: o Tamanho da interface que as abas e os botões do canto aguentam (no ×1,3 o Voltar saía pela esquerda), pelos
   * rótulos da última montagem.
   */
  const tabsFit = createTabsFit([]);
  let tabLabels: StringKey[] = [];
  let buttonLabels: StringKey[] = [];
  /** Os tetos de agora (na sala do Online, a linha Modo só com os modos de antes e o Royale). */
  const lim = (): CustomLimits => (room ? { ...limits, room: true } : limits);

  function rebuild(): void {
    builtFocus = menu.focusedId;
    const tabs = customTabs(recipe);
    tab = Math.min(tab, tabs.length - 1);
    const tabId = tabs[tab]!;
    const sep = t('summary.separator');
    const mods = customModsOn(recipe);
    const summary =
      customSummaryFirst(recipe, presetSummary(recipe), sep) + (mods.length > 0 ? sep + modsLine(mods) : '');
    tabLabels = tabs.map((id) => CUSTOM_TAB_LABELS[id]);
    // R37: os botões do canto como a tela os monta (o Salvar mais comprido, o Assistir fora da sala).
    buttonLabels = [
      'menu.back',
      'custom.saveScenario',
      ...(room ? [] : (['custom.watch'] as const)),
      room ? 'custom.useInRoom' : 'quick.start',
    ];
    menu.setRoot(
      customMatchScreen.build({
        tabs: tabLabels,
        tab,
        rows: customRowViews(tabId, recipe, lim(), { team }),
        // M9 (fase 3): no Sandbox, o preset é um Cenário.
        scenario: recipe.mode === 'sandbox',
        summary,
        note,
        help: customHelp(tabs, builtFocus, recipe),
        ...(sideWidth > 0
          ? { side: { ...customSide(recipe, builtFocus, lim(), sideLineChars(sideWidth)), width: sideWidth } }
          : {}),
        ...(customCanReset(tabId, recipe) ? { reset: true } : {}),
        ...(editing !== null ? { overwrite: true } : {}),
        ...(room ? { forRoom: true } : { share: tab === 0 && shareAvailable(platform).copy }),
      }),
    );
  }

  function back(): CustomOutcome {
    const changed = recipeKey(recipe) !== openedKey;
    if (changed && !backArmed) {
      backArmed = true;
      // Revisão: editando uma partida salva, só o Salvar grava nela (o 2º Voltar descarta, sem rascunho).
      note =
        editing !== null ? t('custom.editBackAsk', { name: editing }) : t(room ? 'lab.discardAsk' : 'custom.backAsk');
      rebuild();
      return OPEN;
    }
    // A mexida fica para a próxima vez (os Modos abrem o rascunho); a sala do Online e a partida salva não guardam. Revisão:
    // de fora dos Modos, só a receita mexida vira rascunho (a aba sozinha, não).
    if (!room && editing === null && (changed || (fromModes && tab !== openedTab))) deps.draft.back(recipe, tab);
    return BACK;
  }

  function step(id: string, delta: number): void {
    const tabId = customTabs(recipe)[tab]!;
    if (id === CUSTOM_EDIT_TEAM_ROW) {
      const n = recipe.teams.length;
      team = (((viewTeam(recipe, { team }) + (delta === 0 ? 1 : delta)) % n) + n) % n;
      return;
    }
    const list = delta === 0 ? customWeapons(recipe, id) : null;
    if (list !== null) {
      armsRow = id;
      arms.open(list, id === 'allowed' ? 'weapons.page.title' : 'weapons.page.team');
      return;
    }
    typing = customNameEntry(
      id,
      delta,
      platform,
      deps.usesGamepad(),
      () => recipe,
      (r) => {
        recipe = r;
        rebuild();
      },
    );
    if (typing !== null) {
      note = typing.system ? t('custom.typing') : '';
      return;
    }
    const before = recipe;
    let next = stepCustom(tabId, recipe, id, delta, lim(), { team });
    note = '';
    if (id === 'mode') {
      const fromBase = isBaseCard(customCard(before));
      const toBase = isBaseCard(customCard(next));
      if (fromBase && !toBase) baseMemory = before;
      else if (!fromBase && toBase && baseMemory !== null) next = customFromBase(baseMemory, next, lim());
      if (toBase) baseMemory = null;
    }
    if (id === 'map' && next.map !== before.map) {
      // M13 (Q3a): o corte do mapa avisa, e o pedido de antes volta no mapa que couber (GDD §4.5.1).
      const asked = wanted ?? before.teams;
      const fit = refitBots(next, asked, lim());
      next = fit.recipe;
      if (fit.cut > 0) {
        wanted = asked;
        note = t('custom.mapCut', { map: mapName(next.map), n: customMapCap(next, lim()) + 1, cut: fit.cut });
      } else if (wanted !== null) {
        wanted = null;
        note = t('custom.mapBack');
      }
    } else if (next.teams !== before.teams) wanted = null;
    recipe = next;
    if (id === CUSTOM_RESET_ROW) {
      note = t('custom.resetDone');
      // Revisão: a linha "Voltar ao padrão" some; o foco vai para a última linha da aba (não para o Começar).
      const rows = customRows(tabId, recipe, { team });
      const last = rows[rows.length - 1];
      if (last !== undefined) menu.focus(CUSTOM_ROW_PREFIX + last.id);
    }
  }

  /** A página das armas fechou: a lista vai para a receita. */
  function closeArms(): void {
    if (armsRow === null) return;
    if (arms.changed) recipe = withCustomWeapons(recipe, armsRow, arms.weapons);
    note = arms.kept ? t('weapons.page.kept') : '';
    armsRow = null;
    rebuild();
  }

  function act(a: string, delta = 0): CustomOutcome {
    if (armsRow !== null) {
      if (!arms.act(a, delta)) closeArms();
      return OPEN;
    }
    if (a === CUSTOM_ACTION.back) return back();
    if (a === CUSTOM_ACTION.start) return { kind: 'start', recipe };
    if (a === CUSTOM_ACTION.watch && !room) return { kind: 'watch', recipe };
    backArmed = false;
    if (a === CUSTOM_ACTION.save) {
      if (editing !== null) {
        const ok = save.savePreset({ ...recipe, name: editing, seed: 0 });
        note = ok ? t('custom.overwritten', { name: editing }) : t('custom.full');
        // Revisão: gravado, o Voltar sai sem perguntar.
        if (ok) openedKey = recipeKey(recipe);
      } else note = saveCustomPreset(save, recipe);
    } else if (a === CUSTOM_ROW_PREFIX + CUSTOM_SHARE_ROW) {
      deps.share().openExport('preset', recipe, presetSummary(recipe));
      sharing = true;
      return OPEN;
    } else if (a.startsWith(CUSTOM_TAB_PREFIX)) {
      tab = Number(a.slice(CUSTOM_TAB_PREFIX.length));
      note = '';
    } else if (a.startsWith(CUSTOM_ROW_PREFIX)) step(a.slice(CUSTOM_ROW_PREFIX.length), delta);
    rebuild();
    return OPEN;
  }

  return {
    get recipe() {
      return recipe;
    },
    get tab() {
      return tab;
    },
    get note() {
      return note;
    },
    get team() {
      return viewTeam(recipe, { team });
    },
    get sideWidth() {
      return sideWidth;
    },
    get focus() {
      return menu.focusedId;
    },
    open(o) {
      typing?.close();
      typing = null;
      sharing = false;
      armsRow = null;
      recipe = o.recipe;
      tab = o.tab ?? 0;
      room = o.room === true;
      editing = o.editing ?? null;
      team = viewTeam(recipe);
      wanted = null;
      backArmed = false;
      baseMemory = null;
      fromModes = o.fromModes === true;
      openedTab = tab;
      openedKey = recipeKey(recipe);
      note = editing !== null ? t('custom.editing', { name: editing }) : '';
      deps.draft.opened(recipe, tab);
      menu.focus('start');
      rebuild();
    },
    act,
    frame(input, raw, game, list, start) {
      // R37: no Tamanho da interface que as abas e os botões do canto aguentam.
      const ui = tabsFit.frame(game, tabLabels, buttonLabels);
      // Revisão: a ficha na largura que sobra à direita das linhas (sai se não couber).
      const width = customSideWidth(ui.width / Math.max(1e-6, ui.scale));
      if (width !== sideWidth) {
        sideWidth = width;
        rebuild();
      }
      if (sharing) {
        const r = deps.share().frame(input, raw, ui, list);
        if (r.open) return OPEN;
        sharing = false;
        note = r.note;
        rebuild();
        menu.draw(list, ui);
        return OPEN;
      }
      if (armsRow !== null) {
        if (arms.frame(input, raw, ui, list)) return OPEN;
        closeArms();
        menu.draw(list, ui);
        return OPEN;
      }
      // M9 (fase 3): o nome de um time: o teclado do jogo desenha por cima; com o do sistema, a tela fica parada.
      if (typing !== null) {
        const r = typing.frame(input, raw, ui, list);
        if (r !== 'done') {
          if (r === 'system') menu.draw(list, ui);
          return OPEN;
        }
        typing = null;
        note = '';
        rebuild();
      }
      const nav = menu.update(input, raw, ui);
      let out = OPEN;
      if (start) out = act(CUSTOM_ACTION.start);
      else if (nav.tab !== 0) {
        const count = customTabs(recipe).length;
        tab = (tab + nav.tab + count) % count;
        followTab(menu, tab);
        note = '';
        backArmed = false;
        rebuild();
      } else if (nav.back) out = back();
      else if (nav.activated !== null) out = act(nav.activated, nav.delta);
      if (out.kind !== 'open') return out;
      // Refino R4c: a frase de ajuda (M13: e a ficha) segue o foco.
      if (menu.focusedId !== builtFocus) rebuild();
      // (O compartilhar ou o teclado que abriu agora desenham a partir do próximo quadro.)
      menu.draw(list, ui);
      return OPEN;
    },
  };
}
