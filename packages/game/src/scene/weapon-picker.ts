import { isRoyaleMode, type MatchRecipe } from '@boboforces/format';
import { keyIndex, PAD_BUTTON, type DeviceKind, type RawInputState } from '@boboforces/input';
import { paintPrimaryFor, WEAPON_CODE, weaponDef } from '@boboforces/sim';
import { PICKER_LIMITS, t, type StringKey, type WeaponPickerModel } from '@boboforces/ui';
import { CLASS_WEAPONS, classSlot, NEW_WEAPONS, WEAPON_CLASSES, type WeaponClass } from '../weapon-classes.ts';
import type { LoadoutMemory } from './loadout-memory.ts';
import { fillSheetBars, SHEET_BAR_COUNT, SHEET_BARS, weaponHint } from './weapon-sheet.ts';

/**
 * M14 (E): a lógica do seletor de arma da tela da morte (o desenho em `ui/screens/weapon-picker.ts`; a cola em
 * `match.ts`). Dois passos, classe → arma:
 * - **A classe já escolhe:** pôr o foco numa classe pega a última arma usada dela. A escolha vale na hora (quem ainda
 *   está escolhendo nasce com ela), mas é PROVISÓRIA por `PICKER.settleS`: quem só passa pelas classes a caminho das
 *   Pistolas não leva o lança-foguetes de brinde. Parar na classe, escolher a arma, tocar ou renascer firma a escolha.
 * - **Cada slot tem a sua:** as Pistolas e o Corpo a corpo não mexem na primária.
 * - **Poucas armas, um passo só:** com até 8 opções (a partida só de sniper), o 1º passo já são as armas.
 * - **As usadas há pouco:** uma tecla (Q; o botão de cima do controle) passa pelas primárias das últimas vidas.
 */
export const PICKER = {
  /** Parado tanto tempo numa classe, a arma dela vira a escolha (s). */
  settleS: 0.5,
  /** Setas e direcional segurados: a espera e o passo da repetição (s). */
  repeatDelayS: 0.35,
  repeatS: 0.13,
} as const;

const SLOTS = PICKER_LIMITS.slots;

/** Uma entrada do 1º passo: a classe (ou, na lista curta, a arma), com as armas dela. */
export interface PickerEntry {
  readonly slot: number;
  readonly cls: WeaponClass;
  readonly name: string;
  readonly codes: readonly number[];
  readonly names: readonly string[];
}

export interface PickerList {
  readonly entries: readonly PickerEntry[];
  readonly names: readonly string[];
  /** Os códigos liberados de cada slot (0 a 2), também os sem escolha a fazer. */
  readonly choices: readonly (readonly number[])[];
  /** Há o que escolher? */
  readonly open: boolean;
  /** Lista curta: cada entrada do 1º passo é uma arma. */
  readonly flat: boolean;
  /** Quantas armas tem a entrada mais cheia. */
  readonly weaponsMax: number;
}

/**
 * O que o time pode escolher. `choices` são os códigos por slot (`slotChoices`). O slot com uma arma só não tem o que
 * escolher e fica fora do 1º passo; com até 8 opções no total, cada arma é uma entrada.
 */
export function pickerList(choices: readonly (readonly number[])[], nameOf: (code: number) => string): PickerList {
  const open = choices.map((c) => c.length > 1);
  const total = choices.reduce((n, c) => n + (c.length > 1 ? c.length : 0), 0);
  const flat = total <= PICKER_LIMITS.entries;
  const entries: PickerEntry[] = [];
  for (const cls of WEAPON_CLASSES) {
    const slot = classSlot(cls);
    if (open[slot] !== true) continue;
    const codes = choices[slot]!.filter((c) => CLASS_WEAPONS[cls].includes(weaponDef(c)?.id ?? ''));
    if (codes.length === 0) continue;
    if (flat) for (const c of codes) entries.push({ slot, cls, name: nameOf(c), codes: [c], names: [nameOf(c)] });
    else {
      const name = t(`weapon.class.${cls}` as StringKey);
      entries.push({ slot, cls, name, codes, names: codes.map(nameOf) });
    }
  }
  const weaponsMax = entries.reduce((n, e) => Math.max(n, e.codes.length), 1);
  return { entries, names: entries.map((e) => e.name), choices, open: entries.length > 0, flat, weaponsMax };
}

