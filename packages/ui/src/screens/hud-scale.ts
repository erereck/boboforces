import { DRAW_FLOATS_PER_COMMAND, type DrawList } from '../draw-list.ts';

/**
 * M14 (T): as medidas do HUD, à parte do `hud.ts`: a tira do Gun Game (que mora no pedaço das telas de edição) usa só
 * isto, e não puxa o HUD inteiro para lá.
 */

/**
 * Medidas do HUD em px da referência de 640×360 POR VISTA (uma vista cheia em 1280×720 tem escala 2). Os pisos de
 * texto vêm de `HudViewport.minTextPx`; números críticos usam o piso × `criticalFactor` (arte-ux.md §6.8: 16 → 22 no
 * 3–4P, 22 → 30 na TV).
 */
export const HUD_METRICS = {
  marginX: 16,
  marginY: 12,
  pad: 6,
  gap: 6,
  chamfer: 5,
  labelPx: 11,
  numberPx: 22,
  headingPx: 20,
  labelTracking: 0.14,
  criticalFactor: 1.375,
  healthWidth: 104,
  barHeight: 3,
  compactBarHeight: 2,
  crossLength: 6,
  crossThickness: 1.25,
  crossGap: 4,
  /** Quanto a retícula abre com `spread` = 1. */
  crossSpread: 10,
  /** Lado dos "pixels" do hitmarker em X. */
  hitStep: 2,
  damageLength: 64,
  damageThickness: 4,
  /** Indicador de som: raio do anel em volta da retícula e lado de cada ponto (px na referência 1280×720). */
  soundRing: 36,
  soundDot: 5,
  /** M12 (fase 2): os indicadores de dano ficam a esta fração do anel do som (entre o som e o aviso de granada). */
  damageRing: 1.5,
  /** Borda da vista na cor do jogador (2–4P; arte-ux.md §6.6: 3 px por vista de 640×360). */
  border: 3,
} as const;

/** Tamanho do texto comum de uma vista (px reais). */
export function hudLabelPx(scale: number, minTextPx: number): number {
  return Math.max(HUD_METRICS.labelPx * scale, minTextPx);
}

/** Tamanho dos números críticos (vida, munição, placar) de uma vista (px reais). */
export function hudNumberPx(scale: number, minTextPx: number): number {
  return Math.max(HUD_METRICS.numberPx * scale, minTextPx * HUD_METRICS.criticalFactor);
}

/**
 * M12 (fase 2): escala os comandos `[from, list.count)` já desenhados em volta de (cx, cy) por `k` (a batida de um
 * número, o X de abate que encolhe, o número da contagem). Sem redesenhar e sem alocar; `k` = 1 não faz nada.
 */
export function scaleCommands(list: DrawList, from: number, cx: number, cy: number, k: number): void {
  if (k === 1) return;
  for (let i = from < 0 ? 0 : from; i < list.count; i++) {
    const g = i * DRAW_FLOATS_PER_COMMAND;
    list.geom[g] = cx + ((list.geom[g] ?? 0) - cx) * k;
    list.geom[g + 1] = cy + ((list.geom[g + 1] ?? 0) - cy) * k;
    list.geom[g + 2] = (list.geom[g + 2] ?? 0) * k;
    list.geom[g + 3] = (list.geom[g + 3] ?? 0) * k;
  }
}
