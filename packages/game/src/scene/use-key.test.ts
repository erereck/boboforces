import { createGamepadProfile, createKeyboardMouseProfile, createTouchProfile, key, pad } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import { actionKeyCap, createKeyCap, hasKeyCap } from './use-key.ts';

describe('a tecla do usar na HUD (M13, Q1b)', () => {
  it('teclado: a tecla ligada; controle: o glifo do botão; Switch: a letra; toque: USAR', () => {
    const cap = createKeyCap();
    expect(actionKeyCap(createKeyboardMouseProfile(), 'use', false, cap)).toEqual({
      key: 'E',
      glyph: -1,
      hold: false,
      shared: false,
    });
    // M13 (C1): o usar do controle é o botão da esquerda (o mesmo da recarga): `shared` (o "SEGURE:" vem do papel).
    expect(actionKeyCap(createGamepadProfile(), 'use', false, cap)).toEqual({
      key: '',
      glyph: 2,
      hold: false,
      shared: true,
    });
    expect(actionKeyCap(createGamepadProfile('right'), 'use', true, cap)).toEqual({
      key: 'Y',
      glyph: -1,
      hold: false,
      shared: true,
    });
    expect(actionKeyCap(createTouchProfile(), 'use', false, cap)).toEqual({
      key: 'USAR',
      glyph: -1,
      hold: false,
      shared: false,
    });
    expect(hasKeyCap(cap)).toBe(true);
  });

  it('remapeado: o nome da fonte nova, sem o "(segurar)"; sem fonte, nada', () => {
    const cap = createKeyCap();
    const kb = createKeyboardMouseProfile();
    actionKeyCap({ ...kb, game: { ...kb.game, use: [key('KeyF')] } }, 'use', false, cap);
    expect(cap.key).toBe('F');
    const g = createGamepadProfile();
    // Segurado num botão só dele (o ombro sem a faca): o "SEGURE:" fica; dividido com a faca, vale no aperto.
    actionKeyCap({ ...g, game: { ...g.game, use: [pad('bumperLeft', true)], melee: [] } }, 'use', false, cap);
    expect(cap.hold).toBe(true);
    expect(actionKeyCap({ ...g, game: { ...g.game, use: [pad('bumperLeft', true)] } }, 'use', false, cap).hold).toBe(
      false,
    );
    expect(cap.key).not.toContain('(');
    actionKeyCap({ ...kb, game: { ...kb.game, use: [] } }, 'use', false, cap);
    expect(hasKeyCap(cap)).toBe(false);
  });
});
