/**
 * M14 (E): as classes do arsenal, o 1º passo de escolher uma arma (classe → arma). Cada classe é de UM slot e tem no
 * máximo 4 armas (a coluna do seletor), na ordem de mostrar; são 8, as que cabem no anel. Só dados, pelo id de conteúdo:
 * usam o seletor da tela da morte, o Treino, as Ferramentas do Dono e o Arsenal (a partida) e a página das armas
 * permitidas (os editores do menu).
 */
export const WEAPON_CLASSES = [
  'rifles',
  'smgs',
  'shotguns',
  'precision',
  'heavy',
  'explosives',
  'pistols',
  'melee',
] as const;
export type WeaponClass = (typeof WEAPON_CLASSES)[number];

export const CLASS_WEAPONS: Readonly<Record<WeaponClass, readonly string[]>> = {
  rifles: ['rifle', 'rifle.burst', 'rifle.heavy', 'rifle.ricochet'],
  smgs: ['smg', 'smg.rapid', 'smg.drum', 'smg.beam'],
  shotguns: ['shotgun', 'shotgun.double', 'shotgun.auto', 'shotgun.air'],
  precision: ['rifle.dmr', 'sniper', 'sniper.charge', 'sniper.crossbow'],
  heavy: ['lmg', 'lmg.minigun'],
  explosives: ['rocket', 'rocket.mini', 'rocket.grenade-launcher', 'rocket.sticky'],
  pistols: ['pistol', 'pistol.auto', 'pistol.revolver', 'pistol.pocket'],
  melee: ['knife', 'knife.hammer', 'knife.boomerang'],
};

/** Quantas armas cabem numa classe (as linhas da coluna do seletor). */
export const CLASS_WEAPONS_MAX = 4;

/** O slot de cada classe (`WEAPON_SLOT`: 0 primária, 1 secundária, 2 corpo a corpo). */
export function classSlot(c: WeaponClass): number {
  return c === 'pistols' ? 1 : c === 'melee' ? 2 : 0;
}

/** A classe de uma arma, ou `null` (a granada e o que não se escolhe). */
export function classOf(id: string): WeaponClass | null {
  return WEAPON_CLASSES.find((c) => CLASS_WEAPONS[c].includes(id)) ?? null;
}

/** A granada: não é de classe nenhuma (não se escolhe na partida), mas a receita a libera ou proíbe. */
export const GRENADE_ID = 'grenade';

/** As 16 armas do M14 (o "Só as novas" da Personalizada e a marca "NOVA" do seletor). */
export const NEW_WEAPONS: readonly string[] = [
  'rifle.burst',
  'rifle.heavy',
  'rifle.ricochet',
  'smg.rapid',
  'smg.drum',
  'smg.beam',
  'shotgun.double',
  'shotgun.air',
  'sniper.charge',
  'lmg.minigun',
  'rocket.mini',
  'rocket.sticky',
  'pistol.auto',
  'pistol.pocket',
  'knife.hammer',
  'knife.boomerang',
];
