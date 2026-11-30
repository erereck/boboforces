import { pushRect, pushShape, type DrawList } from '../draw-list.ts';
import type { MsdfFont, UiFonts } from '../font.ts';
import { capHeightPx, fitTextPx, numberWidth, paintBar, paintNumber, paintText, textWidth } from '../paint.ts';
import type { StringKey } from '../strings.pt-BR.ts';
import { hasString, t, templateParts } from '../text.ts';
import { COLORS, MIN_TEXT, SCREEN_MARGIN, TYPE, uiScale } from '../tokens.ts';
import type { Insets } from '../tree.ts';

/**
 * Tela de LOADING do M1 (PLANO_M1 "loading cronometrado"; tecnico.md §15.4 e §24.2 item 13): o nome do mapa, a barra
 * total e uma barra por etapa (arquivos, texturas, luz, malha, navegação, skins, shaders: a ordem em que o loader do
 * `game` roda, a luz antes da malha), com o tempo de cada etapa já concluída — o mesmo cronômetro que vai para a linha
 * `loading_ms` do bench. Struct mutável: o `game` escreve o progresso entre as fatias do loading (sem alocar) e
 * desenha 1 frame por fatia.
 */
export const LOADING_STEPS = ['assets', 'textures', 'light', 'mesh', 'nav', 'skins', 'shaders'] as const;
export type LoadingStep = (typeof LOADING_STEPS)[number];

const STEP_KEYS: Readonly<Record<LoadingStep, StringKey>> = {
  assets: 'loading.step.assets',
  textures: 'loading.step.textures',
  mesh: 'loading.step.mesh',
  light: 'loading.step.light',
  nav: 'loading.step.nav',
  skins: 'loading.step.skins',
  shaders: 'loading.step.shaders',
};

/**
 * Peso inicial de cada etapa na barra total (ms estimados para o Switch, tecnico.md §24.1). O `game` pode trocar pelos
 * tempos medidos no último loading, para a barra andar no ritmo real.
 */
export const LOADING_DEFAULT_WEIGHTS: Readonly<Record<LoadingStep, number>> = {
  assets: 410,
  textures: 300,
  mesh: 1290,
  light: 820,
  nav: 150,
  skins: 90,
  shaders: 360,
};

export interface LoadingModel {
  /** Nome do mapa (literal do `map@1`, ex.: "Construto"); vazio = só "Carregando". */
  mapName: string;
  /** Progresso 0..1 de cada etapa, na ordem de `LOADING_STEPS`. */
  readonly progress: Float32Array;
  /** Peso de cada etapa na barra total. */
  readonly weights: Float32Array;
  /** Tempo de cada etapa concluída (ms; < 0 = ainda não terminou). */
  readonly ms: Float32Array;
  /** Etapa em andamento (índice em `LOADING_STEPS`; -1 = nenhuma). */
  current: number;
  /**
   * Dica de uma linha no rodapé (arte-ux.md §6.9); `null` = sem dica. M12 (fase 3): as dicas moram na tabela extra
   * (`loadingTipKey`) e giram (a cena sorteia e troca); antes de a tabela chegar, a chave não aparece crua (`hasString`).
   */
  tipKey: StringKey | null;
  /** M12 (fase 3): o resumo da partida embaixo do nome ("Times · Normal · 4 contra 4 · Construto"); `''` = sem linha. */
  summary: string;
  /** M12 (fase 3): as etapas com o tempo de cada uma (só com o F2 ou no bench); sem elas, o nome, o resumo e a barra. */
  details: boolean;
  /**
   * M13 (D): o card do modo da receita (`warfare.tdm`, `zombiesFortress`…; `''` = nenhum): as dicas são só as que
   * valem para ele (a do Bobo Zombies não aparece carregando um Todos contra todos).
   */
  mode: string;
  /** M13 (D): a posição da dica na lista do modo (`startLoadingTip`, `nextLoadingTip`). */
  tipIndex: number;
  /** M13 (D): a miniatura do mapa (`map:<id>`); `''` = sem a ficha embaixo da barra. */
  mapSprite: string;
  /** M13 (D): a ficha do mapa: o tamanho ("100 × 100 m, à noite") e o resumo ("Casa, terreiro, silos e celeiro"). */
  mapFacts: string;
  mapAbout: string;
  /** M13 (D): o nome do modo (o rótulo do 2º bloco da ficha) e a frase dele; `''` = sem o bloco. */
  modeName: string;
  modePitch: string;
}

