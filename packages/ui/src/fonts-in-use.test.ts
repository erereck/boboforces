import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDrawList, DRAW_OP, resetDrawList, type DrawList } from './draw-list.ts';
import { moveFocus } from './focus.ts';
import { COMPOSED_CHARS, parseFontPack, type MsdfFont } from './font.ts';
import { layoutTree, type LayoutResult } from './layout.ts';
import { drawFontSpecimen } from './screens/font-specimen.ts';
import { createLoadingModel, drawLoadingScreen } from './screens/loading.ts';
import { settingsScreen } from './screens/settings.ts';
import { couchScreen } from './screens/couch.ts';
import { buildTabbed, type TabbedRow } from './screens/tabbed.ts';
import { testListScreen, titleScreen, type TitleExtraItem } from './screens/title.ts';
import { STRINGS_PT_BR, type StringKey } from './strings.pt-BR.ts';
import { STRINGS_EXTRA_PT_BR } from './strings-extra.pt-BR.ts';
import { STRINGS_ONLINE_PT_BR } from './strings-online.pt-BR.ts';
import { STRINGS_SWITCH_BUTTONS_PT_BR, STRINGS_SWITCH_PT_BR } from './strings-switch.pt-BR.ts';
import {
  ONLINE_ROOM,
  onlineHomeScreen,
  onlineJoinScreen,
  onlineMatchScreen,
  onlinePrivacyScreen,
  onlineRoomScreen,
  onlineStatusScreen,
} from './screens/online.ts';
import { registerStrings } from './text.ts';
import { t } from './text.ts';
import { TEAM_COLORS, COLORS } from './tokens.ts';
import { drawnCommands } from './test-fixtures.ts';
import { modesScreen, type ModeCard } from './screens/modes.ts';
import { NEWS_ITEMS, newsScreen } from './screens/news.ts';
import { rotateScreen } from './screens/rotate.ts';
import { workshopScreen } from './screens/workshop.ts';
import { labScreen } from './screens/lab.ts';
import { labIntroScreen } from './screens/lab-intro.ts';
import { quickMatchScreen } from './screens/quick-match.ts';
import { surpriseScreen } from './screens/surprise.ts';
import { CUSTOM_NAME_VALUE_WIDTH, customMatchScreen } from './screens/custom-match.ts';
import { BUTTON, BUTTON_COMPACT, MIN_TEXT, MIN_TOUCH_TARGET, OPTION } from './tokens.ts';
import type { Rect, UiNode } from './tree.ts';

// Testes com o atlas REAL das fontes em uso (decisão #54), lido de assets-src pelo caminho lógico do runtime-assets:
// cobertura de glifos da tabela pt-BR e estouro de texto nas telas de layout. Rode `npm run fontbake` se o atlas mudar.

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const RAW = JSON.parse(
  readFileSync(join(ROOT, 'assets-src', RUNTIME.files['fonts/ui-fonts.json'] as string), 'utf8'),
) as { fonts: Record<string, { missing: number[] }> };
const pack = parseFontPack(RAW);
const fonts = pack.fonts;

function glyphCodes(font: MsdfFont): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < font.glyphData.length; i += 8) out.add(font.glyphData[i] as number);
  return out;
}

describe('atlas em uso: fontes, licença e métricas', () => {
  it('nomes derivados sem o RFN, licença OFL e origem com versão', () => {
    expect([fonts.display.name, fonts.hud.name]).toEqual(['BoboForces Display', 'BoboForces HUD']);
    for (const f of [fonts.display, fonts.hud]) {
      expect(f.name).not.toMatch(/russo|saira/i);
      expect(f.license).toBe('OFL-1.1');
      expect(f.source).toContain(f.version);
    }
    expect(fonts.display.source).toMatch(/^Russo One /);
    expect(fonts.hud.source).toMatch(/^Saira Condensed SemiBold /);
    expect(RAW.fonts['display']?.missing).toEqual([]);
    expect(RAW.fonts['hud']?.missing).toEqual([]);
  });

  it('altura de maiúscula do OS/2 e linha normalizada pela descida real (caixa do hud sem os 0,439 em do hhea)', () => {
    expect(fonts.display.capHeight / fonts.display.size).toBeCloseTo(0.7, 3);
    expect(fonts.hud.capHeight / fonts.hud.size).toBeCloseTo(0.688, 3);
    for (const f of [fonts.display, fonts.hud]) {
      const descent = (f.lineHeight - f.base) / f.size;
      expect(descent).toBeGreaterThan(0.1);
      expect(descent).toBeLessThan(0.3);
    }
  });

  it('cobertura: todo caractere da tabela na hud e a caixa alta da tabela inteira na display (nenhum "?")', () => {
    const hud = glyphCodes(fonts.hud);
    const display = glyphCodes(fonts.display);
    const outHud = new Set<string>();
    const outDisplay = new Set<string>();
    // Refino R3a (#79): as duas tabelas (a do menu e a da cena).
    // M5 (fase 4c): e a do Online.
    for (const raw of [
      ...Object.values(STRINGS_PT_BR),
      ...Object.values(STRINGS_EXTRA_PT_BR),
      ...Object.values(STRINGS_ONLINE_PT_BR),
      // M9 (fase 0): e a do Switch.
      ...Object.values(STRINGS_SWITCH_PT_BR),
      // M13 (Q2): e as letras da Nintendo do Switch.
      ...Object.values(STRINGS_SWITCH_BUTTONS_PT_BR),
    ] as string[]) {
      // O ™ não está no atlas: o drawText o compõe com T e M, que precisam estar nas duas fontes.
      // A quebra de linha separa as linhas de um parágrafo (a tela do aviso as desenha uma a uma): não é glifo.
      const text = raw.replace(/\n/g, '').replace(/./gu, (ch) => COMPOSED_CHARS[ch] ?? ch);
      for (const ch of text) if (!hud.has(ch.charCodeAt(0))) outHud.add(ch);
      for (const ch of text.toUpperCase()) if (!display.has(ch.charCodeAt(0))) outDisplay.add(ch);
    }
    expect([...outHud]).toEqual([]);
    expect([...outDisplay]).toEqual([]);
    // A display é só caixa alta: nenhuma minúscula no atlas.
    for (const code of display) expect(String.fromCharCode(code).toUpperCase()).toBe(String.fromCharCode(code));
  });
});

/** Uma tela de layout num alvo: tamanho, piso de texto e alvo mínimo (toque). */
interface Target {
  readonly name: string;
  readonly w: number;
  readonly h: number;
  readonly minTextPx: number;
  readonly minTarget: number;
}

/** Como o `game.ts` monta as opções da UI: com toque, alvo mínimo de 44 px CSS (× DPR); sem toque, nenhum. */
const web = (name: string, w: number, h: number, pixelRatio = 1, touch = false): Target => ({
  name,
  w,
  h,
  minTextPx: MIN_TEXT.phone * pixelRatio,
  minTarget: touch ? MIN_TOUCH_TARGET * Math.max(1, pixelRatio) : 0,
});

/**
 * Os 6 alvos do desenho: 16:9 em 3 escalas, o celular 1334×750 com DPR 2 (toque), o 640×360 com toque e DPR 1 (o
 * tamanho em px CSS do celular deitado) e um 4:3.
 */
const WEB_TARGETS: readonly Target[] = [
  web('web 1280×720', 1280, 720),
  web('web 640×360', 640, 360),
  web('celular 1334×750 (DPR 2)', 1334, 750, 2, true),
  web('toque 640×360 (DPR 1)', 640, 360, 1, true),
  web('web 1920×1080', 1920, 1080),
  web('web 4:3 1024×768', 1024, 768),
];

