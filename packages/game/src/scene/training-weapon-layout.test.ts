import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  layoutTree,
  MIN_TEXT,
  MIN_TOUCH_TARGET,
  moveFocus,
  OPTION,
  parseFontPack,
  t,
  type StringKey,
  type UiNode,
} from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { pauseScreen } from '../pause.ts';
import { TRAINING_WEAPON_CORNER, trainingPauseItems } from './mode-brief.ts';
import { trainingWeaponScreen } from './training-weapon.ts';

/**
 * M13 (Q1b, revisão): a pausa do Treino com o "Trocar arma" no canto e a página das armas, com as fontes de verdade:
 * nada fora da tela nem por cima, o nome e a legenda cabendo no botão, e o D-pad (a navegação da fase 10) chegando em
 * tudo, o canto também.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
function readRuntimeAsset(path: string): Uint8Array {
  const source = RUNTIME.files[path];
  if (!source) throw new Error(`asset desconhecido: ${path}`);
  return new Uint8Array(readFileSync(join(ROOT, 'assets-src', source)));
}
const FONTS = parseFontPack(JSON.parse(new TextDecoder().decode(readRuntimeAsset('fonts/ui-fonts.json')))).fonts;

const TARGETS = [
  { name: 'web 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.phone, minTarget: 0 },
  { name: 'celular 844×390', w: 844 * 2, h: 390 * 2, minTextPx: MIN_TEXT.phone * 2, minTarget: MIN_TOUCH_TARGET * 2 },
  { name: 'web 4:3 1024×768', w: 1024, h: 768, minTextPx: MIN_TEXT.phone, minTarget: 0 },
  { name: 'Switch 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0 },
] as const;

const NAMES = [
  'Rattler',
  'Pinpoint',
  'Buzzer',
  'Door Knocker',
  'Leafblower',
  'Peekaboo',
  'Twang',
  'Kaboomer',
  'Bloop',
  'Lawnmower',
];
const CAPTIONS = [
  'Fuzil · 30/90',
  'DMR · 10/30',
  'SMG · 30/90',
  'Escopeta · 6/18',
  'Escopeta automática · 8/24',
  'Sniper · 5/15',
  'Besta · 1/12',
  'Lança-foguetes · 1/3',
  'Lança-granadas · 6/12',
  'Metralhadora · 100/300',
];

const roots: [string, UiNode, [string, 'up' | 'down' | 'left' | 'right', string][]][] = [
  [
    'pausa do Treino',
    pauseScreen.build({
      challenge: false,
      calibrate: true,
      items: trainingPauseItems(false, false),
      corner: TRAINING_WEAPON_CORNER,
      help: t('pause.training.help.weapon' as StringKey),
    }),
    [
      ['resume', 'up', 'trainingWeapon'],
      ['trainingWeapon', 'down', 'resume'],
      ['resume', 'down', 'calibrate'],
      ['calibrate', 'down', 'trainingReset'],
    ],
  ],
  [
    'Trocar arma',
    trainingWeaponScreen.build({ names: NAMES, captions: CAPTIONS, current: 0 }),
    [
      ['weapon-0', 'right', 'weapon-1'],
      ['weapon-1', 'left', 'weapon-0'],
      ['weapon-0', 'down', 'weapon-2'],
      ['weapon-6', 'down', 'weapon-8'],
      ['weapon-8', 'down', 'back'],
      ['weapon-8', 'right', 'weapon-9'],
    ],
  ],
];

describe('a pausa do Treino e a página das armas (M13, Q1b, revisão)', () => {
  it('cabem na tela, sem nada por cima, com o texto no botão, e o D-pad chega em tudo', () => {
    for (const tg of TARGETS) {
      for (const [name, root, moves] of roots) {
        const layout = layoutTree(root, { x: 0, y: 0, w: tg.w, h: tg.h }, 1, {
          fonts: FONTS,
          minTextPx: tg.minTextPx,
          minTarget: tg.minTarget,
        });
        const c = layout.content;
        const drawn: { id: string; r: { x: number; y: number; w: number; h: number } }[] = [];
        for (const node of layout.order) {
          if (node.kind !== 'button') continue;
          const r = layout.rects.get(node)!;
          const text = layout.texts.get(node)!;
          const at = `${tg.name} ${name}: ${node.id}`;
          drawn.push({ id: node.id ?? '', r });
          expect(r.h, at).toBeGreaterThanOrEqual(tg.minTarget);
          expect(r.x, at).toBeGreaterThanOrEqual(c.x - 0.5);
          expect(r.x + r.w, at).toBeLessThanOrEqual(c.x + c.w + 0.5);
          expect(r.y, at).toBeGreaterThanOrEqual(c.y - 0.5);
          expect(r.y + r.h, at).toBeLessThanOrEqual(c.y + c.h + 0.5);
          const value = layout.values.get(node);
          const valueW = value ? (node.valueWidth ?? OPTION.valueWidth) * layout.scale : 0;
          const pad = (node.compact ? 13 : 24) * layout.scale;
          expect(text.width, `${at} "${text.text}"`).toBeLessThanOrEqual(r.w - 2 * pad - valueW + 0.5);
          // A legenda inteira (sem o "…").
          if (value) expect(value.text, at).not.toContain('…');
        }
        for (const a of drawn) {
          for (const b of drawn) {
            if (a === b) continue;
            const apart =
              a.r.x + a.r.w <= b.r.x || b.r.x + b.r.w <= a.r.x || a.r.y + a.r.h <= b.r.y || b.r.y + b.r.h <= a.r.y;
            expect(apart, `${tg.name} ${name}: ${a.id} × ${b.id}`).toBe(true);
          }
        }
        for (const [from, dir, to] of moves) {
          expect(moveFocus(layout, from, dir), `${tg.name} ${name}: ${from} ${dir}`).toBe(to);
        }
      }
    }
  });
});
