import { t, type StringKey } from '@boboforces/ui';
import { CLASS_WEAPONS, classOf, GRENADE_ID, NEW_WEAPONS, WEAPON_CLASSES } from './weapon-classes.ts';

/**
 * M14 (E): a lista das armas permitidas (a receita, o time do Sandbox, o bot do Laboratório) nos editores: as opções
 * prontas da linha (← e →) e a conta da página de classes e armas (`weapons-page.ts`). Na receita, a lista vazia é
 * "todas"; aqui, o conjunto é explícito.
 */

/** Todos os ids que a lista guarda: o arsenal e a granada, na ordem das classes. */
export const ALL_WEAPONS: readonly string[] = [...WEAPON_CLASSES.flatMap((c) => CLASS_WEAPONS[c]), GRENADE_ID];

/**
 * As opções prontas: todas, só as novas, e uma só. M2 (fase 5b): o Laboratório usa as mesmas. M10 (fases 6 e 7): as
 * armas novas, cada uma depois da parecida (o revólver depois da pistola: a secundária escolhida como ela, AK5; "só
 * revólver" troca a pistola). M14 (E): as 16 novas numa opção só (uma a uma, na página).
 */
export const ALLOWED_CHOICES: readonly (readonly string[])[] = [
  [],
  NEW_WEAPONS,
  ['rifle'],
  ['rifle.dmr'],
  ['smg'],
  ['shotgun'],
  ['shotgun.auto'],
  ['sniper'],
  ['sniper.crossbow'],
  ['rocket'],
  ['rocket.grenade-launcher'],
  ['lmg'],
  ['pistol'],
  ['pistol.revolver'],
  ['knife'],
];
const ALLOWED_KEYS: readonly StringKey[] = [
  'custom.allowed.all',
  'custom.allowed.new',
  'custom.allowed.rifle',
  'custom.allowed.dmr',
  'custom.allowed.smg',
  'custom.allowed.shotgun',
  'custom.allowed.autoShotgun',
  'custom.allowed.sniper',
  'custom.allowed.crossbow',
  'custom.allowed.rocket',
  'custom.allowed.grenadeLauncher',
  'custom.allowed.lmg',
  'custom.allowed.pistol',
  'custom.allowed.revolver',
  'custom.allowed.knife',
];

/** A opção pronta que a lista é, ou -1 (montada à mão). */
export function readyIndex(list: readonly string[]): number {
  return ALLOWED_CHOICES.findIndex((c) => c.length === list.length && c.every((id) => list.includes(id)));
}

/** O passo da linha: a opção pronta seguinte (a lista montada à mão volta para "Todas" ou vai para a última). */
export function stepAllowed(list: readonly string[], delta: number): readonly string[] {
  const n = ALLOWED_CHOICES.length;
  const at = readyIndex(list);
  const i = at < 0 ? (delta < 0 ? n - 1 : 0) : (((at + delta) % n) + n) % n;
  return ALLOWED_CHOICES[i]!;
}

/** O valor da linha: a opção pronta, a arma sozinha ("Só Pinball") ou quantas ("12 de 30"). */
export function allowedText(list: readonly string[]): string {
  const i = readyIndex(list);
  if (i >= 0) return t(ALLOWED_KEYS[i]!);
  if (list.length === 1) return t('custom.allowed.only', { name: t(`weapon.${list[0]!}` as StringKey) });
  return t('custom.allowed.count', { n: list.length, all: ALL_WEAPONS.length });
}

/** A lista da receita como conjunto (vazia = todas). */
export function weaponSet(list: readonly string[]): Set<string> {
  return new Set(list.length === 0 ? ALL_WEAPONS : list);
}

/** O conjunto como a receita guarda: na ordem das classes; com todas, a lista vazia. */
export function weaponList(on: ReadonlySet<string>): readonly string[] {
  const list = ALL_WEAPONS.filter((id) => on.has(id));
  return list.length === ALL_WEAPONS.length ? [] : list;
}

/** Tem alguma arma para pôr na mão (a granada sozinha não é)? */
export function hasHandWeapon(on: ReadonlySet<string>): boolean {
  for (const id of on) if (classOf(id) !== null) return true;
  return false;
}
