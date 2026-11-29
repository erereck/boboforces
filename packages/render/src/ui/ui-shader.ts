/**
 * Programa de UI (o 7º dos 7 programas, regra 8): retângulos com forma por SDF (chanfro, contorno, faixa zebrada),
 * sprites e glifos MSDF num `sampler2DArray`, tudo num draw call. GLSL ES 3.00 puro, sem extensões e sem leitura de
 * textura no vertex shader (regra 6). As cores chegam em sRGB e saem em sRGB, sem conversão (UI não passa por luz).
 */

export const UI_VERTEX_SHADER = /* glsl */ `
precision highp float;

in vec2 position;
in vec2 uv;
in vec4 data0;
in vec4 data1;
in vec4 color;

uniform vec2 viewSize;

out vec2 vUv;
out vec4 vData0;
out vec4 vData1;
out vec4 vColor;

void main() {
  vUv = uv;
  vData0 = data0;
  vData1 = data1;
  vColor = color;
  // px do alvo (origem no topo, y para baixo) → clip space.
  gl_Position = vec4(position.x / viewSize.x * 2.0 - 1.0, 1.0 - position.y / viewSize.y * 2.0, 0.0, 1.0);
}
`;

/**
 * M13 (frente A): o filtro dos sprites (as miniaturas de pixel-art). `sharp`: "sharp bilinear" por `fwidth` (dentro
 * do texel, amostra o centro dele; na costura entre dois texels, mistura numa faixa de 1 px de TELA pelo LINEAR do
 * atlas): nítido em qualquer escala, sem o serrilhado do nearest na escala fracionária e sem mudar o filtro das
 * fontes (MSDF pede LINEAR). As derivadas já rodam no Eden (`dFdx` dos blocos). Reserva, se o `fwidth` falhar no
 * Switch: `nearest` (`texelFetch`, o texel inteiro; serrilha um pouco fora da escala inteira).
 */
export type UiSpriteFilter = 'sharp' | 'nearest';
export const UI_SPRITE_FILTER: UiSpriteFilter = 'sharp';

// As derivadas ficam no topo do `main`, fora de qualquer desvio (fluxo uniforme), e só no `sharp`: a reserva não
// usa `fwidth` nenhum. Dentro do desvio do sprite, `textureLod` (nível 0) e `texelFetch` não pedem derivada.
const SPRITE_DERIVATIVES: Record<UiSpriteFilter, string> = {
  sharp: /* glsl */ `
  vec2 uvWidth = fwidth(vUv);`,
  nearest: '',
};

const SPRITE_SAMPLE: Record<UiSpriteFilter, string> = {
  sharp: /* glsl */ `
    vec2 t = vUv * vData0.zw;
    vec2 seam = floor(t + 0.5);
    t = seam + clamp((t - seam) / max(uvWidth * vData0.zw, vec2(1e-4)), -0.5, 0.5);
    color *= textureLod(atlas, vec3(t / vData0.zw, layer), 0.0);`,
  nearest: /* glsl */ `
    vec2 t = clamp(floor(vUv * vData0.zw), vec2(0.0), vData0.zw - 1.0);
    color *= texelFetch(atlas, ivec3(ivec2(t), int(layer)), 0);`,
};

/** O fragment shader da UI com o filtro de sprite pedido (o jogo usa `UI_FRAGMENT_SHADER`; os testes, os dois). */
export function uiFragmentShader(filter: UiSpriteFilter): string {
  return /* glsl */ `
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray atlas;
// px do drawing buffer por px da DrawList: a borda suave tem 1 px de TELA em qualquer DPR.
uniform float pxScale;

in vec2 vUv;
in vec4 vData0;
in vec4 vData1;
in vec4 vColor;

out vec4 fragColor;

float median3(vec3 s) {
  return max(min(s.r, s.g), min(max(s.r, s.g), s.b));
}

void main() {
  vec4 color = vColor;
  float layer = floor(vData0.y + 0.5);${SPRITE_DERIVATIVES[filter]}
  if (vData0.x < 0.5) {
    // Retângulo: vUv é a coordenada local em px; distância à borda (positiva dentro), com o chanfro de 45°.
    vec2 p = vUv;
    vec2 size = vData0.zw;
    float chamfer = vData1.x;
    float stroke = vData1.y;
    float stripes = vData1.z;
    float d = min(min(p.x, p.y), min(size.x - p.x, size.y - p.y));
    if (chamfer > 0.0) d = min(d, ((size.x - chamfer) - (p.x - p.y)) * 0.70710678);
    float a = clamp(d * pxScale + 0.5, 0.0, 1.0);
    if (stroke > 0.0) a *= clamp((stroke - d) * pxScale + 0.5, 0.0, 1.0);
    if (stripes > 0.0) {
      // Faixas diagonais de largura "stripes", alternando cor e vazio.
      float u = (p.x + p.y) * 0.70710678;
      float q = mod(u, stripes * 2.0) - stripes;
      a *= clamp((stripes * 0.5 - abs(q)) * pxScale + 0.5, 0.0, 1.0);
    }
    color.a *= a;
  } else if (vData0.x < 1.5) {
    // Sprite: vData0.zw = tamanho da página em texels (o ui-batch põe).${SPRITE_SAMPLE[filter]}
  } else {
    // MSDF: mediana dos 3 canais; vData0.z = faixa de distância em px de tela.
    float sd = median3(texture(atlas, vec3(vUv, layer)).rgb) - 0.5;
    color.a *= clamp(sd * vData0.z + 0.5, 0.0, 1.0);
  }
  if (color.a <= 0.002) discard;
  fragColor = color;
}
`;
}

export const UI_FRAGMENT_SHADER = uiFragmentShader(UI_SPRITE_FILTER);
