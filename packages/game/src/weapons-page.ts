import type { MenuInput, RawInputState } from '@boboforces/input';
import { COLORS, hasString, t, WEAPON_GRID, WEAPON_GRID_ACTION, weaponGridScreen, wrapChars } from '@boboforces/ui';
import type { DrawList, LayoutResult, StringKey, WeaponGridCard, WeaponGridItem } from '@boboforces/ui';
import {
  ALL_WEAPONS,
  allowedText,
  hasHandWeapon,
  readyIndex,
  stepAllowed,
  weaponList,
  weaponSet,
} from './allowed-weapons.ts';
import { weaponLabel } from './bot-card.ts';
import { createMenuController, type UiFrame } from './menu.ts';
import { CLASS_WEAPONS, classOf, GRENADE_ID, NEW_WEAPONS, WEAPON_CLASSES } from './weapon-classes.ts';

/**
 * M14 (E): a página das armas permitidas: as classes à esquerda (quantas ligadas de quantas), as armas da classe no
 * meio (confirmar liga ou desliga) e a ficha da que tem o foco; em cima, "Todas", "Nenhuma", "Só as novas" e as opções
 * prontas. Confirmar numa classe já aberta liga ou desliga a classe toda (o 1º toque nela só abre). Serve à
 * Personalizada, ao time do Sandbox e ao bot do Laboratório: entra uma lista, sai uma lista.
 */
export const WEAPONS_PAGE_ACTION = { done: 'done', all: 'all', none: 'none', fresh: 'fresh', ready: 'ready' } as const;

/** A classe da granada na página: ela não se escolhe na partida, mas a receita a libera ou proíbe. */
const THROWABLE = 'throwable';
const PAGE_CLASSES: readonly string[] = [...WEAPON_CLASSES, THROWABLE];

const idsOf = (cls: string): readonly string[] =>
  cls === THROWABLE ? [GRENADE_ID] : (CLASS_WEAPONS[cls as keyof typeof CLASS_WEAPONS] ?? []);
const classText = (cls: string): string =>
  t((cls === THROWABLE ? 'weapon.category.throwable' : `weapon.class.${cls}`) as StringKey);

export interface WeaponsPage {
  /** Abre com a lista da receita (vazia = todas). */
  open(list: readonly string[], titleKey: StringKey): void;
  /** A lista de agora, como a receita guarda; sem nenhuma arma de mão, a da abertura. */
  readonly weapons: readonly string[];
  /** O conjunto ligado é outro (a ordem não conta, nem a lista vazia no lugar da cheia): só então a receita muda. */
  readonly changed: boolean;
  /** Saiu sem nenhuma arma ligada: ficou a lista da abertura (o aviso da tela de baixo). */
  readonly kept: boolean;
  readonly focus: string | null;
  /** O layout do último quadro (os testes). */
  readonly layout: LayoutResult | null;
  /** Uma ação da página; `false` = fechou. */
  act(action: string, delta?: number): boolean;
  /** Um quadro (entrada e desenho); `false` = fechou. */
  frame(input: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame, out: DrawList): boolean;
}