/** M12 (fase 3): quantas dicas gerais a tabela extra tem (`loading.tip.1` a `loading.tip.<n>`). */
export const LOADING_TIP_COUNT = 12;

/**
 * M13 (D): onde cada dica vale: [o sufixo da chave `loading.tip.<sufixo>`, os cards]. `*` = todos; `-a b` = todos menos
 * a e b; `a b` = só esses (as dicas do modo, que vêm primeiro: a 1ª dica do loading sai delas). As chaves são montadas
 * (o `size-check` procura as chaves da tabela extra escritas por inteiro no JS do menu).
 */
const ZOMBIE_CARDS = 'zombies zombiesFortress zombiesArmed';
const NO_LEVELS = `-${ZOMBIE_CARDS} training`;
const LOADING_TIPS: readonly (readonly [string, string])[] = [
  ['1', NO_LEVELS],
  ['2', NO_LEVELS],
  ['3', '*'],
  ['4', '*'],
  ['5', NO_LEVELS],
  ['6', NO_LEVELS],
  ['7', ZOMBIE_CARDS],
  ['8', '*'],
  ['9', '*'],
  ['10', '-paintball'],
  ['11', '*'],
  ['12', '*'],
  ['zombies1', 'zombies zombiesFortress'],
  ['zombies2', ZOMBIE_CARDS],
  ['fortress', 'zombiesFortress'],
  ['armed', 'zombiesArmed'],
  ['strike1', 'strike'],
  ['strike2', 'strike'],
  ['royale', 'royale royaleGrande'],
  // RF (o Royale de faca).
  ['royaleKnife', 'royale royaleGrande'],
  ['royaleAmmo', 'royale royaleGrande'],
  ['paintball', 'paintball'],
  ['chaos', 'chaos'],
  ['jugg', 'juggernaut juggernautFixed'],
  ['infection', 'infection'],
  ['gunGame', 'gunGame'],
  ['domination', 'warfare.domination'],
  ['training', 'training'],
];

/** As listas já montadas por card (no máximo uma por card: o cache tem o tamanho do catálogo). */
const tipPools = new Map<string, { readonly keys: readonly StringKey[]; readonly own: number }>();

/**
 * M13 (D): as dicas que valem para o card `mode` (as dele primeiro, depois as gerais que valem para ele) e quantas são
 * dele. `''` = só as gerais de todo modo. Aloca na 1ª vez de cada card (o loading chama no começo, não por quadro).
 */
export function loadingTipPool(mode: string): { readonly keys: readonly StringKey[]; readonly own: number } {
  const cached = tipPools.get(mode);
  if (cached !== undefined) return cached;
  const own: StringKey[] = [];
  const general: StringKey[] = [];
  for (const [suffix, where] of LOADING_TIPS) {
    const key = `loading.tip.${suffix}` as StringKey;
    if (where === '*') general.push(key);
    else if (where.startsWith('-')) {
      if (!where.slice(1).split(' ').includes(mode)) general.push(key);
    } else if (where.split(' ').includes(mode)) own.push(key);
  }
  const pool = { keys: [...own, ...general], own: own.length };
  tipPools.set(mode, pool);
  return pool;
}

/**
 * M13 (D): a 1ª dica de um loading: sorteada pela semente entre as do modo (se ele tem) ou entre todas as que valem.
 * O loading do `game` (o chunk da cena chegando) e o da cena começam na mesma.
 */
