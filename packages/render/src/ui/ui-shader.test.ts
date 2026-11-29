import { describe, expect, it } from 'vitest';
import { UI_FRAGMENT_SHADER, UI_SPRITE_FILTER, uiFragmentShader } from './ui-shader.ts';

const strip = (s: string) => s.replace(/\/\/.*$/gm, '');

/** Distância do ponto de amostra ao centro de texel mais perto (0 = o texel puro, sem mistura). */
function offCenter(x: number): number {
  return Math.abs(x - 0.5 - Math.round(x - 0.5));
}

/** A conta do ramo `sharp` (a mesma do GLSL), em 1D: onde amostrar para o centro do px `p` na escala `k`. */
function sharpSample(p: number, k: number): number {
  const t = (p + 0.5) / k;
  const seam = Math.floor(t + 0.5);
  return seam + Math.min(0.5, Math.max(-0.5, (t - seam) * k));
}

describe('shader da UI: o sprite nítido (M13, frente A)', () => {
  it('o jogo usa o filtro da constante; os dois filtros seguem as regras do Eden e do WebGL2 puro', () => {
    expect(UI_FRAGMENT_SHADER).toBe(uiFragmentShader(UI_SPRITE_FILTER));
    for (const filter of ['sharp', 'nearest'] as const) {
      const code = strip(uiFragmentShader(filter));
      expect(code, filter).not.toMatch(/#\s*(extension|version)\b/);
      expect(code, filter).not.toMatch(/\breturn\s*;/);
      expect(code, filter).not.toMatch(/[^%]%[^%]/);
      expect(code, filter).not.toMatch(/\$\{|undefined/);
      // O sprite lê o tamanho da página do vértice (vData0.zw), sem textureSize.
      expect(code, filter).toMatch(/vData0\.zw/);
      expect(code, filter).not.toMatch(/textureSize/);
    }
    const sharp = strip(uiFragmentShader('sharp'));
    // As derivadas ficam fora de qualquer desvio (fluxo uniforme), antes do primeiro if.
    expect(sharp.indexOf('fwidth(vUv)')).toBeGreaterThan(0);
    expect(sharp.indexOf('fwidth(vUv)')).toBeLessThan(sharp.indexOf('if ('));
    // No desvio do sprite, nada que peça derivada implícita: `textureLod` nível 0 (o MSDF segue com `texture`).
    expect(sharp).toMatch(/textureLod\(atlas, vec3\(t \/ vData0\.zw, layer\), 0\.0\)/);
    expect(sharp).toMatch(/median3\(texture\(atlas, vec3\(vUv, layer\)\)/);
    // A reserva não usa derivada nenhuma.
    const nearest = strip(uiFragmentShader('nearest'));
    expect(nearest).toMatch(/texelFetch\(atlas/);
    expect(nearest).not.toMatch(/fwidth|dFd[xy]|uvWidth|textureLod/);
  });

  it('na escala inteira, todo px amostra o centro de um texel (sem borrão); na fracionária, só a costura mistura', () => {
    for (const k of [1, 2, 3, 4]) {
      for (let p = 0; p < 16 * k; p++) expect(offCenter(sharpSample(p, k)), `${k}× px ${p}`).toBeCloseTo(0, 9);
    }
    let blended = 0;
    for (let p = 0; p < 25; p++) if (offCenter(sharpSample(p, 2.5)) > 1e-9) blended++;
    // 2,5×: 10 texels em 25 px; no máximo 1 px misturado por costura.
    expect(blended).toBeGreaterThan(0);
    expect(blended).toBeLessThanOrEqual(10);
  });
});
