import {
  DEBUT_PRESET,
  RECIPE_RANGES,
  SQUAD_FORMAT,
  SQUAD_LIMITS,
  squadSize,
  type BotDocument,
  type BotRef,
  type MatchRecipe,
  type SquadDocument,
} from '@boboforces/format';
import type { MenuInput, RawInputState } from '@boboforces/input';
import type { Platform, TextInputSession } from '@boboforces/platform-api';
import type { Rng } from '@boboforces/shared';
import {
  buildTabbed,
  t,
  TABBED_ROW_PREFIX,
  WORKSHOP_ACTION,
  WORKSHOP_BOT_PREFIX,
  workshopScreen,
  type DrawList,
  type MenuNavigation,
  type StringKey,
  type TabbedRow,
  type WorkshopActionView,
  type WorkshopGroup,
} from '@boboforces/ui';
import { botCardLines, botDisplayName, copyName, isBuiltinBot, newBotId } from './bot-card.ts';
import { rollBotName } from './bot-names.ts';
import { customCard, customCardName, versusRecipe, type CustomLimits } from './custom-match.ts';
import { createMenuController, type UiFrame } from './menu.ts';
import { startNameEntry, type NameEntry } from './name-entry.ts';
import { cleanTypedName } from './names.ts';
import { createOnscreenKeyboard, type OnscreenKeyboard } from './onscreen-keyboard.ts';
import { presetLines } from './presets-ui.ts';
import type { SaveStore } from './save-store.ts';
import type { ShareFlow } from './share.ts';

/**
 * M8 (fase 2): a Oficina inteira no pedaço dos editores (o menu da web está no teto de 350 KB; antes ela morava no
 * `game.ts`): a biblioteca dos bots (favoritos, os seus e os de fábrica) e dos **esquadrões**, o card do escolhido e as
 * ações (Editar, Duplicar, Favoritar, Apagar, Compartilhar), o compartilhar (a tela de códigos, por cima) e o editor de
 * esquadrões (o nome e até 8 bots com quantos de cada). Editar um bot volta para o `game`, que abre o Laboratório.
 */
export interface WorkshopDeps {
  readonly platform: Platform;
  readonly save: SaveStore;
  readonly rng: Rng;
  readonly factoryBots: readonly BotDocument[];
  /** A tela de compartilhar (a mesma da Partida personalizada; o `game` cria). */
  share(): ShareFlow;
  /** O último aperto foi num controle (na web, o teclado do sistema não aparece: o do jogo no lugar). */
  usesGamepad(): boolean;
  /** M13 (Q3a): os tetos da Personalizada (o "Jogar contra" monta a partida dentro deles). */
  readonly limits?: CustomLimits;
  /** M13 (Q3a): a partida de agora (a do JOGAR): o "Jogar contra" troca o time adversário dela. */
  base?(): MatchRecipe;
  /** M13 (Q3a, revisão): o aparelho roda a partida (o Royale Grande só no PC): as outras ficam fora da lista. */
  playable?(recipe: MatchRecipe): boolean;
}

export type WorkshopOutcome =
  | { readonly kind: 'open' }
  | { readonly kind: 'back' }
  /** Abre o Laboratório (`fresh` = o "+ Novo bot": o Voltar sem salvar pergunta antes de descartar). */
  | { readonly kind: 'lab'; readonly bot: BotDocument; readonly fresh?: boolean }
  /** M13 (Q3a): joga a partida salva. */
  | { readonly kind: 'play'; readonly recipe: MatchRecipe }
  /** M13 (Q3a): abre a Personalizada (Editar a partida salva, com o nome dela; o "Jogar contra", sem nome). */
  | { readonly kind: 'custom'; readonly recipe: MatchRecipe; readonly editing?: string };

export interface WorkshopFlow {
  /** Abre a lista (com `select`, no bot ou esquadrão dele; `note` é o aviso de uma linha). */
  open(select?: string | null, note?: string): void;
  /** M13 (Q3a, revisão): refaz a lista (a volta da Personalizada, que pode ter salvado uma partida). */
  refresh(): void;
  /** O jeito da tela agora e o escolhido (os testes). */
  readonly mode: 'list' | 'share' | 'squad';
  readonly selected: string;
  /** Um botão (`delta` nas linhas de opção; o `frame` chama pelo menu, os testes direto). */
  act(action: string, delta?: number): WorkshopOutcome;
  /** 1x por frame com a Oficina aberta (desenha em `list`). */
  frame(menu: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame, list: DrawList): WorkshopOutcome;
}

