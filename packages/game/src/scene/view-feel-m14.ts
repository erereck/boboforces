// M14 (frente S): a sensação das 16 armas novas na mão, por código e não por categoria (o Popcorn e o Buzzer são os dois
// "SMG", mas um cospe pipoca e o outro não): o coice, o "FOV punch", a vibração do controle, o pente que cai, a cápsula,
// o ferrolho e o tom do foley. O `view-feel.ts` (coice, vibração, cápsula) e o `sound-feel.ts` (foley, ferrolho)
// consultam esta tabela antes da categoria. "Reduzir tremor" vale igual: o `feelFrame` corta o coice pela metade e o
// "punch" inteiro, qualquer que seja a arma.
import { WEAPON_CODE } from '@boboforces/sim';
import type { ViewKick } from './view-feel.ts';

/** A sensação de uma arma: o `ViewKick` da mão e o que o som usa. */
export interface WeaponFeel extends ViewKick {
  /** Tom do foley (troca, recarga, pente vazio, ferrolho): 1 = o do fuzil, maior = mais agudo (arma menor). */
  readonly foley: number;
  /** A arma engatilha este tempo depois do tiro (s): o `ferrolho`. Sem isto, não engatilha. */
  readonly boltS?: number;
}

const feel = (
  force: number,
  punch: boolean,
  rumble: number,
  ms: number,
  foley: number,
  extra: Partial<WeaponFeel> = {},
): WeaponFeel => ({ force, punch, rumble, ms, mag: false, casing: false, foley, ...extra });
/** Solta o pente e cospe a cápsula, como as automáticas de sempre. */
const LOADED = { mag: true, casing: true } as const;

/**
 * As forças seguem a escala do `VIEW_KICK` (pistola 1, SMG 0,5, fuzil 0,8, escopeta 2,2, sniper 3). Numa automática o
 * coice se acumula (a mola não volta entre dois tiros): força × tiros por segundo fica no nível do fuzil, menos no
 * Woodpecker (o coice é a graça dele).
 */
export const FEEL_M14: Readonly<Record<number, WeaponFeel>> = {
  // Três solavancos curtos: o soluço.
  [WEAPON_CODE.burstRifle]: feel(0.7, false, 0.22, 45, 1.04, LOADED),
  [WEAPON_CODE.heavyRifle]: feel(1.5, false, 0.4, 65, 0.9, { ...LOADED, casingSizeM: 0.032 }),
  // Cospe bolinhas de aço.
  [WEAPON_CODE.ricochetRifle]: feel(0.9, false, 0.25, 45, 1.1, { ...LOADED, casingColor: 0xc9d1dc }),
  // Cospe pipoca.
  [WEAPON_CODE.rapidSmg]: feel(0.35, false, 0.14, 35, 1.2, { ...LOADED, casingColor: 0xfff1c4, casingSizeM: 0.036 }),
  // Quase sem coice; a vibração é a da agulha.
  [WEAPON_CODE.drumSmg]: feel(0.3, false, 0.16, 35, 0.98, LOADED),
  // O jato só empurra a mão de leve.
  [WEAPON_CODE.beamSmg]: feel(0.06, false, 0.08, 60, 1.15),
  // Os dentes voam.
  [WEAPON_CODE.autoPistol]: feel(0.45, false, 0.18, 35, 1.3, { ...LOADED, casingColor: 0xf3efe2 }),
  [WEAPON_CODE.pocketShotgun]: feel(2, true, 0.45, 80, 1.25),
  // Solta farelo de torrada.
  [WEAPON_CODE.doubleShotgun]: feel(2.6, true, 0.6, 90, 0.84, {
    casing: true,
    casingColor: 0x8a5a2b,
    casingSizeM: 0.03,
  }),
  [WEAPON_CODE.airCannon]: feel(2.4, true, 0.6, 110, 0.8, { boltS: 0.42 }),
  [WEAPON_CODE.chargeSniper]: feel(2.8, true, 0.6, 90, 0.92),
  // Cospe gelo.
  [WEAPON_CODE.minigun]: feel(0.4, false, 0.22, 60, 0.78, { casing: true, casingColor: 0xcfeaf7, casingSizeM: 0.03 }),
  [WEAPON_CODE.miniRocket]: feel(1.3, false, 0.35, 60, 1.12),
  [WEAPON_CODE.stickyLauncher]: feel(1.6, false, 0.45, 75, 0.95, { boltS: 0.3 }),
  // As de corpo a corpo não têm coice (a estocada é do `feelStab`): só a vibração.
  [WEAPON_CODE.hammer]: feel(0, false, 0.5, 100, 0.75),
  [WEAPON_CODE.boomerang]: feel(0, false, 0.25, 50, 1.1),
};

/** A sensação da arma `code`, ou `undefined` nas de antes do M14 (que seguem a categoria). */
export const feelM14 = (code: number): WeaponFeel | undefined => FEEL_M14[code];
