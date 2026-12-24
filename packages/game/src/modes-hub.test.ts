import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { presetLevel, type MatchRecipe, type PlatformFamily } from '@boboforces/format';
import { createRawInputState, type DeviceKind, type MenuInput } from '@boboforces/input';
import type { Platform } from '@boboforces/platform-api';
import {
  BUTTON,
  BUTTON_COMPACT,
  COMPOSED_CHARS,
  createDrawList,
  layoutTree,
  MIN_TEXT,
  MIN_TOUCH_TARGET,
  moveFocus,
  OPTION,
  parseFontPack,
  registerStrings,
  resetDrawList,
  STRINGS_EDITORS_PT_BR,
  STRINGS_EXTRA_PT_BR,
  STRINGS_ONLINE_PT_BR,
  type LayoutResult,
  type Rect,
  type UiNode,
} from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import type { UiFrame } from './menu.ts';
import { createModesHubFlow, type ModesHubFlow } from './modes-hub.ts';
import { moreModePreset } from './more-modes.ts';
import { roomPreset } from './online-presets.ts';
import { quickToPreset } from './quick-match.ts';
import { trainingPreset } from './training.ts';

registerStrings(STRINGS_EXTRA_PT_BR);
registerStrings(STRINGS_EDITORS_PT_BR);

const platformOf = (family: PlatformFamily, touch = false): Platform =>
  ({
    id: family === 'switch' ? 'switch' : 'web',
    features: { profileHint: family, touch, reducedMotion: false },
  }) as unknown as Platform;

function setup(recent: MatchRecipe[] = [], favorites: MatchRecipe[] = [], family: PlatformFamily = 'pc'): ModesHubFlow {
  const flow = createModesHubFlow({
    platform: platformOf(family),
    recent: () => recent,
    favorites: () => favorites,
    reduceMotion: () => true,
  });
  flow.open();
  return flow;
}

const UI: UiFrame = { width: 1280, height: 720, scale: 1, userScale: 1, options: {}, revision: 1 };
const raw = createRawInputState();
const list = createDrawList(16384);
const press = (action: string, device: DeviceKind | null = 'gamepad'): MenuInput =>
  ({ pressed: (x: string) => x === action, lastDevice: device }) as unknown as MenuInput;

function step(flow: ModesHubFlow, action = '', ui: UiFrame = UI, device: DeviceKind | null = 'gamepad') {
  resetDrawList(list, ui.width, ui.height);
  return flow.frame(press(action, device), raw, ui, list, 16);
}

const tdm = quickToPreset({ mode: 'warfare.tdm', map: 'port', level: 'sweaty', size: 6, minutes: 10 });

