import { createGamepadProfile, createKeyboardMouseProfile, createTouchProfile, key, pad } from '@boboforces/input';
import { describe, expect, it } from 'vitest';
import { actionKeyCap, createKeyCap, hasKeyCap } from './use-key.ts';

describe('a tecla do usar na HUD (M13, Q1b)', () => {
  it('teclado: a tecla ligada; controle: o glifo do botão (segurado); Switch: a letra; toque: USAR', () => {
    const cap = createKeyCap();
    expect(actionKeyCap(createKeyboardMouseProfile(), 'use', false, cap)).toEqual({ key: 'E', glyph: -1, hold: false });
    // O usar do controle é o botão da esquerda segurado (o mesmo da recarga no toque curto).
    expect(actionKeyCap(createGamepadProfile(), 'use', false, cap)).toEqual({ key: '', glyph: 2, hold: true });
    expect(actionKeyCap(createGamepadProfile('right'), 'use', true, cap)).toEqual({ key: 'Y', glyph: -1, hold: true });
    expect(actionKeyCap(createTouchProfile(), 'use', false, cap)).toEqual({ key: 'USAR', glyph: -1, hold: false });
    expect(hasKeyCap(cap)).toBe(true);
  });

  it('remapeado: o nome da fonte nova, sem o "(segurar)"; sem fonte, nada', () => {
    const cap = createKeyCap();
    const kb = createKeyboardMouseProfile();
    actionKeyCap({ ...kb, game: { ...kb.game, use: [key('KeyF')] } }, 'use', false, cap);
    expect(cap.key).toBe('F');
    const g = createGamepadProfile();
    actionKeyCap({ ...g, game: { ...g.game, use: [pad('bumperLeft', true)] } }, 'use', false, cap);
    expect(cap.hold).toBe(true);
    expect(cap.key).not.toContain('(');
    actionKeyCap({ ...kb, game: { ...kb.game, use: [] } }, 'use', false, cap);
    expect(hasKeyCap(cap)).toBe(false);
  });
});
