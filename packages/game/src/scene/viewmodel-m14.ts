/**
 * M14 (frente M): a 1ª pessoa das 16 armas novas (códigos 32 a 47): a escala e o deslocamento do viewmodel, no mesmo
 * formato do `VIEWMODEL_TWEAK` da cena (m; só fora do ADS: +x direita, +y cima, −z para longe). A mira do ADS sai do
 * soquete `sight` de cada modelo (`assets-src/models/weapons-m14.ts`), não daqui.
 */
export interface ViewmodelTweakM14 {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface ViewmodelM14 extends ViewmodelTweakM14 {
  readonly code: number;
  /** Id da arma (= id do modelo), só para o teste e as ferramentas de prévia. */
  readonly id: string;
  /** Giro fixo (rad) na mão, fora do ADS: o bumerangue e a marreta mostram o lado, senão ficavam de fio para o olho. */
  readonly yaw?: number;
}

export const VIEWMODELS_M14: readonly ViewmodelM14[] = [
  { code: 32, id: 'rifle.burst', scale: 0.9, x: 0.03, y: -0.01, z: -0.05 },
  { code: 33, id: 'rifle.heavy', scale: 0.85, x: 0.03, y: -0.01, z: -0.08 },
  { code: 34, id: 'rifle.ricochet', scale: 0.8, x: 0.05, y: -0.03, z: -0.08 },
  { code: 35, id: 'smg.rapid', scale: 0.92, x: 0.05, y: 0, z: -0.06 },
  { code: 36, id: 'smg.drum', scale: 0.85, x: 0.04, y: 0, z: -0.06 },
  { code: 37, id: 'smg.beam', scale: 0.8, x: 0.05, y: 0, z: -0.08 },
  { code: 38, id: 'pistol.auto', scale: 0.9, x: 0.02, y: -0.02, z: -0.05 },
  { code: 39, id: 'pistol.pocket', scale: 0.9, x: 0.02, y: 0, z: -0.05 },
  { code: 40, id: 'shotgun.double', scale: 0.8, x: 0.05, y: 0, z: -0.08 },
  { code: 41, id: 'shotgun.air', scale: 0.8, x: 0.05, y: -0.02, z: -0.08 },
  { code: 42, id: 'sniper.charge', scale: 0.75, x: 0.05, y: -0.02, z: -0.1 },
  { code: 43, id: 'lmg.minigun', scale: 0.88, x: 0.05, y: -0.01, z: -0.06 },
  { code: 44, id: 'rocket.mini', scale: 0.82, x: 0.06, y: -0.03, z: -0.08 },
  { code: 45, id: 'rocket.sticky', scale: 0.78, x: 0.07, y: -0.03, z: -0.08 },
  { code: 46, id: 'knife.hammer', scale: 0.82, x: 0.08, y: -0.04, z: -0.12, yaw: 0.35 },
  { code: 47, id: 'knife.boomerang', scale: 0.9, x: 0.08, y: -0.02, z: -0.1, yaw: 0.5 },
];

/** O ajuste por código (o `match.ts` consulta depois das tabelas do M2 e do M10). */
export const VIEWMODEL_TWEAK_M14: ReadonlyMap<number, ViewmodelTweakM14> = new Map(
  VIEWMODELS_M14.map((v) => [v.code, v]),
);

const YAW_M14: ReadonlyMap<number, number> = new Map(
  VIEWMODELS_M14.filter((v) => v.yaw !== undefined).map((v) => [v.code, v.yaw!]),
);

/** O giro fixo da arma `code` na mão (rad), que some com o ADS (`away` = 1 − ADS). 0 em quase todas. */
export function viewmodelYawM14(code: number, away: number): number {
  return (YAW_M14.get(code) ?? 0) * away;
}