describe('M13 (C): a navegação do hub de Modos', { timeout: 60_000 }, () => {
  it('o foco abre no card da última partida, e a vitrine mostra ele', () => {
    const flow = setup([moreModePreset('gunGame')!, tdm]);
    step(flow);
    expect(flow.focusedId).toBe('hub:gunGame');
    expect(flow.focused?.id).toBe('gunGame');
    // Sem partida nenhuma: o 1º card (os Times).
    const fresh = setup();
    step(fresh);
    expect(fresh.focusedId).toBe('hub:warfare.tdm');
  });

  it('o D-pad anda pelos cards e a vitrine segue; para cima, o Continuar', () => {
    const flow = setup([tdm]);
    step(flow);
    expect(flow.focusedId).toBe('hub:warfare.tdm');
    step(flow, 'right');
    expect(flow.focusedId).toBe('hub:warfare.ffa');
    expect(flow.focused?.id).toBe('warfare.ffa');
    step(flow, 'left');
    step(flow, 'down');
    // M13 (E): o Gun Game abre a Festa (embaixo dos Times).
    expect(flow.focusedId).toBe('hub:gunGame');
    step(flow, 'up');
    step(flow, 'up');
    expect(flow.focusedId).toBe('hub:recent:0');
    // Mais para cima, o Voltar do cabeçalho (o caminho do toque e do mouse); a vitrine fica no último card.
    step(flow, 'up');
    expect(flow.focusedId).toBe('back');
    expect(flow.focused?.id).toBe('recent:0');
  });

  it('LB/RB pulam de fileira na mesma coluna (sem dar a volta nas pontas)', () => {
    // M13 (E): o Paintball é o 2º da Festa (o Gun Game a abre): a coluna 1 desce e sobe junto.
    const flow = setup([moreModePreset('paintball')!]);
    step(flow);
    expect(flow.focusedId).toBe('hub:paintball');
    step(flow, 'tabNext');
    expect(flow.focusedId).toBe('hub:zombiesArmed');
    step(flow, 'tabPrev');
    step(flow, 'tabPrev');
    expect(flow.focusedId).toBe('hub:warfare.ffa');
    step(flow, 'tabPrev');
    expect(flow.focusedId).toBe('hub:recent:0');
    step(flow, 'tabPrev');
    expect(flow.focusedId).toBe('hub:recent:0');
    for (let i = 0; i < 8; i++) step(flow, 'tabNext');
    expect(flow.focused?.category).toBe('ready');
  });

  it('A abre o briefing com o foco no COMEÇAR; A de novo começa a receita do card', () => {
    const flow = setup([moreModePreset('strike')!]);
    step(flow);
    expect(step(flow, 'confirm').kind).toBe('open');
    expect(flow.view).toBe('briefing');
    expect(flow.briefing?.id).toBe('strike');
    step(flow);
    expect(flow.focusedId).toBe('brief:start');
    const out = step(flow, 'confirm');
    expect(out).toEqual({ kind: 'play', recipe: flow.recipeFor('strike'), watch: false, entry: 'strike' });
  });

  it('o + começa o card com o foco na hora; a Personalizada e o Surpreenda-me abrem a tela deles', () => {
    const flow = setup([moreModePreset('chaos')!]);
    step(flow);
    expect(flow.start()).toEqual({ kind: 'play', recipe: flow.recipeFor('chaos'), watch: false, entry: 'chaos' });
    expect(flow.act('hub:custom')).toEqual({ kind: 'custom', recipe: null });
    expect(flow.start()).toEqual({ kind: 'custom', recipe: null });
    expect(flow.act('hub:surprise')).toEqual({ kind: 'surprise', play: false });
    expect(flow.start()).toEqual({ kind: 'surprise', play: true });
    expect(flow.view).toBe('hub');
  });

  it('o nível que segue: Pela vibe no briefing dos Times vale para o Gun Game, o BoboStrike e o Royale', () => {
    // Revisão: sem partida nenhuma, o nível da estreia (De boa).
    const flow = setup();
    step(flow);
    expect(flow.level).toBe('chill');
    flow.act('hub:warfare.tdm');
    flow.act('brief:row:level', -1);
    expect(flow.level).toBe('vibe');
    for (const id of ['warfare.tdm', 'gunGame', 'strike', 'royale', 'infection', 'sandbox']) {
      expect(presetLevel(flow.recipeFor(id)!), id).toBe('vibe');
    }
    // E segue depois de fechar e abrir de novo os Modos (na sessão).
    flow.open();
    expect(presetLevel(flow.recipeFor('paintball')!)).toBe('vibe');
    // O nível da última partida abre a sessão (antes, cada card entrava em Normal).
    expect(setup([tdm]).level).toBe('sweaty');
  });

  it('revisão: uma partida jogada fora do hub puxa o nível e as linhas do card dela', () => {
    const recent: MatchRecipe[] = [tdm];
    const flow = createModesHubFlow({ platform: platformOf('pc'), recent: () => recent, favorites: () => [] });
    flow.open();
    flow.act('hub:warfare.tdm');
    flow.act('brief:row:minutes', 1);
    expect(flow.settingsOf('warfare.tdm')!.minutes).toBe(15);
    // A Personalizada (ou o JOGAR, ou o sofá) jogou uns Times 2 contra 2 Tryhard no Canteiro.
    recent.unshift(quickToPreset({ mode: 'warfare.tdm', map: 'construction', level: 'tryhard', size: 2, minutes: 3 }));
    flow.open();
    expect(flow.level).toBe('tryhard');
    expect(flow.settingsOf('warfare.tdm')).toEqual({ map: 'construction', level: 'tryhard', size: 2, minutes: 3 });
    expect(presetLevel(flow.recipeFor('gunGame')!)).toBe('tryhard');
    // Sem partida nova, o que foi escolhido fica.
    flow.act('hub:warfare.tdm');
    flow.act('brief:row:level', -1);
    flow.open();
    expect(flow.level).toBe('sweaty');
    // Uma partida sem bots de nível (o Bobo Zombies) não mexe no nível.
    recent.unshift(moreModePreset('zombiesFortress')!);
    flow.open();
    expect(flow.level).toBe('sweaty');
  });

  it('revisão: no sofá, a linha Bots usa o teto do perfil com os assentos de agora', () => {
    let seats = 1;
    const flow = createModesHubFlow({
      platform: platformOf('switch'),
      recent: () => [quickToPreset({ mode: 'warfare.tdm', map: 'construto', level: 'normal', size: 12, minutes: 5 })],
      favorites: () => [],
      seats: () => seats,
    });
    flow.open();
    expect(flow.settingsOf('warfare.tdm')!.size).toBe(12);
    seats = 4;
    // Switch com 3 ou 4 vistas: 12 bots, 6 contra 6.
    expect(flow.settingsOf('warfare.tdm')!.size).toBe(6);
    const r = flow.recipeFor('warfare.tdm')!;
    expect(r.teams[0]!.bots[0]!.count + r.teams[1]!.bots[0]!.count).toBeLessThanOrEqual(12);
    flow.act('hub:warfare.tdm');
    flow.act('brief:row:size', 1);
    expect(flow.settingsOf('warfare.tdm')!.size).toBe(6);
  });

  it('as linhas ficam guardadas por card; os Times abrem como a última partida deles', () => {
    const flow = setup([tdm]);
    expect(flow.settingsOf('warfare.tdm')).toEqual({ map: 'port', level: 'sweaty', size: 6, minutes: 10 });
    flow.act('hub:warfare.tdm');
    flow.act('brief:row:minutes', 1);
    flow.act('brief:back');
    expect(flow.view).toBe('hub');
    expect(flow.settingsOf('warfare.tdm')!.minutes).toBe(15);
    // LB/RB no briefing trocam o mapa.
    flow.act('hub:warfare.tdm');
    flow.tab(1);
    expect(flow.settingsOf('warfare.tdm')!.map).toBe('moonbase');
  });

  it('VOLTAR, ASSISTIR (o Aquário daquela partida) e PERSONALIZAR', () => {
    const flow = setup([tdm]);
    step(flow);
    step(flow, 'confirm');
    expect(flow.view).toBe('briefing');
    expect(step(flow, 'back').kind).toBe('open');
    expect(flow.view).toBe('hub');
    expect(flow.focusedId).toBe('hub:warfare.tdm');
    expect(step(flow, 'back').kind).toBe('back');
    flow.act('hub:warfare.tdm');
    expect(flow.act('brief:watch')).toMatchObject({ kind: 'play', watch: true, recipe: flow.recipeFor('warfare.tdm') });
    expect(flow.act('brief:custom')).toEqual({ kind: 'custom', recipe: flow.recipeFor('warfare.tdm') });
    // O Bobo Training não tem o ASSISTIR nem (revisão) o PERSONALIZAR: a Personalizada o levaria para os recentes.
    flow.act('brief:back');
    flow.act('hub:training');
    expect(flow.act('brief:watch')).toEqual({ kind: 'open' });
    expect(flow.act('brief:custom')).toEqual({ kind: 'open' });
    step(flow);
    const ids = flow.layout!.focusable.map((b) => b.id);
    expect(ids).toEqual(['brief:row:map', 'brief:back', 'brief:start']);
    expect(flow.recipeFor('training')).toEqual(trainingPreset());
  });

  it('revisão: com o foco no Voltar, nenhum card fica cheio (só o foco é âmbar)', () => {
    const flow = setup([tdm]);
    step(flow);
    const variant = (): string | undefined => {
      const node = flow.layout!.byId.get('hub:warfare.tdm');
      return node?.kind === 'button' ? node.variant : undefined;
    };
    expect(variant()).toBe('primary');
    step(flow, 'up');
    step(flow, 'up');
    expect(flow.focusedId).toBe('back');
    expect(variant()).toBe('secondary');
    for (const b of flow.layout!.focusable) if (b.id !== 'back') expect(b.variant, b.id).toBe('secondary');
    expect(flow.focused?.id).toBe('recent:0');
  });

  it('o foco fica onde estava ao reabrir; uma partida nova o leva ao card dela', () => {
    const recent: MatchRecipe[] = [tdm];
    const flow = createModesHubFlow({ platform: platformOf('pc'), recent: () => recent, favorites: () => [] });
    flow.open();
    step(flow);
    step(flow, 'down');
    expect(flow.focusedId).toBe('hub:gunGame');
    flow.open();
    step(flow);
    expect(flow.focusedId).toBe('hub:gunGame');
    recent.unshift(moreModePreset('royale')!);
    flow.open();
    step(flow);
    expect(flow.focusedId).toBe('hub:royale');
  });

  it('M13 (E): o foco pedido na abertura (o "Outro modo" e o card que a sala escolheu da última vez)', () => {
    const flow = setup([tdm]);
    flow.open({ focus: moreModePreset('royale')! });
    step(flow);
    expect(flow.focusedId).toBe('hub:royale');
    expect(flow.focused?.id).toBe('royale');
    // O id da entrada vale mais que a receita; um id que não existe cai no card da receita.
    flow.open({ focusId: 'strike', focus: tdm });
    step(flow);
    expect(flow.focusedId).toBe('hub:strike');
    flow.open({ focusId: 'nada', focus: moreModePreset('chaos')! });
    step(flow);
    expect(flow.focusedId).toBe('hub:chaos');
    // Sem pedido e sem partida nova, onde estava.
    flow.open();
    step(flow);
    expect(flow.focusedId).toBe('hub:chaos');
  });

  it('M13 (E): o hub da sala: os cards dela, "Usar na sala" sem o ASSISTIR, e as receitas da sala', () => {
    registerStrings(STRINGS_ONLINE_PT_BR);
    const flow = createModesHubFlow({
      platform: platformOf('pc'),
      recent: () => [moreModePreset('infection')!, tdm],
      favorites: () => [],
      reduceMotion: () => true,
      room: true,
    });
    flow.open({ focusId: 'x1' });
    step(flow);
    expect(flow.focusedId).toBe('hub:x1');
    // O Continuar só com o que a sala joga (o Infection fica de fora); da Festa, só o Gun Game (M14); nem o Bobo Training.
    expect(flow.sections.map((s) => s.category)).toEqual([
      'continue',
      'classics',
      'party',
      'survival',
      'create',
      'ready',
    ]);
    expect(flow.sections[2]!.entries.map((e) => e.id)).toEqual(['gunGame']);
    expect(flow.sections[0]!.entries.map((e) => e.recipe)).toEqual([tdm]);
    expect(flow.layout!.byId.get('heading')).toMatchObject({ text: { key: 'online.match.title' } });
    // As receitas da sala: o X1 no Ringue, o Bobo Zombies coop com os 3 de apoio, o Royale em duplas.
    expect(flow.recipeFor('x1')).toEqual(roomPreset('x1'));
    expect(flow.recipeFor('zombies')).toEqual(roomPreset('zombies'));
    expect(flow.recipeFor('royale')!.royale).toEqual({ squad: 'duo' });
    // O briefing: sem o ASSISTIR, o COMEÇAR é "Usar na sala" (e devolve a receita com o card).
    expect(step(flow, 'confirm').kind).toBe('open');
    step(flow);
    const ids = flow.layout!.focusable.map((b) => b.id);
    expect(ids).not.toContain('brief:watch');
    expect(flow.layout!.byId.get('brief:start')).toMatchObject({ text: { key: 'custom.useInRoom' } });
    expect(flow.act('brief:watch')).toEqual({ kind: 'open' });
    expect(flow.act('brief:start')).toEqual({ kind: 'play', recipe: roomPreset('x1'), watch: false, entry: 'x1' });
    // A Personalizada (a da sala, no `game`) e o Surpreenda-me (o + sorteia na hora).
    flow.act('brief:back');
    expect(flow.act('hub:custom')).toEqual({ kind: 'custom', recipe: null });
    flow.act('hub:surprise');
    expect(flow.start()).toEqual({ kind: 'surprise', play: true });
  });

  it('M13 (E, revisão): na sala, o nível é o das receitas dela (Normal), sem seguir as partidas solo', () => {
    registerStrings(STRINGS_ONLINE_PT_BR);
    const tryhard = quickToPreset({ mode: 'warfare.tdm', map: 'construto', level: 'tryhard', size: 4, minutes: 5 });
    for (const recent of [[tryhard], []]) {
      const flow = createModesHubFlow({
        platform: platformOf('pc'),
        recent: () => recent,
        favorites: () => [],
        room: true,
      });
      flow.open({ focusId: 'x1', focus: tryhard });
      expect(flow.level, `${recent.length} recentes`).toBe('normal');
      expect(presetLevel(flow.recipeFor('x1')!)).toBe('normal');
      expect(presetLevel(flow.recipeFor('warfare.tdm')!)).toBe('normal');
      // O que o host escolhe num briefing da sala segue entre os cards dela (e numa abertura nova).
      flow.act('hub:x1');
      flow.act('brief:row:level', 1);
      expect(presetLevel(flow.recipeFor('warfare.ffa')!)).toBe('sweaty');
      flow.open({ focusId: 'x1', focus: tryhard });
      expect(flow.level).toBe('sweaty');
    }
  });

  it('M13 (E, revisão): a linha Bots da sala usa o teto de host do aparelho (no celular, 8), não o do jogo sozinho', () => {
    registerStrings(STRINGS_ONLINE_PT_BR);
    const flow = createModesHubFlow({
      platform: platformOf('mobile'),
      recent: () => [],
      favorites: () => [],
      room: true,
    });
    flow.open();
    flow.act('hub:warfare.ffa');
    for (let i = 0; i < 20; i++) flow.act('brief:row:size', 1);
    expect(flow.settingsOf('warfare.ffa')!.size).toBe(8);
    // O hub do jogo sozinho no celular vai até o teto dele (12).
    const solo = createModesHubFlow({ platform: platformOf('mobile'), recent: () => [], favorites: () => [] });
    solo.open();
    solo.act('hub:warfare.ffa');
    for (let i = 0; i < 20; i++) solo.act('brief:row:size', 1);
    expect(solo.settingsOf('warfare.ffa')!.size).toBe(12);
  });
});

