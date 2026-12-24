import { presetLevel, selectPlatformProfile, type BotLevel, type MatchRecipe } from '@boboforces/format';
import type { DeviceKind, MenuInput, RawInputState } from '@boboforces/input';
import type { Platform } from '@boboforces/platform-api';
import {
  BRIEF_ACTION,
  BRIEF_ROW_PREFIX,
  briefingMetrics,
  briefingTree,
  enterProgress,
  enterSlidePx,
  fadeCommands,
  HUB_ACTION,
  HUB_CARD_PREFIX,
  HUB_CATEGORY_COLORS,
  hubMetrics,
  modesHubShowcaseTree,
  modesHubTree,
  t,
  type BriefingRowView,
  type BriefingState,
  type DrawList,
  type HubHint,
  type HubMetrics,
  type LayoutResult,
  type HubSectionView,
  type HubShowcaseView,
  type ModesHubState,
  type StringKey,
} from '@boboforces/ui';
import { createMenuController, type UiFrame } from './menu.ts';
import { firstContentCommand } from './menu-entry.ts';
import {
  BRIEF_ROWS,
  briefLine,
  briefRecipe,
  briefValue,
  buildHub,
  cardForRecipe,
  durationText,
  entryChips,
  settingsFor,
  sizeKind,
  sizeRange,
  stepBrief,
  type BriefRow,
  type BriefSettings,
  type HubEntry,
  type HubLimits,
  type HubSection,
} from './modes-catalog.ts';
import { roomLimits } from './online-presets.ts';
import { hasLadder, ladderPhrase } from './gun-game-rows.ts';
import { presetSummary } from './presets-ui.ts';

/**
 * M13 (frente C, ARCHITECTURE §24.3): o fluxo do hub de Modos e do briefing, no pedaço dos editores (como a Oficina e o
 * Surpreenda-me): o `game` abre (`open`), chama `frame` 1x por quadro e segue o que ele devolve (começar a receita,
 * assistir, personalizar, abrir o Surpreenda-me, voltar). O +/Start é do `game` (`startButtonHeld`): ele chama `start`.
 *
 * - O hub: o D-pad anda pelos cards (o foco espacial), LB/RB pulam de fileira na mesma coluna, A abre o briefing (a
 *   Personalizada e o Surpreenda-me abrem a tela deles), + começa o card com o foco na hora. O foco abre no card da última
 *   partida (na 1ª vez e sempre que houve partida nova desde a última abertura; senão, onde estava).
 * - O briefing: as linhas do modo (LB/RB também trocam o mapa), VOLTAR · PERSONALIZAR · ASSISTIR · COMEÇAR.
 * - **O nível que segue:** o nível escolhido num briefing vale para todos os cards de modo (antes, cada card entrava em
 *   Normal); as outras linhas ficam guardadas por card na sessão. O Continuar e os Prontos jogam a receita deles (mudar o
 *   nível num deles também passa a valer para os cards de modo).
 * - As entradas animadas (`ui/src/motion.ts`): a vista que entra (hub ↔ briefing) e a vitrine quando o card muda.
 */

export type ModesHubOutcome =
  | { readonly kind: 'open' }
  | { readonly kind: 'back' }
  /** Começar a receita (`watch` = o Aquário: só os bots jogam). `entry` é o card. */
  | { readonly kind: 'play'; readonly recipe: MatchRecipe; readonly watch: boolean; readonly entry: string }
  /** Abrir a Personalizada com a receita (`null` = o card Personalizada: o rascunho da sessão). */
  | { readonly kind: 'custom'; readonly recipe: MatchRecipe | null }
  /** Abrir o Surpreenda-me (`play` = o + no card: sortear e jogar direto). */
  | { readonly kind: 'surprise'; readonly play: boolean }
  /** M14 (E): o Arsenal (as armas uma a uma). */
  | { readonly kind: 'arsenal' };

