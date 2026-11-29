import { describe, expect, it } from 'vitest';
import { layoutTree } from '../layout.ts';
import type { StringKey } from '../strings.pt-BR.ts';
import { syntheticFontPack } from '../test-fixtures.ts';
import { MIN_TEXT } from '../tokens.ts';
import { buildTabbed, tabbedUserScale } from './tabbed.ts';

/** R37: a fileira de abas cabe na tela no Tamanho da interface que ela aguenta (os Ajustes no ×1,3). */

const fonts = syntheticFontPack().fonts;
// As 7 abas dos Ajustes (os rótulos da tabela do menu).
const SEVEN: readonly StringKey[] = [
  'settings.tab.controls',
  'settings.tab.buttons',
  'settings.tab.video',
  'settings.tab.audio',
  'settings.tab.access',
  'settings.tab.data',
  'settings.tab.about',
];

function tabsRight(tabs: readonly StringKey[], w: number, h: number, s: number, minTextPx: number): [number, number] {
  const tree = buildTabbed({
    titleKey: 'menu.settings',
    tabs,
    tab: 0,
    rows: [{ kind: 'option', id: 'a', labelKey: 'menu.settings', value: 'x' }],
    summary: '',
    note: '',
    buttons: [{ id: 'back', labelKey: 'menu.back', variant: 'secondary' }],
  });
  const l = layoutTree(tree, { x: 0, y: 0, w, h }, s, { fonts, minTextPx });
  const r = l.rects.get(l.byId.get('tabs')!)!;
  return [r.x + r.w, l.content.x + l.content.w];
}

describe('R37: as abas no Tamanho da interface', () => {
  it('no ×1 nada muda; no ×1,3, o maior tamanho em que as 7 abas cabem (nunca abaixo de 1)', () => {
    for (const [w, h, min] of [
      [1280, 720, 0],
      [1920, 1080, 0],
      [844, 390, MIN_TEXT.phone],
    ] as const) {
      const options = { fonts, minTextPx: min };
      expect(tabbedUserScale(SEVEN, w, h, 1, options), `${w}×${h}`).toBe(1);
      const s = tabbedUserScale(SEVEN, w, h, 1.3, options);
      expect(s).toBeGreaterThanOrEqual(1);
      expect(s).toBeLessThanOrEqual(1.3);
      const [right, limit] = tabsRight(SEVEN, w, h, s, min);
      if (s > 1) expect(right, `${w}×${h} no ×${s}`).toBeLessThanOrEqual(limit + 0.5);
      // Um passo acima já não cabe (é o maior).
      if (s < 1.3) expect(tabsRight(SEVEN, w, h, s + 0.05, min)[0]).toBeGreaterThan(limit + 0.5);
    }
    // Com poucas abas, o pedido fica.
    expect(tabbedUserScale(SEVEN.slice(0, 2), 1280, 720, 1.3, { fonts })).toBe(1.3);
    // Os botões do canto também contam (a Personalizada: o Voltar saía pela esquerda no ×1,3).
    const buttons: readonly StringKey[] = ['menu.back', 'menu.settings', 'menu.settings', 'menu.back'];
    const withButtons = tabbedUserScale(SEVEN.slice(0, 2), 640, 360, 1.3, { fonts, minTextPx: 13 }, buttons);
    expect(withButtons).toBeLessThanOrEqual(
      tabbedUserScale(SEVEN.slice(0, 2), 640, 360, 1.3, { fonts, minTextPx: 13 }),
    );
    // Abaixo de 1, o pedido fica (o piso do texto é de quem chama).
    expect(tabbedUserScale(SEVEN, 1280, 720, 0.9, { fonts })).toBe(0.9);
  });
});