export function startLoadingTip(model: LoadingModel, seed: number): void {
  const pool = loadingTipPool(model.mode);
  model.tipIndex = loadingTipIndex(seed) % Math.max(1, pool.own > 0 ? pool.own : pool.keys.length);
  model.tipKey = pool.keys[model.tipIndex] ?? null;
}

/** M13 (D): a próxima dica da lista do modo (dá a volta). */
export function nextLoadingTip(model: LoadingModel): void {
  const pool = loadingTipPool(model.mode);
  if (pool.keys.length === 0) return;
  model.tipIndex = (model.tipIndex + 1) % pool.keys.length;
  model.tipKey = pool.keys[model.tipIndex] ?? null;
}

/**
 * M12 (fase 3): a 1ª dica de um loading, sorteada pela semente da partida (um hash: sementes seguidas não andam de 3 em
 * 3 na lista). O loading do `game` (o chunk da cena chegando) e o da cena começam na mesma.
 */
export function loadingTipIndex(seed: number): number {
  return (Math.imul(seed | 0, 0x9e3779b1) >>> 16) % LOADING_TIP_COUNT;
}

/** M12 (fase 3): a chave da dica `i` (qualquer inteiro: dá a volta na lista). */
export function loadingTipKey(i: number): StringKey {
  const n = (((Math.trunc(i) % LOADING_TIP_COUNT) + LOADING_TIP_COUNT) % LOADING_TIP_COUNT) + 1;
  return `loading.tip.${n}` as StringKey;
}

export function createLoadingModel(): LoadingModel {
  const n = LOADING_STEPS.length;
  const weights = new Float32Array(n);
  for (let i = 0; i < n; i++) weights[i] = LOADING_DEFAULT_WEIGHTS[LOADING_STEPS[i] as LoadingStep];
  return {
    mapName: '',
    progress: new Float32Array(n),
    weights,
    ms: new Float32Array(n).fill(-1),
    current: -1,
    tipKey: null,
    summary: '',
    details: false,
    mode: '',
    tipIndex: 0,
    mapSprite: '',
    mapFacts: '',
    mapAbout: '',
    modeName: '',
    modePitch: '',
  };
}

/** Índice da etapa em `LOADING_STEPS`. */
export function loadingStepIndex(step: LoadingStep): number {
  return LOADING_STEPS.indexOf(step);
}

/** Fração total 0..1 (média dos progressos ponderada pelos pesos). */
export function loadingFraction(model: Readonly<LoadingModel>): number {
  let total = 0;
  let done = 0;
  for (let i = 0; i < model.weights.length; i++) {
    const w = Math.max(0, model.weights[i] as number);
    total += w;
    done += w * Math.min(1, Math.max(0, model.progress[i] as number));
  }
  return total > 0 ? done / total : 0;
}

/**
 * M13 (D): desenha a miniatura `id` (`map:<id>`) no retângulo (px reais). A frente dos sprites liga o desenho dela (a
 * página do atlas da UI); sem ele, a ficha mostra só a chapa com a moldura, do mesmo tamanho.
 */
export type LoadingSpriteDraw = (out: DrawList, id: string, x: number, y: number, w: number, h: number) => void;

export interface LoadingScreenOptions {
  /** Piso do texto em px reais (`MIN_TEXT`; padrão: o do celular). */
  readonly minTextPx?: number;
  readonly safeArea?: Insets;
  /** M13 (D): o desenho da miniatura do mapa (ver `LoadingSpriteDraw`). */
  readonly sprite?: LoadingSpriteDraw;
}

/**
 * Medidas em px de referência (1280×720). M13 (D): a miniatura do mapa a 4× (672×336, no máximo 58% da largura útil e
 * a altura que sobra até a dica) e a ficha a `infoGap` à direita dela.
 */
