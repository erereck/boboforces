import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDrawList, DRAW_OP, resetDrawList } from '../draw-list.ts';
import { moveFocus, navigateMenu } from '../focus.ts';
import { COMPOSED_CHARS, parseFontPack } from '../font.ts';
import { layoutTree, type LayoutResult } from '../layout.ts';
import { STRINGS_EXTRA_PT_BR } from '../strings-extra.pt-BR.ts';
import { drawnCommands } from '../test-fixtures.ts';
import { registerStrings, t } from '../text.ts';
import { BUTTON, BUTTON_COMPACT, MIN_TEXT, MIN_TOUCH_TARGET, OPTION, uiScale } from '../tokens.ts';
import type { Rect, UiNode } from '../tree.ts';
import { couchScreen, type CouchState } from './couch.ts';
import {
  createLoadingModel,
  drawLoadingScreen,
  loadingTipPool,
  nextLoadingTip,
  startLoadingTip,
  type LoadingModel,
} from './loading.ts';
import {
  spinTitle,
  TITLE_ACTION,
  titleFits,
  titleScreen,
  titleShowcaseKey,
  titleUserScale,
  type TitleRecent,
  type TitleState,
} from './title.ts';

/**
 * M13 (frente D): a casa (o título), o sofá, o lobby do Switch e o loading novos com o atlas REAL das fontes, em todos
 * os alvos: o texto cabe (com o piso de 13 px, que no 640×360 e no celular faz o texto de 22 virar 26 de referência), os
 * alvos de toque têm 44 px, nada se sobrepõe e o D-pad chega em tudo.
 */

registerStrings(STRINGS_EXTRA_PT_BR);

const ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const fonts = parseFontPack(
  JSON.parse(readFileSync(join(ROOT, 'assets-src', RUNTIME.files['fonts/ui-fonts.json'] as string), 'utf8')),
).fonts;

