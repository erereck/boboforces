import type { HudModel } from '@boboforces/ui';

/**
 * RF (o Royale de faca, 29/11/2026): o "+N" da munição do abate na HUD. O evento `ammo` da sim (só no Royale: o abate
 * deu N balas de reserva a uma arma) acende um "+N" curto em cima da munição, que sobe e some; com a arma que ganhou
 * fora da mão (de faca, a primária), o nome dela vai junto ("+6 Rattler"). Puro e sem alocar por quadro (os nomes vêm
 * prontos da cena). "Reduzir efeitos" tira a subida (fica parado e some).
 */
export const AMMO_GAIN = {
  /** Na tela (s), sumindo nos últimos `fadeS`; outro abate da mesma arma em até `mergeS` soma no mesmo "+N". */
  showS: 1.4,
  fadeS: 0.3,
  mergeS: 0.6,
} as const;

/** O estado de uma vista: as balas, a arma (o código) e a idade (s; -1 = nada na tela). */
export interface AmmoGainFeel {
  amount: number;
  weapon: number;
  age: number;
}

export function createAmmoGain(): AmmoGainFeel {
  return { amount: 0, weapon: -1, age: -1 };
}

/** A vista passou a seguir outra entidade: esquece o "+N" da anterior. */
export function resetAmmoGain(f: AmmoGainFeel): void {
  f.amount = 0;
  f.weapon = -1;
  f.age = -1;
}

/** O abate deu `amount` balas à arma `weapon`: soma com o "+N" da mesma arma de há pouco, senão começa outro. */
export function feelAmmoGain(f: AmmoGainFeel, weapon: number, amount: number): void {
  if (amount <= 0) return;
  if (f.age >= 0 && f.age < AMMO_GAIN.mergeS && f.weapon === weapon) f.amount += amount;
  else {
    f.amount = amount;
    f.weapon = weapon;
  }
  f.age = 0;
}

/** O passo do relógio da vista (s). */
export function stepAmmoGain(f: AmmoGainFeel, dt: number): void {
  if (f.age < 0 || dt <= 0) return;
  f.age += dt;
  if (f.age >= AMMO_GAIN.showS) resetAmmoGain(f);
}

/**
 * Preenche o "+N" no modelo da vista: as balas, o alfa, a subida (0 com `reduce`) e o nome da arma quando ela não é a
 * da mão (`held`, o código da arma na mão; `names`, os nomes já resolvidos por código). Morto, nada.
 */
export function fillAmmoGainHud(
  m: HudModel,
  f: AmmoGainFeel,
  held: number,
  names: readonly string[],
  reduce: boolean,
): void {
  if (f.age < 0 || f.amount <= 0 || m.dead) {
    m.ammoGain = 0;
    m.ammoGainAlpha = 0;
    m.ammoGainRise = 0;
    m.ammoGainName = '';
    return;
  }
  const A = AMMO_GAIN;
  m.ammoGain = f.amount;
  m.ammoGainAlpha = f.age <= A.showS - A.fadeS ? 1 : Math.max(0, (A.showS - f.age) / A.fadeS);
  m.ammoGainRise = reduce ? 0 : Math.min(1, f.age / A.showS);
  m.ammoGainName = f.weapon === held ? '' : (names[f.weapon] ?? '');
}
