import type { MatchRecipe } from '@boboforces/format';
import {
  WEAPON_SLOT_COUNT,
  type DeviceKind,
  type RemapAction,
  type InputMapper,
  type RawInputState,
} from '@boboforces/input';
import type { Storage } from '@boboforces/platform-api';
import { wrapAngle } from '@boboforces/shared';
import {
  loadoutWeapon,
  mapWeaponsDropPrimary,
  paintPrimaryFor,
  WEAPON_SLOT,
  weaponSlotOf,
  type SimView,
} from '@boboforces/sim';
import {
  createWeaponPickerModel,
  hitPicker,
  killFeedHeight,
  PICKER_HIT,
  PRIMARY_LAYOUT,
  t,
  type HudModel,
  type OverlayPlace,
  type StringKey,
  type UiFonts,
} from '@boboforces/ui';
import { moveRadialCursor, respawnPrimary, ringPick, slotChoices, stepCursor, type DeathState } from './death.ts';
import { createLoadoutMemory, type LoadoutMemory } from './loadout-memory.ts';
import { primaryCaption } from './training-weapon.ts';
import {
  createPickerKeys,
  createWeaponPicker,
  paintChoices,
  paintStanding,
  pickerList,
  pickerMode,
  readPickerKeys,
  standingChoice,
  type PickerList,
  type WeaponPicker,
} from './weapon-picker.ts';

/**
 * M14 (E): o seletor de arma na partida: junta a lógica (`weapon-picker.ts`), a memória (`loadout-memory.ts`), a entrada
 * de cada jogador local e o modelo da HUD. O `match.ts` só chama: a morte, o quadro morto, o renascer, a HUD e o fim.
 */
export interface PickerSceneDeps {
  readonly recipe: MatchRecipe;
  /** Nome e tipo de cada arma, no índice do código (os da partida). */
  readonly weaponNames: readonly string[];
  readonly weaponLabels: readonly string[];
  readonly infiniteAmmo: boolean;
  /** Onde a memória mora; `null` = partida que não guarda nada (o bench, a vitrine, o Meu Bobo). */
  readonly storage: Storage | null;
  /** A tecla de uma ação no aparelho (o nome, ou o botão de face pelo índice). */
  keyOf(kind: DeviceKind, action: RemapAction): { readonly key: string; readonly glyph: number };
}

export interface PickerScene {
  readonly picker: WeaponPicker;
  readonly memory: LoadoutMemory | null;
  /** A lista do seletor do bobo `e` agora, ou -1 (modo sem escolha, ou nada a escolher). */
  listFor(v: SimView, e: number): number;
  /**
   * As armas do 1º nascer (`SimConfig.primaries`, `secondaries` e `melees`) com as guardadas de cada jogador local; as
   * primárias, por cima do sorteio dos bots (`base`). `null` se nada muda.
   */
  startWeapons(base: readonly number[], seats: readonly PickerSeat[]): StartWeapons | null;
  /** Pede à sim as escolhas guardadas do jogador (o começo da partida e quem entra no meio). */
  requestSaved(m: InputMapper, player: number, team: number): void;
  /** Morreu: o seletor abre na arma com que ele renasceria. `hands` = as Ferramentas do Dono podem dar a arma. */
  died(v: SimView, e: number, player: number, m: InputMapper, hands: boolean): void;
  /** O quadro de quem está morto, com o seletor destravado (`st.armed`) ou ainda não. */
  update(f: PickerFrame): void;
  /** Nasceu: as armas do bolso entram na memória. */
  spawned(v: SimView, e: number, player: number): void;
  /** Preenche a HUD da vista; `false` = sem seletor. */
  fill(hud: HudModel, v: SimView, e: number, player: number, kind: DeviceKind, touchPx: number): boolean;
  /** O direcional do controle é do seletor agora (a câmera e o ombro, que moram nele, esperam). */
  busy(player: number, kind: DeviceKind): boolean;
  /** O jogador trocou de bobo sem morrer (o Aquário): o seletor dele volta ao começo. */
  reset(player: number): void;
}