/**
 * As armas do seletor no Paintball: só a primária conta, e ela vira uma de 3 armas de tinta (`paintPrimaryFor`): uma
 * opção por arma de tinta (a primeira liberada que a dá), e nenhuma secundária nem corpo a corpo.
 */
export function paintChoices(primaries: readonly number[]): number[][] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const c of primaries) {
    const paint = paintPrimaryFor(c);
    if (seen.has(paint)) continue;
    seen.add(paint);
    out.push(c);
  }
  return [out, [], []];
}

/** O seletor existe nesta partida? (Não onde a arma é do modo, se compra ou se acha.) */
export function pickerMode(recipe: MatchRecipe): boolean {
  if (recipe.infection !== undefined || (recipe.weapons?.ladder?.length ?? 0) > 0) return false;
  return recipe.mode !== 'zombies' && recipe.mode !== 'strike' && !isRoyaleMode(recipe.mode);
}

/** O que o seletor sabe de cada arma, resolvido no começo da partida (o quadro só copia referências). */
export interface PickerTexts {
  nameOf(code: number): string;
  /** O tipo com a munição de nascer ("Fuzil de rajada · 30/90"). */
  captionOf(code: number): string;
  /** Só o tipo. */
  labelOf(code: number): string;
  /** A arma que a sim dá para esta escolha (a de tinta, no Paintball): a ficha sai dela. */
  realOf(code: number): number;
}

interface Seat {
  team: number;
  /** A escolha em vigor de cada slot (a pedida à sim), a firme, e se a do foco ainda é provisória. */
  readonly want: number[];
  readonly kept: number[];
  provisional: boolean;
  dwell: number;
  entry: number;
  /** A última usada de cada entrada nesta partida (por classe). */
  readonly last: Map<WeaponClass, number>;
  /** As usadas há pouco desta morte (a 1ª é a que ele tinha) e onde o aperto está. */
  readonly cycle: number[];
  at: number;
  readonly subs: string[];
  /** O jogador mexeu no seletor nesta partida (senão, as Ferramentas do Dono mandam na arma dele). */
  touched: boolean;
}

export interface WeaponPicker {
  /** Começa a escolher (a morte): o time e a arma de cada slot com que ele renasceria agora. */
  begin(player: number, team: number, current: readonly number[]): void;
  /** Passa `d` classes (dá a volta). */
  stepEntry(player: number, d: number): void;
  /** Põe o foco na classe; `firm` (o toque, o número) já firma a arma dela. */
  pickEntry(player: number, index: number, firm: boolean): void;
  stepWeapon(player: number, d: number): void;
  pickWeapon(player: number, index: number): void;
  /** A próxima das usadas há pouco. */
  nextRecent(player: number): void;
  /** Vai para a classe da arma que o slot tem agora, sem trocar nada. */
  focusSlot(player: number, slot: number): void;
  confirm(player: number): void;
  tick(player: number, dt: number): void;
  /** A escolha em vigor do slot (código; -1 = nenhuma liberada). */
  choice(player: number, slot: number): number;
  touched(player: number): boolean;
  /** Renasceu: a escolha em vigor é a firme, e as armas entram na memória. */
  spawned(player: number, weapons: readonly number[]): void;
  /** Zera o que o jogador escolheu nesta partida (o Aquário devolve o bobo). */
  reset(player: number): void;
  entryOf(player: number): number;
  list(team: number): PickerList;
  fill(player: number, m: WeaponPickerModel): void;
}

