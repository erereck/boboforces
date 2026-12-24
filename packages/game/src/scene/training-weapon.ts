import { ARSENAL, paintPrimaryFor, weaponDef } from '@boboforces/sim';
import { t, weaponGridScreen, WEAPON_GRID_ACTION, wrapChars, type StringKey, type UiNode } from '@boboforces/ui';
import type { ArsenalWeapon } from '../arsenal.ts';
import { classOf, WEAPON_CLASSES, type WeaponClass } from '../weapon-classes.ts';
import { fillSheetBars, SHEET_BAR_COUNT, SHEET_BARS, weaponHint } from './weapon-sheet.ts';

/**
 * M13 (Q1b): o seletor da arma com o tipo e a munição, e o "Trocar arma" do Bobo Training.
 * - **A legenda** (`weaponCaption`): "Fuzil · 30/90", o tipo e a munição de nascer (pente / reserva), embaixo do nome na
 *   ficha do seletor da tela de morte e na página do Treino. Montada uma vez por arma, no começo da partida.
 * - **A página do Treino** (`trainingWeaponPage`): M14 (E): as armas dos três slots em classe → arma (`weaponGridScreen`),
 *   com a ficha da que tem o foco. Escolher a arma (ou a classe: a última usada dela) a põe na mão na hora (a sim troca
 *   só no Treino, `SimContext.training`: fora dele, a escolha continua valendo só no próximo nascer).
 */
export function weaponCaption(category: string, clip: number, reserve: number): string {
  if (clip <= 0) return category;
  return t('hud.weaponCaption', { category, clip, reserve });
}

/**
 * Revisão: a legenda da primária `code` como ela nasce NESTA partida: no Paintball, a munição da versão de tinta
 * (`paintPrimaryFor`: o marcador tem 40/160, não os 30/90 do fuzil); com munição infinita (a regra da receita ou o
 * modificador), só o tipo (o "∞" não está no atlas das fontes). M14: a que esquenta (sem reserva de verdade), também.
 */
export function primaryCaption(code: number, category: string, paint: boolean, infinite: boolean): string {
  const def = weaponDef(paint ? paintPrimaryFor(code) : code);
  if (infinite || def === null || def.heatPerShot > 0) return category;
  return weaponCaption(category, def.clipSize, def.reserve);
}

export const TRAINING_WEAPON_BACK = 'back';

export interface TrainingWeaponState {
  /** Os códigos liberados (os três slots), na ordem de mostrar. */
  readonly codes: readonly number[];
  readonly nameOf: (code: number) => string;
  readonly captionOf: (code: number) => string;
  /** A arma na mão (-1 = nenhuma da lista) e a última usada de cada classe (-1 = nunca). */
  readonly held: number;
  readonly lastOf: (c: WeaponClass) => number;
  /** O botão com o foco (`null` = abrindo: a arma da mão). */
  readonly focus: string | null;
}

/** As classes com alguma arma liberada, com os códigos dela na ordem da classe. */
export function trainingClasses(codes: readonly number[]): { cls: WeaponClass; codes: number[] }[] {
  const out: { cls: WeaponClass; codes: number[] }[] = [];
  for (const cls of WEAPON_CLASSES) {
    const own = codes.filter((c) => classOf(weaponDef(c)?.id ?? '') === cls);
    if (own.length > 0) out.push({ cls, codes: own });
  }
  return out;
}

/** A classe que a página mostra: a do foco (a própria ou a da arma), a da arma da mão, a 1ª. */
function openClass(state: TrainingWeaponState): WeaponClass | null {
  const f = state.focus;
  const all = trainingClasses(state.codes);
  if (f?.startsWith(WEAPON_GRID_ACTION.class) === true) {
    const cls = f.slice(WEAPON_GRID_ACTION.class.length);
    if (all.some((c) => c.cls === cls)) return cls as WeaponClass;
  }
  const code = f?.startsWith(WEAPON_GRID_ACTION.weapon) === true ? weaponPick(f) : state.held;
  return all.find((c) => c.codes.includes(code))?.cls ?? all[0]?.cls ?? null;
}

