import { contentIdsOfKind, type MatchRecipe } from '@boboforces/format';
import { createRawInputState, keyIndex, PAD_BUTTON } from '@boboforces/input';
import { WEAPON_CODE, weaponDef } from '@boboforces/sim';
import { createWeaponPickerModel } from '@boboforces/ui';
import { beforeEach, describe, expect, it } from 'vitest';
import { WEAPON_CLASSES } from '../weapon-classes.ts';
import { SLOT_ORDER } from './death.ts';
import type { LoadoutMemory } from './loadout-memory.ts';
import {
  createPickerKeys,
  createWeaponPicker,
  paintChoices,
  PICKER,
  pickerList,
  pickerMode,
  readPickerKeys,
  type WeaponPicker,
} from './weapon-picker.ts';

const C = WEAPON_CODE;
const nameOf = (c: number): string => weaponDef(c)?.id ?? '';
const ALL = [SLOT_ORDER[0]!, SLOT_ORDER[1]!, SLOT_ORDER[2]!];
const texts = { nameOf, captionOf: nameOf, labelOf: nameOf, realOf: (c: number) => c };

/** Memória só na mão do teste. */
function memory(recent: number[] = [], last: Partial<Record<string, number>> = {}): LoadoutMemory & { log: number[] } {
  const log: number[] = [];
  return {
    log,
    slot: () => -1,
    last: (_p, c) => last[c] ?? -1,
    recent: () => recent,
    tried: (_p, code) => code === C.burstRifle,
    chose: (_p, code) => void log.push(code),
    used: () => {},
    flush: () => {},
  };
}
const at = (cls: (typeof WEAPON_CLASSES)[number]): number => WEAPON_CLASSES.indexOf(cls);
const loadout = (p: WeaponPicker): number[] => [0, 1, 2].map((s) => p.choice(0, s));

describe('a lista do seletor (M14, E)', () => {
  it('com o arsenal inteiro, as 8 classes', () => {
    const l = pickerList(ALL, nameOf);
    expect(l.entries.map((e) => e.cls)).toEqual([...WEAPON_CLASSES]);
    expect(l.flat).toBe(false);
    expect(l.weaponsMax).toBe(4);
  });

  it('classe vazia não aparece; até 8 opções, as próprias armas; um slot com uma só fica fora', () => {
    const some = pickerList([[C.rifle, C.sniper, C.chargeSniper], [C.pistol], [C.knife, C.hammer]], nameOf);
    expect(some.flat).toBe(true);
    expect(some.names).toEqual(['rifle', 'sniper', 'sniper.charge', 'knife', 'knife.hammer']);
    const wide = pickerList(
      [SLOT_ORDER[0]!.filter((c) => c !== C.lmg && c !== C.minigun), [C.pistol], [C.knife]],
      nameOf,
    );
    expect(wide.entries.map((e) => e.cls)).toEqual(['rifles', 'smgs', 'shotguns', 'precision', 'explosives']);
  });

  it('receita com uma arma por slot não mostra seletor', () => {
    expect(pickerList([[C.sniper], [C.pistol], []], nameOf).open).toBe(false);
  });

  it('no Paintball, uma opção por arma de tinta e nada nos outros slots', () => {
    const [primaries, side, melee] = paintChoices(SLOT_ORDER[0]!);
    expect(primaries!.length).toBeGreaterThan(1);
    expect(primaries!.length).toBeLessThanOrEqual(4);
    expect([side, melee]).toEqual([[], []]);
  });

  it('só nos modos em que a arma é do jogador', () => {
    const r = { mode: 'warfare.tdm', teams: [] } as unknown as MatchRecipe;
    // Todo modo do `format`, para um nome que não existe não passar por aqui.
    const without = contentIdsOfKind('mode').filter((mode) => !pickerMode({ ...r, mode } as MatchRecipe));
    expect(without.sort()).toEqual(['royale.grande', 'royale.mini', 'strike', 'zombies']);
    expect(pickerMode(r)).toBe(true);
    expect(pickerMode({ ...r, weapons: { ladder: ['rifle', 'knife'] } } as MatchRecipe)).toBe(false);
  });
});

