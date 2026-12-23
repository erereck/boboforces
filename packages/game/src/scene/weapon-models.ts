import {
  ARSENAL,
  WEAPON_CODE,
  WEAPON_FIRE,
  weaponDef,
  weaponFamily,
  weaponSlotOf,
  ZOMBIE_PERKS,
  type WeaponDef,
} from '@boboforces/sim';

/**
 * M14 (A0): o modelo de cada arma do arsenal pelo código, com a RESERVA pela arma-base (`weaponFamily`: a do M2 do prefixo
 * do id). Uma arma nova sem modelo próprio no pacote de assets aparece com o da família (a Hiccup com o do fuzil, a
 * marreta com o da faca) e com o ajuste de 1ª pessoa dele; o projétil sem modelo próprio voa com o da família (o
 * foguete, ou a granada do lança-granadas). Nunca some e nunca voa a arma no lugar do projétil.
 *
 * Desligar a reserva é só ter o modelo: o id `model:<id da arma>` (ou o do `PROJECTILE_MODELS`) no pacote liga sozinho o
 * modelo e o ajuste próprios.
 */
export interface WeaponModels {
  /** Índice do modelo por código (na mão, no chão e em 1ª pessoa); `none` fora do arsenal. */
  readonly model: Uint8Array;
  /** O código do ajuste da 1ª pessoa: o da própria arma, ou o da família enquanto o modelo for o dela. */
  readonly tweak: Uint8Array;
  /** Índice do modelo do projétil em voo por código; `none` nas armas de bala. */
  readonly projectile: Uint8Array;
}

/**
 * O modelo do projétil de cada arma que atira um, na ordem de preferência (o 1º que existir). O bumerangue voa deitado, com
 * o centro do giro na origem: o da mão está de pé.
 */
export const PROJECTILE_MODELS: ReadonlyMap<number, readonly string[]> = new Map([
  [WEAPON_CODE.rocket, ['rocket-shell']],
  [WEAPON_CODE.crossbow, ['crossbow-bolt']],
  [WEAPON_CODE.grenadeLauncher, ['grenade-launcher-shell']],
  [WEAPON_CODE.grenade, ['grenade']],
  [WEAPON_CODE.miniRocket, ['bottle-rocket', 'rocket-shell']],
  [WEAPON_CODE.stickyLauncher, ['gumdrop', 'grenade-launcher-shell']],
  [WEAPON_CODE.boomerang, ['boomerang', 'knife.boomerang', 'knife']],
]);

export function buildWeaponModels(modelIndex: ReadonlyMap<string, number>, none: number): WeaponModels {
  const size = 1 + ARSENAL.reduce((m, w) => Math.max(m, w.code), 0);
  const model = new Uint8Array(size).fill(none);
  const tweak = new Uint8Array(size);
  const projectile = new Uint8Array(size).fill(none);
  for (let c = 0; c < size; c++) tweak[c] = c;
  for (const w of ARSENAL) {
    const own = modelIndex.get(w.id);
    const family = weaponFamily(w.code);
    model[w.code] = own ?? modelIndex.get(weaponDef(family)!.id) ?? none;
    if (own === undefined) tweak[w.code] = family;
    for (const id of PROJECTILE_MODELS.get(w.code) ?? []) {
      const m = modelIndex.get(id);
      if (m === undefined) continue;
      projectile[w.code] = m;
      break;
    }
  }
  return { model, tweak, projectile };
}

/**
 * A arma mira por luneta: no ADS completo o viewmodel some e a HUD desenha a moldura. A partir de 3x de zoom (a sniper,
 * as raras e a de tinta dela) e, M10 (revisão), o DMR (2,5x): mirar pela arma deixava a lente de trás tapando o centro.
 * M14: e toda arma de categoria sniper (a Kettle, 2,5x).
 * A besta e o resto miram pela arma (a mira passa por cima da alça ou da mira de ponto).
 */
export function hasScope(def: WeaponDef): boolean {
  return def.adsZoom >= 3 || def.category === 'sniper' || def.code === WEAPON_CODE.dmr;
}

/** Quanto dura a recarga na tela (s): a do cartucho ou a do pente; com a Speedy do Bobo Zombies, a metade, como na sim. */
export function reloadSeconds(def: WeaponDef | null, speedy: boolean): number {
  const s = def === null ? 2 : def.reloadPerRoundS > 0 ? def.reloadPerRoundS : def.reloadS;
  return speedy ? s * ZOMBIE_PERKS.speedyReloadMul : s;
}

/**
 * Como o projétil se move na tela: o foguete aponta, gira no eixo e deixa rastro; o virote só aponta; o bumerangue gira
 * deitado; o resto rola.
 */
export const PROJECTILE_LOOK = { tumble: 0, rocket: 1, bolt: 2, spin: 3 } as const;

export function projectileLook(code: number): number {
  // As de modo (o Desmontador, o cuspe) são cópias do lança-foguetes na tabela, mas rolam.
  const def = weaponSlotOf(code) < 0 ? null : weaponDef(code);
  if (def?.fire === WEAPON_FIRE.bolt) return PROJECTILE_LOOK.bolt;
  if (def?.returns === true) return PROJECTILE_LOOK.spin;
  return def?.category === 'explosive' ? PROJECTILE_LOOK.rocket : PROJECTILE_LOOK.tumble;
}