export interface StartWeapons {
  readonly primaries: number[];
  readonly secondaries: number[];
  readonly melees: number[];
}

export interface PickerSeat {
  readonly controller: number;
  readonly player: number;
  readonly team: number;
}

/** A entrada de um quadro do seletor (um rascunho por cena: sem alocar). */
export interface PickerFrame {
  st: DeathState;
  hud: HudModel;
  m: InputMapper;
  raw: Readonly<RawInputState>;
  player: number;
  kind: DeviceKind;
  pad: number;
  dt: number;
}

const HAND_SLOTS = [WEAPON_SLOT.primary, WEAPON_SLOT.secondary, WEAPON_SLOT.melee] as const;

export function createPickerScene(deps: PickerSceneDeps): PickerScene {
  const { recipe, weaponNames, weaponLabels } = deps;
  const paint = recipe.mode === 'paintball';
  const enabled = pickerMode(recipe);
  const real = (code: number): number => (paint ? paintPrimaryFor(code) : code);
  const nameOf = (code: number): string => weaponNames[real(code)] ?? '';
  // As listas dos times e, depois delas, as mesmas sem a primária (com as armas no mapa, ela está no chão).
  const byTeam = recipe.teams.map((_, team) => {
    const choices = HAND_SLOTS.map((slot) => slotChoices(recipe, team, slot));
    return paint ? paintChoices(choices[0]!) : choices;
  });
  const teams = byTeam.length;
  const lists: PickerList[] = [
    ...byTeam.map((c) => pickerList(c, nameOf)),
    ...byTeam.map((c) => pickerList([[], c[1]!, c[2]!], nameOf)),
  ];
  // No Paintball a escolha é a tinta: não vira a primária das outras partidas.
  const memory = deps.storage !== null && enabled && !paint ? createLoadoutMemory(deps.storage) : null;
  const picker = createWeaponPicker(
    lists,
    {
      nameOf,
      captionOf: (code) => captionOf(code),
      labelOf: (code) => weaponLabels[real(code)] ?? '',
      realOf: real,
    },
    memory,
  );
  function captionOf(code: number): string {
    return primaryCaption(code, weaponLabels[real(code)] ?? '', paint, deps.infiniteAmmo);
  }
  const models = [0, 1, 2, 3].map(() => createWeaponPickerModel());
  const keys = [0, 1, 2, 3].map(() => createPickerKeys());
  const keyKind: (DeviceKind | null)[] = [null, null, null, null];
  /** A última escolha pedida à sim por slot (o mapeador repete até ela aparecer). */
  const asked = [0, 1, 2, 3].map(() => [-1, -1, -1]);
  const live = [false, false, false, false];
  const lastTouch = [-1, -1, -1, -1];
  const recentTitle = t('death.recent');
  const freshTag = t('weapon.new');
  const hints: Readonly<Record<string, string>> = {
    keyboardMouse: t('death.keys.keyboard'),
    gamepad: t('death.keys.pad'),
  };
  const now = [-1, -1, -1];

  const teamOf = (team: number): number => (team >= 0 && team < teams ? team : 0);

  function listFor(v: SimView, e: number): number {
    if (!enabled || e < 0 || e >= v.count) return -1;
    const team = teamOf(v.team[e]!);
    const drop = v.mapWeapons !== null && mapWeaponsDropPrimary(v.weaponMask[e]!, v.mapWeapons.spotMask);
    const i = drop ? team + teams : team;
    return lists[i]!.open ? i : -1;
  }

  function send(player: number, m: InputMapper): void {
    for (const slot of HAND_SLOTS) {
      const code = picker.choice(player, slot);
      if (code < 0 || asked[player]![slot] === code) continue;
      asked[player]![slot] = code;
      m.requestWeapon(slot, code + 1);
    }
  }

  return {
    picker,
    memory,
    listFor,
    startWeapons(base, seats) {
      if (memory === null) return null;
      const out: StartWeapons = { primaries: [...base], secondaries: [], melees: [] };
      const bySlot = [out.primaries, out.secondaries, out.melees];
      let changed = false;
      for (const s of seats) {
        for (const slot of HAND_SLOTS) {
          const code = memory.slot(s.player, slot);
          if (code < 0 || !byTeam[teamOf(s.team)]![slot]!.includes(code)) continue;
          bySlot[slot]![s.controller] = code;
          changed = true;
        }
      }
      return changed ? out : null;
    },
    requestSaved(m, player, team) {
      if (memory === null) return;
      for (const slot of HAND_SLOTS) {
        const code = memory.slot(player, slot);
        if (code >= 0 && byTeam[teamOf(team)]![slot]!.includes(code)) m.requestWeapon(slot, code + 1);
      }
    },
    died(v, e, player, m, hands) {
      const list = listFor(v, e);
      live[player] = false;
      if (list < 0) return;
      const { choices } = picker.list(list);
      const mask = v.weaponMask[e]!;
      // O último pedido vale, de onde quer que tenha vindo; sem pedido, a escolha que a sim guarda.
      const wish = (slot: number, known: number): number => {
        const r = m.requestedWeapon(slot) - 1;
        return r >= 0 && r < 200 ? r : known;
      };
      const primary = wish(0, v.primaryChoice[e]!);
      now[0] = paint ? paintStanding(choices[0]!, primary) : respawnPrimary(choices[0]!, primary);
      now[1] = standingChoice(choices[1]!, wish(1, v.secondaryChoice[e]!), loadoutWeapon(1, mask));
      now[2] = standingChoice(choices[2]!, wish(2, v.meleeChoice[e]!), loadoutWeapon(2, mask));
      picker.begin(player, list, now);
      for (const slot of HAND_SLOTS) asked[player]![slot] = now[slot]!;
      // A primária em destaque é a que vai nascer: vai no quadro mesmo sem o jogador mexer (a sim pode ter outra guardada).
      // Com as Ferramentas do Dono, só depois que ele mexe: o "dar arma" muda a da sim.
      if (now[0]! >= 0 && !paint && (!hands || picker.touched(player))) m.requestWeapon(0, now[0]! + 1);
    },
    update(f) {
      const { st, hud, m, raw, player, kind, dt } = f;
      const k = keys[player]!;
      readPickerKeys(k, raw, kind, f.pad, dt);
      const dyaw = wrapAngle(m.yaw);
      const dpitch = m.pitch;
      m.setAngles(0, 0);
      live[player] = true;
      if (!st.armed) {
        k.blocked = k.held;
        st.cursorX = 0;
        st.cursorY = 0;
        return;
      }
      const n = hud.primaryNames.length;
      const ring = hud.primaryHit.layout === PRIMARY_LAYOUT.ring;
      let keyed = true;
      if (k.dx !== 0) picker.stepEntry(player, k.dx);
      else if (k.dy !== 0) picker.stepWeapon(player, k.dy);
      else if (m.wasPressed('slot1')) picker.focusSlot(player, 0);
      else if (m.wasPressed('slot2')) picker.focusSlot(player, 1);
      else if (m.wasPressed('slot3')) picker.focusSlot(player, 2);
      else if (m.wasPressed('lastWeapon') || (kind === 'gamepad' && m.wasPressed('nextWeapon')))
        picker.nextRecent(player);
      else if (m.wasPressed('nextWeapon')) picker.stepWeapon(player, 1);
      else if (m.wasPressed('prevWeapon')) picker.stepWeapon(player, -1);
      else if (k.confirm) picker.confirm(player);
      else keyed = false;
      if (keyed || k.held) {
        // A tecla manda: o cursor volta ao meio (senão a direção velha dele desfazia o passo).
        st.cursorX = 0;
        st.cursorY = 0;
      } else if (dyaw !== 0 || dpitch !== 0) {
        if (ring) {
          moveRadialCursor(st, dyaw, dpitch);
          const pick = ringPick(hud.primaryHit, st.cursorX, st.cursorY, n);
          if (pick >= 0) picker.pickEntry(player, pick, false);
        } else {
          const step = stepCursor(st, dyaw);
          if (step !== 0) picker.stepEntry(player, step);
        }
      }
      if (kind === 'touch') {
        let any = -1;
        for (let i = 0; i < raw.touches.length; i++) {
          const touch = raw.touches[i]!;
          if (!touch.active) continue;
          any = touch.id;
          if (touch.id === lastTouch[player]) continue;
          const hit = hitPicker(models[player]!.hit, touch.x, touch.y);
          if (hit < 0) continue;
          lastTouch[player] = touch.id;
          if (hit >> 4 === PICKER_HIT.entry) picker.pickEntry(player, hit & 15, true);
          else picker.pickWeapon(player, hit & 15);
        }
        if (any < 0) lastTouch[player] = -1;
      }
      picker.tick(player, dt);
      send(player, m);
    },
    spawned(v, e, player) {
      live[player] = false;
      if (memory === null || e < 0 || e >= v.count) return;
      const k = e * WEAPON_SLOT_COUNT;
      picker.spawned(
        player,
        HAND_SLOTS.map((slot) => v.loadout[k + slot]!).filter((c) => weaponSlotOf(c) >= 0),
      );
    },
    fill(hud, v, e, player, kind, touchPx) {
      const model = models[player]!;
      hud.picker = model;
      model.active = false;
      if (listFor(v, e) < 0) return false;
      picker.fill(player, model);
      if (!model.active) return false;
      hud.primaryNames = model.entryNames;
      hud.primaryCategories = model.entrySubs;
      hud.primaryShort = model.entrySubs;
      hud.primarySelected = model.entry;
      model.recentTitle = recentTitle;
      model.freshTag = freshTag;
      model.touchPx = kind === 'touch' ? touchPx : 0;
      if (keyKind[player] !== kind) {
        keyKind[player] = kind;
        const key =
          kind === 'touch'
            ? { key: '', glyph: -1 }
            : deps.keyOf(kind, kind === 'gamepad' ? 'nextWeapon' : 'lastWeapon');
        model.recentKey = key.key;
        model.recentGlyph = key.glyph;
        model.keysHint = hints[kind] ?? '';
      }
      return true;
    },
    // Só no controle: a tecla e o botão da tela são outros, e continuam valendo com o seletor aberto.
    busy: (player, kind) => kind === 'gamepad' && (live[player] ?? false),
    reset(player) {
      picker.reset(player);
      live[player] = false;
    },
  };
}

/** Quantas linhas o feed de abates desenha: na vista com as colunas do seletor, só as que cabem acima da da direita. */
export function feedLinesAbovePicker(
  p: Readonly<OverlayPlace>,
  rects: readonly { readonly x: number; readonly y: number; readonly width: number; readonly height: number }[],
  slots: readonly { readonly model: HudModel }[],
  fonts: UiFonts | null,
  minTextPx: number,
): number {
  let lines = p.feedLines;
  const x = p.feedAlign === 1 ? p.feedX - 1 : p.feedX + 1;
  for (let i = 0; i < slots.length; i++) {
    const picker = slots[i]!.model.picker;
    const r = rects[i];
    if (picker === undefined || !picker.active || picker.hit.sideTop <= 0 || r === undefined) continue;
    if (x < r.x || x > r.x + r.width || p.feedTop < r.y || p.feedTop > r.y + r.height) continue;
    while (lines > 0 && p.feedTop + killFeedHeight(fonts, lines, p.feedScale, minTextPx) > picker.hit.sideTop) lines--;
  }
  return lines;
}
