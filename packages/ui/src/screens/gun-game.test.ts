import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDrawList, DRAW_OP, resetDrawList, type DrawList } from '../draw-list.ts';
import { parseFontPack } from '../font.ts';
import { drawnCommands } from '../test-fixtures.ts';
import { COLORS, MIN_TEXT } from '../tokens.ts';
import { LADDER_GOLD } from './crown.ts';
import { createLadderHudModel, drawLadderHud, ladderHudTop, type LadderHudModel } from './gun-game.ts';
import {
  createHudModel,
  createHudSharedModel,
  drawHud,
  drawHudShared,
  HUD_METRICS,
  HUD_TOUCH_SIDE,
  layoutHudScreen,
} from './hud.ts';
import {
  ageKillFeed,
  createKillFeedModel,
  createOverlayPlace,
  drawKillFeed,
  drawMatchCountdown,
  placeOverlay,
  pushKillFeed,
} from './match-hud.ts';

// O atlas em uso (como no `fonts-in-use.test.ts`): a sintética é larga demais para medir se o aviso cabe.
const ASSETS = join(resolve(import.meta.dirname, '..', '..', '..', '..'), 'assets-src');
const RUNTIME = JSON.parse(readFileSync(join(ASSETS, 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const fonts = parseFontPack(
  JSON.parse(readFileSync(join(ASSETS, RUNTIME.files['fonts/ui-fonts.json'] as string), 'utf8')),
).fonts;
const SIZES = [
  { width: 640, height: 360, single: MIN_TEXT.switchSplit },
  { width: 844, height: 390, single: MIN_TEXT.phone },
  { width: 1280, height: 720, single: MIN_TEXT.tv },
] as const;

function model(count: number, level: number): LadderHudModel {
  const m = createLadderHudModel();
  m.count = count;
  m.level = level;
  m.leader = Math.min(count - 1, level + 2);
  m.rival = Math.max(0, level - 1);
  m.name = 'SQUEAKY HAMMER';
  m.next = level === count - 1 ? '' : 'PARTY POPPER';
  return m;
}

/** O aviso mais comprido: a arma de nome longo, o empurrãozinho junto com a facada. */
function withCard(m: LadderHudModel, alpha = 1): LadderHudModel {
  m.cardTitle = 'NÍVEL 12 · SQUEAKY HAMMER';
  m.cardTag = '+2 · ROUBOU UM NÍVEL DE JORGE THE IMMORTAL';
  m.cardNext = 'PARTY POPPER';
  m.cardAlpha = alpha;
  m.beat = 0;
  return m;
}

describe('M14 (T): a tira do Gun Game', () => {
  it('cabe na vista e o texto cabe na plaquinha: 7, 15 e 29 degraus, 1 a 4 vistas, com e sem o aviso', () => {
    const list: DrawList = createDrawList();
    for (const size of SIZES) {
      for (const views of [1, 2, 3, 4]) {
        const minTextPx = views >= 3 ? MIN_TEXT.switchSplit : size.single;
        const screen = layoutHudScreen(views, size.width, size.height, { minTextPx, vertical: false });
        for (const count of [7, 15, 29]) {
          for (const card of [false, true]) {
            const view = screen.views[views - 1]!;
            const tag = `${size.width}×${size.height} ${views}v ${count} ${card ? 'aviso' : 'tira'}`;
            const m = model(count, Math.floor(count / 2));
            if (card) withCard(m);
            resetDrawList(list, size.width, size.height);
            const top = views === 1 ? 40 * view.scale : ladderHudTop(fonts, view);
            drawLadderHud(list, fonts, m, view, top);
            expect(m.left, tag).toBeGreaterThanOrEqual(view.x - 0.5);
            expect(m.right, tag).toBeLessThanOrEqual(view.x + view.width + 0.5);
            // Nunca na mira: acima do meio da vista ou (dividida, presa ao canto) à esquerda dele.
            const clear = m.bottom < view.y + view.height * 0.48 || m.right < view.x + view.width * 0.48;
            expect(clear, `${tag} pé ${m.bottom} direita ${m.right}`).toBe(true);
            // Com 1 vista, para perto do kill feed (o canto direito).
            if (views === 1) expect(m.right, tag).toBeLessThan(view.x + view.width * 0.74);
            for (const c of drawnCommands(list)) {
              expect(c.x, tag).toBeGreaterThanOrEqual(m.left - 1);
              expect(c.x + c.w, tag).toBeLessThanOrEqual(m.right + 1);
              expect(c.y + c.h, tag).toBeLessThanOrEqual(m.bottom + 1);
            }
            // A arma que gira só com lugar: dentro da vista e fora da plaquinha.
            if (m.itemSize > 0) {
              expect(card, tag).toBe(true);
              const l = view.x + m.itemX - m.itemSize / 2;
              const r = l + m.itemSize;
              expect(l, tag).toBeGreaterThanOrEqual(view.x);
              expect(r, tag).toBeLessThanOrEqual(view.x + view.width);
              expect(r <= m.left || l >= m.right, tag).toBe(true);
            }
          }
        }
      }
    }
  });

  it('o kill feed não passa por cima da tira nem do aviso (1 vista, vivo e morto; 2 vistas)', () => {
    const names = ['Captain Noodle', 'Sergeant Pickles', 'Corporal Dumpling', 'Private Nugget', 'Cadet Waffle', 'Você'];
    const guns = ['Leafblower', 'Sewing Machine', 'Squeaky Hammer', 'Hand Cannon'];
    const list = createDrawList();
    for (const [w, h] of [
      [640, 360],
      [667, 375],
      [844, 390],
      [1280, 720],
      [1920, 1080],
    ] as const) {
      for (const min of [13, 16, 22]) {
        // (22 é o piso da TV: 720p para cima)
        if (min === 22 && h < 720) continue;
        for (const mode of ['vivo', 'morto', '2P'] as const) {
          const lay = layoutHudScreen(mode === '2P' ? 2 : 1, w, h, { minTextPx: min, vertical: false });
          const view = lay.views[0]!;
          const shared = createHudSharedModel();
          shared.timeLeftS = 212;
          const plate = new Float32Array(5);
          resetDrawList(list, w, h);
          drawHudShared(list, fonts, shared, lay.shared, plate);
          const gap = HUD_METRICS.gap * view.scale;
          const top =
            mode === '2P' ? ladderHudTop(fonts, view) : mode === 'morto' ? h * 0.58 : plate[1]! + plate[3]! + gap;
          for (const lines of [1, 3, 5]) {
            for (const card of [false, true]) {
              const m = model(29, 12);
              if (card) withCard(m);
              resetDrawList(list, w, h);
              drawLadderHud(list, fonts, m, view, top);
              const feed = createKillFeedModel();
              for (let i = 0; i < lines; i++) {
                pushKillFeed(
                  feed,
                  names[i]!,
                  COLORS.texto,
                  names[(i + 2) % 6]!,
                  guns[i % 4]!,
                  COLORS.texto,
                  false,
                  false,
                );
              }
              ageKillFeed(feed, 1);
              const strip = mode === '2P' ? null : { right: m.clear, top, foot: m.bottom + gap };
              const p = placeOverlay(createOverlayPlace(), fonts, feed, lay, plate, 0, w, h, min, 0, 0, strip);
              resetDrawList(list, w, h);
              drawKillFeed(list, fonts, feed, p.feedX, p.feedTop, p.feedScale, min, p.feedLines, p.feedMaxW, true);
              const tag = `${w}×${h} mín ${min} ${mode} ${lines} linhas ${card ? 'aviso' : 'tira'}`;
              expect(list.count, tag).toBeGreaterThan(0);
              for (const c of drawnCommands(list)) {
                const over = c.x < m.right && c.x + c.w > m.left && c.y < m.bottom && c.y + c.h > top;
                expect(over, `${tag}: ${c.x},${c.y} sobre ${m.right},${m.bottom}`).toBe(false);
              }
            }
          }
        }
      }
    }
  });

  it('morto, o aviso da queda fica embaixo da contagem de renascer, dentro da vista e longe dos botões', () => {
    const list = createDrawList(4096);
    for (const [w, h, min, reserve, views] of [
      [640, 360, 16, 0, 1],
      [1280, 720, 22, 0, 1],
      [640, 360, 13, 300, 1],
      [667, 375, 13, 310, 1],
      [844, 390, 13, 348, 1],
      [640, 360, 16, 0, 2],
      [1280, 720, 16, 0, 2],
      [640, 360, 16, 0, 4],
      [1280, 720, 16, 0, 4],
    ] as const) {
      for (const side of [HUD_TOUCH_SIDE.rightHanded, HUD_TOUCH_SIDE.leftHanded]) {
        const tag = `${w}×${h} mín ${min} ${views}v toque ${reserve > 0 ? side : 'não'}`;
        const view = layoutHudScreen(views, w, h, { minTextPx: min, vertical: false }).views[views - 1]!;
        const hud = createHudModel();
        Object.assign(hud, { dead: true, respawnS: 2.4, deathName: 'Sergeant Pickles', deathWeapon: 'Butter Knife' });
        Object.assign(hud, { touchSide: reserve > 0 ? side : HUD_TOUCH_SIDE.none, touchReserve: reserve });
        resetDrawList(list, w, h);
        drawHud(list, fonts, hud, view);
        // (as plaquinhas e os textos do meio; o véu cobre a vista)
        const others = drawnCommands(list).filter((c) => c.w < view.width * 0.9);
        const { countX, countFoot } = hud.primaryHit;
        const m = model(15, 11);
        Object.assign(m, { cardTitle: 'CAIU PARA O NÍVEL 12', cardTag: 'FACADA DE SERGEANT PICKLES', cardAlpha: 1 });
        resetDrawList(list, w, h);
        drawLadderHud(list, fonts, m, view, countFoot + HUD_METRICS.gap * view.scale, countX);
        expect(m.bottom, tag).toBeLessThanOrEqual(view.y + view.height);
        const x0 = view.x + (side === HUD_TOUCH_SIDE.leftHanded ? reserve : 0);
        expect(m.left, tag).toBeGreaterThanOrEqual(x0);
        expect(m.right, tag).toBeLessThanOrEqual(x0 + view.width - reserve);
        const top = countFoot + 1;
        const over = others.filter((c) => c.x < m.right && c.x + c.w > m.left && c.y < m.bottom && c.y + c.h > top);
        expect(over, tag).toEqual([]);
      }
    }
  });

  it('na contagem a tira fica no alto, por cima da plaquinha do número, sem cobrir a mira', () => {
    const list = createDrawList();
    for (const [w, h, min] of [
      [640, 360, 16],
      [667, 375, 13],
      [844, 390, 13],
      [1280, 720, 22],
      [1920, 1080, 13],
    ] as const) {
      const view = layoutHudScreen(1, w, h, { minTextPx: min, vertical: false }).views[0]!;
      const m = createLadderHudModel();
      Object.assign(m, { count: 29, level: 12, cardTitle: '13 · SQUEAKY HAMMER', cardAlpha: 1, steady: true });
      resetDrawList(list, w, h);
      drawLadderHud(list, fonts, m, view, HUD_METRICS.marginY * view.scale);
      resetDrawList(list, w, h);
      drawMatchCountdown(list, fonts, 2.6, 'Hoje: 7 × Normal Bob', w, h, min, '', true, undefined, 'Suba a escada.');
      const box = drawnCommands(list)[0]!;
      expect(m.bottom, `${w}×${h}`).toBeLessThanOrEqual(box.y);
      expect(box.y + box.h, `${w}×${h}`).toBeLessThan(h / 2);
    }
  });

  it('as fichas: as passadas cheias, a sua acesa e mais alta, as que faltam apagadas, a última dourada', () => {
    const view = layoutHudScreen(1, 1280, 720, { minTextPx: 22, vertical: false }).views[0]!;
    const list = createDrawList();
    const rungs = (m: LadderHudModel): { color: number; h: number }[] => {
      resetDrawList(list, 1280, 720);
      m.leader = -1;
      m.rival = -1;
      m.name = '';
      m.next = '';
      drawLadderHud(list, fonts, m, view, 40);
      // (o fundo é a primeira forma)
      const rects = drawnCommands(list).filter((c) => c.op === DRAW_OP.rect && c.color !== COLORS.hudFundo);
      return rects.map((c) => ({ color: c.color >>> 0, h: c.h }));
    };
    const strip = rungs(model(7, 3));
    expect(strip).toHaveLength(7);
    expect(new Set(strip.slice(0, 3).map((r) => r.color)).size).toBe(1);
    expect(strip[3]!.color).toBe(COLORS.acao >>> 0);
    expect(strip[3]!.h).toBeGreaterThan(strip[2]!.h);
    expect(new Set([strip[2]!.color, strip[3]!.color, strip[4]!.color]).size).toBe(3);
    expect(strip[6]!.color).not.toBe(strip[5]!.color);
    expect(rungs(model(7, 6))[6]!.color).toBe(LADDER_GOLD >>> 0);
    // Com vários abates por nível, a ficha enche de baixo para cima.
    const half = model(7, 3);
    half.part = 0.5;
    const partial = rungs(half);
    expect(partial).toHaveLength(8);
    expect(partial[4]!.h).toBeLessThan(partial[3]!.h);
  });

  it('sem escada, nada; a plaquinha cresce com o aviso e volta com ele', () => {
    const view = layoutHudScreen(1, 1280, 720, { minTextPx: 22, vertical: false }).views[0]!;
    const list = createDrawList();
    resetDrawList(list, 1280, 720);
    drawLadderHud(list, fonts, createLadderHudModel(), view, 40);
    expect(list.count).toBe(0);
    const bases = new Set<number>();
    const foot = (alpha: number): number => {
      const m = withCard(model(15, 4), alpha);
      drawLadderHud(list, fonts, m, view, 40);
      bases.add(m.foot);
      return m.bottom;
    };
    expect(foot(0)).toBeLessThan(foot(0.5));
    expect(foot(0.5)).toBeLessThan(foot(1));
    // O pé sem o aviso não se mexe: a tabela do Tab não pula.
    expect([...bases]).toEqual([foot(0)]);
  });
});