const OPEN: WorkshopOutcome = { kind: 'open' };
const BACK: WorkshopOutcome = { kind: 'back' };
/** O item "Novo esquadrão" no fim do grupo dos esquadrões. */
const NEW_SQUAD = '+new';
/** M13 (Q3a): o item "+ Novo bot" no começo dos seus bots. */
const NEW_BOT = '+newbot';
const SQUADS_GROUP = 'squads';
/** M13 (Q3a): as partidas salvas (o id de cada uma na lista é `preset:<nome>`: o nome é a chave delas no save). */
const PRESETS_GROUP = 'presets';
const PRESET = 'preset:';
const EMBEDDED = 'embedded:';

/**
 * M13 (Q3a, revisão): o nome da partida digitado: o do bot, mais o "×" e o ":" dos nomes gerados ("Times 4×4 De boa",
 * "Fortaleza: Fazenda"; os dois estão no atlas).
 */
export function cleanPresetName(text: string): string {
  return text
    .replace(/[^A-Za-z0-9À-ÖØ-öø-ÿ×: .,'!?&-]/gu, '')
    .replace(/\s+/gu, ' ')
    .trimStart()
    .slice(0, RECIPE_RANGES.nameMaxLength);
}

/** O nome cortado para o " 2" caber no teto (como o "Jorge 2" dos bots). */
function cutForSuffix(name: string): string {
  return Array.from(name)
    .slice(0, RECIPE_RANGES.nameMaxLength - 4)
    .join('')
    .trimEnd();
}

/** M13 (Q3a, revisão): as linhas do card da partida, com o nome do card no modo ("Gun Game", não "Todos contra todos"). */
export function presetCardLines(p: MatchRecipe): string[] {
  const lines = presetLines(p);
  lines[0] = customCardName(customCard(p));
  return lines;
}

/** M13 (Q3a): as ações em fileiras de 2 (o card cabe no 640×360). */
function pairs(list: readonly WorkshopActionView[]): WorkshopActionView[][] {
  const out: WorkshopActionView[][] = [];
  for (let i = 0; i < list.length; i += 2) out.push(list.slice(i, i + 2));
  return out;
}

function anyInputHeld(raw: Readonly<RawInputState>): boolean {
  if (raw.mouseButtons !== 0) return true;
  for (let k = 0; k < raw.keys.length; k++) if (raw.keys[k] === 1) return true;
  for (const pad of raw.gamepads) {
    if (!pad.connected) continue;
    for (let b = 0; b < pad.buttons.length; b++) if (pad.buttons[b]! >= 0.5) return true;
  }
  return false;
}

const cleanSquadName = (text: string): string => cleanTypedName(text, SQUAD_LIMITS.nameLength);

/** O esquadrão com os bots da Oficina que ele usa embutidos (o código leva junto: quem recebe não tem esses bots). */
export function squadForShare(squad: SquadDocument, bots: readonly BotDocument[]): SquadDocument {
  const docs: BotDocument[] = [];
  const entries = squad.bots.map((e) => {
    if (!e.ref.startsWith(EMBEDDED)) return e;
    const doc = bots.find((b) => b.id === e.ref.slice(EMBEDDED.length));
    // O bot que saiu da Oficina vira o Normal Bob (como no jogo): quem recebe não tem como achar.
    if (!doc) return { ...e, ref: 'builtin:normal-bob' as BotRef };
    if (!docs.includes(doc)) docs.push(doc);
    return e;
  });
  const { embeddedBots: _old, ...rest } = squad;
  return docs.length > 0 ? { ...rest, bots: entries, embeddedBots: docs } : { ...rest, bots: entries };
}

/** M8 (fase 2, revisão): um id de esquadrão livre ("q" + 6 hexas; o teste de colisão é sem o "q"). */
export function newSquadId(rng: Rng, squads: readonly SquadDocument[]): string {
  return 'q' + newBotId(rng, new Set(squads.map((q) => q.id.slice(1))));
}

export function createWorkshopFlow(deps: WorkshopDeps): WorkshopFlow {
  const { platform, save, factoryBots } = deps;
  const menu = createMenuController();
  type Mode = 'list' | 'share' | 'squad';
  let mode: Mode = 'list';
  let selected = factoryBots[0]!.id;
  let note = '';
  /** O bot ou esquadrão esperando o "Confirmar" do Apagar. */
  let confirm: string | null = null;
  let pending: WorkshopOutcome | null = null;
  // O editor de esquadrões.
  let draft: SquadDocument | null = null;
  let draftDirty = false;
  let draftDiscard = false;
  let typing: TextInputSession | null = null;
  let keyboard: OnscreenKeyboard | null = null;
  let typingFrom = '';
  /** Se o rascunho tinha mudança antes de digitar (cancelar volta a isso, e o Voltar não pede confirmação à toa). */
  let typingDirty = false;
  /** O foco da lista antes de abrir o editor (o Voltar devolve). */
  let listFocus: string | null = null;
  let hold = false;
  /** M13 (Q3a): renomeando a partida salva escolhida (o teclado do sistema ou o do jogo). */
  let renaming: NameEntry | null = null;
  let renameValue = '';
  let renameCancelled = false;
  /** M13 (Q3a): o "Colar código" (a web: o campo de texto do navegador). */
  const canPaste = platform.id !== 'switch' && platform.textInput.available;

  const findBot = (id: string): BotDocument | null =>
    save.bots.find((b) => b.id === id) ?? factoryBots.find((b) => b.id === id) ?? null;
  const findSquad = (id: string): SquadDocument | null => save.squads.find((q) => q.id === id) ?? null;
  /** M13 (Q3a): a partida salva do id da lista (`preset:<nome>`). */
  const findPreset = (id: string): (MatchRecipe & { readonly name: string }) | null => {
    if (!id.startsWith(PRESET)) return null;
    const name = id.slice(PRESET.length);
    const p = save.presets.saved.find((x) => x.name === name) as (MatchRecipe & { name: string }) | undefined;
    // Revisão: a que o aparelho não roda (o Royale Grande fora do PC) não aparece.
    return p !== undefined && (deps.playable?.(p) ?? true) ? p : null;
  };
  const presetNameOf = (p: MatchRecipe): string => p.name ?? '';

  /** O nome de um bot da entrada (o da Oficina que sumiu: o Normal Bob, como no jogo). */
  function refName(ref: BotRef): string {
    if (ref.startsWith(EMBEDDED)) {
      const doc = save.bots.find((b) => b.id === ref.slice(EMBEDDED.length));
      return doc ? botDisplayName(doc) : t('bot.name.normal-bob');
    }
    return t(`bot.name.${ref.slice('builtin:'.length)}` as StringKey);
  }

  function squadLines(q: SquadDocument): string[] {
    return [
      ...q.bots.map((e) => t('squad.line', { n: e.count, name: refName(e.ref) })),
      t('squad.total', { n: squadSize(q) }),
    ];
  }

  /** Os grupos da lista, na ordem da tela (M13: o "+ Novo bot" e as partidas salvas). */
  function groups(): WorkshopGroup[] {
    const item = (b: BotDocument): { id: string; label: string } => ({ id: b.id, label: botDisplayName(b) });
    const favorites = save.presets.botFavorites.map(findBot).filter((b): b is BotDocument => b !== null);
    return [
      { id: 'fav', titleKey: 'workshop.favorites', items: favorites.map(item), empty: '' },
      {
        id: 'mine',
        titleKey: 'workshop.mine',
        items: [{ id: NEW_BOT, label: t('workshop.newBot') }, ...save.bots.map(item)],
        empty: '',
      },
      {
        id: SQUADS_GROUP,
        titleKey: 'workshop.squads',
        items: [
          ...save.squads.map((q) => ({ id: q.id, label: q.name || t('squad.unnamed') })),
          { id: NEW_SQUAD, label: t('squad.new') },
        ],
        empty: '',
      },
      // M13 (Q3a): as partidas salvas (a Personalizada, o resultado, o código recebido e a pasta do cartão gravam).
      {
        id: PRESETS_GROUP,
        titleKey: 'workshop.presets',
        items: save.presets.saved
          .filter((p) => deps.playable?.(p) ?? true)
          .map((p) => ({ id: PRESET + presetNameOf(p), label: presetNameOf(p) })),
        empty: '',
      },
      { id: 'factory', titleKey: 'workshop.factory', items: factoryBots.map(item), empty: '' },
    ];
  }

  /** As ações do card do escolhido (a primeira recebe o foco no confirmar da lista). */
  function cardActions(kind: 'bot' | 'squad' | 'preset', deletable: boolean, favorite: boolean): WorkshopActionView[] {
    const share = platform.id !== 'switch' && platform.clipboard !== undefined;
    const A = WORKSHOP_ACTION;
    const del: WorkshopActionView = {
      id: A.delete,
      key: confirm === selected ? 'workshop.confirmDelete' : 'workshop.delete',
      danger: true,
    };
    const fav: WorkshopActionView = { id: A.favorite, key: favorite ? 'workshop.unfavorite' : 'workshop.favorite' };
    const out: WorkshopActionView[] =
      kind === 'preset'
        ? [
            { id: A.play, key: 'workshop.play' },
            { id: A.edit, key: 'workshop.edit' },
            fav,
            { id: A.rename, key: 'workshop.rename' },
            del,
          ]
        : [
            { id: A.edit, key: 'workshop.edit' },
            { id: A.duplicate, key: 'workshop.duplicate' },
            ...(kind === 'bot' ? [fav] : []),
            ...(deletable ? [del] : []),
            { id: A.versus, key: 'workshop.versus' },
          ];
    if (share) out.push({ id: A.share, key: 'workshop.share' });
    return out;
  }

  function rebuildList(): void {
    const preset = findPreset(selected);
    const squad = preset === null ? findSquad(selected) : null;
    const bot = preset === null && squad === null ? (findBot(selected) ?? factoryBots[0]!) : null;
    selected = preset !== null ? PRESET + presetNameOf(preset) : (squad?.id ?? bot!.id);
    const presetFav = preset !== null && save.presets.favorites.includes(presetNameOf(preset));
    const botFav = bot !== null && save.presets.botFavorites.includes(bot.id);
    const kind = preset !== null ? 'preset' : squad !== null ? 'squad' : 'bot';
    menu.setRoot(
      workshopScreen.build({
        groups: groups(),
        selected,
        name:
          preset !== null
            ? presetNameOf(preset)
            : squad !== null
              ? squad.name || t('squad.unnamed')
              : botDisplayName(bot!),
        lines:
          preset !== null
            ? [...presetCardLines(preset), ...(presetFav ? [t('workshop.presetFavorite')] : [])]
            : squad !== null
              ? squadLines(squad)
              : botCardLines(bot!),
        note,
        canEdit: true,
        canDelete: squad !== null || preset !== null || !isBuiltinBot(bot!),
        favorite: botFav,
        confirmDelete: confirm === selected,
        actions: pairs(cardActions(kind, squad !== null || (bot !== null && !isBuiltinBot(bot)), presetFav || botFav)),
        ...(canPaste ? { paste: true } : {}),
        ...(squad !== null ? { squad: true } : {}),
      }),
    );
  }

  /** O grupo do item `id` na lista (os favoritos só quando não está em outro). */
  function groupOf(id: string): string {
    if (id.startsWith(PRESET)) return PRESETS_GROUP;
    if (findSquad(id) !== null) return SQUADS_GROUP;
    return save.bots.some((b) => b.id === id) ? 'mine' : 'factory';
  }

  /** Escolhe o bot, esquadrão ou partida `id` e põe o foco nele (no grupo dele). */
  function focusItem(id: string): void {
    selected = id;
    rebuildList();
    menu.focus(`${WORKSHOP_BOT_PREFIX}${groupOf(id)}:${selected}`);
  }

  /** M13 (Q3a): LB e RB pulam para o 1º item do grupo de antes ou de depois (dando a volta). */
  function jumpGroup(dir: number): void {
    const list = groups().filter((g) => g.items.length > 0);
    const focused = menu.focusedId ?? '';
    let at = list.findIndex((g) => focused.startsWith(`${WORKSHOP_BOT_PREFIX}${g.id}:`));
    if (at < 0)
      at = Math.max(
        0,
        list.findIndex((g) => g.id === groupOf(selected)),
      );
    const g = list[(((at + dir) % list.length) + list.length) % list.length]!;
    menu.focus(`${WORKSHOP_BOT_PREFIX}${g.id}:${g.items[0]!.id}`);
    followFocus(menu.focusedId);
  }

  // --- o editor de esquadrões ---

  function botChoices(): BotRef[] {
    return [...factoryBots.map((b): BotRef => `builtin:${b.id}`), ...save.bots.map((b): BotRef => `embedded:${b.id}`)];
  }

  function rebuildSquad(): void {
    const q = draft!;
    const rows: TabbedRow[] = [
      // M13 (Q3a): o nome sem setas (o confirmar abre o teclado; as setas não mudam nada).
      { kind: 'value', id: 'name', labelKey: 'squad.row.name', value: q.name || t('squad.unnamed') },
    ];
    q.bots.forEach((e, i) => {
      rows.push({ kind: 'option', id: `bot${i}`, labelKey: 'squad.row.bot', value: refName(e.ref) });
      rows.push({ kind: 'option', id: `count${i}`, labelKey: 'squad.row.count', value: String(e.count) });
    });
    if (q.bots.length < SQUAD_LIMITS.entries) rows.push({ kind: 'action', id: 'add', label: { key: 'squad.add' } });
    menu.setRoot(
      buildTabbed({
        titleKey: 'squad.title',
        tabs: [],
        tab: 0,
        rows,
        summary: t('squad.total', { n: squadSize(q) }),
        note,
        // M13 (Q3a): o que a esquerda no 1 faz (tira o bot do esquadrão) e como mudar o nome.
        help: t('squad.help'),
        buttons: [
          { id: WORKSHOP_ACTION.back, labelKey: 'menu.back', variant: 'secondary' },
          { id: 'squadSave', labelKey: 'squad.save', variant: 'primary', autofocus: true },
        ],
      }),
    );
  }

  function openSquad(q: SquadDocument): void {
    listFocus = menu.focusedId;
    draft = q;
    draftDirty = false;
    draftDiscard = false;
    note = '';
    mode = 'squad';
    menu.focus(null);
    rebuildSquad();
  }

  function newSquad(): SquadDocument {
    return {
      format: SQUAD_FORMAT,
      id: newSquadId(deps.rng, save.squads),
      name: t('squad.defaultName', { n: save.squads.length + 1 }),
      bots: [{ ref: 'builtin:normal-bob', count: 4 }],
    };
  }

  function endTyping(): void {
    typing?.close();
    typing = null;
    keyboard = null;
    hold = true;
  }

  function startTyping(): void {
    if (draft === null || typing !== null || keyboard !== null) return;
    typingFrom = draft.name;
    typingDirty = draftDirty;
    const own = !platform.textInput.available || (deps.usesGamepad() && platform.id !== 'switch');
    const set = (name: string): void => {
      draft = { ...draft!, name };
      draftDirty = true;
      rebuildSquad();
    };
    if (!own) {
      typing = platform.textInput.open(
        { initial: draft.name, maxLength: SQUAD_LIMITS.nameLength, kind: 'name' },
        {
          onChange: (value) => set(cleanSquadName(value)),
          onSubmit: (value) => {
            set(cleanSquadName(value).trim() || typingFrom);
            endTyping();
          },
          onCancel: () => {
            set(typingFrom);
            draftDirty = typingDirty;
            endTyping();
          },
        },
      );
      if (typing !== null) return;
    }
    hold = true;
    keyboard = createOnscreenKeyboard({
      title: t('squad.keyboardTitle'),
      initial: draft.name,
      maxLength: SQUAD_LIMITS.nameLength,
      clean: cleanSquadName,
      onChange: (value) => set(value),
    });
  }

  function stepSquad(id: string, delta: number): void {
    const q = draft!;
    const bots = q.bots.slice();
    if (id === 'name') {
      startTyping();
      return;
    }
    if (id === 'add') bots.push({ ref: 'builtin:normal-bob', count: 1 });
    else if (id.startsWith('bot')) {
      const i = Number(id.slice(3));
      const choices = botChoices();
      const at = Math.max(0, choices.indexOf(bots[i]!.ref));
      const d = delta === 0 ? 1 : delta;
      bots[i] = { ...bots[i]!, ref: choices[(at + d + choices.length) % choices.length]! };
    } else if (id.startsWith('count')) {
      const i = Number(id.slice(5));
      const n = bots[i]!.count + (delta === 0 ? 1 : delta);
      // Abaixo de 1, a entrada sai (o "–" no 1 tira o bot do esquadrão).
      if (n < 1) bots.splice(i, 1);
      else bots[i] = { ...bots[i]!, count: Math.min(SQUAD_LIMITS.count, n) };
    }
    draft = { ...q, bots };
    draftDirty = true;
    draftDiscard = false;
    note = '';
    rebuildSquad();
  }

  function squadAction(nav: MenuNavigation): void {
    const a = nav.activated;
    if (nav.back || a === WORKSHOP_ACTION.back) {
      if (draftDirty && !draftDiscard) {
        draftDiscard = true;
        note = t('lab.discardAsk');
        rebuildSquad();
        return;
      }
      note = '';
      mode = 'list';
      rebuildList();
      if (listFocus !== null) menu.focus(listFocus);
      return;
    }
    if (a === 'squadSave') {
      const q = draft!;
      if (q.bots.length === 0) {
        note = t('squad.emptyNote');
        rebuildSquad();
        return;
      }
      const named = q.name.trim() !== '' ? q : { ...q, name: t('squad.defaultName', { n: save.squads.length + 1 }) };
      if (!save.saveSquad(named)) {
        note = t('squad.full', { n: save.squads.length });
        rebuildSquad();
        return;
      }
      selected = named.id;
      note = t('squad.saved', { name: named.name });
      mode = 'list';
      rebuildList();
      menu.focus(`${WORKSHOP_BOT_PREFIX}${SQUADS_GROUP}:${named.id}`);
      return;
    }
    if (a !== null && a.startsWith(TABBED_ROW_PREFIX)) stepSquad(a.slice(TABBED_ROW_PREFIX.length), nav.delta);
  }

  // --- a lista ---

  /**
   * M12 (fase 3): o card segue o foco: com o foco num bot ou esquadrão da lista, ele vira o escolhido (antes, só ao
   * confirmar). O "Novo esquadrão" só abre no confirmar.
   */
  function followFocus(focusedId: string | null): void {
    if (mode !== 'list' || focusedId === null || !focusedId.startsWith(WORKSHOP_BOT_PREFIX)) return;
    const id = focusedId.slice(focusedId.indexOf(':', WORKSHOP_BOT_PREFIX.length) + 1);
    if (id === NEW_SQUAD || id === NEW_BOT || id === selected) return;
    selected = id;
    confirm = null;
    note = '';
    rebuildList();
  }

  /** M13 (Q3a): um bot novo (o Normal Bob com id e nome sorteados), direto no Laboratório. */
  function newBot(): BotDocument {
    const base = factoryBots.find((b) => b.id === 'normal-bob') ?? factoryBots[0]!;
    const ids = new Set([...save.bots.map((b) => b.id), ...factoryBots.map((b) => b.id)]);
    const names = new Set([...save.bots, ...factoryBots].map(botDisplayName));
    return { ...base, id: newBotId(deps.rng, ids), name: rollBotName(deps.rng, names) };
  }

  /** M13 (Q3a): "Jogar contra": a partida de agora com o bot (ou o esquadrão) no time adversário. */
  function versus(bots: readonly { readonly ref: BotRef; readonly count: number }[]): MatchRecipe {
    const limits: CustomLimits = deps.limits ?? { maxBots: 12, maxViewM: 100 };
    return versusRecipe(deps.base?.() ?? DEBUT_PRESET, bots, {
      ...limits,
      savedBots: save.bots,
      squads: save.squads,
    });
  }

  function startRename(p: MatchRecipe): void {
    renameValue = presetNameOf(p);
    renameCancelled = false;
    renaming = startNameEntry({
      platform,
      gamepad: deps.usesGamepad(),
      title: t('workshop.renameTitle'),
      initial: presetNameOf(p),
      maxLength: RECIPE_RANGES.nameMaxLength,
      clean: cleanPresetName,
      set: (name) => {
        renameValue = name;
      },
      cancel: () => {
        renameCancelled = true;
      },
    });
    note = renaming.system ? t('workshop.renameTyping') : '';
  }

  /** O nome novo vale: a partida troca de nome no save (e segue favorita, se era). */
  function finishRename(): void {
    const p = findPreset(selected);
    const from = p === null ? '' : presetNameOf(p);
    const wanted = renameValue.trim();
    // Revisão: o nome de antes passado pelo filtro do campo também é "sem mudança".
    if (p === null || renameCancelled || wanted === '' || wanted === from || wanted === cleanPresetName(from)) {
      note = '';
      return;
    }
    // Repetido, " 2" (cortado antes, para o sufixo caber nas 40 letras); no mesmo lugar da lista e dos favoritos.
    const taken = (n: string): boolean => n !== from && save.presets.saved.some((x) => x.name === n);
    let name = wanted;
    for (let k = 2; taken(name) && k < 1000; k++) name = `${cutForSuffix(wanted)} ${k}`;
    save.renamePreset(from, name);
    note = t('workshop.renamed', { name });
    focusItem(PRESET + name);
  }

  function listAction(a: string): void {
    if (a.startsWith(WORKSHOP_BOT_PREFIX)) {
      // `bot:<grupo>:<id>`
      const id = a.slice(a.indexOf(':', WORKSHOP_BOT_PREFIX.length) + 1);
      note = '';
      confirm = null;
      if (id === NEW_SQUAD) {
        openSquad(newSquad());
        return;
      }
      if (id === NEW_BOT) {
        pending = { kind: 'lab', bot: newBot(), fresh: true };
        return;
      }
      selected = id;
      rebuildList();
      // M13 (Q3a): o confirmar leva o foco à 1ª ação do card (o Editar; na partida, o Jogar).
      menu.focus(findPreset(id) !== null ? WORKSHOP_ACTION.play : WORKSHOP_ACTION.edit);
      return;
    }
    if (a === WORKSHOP_ACTION.paste && canPaste) {
      deps.share().openPaste();
      mode = 'share';
      return;
    }
    const preset = findPreset(selected);
    if (preset !== null) {
      presetAction(a, preset);
      return;
    }
    const squad = findSquad(selected);
    const bot = squad === null ? findBot(selected) : null;
    if (a === WORKSHOP_ACTION.edit) {
      if (squad !== null) openSquad(squad);
      else if (bot !== null) pending = { kind: 'lab', bot };
      return;
    }
    if (a === WORKSHOP_ACTION.versus) {
      if (squad !== null) pending = { kind: 'custom', recipe: versus(squad.bots) };
      else if (bot !== null) {
        const ref: BotRef = isBuiltinBot(bot) ? `builtin:${bot.id}` : `embedded:${bot.id}`;
        pending = { kind: 'custom', recipe: versus([{ ref, count: 1 }]) };
      }
      return;
    }
    if (a === WORKSHOP_ACTION.share) {
      const share = deps.share();
      if (squad !== null) share.openExport('squad', squadForShare(squad, save.bots), squad.name);
      else if (bot !== null) share.openExport('bot', bot, botDisplayName(bot));
      else return;
      mode = 'share';
      return;
    }
    if (a === WORKSHOP_ACTION.duplicate) {
      if (squad !== null) {
        const names = new Set(save.squads.map((q) => q.name));
        const copy: SquadDocument = {
          ...squad,
          id: newSquadId(deps.rng, save.squads),
          name: copyName(squad.name, names),
        };
        if (save.saveSquad(copy)) {
          selected = copy.id;
          note = t('workshop.duplicated', { name: copy.name });
          menu.focus(`${WORKSHOP_BOT_PREFIX}${SQUADS_GROUP}:${copy.id}`);
        } else note = t('squad.full', { n: save.squads.length });
      } else if (bot !== null) {
        const ids = new Set([...save.bots.map((b) => b.id), ...factoryBots.map((b) => b.id)]);
        const names = new Set([...save.bots, ...factoryBots].map(botDisplayName));
        const copy: BotDocument = { ...bot, id: newBotId(deps.rng, ids), name: copyName(botDisplayName(bot), names) };
        if (save.saveBot(copy)) {
          selected = copy.id;
          note = t('workshop.duplicated', { name: copy.name });
          menu.focus(`${WORKSHOP_BOT_PREFIX}mine:${copy.id}`);
        } else note = t('workshop.full', { n: save.bots.length });
      }
      confirm = null;
    } else if (a === WORKSHOP_ACTION.favorite && bot !== null) {
      const on = !save.presets.botFavorites.includes(bot.id);
      note = save.setBotFavorite(bot.id, on) ? '' : t('workshop.favoritesFull');
    } else if (a === WORKSHOP_ACTION.delete && (squad !== null || (bot !== null && !isBuiltinBot(bot)))) {
      const name = squad !== null ? squad.name : bot!.name;
      if (confirm === selected) {
        if (squad !== null) save.deleteSquad(squad.id);
        else save.deleteBot(bot!.id);
        note = t('workshop.deleted', { name });
        confirm = null;
        selected = save.bots[0]?.id ?? factoryBots[0]!.id;
      } else {
        confirm = selected;
        note = t('workshop.deleteAsk', { name });
      }
    }
    rebuildList();
  }

  /** M13 (Q3a): as ações da partida salva: Jogar, Editar, Favoritar (até 6: viram atalho), Renomear, Apagar, Compartilhar. */
  function presetAction(a: string, p: MatchRecipe): void {
    const name = presetNameOf(p);
    if (a === WORKSHOP_ACTION.play) {
      pending = { kind: 'play', recipe: p };
      return;
    }
    if (a === WORKSHOP_ACTION.edit) {
      pending = { kind: 'custom', recipe: p, editing: name };
      return;
    }
    if (a === WORKSHOP_ACTION.rename) {
      confirm = null;
      startRename(p);
      return;
    }
    if (a === WORKSHOP_ACTION.share) {
      deps.share().openExport('preset', p, name);
      mode = 'share';
      return;
    }
    if (a === WORKSHOP_ACTION.favorite) {
      const on = !save.presets.favorites.includes(name);
      note = save.setFavorite(name, on)
        ? t(on ? 'workshop.presetFavorited' : 'workshop.presetUnfavorited')
        : t('workshop.presetFavoritesFull');
      confirm = null;
    } else if (a === WORKSHOP_ACTION.delete) {
      if (confirm === selected) {
        save.deletePreset(name);
        note = t('workshop.presetDeleted', { name });
        confirm = null;
        const next = save.presets.saved[0];
        selected = next !== undefined ? PRESET + presetNameOf(next) : (save.bots[0]?.id ?? factoryBots[0]!.id);
        menu.focus(`${WORKSHOP_BOT_PREFIX}${groupOf(selected)}:${selected}`);
      } else {
        confirm = selected;
        note = t('workshop.deleteAsk', { name });
      }
    }
    rebuildList();
  }

  return {
    get mode() {
      return mode;
    },
    get selected() {
      return selected;
    },
    refresh() {
      if (mode === 'list') rebuildList();
    },
    act(a, delta = 0) {
      if (mode === 'squad') squadAction({ focusedId: null, activated: a, back: false, delta, tab: 0 });
      else if (a === WORKSHOP_ACTION.back) return BACK;
      else listAction(a);
      const r = pending ?? OPEN;
      pending = null;
      return r;
    },
    open(select = null, openNote = '') {
      endTyping();
      renaming?.close();
      renaming = null;
      hold = false;
      mode = 'list';
      draft = null;
      pending = null;
      confirm = null;
      note = openNote;
      if (select !== null) focusItem(select);
      else rebuildList();
    },
    frame(input, raw, ui, list) {
      if (mode === 'share') {
        const r = deps.share().frame(input, raw, ui, list);
        if (r.open) return OPEN;
        // Fechou o compartilhar: o bot ou esquadrão recebido aparece escolhido, e o aperto que fechou não vale de novo
        // aqui (espera soltar tudo).
        mode = 'list';
        note = r.note;
        hold = true;
        if (r.savedBot !== null) focusItem(r.savedBot);
        else rebuildList();
        menu.draw(list, ui);
        return OPEN;
      }
      if (hold && !anyInputHeld(raw)) hold = false;
      // M13 (Q3a): renomeando a partida: o teclado do jogo desenha por cima; com o do sistema, a lista fica parada.
      if (renaming !== null) {
        const r = renaming.frame(input, raw, ui, list);
        if (r !== 'done') {
          if (r === 'system') menu.draw(list, ui);
          return OPEN;
        }
        renaming = null;
        finishRename();
        rebuildList();
      }
      if (mode === 'squad' && keyboard !== null) {
        const kb = keyboard;
        const r = hold ? (kb.draw(list, ui), 'open') : kb.frame(input, raw, ui, list);
        if (r !== 'open') {
          draft = { ...draft!, name: r === 'submit' ? kb.value.trim() || typingFrom : typingFrom };
          if (r === 'cancel') draftDirty = typingDirty;
          endTyping();
          rebuildSquad();
        }
        return OPEN;
      }
      if (typing === null && !hold) {
        const nav = menu.update(input, raw, ui);
        if (mode === 'squad') squadAction(nav);
        else if (nav.back || nav.activated === WORKSHOP_ACTION.back) return BACK;
        else if (nav.tab !== 0) jumpGroup(nav.tab);
        else if (nav.activated !== null) listAction(nav.activated);
        else followFocus(menu.focusedId);
      }
      if (pending !== null) {
        const r = pending;
        pending = null;
        return r;
      }
      // O Compartilhar foi apertado agora: a Oficina ainda desenha neste frame (a tela dele, a partir do próximo).
      menu.draw(list, ui);
      return OPEN;
    },
  };
}