/** Switch: piso da TV/dock (22) em portátil e dock; o 4:3 entra como prova da grade em outra proporção. */
const SWITCH_TARGETS: readonly Target[] = [
  { name: 'Switch 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0 },
  { name: 'Switch dock 1920×1080', w: 1920, h: 1080, minTextPx: MIN_TEXT.tv, minTarget: 0 },
  { name: 'Switch 4:3 960×720', w: 960, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0 },
  { name: '1334×750 (piso da TV)', w: 1334, h: 750, minTextPx: MIN_TEXT.tv, minTarget: 0 },
  { name: '640×360 (piso do celular)', w: 640, h: 360, minTextPx: MIN_TEXT.phone, minTarget: 0 },
];

const VITRINE: readonly TitleExtraItem[] = [{ id: 'vitrine', labelKey: 'title.vitrine' }];
const SWITCH_ITEMS: readonly TitleExtraItem[] = [
  { id: 'bench-dock', labelKey: 'test.item.benchDock' },
  { id: 'bench-solo', labelKey: 'test.item.benchSolo' },
  { id: 'bench-zombies', labelKey: 'test.item.benchZombies' },
  { id: 'bench-bots48', labelKey: 'test.item.benchStress' },
  { id: 'bench-zombies20', labelKey: 'test.item.benchZombies20' },
  { id: 'bench-gpu', labelKey: 'test.item.benchGpu' },
  { id: 'controllers', labelKey: 'test.item.controllers' },
  { id: 'keyboard', labelKey: 'test.item.keyboard' },
  { id: 'audio', labelKey: 'test.item.audio' },
];

function layoutFor(root: UiNode, t: Target): LayoutResult {
  return layoutTree(root, { x: 0, y: 0, w: t.w, h: t.h }, 1, {
    fonts,
    minTextPx: t.minTextPx,
    minTarget: t.minTarget,
  });
}

/**
 * Alcance pelo D-pad com rolagem (M2, fase 4e): como o menu, refaz o layout a cada foco (a janela da lista anda junto) e
 * anda a partir dali.
 */
function reachableScrolling(tree: UiNode, t: Target, start: string): Set<string> {
  const scrollState = new Map<string, number>();
  const at = (id: string): LayoutResult =>
    layoutTree(tree, { x: 0, y: 0, w: t.w, h: t.h }, 1, {
      fonts,
      minTextPx: t.minTextPx,
      minTarget: t.minTarget,
      focusedId: id,
      scrollState,
    });
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    const l = at(id);
    for (const dir of ['up', 'down', 'left', 'right'] as const) {
      const next = moveFocus(l, id, dir);
      if (next !== null && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

/** M2 (fase 4f): as 6 abas dos Ajustes com os rótulos e os valores mais longos. */
/** As 7 abas dos Ajustes (refino R3c: a Tela no lugar do Vídeo). */
const SETTINGS_TABS_FIXTURE = [
  'settings.tab.controls',
  'settings.tab.buttons',
  'settings.tab.video',
  'settings.tab.audio',
  'settings.tab.access',
  'settings.tab.data',
  'settings.tab.about',
] as const;
/** M9 (fase 0): as chaves da tabela do menu e da extra (os Ajustes e os nomes dos botões moram na extra). */
const MENU_AND_EXTRA_KEYS = [...Object.keys(STRINGS_PT_BR), ...Object.keys(STRINGS_EXTRA_PT_BR)] as StringKey[];
/** Refino R3c: a frase de ajuda mais longa (embaixo das linhas). */
function longestHelp(): string {
  return MENU_AND_EXTRA_KEYS.filter((k) => k.startsWith('settings.help.'))
    .map((k) => t(k))
    .reduce((a, b) => (b.length > a.length ? b : a));
}
function settingsFixtures(): UiNode[] {
  const option = (id: string, labelKey: StringKey, value: string) => ({ kind: 'option' as const, id, labelKey, value });
  const rows = [
    [
      option('device', 'settings.row.device', 'Teclado e mouse'),
      option('sens', 'settings.row.sens', '×2,5'),
      option('sensY', 'settings.row.sensY', '×1,25'),
      option('ads', 'settings.row.ads', '×0,75'),
      option('invertY', 'settings.row.invertY', 'Desligado'),
      option('assist', 'settings.row.assist', 'Desligada'),
      option('toggleAds', 'settings.row.toggleAds', 'Alternar'),
      option('toggleCrouch', 'settings.row.toggleCrouch', 'Alternar'),
      option('toggleSprint', 'settings.row.toggleSprint', 'Alternar'),
      option('deadIn', 'settings.row.deadIn', '30%'),
      option('deadOut', 'settings.row.deadOut', '100%'),
    ],
    bindingFixtureRows(),
    [
      option('view', 'settings.row.view', 'Primeira pessoa'),
      option('shoulder', 'settings.row.shoulder', 'Esquerdo'),
      option('fov', 'settings.row.fov', '110°'),
      option('split2', 'settings.row.split2', 'Cima e baixo'),
      option('quality', 'settings.row.quality', 'Automática: Média'),
      option('fps', 'settings.row.fps', '60 por segundo'),
      option('uiScale', 'settings.row.uiScale', '×1,3'),
    ],
    [
      option('master', 'settings.row.master', '100%'),
      option('musicInMatch', 'settings.row.musicInMatch', 'Desligado'),
      option('mono', 'settings.row.mono', 'Desligado'),
    ],
    [
      option('shake', 'settings.row.reduceShake', 'Desligado'),
      option('vibration', 'settings.row.vibration', 'Desligado'),
      option('soundIndicator', 'settings.row.soundIndicator', 'Desligado'),
      option('tips', 'settings.row.tips', 'Desligado'),
    ],
    [
      { kind: 'text' as const, id: 'w', text: t('settings.data.warning'), dim: true },
      { kind: 'text' as const, id: 'w2', text: t('settings.data.warning2'), dim: true },
      { kind: 'action' as const, id: 'export', label: { key: 'settings.data.export' as const } },
      { kind: 'action' as const, id: 'import', label: { key: 'settings.data.import' as const } },
      { kind: 'text' as const, id: 'found', text: t('settings.data.found', { presets: 200, bots: 500 }) },
      { kind: 'action' as const, id: 'merge', label: { key: 'settings.data.merge' as const } },
      {
        kind: 'action' as const,
        id: 'replace',
        label: { key: 'settings.data.replace' as const },
        variant: 'danger' as const,
      },
    ],
    [
      { kind: 'text' as const, id: 'v', text: 'v0.0.1 · Primeiro Bloco' },
      { kind: 'text' as const, id: 'f', text: t('settings.about.fonts'), dim: true },
      { kind: 'text' as const, id: 'f2', text: t('settings.about.fonts2'), dim: true },
      { kind: 'text' as const, id: 'three', text: t('settings.about.three'), dim: true },
      { kind: 'action' as const, id: 'copy', label: { key: 'settings.about.copy' as const } },
    ],
  ];
  return rows.map((r, tab) =>
    settingsScreen.build({
      tabs: SETTINGS_TABS_FIXTURE,
      tab,
      rows: r,
      // Na aba Botões, o aviso mais longo da troca.
      note:
        tab === 1
          ? t('settings.bind.orphaned', { source: longestBindName(), other: t('bind.action.lastWeapon') })
          : t('settings.data.exported', { name: 'boboforces-backup-2026-11-09.json' }),
      help: longestHelp(),
    }),
  );
}

/** Os nomes das teclas e dos botões (`bind.*`, menos as ações), o mais longo com "(segurar)" e "+1". */
function bindNames(): string[] {
  const keys = MENU_AND_EXTRA_KEYS.filter((k) => k.startsWith('bind.') && !k.startsWith('bind.action.'));
  return keys.map((k) => t(k));
}
function longestBindName(): string {
  return bindNames().reduce((a, b) => (b.length > a.length ? b : a));
}
/** A aba Botões com todas as ações (rótulos) e todos os nomes (valores), cada um numa linha. */
function bindingFixtureRows(): TabbedRow[] {
  const actions = MENU_AND_EXTRA_KEYS.filter((k) => k.startsWith('bind.action.'));
  const longest = longestBindName();
  const values = [
    ...bindNames(),
    // Só o Interagir do controle segura (o botão da esquerda); +N só vem das listas de fábrica (Shift, agachar).
    t('settings.bind.hold', { name: t('bind.pad.faceLeft') }),
    t('settings.bind.more', { name: t('bind.pad.faceRight'), n: 1 }),
    t('settings.bind.more', { name: t('bind.key.ShiftLeft'), n: 1 }),
    t('settings.bind.waiting'),
    t('settings.bind.none'),
  ];
  const rows: TabbedRow[] = [
    { kind: 'option', id: 'device', labelKey: 'settings.row.device', value: 'Teclado e mouse' },
  ];
  const n = Math.max(actions.length, values.length);
  for (let i = 0; i < n; i++) {
    rows.push({
      kind: 'value',
      id: `bind:${i}`,
      labelKey: actions[i % actions.length]!,
      value: values[i % values.length]!,
    });
  }
  rows.push({ kind: 'action', id: 'reset', label: { key: 'settings.bind.reset' } });
  rows.push({ kind: 'text', id: 'touch', text: t('settings.bind.touch'), dim: true });
  return rows;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Ids focáveis que o D-pad alcança a partir de `start`. */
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

/**
 * M5 (fase 6c): o texto de um card (um `box` com id `card:*`) fica dentro dele. O `expectNoOverflow` só confere a tela:
 * a descrição longa do X1 passava por baixo do card vizinho e o teste não via.
 */
function expectCardsFit(layout: LayoutResult, t: Target): void {
  const inside = (node: UiNode, out: UiNode[]): UiNode[] => {
    if (node.kind === 'text' || node.kind === 'button') out.push(node);
    for (const child of 'children' in node ? (node.children ?? []) : []) inside(child, out);
    return out;
  };
  for (const node of layout.order) {
    if (node.kind !== 'box' || !node.id?.startsWith('card:')) continue;
    const card = layout.rects.get(node) as Rect;
    const pad = (node.padding ?? 0) * layout.scale;
    const leaves = inside(node, []);
    for (const child of leaves) {
      const text = layout.texts.get(child);
      const r = layout.rects.get(child) as Rect | undefined;
      if (!text || !r || child.kind !== 'text') continue;
      expect(r.x + text.width, `${t.name}: "${text.text}" no ${node.id}`).toBeLessThanOrEqual(
        card.x + card.w - pad + 0.5,
      );
      // E embaixo: o texto não passa da borda de baixo do card.
      expect(r.y + text.height, `${t.name}: "${text.text}" embaixo do ${node.id}`).toBeLessThanOrEqual(
        card.y + card.h - pad + 1,
      );
    }
    // M11 (consertos dos prints): nada do card se sobrepõe. O nome do botão é desenhado centrado e pode vazar dos dois
    // lados: no PC, o "BOBO ROYALE" passava por baixo do botão "Grande" ao lado (lia-se "BOBO ROYALEGRANDE").
    const ink = leaves.flatMap((child): { name: string; rect: Rect }[] => {
      const r = layout.rects.get(child) as Rect | undefined;
      const text = layout.texts.get(child);
      if (!r || !text) return [];
      if (child.kind === 'text') return [{ name: text.text, rect: { x: r.x, y: r.y, w: text.width, h: text.height } }];
      const left = Math.min(r.x, r.x + (r.w - text.width) / 2);
      const right = Math.max(r.x + r.w, r.x + (r.w + text.width) / 2);
      return [{ name: text.text, rect: { x: left, y: r.y, w: right - left, h: r.h } }];
    });
    for (let a = 0; a < ink.length; a++) {
      for (let b = a + 1; b < ink.length; b++) {
        const shrink = (r: Rect): Rect => ({ x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 });
        expect(
          overlaps(shrink(ink[a]!.rect), shrink(ink[b]!.rect)),
          `${t.name}: "${ink[a]!.name}" × "${ink[b]!.name}" no ${node.id}`,
        ).toBe(false);
      }
    }
  }
}

/** Os 12 cards da página Mais modos (M6 e M7), na ordem do `game`. */
const MORE_MODES_CARDS: readonly ModeCard[] = [
  { id: 'training', nameKey: 'mode.name.training', descKey: 'mode.desc.training' },
  { id: 'warfare.domination', nameKey: 'mode.name.domination', descKey: 'mode.desc.domination' },
  { id: 'gunGame', nameKey: 'mode.name.gunGame', descKey: 'mode.desc.gunGame' },
  { id: 'infection', nameKey: 'mode.name.infection', descKey: 'mode.desc.infection' },
  { id: 'juggernaut', nameKey: 'mode.name.juggernaut', descKey: 'mode.desc.juggernaut' },
  { id: 'chaos', nameKey: 'mode.name.chaos', descKey: 'mode.desc.chaos' },
  { id: 'paintball', nameKey: 'mode.name.paintball', descKey: 'mode.desc.paintball' },
  { id: 'zombiesFortress', nameKey: 'mode.name.zombiesFortress', descKey: 'mode.desc.zombiesFortress' },
  { id: 'zombiesArmed', nameKey: 'mode.name.zombiesArmed', descKey: 'mode.desc.zombiesArmed' },
  { id: 'juggernautFixed', nameKey: 'mode.name.juggernautFixed', descKey: 'mode.desc.juggernautFixed' },
  { id: 'strike', nameKey: 'mode.name.strike', descKey: 'mode.desc.strike' },
  { id: 'royale', nameKey: 'mode.name.royale', descKey: 'mode.desc.royale' },
];

/**
 * M11 (consertos dos prints): os alvos em que o PC desenha a página Mais modos com o botão "Grande" (o `game` só o põe
 * com `profileHint === 'pc'`): a web sem toque (16:9 nas 3 escalas, o 640×360 e o 4:3) e o notebook com tela de toque
 * (que continua PC). O celular e o Switch não têm o botão: lá o card fica como antes (os testes acima).
 */
const PC_TARGETS: readonly Target[] = [
  ...WEB_TARGETS.filter((t) => t.minTarget === 0),
  web('notebook de toque 1366×768 (DPR 1)', 1366, 768, 1, true),
  web('notebook de toque 1920×1080 (DPR 1,5)', 1920, 1080, 1.5, true),
];

/**
 * M11 (fase 5): a página Mais modos como o PC a monta (`moreModesRoot` do `game`): o botão "Grande" no card do Bobo
 * Royale e o Aquário na linha do título.
 */
function morePcScreen(): UiNode {
  return modesScreen.build({
    modes: MORE_MODES_CARDS.map((c) =>
      c.id === 'royale' ? { ...c, extra: { id: 'royaleGrande', textKey: 'mode.extra.royaleGrande' } } : c,
    ),
    titleKey: 'modes.more.title',
    headingExtra: {
      kind: 'button',
      id: 'watch',
      text: { key: 'modes.watch.off' },
      action: 'more:watch',
      variant: 'secondary',
    },
  });
}

/**
 * Sem estouro: texto de botão cabe na largura menos o respiro (2·padX·escala) e dentro da altura; texto solto cabe na
 * área útil; botão com pelo menos o alvo mínimo. Devolve as larguras medidas (para a mensagem de erro ser útil).
 */
function expectNoOverflow(layout: LayoutResult, t: Target): void {
  const c = layout.content;
  for (const node of layout.order) {
    const r = layout.rects.get(node) as Rect;
    const text = layout.texts.get(node);
    // M2 (fase 5a): todo texto desenhado (até o literal, como o nome de um bot) existe na fonte em que sai: a display só
    // tem maiúsculas, e uma minúscula nela vira "?".
    for (const resolved of [text, layout.values.get(node)]) {
      if (!resolved) continue;
      const font = fonts[resolved.font];
      const missing = [...resolved.text.replace(/./gu, (ch) => COMPOSED_CHARS[ch] ?? ch)].filter(
        (ch) => font.glyphIndex(ch.codePointAt(0)!) < 0,
      );
      expect(missing, `${t.name}: "${resolved.text}" na ${resolved.font}`).toEqual([]);
    }
    if (node.kind === 'button' && text) {
      // Linha de opção (M2, fase 4a): o rótulo divide o botão com a área do valor; o valor cabe entre as setas.
      const valueW = node.value !== undefined ? (node.valueWidth ?? OPTION.valueWidth) * layout.scale : 0;
      const padX = node.compact ? BUTTON_COMPACT.padX : BUTTON.padX;
      const room = r.w - 2 * padX * layout.scale - (valueW > 0 ? valueW + 16 * layout.scale : 0);
      const value = layout.values.get(node);
      if (value) {
        // Só leitura (M2, fase 4f): sem setas, o valor tem a área inteira.
        const between = node.valueOnly ? valueW : valueW - 2 * OPTION.arrow * layout.scale;
        expect(
          value.width,
          `${t.name}: valor "${value.text}" ${value.width.toFixed(1)} px em ${between.toFixed(1)}`,
        ).toBeLessThanOrEqual(between);
      }
      expect(
        text.width,
        `${t.name}: "${text.text}" ${text.width.toFixed(1)} px em ${room.toFixed(1)}`,
      ).toBeLessThanOrEqual(room);
      expect(text.height).toBeLessThanOrEqual(r.h);
      expect(Math.min(r.w, r.h), `${t.name}: ${node.id ?? ''} ${r.w}×${r.h}`).toBeGreaterThanOrEqual(t.minTarget);
      expect(text.px).toBeGreaterThanOrEqual(t.minTextPx);
    }
    // Dentro de uma coluna com rolagem, o que está fora da janela é recortado: só a largura conta.
    const clipped = layout.clips.has(node);
    if (node.kind === 'text' && text && clipped) {
      const clip = layout.clips.get(node)!;
      expect(r.x + text.width, `${t.name}: "${text.text}"`).toBeLessThanOrEqual(clip.x + clip.w + 0.5);
    }
    if (node.kind === 'text' && text && !clipped) {
      expect(r.x, `${t.name}: ${node.id ?? text.text}`).toBeGreaterThanOrEqual(c.x - 0.5);
      expect(r.x + text.width, `${t.name}: "${text.text}"`).toBeLessThanOrEqual(c.x + c.w + 0.5);
      // 1 px de folga, como nos botões: a posição e a altura arredondam separadas (coluna ancorada embaixo).
      expect(r.y + r.h, `${t.name}: ${node.id ?? text.text}`).toBeLessThanOrEqual(c.y + c.h + 1);
      expect(r.y, `${t.name}: ${node.id ?? text.text}`).toBeGreaterThanOrEqual(c.y - 0.5);
      expect(text.px).toBeGreaterThanOrEqual(t.minTextPx);
    }
    if (node.kind === 'button' && !clipped) {
      // 1 px de folga: o layout arredonda cada retângulo para o pixel (330 × 0,75 = 247,5 → 248).
      const where = `${t.name}: ${node.id ?? ''}`;
      expect(r.x, where).toBeGreaterThanOrEqual(c.x - 1);
      expect(r.x + r.w, where).toBeLessThanOrEqual(c.x + c.w + 1);
      expect(r.y, where).toBeGreaterThanOrEqual(c.y - 1);
      expect(r.y + r.h, where).toBeLessThanOrEqual(c.y + c.h + 1);
    }
  }
}

describe('estouro de texto com o atlas real', () => {
  it('título da web (Cena-vitrine): 1280×720, 640×360 (com e sem toque), celular, 1920×1080 e 4:3, foco por D-pad', () => {
    for (const t of WEB_TARGETS) {
      const layout = layoutFor(
        titleScreen.build({ version: '0.1.0', codename: 'Primeiro Bloco', extraItems: VITRINE }),
        t,
      );
      expectNoOverflow(layout, t);
      expect(reachable(layout, 'play').size, t.name).toBe(layout.focusable.length);
    }
  });

  it('título com os itens da casca (a prévia do Switch na web): sem sobreposição e todos alcançáveis pelo D-pad', () => {
    for (const t of SWITCH_TARGETS) {
      const layout = layoutFor(
        titleScreen.build({ version: '0.1.0', codename: 'Primeiro Bloco', canExit: true, extraItems: SWITCH_ITEMS }),
        t,
      );
      expectNoOverflow(layout, t);
      const ids = layout.focusable.map((b) => b.id as string);
      // M13 (D): JOGAR, Modos, Surpreenda-me, Sofá, Oficina e, no canto, Meu Bobo, Ajustes, Testes e Sair.
      expect(ids.length).toBe(9);
      expect([...reachable(layout, 'play')].sort(), t.name).toEqual([...ids].sort());
      for (const id of ids) expect(reachable(layout, id).has('play'), `${t.name}: ${id} → JOGAR`).toBe(true);
    }
  });

  it('M4 (fase 1): o lobby da LOCAL EDITION cabe no Switch e no PC, tudo alcançável pelo D-pad a partir do COMEÇAR', () => {
    const seats = [
      { device: 'Controle 1', side: null, disconnected: false },
      { device: 'Controle 2', side: 1 as const, disconnected: false, tune: 'Mira 1,2× · Y invertido' },
      { device: 'Controle 3', side: 0 as const, disconnected: true },
      { device: null, side: null, disconnected: false },
    ];
    for (const home of [
      { tests: true, quitArmed: false },
      { tests: true, quitArmed: true },
      { tests: false, quitArmed: false },
    ]) {
      const tree = couchScreen.build({
        seats,
        match: 'Bobo Zombies · Base Abandonada · Curta · 10 ondas · Suado',
        keyboardFree: true,
        home,
      });
      for (const t of [...SWITCH_TARGETS.slice(0, 4), WEB_TARGETS[0]!, WEB_TARGETS[4]!, WEB_TARGETS[5]!]) {
        const layout = layoutFor(tree, t);
        expectNoOverflow(layout, t);
        expect(layout.byId.has('back'), t.name).toBe(false);
        expect(reachable(layout, 'start').size, t.name).toBe(layout.focusable.length);
      }
    }
  });

  it('refino R3b: a tela de testes (os 9 itens do Switch e a Cena-vitrine) cabe nos alvos, tudo alcançável', () => {
    for (const [items, targets] of [
      [SWITCH_ITEMS, SWITCH_TARGETS],
      [VITRINE, WEB_TARGETS],
    ] as const) {
      for (const t of targets) {
        const layout = layoutFor(testListScreen.build({ items }), t);
        expectNoOverflow(layout, t);
        expect(reachable(layout, layout.focusable[0]!.id!).size, t.name).toBe(layout.focusable.length);
      }
    }
  });

  it('menus da fase 4 (Novidades, Partida Rápida, Modos, Surpreenda-me): cabem nos 6 alvos e no Switch', () => {
    const screens: UiNode[] = [
      // M2 (fase 5e): o card Conheça o Laboratório (o Jorge, com as regras).
      labIntroScreen.build({
        name: 'Jorge the Immortal',
        lines: [
          'Habilidade: Pela vibe',
          'Inteligência N0 · Kamikaze',
          'Reação 900 ms · erro 6° · cabeça 5%',
          'Regras: 500 de vida · só escopeta',
        ],
      }),
      // M2 (fase 4g): Novidades com os 5 itens e o aviso de migração.
      newsScreen.build({
        version: '0.0.1',
        codename: 'Primeiro Bloco',
        items: NEWS_ITEMS,
        migrated: t('news.migrated', { n: 12 }),
      }),
      quickMatchScreen.build({
        // Os valores mais longos de cada linha.
        values: ['Todos contra todos', 'Construto', 'Pela vibe', '6 contra 6', 'Sem limite'],
        groups: [
          {
            id: 'recent',
            titleKey: 'quick.recent',
            items: [{ label: '12 bots Pela vibe', caption: 'Todos contra todos · 10 min ou 25 abates' }],
          },
          {
            id: 'factory',
            titleKey: 'quick.factory',
            items: [{ label: 'Imortais', caption: 'Times · 10 min ou 75 abates' }],
          },
        ],
      }),
      modesScreen.build({
        modes: [
          { id: 'warfare.tdm', nameKey: 'mode.name.warfare.tdm', descKey: 'mode.desc.warfare.tdm' },
          { id: 'warfare.ffa', nameKey: 'mode.name.warfare.ffa', descKey: 'mode.desc.warfare.ffa' },
          { id: 'training', nameKey: 'mode.name.training', descKey: 'mode.desc.training' },
        ],
      }),
      // Os 6 cards de verdade (refino R3b): o Surpreenda-me e a Partida personalizada.
      modesScreen.build({
        modes: [
          { id: 'warfare.tdm', nameKey: 'mode.name.warfare.tdm', descKey: 'mode.desc.warfare.tdm' },
          { id: 'warfare.ffa', nameKey: 'mode.name.warfare.ffa', descKey: 'mode.desc.warfare.ffa' },
          { id: 'zombies', nameKey: 'mode.name.zombies', descKey: 'mode.desc.zombies' },
          { id: 'more', nameKey: 'mode.name.more', descKey: 'mode.desc.more' },
          { id: 'surprise', nameKey: 'title.surprise', descKey: 'mode.desc.surprise' },
          { id: 'custom', nameKey: 'mode.name.custom', descKey: 'mode.desc.custom' },
        ],
      }),
      // M6 (fase 0): a página "Mais modos".
      modesScreen.build({
        modes: [
          { id: 'training', nameKey: 'mode.name.training', descKey: 'mode.desc.training' },
          { id: 'warfare.domination', nameKey: 'mode.name.domination', descKey: 'mode.desc.domination' },
          { id: 'gunGame', nameKey: 'mode.name.gunGame', descKey: 'mode.desc.gunGame' },
          { id: 'infection', nameKey: 'mode.name.infection', descKey: 'mode.desc.infection' },
          // M6 e M7: os cards (a página inteira).
          { id: 'juggernaut', nameKey: 'mode.name.juggernaut', descKey: 'mode.desc.juggernaut' },
          { id: 'chaos', nameKey: 'mode.name.chaos', descKey: 'mode.desc.chaos' },
          { id: 'paintball', nameKey: 'mode.name.paintball', descKey: 'mode.desc.paintball' },
          { id: 'zombiesFortress', nameKey: 'mode.name.zombiesFortress', descKey: 'mode.desc.zombiesFortress' },
          { id: 'zombiesArmed', nameKey: 'mode.name.zombiesArmed', descKey: 'mode.desc.zombiesArmed' },
          { id: 'juggernautFixed', nameKey: 'mode.name.juggernautFixed', descKey: 'mode.desc.juggernautFixed' },
          { id: 'strike', nameKey: 'mode.name.strike', descKey: 'mode.desc.strike' },
          { id: 'royale', nameKey: 'mode.name.royale', descKey: 'mode.desc.royale' },
        ],
        titleKey: 'modes.more.title',
        // M12 (fase 3): a linha de ajuda (o resumo do card com o foco; a mais comprida é a do Aquário).
        help: 'Desligado: você joga. Ligado: só bots jogam; você assiste.',
      }),
      // M12 (fase 3): a mesma página no toque, sem as descrições (a linha de ajuda diz o que o card faz). Revisão: na
      // variante do PC com toque (o Grande no card do Royale, que fica com a descrição) e com uma ajuda de 80 letras.
      modesScreen.build({
        modes: [
          { id: 'training', nameKey: 'mode.name.training', descKey: 'mode.desc.training' },
          { id: 'warfare.domination', nameKey: 'mode.name.domination', descKey: 'mode.desc.domination' },
          { id: 'gunGame', nameKey: 'mode.name.gunGame', descKey: 'mode.desc.gunGame' },
          { id: 'infection', nameKey: 'mode.name.infection', descKey: 'mode.desc.infection' },
          { id: 'juggernaut', nameKey: 'mode.name.juggernaut', descKey: 'mode.desc.juggernaut' },
          { id: 'chaos', nameKey: 'mode.name.chaos', descKey: 'mode.desc.chaos' },
          { id: 'paintball', nameKey: 'mode.name.paintball', descKey: 'mode.desc.paintball' },
          { id: 'zombiesFortress', nameKey: 'mode.name.zombiesFortress', descKey: 'mode.desc.zombiesFortress' },
          { id: 'zombiesArmed', nameKey: 'mode.name.zombiesArmed', descKey: 'mode.desc.zombiesArmed' },
          { id: 'juggernautFixed', nameKey: 'mode.name.juggernautFixed', descKey: 'mode.desc.juggernautFixed' },
          { id: 'strike', nameKey: 'mode.name.strike', descKey: 'mode.desc.strike' },
          {
            id: 'royale',
            nameKey: 'mode.name.royale',
            descKey: 'mode.desc.royale',
            extra: { id: 'royaleGrande', textKey: 'mode.extra.royaleGrande' },
          },
        ],
        titleKey: 'modes.more.title',
        help: 'Cada um vira o Jugg 1 vez. Juggernaut Fixo · Normal · 4 bobos · Construto · Armas no mapa',
        bare: true,
      }),
      customMatchScreen.build({
        tabs: [
          'custom.tab.match',
          'custom.tab.players',
          'custom.tab.weapons',
          'custom.tab.bots',
          'custom.tab.mods',
          'custom.tab.hud',
        ],
        tab: 4,
        // Os rótulos e os valores mais longos.
        rows: [
          { id: 'a', labelKey: 'custom.row.allyMarkers', value: 'Desligado' },
          { id: 'b', labelKey: 'custom.row.enemies', value: 'Jorge the Immortal' },
          { id: 'c', labelKey: 'custom.row.ammo', value: 'Reserva infinita' },
          // M10: "Só lança-granadas" é a escolha de armas mais comprida.
          { id: 'd', labelKey: 'custom.row.allowed', value: 'Só lança-granadas' },
          { id: 'e', labelKey: 'custom.row.regen', value: 'Desligada' },
          { id: 'f', labelKey: 'custom.row.friendlyFire', value: 'Desligado' },
          { id: 'g', labelKey: 'custom.row.headshotOnly', value: 'Ligado' },
          { id: 'h', labelKey: 'custom.row.selfDamage', value: 'Ligado' },
        ],
        summary: 'Todos contra todos · Pela vibe · 12 bobos · Construto',
        note: 'Salvo como Todos contra todos 12 bots Pela vibe 2',
      }),
      surpriseScreen.build({
        lines: ['Bobo Warfare: Todos contra todos', 'Construto', 'Pela vibe', '10 bobos', '10 min ou 25 abates'],
      }),
    ];
    // M12 (fase 3): a Mais modos com as descrições é a do mouse e do controle; a sem elas (`bare`), a do toque.
    const moreDesk = screens.find((s) => JSON.stringify(s).includes('Desligado: você joga'));
    const moreTouch = screens.find((s) => JSON.stringify(s).includes('Cada um vira o Jugg 1 vez. Juggernaut'));
    expect(moreDesk !== undefined && moreTouch !== undefined).toBe(true);
    for (const t of [...WEB_TARGETS, ...SWITCH_TARGETS.slice(0, 2)]) {
      for (const tree of screens) {
        if ((tree === moreDesk && t.minTarget > 0) || (tree === moreTouch && t.minTarget === 0)) continue;
        const layout = layoutFor(tree, t);
        expectNoOverflow(layout, t);
        expect(reachableScrolling(tree, t, layout.focusable[0]!.id!).size, `${t.name}: foco`).toBe(
          layout.focusable.length,
        );
        // A fileira do canto (COMEÇAR) não encosta na lista nem nos atalhos.
        const rectOfId = (id: string): Rect | null => {
          const n = layout.byId.get(id);
          return n ? (layout.rects.get(n) ?? null) : null;
        };
        const corner = rectOfId('buttons');
        for (const other of ['rows', 'options', 'shortcutsPanel']) {
          const r = rectOfId(other);
          if (corner && r) expect(overlaps(corner, r), `${t.name}: buttons × ${other}`).toBe(false);
        }
      }
    }
  });

  it('M5 (fase 4c): o título com o Online e as telas do Online cabem nos 6 alvos e no Switch, tudo no D-pad', () => {
    registerStrings(STRINGS_ONLINE_PT_BR);
    // O título da web com o Online: com a Cena-vitrine no PC; no celular (toque) ela sai do título, senão a 4ª
    // fileira de botões de 44 px empurra o logo para fora da tela.
    for (const t of WEB_TARGETS) {
      const extraItems = t.minTarget > 0 ? [] : VITRINE;
      const layout = layoutFor(
        titleScreen.build({ version: '0.1.0', codename: 'Primeiro Bloco', extraItems, online: true }),
        t,
      );
      expectNoOverflow(layout, t);
      expect(reachable(layout, 'play').size, t.name).toBe(layout.focusable.length);
    }
    // Os nomes mais largos que o filtro aceita (16 caracteres) e os textos mais longos de cada tela.
    const wide = 'WWWWWWWWWWWWWWWW';
    const member = (slot: number, name: string, team: number, status: string, kickable: boolean) => ({
      slot,
      name,
      team: team < 0 ? t('online.team.any') : t(team === 0 ? 'online.team.0' : 'online.team.1'),
      teamColor: team < 0 ? COLORS.texto : TEAM_COLORS[team]!,
      you: slot === 0,
      status,
      kickable,
    });
    const room = (host: boolean, team: string | null) =>
      onlineRoomScreen.build({
        code: 'WWWWW',
        summary: 'Todos contra todos · Pela vibe · 12 bobos · Construto',
        host,
        members: [
          member(0, wide, 0, t('online.room.host'), false),
          member(1, wide, 1, t('online.room.away'), true),
          member(2, wide, -1, '', true),
        ],
        team,
        locked: true,
        note: t('online.room.copyFailed', { code: 'WWWWW' }),
        // M13 (Q2): o "Seu nome" com o nome mais largo, o compartilhar do celular e a linha da rede.
        name: wide,
        share: true,
        net: { text: t('online.room.netOpening'), down: false },
      });
    const screens: UiNode[] = [
      onlinePrivacyScreen.build({}),
      onlineHomeScreen.build({ name: wide, note: t('online.end.updateFriend') }),
      onlineJoinScreen.build({ code: 'AB3', length: 5, ready: false, note: t('online.join.invalid') }),
      onlineJoinScreen.build({ code: 'AB3CD', length: 5, ready: true, note: '', name: wide }),
      onlineStatusScreen.build({ message: t('online.status.playing', { code: 'WWWWW' }), busy: true }),
      onlineStatusScreen.build({ message: t('online.end.notFound'), busy: false }),
      onlineStatusScreen.build({ message: t('online.status.joining', { code: 'WWWWW' }), busy: true }),
      // M5 (fase 5c): versão antiga, com a linha da procura e o Atualizar.
      onlineStatusScreen.build({
        message: t('online.end.updateSelf'),
        busy: false,
        detail: t('online.update.ready'),
        update: { ready: true },
      }),
      onlineStatusScreen.build({
        message: t('online.status.reconnecting', { code: 'WWWWW' }),
        busy: true,
      }),
      onlineRoomScreen.build({
        code: 'WWWWW',
        summary: 'Times · De boa · 4 contra 4 · Construto',
        host: true,
        members: [],
        team: null,
        locked: false,
        note: t('online.room.friendOutdated'),
      }),
      room(true, t('online.team.any')),
      room(false, t('online.team.any')),
      room(false, null),
      // M5 (fase 6a): a Partida da sala (os 6 cards dos Modos).
      onlineMatchScreen.build(null),
      // M5 (fase 6b): o host no celular, com a partida cortada pelo teto da sala e um aviso por cima.
      onlineRoomScreen.build({
        code: 'WWWWW',
        summary: 'Todos contra todos · Pela vibe · 12 bobos · Construto',
        host: true,
        members: [
          member(0, wide, 0, t('online.room.host'), false),
          member(1, wide, 1, t('online.room.away'), true),
          member(2, wide, -1, '', true),
          member(3, wide, -1, '', true),
        ],
        team: t('online.team.any'),
        locked: true,
        note: t('online.room.copyFailed', { code: 'WWWWW' }),
        hints: [t('online.room.phoneHost'), t('online.room.capped', { n: 12 })],
      }),
    ];
    for (const t of [...WEB_TARGETS, ...SWITCH_TARGETS.slice(0, 2)]) {
      for (const tree of screens) {
        const layout = layoutFor(tree, t);
        expectNoOverflow(layout, t);
        expect(reachable(layout, layout.focusable[0]!.id!).size, `${t.name}: foco`).toBe(layout.focusable.length);
        // Na sala, o nome mais largo cabe na coluna dele (não invade a do time).
        for (let i = 0; i < 4; i++) {
          const node = layout.byId.get(`name${i}`);
          const text = node ? layout.texts.get(node) : undefined;
          if (text)
            expect(text.width, `${t.name}: name${i}`).toBeLessThanOrEqual(ONLINE_ROOM.nameW * layout.scale + 0.5);
        }
      }
    }
  });

  it('M5 (fase 6c): o texto de cada card dos Modos e da Partida da sala fica dentro do card', () => {
    registerStrings(STRINGS_ONLINE_PT_BR);
    const modes = modesScreen.build({
      modes: [
        { id: 'warfare.tdm', nameKey: 'mode.name.warfare.tdm', descKey: 'mode.desc.warfare.tdm' },
        { id: 'warfare.ffa', nameKey: 'mode.name.warfare.ffa', descKey: 'mode.desc.warfare.ffa' },
        { id: 'zombies', nameKey: 'mode.name.zombies', descKey: 'mode.desc.zombies' },
        { id: 'more', nameKey: 'mode.name.more', descKey: 'mode.desc.more' },
        { id: 'surprise', nameKey: 'title.surprise', descKey: 'mode.desc.surprise' },
        { id: 'custom', nameKey: 'mode.name.custom', descKey: 'mode.desc.custom' },
      ],
    });
    for (const t of [...WEB_TARGETS, ...SWITCH_TARGETS]) {
      const more = modesScreen.build({
        modes: [
          { id: 'training', nameKey: 'mode.name.training', descKey: 'mode.desc.training' },
          { id: 'warfare.domination', nameKey: 'mode.name.domination', descKey: 'mode.desc.domination' },
          { id: 'gunGame', nameKey: 'mode.name.gunGame', descKey: 'mode.desc.gunGame' },
          { id: 'infection', nameKey: 'mode.name.infection', descKey: 'mode.desc.infection' },
          // M6 e M7: os cards (a página inteira).
          { id: 'juggernaut', nameKey: 'mode.name.juggernaut', descKey: 'mode.desc.juggernaut' },
          { id: 'chaos', nameKey: 'mode.name.chaos', descKey: 'mode.desc.chaos' },
          { id: 'paintball', nameKey: 'mode.name.paintball', descKey: 'mode.desc.paintball' },
          { id: 'zombiesFortress', nameKey: 'mode.name.zombiesFortress', descKey: 'mode.desc.zombiesFortress' },
          { id: 'zombiesArmed', nameKey: 'mode.name.zombiesArmed', descKey: 'mode.desc.zombiesArmed' },
          { id: 'juggernautFixed', nameKey: 'mode.name.juggernautFixed', descKey: 'mode.desc.juggernautFixed' },
          { id: 'strike', nameKey: 'mode.name.strike', descKey: 'mode.desc.strike' },
          { id: 'royale', nameKey: 'mode.name.royale', descKey: 'mode.desc.royale' },
        ],
        titleKey: 'modes.more.title',
      });
      for (const tree of [modes, more, onlineMatchScreen.build(null)]) expectCardsFit(layoutFor(tree, t), t);
    }
  });

  it('M11 (consertos dos prints): o card do Bobo Royale do PC cabe inteiro, sem tocar o nome, e o D-pad chega nele', () => {
    registerStrings(STRINGS_ONLINE_PT_BR);
    // A página Mais modos (cards estreitos: o "Grande" na linha da descrição) e a Partida da sala com o host no PC
    // (cards largos: na linha do nome, à direita).
    const pages = [
      { name: 'Mais modos', tree: morePcScreen(), toGrande: 'down', back: 'up' },
      { name: 'Partida da sala', tree: onlineMatchScreen.build({ pcHost: true }), toGrande: 'right', back: 'left' },
    ] as const;
    for (const page of pages) {
      for (const t of PC_TARGETS) {
        const where = `${page.name}, ${t.name}`;
        const layout = layoutFor(page.tree, t);
        expectNoOverflow(layout, t);
        expectCardsFit(layout, t);
        const rectOf = (id: string): Rect => layout.rects.get(layout.byId.get(id)!)!;
        const card = rectOf('card:royale');
        const grande = rectOf('mode:royaleGrande');
        // O "Grande" mora dentro do card, com o alvo de toque mínimo.
        expect(grande.x, where).toBeGreaterThanOrEqual(card.x);
        expect(grande.x + grande.w, where).toBeLessThanOrEqual(card.x + card.w);
        expect(grande.y + grande.h, where).toBeLessThanOrEqual(card.y + card.h);
        expect(Math.min(grande.w, grande.h), where).toBeGreaterThanOrEqual(t.minTarget);
        // O card não passa da área útil (na Mais modos ele ficou mais alto).
        expect(card.y + card.h, where).toBeLessThanOrEqual(layout.content.y + layout.content.h + 1);
        // Pelo D-pad: do Bobo Royale para o Grande e de volta.
        expect(moveFocus(layout, 'mode:royale', page.toGrande), where).toBe('mode:royaleGrande');
        expect(moveFocus(layout, 'mode:royaleGrande', page.back), where).toBe('mode:royale');
        expect(reachable(layout, layout.focusable[0]!.id!).size, where).toBe(layout.focusable.length);
      }
    }
  });

  it('Oficina (M2, fase 5a): o pior card (nome longo, todas as regras) cabe e não encosta no Voltar', () => {
    const names = ['Sergeant Noodle the Grea', 'Jorge the Immortal 2', 'Tryhard Bob'];
    const tree = workshopScreen.build({
      groups: [
        { id: 'fav', titleKey: 'workshop.favorites', items: [{ id: 'a', label: names[0]! }], empty: '' },
        { id: 'mine', titleKey: 'workshop.mine', items: [], empty: t('workshop.empty') },
        {
          id: 'factory',
          titleKey: 'workshop.factory',
          items: names.map((label, i) => ({ id: `f${i}`, label })),
          empty: '',
        },
      ],
      selected: 'a',
      name: names[0]!,
      // As linhas do card de um bot com todas as regras (o `bot-card` agrupa em até 40 caracteres).
      lines: [
        'Habilidade: ajustada',
        'Inteligência N4 · Estrategista',
        'Reação 1200 ms · erro 10° · cabeça 100%',
        'Regras: 1000 de vida · dano ×0,25 ·',
        'velocidade ×0,5 ·',
        'só lança-foguetes, metralhadora ·',
        'munição infinita ·',
        'imune a tiro na cabeça ·',
        'explode ao morrer',
      ],
      note: t('workshop.deleteAsk', { name: names[0]! }),
      canEdit: true,
      canDelete: true,
      favorite: true,
      confirmDelete: true,
    });
    for (const target of [...WEB_TARGETS, ...SWITCH_TARGETS.slice(0, 2)]) {
      const layout = layoutFor(tree, target);
      expectNoOverflow(layout, target);
      expect(reachableScrolling(tree, target, layout.focusable[0]!.id!).size, `${target.name}: foco`).toBe(
        layout.focusable.length,
      );
      const rectOf = (id: string): Rect => layout.rects.get(layout.byId.get(id)!)!;
      expect(overlaps(rectOf('buttons'), rectOf('card')), `${target.name}: Voltar × card`).toBe(false);
      expect(overlaps(rectOf('bots'), rectOf('card')), `${target.name}: lista × card`).toBe(false);
    }
  });

  it('Laboratório (M2, fase 5b): as 5 abas, todos os rótulos e os valores mais longos cabem, alcançáveis', () => {
    const tabs: StringKey[] = ['lab.tab.skill', 'lab.tab.mind', 'lab.tab.persona', 'lab.tab.rules', 'lab.tab.name'];
    const labels = MENU_AND_EXTRA_KEYS.filter((k) => k.startsWith('lab.row.'));
    const values = [
      'Reserva infinita',
      'Strafe e pulo',
      'Vê através',
      'Da arma',
      'ajustada',
      '1200 ms',
      '900°/s',
      '100%',
      '×0,25',
    ];
    const rows: TabbedRow[] = labels.map((labelKey, i) => ({
      kind: 'option',
      id: `r${i}`,
      labelKey,
      value: values[i % values.length]!,
    }));
    rows.push({ kind: 'value', id: 'name', labelKey: 'lab.row.name', value: 'Sergeant Noodle the Grea' });
    rows.push({ kind: 'action', id: 'roll', label: { key: 'lab.roll' } });
    rows.push({ kind: 'text', id: 'hint', text: t('lab.mindHint'), dim: true });
    for (const note of ['', t('lab.discardAsk'), t('lab.typing')]) {
      const tree = labScreen.build({
        tabs,
        tab: 4,
        rows,
        summary: 'Sergeant Noodle the Grea · Estrategista · N4',
        note,
      });
      for (const target of [...WEB_TARGETS, ...SWITCH_TARGETS.slice(0, 2)]) {
        const layout = layoutFor(tree, target);
        expectNoOverflow(layout, target);
        expect(reachableScrolling(tree, target, layout.focusable[0]!.id!).size, `${target.name}: foco`).toBe(
          layout.focusable.length,
        );
      }
    }
  });

  it('Meu Bobo (M2, fase 6c): o painel à direita, com os nomes mais longos e as cores, cabe e anda pelo D-pad', () => {
    const tabs: StringKey[] = [
      'bobo.tab.ready',
      'bobo.tab.face',
      'bobo.tab.hair',
      'bobo.tab.extras',
      'bobo.tab.outfit',
    ];
    const labels: StringKey[] = [
      'bobo.row.preset',
      'bobo.row.preview',
      'bobo.row.skin',
      'bobo.row.brow',
      'bobo.row.headwear',
      'bobo.row.eyewear',
      'bobo.row.fabric',
      'bobo.row.gloves',
    ];
    const values = [
      'Camuflado deserto',
      'Máscara protetora',
      'Pintura de guerra',
      'Moicano espetado',
      'Dentes à mostra',
      'Time laranja',
      'Cinza-pedra',
      'Personalizado',
    ];
    const rows: TabbedRow[] = labels.map((labelKey, i) => ({
      kind: 'option',
      id: `r${i}`,
      labelKey,
      value: values[i]!,
      ...(i % 2 === 0 ? { swatch: 0x8d918c } : {}),
    }));
    rows.push({ kind: 'action', id: 'random', label: { key: 'bobo.row.random' } });
    const tree = buildTabbed({
      titleKey: 'menu.bobo',
      tabs,
      tab: 4,
      rows,
      summary: t('bobo.edited', { name: 'Black power' }),
      note: '',
      buttons: [
        { id: 'back', labelKey: 'menu.back', variant: 'secondary' },
        { id: 'undo', labelKey: 'bobo.undo', variant: 'secondary' },
      ],
      panel: true,
    });
    for (const target of [...WEB_TARGETS, ...SWITCH_TARGETS.slice(0, 2)]) {
      const layout = layoutFor(tree, target);
      expectNoOverflow(layout, target);
      expect(reachableScrolling(tree, target, layout.focusable[0]!.id!).size, `${target.name}: foco`).toBe(
        layout.focusable.length,
      );
    }
  });

  it('Gire o celular (M2, fase 4h): cabe no celular em retrato', () => {
    const portrait = [
      web('celular em retrato 750×1334 (DPR 2)', 750, 1334, 2, true),
      web('celular em retrato 360×640', 360, 640, 1, true),
    ];
    for (const target of portrait) expectNoOverflow(layoutFor(rotateScreen.build(null), target), target);
  });

  it('ajustes (as 7 abas): cabem nos 6 alvos da web e no Switch, alcançáveis pelo D-pad', () => {
    for (const target of [...WEB_TARGETS, ...SWITCH_TARGETS.slice(0, 2)]) {
      for (const tree of settingsFixtures()) {
        const layout = layoutFor(tree, target);
        expectNoOverflow(layout, target);
        expect(reachableScrolling(tree, target, layout.focusable[0]!.id!).size, `${target.name}: foco`).toBe(
          layout.focusable.length,
        );
        // Refino R3c: a frase de ajuda mais longa cabe na largura das linhas e não encosta no Voltar.
        const help = layout.byId.get('help')!;
        const helpRect = layout.rects.get(help)!;
        const back = layout.rects.get(layout.byId.get('back')!)!;
        expect(layout.texts.get(help)!.width, target.name).toBeLessThanOrEqual(800 * layout.scale + 0.5);
        expect(
          helpRect.y + helpRect.h <= back.y || helpRect.x + layout.texts.get(help)!.width <= back.x,
          target.name,
        ).toBe(true);
      }
    }
  });

  it('M9 (fase 3): a aba Times do Sandbox (o rótulo com o time, o nome com a cor) e o Salvar Cenário cabem', () => {
    const swatch = (i: number): number => TEAM_COLORS[i]! >>> 8;
    const team = { team: 'Laranja' };
    const wide = CUSTOM_NAME_VALUE_WIDTH;
    // O nome do time digitado vai a 15 caracteres (`TEAM_NAME_MAX` do game): os mais largos de cada jeito.
    for (const name of ['Os Bobos da Rua', 'MMMMMMMMMMMMMMM', 'WWWWWWWWWWWWWWW', 'ÇÃÕÊÂÁÉÍÓÚÀÔÜÑÆ']) {
      const tree = customMatchScreen.build({
        tabs: [
          'custom.tab.match',
          'custom.tab.teams',
          'custom.tab.players',
          'custom.tab.weapons',
          'custom.tab.mods',
          'custom.tab.hud',
        ],
        tab: 1,
        rows: [
          { id: 'teams', labelKey: 'custom.row.teams', value: '4' },
          { id: 'you', labelKey: 'custom.row.you', value: name, swatch: swatch(0), valueWidth: wide },
          {
            id: 'teamName0',
            labelKey: 'custom.row.teamName',
            labelParams: team,
            value: name,
            swatch: swatch(0),
            valueWidth: wide,
          },
          { id: 'bot0', labelKey: 'custom.row.teamBot', labelParams: team, value: 'Jorge the Immortal' },
          { id: 'count0', labelKey: 'custom.row.teamCount', labelParams: team, value: '12' },
          { id: 'teamHp0', labelKey: 'custom.row.teamHp', labelParams: team, value: '1000' },
          { id: 'teamArms0', labelKey: 'custom.row.teamArms', labelParams: team, value: 'Só metralhadora' },
          { id: 'objective', labelKey: 'custom.row.objective', value: 'Eliminação' },
        ],
        summary: 'Sandbox · Normal · 4×4×4×4 · Construto',
        note: 'Cenário salvo: Cenário 4×4×4×4 2',
        help: t('custom.help.teamHp'),
        scenario: true,
      });
      for (const target of [...WEB_TARGETS, ...SWITCH_TARGETS.slice(0, 2)]) {
        const layout = layoutFor(tree, target);
        expectNoOverflow(layout, target);
        expect(layout.texts.get(layout.byId.get('save')!)!.text, target.name).toBe('SALVAR CENÁRIO');
        expect(layout.texts.get(layout.byId.get('row:count0')!)!.text, target.name).toMatch(/^LARANJA: QUANTOS$/i);
        // O nome e o quadradinho da cor (que o `expectNoOverflow` não conta) cabem juntos entre as setas.
        for (const id of ['row:you', 'row:teamName0']) {
          const node = layout.byId.get(id)!;
          const r = layout.rects.get(node)!;
          const s = layout.scale;
          const between = (wide - 2 * OPTION.arrow) * s;
          const sw = Math.round(r.h * 0.4) + Math.round(OPTION.swatchGap * s);
          expect(layout.values.get(node)!.width + sw, `${target.name}: ${id} "${name}"`).toBeLessThanOrEqual(between);
        }
      }
    }
    // O sofá com 3 ou 4 times: o lado é o nome da cor.
    const couch = couchScreen.build({
      seats: [
        { device: 'Controle 1', side: null, disconnected: false },
        { device: 'Controle 2', side: 1, sideText: 'Laranja', disconnected: false, tune: 'Mira 1,2× · Y invertido' },
        { device: 'Controle 3', side: 3, sideText: 'Roxo', disconnected: false },
        { device: 'Controle 4', side: 0, sideText: 'Verde', disconnected: false },
      ],
      match: 'Sandbox · Normal · 4×4×4×4 · Construto',
      keyboardFree: false,
    });
    for (const target of [...SWITCH_TARGETS.slice(0, 4), WEB_TARGETS[0]!, WEB_TARGETS[4]!]) {
      expectNoOverflow(layoutFor(couch, target), target);
    }
  });

  it('M13 (Q3a): a ficha à direita das linhas da Personalizada cabe em toda tela (o nome de 24 letras e as linhas)', () => {
    for (const side of [
      {
        label: 'Mapa',
        sprite: 'map:construto',
        name: 'Estação Lunar',
        // As linhas já quebradas em até 30 letras (`wrapSideLines`, no `game`).
        lines: ['400 × 400 m · até 41 bobos', 'Gravidade da Lua · À noite', 'Armas no chão'],
      },
      {
        label: 'Bot',
        // O nome mais comprido do teste da Oficina (24 letras).
        name: 'Sergeant Noodle the Grea',
        lines: ['Habilidade: ajustada', 'Inteligência N4 · Estrategista', 'Reação 1050 ms · erro 10°', 'cabeça 100%'],
      },
    ]) {
      const tree = customMatchScreen.build({
        tabs: ['custom.tab.match', 'custom.tab.players', 'custom.tab.weapons', 'custom.tab.bots'],
        tab: 0,
        rows: [
          { id: 'mode', labelKey: 'quick.mode', value: 'Bobo Royale Grande' },
          { id: 'level', labelKey: 'custom.row.level', value: 'Sem bots de nível' },
        ],
        summary: 'Gun Game · Normal · 8 bobos · Construto · Ligados: Vampiro, Tudo explode +2',
        note: '',
        help: '',
        reset: true,
        side,
      });
      for (const target of [...WEB_TARGETS, ...SWITCH_TARGETS]) expectNoOverflow(layoutFor(tree, target), target);
    }
  });

  it('M13 (Q3a, revisão): com o "Tamanho da interface" ×1,1, a ficha estreita (211, linhas de 19 letras) ainda cabe', () => {
    const tree = customMatchScreen.build({
      tabs: ['custom.tab.match', 'custom.tab.players', 'custom.tab.weapons', 'custom.tab.bots'],
      tab: 0,
      rows: [{ id: 'mode', labelKey: 'quick.mode', value: 'Bobo Royale Grande' }],
      summary: 'Times · De boa · 4 contra 4 · Construto',
      note: '',
      help: '',
      side: {
        label: 'Mapa',
        sprite: 'map:archipelago',
        name: 'Arquipélago',
        lines: ['400 × 400 m', 'até 48 bobos', 'Gravidade da Lua', 'À noite · Armas no chão'.slice(0, 19)],
        width: 211,
      },
    });
    for (const target of [WEB_TARGETS[0]!, WEB_TARGETS[4]!, SWITCH_TARGETS[0]!]) {
      const layout = layoutTree(tree, { x: 0, y: 0, w: target.w, h: target.h }, 1.1, {
        fonts,
        minTextPx: target.minTextPx,
        minTarget: target.minTarget,
      });
      // Só a ficha (o resto da tela com ×1,1 é da frente da navegação): tudo dentro da área útil, à direita das linhas.
      const c = layout.content;
      const rows = layout.rects.get(layout.byId.get('rows')!)!;
      for (const node of layout.order) {
        if (node.id === undefined || !node.id.startsWith('side')) continue;
        const r = layout.rects.get(node)!;
        const w = layout.texts.get(node)?.width ?? r.w;
        expect(r.x, `${target.name}: ${node.id}`).toBeGreaterThanOrEqual(rows.x + rows.w);
        expect(r.x + w, `${target.name}: ${node.id}`).toBeLessThanOrEqual(c.x + c.w + 0.5);
      }
    }
  });

  it('M8 (fase 5, revisão): a frase de ajuda mais longa da Partida personalizada cabe na largura das linhas', () => {
    const longest = (Object.keys(STRINGS_EXTRA_PT_BR) as StringKey[])
      // M13 (Q3a): e a do Laboratório (a mesma linha embaixo das linhas).
      .filter((k) => k.startsWith('custom.help.') || k.startsWith('lab.help.'))
      .map((k) => t(k))
      .reduce((a, b) => (b.length > a.length ? b : a));
    const tree = customMatchScreen.build({
      tabs: ['custom.tab.match', 'custom.tab.players', 'custom.tab.weapons', 'custom.tab.bots'],
      tab: 3,
      rows: [{ id: 'director', labelKey: 'custom.row.director', value: 'Equilibrado' }],
      summary: 'Times · De boa · 4 contra 4 · Construto · Diretor ligado',
      note: '',
      help: longest,
    });
    for (const target of [...WEB_TARGETS, ...SWITCH_TARGETS.slice(0, 2)]) {
      const layout = layoutFor(tree, target);
      expectNoOverflow(layout, target);
      const help = layout.byId.get('help')!;
      expect(layout.texts.get(help)!.width, `${target.name}: ${longest}`).toBeLessThanOrEqual(800 * layout.scale + 0.5);
    }
  });
});

function list(w: number, h: number): DrawList {
  const l = createDrawList(8192);
  resetDrawList(l, w, h);
  return l;
}

/** Comandos dentro da superfície (o que está num recorte vale pelo recorte). */
function expectInside(l: DrawList, w: number, h: number, name: string): void {
  let depth = 0;
  for (const c of drawnCommands(l)) {
    if (c.op === DRAW_OP.clipPop) {
      depth--;
      continue;
    }
    if (depth > 0) continue;
    if (c.op === DRAW_OP.clipPush) depth++;
    expect(c.x, name).toBeGreaterThanOrEqual(-0.5);
    expect(c.y, name).toBeGreaterThanOrEqual(-0.5);
    expect(c.x + c.w, name).toBeLessThanOrEqual(w + 0.5);
    expect(c.y + c.h, name).toBeLessThanOrEqual(h + 0.5);
  }
}

describe('telas desenhadas direto com o atlas real', () => {
  it('loading: o nome do mapa cabe (encolhe se for longo) nos 6 alvos', () => {
    const m = createLoadingModel();
    for (const name of ['Construto', 'Construto do Bobo: Edição Estendida do Fim de Semana']) {
      m.mapName = name;
      for (const t of WEB_TARGETS) {
        const l = list(t.w, t.h);
        drawLoadingScreen(l, fonts, m, t.w, t.h, { minTextPx: t.minTextPx });
        expectInside(l, t.w, t.h, `${t.name}: ${name}`);
      }
    }
  });

  it('folha das fontes cabe em 1280×720, 640×360 e nos outros alvos', () => {
    for (const t of WEB_TARGETS) {
      const l = list(t.w, t.h);
      drawFontSpecimen(l, fonts, t.w, t.h);
      expectInside(l, t.w, t.h, t.name);
      expect(l.overflow).toBe(0);
    }
  });
});
