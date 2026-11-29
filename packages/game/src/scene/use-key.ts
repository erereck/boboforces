import { PAD_BUTTON, profileBindings, type ControlProfile, type RemapAction } from '@boboforces/input';
import { t, type StringKey } from '@boboforces/ui';
import { bindingLabel } from '../settings-menu.ts';
import { switchFaceLetter } from './couch-seats.ts';

/**
 * M13 (Q1b): a tecla de uma ação desenhada na HUD (a plaquinha de interagir, o "SEGURE [E] LEVANTAR"), a do dispositivo
 * em uso: no teclado, a tecla ligada ("E"); no controle da web, o glifo do botão de face (a cruz com o da vez aceso,
 * sem marca); no Switch, a letra da Nintendo (`switchFaceLetter`, a mesma da dica e do "R recarrega" da fase 6); no
 * toque, o nome do botão da tela ("USAR"). `hold` diz se a fonte é segurada (o usar do controle): o nome vai sem o
 * "(segurar)" e quem desenha põe o "SEGURE:" na frente.
 */
export interface KeyCap {
  key: string;
  /** O botão de face como glifo (0 baixo, 1 direita, 2 esquerda, 3 cima), ou -1 (vale o `key`). */
  glyph: number;
  hold: boolean;
}

/** Os botões de face na ordem do glifo da dica (baixo, direita, esquerda, cima). */
export const FACE_GLYPH_BUTTONS: readonly number[] = [
  PAD_BUTTON.faceDown,
  PAD_BUTTON.faceRight,
  PAD_BUTTON.faceLeft,
  PAD_BUTTON.faceUp,
];

export function createKeyCap(): KeyCap {
  return { key: '', glyph: -1, hold: false };
}

/** A tecla da 1ª fonte de `action` no perfil (sem fonte: `key` vazio e glifo -1). Monta string: chame na troca. */
export function actionKeyCap(
  profile: ControlProfile,
  action: RemapAction,
  switchLetters: boolean,
  out: KeyCap,
): KeyCap {
  const src = profileBindings(profile, action)[0];
  out.key = '';
  out.glyph = -1;
  out.hold = false;
  if (src === undefined) return out;
  out.hold = src.hold === true;
  if (src.device === 'padButton') {
    const g = FACE_GLYPH_BUTTONS.indexOf(src.button);
    if (g >= 0) {
      if (switchLetters) out.key = switchFaceLetter(src.button);
      else out.glyph = g;
      return out;
    }
  }
  if (src.device === 'touchControl') {
    out.key = t(`touch.${src.control}` as StringKey).toUpperCase();
    return out;
  }
  out.key = bindingLabel(src.hold === true ? { ...src, hold: false } : src);
  return out;
}

/** Tem tecla para desenhar? */
export function hasKeyCap(cap: Readonly<KeyCap>): boolean {
  return cap.key !== '' || cap.glyph >= 0;
}