export const LOADING_METRICS = {
  barWidth: 520,
  barHeight: 10,
  stepBarWidth: 220,
  stepBarHeight: 4,
  gap: 16,
  shotWidth: 672,
  shotShare: 0.58,
  shotMinHeight: 90,
  infoGap: 40,
} as const;

interface LoadingTexts {
  readonly title: string;
  readonly steps: readonly string[];
  readonly waiting: string;
  readonly percent: readonly string[];
  readonly ms: readonly string[];
  readonly map: string;
}

let cachedTexts: LoadingTexts | null = null;

function loadingTexts(): LoadingTexts {
  if (cachedTexts) return cachedTexts;
  cachedTexts = {
    title: t('loading.title').toUpperCase(),
    steps: LOADING_STEPS.map((s) => t(STEP_KEYS[s])),
    waiting: t('loading.waiting'),
    percent: templateParts('loading.percent', ['value']),
    ms: templateParts('loading.ms', ['value']),
    map: t('loading.map').toUpperCase(),
  };
  return cachedTexts;
}

const mapCache = { source: '', text: '' };
/** M13 (D): o nome do modo em caixa alta (o rótulo do 2º bloco da ficha), refeito só quando muda. */
const modeCache = { source: '', text: '' };

/**
 * M13 (D): a ficha embaixo da barra (p05): a miniatura do mapa grande à esquerda e, à direita, O MAPA (tamanho e
 * resumo) e o modo (o nome e a frase). Cada linha encolhe até o piso para caber na coluna. Sem alocação.
 */
function drawMapCard(
  out: DrawList,
  hud: MsdfFont | null,
  model: Readonly<LoadingModel>,
  tx: LoadingTexts,
  left: number,
  right: number,
  top: number,
  bottom: number,
  s: number,
  floor: number,
  sprite: LoadingSpriteDraw | undefined,
): void {
  const L = LOADING_METRICS;
  const maxW = right - left;
  const gap = Math.max(4, Math.round(L.gap * s));
  const labelPx = Math.max(TYPE.label.size * s, floor);
  const bodyPx = Math.max(TYPE.body.size * s, floor);
  // A coluna da ficha leva a linha mais larga inteira (com o piso da TV no 4:3, o texto cresce): a miniatura fica com
  // o resto, até 4× e 58% da largura; pequena demais, ela sai e a ficha começa na margem.
  const infoGap = Math.round(L.infoGap * s);
  const need = Math.max(
    textWidth(hud, model.mapFacts, bodyPx),
    textWidth(hud, model.mapAbout, bodyPx),
    textWidth(hud, model.modePitch, bodyPx),
  );
  const room = Math.min(L.shotWidth * s, maxW * L.shotShare, (bottom - top) * 2, maxW - infoGap - need);
  const shotW = Math.floor(room / 2) * 2;
  const shotH = shotW / 2;
  const withShot = shotH >= L.shotMinHeight * s;
  if (withShot) {
    const edge = Math.max(1, Math.round(2 * s));
    pushRect(out, left, top, shotW, shotH, COLORS.chapa);
    // A miniatura inteira em 2:1 (a moldura vem por cima dela).
    if (sprite !== undefined && model.mapSprite !== '') sprite(out, model.mapSprite, left, top, shotW, shotH);
    pushShape(out, left, top, shotW, shotH, COLORS.linhaForte, 0, edge);
  }

  card.out = out;
  card.hud = hud;
  card.x = withShot ? left + shotW + infoGap : left;
  card.w = right - card.x;
  card.y = top;
  card.floor = floor;
  if (model.mapFacts !== '' || model.mapAbout !== '') {
    cardLine(tx.map, labelPx, COLORS.textoBaixo, TYPE.label.tracking, gap);
    cardLine(model.mapFacts, bodyPx, COLORS.texto, 0, gap * 0.75);
    cardLine(model.mapAbout, bodyPx, COLORS.textoBaixo, 0, gap * 2);
  }
  if (model.modeName !== '') {
    if (model.modeName !== modeCache.source) {
      modeCache.source = model.modeName;
      modeCache.text = model.modeName.toUpperCase();
    }
    cardLine(modeCache.text, labelPx, COLORS.textoBaixo, TYPE.label.tracking, gap);
    cardLine(model.modePitch, bodyPx, COLORS.texto, 0, gap * 0.75);
  }
  card.out = null;
}

