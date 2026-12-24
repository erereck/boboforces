import { paintPrimaryFor, WEAPON_CODE, weaponCodeOf, weaponDef } from '@boboforces/sim';
import type { ButtonNode, UiNode } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import {
  primaryCaption,
  TRAINING_WEAPON_BACK,
  trainingClasses,
  trainingWeaponPage,
  trainingWeaponPick,
  type TrainingWeaponState,
  weaponCaption,
} from './training-weapon.ts';

function buttons(node: UiNode, out: ButtonNode[] = []): ButtonNode[] {
  if (node.kind === 'button') out.push(node);
  if ('children' in node && node.children) for (const c of node.children) buttons(c, out);
  return out;
}

describe('o tipo e a munição da arma e o "Trocar arma" do Treino (M13, Q1b)', () => {
  it('a legenda: "Fuzil · 30/90"; sem pente, só o tipo', () => {
    expect(weaponCaption('Fuzil', 30, 90)).toBe('Fuzil · 30/90');
    expect(weaponCaption('Faca', 0, 0)).toBe('Faca');
  });

  it('revisão: no Paintball, a munição da de tinta; com munição infinita, só o tipo', () => {
    const rifle = weaponDef(WEAPON_CODE.rifle)!;
    const paint = weaponDef(paintPrimaryFor(WEAPON_CODE.rifle))!;
    expect(primaryCaption(WEAPON_CODE.rifle, 'Fuzil', false, false)).toBe(`Fuzil · ${rifle.clipSize}/${rifle.reserve}`);
    expect(primaryCaption(WEAPON_CODE.rifle, 'Fuzil', true, false)).toBe(`Fuzil · ${paint.clipSize}/${paint.reserve}`);
    expect(primaryCaption(WEAPON_CODE.rifle, 'Fuzil', false, true)).toBe('Fuzil');
  });

  const C = {
    ...WEAPON_CODE,
    dmr: weaponCodeOf('rifle.dmr'),
    revolver: weaponCodeOf('pistol.revolver'),
  };
  const state = (over: Partial<TrainingWeaponState> = {}): TrainingWeaponState => ({
    codes: [C.rifle, C.dmr, C.smg, C.shotgun, C.pistol, C.revolver, C.knife],
    nameOf: (c) => `arma ${c}`,
    captionOf: (c) => `legenda ${c}`,
    held: C.pistol,
    lastOf: () => -1,
    focus: null,
    ...over,
  });

  it('M14 (E): as classes na ordem, só as que têm arma liberada', () => {
    expect(trainingClasses(state().codes).map((c) => c.cls)).toEqual([
      'rifles',
      'smgs',
      'shotguns',
      'precision',
      'pistols',
      'melee',
    ]);
  });

  it('M14 (E): abre na classe da arma da mão, com ela em destaque, e o foco numa classe mostra as dela', () => {
    const open = buttons(trainingWeaponPage(state()));
    const weapons = open.filter((b) => b.action.startsWith('weapon:'));
    expect(weapons.map((b) => b.action)).toEqual([`weapon:${C.pistol}`, `weapon:${C.revolver}`]);
    expect(weapons[0]!.variant).toBe('primary');
    expect(weapons[0]!.autofocus).toBe(true);
    expect(open.at(-1)!.action).toBe(TRAINING_WEAPON_BACK);
    const rifles = buttons(trainingWeaponPage(state({ focus: 'class:rifles' })));
    expect(rifles.filter((b) => b.action.startsWith('weapon:')).map((b) => b.action)).toEqual([`weapon:${C.rifle}`]);
  });

  it('M14 (E): escolher a arma dá ela; escolher a classe, a última usada dela (ou a 1ª)', () => {
    const s = state();
    expect(trainingWeaponPick(`weapon:${C.smg}`, s)).toBe(C.smg);
    expect(trainingWeaponPick(`weapon:${C.rocket}`, s)).toBe(-1);
    // A classe com o foco (aberta) dá a arma; a fechada (o 1º toque do dedo) só abre.
    expect(trainingWeaponPick('class:precision', s)).toBe(-1);
    expect(trainingWeaponPick('class:precision', { ...s, focus: 'class:precision' })).toBe(C.dmr);
    const pistols = state({ held: C.rifle, lastOf: () => C.revolver, focus: 'class:pistols' });
    expect(trainingWeaponPick('class:pistols', pistols)).toBe(C.revolver);
    expect(trainingWeaponPick('class:nada', s)).toBe(-1);
    expect(trainingWeaponPick(TRAINING_WEAPON_BACK, s)).toBe(-1);
    expect(trainingWeaponPick(null, s)).toBe(-1);
  });
});
