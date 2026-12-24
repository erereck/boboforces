import { WEAPON_FIRE, type WeaponDef } from '@boboforces/sim';
import { hasString, t, type StringKey } from '@boboforces/ui';

/**
 * M14 (E): a ficha curta de uma arma: a frase do que ela tem de diferente (`weapon.hint.<id>`) e as 4 barrinhas (dano,
 * cadência, alcance e controle), tiradas da `WeaponDef`. As barras COMPARAM armas entre si, não medem nada: as escalas
 * são de raiz (dano, alcance) e de logaritmo (cadência) para o fuzil não sumir perto do lança-foguetes.
 */
export const SHEET_BARS = ['damage', 'rate', 'range', 'control'] as const;
export const SHEET_BAR_COUNT = SHEET_BARS.length;

const SHEET = {
  /** Dano de um disparo que enche a barra (o tiro da sniper, a explosão do foguete). */
  damageFull: 110,
  /** Cadências das pontas da barra (disparos por minuto). */
  rateMin: 35,
  rateFull: 1100,
  /** Alcance que enche a barra (m): dali em diante, todo mundo é ponto no horizonte. */
  rangeFull: 100,
  /** O coice acumulado e a dispersão do quadril que zeram o controle (graus), e quanto cada um pesa. */
  recoilFull: 9,
  spreadFull: 3.2,
  recoilWeight: 0.6,
  /** Nenhuma barra some de todo. */
  floor: 0.06,
} as const;

const clampBar = (v: number): number => (v < SHEET.floor ? SHEET.floor : v > 1 ? 1 : v);

/** Dano de um disparo inteiro, de perto (os chumbos somados; a explosão, se for maior). */
export function sheetDamage(d: WeaponDef): number {
  return Math.max(d.damage * Math.max(1, d.pellets), d.blastDamage);
}

/** Até onde a arma ainda faz diferença (m): onde o dano para de cair; no arco, até onde o projétil cai. */
export function sheetRange(d: WeaponDef): number {
  if (d.fire === WEAPON_FIRE.melee) return d.returns ? d.rangeM : d.meleeRangeM;
  if (d.projectileSpeed > 0 && d.projectileGravity > 0)
    return Math.min(d.rangeM, (d.projectileSpeed * d.projectileSpeed) / d.projectileGravity);
  return Math.min(d.rangeM, d.falloffEndM);
}

/** As 4 barras de 0 a 1 em `out` (a partir de `at`), na ordem do `SHEET_BARS`. */
export function fillSheetBars(d: WeaponDef, out: Float32Array, at = 0): void {
  out[at] = clampBar(Math.sqrt(sheetDamage(d) / SHEET.damageFull));
  out[at + 1] = clampBar(Math.log(d.rpm / SHEET.rateMin) / Math.log(SHEET.rateFull / SHEET.rateMin));
  out[at + 2] = clampBar(Math.sqrt(sheetRange(d) / SHEET.rangeFull));
  const recoil = Math.min(1, d.recoilMaxDeg / SHEET.recoilFull);
  const spread = Math.min(1, d.hipSpreadDeg / SHEET.spreadFull);
  out[at + 3] = clampBar(1 - recoil * SHEET.recoilWeight - spread * (1 - SHEET.recoilWeight));
}

/** A frase curta da arma (`''` = sem frase na tabela). */
export function weaponHint(id: string): string {
  const key = `weapon.hint.${id}`;
  return hasString(key) ? t(key as StringKey) : '';
}
