import { TRACER_STYLE, type TracerStyle } from '@boboforces/render/data';
import { WEAPON_CODE, type SimView, type WeaponDef } from '@boboforces/sim';
import type { HudModel } from '@boboforces/ui';

/**
 * M14 (C): o que a arma está fazendo, na HUD (a barrinha de calor no lugar do número do pente; a carga em volta da mira) e
 * no estilo do traço do tiro. Puro e sem alocar; a cena só chama. "Reduzir efeitos" (`reduce`) tira o pisca.
 */
export const WEAPON_STATE_HUD = {
  /** O calor a partir daqui fica âmbar (e, travada, vermelho). */
  warmFrac: 0.6,
  /** A barra travada pisca a isto (Hz; abaixo dos 3 clarões por segundo). */
  blinkHz: 2,
} as const;

/**
 * Preenche o calor e a carga do modelo da vista. Chame DEPOIS da HUD com peso (`fillFeel`): na arma de calor, a recarga é
 * o resfriamento (a barra dela sai de baixo da mira e vira o calor descendo) e não há "R recarrega".
 */
export function fillWeaponStateHud(
  m: HudModel,
  v: SimView,
  e: number,
  held: WeaponDef | null,
  timeS: number,
  reduce: boolean,
): void {
  m.heat = -1;
  m.heatLocked = false;
  m.charge = -1;
  if (held === null || m.dead) return;
  if (held.heatPerShot > 0 && held.clipSize > 0) {
    const cooling = m.reload ?? -1;
    m.heatLocked = cooling >= 0;
    m.heat = m.heatLocked ? 1 - cooling : Math.max(0, 1 - m.clip / held.clipSize);
    m.heatWarm = m.heat >= WEAPON_STATE_HUD.warmFrac;
    m.heatDim = m.heatLocked && !reduce && (timeS * WEAPON_STATE_HUD.blinkHz) % 1 >= 0.5;
    m.reload = -1;
    m.reloadKey = '';
    m.reloadGlyph = -1;
  }
  const charge = v.charge[e]!;
  if (held.chargeS > 0 && charge > 0) m.charge = charge;
}

/** O estilo do traço do 1º trecho: o da Pinball é o do quique (a tabela inteira na mesma linha) e o Hair Dryer é um jato. */
export function shotTracerStyle(code: number): TracerStyle {
  return code === WEAPON_CODE.ricochetRifle
    ? TRACER_STYLE.ricochet
    : code === WEAPON_CODE.beamSmg
      ? TRACER_STYLE.jet
      : TRACER_STYLE.normal;
}