export function createWeaponPicker(
  lists: readonly PickerList[],
  texts: PickerTexts,
  memory: LoadoutMemory | null,
): WeaponPicker {
  const newSeat = (): Seat => ({
    team: 0,
    want: [-1, -1, -1],
    kept: [-1, -1, -1],
    provisional: false,
    dwell: 0,
    entry: 0,
    last: new Map(),
    cycle: [],
    at: 0,
    subs: [],
    touched: false,
  });
  const seats = [newSeat(), newSeat(), newSeat(), newSeat()];
  // A ficha de cada arma, uma vez (as barras num array só, no índice do código).
  const bars = new Float32Array(256 * SHEET_BAR_COUNT);
  const hints: string[] = [];
  const captions: string[] = [];
  for (const list of lists)
    for (const code of list.choices.flat()) {
      const def = weaponDef(texts.realOf(code));
      if (def === null || hints[code] !== undefined) continue;
      fillSheetBars(def, bars, code * SHEET_BAR_COUNT);
      hints[code] = weaponHint(def.id);
      captions[code] = texts.captionOf(code);
    }
  const fresh = new Set(NEW_WEAPONS);
  const isFresh = (player: number, code: number): boolean =>
    memory !== null && fresh.has(weaponDef(texts.realOf(code))?.id ?? '') && !memory.tried(player, code);
  const barNames = SHEET_BARS.map((b) => t(`weapon.bar.${b}` as StringKey));
  const slotNames = [0, 1, 2].map((s) => t(`weapon.slot.${s}` as StringKey));

  const listOf = (s: Seat): PickerList => lists[s.team] ?? lists[0]!;

  function entryWith(s: Seat, code: number): number {
    return listOf(s).entries.findIndex((e) => e.codes.includes(code));
  }

  /** A arma que vem com a entrada: a em vigor, se é dela; a última usada; a 1ª. */
  function comesWith(s: Seat, player: number, e: PickerEntry): number {
    const now = s.kept[e.slot]!;
    if (e.codes.includes(now)) return now;
    const used = s.last.get(e.cls) ?? memory?.last(player, e.cls) ?? -1;
    return e.codes.includes(used) ? used : e.codes[0]!;
  }

  function refreshSubs(s: Seat, player: number): void {
    const { entries, flat } = listOf(s);
    s.subs.length = entries.length;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]!;
      const code = e.codes.includes(s.want[e.slot]!) ? s.want[e.slot]! : comesWith(s, player, e);
      // Embaixo da classe, a arma que vem com ela; na lista curta (as próprias armas), o tipo.
      s.subs[i] = flat ? texts.labelOf(code) : texts.nameOf(code);
    }
  }

  /** Firma a escolha em vigor do slot do foco. */
  function settle(s: Seat, player: number): void {
    s.provisional = false;
    s.dwell = 0;
    const e = listOf(s).entries[s.entry];
    if (e === undefined) return;
    const code = s.want[e.slot]!;
    s.touched = true;
    if (s.kept[e.slot] === code) return;
    s.kept[e.slot] = code;
    s.last.set(e.cls, code);
    memory?.chose(player, code);
  }

  function focus(player: number, index: number, firm: boolean): void {
    const s = seats[player]!;
    const { entries } = listOf(s);
    const e = entries[index];
    if (e === undefined) return;
    if (index !== s.entry || firm) {
      // Só passou pela classe: o slot dela volta para a escolha firme.
      const before = entries[s.entry];
      if (s.provisional && before !== undefined) s.want[before.slot] = s.kept[before.slot]!;
      s.entry = index;
      s.want[e.slot] = comesWith(s, player, e);
      s.provisional = s.want[e.slot] !== s.kept[e.slot];
      s.dwell = 0;
      if (firm) settle(s, player);
    }
    refreshSubs(s, player);
  }

  return {
    begin(player, team, current) {
      const s = seats[player]!;
      s.team = team < lists.length ? team : 0;
      for (let k = 0; k < SLOTS; k++) s.kept[k] = s.want[k] = current[k] ?? -1;
      s.provisional = false;
      s.dwell = 0;
      const primary = s.want[0]!;
      const open = listOf(s).entries;
      const at = entryWith(s, primary);
      s.entry =
        at >= 0
          ? at
          : Math.max(
              0,
              open.findIndex((e) => e.codes.includes(s.want[e.slot]!)),
            );
      s.cycle.length = 0;
      if (listOf(s).choices[0]!.length > 1) {
        s.cycle.push(primary);
        for (const c of memory?.recent(player) ?? []) {
          if (s.cycle.length > PICKER_LIMITS.recents) break;
          if (listOf(s).choices[0]!.includes(c) && !s.cycle.includes(c)) s.cycle.push(c);
        }
      }
      s.at = 0;
      refreshSubs(s, player);
    },
    stepEntry(player, d) {
      const n = listOf(seats[player]!).entries.length;
      if (n > 1) focus(player, (((seats[player]!.entry + d) % n) + n) % n, false);
    },
    pickEntry(player, index, firm) {
      if (index !== seats[player]!.entry || firm) focus(player, index, firm);
    },
    stepWeapon(player, d) {
      const s = seats[player]!;
      const e = listOf(s).entries[s.entry];
      if (e === undefined) return;
      const n = e.codes.length;
      const now = e.codes.indexOf(s.want[e.slot]!);
      this.pickWeapon(player, (((now + d) % n) + n) % n);
    },
    pickWeapon(player, index) {
      const s = seats[player]!;
      const e = listOf(s).entries[s.entry];
      const code = e?.codes[index];
      if (e === undefined || code === undefined) return;
      s.want[e.slot] = code;
      settle(s, player);
      refreshSubs(s, player);
    },
    nextRecent(player) {
      const s = seats[player]!;
      for (let k = 1; k < s.cycle.length; k++) {
        const at = (s.at + k) % s.cycle.length;
        if (s.cycle[at] === s.want[0]) continue;
        s.at = at;
        const code = s.cycle[at]!;
        const i = entryWith(s, code);
        if (i < 0) return;
        focus(player, i, false);
        s.want[0] = code;
        settle(s, player);
        refreshSubs(s, player);
        return;
      }
    },
    focusSlot(player, slot) {
      const s = seats[player]!;
      const i = entryWith(s, s.kept[slot]!);
      if (i >= 0) focus(player, i, false);
    },
    confirm(player) {
      if (seats[player]!.provisional) settle(seats[player]!, player);
    },
    tick(player, dt) {
      const s = seats[player]!;
      if (!s.provisional) return;
      s.dwell += dt;
      if (s.dwell >= PICKER.settleS) settle(s, player);
    },
    choice: (player, slot) => seats[player]!.want[slot] ?? -1,
    touched: (player) => seats[player]!.touched,
    spawned(player, weapons) {
      const s = seats[player]!;
      if (s.provisional) settle(s, player);
      for (const code of weapons) memory?.used(player, code);
    },
    reset(player) {
      seats[player] = newSeat();
    },
    entryOf: (player) => seats[player]!.entry,
    list: (team) => lists[team] ?? lists[0]!,
    fill(player, m) {
      const s = seats[player]!;
      const list = listOf(s);
      const e = list.entries[s.entry];
      if (e === undefined) {
        m.active = false;
        return;
      }
      const code = s.want[e.slot]!;
      m.active = true;
      m.entryNames = list.names;
      m.entrySubs = s.subs;
      m.entry = s.entry;
      for (let i = 0; i < list.entries.length && i < m.entryFresh.length; i++) {
        let any = 0;
        for (const c of list.entries[i]!.codes) if (isFresh(player, c)) any = 1;
        m.entryFresh[i] = any;
      }
      m.weaponNames = e.names;
      m.weapon = e.codes.indexOf(code);
      m.weaponsMax = list.weaponsMax;
      for (let i = 0; i < e.codes.length && i < m.weaponFresh.length; i++)
        m.weaponFresh[i] = isFresh(player, e.codes[i]!) ? 1 : 0;
      m.name = texts.nameOf(code);
      m.label = captions[code] ?? '';
      m.hint = hints[code] ?? '';
      m.barNames = barNames;
      for (let i = 0; i < SHEET_BAR_COUNT; i++) m.bars[i] = bars[code * SHEET_BAR_COUNT + i]!;
      m.slotNames = slotNames;
      m.slotCount = 0;
      m.slot = 0;
      for (let k = 0; k < SLOTS; k++) {
        if (s.want[k]! < 0) continue;
        if (k === e.slot) m.slot = m.slotCount;
        m.slotWeapons[m.slotCount++] = texts.nameOf(s.want[k]!);
      }
      m.recentCount = 0;
      for (let k = 1; k <= s.cycle.length && m.recentCount < PICKER_LIMITS.recents; k++) {
        const c = s.cycle[(s.at + k) % s.cycle.length]!;
        if (c !== s.want[0]) m.recents[m.recentCount++] = texts.nameOf(c);
      }
    },
  };
}

