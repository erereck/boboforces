import { describe, expect, it } from 'vitest';
import { createDrawList, DRAW_OP, resetDrawList } from '../draw-list.ts';
import { drawnCommands, syntheticFontPack, syntheticGlyphText } from '../test-fixtures.ts';
import { MIN_TEXT, MIN_TOUCH_TARGET } from '../tokens.ts';
import {
  createHudModel,
  drawHud,
  HUD_TOUCH_SIDE,
  layoutHudScreen,
  PRIMARY_LAYOUT,
  type HudModel,
  type HudRect,
} from './hud.ts';
import { createWeaponPickerModel, hitPicker, PICKER_HIT, type WeaponPickerModel } from './weapon-picker.ts';

/** M14 (E): o desenho do seletor da tela da morte: em volta do anel e empilhado, em toda vista. */
const fonts = syntheticFontPack().fonts;
const CLASSES = ['Fuzis', 'SMGs', 'Escopetas', 'Precisão', 'Pesadas', 'Explosivos', 'Pistolas', 'Corpo a corpo'];

function picker(touchPx = 0): WeaponPickerModel {
  const p = createWeaponPickerModel();
  p.active = true;
  p.entryNames = CLASSES;
  p.entrySubs = ['Rattler', 'Buzzer', 'Door Knocker', 'Peekaboo', 'Lawnmower', 'Kaboomer', 'Pinpoint', 'Butter Knife'];
  p.entryFresh.fill(1);
  p.entry = 2;
  p.weaponNames = ['Door Knocker', 'Toaster', 'Leafblower', 'Big Sneeze'];
  p.weaponFresh.set([0, 1, 1, 1]);
  p.weapon = 1;
  p.weaponsMax = 4;
  p.name = 'Toaster';
  p.label = 'Escopeta automática · 10/40';
  p.hint = 'Cospe chumbo sem parar';
  p.barNames = ['Dano', 'Cadência', 'Alcance', 'Controle'];
  p.bars.set([0.9, 0.4, 0.3, 0.5]);
  p.slotNames = ['Principal', 'Secundária', 'Corpo a corpo'];
  p.slotWeapons.splice(0, 3, 'Toaster', 'Pinpoint', 'Squeaky Hammer');
  p.slotCount = 3;
  p.recentTitle = 'Usadas há pouco';
  p.recents.splice(0, 3, 'Toaster', 'Rattler', 'Peekaboo');
  p.recentCount = 3;
  p.recentKey = 'Q';
  p.freshTag = 'NOVA';
  p.keysHint = 'Setas ou mouse: classe · Roda: arma';
  p.touchPx = touchPx;
  return p;
}

function dead(p: WeaponPickerModel): HudModel {
  const m = createHudModel();
  m.dead = true;
  m.respawnS = 3;
  m.respawnFrac = 0.6;
  m.deathLabel = 'ABATIDO POR';
  m.deathName = 'Captain Noodle';
  m.deathWeapon = 'Rattler';
  m.deathHp = 25;
  m.primaryNames = p.entryNames;
  m.primaryCategories = p.entrySubs;
  m.primaryShort = p.entrySubs;
  m.primarySelected = p.entry;
  m.picker = p;
  return m;
}

function inside(c: { x: number; y: number; w: number; h: number }, r: HudRect, slack = 1): boolean {
  return (
    c.x >= r.x - slack &&
    c.y >= r.y - slack &&
    c.x + c.w <= r.x + r.width + slack &&
    c.y + c.h <= r.y + r.height + slack
  );
}

const SIZES = [
  { w: 640, h: 360, min: MIN_TEXT.phone },
  { w: 1280, h: 720, min: MIN_TEXT.phone },
  { w: 1280, h: 720, min: MIN_TEXT.tv },
  { w: 1920, h: 1080, min: MIN_TEXT.tv },
  { w: 1024, h: 768, min: MIN_TEXT.phone },
] as const;