// --- o layout com o atlas real (como o `fonts-in-use` do `ui`) ---

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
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
  readonly family: PlatformFamily;
  readonly userScale?: number;
}

const web = (name: string, w: number, h: number, dpr = 1, touch = false, family: PlatformFamily = 'pc'): Target => ({
  name,
  w,
  h,
  minTextPx: MIN_TEXT.phone * dpr,
  minTarget: touch ? MIN_TOUCH_TARGET * Math.max(1, dpr) : 0,
  family,
});

const TARGETS: readonly Target[] = [
  web('web 1280×720', 1280, 720),
  web('web 640×360', 640, 360),
  web('web 1920×1080', 1920, 1080),
  web('web 4:3 1024×768', 1024, 768),
  web('web 4:3 960×720', 960, 720),
  web('celular 1334×750 (DPR 2)', 1334, 750, 2, true, 'mobile'),
  web('toque 640×360 (DPR 1)', 640, 360, 1, true, 'mobile'),
  web('celular 844×390 (DPR 3)', 2532, 1170, 3, true, 'mobile'),
  { ...web('UI ×1,3 1280×720', 1280, 720), userScale: 1.3 },
  { name: 'Switch 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0, family: 'switch' },
  { name: 'Switch dock 1920×1080', w: 1920, h: 1080, minTextPx: MIN_TEXT.tv, minTarget: 0, family: 'switch' },
  { name: 'Switch 4:3 960×720', w: 960, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0, family: 'switch' },
];

const uiOf = (t: Target): UiFrame => ({
  width: t.w,
  height: t.h,
  scale: Math.min(t.w / 1280, t.h / 720) * (t.userScale ?? 1),
  userScale: t.userScale ?? 1,
  options: { fonts, minTextPx: t.minTextPx, minTarget: t.minTarget },
  revision: 1,
});

/** As últimas e os favoritos do pior caso: nomes dados longos (cortados no card), o Gun Game, a Fortaleza. */
const WORST_RECENT: MatchRecipe[] = [
  moreModePreset('zombiesArmed')!,
  { ...tdm, name: 'Sexta-feira no Porto com a turma toda' },
  moreModePreset('gunGame')!,
  moreModePreset('zombiesFortress')!,
  moreModePreset('juggernautFixed')!,
];
const WORST_FAVORITES: MatchRecipe[] = [
  { ...tdm, name: 'Favorito com um nome bem comprido' },
  { ...moreModePreset('paintball')!, name: 'Tinta' },
];

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function within(r: Rect, c: Rect, slack = 1): boolean {
  return r.x >= c.x - slack && r.y >= c.y - slack && r.x + r.w <= c.x + c.w + slack && r.y + r.h <= c.y + c.h + slack;
}

/** Nenhum texto sai da área útil (ou da janela da lista), todo glifo existe, o botão cabe o texto e o alvo mínimo. */
function expectFits(l: LayoutResult, t: Target, where: string): void {
  const c = l.content;
  for (const node of l.order) {
    const r = l.rects.get(node) as Rect;
    const text = l.texts.get(node);
    for (const resolved of [text, l.values.get(node)]) {
      if (!resolved) continue;
      const font = fonts[resolved.font];
      const missing = [...resolved.text.replace(/./gu, (ch) => COMPOSED_CHARS[ch] ?? ch)].filter(
        (ch) => font.glyphIndex(ch.codePointAt(0)!) < 0,
      );
      expect(missing, `${where} ${t.name}: "${resolved.text}"`).toEqual([]);
      expect(resolved.px, `${where} ${t.name}: "${resolved.text}"`).toBeGreaterThanOrEqual(t.minTextPx - 0.01);
    }
    const clip = l.clips.get(node);
    const box = clip ?? c;
    if (node.kind === 'text' && text) {
      const ink = { x: r.x, y: r.y, w: text.width, h: text.height };
      if (clip) expect(ink.x + ink.w, `${where} ${t.name}: "${text.text}"`).toBeLessThanOrEqual(clip.x + clip.w + 1);
      else expect(within(ink, box), `${where} ${t.name}: "${text.text}" ${JSON.stringify(ink)}`).toBe(true);
    }
    if (node.kind === 'button') {
      const label = `${where} ${t.name}: ${node.id ?? ''}`;
      expect(Math.min(r.w, r.h), label).toBeGreaterThanOrEqual(t.minTarget - 0.5);
      if (!clip) expect(within(r, c), `${label} ${JSON.stringify(r)}`).toBe(true);
      if (text && text.text !== '') {
        const valueW = node.value !== undefined ? (node.valueWidth ?? OPTION.valueWidth) * l.scale : 0;
        const padX = node.compact ? BUTTON_COMPACT.padX : BUTTON.padX;
        const room = r.w - 2 * padX * l.scale - (valueW > 0 ? valueW + 16 * l.scale : 0);
        expect(text.width, `${label} "${text.text}"`).toBeLessThanOrEqual(room + 0.5);
        const value = l.values.get(node);
        if (value) {
          const between = node.valueOnly ? valueW : valueW - 2 * OPTION.arrow * l.scale;
          expect(value.width, `${label} valor "${value.text}"`).toBeLessThanOrEqual(between + 0.5);
        }
      }
    }
  }
}

/** Revisão: o nome do briefing não passa por baixo das dicas do canto (o nome longo no Switch 4:3). */
function expectNameClear(l: LayoutResult, t: Target, where: string): void {
  const name = l.byId.get('briefName')!;
  const r = l.rects.get(name)!;
  const ink = { x: r.x, y: r.y, w: l.texts.get(name)!.width, h: r.h };
  const hints = l.rects.get(l.byId.get('briefHints')!)!;
  if (hints.w > 0) expect(overlaps(ink, hints), `${t.name}: ${where} nome × dicas`).toBe(false);
}

/** O texto de cada card fica dentro dele (o nome na faixa, a etiqueta na miniatura). */
function expectCardsFit(l: LayoutResult, t: Target): void {
  const leaves = (node: UiNode, out: UiNode[]): UiNode[] => {
    if (node.kind === 'text') out.push(node);
    for (const child of 'children' in node ? (node.children ?? []) : []) leaves(child, out);
    return out;
  };
  let cards = 0;
  for (const node of l.order) {
    if (node.kind !== 'box' || !node.id?.startsWith('card:')) continue;
    cards++;
    const card = l.rects.get(node) as Rect;
    for (const leaf of leaves(node, [])) {
      const r = l.rects.get(leaf) as Rect;
      const text = l.texts.get(leaf)!;
      const ink = { x: r.x, y: r.y, w: text.width, h: text.height };
      expect(within(ink, card, 0.5), `${t.name}: "${text.text}" no ${node.id}`).toBe(true);
    }
  }
  expect(cards).toBeGreaterThan(20);
}

/** Os focáveis que o D-pad alcança, refazendo o layout a cada foco (a janela da lista anda junto). */
function reachable(root: UiNode, t: Target, start: string): Set<string> {
  const scrollState = new Map<string, number>();
  const at = (id: string): LayoutResult =>
    layoutTree(root, { x: 0, y: 0, w: t.w, h: t.h }, t.userScale ?? 1, {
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

function layoutFlow(t: Target): ModesHubFlow {
  const flow = createModesHubFlow({
    platform: platformOf(t.family, t.minTarget > 0),
    recent: () => WORST_RECENT,
    favorites: () => WORST_FAVORITES,
    reduceMotion: () => false,
  });
  flow.open();
  return flow;
}

// Revisão: as varreduras de layout (12 alvos × as telas) passam dos 5 s com as frentes rodando juntas.
describe('M13 (C): o hub e o briefing cabem nos alvos (atlas real)', { timeout: 60_000 }, () => {
  it('revisão: um nome de 40 letras em foco cabe na vitrine e no título do briefing (cortado com "…")', () => {
    const long = { ...tdm, name: 'Uma partida de nome muito comprido mesmo' };
    expect(long.name).toHaveLength(40);
    const switch43 = TARGETS.find((x) => x.name === 'Switch 4:3 960×720')!;
    for (const t of [TARGETS.find((x) => x.userScale !== undefined)!, TARGETS[0]!, TARGETS[1]!, switch43]) {
      const ui = uiOf(t);
      const flow = createModesHubFlow({
        platform: platformOf(t.family),
        recent: () => [],
        favorites: () => [long],
        reduceMotion: () => true,
      });
      flow.open();
      step(flow, '', ui);
      expect(flow.focusedId).toBe('hub:fav:0');
      const s = flow.showcaseLayout!;
      expectFits(s, t, 'vitrine longa');
      const name = s.texts.get(s.byId.get('showcaseName')!)!;
      const info = s.rects.get(s.byId.get('showcaseInfo')!)!;
      expect(name.text.endsWith('…'), `${t.name}: ${name.text}`).toBe(true);
      expect(s.rects.get(s.byId.get('showcaseName')!)!.x + name.width, t.name).toBeLessThanOrEqual(info.x + info.w + 1);
      flow.act('hub:fav:0');
      step(flow, '', ui);
      expectFits(flow.layout!, t, 'briefing longo');
      expectNameClear(flow.layout!, t, 'briefing longo');
    }
  });

  it('o hub: os cards, as fileiras e o cabeçalho cabem; tudo alcançável pelo D-pad; a vitrine na reserva dela', () => {
    for (const t of TARGETS) {
      const ui = uiOf(t);
      for (const device of ['gamepad', 'keyboardMouse', 'touch'] as const) {
        const flow = layoutFlow(t);
        step(flow, '', ui, device);
        const l = flow.layout!;
        expectFits(l, t, `hub (${device})`);
        expectCardsFit(l, t);
        // Todo card do catálogo está na tela e o D-pad chega em todos, a partir do foco inicial.
        const cardIds = l.focusable.map((b) => b.id!).filter((id) => id.startsWith('hub:'));
        const total = flow.sections.reduce((n, s) => n + s.entries.length, 0);
        expect(cardIds.length, t.name).toBe(total);
        const seen = reachable(l.order[0]!, t, flow.focusedId!);
        for (const id of [...cardIds, 'back']) expect(seen.has(id), `${t.name}: ${id}`).toBe(true);
        // A vitrine fica na reserva (largura da área útil, altura da reserva) e não passa do texto.
        const s = flow.showcaseLayout!;
        expectFits(s, t, `vitrine (${device})`);
        const slot = l.rects.get(l.byId.get('showcaseSlot')!)!;
        const frame = s.rects.get(s.byId.get('showcaseFrame')!)!;
        expect(frame.y, t.name).toBe(slot.y);
        for (const node of s.order) {
          const r = s.rects.get(node)!;
          if (node.kind === 'text' || node.kind === 'sprite' || node.id === 'showcaseFrame') {
            const ink = node.kind === 'text' ? { ...r, w: s.texts.get(node)!.width } : r;
            expect(
              within(ink, { ...slot, x: s.content.x, w: s.content.w }),
              `${t.name}: vitrine ${node.id ?? ''}`,
            ).toBe(true);
          }
        }
        // As fileiras ficam abaixo da vitrine.
        const rows = l.rects.get(l.byId.get('hubRows')!)!;
        expect(rows.y, t.name).toBeGreaterThanOrEqual(slot.y + slot.h);
      }
    }
  });

  it('o hub põe 6 cards por fileira em 1280×720 e 5 no piso de 13 px do 640×360 ("Todos contra todos" inteiro)', () => {
    const perRow = (t: Target): number => {
      const flow = layoutFlow(t);
      step(flow, '', uiOf(t));
      return flow.layout!.byId.get('line:classics:0')!.kind === 'row'
        ? (flow.layout!.byId.get('line:party:0') as { children: readonly UiNode[] }).children.length
        : 0;
    };
    expect(perRow(TARGETS[0]!)).toBe(6);
    expect(perRow(TARGETS[1]!)).toBe(5);
    const flow = layoutFlow(TARGETS[1]!);
    step(flow, '', uiOf(TARGETS[1]!));
    const name = flow.layout!.byId.get('name:warfare.ffa')!;
    expect(flow.layout!.texts.get(name)!.text).toBe('Todos contra todos');
  });

  it('o briefing de cada card cabe: a imagem, a tira, as linhas e os 4 botões, sem sobrepor; tudo no D-pad', () => {
    for (const t of TARGETS) {
      const ui = uiOf(t);
      const flow = layoutFlow(t);
      step(flow, '', ui, 'gamepad');
      for (const section of flow.sections) {
        for (const e of section.entries) {
          if (e.kind !== 'mode' && e.kind !== 'recipe') continue;
          flow.act(`hub:${e.id}`);
          // O pior valor de cada linha: andar pelas linhas até a ponta mais comprida não muda o layout.
          step(flow, '', ui, 'gamepad');
          const l = flow.layout!;
          const where = `briefing ${e.id}`;
          expectFits(l, t, where);
          expectNameClear(l, t, where);
          const buttons = l.rects.get(l.byId.get('buttons')!)!;
          for (const id of ['left', 'right']) {
            const r = l.rects.get(l.byId.get(id)!)!;
            expect(overlaps(r, buttons), `${t.name}: ${where} ${id} × botões`).toBe(false);
            expect(within(r, l.content), `${t.name}: ${where} ${id}`).toBe(true);
          }
          const seen = reachable(l.order[0]!, t, 'brief:start');
          for (const b of l.focusable) expect(seen.has(b.id!), `${t.name}: ${where} ${b.id!}`).toBe(true);
          flow.act('brief:back');
        }
      }
    }
  });

  it('M13 (E): o hub da sala e o briefing dela ("Usar na sala") cabem; tudo alcançável pelo D-pad', () => {
    registerStrings(STRINGS_ONLINE_PT_BR);
    for (const t of TARGETS) {
      if (t.family === 'switch') continue;
      const ui = uiOf(t);
      const flow = createModesHubFlow({
        platform: platformOf(t.family, t.minTarget > 0),
        recent: () => WORST_RECENT,
        favorites: () => WORST_FAVORITES,
        reduceMotion: () => true,
        room: true,
      });
      flow.open();
      step(flow, '', ui, 'gamepad');
      const l = flow.layout!;
      expectFits(l, t, 'hub da sala');
      const seen = reachable(l.order[0]!, t, flow.focusedId!);
      for (const b of l.focusable) expect(seen.has(b.id!), `${t.name}: sala ${b.id!}`).toBe(true);
      for (const section of flow.sections) {
        for (const e of section.entries) {
          if (e.kind === 'custom' || e.kind === 'surprise') continue;
          flow.act(`hub:${e.id}`);
          step(flow, '', ui, 'gamepad');
          expectFits(flow.layout!, t, `briefing da sala ${e.id}`);
          const inBrief = reachable(flow.layout!.order[0]!, t, 'brief:start');
          for (const b of flow.layout!.focusable) expect(inBrief.has(b.id!), `${t.name}: ${e.id} ${b.id!}`).toBe(true);
          flow.act('brief:back');
        }
      }
    }
  });

  it('o briefing com os valores mais compridos de cada linha cabe (o mapa, os bots, a duração)', () => {
    for (const t of TARGETS) {
      const ui = uiOf(t);
      for (const id of ['warfare.tdm', 'zombies', 'infection', 'gunGame']) {
        const flow = layoutFlow(t);
        step(flow, '', ui);
        flow.act(`hub:${id}`);
        const entry = flow.briefing!;
        for (const row of entry.rows) {
          for (let k = 0; k < 12; k++) {
            flow.act(`brief:row:${row}`, 1);
            step(flow, '', ui);
            expectFits(flow.layout!, t, `briefing ${id} ${row}`);
          }
        }
      }
    }
  });
});
