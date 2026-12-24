import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRawInputState, type MenuAction, type MenuInput } from '@boboforces/input';
import {
  createDrawList,
  MIN_TEXT,
  MIN_TOUCH_TARGET,
  parseFontPack,
  uiScale,
  WEAPON_GRID_ACTION,
  type LayoutResult,
} from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { ALL_WEAPONS, ALLOWED_CHOICES, allowedText, stepAllowed, weaponList, weaponSet } from './allowed-weapons.ts';
import type { UiFrame } from './menu.ts';
import { nameGap } from './test-layout.ts';
import { CLASS_WEAPONS, NEW_WEAPONS, WEAPON_CLASSES } from './weapon-classes.ts';
import { createWeaponsPage, WEAPONS_PAGE_ACTION } from './weapons-page.ts';

/** M14 (E): a página das armas permitidas (a conta da lista e o desenho em toda tela). */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const FONTS = parseFontPack(
  JSON.parse(readFileSync(join(ROOT, 'assets-src', RUNTIME.files['fonts/ui-fonts.json']!), 'utf8')),
).fonts;

const TARGETS = [
  { name: 'web 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.phone, minTarget: 0, user: 1 },
  { name: 'web 640×360', w: 640, h: 360, minTextPx: MIN_TEXT.phone, minTarget: 0, user: 1 },
  { name: 'interface ×1,3', w: 1280, h: 720, minTextPx: MIN_TEXT.phone, minTarget: 0, user: 1.3 },
  { name: 'celular 667×375', w: 1334, h: 750, minTextPx: MIN_TEXT.phone * 2, minTarget: MIN_TOUCH_TARGET * 2, user: 1 },
  { name: 'celular 844×390', w: 1688, h: 780, minTextPx: MIN_TEXT.phone * 2, minTarget: MIN_TOUCH_TARGET * 2, user: 1 },
  { name: 'Switch', w: 1280, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0, user: 1 },
] as const;

const frameOf = (tg: (typeof TARGETS)[number]): UiFrame => ({
  width: tg.w,
  height: tg.h,
  scale: uiScale(tg.w, tg.h, tg.user),
  userScale: tg.user,
  options: { fonts: FONTS, minTextPx: tg.minTextPx, minTarget: tg.minTarget },
  revision: 1,
});

function input(...on: MenuAction[]): MenuInput {
  return { pressed: (a: MenuAction) => on.includes(a), lastDevice: null, lastGamepad: -1 } as unknown as MenuInput;
}

/** Nada fora da tela, nada por cima, e o nome não encosta no valor. */
function check(layout: LayoutResult, at: string, minTarget: number): void {
  const c = layout.content;
  const drawn: { id: string; x: number; y: number; w: number; h: number }[] = [];
  for (const node of layout.order) {
    if (node.kind !== 'button') continue;
    const r = layout.rects.get(node)!;
    const text = layout.texts.get(node)!;
    const where = `${at}: ${node.id}`;
    const value = layout.values.get(node);
    expect(nameGap(layout, node), `${where} "${text.text}"`).toBeGreaterThan(value ? 6 * layout.scale : 0);
    if (value) expect(value.text, where).not.toContain('…');
    expect(r.h, where).toBeGreaterThanOrEqual(minTarget);
    // As classes rolam: a janela da coluna é que cabe.
    if (node.id?.startsWith(WEAPON_GRID_ACTION.class) === true) continue;
    drawn.push({ id: node.id ?? '', ...r });
    expect(r.x, where).toBeGreaterThanOrEqual(c.x - 0.5);
    expect(r.x + r.w, where).toBeLessThanOrEqual(c.x + c.w + 0.5);
    expect(r.y + r.h, where).toBeLessThanOrEqual(c.y + c.h + 0.5);
  }
  for (const a of drawn) {
    for (const b of drawn) {
      if (a === b) continue;
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      expect(apart, `${at}: ${a.id} × ${b.id}`).toBe(true);
    }
  }
}

describe('M14 (E): a lista das armas permitidas', () => {
  it('as 30 com a granada; todas viram a lista vazia; as prontas andam nos dois sentidos', () => {
    expect(new Set(ALL_WEAPONS).size).toBe(30);
    expect(weaponList(new Set(ALL_WEAPONS))).toEqual([]);
    expect(weaponSet([]).size).toBe(30);
    expect(stepAllowed([], 1)).toEqual(NEW_WEAPONS);
    expect(stepAllowed([], -1)).toEqual(['knife']);
    let list: readonly string[] = [];
    for (let i = 0; i < ALLOWED_CHOICES.length; i++) list = stepAllowed(list, 1);
    expect(list).toEqual([]);
    // Montada à mão: volta para "Todas" ou vai para a última.
    expect(stepAllowed(['rifle', 'smg'], 1)).toEqual([]);
    expect(stepAllowed(['rifle', 'smg'], -1)).toEqual(['knife']);
    expect([[], NEW_WEAPONS, ['rifle'], ['rifle.ricochet'], ['rifle', 'smg']].map(allowedText)).toEqual([
      'Todas',
      'Só as novas',
      'Só fuzil',
      'Só Pinball',
      '2 de 30',
    ]);
  });
});

describe('M14 (E): a página das armas', () => {
  const T = WEAPON_GRID_ACTION.tool;
  const A = WEAPONS_PAGE_ACTION;

  it('liga e desliga uma arma, a classe toda e as listas prontas; sem arma de mão, fica a lista de antes', () => {
    const p = createWeaponsPage();
    p.open([], 'weapons.page.title');
    expect(p.focus).toBe('class:rifles');
    p.act('weapon:rifle.dmr');
    expect(p.weapons).toHaveLength(29);
    expect(p.weapons).not.toContain('rifle.dmr');
    p.act('weapon:rifle.dmr');
    expect(p.weapons).toEqual([]);
    // O 1º toque numa classe fechada só abre; o 2º desliga a classe toda.
    p.act('class:smgs');
    expect(p.weapons).toEqual([]);
    p.act('class:smgs');
    expect(p.weapons).toHaveLength(30 - CLASS_WEAPONS.smgs.length);
    p.act('class:smgs');
    expect(p.weapons).toEqual([]);
    p.act(T + A.fresh);
    expect(p.weapons).toHaveLength(NEW_WEAPONS.length);
    p.act(T + A.none);
    expect([p.kept, p.weapons]).toEqual([true, []]);
    // Só a granada não é arma de mão.
    p.act('weapon:grenade');
    expect(p.kept).toBe(true);
    p.act(T + A.ready, 1);
    expect(p.kept).toBe(false);
    p.act(T + A.all);
    expect(p.weapons).toEqual([]);
    expect(p.act(A.done)).toBe(false);
  });

  it('abre na classe da lista; o voltar fecha com a lista de agora', () => {
    const p = createWeaponsPage();
    p.open(['rocket'], 'weapons.page.team');
    expect(p.focus).toBe('class:explosives');
    p.act('weapon:rocket.sticky');
    const ui = frameOf(TARGETS[0]);
    const raw = createRawInputState();
    expect(p.frame(input(), raw, ui, createDrawList(4000))).toBe(true);
    expect(p.frame(input('back'), raw, ui, createDrawList(4000))).toBe(false);
    expect(new Set(p.weapons)).toEqual(new Set(['rocket', 'rocket.sticky']));
  });

  it('cabe em toda tela, com toda classe aberta, e o D-pad vai da classe às armas e ao Pronto', () => {
    const raw = createRawInputState();
    for (const tg of TARGETS) {
      const ui = frameOf(tg);
      const list = createDrawList(6000);
      for (const cls of [...WEAPON_CLASSES, 'throwable']) {
        const p = createWeaponsPage();
        p.open([], 'weapons.page.title');
        p.act(`class:${cls}`);
        for (const w of ['on', 'off']) {
          p.frame(input(), raw, ui, list);
          p.frame(input(), raw, ui, list);
          check(p.layout!, `${tg.name} ${cls} ${w}`, tg.minTarget);
          p.act(`class:${cls}`);
        }
      }
      const p = createWeaponsPage();
      p.open([], 'weapons.page.title');
      p.frame(input(), raw, ui, list);
      const go = (a: MenuAction): string | null => {
        p.frame(input(a), raw, ui, list);
        return p.focus;
      };
      expect(go('right'), tg.name).toBe('weapon:rifle');
      expect(go('left'), tg.name).toBe('class:rifles');
      go('right');
      let last: string | null = null;
      for (let i = 0; i < 4; i++) last = go('down');
      expect(last, tg.name).toBe('done');
      expect(go('up'), tg.name).toBe('weapon:rifle.ricochet');
      for (let i = 0; i < 4; i++) last = go('up');
      expect(last, tg.name).toContain('tool:');
    }
  });
});