describe('o seletor em dois passos (M14, E)', () => {
  let mem = memory();
  let p: WeaponPicker;
  beforeEach(() => {
    mem = memory([C.rifle, C.sniper, C.shotgun], { explosives: C.miniRocket });
    p = createWeaponPicker([pickerList(ALL, nameOf)], texts, mem);
    p.begin(0, 0, [C.rifle, C.pistol, C.knife]);
  });

  it('abre na classe da primária, com as três escolhas de agora', () => {
    expect(p.entryOf(0)).toBe(at('rifles'));
    expect(loadout(p)).toEqual([C.rifle, C.pistol, C.knife]);
  });

  it('a classe já escolhe a última usada dela, na hora; parado nela, a escolha firma', () => {
    p.pickEntry(0, at('explosives'), false);
    expect(p.choice(0, 0)).toBe(C.miniRocket);
    expect(mem.log).toEqual([]);
    p.tick(0, PICKER.settleS);
    expect(mem.log).toEqual([C.miniRocket]);
  });

  it('só passar por uma classe não troca a primária: chega nas pistolas com o fuzil', () => {
    for (let i = at('rifles'); i < at('pistols'); i++) {
      p.stepEntry(0, 1);
      p.tick(0, 0.1);
    }
    expect(p.entryOf(0)).toBe(at('pistols'));
    p.stepWeapon(0, 1);
    expect(loadout(p)).toEqual([C.rifle, C.autoPistol, C.knife]);
    expect(mem.log).toEqual([C.autoPistol]);
  });

  it('quem renasce no meio da escolha leva a de agora', () => {
    p.pickEntry(0, at('smgs'), false);
    p.spawned(0, [C.smg, C.pistol, C.knife]);
    expect(p.choice(0, 0)).toBe(C.smg);
    expect(mem.log).toEqual([C.smg]);
  });

  it('a arma da classe, dando a volta; o toque firma na hora', () => {
    p.stepWeapon(0, -1);
    expect(p.choice(0, 0)).toBe(C.ricochetRifle);
    p.stepWeapon(0, 1);
    expect(p.choice(0, 0)).toBe(C.rifle);
    p.pickEntry(0, at('melee'), true);
    p.pickWeapon(0, 1);
    expect(loadout(p)).toEqual([C.rifle, C.pistol, C.hammer]);
  });

  it('voltar à classe traz a arma escolhida nela', () => {
    p.pickWeapon(0, 2);
    p.pickEntry(0, at('heavy'), true);
    p.pickEntry(0, at('rifles'), true);
    expect(p.choice(0, 0)).toBe(C.heavyRifle);
  });

  it('as usadas há pouco: um aperto vai para a anterior e a classe dela; outro segue, e a volta traz a primeira', () => {
    p.nextRecent(0);
    expect(p.choice(0, 0)).toBe(C.sniper);
    expect(p.entryOf(0)).toBe(at('precision'));
    p.nextRecent(0);
    expect(p.choice(0, 0)).toBe(C.shotgun);
    p.nextRecent(0);
    expect(p.choice(0, 0)).toBe(C.rifle);
  });

  it('o número do slot leva à classe da arma dele, sem trocar nada', () => {
    p.focusSlot(0, 2);
    expect(p.entryOf(0)).toBe(at('melee'));
    expect(loadout(p)).toEqual([C.rifle, C.pistol, C.knife]);
  });

  it('o modelo: as classes com a arma de cada uma, as armas, a ficha, as três escolhas e a marca das não usadas', () => {
    const m = createWeaponPickerModel();
    p.fill(0, m);
    expect(m.active).toBe(true);
    expect(m.entryNames[0]).toBe('Fuzis');
    expect(m.entrySubs[at('explosives')]).toBe('rocket.mini');
    expect(m.weaponNames).toEqual(['rifle', 'rifle.burst', 'rifle.heavy', 'rifle.ricochet']);
    // O de rajada já foi usado; o pesado e o que quica, não.
    expect([...m.weaponFresh]).toEqual([0, 0, 1, 1]);
    expect(m.slotWeapons).toEqual(['rifle', 'pistol', 'knife']);
    expect(m.recents.slice(0, m.recentCount)).toEqual(['sniper', 'shotgun']);
    expect(m.hint).not.toBe('');
    expect(m.bars.every((b) => b > 0)).toBe(true);
  });
});

describe('as setas e o direcional do seletor (M14, E)', () => {
  it('uma por aperto, com repetição segurada; o que já estava apertado espera soltar', () => {
    const raw = createRawInputState();
    const k = createPickerKeys();
    const right = keyIndex('ArrowRight');
    raw.keys[right] = 1;
    readPickerKeys(k, raw, 'keyboardMouse', 0, 0.016);
    expect(k.dx).toBe(1);
    readPickerKeys(k, raw, 'keyboardMouse', 0, 0.016);
    expect(k.dx).toBe(0);
    readPickerKeys(k, raw, 'keyboardMouse', 0, PICKER.repeatDelayS);
    expect(k.dx).toBe(1);
    k.blocked = true;
    readPickerKeys(k, raw, 'keyboardMouse', 0, 1);
    expect(k.dx).toBe(0);
    raw.keys[right] = 0;
    readPickerKeys(k, raw, 'keyboardMouse', 0, 0.016);
    expect(k.blocked).toBe(false);
  });

  it('o WASD (que quem espera já segura) não anda; no controle, só o direcional do controle dele', () => {
    const raw = createRawInputState();
    const k = createPickerKeys();
    raw.keys[keyIndex('KeyD')] = 1;
    readPickerKeys(k, raw, 'keyboardMouse', 0, 0.016);
    expect(k.held).toBe(false);
    raw.gamepads[1]!.buttons[PAD_BUTTON.dpadDown] = 1;
    readPickerKeys(k, raw, 'gamepad', 0, 0.016);
    expect(k.dy).toBe(0);
    readPickerKeys(k, raw, 'gamepad', 1, 0.016);
    expect(k.dy).toBe(1);
  });
});