export function createWeaponsPage(): WeaponsPage {
  const menu = createMenuController();
  const A = WEAPONS_PAGE_ACTION;
  const G = WEAPON_GRID_ACTION;
  let on = new Set<string>();
  let opened: readonly string[] = [];
  let title: StringKey = 'weapons.page.title';
  let cls: string = WEAPON_CLASSES[0];
  let built: string | null = null;
  let narrow = false;

  const countOn = (ids: readonly string[]): number => ids.reduce((n, id) => n + (on.has(id) ? 1 : 0), 0);

  function card(): WeaponGridCard | null {
    if (narrow) return null;
    const f = menu.focusedId ?? '';
    if (f.startsWith(G.weapon)) {
      const id = f.slice(G.weapon.length);
      const hint = `weapon.hint.${id}`;
      return {
        name: t(`weapon.${id}` as StringKey),
        lines: [weaponLabel(id)],
        hint: hasString(hint) ? wrapChars(t(hint as StringKey), 28) : [],
      };
    }
    if (!f.startsWith(G.class)) return null;
    const ids = idsOf(cls);
    return {
      name: classText(cls),
      lines: [
        t('weapons.page.count', { n: countOn(ids), all: ids.length }),
        ...wrapChars(t('weapons.page.classHelp'), 32),
      ],
      hint: [],
    };
  }

  function rebuild(): void {
    const f = menu.focusedId;
    built = f;
    if (f?.startsWith(G.class) === true) cls = f.slice(G.class.length);
    const ids = idsOf(cls);
    const list = weaponList(on);
    const empty = !hasHandWeapon(on);
    const ready = readyIndex(list);
    menu.setRoot(
      weaponGridScreen({
        titleKey: title,
        note: empty ? t('weapons.page.empty') : t('weapons.page.count', { n: on.size, all: ALL_WEAPONS.length }),
        alert: empty,
        tools: [
          { id: A.all, text: { key: 'custom.allowed.all' } },
          { id: A.none, text: { key: 'weapons.page.none' } },
          { id: A.fresh, text: { key: 'custom.allowed.new' } },
          {
            id: A.ready,
            text: { key: 'weapons.page.ready' },
            value: ready >= 0 && !empty ? allowedText(list) : t('weapons.page.own'),
          },
        ],
        classes: PAGE_CLASSES.map((c): WeaponGridItem => {
          const all = idsOf(c);
          return { id: c, name: classText(c), value: `${countOn(all)}/${all.length}`, selected: c === cls };
        }),
        weapons: ids.map((id): WeaponGridItem => ({
          id,
          name: t(`weapon.${id}` as StringKey),
          value: t(on.has(id) ? 'weapons.page.on' : 'weapons.page.off'),
          // O quadradinho é 0xRRGGBB; as cores da UI trazem o alfa.
          swatch: (on.has(id) ? COLORS.acao : COLORS.linhaForte) >>> 8,
        })),
        card: card(),
        narrow,
        buttons: [{ id: A.done, labelKey: 'weapons.page.done', variant: 'primary' }],
        focus: G.class + cls,
      }),
    );
  }

  const page: WeaponsPage = {
    get weapons() {
      return hasHandWeapon(on) ? weaponList(on) : opened;
    },
    get changed() {
      const before = weaponSet(opened);
      return hasHandWeapon(on) && (on.size !== before.size || [...on].some((id) => !before.has(id)));
    },
    get kept() {
      return !hasHandWeapon(on);
    },
    get focus() {
      return menu.focusedId;
    },
    get layout() {
      return menu.layout;
    },
    open(list, titleKey) {
      opened = list;
      on = weaponSet(list);
      title = titleKey;
      // Abre na classe da 1ª arma ligada (na lista de todas, a 1ª classe).
      cls = PAGE_CLASSES.find((c) => idsOf(c).some((id) => on.has(id))) ?? PAGE_CLASSES[0]!;
      menu.focus(G.class + cls);
      rebuild();
    },
    act(action, delta = 0) {
      if (action === A.done) return false;
      menu.focus(action);
      if (action === G.tool + A.all) on = new Set(ALL_WEAPONS);
      else if (action === G.tool + A.none) on = new Set();
      else if (action === G.tool + A.fresh) on = new Set(NEW_WEAPONS);
      else if (action === G.tool + A.ready) {
        const next = stepAllowed(weaponList(on), delta === 0 ? 1 : delta);
        on = weaponSet(next);
        // A pronta de uma arma só mostra a classe dela.
        const one = next.length === 1 ? classOf(next[0]!) : null;
        if (one !== null) cls = one;
      } else if (action.startsWith(G.weapon)) {
        const id = action.slice(G.weapon.length);
        if (!on.delete(id)) on.add(id);
      } else if (action.startsWith(G.class)) {
        const c = action.slice(G.class.length);
        // O toque numa classe fechada só abre; na aberta, liga ou desliga todas dela.
        if (c === cls) {
          const ids = idsOf(c);
          const all = countOn(ids) === ids.length;
          for (const id of ids)
            if (all) on.delete(id);
            else on.add(id);
        } else cls = c;
      }
      rebuild();
      return true;
    },
    frame(input, raw, ui, out) {
      // A ficha sai quando a coluna dela não cabe (o Tamanho da interface maior).
      const tight = ui.width / Math.max(1e-6, ui.scale) < WEAPON_GRID.narrowBelow;
      if (tight !== narrow) {
        narrow = tight;
        rebuild();
      }
      const nav = menu.update(input, raw, ui);
      if (nav.back) return false;
      if (nav.activated !== null && !page.act(nav.activated, nav.delta)) return false;
      // Com o dedo na tela, a classe só abre ao soltar: o 1º toque abre, o 2º liga ou desliga todas.
      if (menu.focusedId !== built && !raw.touches.some((x) => x.active)) rebuild();
      menu.draw(out, ui);
      return true;
    },
  };
  return page;
}