// --- as setas do teclado e o direcional do controle ---

/**
 * O que o jogador apertou neste quadro (com repetição ao segurar). Lido do estado bruto, e não das ações de menu: elas
 * trazem o WASD e o analógico esquerdo, que quem espera renascer já segura para andar.
 */
export interface PickerKeys {
  dx: number;
  dy: number;
  confirm: boolean;
  /** Uma direção está apertada (as setas também giram a mira: o giro não conta neste quadro). */
  held: boolean;
  /** O que já estava apertado antes do seletor destravar não anda nele até ser solto. */
  blocked: boolean;
  heldS: number;
  lastX: number;
  lastY: number;
  lastConfirm: boolean;
}

export function createPickerKeys(): PickerKeys {
  return { dx: 0, dy: 0, confirm: false, held: false, blocked: false, heldS: 0, lastX: 0, lastY: 0, lastConfirm: true };
}

const K_UP = keyIndex('ArrowUp');
const K_DOWN = keyIndex('ArrowDown');
const K_LEFT = keyIndex('ArrowLeft');
const K_RIGHT = keyIndex('ArrowRight');
const K_ENTER = keyIndex('Enter');

/** Lê as setas (ou o direcional do controle `pad`); a vertical conta para baixo. `raw` só do aparelho do jogador. */
export function readPickerKeys(
  k: PickerKeys,
  raw: Readonly<RawInputState>,
  kind: DeviceKind,
  pad: number,
  dt: number,
): void {
  let x = 0;
  let y = 0;
  let ok = false;
  if (kind === 'gamepad') {
    const b = raw.gamepads[pad]?.buttons;
    if (b !== undefined) {
      x = (b[PAD_BUTTON.dpadRight]! >= 0.5 ? 1 : 0) - (b[PAD_BUTTON.dpadLeft]! >= 0.5 ? 1 : 0);
      y = (b[PAD_BUTTON.dpadDown]! >= 0.5 ? 1 : 0) - (b[PAD_BUTTON.dpadUp]! >= 0.5 ? 1 : 0);
      ok = b[PAD_BUTTON.faceDown]! >= 0.5 || b[PAD_BUTTON.faceRight]! >= 0.5;
    }
  } else if (kind === 'keyboardMouse') {
    x = raw.keys[K_RIGHT]! - raw.keys[K_LEFT]!;
    y = raw.keys[K_DOWN]! - raw.keys[K_UP]!;
    ok = raw.keys[K_ENTER] === 1;
  }
  k.held = x !== 0 || y !== 0;
  k.dx = 0;
  k.dy = 0;
  if (x !== k.lastX || y !== k.lastY) {
    // Uma direção nova age na hora (só o eixo que mudou).
    if (x !== k.lastX) k.dx = x;
    if (y !== k.lastY) k.dy = y;
    k.heldS = 0;
  } else if (k.held) {
    k.heldS += dt;
    if (k.heldS >= PICKER.repeatDelayS) {
      k.heldS -= PICKER.repeatS;
      k.dx = x;
      k.dy = y;
    }
  }
  if (!k.held) k.blocked = false;
  else if (k.blocked) k.dx = k.dy = 0;
  k.lastX = x;
  k.lastY = y;
  k.confirm = ok && !k.lastConfirm;
  k.lastConfirm = ok;
}

/** A arma do slot com que o jogador renasceria agora: a escolhida, se liberada; senão, a que a sim daria. */
export function standingChoice(allowed: readonly number[], asked: number, fallback: number): number {
  if (allowed.includes(asked)) return asked;
  if (allowed.includes(fallback)) return fallback;
  return allowed[0] ?? -1;
}

/** No Paintball, a opção que dá a mesma arma de tinta de `code` (a escolha guardada é a de verdade). */
export function paintStanding(allowed: readonly number[], code: number): number {
  const want = paintPrimaryFor(code >= 0 ? code : WEAPON_CODE.rifle);
  return allowed.find((c) => paintPrimaryFor(c) === want) ?? allowed[0] ?? -1;
}