interface Target {
  readonly name: string;
  readonly w: number;
  readonly h: number;
  readonly minTextPx: number;
  readonly minTarget: number;
  /** O Tamanho da interface dos Ajustes (×0,8 a ×1,3; padrão ×1). */
  readonly user?: number;
}
const web = (name: string, w: number, h: number, pixelRatio = 1, touch = false, user = 1): Target => ({
  name,
  w,
  h,
  minTextPx: MIN_TEXT.phone * pixelRatio,
  minTarget: touch ? MIN_TOUCH_TARGET * Math.max(1, pixelRatio) : 0,
  user,
});
/** Os alvos da web (16:9 em 3 escalas, o 640×360 com e sem toque, o celular com DPR 2 e 3, o 4:3) e os do Switch. */
const WEB: readonly Target[] = [
  web('web 1280×720', 1280, 720),
  web('web 640×360', 640, 360),
  web('toque 640×360', 640, 360, 1, true),
  web('celular 844×390 (DPR 2)', 1688, 780, 2, true),
  web('celular 1334×750 (DPR 2)', 1334, 750, 2, true),
  web('web 1920×1080', 1920, 1080),
  web('web 4:3 960×720', 960, 720),
  web('web 4:3 1024×768', 1024, 768),
  // M13 (D, revisão): o Tamanho da interface nas duas pontas (×1,3 a casa fica compacta; ×0,8 sobra lugar).
  web('web 1280×720 ×1,3', 1280, 720, 1, false, 1.3),
  web('web 1920×1080 ×1,3', 1920, 1080, 1, false, 1.3),
  web('web 4:3 960×720 ×1,3', 960, 720, 1, false, 1.3),
  web('celular 844×390 (DPR 2) ×1,3', 1688, 780, 2, true, 1.3),
  web('toque 640×360 ×1,3', 640, 360, 1, true, 1.3),
  web('web 2560×1080 ×1,3', 2560, 1080, 1, false, 1.3),
  web('web 1280×720 ×0,8', 1280, 720, 1, false, 0.8),
  web('web 640×360 ×0,8', 640, 360, 1, false, 0.8),
  web('celular 844×390 (DPR 2) ×0,8', 1688, 780, 2, true, 0.8),
];
const SWITCH: readonly Target[] = [
  { name: 'Switch 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0 },
  { name: 'Switch dock 1920×1080', w: 1920, h: 1080, minTextPx: MIN_TEXT.tv, minTarget: 0 },
  { name: 'Switch 4:3 960×720', w: 960, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0 },
];

function layoutFor(root: UiNode, tg: Target): LayoutResult {
  return layoutTree(root, { x: 0, y: 0, w: tg.w, h: tg.h }, tg.user ?? 1, {
    fonts,
    minTextPx: tg.minTextPx,
    minTarget: tg.minTarget,
  });
}

function reachable(layout: LayoutResult, start: string): Set<string> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    for (const dir of ['up', 'down', 'left', 'right'] as const) {
      const next = moveFocus(layout, id, dir);
      if (next !== null && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function rectOf(layout: LayoutResult, id: string): Rect {
  const node = layout.byId.get(id);
  expect(node, id).toBeDefined();
  return layout.rects.get(node!)!;
}

/** O retângulo da tinta de um texto (a largura medida, não a da caixa). */
function inkOf(layout: LayoutResult, node: UiNode): Rect | null {
  const r = layout.rects.get(node);
  const text = layout.texts.get(node);
  if (!r || !text || node.kind !== 'text') return null;
  const pad = (node.padding ?? 0) * layout.scale;
  const inner = r.w - pad * 2;
  const align = node.textAlign ?? 'left';
  const x = r.x + pad + (align === 'center' ? (inner - text.width) / 2 : align === 'right' ? inner - text.width : 0);
  return { x, y: r.y + pad, w: text.width, h: text.height };
}

/**
 * Sem estouro: todo glifo existe na fonte em que sai; o texto de botão cabe no respiro; o texto solto cabe na área útil
 * e no card (`card:*`) e nos cartões do sofá (`seat*`) em que está; botão com o alvo mínimo e dentro da área útil.
 */
function expectFits(layout: LayoutResult, tg: Target, root: UiNode): void {
  const c = layout.content;
  for (const node of layout.order) {
    const r = layout.rects.get(node)!;
    const text = layout.texts.get(node);
    for (const resolved of [text, layout.values.get(node)]) {
      if (!resolved) continue;
      const missing = [...resolved.text.replace(/./gu, (ch) => COMPOSED_CHARS[ch] ?? ch)].filter(
        (ch) => fonts[resolved.font].glyphIndex(ch.codePointAt(0)!) < 0,
      );
      expect(missing, `${tg.name}: "${resolved.text}" na ${resolved.font}`).toEqual([]);
      expect(resolved.px, `${tg.name}: "${resolved.text}"`).toBeGreaterThanOrEqual(tg.minTextPx);
    }
    if (node.kind === 'button' && text) {
      const valueW = node.value !== undefined ? (node.valueWidth ?? OPTION.valueWidth) * layout.scale : 0;
      const padX = node.compact ? BUTTON_COMPACT.padX : BUTTON.padX;
      const room = r.w - 2 * padX * layout.scale - (valueW > 0 ? valueW + 16 * layout.scale : 0);
      expect(text.width, `${tg.name}: "${text.text}"`).toBeLessThanOrEqual(room);
      const value = layout.values.get(node);
      if (value) {
        expect(value.width, `${tg.name}: valor "${value.text}"`).toBeLessThanOrEqual(
          valueW - 2 * OPTION.arrow * layout.scale,
        );
      }
      expect(Math.min(r.w, r.h), `${tg.name}: ${node.id ?? ''}`).toBeGreaterThanOrEqual(tg.minTarget);
      const where = `${tg.name}: ${node.id ?? ''}`;
      expect(r.x, where).toBeGreaterThanOrEqual(c.x - 1);
      expect(r.x + r.w, where).toBeLessThanOrEqual(c.x + c.w + 1);
      expect(r.y, where).toBeGreaterThanOrEqual(c.y - 1);
      expect(r.y + r.h, where).toBeLessThanOrEqual(c.y + c.h + 1);
    }
    const ink = inkOf(layout, node);
    if (ink) {
      const where = `${tg.name}: "${text!.text}"`;
      expect(ink.x, where).toBeGreaterThanOrEqual(c.x - 0.5);
      expect(ink.x + ink.w, where).toBeLessThanOrEqual(c.x + c.w + 0.5);
      expect(ink.y, where).toBeGreaterThanOrEqual(c.y - 0.5);
      expect(ink.y + ink.h, where).toBeLessThanOrEqual(c.y + c.h + 1);
    }
  }
  // Os textos de cada card e de cada cartão ficam dentro dele.
  const walk = (node: UiNode, box: { id: string; rect: Rect } | null): void => {
    const own =
      node.kind === 'box' && node.id !== undefined && (node.id.startsWith('card:') || /^seat\d$/.test(node.id))
        ? { id: node.id, rect: layout.rects.get(node)! }
        : box;
    if (own !== null && node.kind === 'text') {
      const ink = inkOf(layout, node);
      if (ink) {
        const pad = 0.5;
        const where = `${tg.name}: "${layout.texts.get(node)!.text}" no ${own.id}`;
        expect(ink.x, where).toBeGreaterThanOrEqual(own.rect.x - pad);
        expect(ink.x + ink.w, where).toBeLessThanOrEqual(own.rect.x + own.rect.w + pad);
        expect(ink.y + ink.h, where).toBeLessThanOrEqual(own.rect.y + own.rect.h + 1);
      }
    }
    for (const child of 'children' in node ? (node.children ?? []) : []) walk(child, own);
  };
  walk(root, null);
}

/** As piores partidas: o nome mais largo, a frase mais longa e os chips mais compridos. */
const RECENT: readonly TitleRecent[] = [
  {
    sprite: 'mode:warfare.ffa',
    name: 'Todos contra todos',
    category: 'classics',
    pitch: 'Ondas de zumbis. Caiu? O colega levanta.',
    chips: ['Estação Lunar', '10 bobos', '10 min ou 25 abates'],
    summary: 'Todos contra todos · Pela vibe · 10 bobos · Estação Lunar · Armas no mapa',
  },
  {
    sprite: 'mode:zombiesFortress',
    name: 'Zombies Relâmpago',
    category: 'survival',
    pitch: 'Zumbis contra o gerador.',
    chips: ['Base Abandonada', 'Sem fim'],
    summary: 'Zombies · 10 ondas · Base Abandonada',
  },
  {
    sprite: 'mode:training',
    name: 'Fortaleza: Fazenda',
    category: 'create',
    pitch: '',
    chips: ['Ringue', '1 jogador'],
    summary: 'Training · Ringue',
  },
  {
    sprite: 'mode:infection',
    // M13 (D, revisão): o nome longo (um preset recebido aceita 40) é cortado pela largura, no layout.
    name: 'Uma partida com um nome comprido demais',
    category: 'party',
    pitch: 'Quem morre vira infectado.',
    chips: ['Arquipélago', '48 bobos', '10 min ou 30 abates'],
    summary: 'Infection · 8 bobos · Construto',
  },
  {
    sprite: 'mode:warfare.tdm',
    // As letras mais largas do atlas.
    name: 'WWWWWWWWWWWWWWWWWW',
    category: 'classics',
    pitch: 'Dois times; vence quem abater mais.',
    // Os chips mais compridos que a receita monta (o mapa, 12 contra 12 e o tempo com a meta mais alta).
    chips: ['Base Abandonada', '12 contra 12', '10 min ou 75 abates'],
    summary: 'Todos contra todos · Pela vibe · 10 bobos · Estação Lunar · Diretor ligado · Armas no mapa',
  },
];

/** O alvo com o Tamanho da interface da casa (`titleUserScale`: não desce de onde o piso passaria de 26). */
function homeTarget(tg: Target): Target {
  return { ...tg, user: titleUserScale(tg.w, tg.h, tg.user ?? 1, tg.minTextPx) };
}

/** A casa como o `game` monta para o alvo: compacta quando ela não cabe inteira (`titleFits`). */
function homeFor(tg: Target, state: TitleState): TitleState {
  const ht = homeTarget(tg);
  return { ...state, compact: !titleFits(tg.w, tg.h, uiScale(tg.w, tg.h, ht.user ?? 1)) };
}

function homeState(over: Partial<TitleState> = {}): TitleState {
  return {
    version: '0.0.1',
    codename: 'Primeiro Bloco',
    recent: RECENT,
    recentIndex: 0,
    focus: 'play',
    mosaic: ['mode:warfare.tdm', 'mode:zombiesFortress', 'mode:chaos', 'mode:royale'],
    pool: ['mode:warfare.tdm', 'mode:zombies', 'mode:paintball'],
    spin: 0,
    modeCount: 17,
    modeRows: 5,
    online: true,
    ...over,
  };
}

describe('M13 (D): a casa', () => {
  const variants: [string, TitleState][] = [
    ...RECENT.map((_, i): [string, TitleState] => [`partida ${i + 1}`, homeState({ recentIndex: i })]),
    ...['couch', 'online', 'lab', 'bobo', 'surprise', 'settings'].map((focus): [string, TitleState] => [
      `foco ${focus}`,
      homeState({ focus }),
    ]),
    ['estreia', homeState({ recent: RECENT.slice(0, 1), debut: true })],
    ['sem Online', homeState({ online: false })],
    ['aviso', homeState({ note: 'Este modo só roda no PC.' })],
    ['abrindo', homeState({ opening: true })],
  ];

  it('cabe em todos os alvos da web (com o Tamanho da interface de ×0,8 a ×1,3), sem nada sob a vitrine', () => {
    for (const tg of WEB) {
      for (const [name, base] of variants) {
        const state = homeFor(tg, base);
        const root = titleScreen.build(state);
        const layout = layoutFor(root, homeTarget(tg));
        const label = `${tg.name} (${name})`;
        expectFits(layout, { ...tg, name: label }, root);
        if (state.compact !== true) {
          // A vitrine não encosta na coluna da esquerda, no canto nem na versão; a tinta de todo texto de fora dela fica
          // fora dela (o resumo longo embaixo do JOGAR), e a de dentro, dentro.
          const vit = rectOf(layout, 'vitrine');
          for (const id of ['main', 'corner']) {
            expect(overlaps(vit, rectOf(layout, id)), `${label}: ${id}`).toBe(false);
          }
          const inside = new Set<UiNode>();
          const collect = (n: UiNode): void => {
            inside.add(n);
            for (const c of 'children' in n ? (n.children ?? []) : []) collect(c);
          };
          collect(layout.byId.get('vitrine')!);
          for (const node of layout.order) {
            const ink = inkOf(layout, node);
            if (!ink) continue;
            const where = `${label}: "${layout.texts.get(node)!.text}"`;
            if (!inside.has(node)) expect(overlaps(vit, ink), `${where} sob a vitrine`).toBe(false);
            else {
              expect(ink.x, where).toBeGreaterThanOrEqual(vit.x - 0.5);
              expect(ink.x + ink.w, where).toBeLessThanOrEqual(vit.x + vit.w + 0.5);
            }
          }
          // Os chips (o fundo de cada um) também cabem na vitrine.
          const chips = rectOf(layout, 'vitrineChips');
          const lastChip = layout.byId.get('vitrineChips')!;
          const boxes = lastChip.kind === 'row' ? lastChip.children : [];
          for (const b of boxes) {
            const r = layout.rects.get(b)!;
            expect(r.x + r.w, `${label}: chip`).toBeLessThanOrEqual(vit.x + vit.w + 0.5);
          }
          expect(chips.x, label).toBeGreaterThanOrEqual(vit.x - 0.5);
        } else {
          expect(layout.byId.has('vitrine'), label).toBe(false);
        }
        const credit = inkOf(layout, layout.byId.get('credit')!)!;
        expect(overlaps(rectOf(layout, 'main'), credit), `${label}: crédito`).toBe(false);
        // O logo não passa por baixo do canto.
        expect(overlaps(rectOf(layout, 'logo'), rectOf(layout, 'corner')), `${label}: logo`).toBe(false);
        // A linha embaixo do JOGAR começa depois do contorno do foco dele (7 px de referência para fora).
        const play = rectOf(layout, 'play');
        const ring = Math.round((BUTTON.focusGap + BUTTON.focusStroke) * layout.scale);
        const line = inkOf(layout, layout.byId.get('playSummary')!)!;
        expect(line.y, `${label}: linha do JOGAR`).toBeGreaterThanOrEqual(play.y + play.h + ring);
      }
    }
  });

  it('a prévia do título do Switch (os itens da casca e o Sair no canto) cabe com o piso da TV em 16:9', () => {
    // O Switch abre no lobby: a casa com o piso da TV só aparece na prévia da web (`?titulo=switch`), em 16:9.
    const items = [{ id: 'bench-dock', labelKey: 'test.item.benchDock' } as const];
    for (const tg of SWITCH.slice(0, 2)) {
      const root = titleScreen.build(homeState({ canExit: true, extraItems: items, online: false }));
      const layout = layoutFor(root, tg);
      expectFits(layout, tg, root);
      for (const id of ['corner', 'corner2']) {
        expect(overlaps(rectOf(layout, 'logo'), rectOf(layout, id)), `${tg.name}: ${id}`).toBe(false);
        expect(overlaps(rectOf(layout, 'vitrine'), rectOf(layout, id)), `${tg.name}: ${id}`).toBe(false);
      }
      expect(overlaps(rectOf(layout, 'corner'), rectOf(layout, 'corner2')), tg.name).toBe(false);
      expect(reachable(layout, 'play').size, tg.name).toBe(layout.focusable.length);
    }
  });

  it('a casa compacta só quando não cabe: ×1,3 em 16:9 e no 4:3; ×1 e ×0,8 inteira', () => {
    const fits = (tg: Target): boolean => homeFor(tg, homeState()).compact !== true;
    const byName = (n: string): Target => WEB.find((x) => x.name === n)!;
    for (const n of ['web 1280×720', 'web 640×360', 'web 1920×1080', 'web 4:3 960×720', 'web 1280×720 ×0,8']) {
      expect(fits(byName(n)), n).toBe(true);
    }
    for (const n of ['web 1280×720 ×1,3', 'web 1920×1080 ×1,3', 'web 4:3 960×720 ×1,3', 'web 2560×1080 ×1,3']) {
      expect(fits(byName(n)), n).toBe(false);
    }
    // Abaixo de ×1, a casa não desce de onde o piso de 13 px passaria de 26 de referência (o 640×360 fica ×1).
    expect(titleUserScale(640, 360, 0.8, 13)).toBe(1);
    expect(titleUserScale(1280, 720, 0.8, 13)).toBe(0.8);
    expect(titleUserScale(1688, 780, 0.8, 26)).toBeCloseTo(26 / (26 * uiScale(1688, 780)), 6);
    expect(titleUserScale(1280, 720, 1.3, 13)).toBe(1.3);
    // A safe area também conta (o recorte do celular deitado).
    expect(titleFits(1280, 720, 1, { top: 0, right: 0, bottom: 0, left: 120 })).toBe(false);
  });

  it('com uma partida só, o JOGAR não tem setas: esquerda e direita não trocam (nem tocam a troca)', () => {
    const layout = layoutFor(titleScreen.build(homeState({ recent: RECENT.slice(0, 1) })), WEB[0]!);
    const play = layout.byId.get('play')!;
    expect(play.kind === 'button' && play.valueOnly).toBe(true);
    expect(navigateMenu(layout, 'play', 'right')).toMatchObject({ activated: null, delta: 0 });
    expect(navigateMenu(layout, 'play', 'confirm')).toMatchObject({ activated: TITLE_ACTION.play, delta: 0 });
  });

  it('o nome e o resumo longos são cortados pela largura medida (o valor entre as setas, a linha antes da vitrine)', () => {
    for (const tg of WEB) {
      const layout = layoutFor(titleScreen.build(homeFor(tg, homeState({ recentIndex: 4 }))), homeTarget(tg));
      const value = layout.values.get(layout.byId.get('play')!)!;
      expect(value.text.endsWith('…'), tg.name).toBe(true);
      expect(value.width, tg.name).toBeLessThanOrEqual((400 - 2 * OPTION.arrow) * layout.scale + 0.5);
      const line = layout.texts.get(layout.byId.get('playSummary')!)!;
      expect(line.width, tg.name).toBeLessThanOrEqual(608 * layout.scale + 0.5);
    }
  });

  it('o giro troca só as miniaturas, nos nós do layout de agora (sem refazer a árvore)', () => {
    const state = homeState({ focus: 'surprise', spin: 0 });
    const layout = layoutFor(titleScreen.build(state), WEB[0]!);
    const sprite = (id: string): string => {
      const n = layout.byId.get(id);
      return n?.kind === 'sprite' ? n.sprite : '';
    };
    const before = [sprite('window0Shot'), sprite('window1Shot'), sprite('window2Shot'), sprite('shot')];
    const rects = layout.rects.get(layout.byId.get('window0Shot')!);
    spinTitle(layout, state.pool!, 1, 'surprise');
    const after = [sprite('window0Shot'), sprite('window1Shot'), sprite('window2Shot'), sprite('shot')];
    expect(after).not.toEqual(before);
    expect(after[3]).toBe('mode:zombies');
    expect(layout.rects.get(layout.byId.get('window0Shot')!)).toBe(rects);
    // O mesmo passo dá o mesmo que montar do zero com ele.
    const fresh = layoutFor(titleScreen.build({ ...state, spin: 1 }), WEB[0]!);
    const freshSprite = (id: string): string => {
      const n = fresh.byId.get(id);
      return n?.kind === 'sprite' ? n.sprite : '';
    };
    expect(after).toEqual([
      freshSprite('window0Shot'),
      freshSprite('window1Shot'),
      freshSprite('window2Shot'),
      freshSprite('shot'),
    ]);
  });

  it('o D-pad chega em tudo a partir do JOGAR; ↑ leva ao canto e ↓ volta ao JOGAR', () => {
    for (const tg of WEB) {
      for (const online of [true, false]) {
        const layout = layoutFor(titleScreen.build(homeFor(tg, homeState({ online }))), homeTarget(tg));
        expect(reachable(layout, 'play').size, tg.name).toBe(layout.focusable.length);
        expect(moveFocus(layout, 'play', 'up'), tg.name).toBe('bobo');
        expect(moveFocus(layout, 'bobo', 'down'), tg.name).toBe('play');
        expect(moveFocus(layout, 'settings', 'down'), tg.name).toBe('play');
        expect(moveFocus(layout, 'bobo', 'right'), tg.name).toBe('settings');
        expect(moveFocus(layout, 'play', 'down'), tg.name).toBe('modes');
        expect(moveFocus(layout, 'modes', 'right'), tg.name).toBe('surprise');
        expect(moveFocus(layout, 'modes', 'down'), tg.name).toBe('couch');
        expect(moveFocus(layout, 'surprise', 'down'), tg.name).toBe('lab');
        expect(moveFocus(layout, 'surprise', 'up'), tg.name).toBe('play');
      }
    }
  });

  it('◀ ▶ no JOGAR devolvem o jogar com delta (o `game` anda); confirmar joga; o valor é o nome em caixa alta', () => {
    const layout = layoutFor(titleScreen.build(homeState({ recentIndex: 1 })), WEB[0]!);
    expect(navigateMenu(layout, 'play', 'right')).toMatchObject({ activated: TITLE_ACTION.play, delta: 1 });
    expect(navigateMenu(layout, 'play', 'left')).toMatchObject({ activated: TITLE_ACTION.play, delta: -1 });
    expect(navigateMenu(layout, 'play', 'confirm')).toMatchObject({ activated: TITLE_ACTION.play, delta: 0 });
    expect(layout.values.get(layout.byId.get('play')!)!.text).toBe('ZOMBIES RELÂMPAGO');
    expect(layout.texts.get(layout.byId.get('vitrineLabel')!)!.text).toBe('ÚLTIMAS PARTIDAS · 2/5');
    expect(layout.texts.get(layout.byId.get('playSummary')!)!.text).toBe(RECENT[1]!.summary);
  });

  it('a vitrine segue o foco: o destino, o giro do SURPREENDA-ME ou a partida do JOGAR', () => {
    const shot = (state: TitleState): string => {
      const layout = layoutFor(titleScreen.build(state), WEB[0]!);
      const node = layout.byId.get('shot');
      return node?.kind === 'sprite' ? node.sprite : '';
    };
    expect(shot(homeState({ recentIndex: 2 }))).toBe('mode:training');
    expect(shot(homeState({ focus: 'couch' }))).toBe('dest:sofa');
    expect(shot(homeState({ focus: 'online' }))).toBe('dest:online');
    expect(shot(homeState({ focus: 'lab' }))).toBe('dest:oficina');
    expect(shot(homeState({ focus: 'bobo' }))).toBe('dest:meu-bobo');
    expect(shot(homeState({ focus: 'surprise', spin: 4 }))).toBe('mode:zombies');
    expect(shot(homeState({ focus: 'settings', recentIndex: 3 }))).toBe('mode:infection');
    // A chave da entrada da vitrine: muda com o ◀ ▶ e com o destino; o giro não a muda.
    expect(titleShowcaseKey(homeState({ recentIndex: 3 }))).toBe('play:3');
    expect(titleShowcaseKey(homeState({ focus: 'modes', recentIndex: 3 }))).toBe('play:3');
    expect(titleShowcaseKey(homeState({ focus: 'surprise', spin: 1 }))).toBe(
      titleShowcaseKey(homeState({ focus: 'surprise', spin: 9 })),
    );
    expect(titleShowcaseKey(homeState({ focus: 'couch' }))).toBe('couch');
  });

  it('as janelinhas do SURPREENDA-ME giram com o passo; a do meio leva o "?"', () => {
    const windows = (spin: number): string[] => {
      const layout = layoutFor(titleScreen.build(homeState({ spin })), WEB[0]!);
      return [0, 1, 2].map((k) => {
        const box = layout.byId.get(`window${k}`);
        const sprite = box?.kind === 'box' ? box.children?.[0] : undefined;
        return sprite?.kind === 'sprite' ? sprite.sprite : '';
      });
    };
    expect(windows(0)).not.toEqual(windows(1));
    expect(windows(0)).toEqual(windows(3));
    expect(t('title.surpriseMark')).toBe('?');
  });
});

/** Os cartões do sofá no pior caso: o P2 com lado, mira e as 3 ajudas; um desconectado; um vago. */
const SEATS: CouchState['seats'] = [
  { device: 'Teclado e mouse', side: null, disconnected: false },
  { device: 'Controle 2', side: 1, disconnected: false, tune: 'Mira 1,2× · Y invertido' },
  { device: 'Controle 3', side: 2, sideText: 'Vermelho', disconnected: false, tune: 'Mira 3,0× · Y normal' },
  { device: null, side: null, disconnected: false },
];
const MATCH = {
  match: 'Bobo Zombies · Base Abandonada · Curta · 10 ondas · Suado',
  matchView: { sprite: 'mode:zombies', name: 'Zombies Relâmpago', index: 1, count: 6 },
};

describe('M13 (D): o sofá da web e o lobby do Switch', () => {
  it('o sofá da web: o painel da partida, COMEÇAR · MODOS · PERSONALIZAR · VOLTAR; cabe e anda pelo D-pad', () => {
    const root = couchScreen.build({ seats: SEATS, ...MATCH, keyboardFree: true });
    for (const tg of [...WEB.filter((x) => x.minTarget === 0 && (x.user ?? 1) === 1), SWITCH[0]!]) {
      const layout = layoutFor(root, tg);
      expectFits(layout, tg, root);
      expect(reachable(layout, 'start').size, tg.name).toBe(layout.focusable.length);
      expect(layout.focusable.map((b) => b.id)).toEqual(['match', 'start', 'modes', 'custom', 'back']);
      expect(layout.values.get(layout.byId.get('match')!)!.text).toBe('2/6');
    }
  });

  it('o lobby: o logo em blocos, a partida com miniatura e ◀ ▶, tudo no D-pad a partir do COMEÇAR', () => {
    for (const home of [
      { tests: true, quitArmed: false },
      { tests: true, quitArmed: true },
      { tests: false, quitArmed: false },
    ]) {
      const root = couchScreen.build({ seats: SEATS, ...MATCH, keyboardFree: true, home });
      for (const tg of [...SWITCH, WEB[0]!, WEB[6]!]) {
        const layout = layoutFor(root, tg);
        expectFits(layout, tg, root);
        expect(layout.byId.has('back'), tg.name).toBe(false);
        expect(layout.byId.get('logo')?.kind, tg.name).toBe('box');
        expect(reachable(layout, 'start').size, tg.name).toBe(layout.focusable.length);
        // O painel não pula sem a miniatura (só o resumo).
        const bare = layoutFor(couchScreen.build({ seats: SEATS, match: MATCH.match, keyboardFree: true, home }), tg);
        expect(rectOf(bare, 'card:match').h, tg.name).toBe(rectOf(layout, 'card:match').h);
      }
    }
  });

  it('M13 (D, revisão): o nome e o resumo longos do painel param antes do ◀ (o piso da TV no 4:3)', () => {
    const long = {
      match: 'Todos contra todos · Pela vibe · 10 bobos · Estação Lunar · Diretor ligado · Armas no mapa',
      matchView: { sprite: 'mode:warfare.ffa', name: 'Uma partida com um nome comprido demais', index: 0, count: 6 },
    };
    for (const home of [undefined, { tests: true, quitArmed: false }]) {
      const root = couchScreen.build({ seats: SEATS, ...long, keyboardFree: true, ...(home ? { home } : {}) });
      for (const tg of [...SWITCH, { ...SWITCH[0]!, name: 'Switch portátil', minTextPx: MIN_TEXT.switchHandheld }]) {
        const layout = layoutFor(root, tg);
        const s = layout.scale;
        const panel = rectOf(layout, 'card:match');
        const valueLeft = panel.x + panel.w - (BUTTON.padX / 2) * s - 150 * s;
        for (const id of ['matchName', 'matchSummary']) {
          const ink = inkOf(layout, layout.byId.get(id)!)!;
          expect(ink.x + ink.w, `${tg.name}: ${id}`).toBeLessThanOrEqual(valueLeft);
          expect(layout.texts.get(layout.byId.get(id)!)!.text.endsWith('…'), `${tg.name}: ${id}`).toBe(true);
        }
      }
    }
  });
});

function fullModel(mode: string): LoadingModel {
  const m = createLoadingModel();
  m.mapName = 'Arquipélago';
  m.summary = 'Fortaleza · Normal · 10 ondas · Fazenda · Diretor ligado';
  m.mode = mode;
  m.mapSprite = 'map:farm';
  m.mapFacts = '400 × 400 m, à noite';
  m.mapAbout = t('map.about.construto');
  m.modeName = 'Todos contra todos';
  m.modePitch = 'Ondas de zumbis. Caiu? O colega levanta.';
  m.progress[0] = 1;
  startLoadingTip(m, 0x6b0b0);
  return m;
}

describe('M13 (D): o loading com a ficha do mapa', () => {
  it('a miniatura e a ficha cabem nos alvos, sem encostar na barra nem na dica; o desenho da miniatura é chamado', () => {
    const m = fullModel('zombiesFortress');
    for (const tg of [...WEB, ...SWITCH]) {
      const list = createDrawList(8192);
      resetDrawList(list, tg.w, tg.h);
      const calls: [string, number, number, number, number][] = [];
      drawLoadingScreen(list, fonts, m, tg.w, tg.h, {
        minTextPx: tg.minTextPx,
        sprite: (_out, id, x, y, w, h) => calls.push([id, x, y, w, h]),
      });
      expect(calls.length, tg.name).toBe(1);
      const [id, x, y, w, h] = calls[0]!;
      expect(id).toBe('map:farm');
      expect(Math.abs(w - 2 * h), tg.name).toBeLessThanOrEqual(2);
      const glyphs = drawnCommands(list).filter((c) => c.op === DRAW_OP.glyph);
      for (const c of drawnCommands(list)) {
        expect(c.x, tg.name).toBeGreaterThanOrEqual(-0.5);
        expect(c.y, tg.name).toBeGreaterThanOrEqual(-0.5);
        expect(c.x + c.w, tg.name).toBeLessThanOrEqual(tg.w + 0.5);
        expect(c.y + c.h, tg.name).toBeLessThanOrEqual(tg.h + 0.5);
      }
      // Nenhum glifo dentro da miniatura (a barra, o resumo e a dica ficam fora dela).
      for (const g of glyphs) expect(overlaps({ x, y, w, h }, g), `${tg.name}: glifo na miniatura`).toBe(false);
    }
  });

  it('com as etapas (F2, bench) a ficha sai; sem miniatura nem modo, também', () => {
    const m = fullModel('');
    m.details = true;
    let calls = 0;
    const list = createDrawList(8192);
    resetDrawList(list, 1280, 720);
    drawLoadingScreen(list, fonts, m, 1280, 720, { sprite: () => calls++ });
    expect(calls).toBe(0);
    m.details = false;
    m.mapSprite = '';
    m.modeName = '';
    drawLoadingScreen(list, fonts, m, 1280, 720, { sprite: () => calls++ });
    expect(calls).toBe(0);
  });

  it('as dicas são só as que valem para o modo: a do Zombies não aparece num Todos contra todos', () => {
    const ffa = loadingTipPool('warfare.ffa');
    expect(ffa.keys).not.toContain('loading.tip.7');
    expect(ffa.keys).not.toContain('loading.tip.zombies1');
    expect(ffa.own).toBe(0);
    const zombies = loadingTipPool('zombies');
    expect(zombies.keys.slice(0, zombies.own)).toEqual([
      'loading.tip.7',
      'loading.tip.zombies1',
      'loading.tip.zombies2',
    ]);
    // As que falam do nível dos bots ficam fora do Zombies e do Training; a do tiro na cabeça, fora do Paintball.
    for (const k of ['loading.tip.1', 'loading.tip.2', 'loading.tip.5', 'loading.tip.6']) {
      expect(zombies.keys).not.toContain(k);
      expect(loadingTipPool('training').keys).not.toContain(k);
    }
    expect(loadingTipPool('paintball').keys).not.toContain('loading.tip.10');
    // Toda dica existe na tabela extra.
    for (const mode of ['', 'warfare.tdm', 'zombies', 'zombiesFortress', 'zombiesArmed', 'strike', 'royale', 'chaos']) {
      for (const key of loadingTipPool(mode).keys) expect(key in STRINGS_EXTRA_PT_BR, key).toBe(true);
    }
    // A 1ª dica sai das do modo; a rotação dá a volta na lista inteira.
    for (let seed = 0; seed < 40; seed++) {
      const m = createLoadingModel();
      m.mode = 'strike';
      startLoadingTip(m, seed * 0x9e37);
      expect(['loading.tip.strike1', 'loading.tip.strike2']).toContain(m.tipKey);
    }
    const m = createLoadingModel();
    m.mode = 'warfare.ffa';
    startLoadingTip(m, 1);
    const seen = new Set<string>();
    for (let i = 0; i < ffa.keys.length; i++) {
      seen.add(m.tipKey as string);
      nextLoadingTip(m);
    }
    expect(seen.size).toBe(ffa.keys.length);
  });
});
