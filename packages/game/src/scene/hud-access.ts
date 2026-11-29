import type { CrosshairColor } from '@boboforces/format';
import { COLORS, rgba, TEAM_PALETTE, type DrawList } from '@boboforces/ui';

/**
 * M13 (Q4): a acessibilidade da HUD que a cena aplica: a cor da retícula e a HUD de alto contraste. Puro e sem alocar
 * por quadro.
 */

/** A cor RGBA de cada opção da retícula (a branca é o `texto`; nenhuma é o âmbar do acerto na cabeça). */
const CROSSHAIR_RGBA: Readonly<Record<CrosshairColor, number>> = {
  white: COLORS.texto,
  cyan: TEAM_PALETTE[7]!,
  green: rgba(0x7cf08a),
  magenta: TEAM_PALETTE[6]!,
};

export function crosshairRgba(name: CrosshairColor | undefined): number {
  return CROSSHAIR_RGBA[name ?? 'white'] ?? COLORS.texto;
}

/** O alfa das plaquinhas no alto contraste (as de sempre são o bunker a 70%). */
export const HIGH_CONTRAST_PLATE = 0.92;

const BUNKER_RGB = COLORS.bunker >>> 8;
const LOW_TEXT_RGB = COLORS.textoBaixo >>> 8;
/**
 * O texto apagado no alto contraste: um cinza claro, não o branco (o apagado diz algo: o morto no Tab, o X cinza do
 * acerto sem dano, as granadas zeradas, as opções não escolhidas do radial e da loja).
 */
export const HIGH_CONTRAST_LOW_TEXT = 0xc8d0c9;
const PLATE_GAIN = HIGH_CONTRAST_PLATE / 0.7;

/**
 * A HUD de alto contraste, depois de desenhada (`[from, list.count)`): o fundo escuro (as plaquinhas, a 70%, e as
 * sombras, como a da retícula) fica mais opaco (as plaquinhas a 92%) e o texto apagado (`textoBaixo`) clareia
 * (`HIGH_CONTRAST_LOW_TEXT`, ainda abaixo do branco do `texto`), cada um com o alfa que tinha. Assim o desenho da HUD
 * não muda e vale para tudo o que ela pinta (a vista, o placar do alto, o kill feed, o placar do Tab).
 */
export function applyHudContrast(list: DrawList, from: number): void {
  const colors = list.colors;
  for (let i = from < 0 ? 0 : from; i < list.count; i++) {
    const c = colors[i]!;
    const rgb = c >>> 8;
    const a = c & 0xff;
    if (rgb === BUNKER_RGB) {
      const boosted = Math.min(255, Math.round(a * PLATE_GAIN));
      colors[i] = ((rgb << 8) | boosted) >>> 0;
    } else if (rgb === LOW_TEXT_RGB) colors[i] = ((HIGH_CONTRAST_LOW_TEXT << 8) | a) >>> 0;
  }
}