/** A caneta da ficha (estado do módulo, como o logo: a linha não cria função por quadro). */
const card = { out: null as DrawList | null, hud: null as MsdfFont | null, x: 0, w: 0, y: 0, floor: 0 };

/** Uma linha da ficha na caneta: encolhe até o piso para caber na coluna e desce `after` px. */
function cardLine(text: string, px: number, color: number, tracking: number, after: number): void {
  if (text === '' || card.out === null) return;
  const fitted = fitTextPx(card.hud, text, px, tracking, card.w, card.floor);
  paintText(card.out, card.hud, text, card.x, card.y, fitted, color, tracking);
  card.y += Math.round(capHeightPx(card.hud, fitted) + after);
}

/**
 * Desenha a tela de loading em `width`×`height`, composta à esquerda como os menus (a direita fica para o fundo):
 * rótulo CARREGANDO, nome do mapa, o resumo da partida, barra total âmbar com a porcentagem e, com `details`, a lista
 * das etapas (concluída: tempo em ms; em andamento: barra; na fila: "Na fila"). Dica no rodapé. Sem alocação (o nome do mapa só vira caixa alta quando
 * muda).
 */
export function drawLoadingScreen(
  out: DrawList,
  fonts: UiFonts | null,
  model: Readonly<LoadingModel>,
  width: number,
  height: number,
  options: LoadingScreenOptions = {},
): void {
  const tx = loadingTexts();
  const L = LOADING_METRICS;
  const s = uiScale(width, height);
  const floor = options.minTextPx ?? MIN_TEXT.phone;
  const safe = options.safeArea;
  const display: MsdfFont | null = fonts?.display ?? null;
  const hud: MsdfFont | null = fonts?.hud ?? null;
  const left = Math.round(Math.max(SCREEN_MARGIN.x * s, safe?.left ?? 0));
  const right = Math.round(width - Math.max(SCREEN_MARGIN.x * s, safe?.right ?? 0));
  const top = Math.round(Math.max(SCREEN_MARGIN.y * s, safe?.top ?? 0));
  const bottom = Math.round(height - Math.max(SCREEN_MARGIN.y * s, safe?.bottom ?? 0));
  const gap = Math.max(4, Math.round(L.gap * s));
  const labelPx = Math.max(TYPE.label.size * s, floor);
  const titlePx = Math.max(TYPE.title.size * s, floor);
  const bodyPx = Math.max(TYPE.caption.size * s, floor);
  const capL = capHeightPx(hud, labelPx);
  const capB = capHeightPx(hud, bodyPx);
  const maxW = right - left;

  pushRect(out, 0, 0, Math.round(width), Math.round(height), COLORS.bunker);

  // Bloco de cima: CARREGANDO, nome do mapa, barra total e porcentagem.
  let y = top;
  paintText(out, hud, tx.title, left, y, labelPx, COLORS.textoBaixo, TYPE.label.tracking);
  y += Math.round(capL + gap);
  if (model.mapName !== '') {
    if (model.mapName !== mapCache.source) {
      mapCache.source = model.mapName;
      mapCache.text = model.mapName.toUpperCase();
    }
    // Nome longo (mapas do M2 não têm limite) encolhe para caber na largura útil, até o piso de leitura.
    const namePx = fitTextPx(display, mapCache.text, titlePx, TYPE.title.tracking, maxW, floor);
    paintText(out, display, mapCache.text, left, y, namePx, COLORS.texto, TYPE.title.tracking);
    y += Math.round(capHeightPx(display, namePx) + gap * 1.5);
  }
  if (model.summary !== '') {
    paintText(out, hud, model.summary, left, y, bodyPx, COLORS.textoBaixo);
    y += Math.round(capB + gap * 1.5);
  }
  const fraction = loadingFraction(model);
  const barW = Math.min(Math.round(L.barWidth * s), maxW);
  const barH = Math.max(4, Math.round(L.barHeight * s));
  paintBar(out, left, y, barW, barH, fraction, COLORS.linha, COLORS.acao);
  const percent = Math.floor(fraction * 100);
  let px = left + barW + gap;
  const percentW =
    textWidth(hud, tx.percent[0] as string, bodyPx) +
    numberWidth(hud, percent, 0, bodyPx) +
    textWidth(hud, tx.percent[1] as string, bodyPx);
  if (px + percentW > right) px = left;
  const percentY = px === left ? y + barH + gap / 2 : y + (barH - capB) / 2;
  px += paintText(out, hud, tx.percent[0] as string, px, percentY, bodyPx, COLORS.texto);
  px += paintNumber(out, hud, percent, 0, px, percentY, bodyPx, COLORS.texto);
  paintText(out, hud, tx.percent[1] as string, px, percentY, bodyPx, COLORS.texto);
  y = Math.round(Math.max(y + barH, percentY + capB) + gap * 2);

  // Etapas: rótulo | barra (em andamento) ou tempo (concluída) ou "Na fila".
  let labelColW = 0;
  for (let i = 0; i < tx.steps.length; i++)
    labelColW = Math.max(labelColW, textWidth(hud, tx.steps[i] as string, bodyPx));
  labelColW = Math.round(labelColW + gap * 1.5);
  const stepBarW = Math.max(0, Math.min(Math.round(L.stepBarWidth * s), maxW - labelColW));
  const stepBarH = Math.max(2, Math.round(L.stepBarHeight * s));
  const rowH = Math.round(capB + gap * 0.9);
  const capC = capB;
  const tipY = bottom - capC;
  const tip = model.tipKey !== null && hasString(model.tipKey) ? model.tipKey : null;
  const rowsBottom = tip !== null ? tipY - gap : bottom;
  // M13 (D): sem as etapas (o F2 e o bench ficam com elas), a ficha do mapa ocupa o meio da tela.
  if (!model.details && (model.mapSprite !== '' || model.modeName !== '')) {
    drawMapCard(out, hud, model, tx, left, right, y, rowsBottom - gap, s, floor, options.sprite);
  }
  for (let i = 0; model.details && i < LOADING_STEPS.length; i++) {
    if (y + capB > rowsBottom) break;
    const progress = Math.min(1, Math.max(0, model.progress[i] as number));
    const ms = model.ms[i] as number;
    const done = ms >= 0 || progress >= 1;
    const active = !done && (i === model.current || progress > 0);
    paintText(out, hud, tx.steps[i] as string, left, y, bodyPx, done || active ? COLORS.texto : COLORS.textoBaixo);
    const vx = left + labelColW;
    if (done && ms >= 0) {
      let x = vx;
      x += paintText(out, hud, tx.ms[0] as string, x, y, bodyPx, COLORS.ok);
      x += paintNumber(out, hud, Math.round(ms), 0, x, y, bodyPx, COLORS.ok);
      paintText(out, hud, tx.ms[1] as string, x, y, bodyPx, COLORS.ok);
    } else if (done) {
      paintBar(out, vx, y + (capB - stepBarH) / 2, stepBarW, stepBarH, 1, COLORS.linha, COLORS.ok);
    } else if (active) {
      paintBar(out, vx, y + (capB - stepBarH) / 2, stepBarW, stepBarH, progress, COLORS.linha, COLORS.acao);
    } else {
      paintText(out, hud, tx.waiting, vx, y, bodyPx, COLORS.textoBaixo);
    }
    y += rowH;
  }

  if (tip !== null) paintText(out, hud, t(tip), left, tipY, bodyPx, COLORS.textoBaixo);
}