export interface ModesHubDeps {
  readonly platform: Platform;
  /** As últimas partidas (a mais nova primeiro) e os favoritos já resolvidos, lidos a cada `open`. */
  readonly recent: () => readonly MatchRecipe[];
  readonly favorites: () => readonly MatchRecipe[];
  /** Reduzir efeitos (o ajuste e o `prefers-reduced-motion`): as entradas ficam instantâneas. */
  readonly reduceMotion?: () => boolean;
  /**
   * Revisão: quantos jogadores locais estão no sofá agora (padrão 1): o teto de bots da linha Bots é o do perfil com esse
   * tanto de vistas (no Switch, 16 com 2 e 12 com 3 ou 4), como na hora de jogar.
   */
  readonly seats?: () => number;
  /**
   * M13 (E): o hub da sala do Online (o host escolhe a partida dela; `buildHub` com `room`): o título "Partida da sala",
   * o COMEÇAR vira "Usar na sala" (o `play` devolve a receita para a sala), sem o ASSISTIR (não há Aquário online) e sem
   * as linhas da última partida solo nos cards (cada card abre com a receita da sala).
   */
  readonly room?: boolean;
}

/** M13 (E): onde o foco abre (o "Outro modo" do resultado e a sala, que lembra o card escolhido). */
export interface ModesHubOpen {
  /** O card que joga esta receita (`cardForRecipe`; o "Outro modo": o card da partida que acabou). */
  readonly focus?: MatchRecipe | null;
  /** O id da entrada (`warfare.tdm`, `x1`, `recent:0`…); vale mais que `focus` quando existe no hub. */
  readonly focusId?: string | null;
}

export interface ModesHubFlow {
  /**
   * Abre no hub (relê os recentes e os favoritos). M13 (E): com `options`, o foco abre no card pedido (senão, o da
   * última partida, como antes).
   */
  open(options?: ModesHubOpen): void;
  readonly view: 'hub' | 'briefing';
  readonly sections: readonly HubSection[];
  /** O card da vitrine (o último card com o foco) e o do briefing aberto. */
  readonly focused: HubEntry | null;
  readonly briefing: HubEntry | null;
  /** O nível que segue entre os cards de modo. */
  readonly level: BotLevel;
  setLevel(level: BotLevel): void;
  /** As linhas de um card agora (com o nível que segue) e a receita que ele joga. */
  settingsOf(entryId: string): BriefSettings | null;
  recipeFor(entryId: string): MatchRecipe | null;
  /** Um botão (o `frame` chama pelo menu; os testes, direto). `delta`: nas linhas, -1 ou +1 (0 = o confirmar). */
  act(action: string, delta?: number): ModesHubOutcome;
  /** LB/RB: no hub, a fileira anterior ou a próxima; no briefing, o mapa. */
  tab(delta: number): void;
  /** O +/Start: no hub, o card com o foco começa na hora; no briefing, o COMEÇAR. */
  start(): ModesHubOutcome;
  /** 1x por quadro: o menu, o ponteiro e o desenho. `frameMs` anda as entradas animadas. */
  frame(menu: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame, list: DrawList, frameMs?: number): ModesHubOutcome;
  /** O foco da vista aberta e o layout dela e da vitrine no último quadro (os testes e os prints). */
  readonly focusedId: string | null;
  readonly layout: LayoutResult | null;
  readonly showcaseLayout: LayoutResult | null;
}

const OPEN: ModesHubOutcome = { kind: 'open' };
const BACK: ModesHubOutcome = { kind: 'back' };

const ROW_LABEL: Readonly<Record<BriefRow, StringKey>> = {
  map: 'quick.map',
  level: 'quick.level',
  size: 'quick.size',
  ladder: 'quick.ladder' as StringKey,
  minutes: 'quick.minutes',
};

/** O nível da partida mais nova que tem bots de nível (`null` = nenhuma). */
function firstLevel(recipes: readonly MatchRecipe[]): BotLevel | null {
  for (const r of recipes) {
    const l = presetLevel(r);
    if (l !== null) return l;
  }
  return null;
}

/** A ajuda de cada linha do briefing (a linha Bots e a Duração dizem o que contam no modo). */
function rowHelp(entry: HubEntry, row: BriefRow, s: BriefSettings): string {
  switch (row) {
    case 'map':
      return t('brief.help.map');
    case 'level':
      return t('brief.help.level');
    case 'size': {
      const kind = sizeKind(entry);
      return t(
        kind === 'sides'
          ? 'brief.help.sizeSides'
          : kind === 'support'
            ? 'brief.help.support'
            : kind === 'crowd'
              ? 'brief.help.sizeCrowd'
              : 'brief.help.sizeBots',
      );
    }
    case 'ladder':
      return ladderPhrase(s.ladder ?? 'random');
    case 'minutes':
      return entry.card === 'zombies' ? t('brief.help.waves') : t('brief.help.minutes');
  }
}