describe('M14 (E): o seletor de arma desenhado', () => {
  for (const { w, h, min } of SIZES) {
    it(`${w}×${h} (texto ${min}): de 1 a 4 vistas, tudo dentro da vista, com a arma em destaque`, () => {
      for (const count of [1, 2, 3, 4]) {
        const minTextPx = count >= 3 ? Math.min(min, MIN_TEXT.switchSplit) : min;
        const screen = layoutHudScreen(count, w, h, { minTextPx });
        screen.views.forEach((view, i) => {
          const p = picker();
          const m = dead(p);
          const list = createDrawList(6000);
          resetDrawList(list, w, h);
          drawHud(list, fonts, m, view);
          const at = `${w}×${h}/${count}: vista ${i}`;
          const out = drawnCommands(list).filter((c) => !inside(c, screen.rects[i]!));
          expect(
            out.map((c) => [c.op, c.x, c.y, c.w, c.h].map(Math.round)),
            at,
          ).toEqual([]);
          // As legendas do anel e da faixa de quem matou são 0,8 do rótulo desde o M2; o que é do seletor fica no piso.
          for (const g of drawnCommands(list).filter((c) => c.op === DRAW_OP.glyph))
            expect(g.h, at).toBeGreaterThanOrEqual(minTextPx * 0.8 - 1e-6);
          expect(syntheticGlyphText(list), at).toContain('Toaster');
          expect(m.primaryHit.layout, at).not.toBe(PRIMARY_LAYOUT.none);
          expect(list.overflow, at).toBe(0);
        });
      }
    });
  }

  it('1280×720 com 1 vista: o anel das classes no meio e as colunas dos lados, sem o anel cobrir as colunas', () => {
    const p = picker();
    const m = dead(p);
    const list = createDrawList(6000);
    const view = layoutHudScreen(1, 1280, 720, { minTextPx: MIN_TEXT.phone }).views[0]!;
    drawHud(list, fonts, m, view);
    expect(m.primaryHit.layout).toBe(PRIMARY_LAYOUT.ring);
    expect(p.hit.sideTop).toBeGreaterThan(0);
    const text = syntheticGlyphText(list);
    for (const s of ['Usadas há pouco', 'NOVA', 'Cospe chumbo sem parar', 'Dano', 'Principal', 'Squeaky Hammer'])
      expect(text, s).toContain(s.replaceAll(' ', ''));
  });

  it('no anel, nenhuma plaquinha encosta em outra nem na contagem, em nenhuma vista', () => {
    let rings = 0;
    for (const { w, h, min } of SIZES) {
      for (const count of [1, 2]) {
        layoutHudScreen(count, w, h, { minTextPx: min }).views.forEach((view, v) => {
          const m = dead(picker());
          drawHud(createDrawList(6000), fonts, m, view);
          if (m.primaryHit.layout !== PRIMARY_LAYOUT.ring) return;
          rings++;
          const at = `${w}×${h}/${count}: vista ${v}`;
          const r = m.primaryHit.rects;
          for (let i = 0; i < 8; i++) {
            const [x, y, rw, rh] = [r[i * 4]!, r[i * 4 + 1]!, r[i * 4 + 2]!, r[i * 4 + 3]!];
            for (let j = i + 1; j < 8; j++) {
              const [qx, qy, qw, qh] = [r[j * 4]!, r[j * 4 + 1]!, r[j * 4 + 2]!, r[j * 4 + 3]!];
              const apart = Math.max(qx - x - rw, x - qx - qw, qy - y - rh, y - qy - qh);
              expect(apart, `${at}: ${CLASSES[i]} e ${CLASSES[j]}`).toBeGreaterThanOrEqual(1);
            }
          }
        });
      }
    }
    expect(rings).toBeGreaterThanOrEqual(4);
  });

  it('no toque: todo alvo com 44 px, dentro do espaço livre dos botões, sem um tocar no outro', () => {
    for (const [w, h, k] of [
      [667, 375, 1],
      [844, 390, 1],
      [1334, 750, 2],
    ] as const) {
      for (const side of [HUD_TOUCH_SIDE.rightHanded, HUD_TOUCH_SIDE.leftHanded]) {
        const touchPx = MIN_TOUCH_TARGET * k;
        const p = picker(touchPx);
        const m = dead(p);
        m.touchSide = side;
        m.touchReserve = 150 * k;
        const list = createDrawList(6000);
        const view = layoutHudScreen(1, w, h, { minTextPx: MIN_TEXT.phone * k }).views[0]!;
        drawHud(list, fonts, m, view);
        const at = `${w}×${h} ${side}`;
        // As 8 classes e as 4 armas são tocáveis.
        expect(p.hit.count, at).toBe(12);
        const rects = Array.from({ length: p.hit.count }, (_, i) => ({
          x: p.hit.rects[i * 4]!,
          y: p.hit.rects[i * 4 + 1]!,
          w: p.hit.rects[i * 4 + 2]!,
          h: p.hit.rects[i * 4 + 3]!,
        }));
        const x0 = side === HUD_TOUCH_SIDE.leftHanded ? 150 * k : 0;
        const x1 = side === HUD_TOUCH_SIDE.rightHanded ? w - 150 * k : w;
        rects.forEach((r, i) => {
          expect(r.h, `${at} ${i}`).toBeGreaterThanOrEqual(touchPx - 1);
          expect(r.w, `${at} ${i}`).toBeGreaterThanOrEqual(touchPx - 1);
          expect(inside(r, { x: x0, y: 0, width: x1 - x0, height: h }), `${at} ${i}`).toBe(true);
          for (const q of rects.slice(i + 1))
            expect(r.x + r.w <= q.x || q.x + q.w <= r.x || r.y + r.h <= q.y || q.y + q.h <= r.y, at).toBe(true);
          // O meio do alvo acerta ele mesmo.
          expect(hitPicker(p.hit, r.x + r.w / 2, r.y + r.h / 2), `${at} ${i}`).toBe(
            (p.hit.kind[i]! << 4) | p.hit.index[i]!,
          );
        });
        expect(p.hit.kind.slice(0, 12).filter((x) => x === PICKER_HIT.weapon)).toHaveLength(4);
        expect(hitPicker(p.hit, -100, -100)).toBe(PICKER_HIT.none);
      }
    }
  });
});
