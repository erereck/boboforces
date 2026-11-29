import { paintPrimaryFor, WEAPON_CODE, weaponDef } from '@boboforces/sim';
import type { ButtonNode, UiNode } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import {
  primaryCaption,
  TRAINING_WEAPON_ACTION,
  trainingWeaponPick,
  trainingWeaponScreen,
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

  it('a página: uma arma por botão (nome e legenda), a da mão em destaque e com o foco, e Voltar', () => {
    const tree = trainingWeaponScreen.build({
      names: ['Rattler', 'Pinpoint', 'Buzzer'],
      captions: ['Fuzil · 30/90', 'Sniper · 5/15', 'Submetralhadora · 40/120'],
      current: 1,
    });
    const bs = buttons(tree);
    expect(bs.map((b) => b.action)).toEqual(['weapon:0', 'weapon:1', 'weapon:2', TRAINING_WEAPON_ACTION.back]);
    expect(bs[1]!.variant).toBe('primary');
    expect(bs[1]!.autofocus).toBe(true);
    expect(bs[0]!.value).toEqual({ literal: 'Fuzil · 30/90' });
    expect(trainingWeaponPick('weapon:2', 3)).toBe(2);
    expect(trainingWeaponPick('weapon:3', 3)).toBe(-1);
    expect(trainingWeaponPick('back', 3)).toBe(-1);
    expect(trainingWeaponPick(null, 3)).toBe(-1);
  });
});