/** A arma que a classe dá sem escolher: a última usada, se liberada; senão, a 1ª. */
function classPick(state: TrainingWeaponState, cls: WeaponClass): number {
  const own = trainingClasses(state.codes).find((c) => c.cls === cls)?.codes ?? [];
  if (own.includes(state.held)) return state.held;
  const last = state.lastOf(cls);
  return own.includes(last) ? last : (own[0] ?? -1);
}

/** As barras da arma, para a ficha das telas de árvore. */
export function sheetBars(code: number): { name: string; value: number }[] {
  const def = weaponDef(code);
  if (def === null) return [];
  const bars = new Float32Array(SHEET_BAR_COUNT);
  fillSheetBars(def, bars);
  return SHEET_BARS.map((b, i) => ({ name: t(`weapon.bar.${b}` as StringKey), value: bars[i]! }));
}

/** M14 (E): as fichas de todas as armas, para o Arsenal (a granada, sem munição de pente: só o tipo). */
export function weaponSheets(names: readonly string[], categories: readonly string[]): ArsenalWeapon[] {
  return ARSENAL.map(({ code, id }) => {
    const category = categories[code] ?? '';
    return {
      code,
      id,
      name: names[code] ?? '',
      caption: classOf(id) === null ? category : primaryCaption(code, category, false, false),
      hint: weaponHint(id),
      bars: sheetBars(code),
    };
  });
}

export function trainingWeaponPage(state: TrainingWeaponState): UiNode {
  const all = trainingClasses(state.codes);
  const open = openClass(state);
  const codes = all.find((c) => c.cls === open)?.codes ?? [];
  const f = state.focus;
  const focused = f?.startsWith(WEAPON_GRID_ACTION.weapon) === true ? weaponPick(f) : -1;
  const shown = codes.includes(focused) ? focused : open !== null ? classPick(state, open) : -1;
  return weaponGridScreen({
    titleKey: 'training.weapon.title',
    note: t('pause.training.help.weapon'),
    back: 'veil',
    classes: all.map((c) => ({
      id: c.cls,
      name: t(`weapon.class.${c.cls}` as StringKey),
      selected: c.cls === open,
    })),
    weapons: codes.map((c) => ({ id: String(c), name: state.nameOf(c), selected: c === state.held })),
    card:
      shown >= 0
        ? {
            name: state.nameOf(shown),
            lines: [state.captionOf(shown)],
            hint: wrapChars(weaponHint(weaponDef(shown)?.id ?? ''), 28),
            bars: sheetBars(shown),
          }
        : null,
    buttons: [{ id: TRAINING_WEAPON_BACK, labelKey: 'training.weapon.back', variant: 'secondary' }],
    ...(codes.includes(state.held) ? { focus: WEAPON_GRID_ACTION.weapon + String(state.held) } : {}),
  });
}

/** O código da arma de uma ação `weapon:<código>`, ou -1. */
function weaponPick(action: string): number {
  const code = Number(action.slice(WEAPON_GRID_ACTION.weapon.length));
  return Number.isInteger(code) && code >= 0 ? code : -1;
}

/**
 * A arma escolhida por uma ação da página (a própria, ou a que a classe aberta dá), ou -1. Uma classe ainda fechada (o
 * 1º toque do dedo: no D-pad e no mouse, o foco já a abriu) não escolhe: só abre.
 */
export function trainingWeaponPick(action: string | null, state: TrainingWeaponState): number {
  if (action === null) return -1;
  if (action.startsWith(WEAPON_GRID_ACTION.class)) {
    const cls = action.slice(WEAPON_GRID_ACTION.class.length);
    return cls === openClass(state) ? classPick(state, cls as WeaponClass) : -1;
  }
  if (!action.startsWith(WEAPON_GRID_ACTION.weapon)) return -1;
  const code = weaponPick(action);
  return state.codes.includes(code) ? code : -1;
}