/** Uma entrada animada: reinicia quando a chave muda, anda com o quadro. */
interface Entrance {
  key: unknown;
  elapsed: number;
}

export function createModesHubFlow(deps: ModesHubDeps): ModesHubFlow {
  const platform = deps.platform;
  const family = platform.features.profileHint;
  const room = deps.room === true;
  /**
   * O teto da linha Bots com os assentos de agora (o sofá pode mudar entre uma abertura e outra). M13 (E, revisão): na
   * sala, o teto de host do aparelho (`roomLimits`: no celular, 8), o mesmo que o Começar da sala aplica.
   */
  const limits = (): HubLimits => ({
    maxBots: room
      ? roomLimits(family, false).maxBots
      : selectPlatformProfile(family, Math.max(1, deps.seats?.() ?? 1)).maxBots,
  });
  const hubMenu = createMenuController();
  const showcaseMenu = createMenuController();
  const briefMenu = createMenuController();

  let sections: HubSection[] = [];
  /** O card de cada ação (`hub:<id>`) e de cada id. */
  const byAction = new Map<string, HubEntry>();
  const byId = new Map<string, HubEntry>();
  let sectionViews: HubSectionView[] = [];
  let recents: readonly MatchRecipe[] = [];
  /** As linhas de cada card na sessão (as do Continuar e dos Prontos valem até o próximo `open`). */
  const settings = new Map<string, BriefSettings>();
  /**
   * Revisão: sem partida nenhuma, o nível da estreia (De boa, o `DEBUT_PRESET`). M13 (E, revisão): na sala, o das
   * receitas dela (Normal), e só o que o host escolhe nos briefings da sala segue (as partidas solo não mexem).
   */
  let level: BotLevel = room ? 'normal' : 'chill';
  let view: 'hub' | 'briefing' = 'hub';
  let selected: HubEntry | null = null;
  let current: HubEntry | null = null;
  /** A última partida da abertura anterior (partida nova desde então: o foco volta ao card dela). */
  let lastSeen: MatchRecipe | null | undefined = undefined;

  // O que as árvores montadas usaram (refaz quando muda).
  let dirty = true;
  let builtRevision = -1;
  let builtDevice: DeviceKind | null = null;
  let hubFocus: string | null = null;
  let briefFocus: string | null = null;
  /** Quantos cards por fileira o último hub montou (a coluna que o LB/RB mantém). */
  let hubPerRow = 6;
  const viewIn: Entrance = { key: 'hub', elapsed: Number.POSITIVE_INFINITY };
  const showcaseIn: Entrance = { key: null, elapsed: Number.POSITIVE_INFINITY };

  function settingsOf(e: HubEntry): BriefSettings {
    const lim = limits();
    let s = settings.get(e.id);
    if (s === undefined) {
      // A última partida deste card abre como estava (como a Partida Rápida); senão, a receita de série. M13 (E): na
      // sala, sempre a receita dela (o Bobo Zombies coop com os 3 bots de apoio, não o solo da última partida).
      const from = e.kind === 'mode' && !room ? (recents.find((r) => cardForRecipe(r) === e.card) ?? null) : null;
      s = settingsFor(e, level, lim, from);
      settings.set(e.id, s);
    }
    if (e.kind !== 'mode') return s;
    // O nível que segue e o teto de agora (com mais gente no sofá, menos bots).
    const range = sizeRange(e, s.map, lim);
    const size = Math.max(range.min, Math.min(range.max, s.size));
    return s.level !== level || size !== s.size ? { ...s, level, size } : s;
  }

  function recipeOf(e: HubEntry): MatchRecipe | null {
    return e.kind === 'mode' || e.kind === 'recipe' ? briefRecipe(e, settingsOf(e), limits()) : null;
  }

  function hubHints(device: DeviceKind | null): HubHint[] {
    if (device === 'gamepad') {
      const sw = platform.id === 'switch';
      return [
        { keys: [t('hub.key.confirm')], label: t('hub.hint.choose') },
        { keys: [t('hub.key.start')], label: t(room ? 'hub.hint.use' : 'hub.hint.start') },
        { keys: [t(sw ? 'hub.key.l' : 'hub.key.lb'), t(sw ? 'hub.key.r' : 'hub.key.rb')], label: t('hub.hint.row') },
      ];
    }
    if (device === 'keyboardMouse') {
      return [
        { keys: [t('hub.key.enter')], label: t('hub.hint.choose') },
        { keys: [t('hub.key.q'), t('hub.key.e')], label: t('hub.hint.row') },
      ];
    }
    return [];
  }

  function briefHints(device: DeviceKind | null, maps: number): HubHint[] {
    const out: HubHint[] = [];
    if (device === 'gamepad') {
      const sw = platform.id === 'switch';
      out.push({ keys: [t('hub.key.start')], label: t(room ? 'hub.hint.use' : 'quick.start') });
      if (maps > 1) {
        out.push({
          keys: [t(sw ? 'hub.key.l' : 'hub.key.lb'), t(sw ? 'hub.key.r' : 'hub.key.rb')],
          label: t('hub.hint.map'),
        });
      }
    } else if (device === 'keyboardMouse' && maps > 1) {
      out.push({ keys: [t('hub.key.q'), t('hub.key.e')], label: t('hub.hint.map') });
    }
    return out;
  }

  function showcaseOf(e: HubEntry | null): HubShowcaseView | null {
    if (e === null) return null;
    return {
      sprite: e.sprite,
      label: t(`hub.cat.${e.category}`),
      icon: `icon:${e.category}`,
      color: HUB_CATEGORY_COLORS[e.category] ?? HUB_CATEGORY_COLORS['classics']!,
      name: e.name,
      line: briefLine(e, settingsOf(e)),
      chips: entryChips(e, recipeOf(e), family, room ? limits().maxBots : undefined),
    };
  }

  /** Revisão: as medidas do hub por tamanho de tela (medir os nomes a cada passo do D-pad custava 0,6 ms no PC). */
  let metrics: HubMetrics | null = null;
  let metricsRevision = -1;

  function rebuildHub(ui: UiFrame, device: DeviceKind | null): void {
    if (metrics === null || metricsRevision !== ui.revision) {
      // O nome mais largo dos cards do catálogo decide quantos cabem por fileira (um favorito longo é cortado).
      const names: string[] = [];
      for (const s of sections) if (s.category !== 'continue') for (const e of s.entries) names.push(e.name);
      metrics = hubMetrics(ui, names);
      metricsRevision = ui.revision;
    }
    hubFocus = hubMenu.focusedId;
    hubPerRow = metrics.perRow;
    // Revisão: só o card com o foco fica cheio (com o foco no Voltar, nenhum card fica âmbar).
    const onCard = hubFocus !== null && byAction.has(hubFocus);
    const state: ModesHubState = {
      sections: sectionViews,
      focusedId: onCard ? (selected?.id ?? null) : null,
      showcase: showcaseOf(selected),
      hints: hubHints(device),
      metrics,
      ...(room ? { title: { key: 'online.match.title' } as const } : {}),
    };
    hubMenu.setRoot(modesHubTree(state));
    showcaseMenu.setRoot(modesHubShowcaseTree(state));
  }

  function briefingState(e: HubEntry, ui: UiFrame, device: DeviceKind | null): BriefingState {
    const s = settingsOf(e);
    const r = briefRecipe(e, s, limits());
    const rows: BriefingRowView[] = BRIEF_ROWS.filter((row) => e.rows.includes(row)).map((row) => ({
      id: row,
      label: { key: ROW_LABEL[row] },
      value: briefValue(e, s, row),
      ...(row === 'map' && e.maps.length < 2 ? { fixed: true } : {}),
    }));
    briefFocus = briefMenu.focusedId;
    const focusRow = briefFocus?.startsWith(BRIEF_ROW_PREFIX)
      ? (briefFocus.slice(BRIEF_ROW_PREFIX.length) as BriefRow)
      : null;
    const help =
      briefFocus === BRIEF_ACTION.watch
        ? t('brief.help.watch')
        : briefFocus === BRIEF_ACTION.custom
          ? t('brief.help.custom')
          : focusRow !== null && e.rows.includes(focusRow)
            ? rowHelp(e, focusRow, s)
            : '';
    const index = Math.max(0, e.maps.indexOf(s.map));
    return {
      label: t(`hub.cat.${e.category}`),
      icon: `icon:${e.category}`,
      color: HUB_CATEGORY_COLORS[e.category] ?? HUB_CATEGORY_COLORS['classics']!,
      name: e.name,
      line: briefLine(e, s),
      image: `map:${s.map}`,
      strip: e.maps.map((m) => `map:${m}`),
      stripIndex: index,
      caption: e.maps.length > 1 ? t('brief.mapOf', { i: index + 1, n: e.maps.length }) : t('brief.mapOnly'),
      rows,
      summary: r === null ? '' : briefSummary(r),
      help,
      // M13 (E): na sala, sem o ASSISTIR (o Aquário não é online) e o COMEÇAR leva a partida para a sala.
      watch: !room && r !== null && r.mode !== 'training',
      custom: r !== null && r.mode !== 'training',
      hints: briefHints(device, e.maps.length),
      metrics: briefingMetrics(ui, rows.length, e.maps.length),
      ...(room ? { startLabel: { key: 'custom.useInRoom' } as const } : {}),
    };
  }

  /**
   * "Times · Normal · 4 contra 4 · Construto · 5 min ou 30 abates". M14 (T): no Gun Game, sem o "Todos contra todos" que ele
   * é por baixo (no celular, o tempo da escada não cabia).
   */
  function briefSummary(r: MatchRecipe): string {
    const sep = t('summary.separator');
    const text = presetSummary(r);
    const parts = [hasLadder(r) ? text.slice(text.indexOf(sep) + sep.length) : text, durationText(r)];
    return parts.filter((p) => p !== '').join(sep);
  }

  /** As árvores do quadro: refeitas quando o tamanho, o dispositivo ou o estado mudaram. */
  function sync(ui: UiFrame, device: DeviceKind | null): void {
    if (!dirty && ui.revision === builtRevision && device === builtDevice) return;
    dirty = false;
    builtRevision = ui.revision;
    builtDevice = device;
    if (view === 'hub') rebuildHub(ui, device);
    else if (current !== null) briefMenu.setRoot(briefingTree(briefingState(current, ui, device)));
  }

  function markDirty(): void {
    dirty = true;
  }

  function play(e: HubEntry, watch: boolean): ModesHubOutcome {
    const recipe = recipeOf(e);
    return recipe === null ? OPEN : { kind: 'play', recipe, watch, entry: e.id };
  }

  function openBriefing(e: HubEntry): void {
    current = e;
    view = 'briefing';
    briefMenu.focus(BRIEF_ACTION.start);
    briefFocus = BRIEF_ACTION.start;
    viewIn.key = 'briefing';
    viewIn.elapsed = 0;
    markDirty();
  }

  function toHub(): void {
    view = 'hub';
    viewIn.key = 'hub';
    viewIn.elapsed = 0;
    // A vitrine volta junto com a vista (sem entrar duas vezes).
    showcaseIn.key = selected;
    showcaseIn.elapsed = Number.POSITIVE_INFINITY;
    markDirty();
  }

  function select(e: HubEntry | null): void {
    if (e === selected) return;
    selected = e;
    markDirty();
  }

  function act(action: string, delta = 0): ModesHubOutcome {
    if (action === HUB_ACTION.back) {
      if (view === 'hub') return BACK;
      toHub();
      return OPEN;
    }
    const card = byAction.get(action);
    if (card !== undefined) {
      select(card);
      if (card.kind === 'custom') return { kind: 'custom', recipe: null };
      if (card.kind === 'surprise') return { kind: 'surprise', play: false };
      if (card.kind === 'arsenal') return { kind: 'arsenal' };
      openBriefing(card);
      return OPEN;
    }
    const e = current;
    if (e === null) return OPEN;
    switch (action) {
      case BRIEF_ACTION.back:
        toHub();
        return OPEN;
      case BRIEF_ACTION.start:
        return play(e, false);
      case BRIEF_ACTION.watch:
        return room || recipeOf(e)?.mode === 'training' ? OPEN : play(e, true);
      case BRIEF_ACTION.custom: {
        // O Bobo Training não tem o PERSONALIZAR (a Personalizada levaria o treino para os recentes).
        const r = recipeOf(e);
        return r === null || r.mode === 'training' ? OPEN : { kind: 'custom', recipe: r };
      }
    }
    if (action.startsWith(BRIEF_ROW_PREFIX)) {
      const row = action.slice(BRIEF_ROW_PREFIX.length) as BriefRow;
      if (e.rows.includes(row)) {
        const next = stepBrief(e, settingsOf(e), row, delta === 0 ? 1 : delta, limits());
        settings.set(e.id, next);
        // O nível que segue: vale para todos os cards de modo.
        if (row === 'level') level = next.level;
        markDirty();
      }
    }
    return OPEN;
  }

  function tab(delta: number): void {
    if (delta === 0) return;
    if (view === 'briefing') {
      if (current !== null && current.maps.length > 1) act(BRIEF_ROW_PREFIX + 'map', delta);
      return;
    }
    if (selected === null) return;
    const si = sections.findIndex((s) => s.entries.includes(selected!));
    const target = sections[si + delta];
    if (si < 0 || target === undefined) return;
    const perRow = Math.max(1, hubPerRow);
    const col = sections[si]!.entries.indexOf(selected) % perRow;
    const e = target.entries[Math.min(col, Math.min(perRow, target.entries.length) - 1)]!;
    hubMenu.focus(HUB_CARD_PREFIX + e.id);
    select(e);
  }

  function start(): ModesHubOutcome {
    if (view === 'briefing' && current !== null) return play(current, false);
    const e = selected;
    if (e === null) return OPEN;
    if (e.kind === 'custom') return { kind: 'custom', recipe: null };
    if (e.kind === 'surprise') return { kind: 'surprise', play: true };
    if (e.kind === 'arsenal') return { kind: 'arsenal' };
    return play(e, false);
  }

  function open(options: ModesHubOpen = {}): void {
    recents = deps.recent();
    const favorites = deps.favorites();
    sections = buildHub({ family, recent: recents, favorites, ...(room ? { room: true } : {}) });
    byAction.clear();
    byId.clear();
    for (const s of sections) {
      for (const e of s.entries) {
        byAction.set(HUB_CARD_PREFIX + e.id, e);
        byId.set(e.id, e);
      }
    }
    sectionViews = sections.map((s) => ({
      id: s.category,
      label: t(`hub.cat.${s.category}`),
      icon: `icon:${s.category}`,
      color: HUB_CATEGORY_COLORS[s.category] ?? HUB_CATEGORY_COLORS['classics']!,
      cards: s.entries.map((e) => ({
        id: e.id,
        name: e.name,
        sprite: e.sprite,
        color: HUB_CATEGORY_COLORS[s.category] ?? HUB_CATEGORY_COLORS['classics']!,
        ...(e.pcOnly ? { badge: t('hub.chip.pcOnly') } : {}),
      })),
    }));
    metrics = null;
    // As linhas do Continuar e dos Prontos são da receita de agora (os índices andam com os recentes).
    for (const id of [...settings.keys()]) if (!byId.has(id) || byId.get(id)!.kind === 'recipe') settings.delete(id);
    const last = recents[0] ?? null;
    // Revisão: uma partida nova (jogada daqui ou de fora: o JOGAR, a Personalizada, o sofá) puxa o nível dela e as linhas
    // do card dela. Na 1ª abertura, o nível da última partida que tem bots de nível.
    if (!room && last !== lastSeen && last !== null) {
      const own = presetLevel(last) ?? (lastSeen === undefined ? firstLevel(recents) : null);
      if (own !== null) level = own;
      const card = cardForRecipe(last);
      if (card !== null) settings.delete(card);
    }
    // O foco no card da última partida: na 1ª vez e quando houve partida nova; senão, onde estava.
    const focusId = hubMenu.focusedId;
    if (last !== lastSeen || focusId === null || !byAction.has(focusId)) {
      const card = last === null ? null : cardForRecipe(last);
      const e = (card !== null ? byId.get(card) : undefined) ?? byId.get('recent:0') ?? sections[0]?.entries[0] ?? null;
      if (e !== null) hubMenu.focus(HUB_CARD_PREFIX + e.id);
      selected = e;
    } else selected = byAction.get(focusId) ?? null;
    // M13 (E): o foco pedido (o card da partida do "Outro modo"; o card que a sala escolheu da última vez).
    const asked = options.focusId ?? null;
    const askedCard = options.focus ? cardForRecipe(options.focus) : null;
    const want =
      (asked !== null ? byId.get(asked) : undefined) ?? (askedCard !== null ? byId.get(askedCard) : undefined);
    if (want !== undefined) {
      hubMenu.focus(HUB_CARD_PREFIX + want.id);
      selected = want;
    }
    lastSeen = last;
    view = 'hub';
    current = null;
    // A tela entra pela entrada do `game` (a troca de tela): aqui, nada a animar.
    viewIn.key = 'hub';
    viewIn.elapsed = Number.POSITIVE_INFINITY;
    showcaseIn.key = selected;
    showcaseIn.elapsed = Number.POSITIVE_INFINITY;
    markDirty();
  }

  /** O foco andou no hub: a vitrine segue o card (o Voltar não muda a vitrine). */
  function followHubFocus(): void {
    const id = hubMenu.focusedId;
    if (id === hubFocus) return;
    hubFocus = id;
    const e = id === null ? undefined : byAction.get(id);
    if (e !== undefined) select(e);
    // Do card para o Voltar (ou de volta): o card perde (ou ganha) o cheio do foco.
    markDirty();
  }

  function draw(list: DrawList, ui: UiFrame, frameMs: number): void {
    const reduce = deps.reduceMotion?.() ?? false;
    const from = list.count;
    if (view === 'hub') {
      hubMenu.draw(list, ui);
      const mid = list.count;
      showcaseMenu.draw(list, ui);
      if (showcaseIn.key !== selected) {
        showcaseIn.key = selected;
        showcaseIn.elapsed = 0;
      } else showcaseIn.elapsed += frameMs;
      const p = enterProgress(showcaseIn.elapsed, undefined, reduce);
      if (p < 1) fadeCommands(list, mid, p, 0, enterSlidePx(p) * ui.scale);
    } else briefMenu.draw(list, ui);
    viewIn.elapsed += frameMs;
    const p = enterProgress(viewIn.elapsed, undefined, reduce);
    if (p < 1) fadeCommands(list, firstContentCommand(list, from), p, 0, enterSlidePx(p) * ui.scale);
  }

  return {
    open,
    get view() {
      return view;
    },
    get sections() {
      return sections;
    },
    get focused() {
      return selected;
    },
    get briefing() {
      return view === 'briefing' ? current : null;
    },
    get focusedId() {
      return view === 'hub' ? hubMenu.focusedId : briefMenu.focusedId;
    },
    get layout() {
      return view === 'hub' ? hubMenu.layout : briefMenu.layout;
    },
    get showcaseLayout() {
      return view === 'hub' ? showcaseMenu.layout : null;
    },
    get level() {
      return level;
    },
    setLevel(next) {
      if (next === level) return;
      level = next;
      markDirty();
    },
    settingsOf(id) {
      const e = byId.get(id);
      return e === undefined ? null : settingsOf(e);
    },
    recipeFor(id) {
      const e = byId.get(id);
      return e === undefined ? null : recipeOf(e);
    },
    act,
    tab,
    start,
    frame(menu, raw, ui, list, frameMs = 1000 / 60) {
      const device = menu.lastDevice;
      sync(ui, device);
      const nav = view === 'hub' ? hubMenu.update(menu, raw, ui) : briefMenu.update(menu, raw, ui);
      let out = OPEN;
      if (nav.back) out = act(view === 'hub' ? HUB_ACTION.back : BRIEF_ACTION.back);
      else if (nav.tab !== 0) tab(nav.tab);
      else if (nav.activated !== null) out = act(nav.activated, nav.delta);
      if (out.kind !== 'open') return out;
      if (view === 'hub') followHubFocus();
      else if (briefMenu.focusedId !== briefFocus) markDirty();
      sync(ui, device);
      draw(list, ui, frameMs);
      return out;
    },
  };
}
