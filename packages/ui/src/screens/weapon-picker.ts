import { pushRect, pushShape, type DrawList } from '../draw-list.ts';
import type { MsdfFont } from '../font.ts';
import { capHeightPx, paintBar, paintText, textWidth } from '../paint.ts';
import { COLORS } from '../tokens.ts';

/**
 * M14 (E): o seletor de arma da tela da morte, em dois passos (classe → arma). O `game` preenche o modelo (a lógica em
 * `scene/weapon-picker.ts`) e a HUD o desenha de um destes jeitos, pelo espaço da vista:
 * - **em volta do anel** (`drawPickerSides`): as classes no anel da primária, em volta da contagem; à direita, as armas
 *   da classe e a ficha da escolhida; à esquerda, as três escolhas de agora e as usadas há pouco;
 * - **empilhado** (`drawPickerStack`): as vistas baixas, o sofá e o celular: a fileira das classes, a das armas, a ficha
 *   e as escolhas de agora, de cima para baixo. O que não cabe sai na ordem do `STACK_LEVELS` (as armas nunca saem).
 * No toque, toda opção tem `touchPx` (44 px de CSS) de altura e entra no `hit`. Sem alocar por quadro.
 */
export const PICKER_LIMITS = { entries: 8, weapons: 4, slots: 3, recents: 3, bars: 4 } as const;

/** O que um toque acertou (`hitPicker`): a entrada do 1º passo ou a arma. */
export const PICKER_HIT = { none: -1, entry: 0, weapon: 1 } as const;

export interface PickerHit {
  count: number;
  /** Onde a coluna da direita começou no último desenho (px; 0 = sem colunas): o feed de abates fica acima dela. */
  sideTop: number;
  readonly kind: Uint8Array;
  readonly index: Uint8Array;
  readonly rects: Float32Array;
}

export interface WeaponPickerModel {
  /** Na tela agora? */
  active: boolean;
  /** O 1º passo: as classes (com poucas armas, as próprias armas) e, embaixo de cada uma, a arma que vem com ela. */
  entryNames: readonly string[];
  entrySubs: readonly string[];
  /** 1 = tem arma nova que o jogador ainda não usou. */
  readonly entryFresh: Uint8Array;
  entry: number;
  /** O 2º passo: as armas da classe com o foco (uma só = o passo não aparece). */
  weaponNames: readonly string[];
  readonly weaponFresh: Uint8Array;
  weapon: number;
  /** Quantas armas tem a classe mais cheia (o lugar da lista não muda de uma classe para outra). */
  weaponsMax: number;
  /** A ficha da escolhida: o nome, o tipo com a munição, a frase e as 4 barras (0..1). */
  name: string;
  label: string;
  hint: string;
  barNames: readonly string[];
  readonly bars: Float32Array;
  /** As escolhas de agora, por slot (a tela mostra as `slotCount` primeiras), e a do foco. */
  slotNames: readonly string[];
  readonly slotWeapons: string[];
  slotCount: number;
  slot: number;
  /** As usadas há pouco e a tecla que passa por elas (o nome, ou o botão de face pelo índice; -1 = o nome). */
  recentTitle: string;
  readonly recents: string[];
  recentCount: number;
  recentKey: string;
  recentGlyph: number;
  /** A marca da arma que o jogador ainda não usou ("NOVA") e a linha dos comandos do aparelho. */
  freshTag: string;
  keysHint: string;
  /** O toque: a altura mínima de cada opção (px da superfície); 0 = sem toque. */
  touchPx: number;
  readonly hit: PickerHit;
}

export function createWeaponPickerModel(): WeaponPickerModel {
  const L = PICKER_LIMITS;
  const hits = L.entries + L.weapons;
  return {
    active: false,
    entryNames: [],
    entrySubs: [],
    entryFresh: new Uint8Array(L.entries),
    entry: 0,
    weaponNames: [],
    weaponFresh: new Uint8Array(L.weapons),
    weapon: 0,
    weaponsMax: 1,
    name: '',
    label: '',
    hint: '',
    barNames: [],
    bars: new Float32Array(L.bars),
    slotNames: [],
    slotWeapons: ['', '', ''],
    slotCount: 0,
    slot: 0,
    recentTitle: '',
    recents: ['', '', ''],
    recentCount: 0,
    recentKey: '',
    recentGlyph: -1,
    freshTag: '',
    keysHint: '',
    touchPx: 0,
    hit: {
      count: 0,
      sideTop: 0,
      kind: new Uint8Array(hits),
      index: new Uint8Array(hits),
      rects: new Float32Array(hits * 4),
    },
  };
}

/** A opção sob o ponto (px da superfície, com `slack` de folga): o tipo (`PICKER_HIT`) vezes 16 mais o índice, ou -1. */
export function hitPicker(hit: Readonly<PickerHit>, x: number, y: number, slack = 3): number {
  for (let i = 0; i < hit.count; i++) {
    const o = i * 4;
    const rx = hit.rects[o]!;
    const ry = hit.rects[o + 1]!;
    if (
      x >= rx - slack &&
      x <= rx + hit.rects[o + 2]! + slack &&
      y >= ry - slack &&
      y <= ry + hit.rects[o + 3]! + slack
    )
      return hit.kind[i]! * 16 + hit.index[i]!;
  }
  return -1;
}

/** As medidas da vista (as da HUD) e o desenho do botão de face, que a HUD empresta. */
export interface PickerStyle {
  font: MsdfFont | null;
  labelPx: number;
  minTextPx: number;
  pad: number;
  gap: number;
  s: number;
  glyph: (out: DrawList, x: number, y: number, size: number, active: number, a: number) => void;
}

/** O texto de apoio (o tipo, a frase, as barras): 0,8 do rótulo, no piso de leitura. */
const smallOf = (st: Readonly<PickerStyle>): number => Math.max(st.labelPx * 0.8, st.minTextPx);

function plate(out: DrawList, x: number, y: number, w: number, h: number, s: number, color: number): void {
  pushShape(out, Math.round(x), Math.round(y), Math.round(w), Math.round(h), color, Math.round(5 * s));
}

function noteHit(hit: PickerHit, kind: number, index: number, x: number, y: number, w: number, h: number): void {
  const i = hit.count;
  if (i >= hit.kind.length) return;
  hit.kind[i] = kind;
  hit.index[i] = index;
  hit.rects[i * 4] = x;
  hit.rects[i * 4 + 1] = y;
  hit.rects[i * 4 + 2] = w;
  hit.rects[i * 4 + 3] = h;
  hit.count = i + 1;
}

/** O quadradinho âmbar no canto de quem tem arma nova por experimentar. */
export function drawFreshDot(out: DrawList, x: number, y: number, s: number, selected: boolean): void {
  const d = Math.max(4, Math.round(3 * s));
  pushRect(out, Math.round(x - d / 2), Math.round(y - d / 2), d, d, selected ? COLORS.texto : COLORS.acao);
}

// --- a frase quebrada em até 2 linhas (guardada: só refaz quando a frase, a largura ou a letra mudam) ---

interface Wrap {
  text: string;
  w: number;
  px: number;
  a: string;
  b: string;
}
/** Uma por vista: o sofá tem 4 frases na tela. */
const wraps: Wrap[] = [];
let wrapNext = 0;

function wrapHint(font: MsdfFont | null, text: string, px: number, w: number): Wrap {
  for (const k of wraps) if (k.text === text && k.w === w && k.px === px) return k;
  const made: Wrap = { text, w, px, a: text, b: '' };
  if (textWidth(font, text, px) > w) {
    // Com um separador, a quebra é nele ("Setas ou mouse: classe" / "Roda: arma"), se o começo couber.
    const dot = text.indexOf(' · ');
    const words = (dot > 0 && textWidth(font, text.slice(0, dot), px) <= w ? text.slice(0, dot) : text).split(' ');
    let a = '';
    let i = 0;
    for (; i < words.length; i++) {
      const next = a === '' ? words[i]! : `${a} ${words[i]!}`;
      if (a !== '' && textWidth(font, next, px) > w) break;
      a = next;
    }
    // A linha não termina no separador (o tipo sem a munição, que não coube).
    made.a = a.endsWith(' ·') ? a.slice(0, -2) : a;
    made.b = i < words.length ? words.slice(i).join(' ') : text.slice(a.length).replace(/^ · /, '');
  }
  if (wraps.length < 12) wraps.push(made);
  else {
    wraps[wrapNext] = made;
    wrapNext = (wrapNext + 1) % wraps.length;
  }
  return made;
}

// --- em volta do anel (a vista cheia de 1 jogador) ---

/** A largura (em em) em que a frase mais comprida das armas cabe numa linha. */
const HINT_EM = 14;
const SIDE = { min: 120, max: 172 } as const;

/** A largura da coluna que sobra de cada lado do anel (de meia largura `ringHalf`), ou 0 se o seletor não cabe. */
export function pickerSideWidth(viewW: number, margin: number, ringHalf: number, gap: number, s: number): number {
  const w = Math.min(SIDE.max * s, viewW / 2 - margin - ringHalf - gap * 2);
  return w >= SIDE.min * s ? Math.floor(w) : 0;
}

/** Altura da ficha (o nome, o tipo, a frase em até 2 linhas e as 4 barras em linhas). */
function sideCard(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  x: number,
  y: number,
  w: number,
): number {
  const { font, labelPx, pad, gap, s } = st;
  const small = smallOf(st);
  const capL = capHeightPx(font, labelPx);
  const capS = capHeightPx(font, small);
  const inner = w - pad * 2;
  const hint = wrapHint(font, p.hint, small, inner);
  // Na coluna estreita a frase guarda sempre 2 linhas: a ficha não pula de altura de uma arma para outra.
  const lines = hint.b !== '' || inner < small * HINT_EM ? 2 : 1;
  const h = Math.round(pad * 2 + capL + gap + capS + (gap + capS) * lines + gap + (capS + gap) * p.barNames.length);
  if (out === null) return h;
  plate(out, x, y, w, h, s, COLORS.hudFundo);
  let ty = y + pad;
  paintText(out, font, p.name, x + pad, ty, labelPx, COLORS.texto);
  ty += capL + gap;
  // Sem largura para tudo (a letra da TV), só o tipo.
  paintText(out, font, wrapHint(font, p.label, small, inner).a, x + pad, ty, small, COLORS.textoBaixo);
  ty += capS + gap;
  paintText(out, font, hint.a, x + pad, ty, small, COLORS.acao);
  if (hint.b !== '') paintText(out, font, hint.b, x + pad, ty + capS + gap, small, COLORS.acao);
  ty += (capS + gap) * lines;
  let nameW = 0;
  for (let i = 0; i < p.barNames.length; i++) nameW = Math.max(nameW, textWidth(font, p.barNames[i]!, small));
  ty += gap;
  for (let i = 0; i < p.barNames.length; i++) {
    paintText(out, font, p.barNames[i]!, x + pad, ty, small, COLORS.textoBaixo);
    const bh = Math.max(3, Math.round(capS * 0.55));
    const bx = x + pad + nameW + gap * 1.5;
    paintBar(out, bx, ty + (capS - bh) / 2, x + w - pad - bx, bh, p.bars[i]!, COLORS.linhaForte, COLORS.texto);
    ty += capS + gap;
  }
  return h;
}

/** As escolhas de agora, uma por linha: o nome do slot pequeno e a arma. */
function sideSlots(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  x: number,
  y: number,
  w: number,
): number {
  const { font, labelPx, pad, gap, s } = st;
  const small = smallOf(st);
  const capL = capHeightPx(font, labelPx);
  const capS = capHeightPx(font, small);
  const row = Math.round(pad * 2 + capS + gap * 0.75 + capL);
  const step = row + Math.round(gap * 0.75);
  const h = step * p.slotCount - Math.round(gap * 0.75);
  if (out === null) return h;
  for (let i = 0; i < p.slotCount; i++) {
    const ry = y + step * i;
    const on = i === p.slot;
    plate(out, x, ry, w, row, s, COLORS.hudFundo);
    if (on) pushRect(out, Math.round(x), Math.round(ry), Math.max(2, Math.round(1.5 * s)), row, COLORS.acao);
    paintText(out, font, p.slotNames[i]!, x + pad * 1.5, ry + pad, small, COLORS.textoBaixo);
    const ink = on ? COLORS.texto : COLORS.textoBaixo;
    paintText(out, font, p.slotWeapons[i]!, x + pad * 1.5, ry + pad + capS + gap * 0.75, labelPx, ink);
  }
  return h;
}

/** A tecla das usadas há pouco (o contorno âmbar) com o topo da letra em `y`; devolve a largura. */
function drawKey(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  x: number,
  y: number,
  px: number,
): number {
  if (p.recentKey === '' && p.recentGlyph < 0) return 0;
  const cap = capHeightPx(st.font, px);
  const air = Math.max(2, Math.round(st.pad * 0.5));
  const glyph = p.recentGlyph >= 0;
  const w = Math.round((glyph ? cap + air : textWidth(st.font, p.recentKey, px)) + air * 2);
  if (out === null) return w;
  const ring = Math.max(1, Math.round(1.25 * st.s));
  pushShape(out, Math.round(x), Math.round(y - air), w, Math.round(cap + air * 2), COLORS.acao, 0, ring);
  if (glyph) st.glyph(out, x + air, y - air / 2, cap + air, p.recentGlyph, 1);
  else paintText(out, st.font, p.recentKey, x + air, y, px, COLORS.acao);
  return w;
}

/** As usadas há pouco: o título com a tecla e uma por linha (a 1ª, a próxima do aperto, acesa). */
function sideRecents(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  x: number,
  y: number,
  w: number,
): number {
  if (p.recentCount === 0) return 0;
  const { font, pad, gap, s } = st;
  const small = smallOf(st);
  const capS = capHeightPx(font, small);
  const h = Math.round(pad * 2 + capS + (gap + capS) * p.recentCount + gap * 0.5);
  if (out === null) return h;
  plate(out, x, y, w, h, s, COLORS.hudFundo);
  let ty = y + pad;
  paintText(out, font, p.recentTitle, x + pad * 1.5, ty, small, COLORS.textoBaixo);
  ty += capS + gap * 1.5;
  const lead = drawKey(null, st, p, 0, 0, small);
  for (let i = 0; i < p.recentCount; i++) {
    if (i === 0) drawKey(out, st, p, x + pad * 1.5, ty, small);
    const ink = i === 0 ? COLORS.texto : COLORS.textoBaixo;
    paintText(out, font, p.recents[i]!, x + pad * 1.5 + (lead > 0 ? lead + gap : 0), ty, small, ink);
    ty += capS + gap;
  }
  return h;
}

/** O y de cima de um bloco de altura `h` centrado em `cy`, dentro de `top`..`bottom`. */
function placeY(h: number, cy: number, top: number, bottom: number): number {
  return Math.round(Math.max(top, Math.min(bottom - h, cy - h / 2)));
}

/**
 * As colunas dos lados do anel, centradas em `cy` entre `top` e `bottom`: à esquerda (`leftX`) as escolhas de agora e as
 * usadas há pouco; à direita (`rightX`) as armas da classe e a ficha. `w` é a largura de cada uma (`pickerSideWidth`).
 */
export function drawPickerSides(
  out: DrawList,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  leftX: number,
  rightX: number,
  w: number,
  cy: number,
  top: number,
  bottom: number,
): void {
  const { font, labelPx, pad, gap, s } = st;
  p.hit.count = 0;
  const capL = capHeightPx(font, labelPx);
  // À direita: as armas (uma por linha) e a ficha.
  const many = p.weaponNames.length > 1;
  const row = Math.round(capL + pad * 2);
  const step = row + Math.max(2, Math.round(gap * 0.5));
  // A lista cresce para cima da ficha, com o lugar da classe mais cheia: trocar de classe não mexe na ficha.
  const listH = many || p.weaponsMax > 1 ? step * Math.max(p.weaponsMax, p.weaponNames.length) + gap : 0;
  const cardH = sideCard(null, st, p, 0, 0, w);
  let y = placeY(listH + cardH, cy, top, bottom);
  p.hit.sideTop = y;
  y += listH - (many ? step * p.weaponNames.length + gap : 0);
  if (many) {
    for (let i = 0; i < p.weaponNames.length; i++) {
      const on = i === p.weapon;
      plate(out, rightX, y, w, row, s, on ? COLORS.acao : COLORS.hudFundo);
      const ink = on ? COLORS.textoSobreAcao : COLORS.texto;
      paintText(out, font, p.weaponNames[i]!, rightX + pad, y + pad, labelPx, ink);
      if (p.weaponFresh[i] === 1) {
        const free = w - pad * 3 - textWidth(font, p.weaponNames[i]!, labelPx);
        if (drawTag(null, st, p, 0, 0, on, 1) <= free) drawTag(out, st, p, rightX + w - pad, y + row / 2, on, 1);
        else drawFreshDot(out, rightX + w - pad, y + row / 2, s, on);
      }
      y += step;
    }
    y += gap;
  }
  sideCard(out, st, p, rightX, y, w);
  // À esquerda: as escolhas de agora, as usadas há pouco e os comandos.
  const small = smallOf(st);
  const capS = capHeightPx(font, small);
  const slotsH = sideSlots(null, st, p, 0, 0, w);
  const recentsH = sideRecents(null, st, p, 0, 0, w);
  const keys = p.keysHint !== '' ? wrapHint(font, p.keysHint, small, w - pad * 3) : null;
  const keysH = keys === null ? 0 : Math.round(pad * 2 + capS + (keys.b !== '' ? gap + capS : 0));
  const leftH = slotsH + (recentsH > 0 ? gap * 2 + recentsH : 0) + (keysH > 0 ? gap * 2 + keysH : 0);
  y = placeY(leftH, cy, top, bottom);
  y += sideSlots(out, st, p, leftX, y, w) + gap * 2;
  if (recentsH > 0) y += sideRecents(out, st, p, leftX, y, w) + gap * 2;
  if (keys !== null) {
    plate(out, leftX, y, w, keysH, s, COLORS.hudFundo);
    paintText(out, font, keys.a, leftX + pad * 1.5, y + pad, small, COLORS.textoBaixo);
    if (keys.b !== '') paintText(out, font, keys.b, leftX + pad * 1.5, y + pad + capS + gap, small, COLORS.textoBaixo);
  }
}

/** A marca "NOVA" com o meio da altura em `cy` e a ponta (`align` 1 = a direita) em `x`; devolve a largura. */
function drawTag(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  x: number,
  cy: number,
  on: boolean,
  align: 0 | 1,
): number {
  const px = Math.max(st.labelPx * 0.7, st.minTextPx);
  const w = textWidth(st.font, p.freshTag, px, 0.06);
  if (out === null) return w;
  const ink = on ? COLORS.textoSobreAcao : COLORS.acao;
  paintText(out, st.font, p.freshTag, x, cy - capHeightPx(st.font, px) / 2, px, ink, 0.06, align);
  return w;
}

// --- empilhado (as vistas baixas, o sofá e o celular) ---

/**
 * O que sai quando não cabe, nesta ordem: as barras, as escolhas de agora, a fileira das classes (vira "« FUZIS »"), a
 * frase. As armas da classe e o nome da escolhida ficam sempre.
 */
interface StackLevel {
  readonly classes: boolean;
  readonly hint: boolean;
  readonly bars: boolean;
  readonly slots: boolean;
}
const STACK_LEVELS: readonly StackLevel[] = [
  { classes: true, hint: true, bars: true, slots: true },
  { classes: true, hint: true, bars: false, slots: true },
  { classes: true, hint: true, bars: false, slots: false },
  { classes: false, hint: true, bars: false, slots: true },
  { classes: false, hint: true, bars: false, slots: false },
  { classes: false, hint: false, bars: false, slots: false },
];

/** No toque a fileira das classes é o que se toca: ela só some se nem sozinha couber. */
const TOUCH_LEVELS: readonly StackLevel[] = [
  STACK_LEVELS[0]!,
  { classes: true, hint: true, bars: true, slots: false },
  STACK_LEVELS[2]!,
  { classes: true, hint: false, bars: false, slots: false },
];

const chipW = new Float64Array(PICKER_LIMITS.entries);

/**
 * Uma fileira de opções centrada em `cx`, em 1 ou 2 linhas (na 2ª, metade para cada uma). Com `out` nulo só mede.
 * Devolve a altura, ou -1 se não couber em 2 linhas.
 */
function chipRows(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  kind: number,
  cx: number,
  y: number,
  w: number,
): number {
  const { font, labelPx, pad, gap, s } = st;
  const entries = kind === PICKER_HIT.entry;
  const names = entries ? p.entryNames : p.weaponNames;
  const fresh = entries ? p.entryFresh : p.weaponFresh;
  const chosen = entries ? p.entry : p.weapon;
  const n = Math.min(names.length, entries ? PICKER_LIMITS.entries : PICKER_LIMITS.weapons);
  const capL = capHeightPx(font, labelPx);
  const h = Math.max(Math.round(capL + pad * 2), Math.ceil(p.touchPx));
  const air = Math.max(2, Math.round(p.touchPx > 0 ? gap * 0.75 : gap * 0.5));
  let total = air * (n - 1);
  for (let i = 0; i < n; i++) {
    chipW[i] = Math.max(Math.round(textWidth(font, names[i]!, labelPx) + pad * 2), Math.ceil(p.touchPx));
    total += chipW[i]!;
  }
  let per = n;
  if (total > w) {
    per = Math.ceil(n / 2);
    for (let first = 0; first < n; first += per) {
      let line = -air;
      for (let i = first; i < Math.min(n, first + per); i++) line += chipW[i]! + air;
      if (line > w) return -1;
    }
  }
  const lines = Math.ceil(n / per);
  if (out === null) return lines * h + (lines - 1) * air;
  for (let first = 0; first < n; first += per) {
    const last = Math.min(n, first + per);
    let line = -air;
    for (let i = first; i < last; i++) line += chipW[i]! + air;
    let x = Math.round(cx - line / 2);
    for (let i = first; i < last; i++) {
      const on = i === chosen;
      plate(out, x, y, chipW[i]!, h, s, on ? COLORS.acao : COLORS.hudFundo);
      const ink = on ? COLORS.textoSobreAcao : COLORS.texto;
      paintText(out, font, names[i]!, x + chipW[i]! / 2, y + (h - capL) / 2, labelPx, ink, 0, 0.5);
      if (fresh[i] === 1) drawFreshDot(out, x + pad * 0.6, y + pad * 0.6, s, on);
      noteHit(p.hit, kind, i, x, y, chipW[i]!, h);
      x += chipW[i]! + air;
    }
    y += h + air;
  }
  return lines * h + (lines - 1) * air;
}

/** A classe com o foco numa linha só ("« FUZIS »"). */
function classLine(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  cx: number,
  y: number,
  prev: string,
  next: string,
): number {
  const { font, labelPx, pad, s } = st;
  const capL = capHeightPx(font, labelPx);
  const h = Math.round(capL + pad * 2);
  if (out === null) return h;
  const name = p.entryNames[p.entry] ?? '';
  const pw = textWidth(font, prev, labelPx);
  const nw = textWidth(font, name, labelPx);
  const w = pw + nw + textWidth(font, next, labelPx);
  const x = cx - w / 2;
  plate(out, x - pad, y, w + pad * 2, h, s, COLORS.hudFundo);
  paintText(out, font, prev, x, y + pad, labelPx, COLORS.acao);
  paintText(out, font, name, x + pw, y + pad, labelPx, COLORS.texto);
  paintText(out, font, next, x + pw + nw, y + pad, labelPx, COLORS.acao);
  if (p.entryFresh[p.entry] === 1) drawFreshDot(out, x - pad * 0.4, y + pad * 0.6, s, false);
  return h;
}

/** A ficha deitada: o nome com o tipo, a frase e as barras lado a lado. */
function wideCard(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  cx: number,
  y: number,
  w: number,
  level: StackLevel,
): number {
  const { font, labelPx, pad, gap, s } = st;
  const small = smallOf(st);
  const capL = capHeightPx(font, labelPx);
  const capS = capHeightPx(font, small);
  const h = Math.round(pad * 2 + capL + (level.hint ? gap + capS : 0) + (level.bars ? gap + capS : 0));
  if (out === null) return h;
  const nameW = textWidth(font, p.name, labelPx);
  const labelW = textWidth(font, p.label, small);
  const line = nameW + gap + labelW;
  const n = p.barNames.length;
  const barW = Math.round(26 * s);
  let barsW = -gap * 1.5;
  for (let i = 0; i < n; i++) barsW += textWidth(font, p.barNames[i]!, small) + gap * 0.5 + barW + gap * 1.5;
  const hintW = level.hint ? textWidth(font, p.hint, small) : 0;
  const inner = Math.min(w - pad * 2, Math.max(line, hintW, level.bars ? barsW : 0));
  plate(out, cx - inner / 2 - pad, y, inner + pad * 2, h, s, COLORS.hudFundo);
  let ty = y + pad;
  paintText(out, font, p.name, cx - line / 2, ty, labelPx, COLORS.texto);
  paintText(out, font, p.label, cx - line / 2 + nameW + gap, ty + (capL - capS), small, COLORS.textoBaixo);
  ty += capL + gap;
  if (level.hint) {
    paintText(out, font, p.hint, cx, ty, small, COLORS.acao, 0, 0.5);
    ty += capS + gap;
  }
  if (level.bars) {
    let x = cx - barsW / 2;
    const bh = Math.max(3, Math.round(capS * 0.5));
    for (let i = 0; i < n; i++) {
      x += paintText(out, font, p.barNames[i]!, x, ty, small, COLORS.textoBaixo) + gap * 0.5;
      paintBar(out, x, ty + (capS - bh) / 2, barW, bh, p.bars[i]!, COLORS.linhaForte, COLORS.texto);
      x += barW + gap * 1.5;
    }
  }
  return h;
}

/** A largura da linha das escolhas: com o nome de cada slot e com a próxima das usadas há pouco, ou sem. */
function slotsWidth(
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  small: number,
  names: boolean,
  withRecent: boolean,
): number {
  const { font, gap } = st;
  let sum = -gap * 2;
  for (let i = 0; i < p.slotCount; i++) {
    if (names) sum += textWidth(font, p.slotNames[i]!, small) + gap * 0.5;
    sum += textWidth(font, p.slotWeapons[i]!, small) + gap * 2;
  }
  if (withRecent) sum += drawKey(null, st, p, 0, 0, small) + gap + textWidth(font, p.recents[0]!, small) + gap * 2;
  return sum;
}

/** As escolhas de agora numa linha só, com a próxima das usadas há pouco no fim ("[Q] Buzzer"); -1 = não cabe. */
function slotsLine(
  out: DrawList | null,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  cx: number,
  y: number,
  w: number,
): number {
  const { font, pad, gap, s } = st;
  const small = smallOf(st);
  const capS = capHeightPx(font, small);
  const h = Math.round(capS + pad * 2);
  const recent = p.recentCount > 0 && p.touchPx === 0;
  // Sem espaço: primeiro sai o nome do slot (as armas seguem na ordem de sempre), depois a das usadas há pouco.
  let names = true;
  let withRecent = recent;
  let line = slotsWidth(st, p, small, names, withRecent);
  if (line > w - pad * 2) {
    names = false;
    line = slotsWidth(st, p, small, names, withRecent);
  }
  if (line > w - pad * 2) {
    withRecent = false;
    line = slotsWidth(st, p, small, names, withRecent);
  }
  if (line > w - pad * 2) return -1;
  if (out === null) return h;
  let x = cx - line / 2;
  plate(out, x - pad, y, line + pad * 2, h, s, COLORS.hudFundo);
  for (let i = 0; i < p.slotCount; i++) {
    if (names) x += paintText(out, font, p.slotNames[i]!, x, y + pad, small, COLORS.textoBaixo) + gap * 0.5;
    const ink = i === p.slot ? COLORS.acao : COLORS.texto;
    x += paintText(out, font, p.slotWeapons[i]!, x, y + pad, small, ink) + gap * 2;
  }
  if (withRecent) {
    x += drawKey(out, st, p, x, y + pad, small) + gap;
    paintText(out, font, p.recents[0]!, x, y + pad, small, COLORS.texto);
  }
  return h;
}

/**
 * O seletor empilhado, centrado em `cx`, de `top` até no máximo `bottom`, em `w` px de largura. `compact` (3 e 4 vistas)
 * começa sem a fileira das classes. Devolve o y de baixo.
 */
export function drawPickerStack(
  out: DrawList,
  st: Readonly<PickerStyle>,
  p: Readonly<WeaponPickerModel>,
  cx: number,
  top: number,
  bottom: number,
  w: number,
  prev: string,
  next: string,
): number {
  p.hit.count = 0;
  p.hit.sideTop = 0;
  const { gap } = st;
  const many = p.weaponNames.length > 1;
  const weaponsH = many ? chipRows(null, st, p, PICKER_HIT.weapon, cx, 0, w) : 0;
  const entriesH = chipRows(null, st, p, PICKER_HIT.entry, cx, 0, w);
  const lineH = classLine(null, st, p, cx, 0, prev, next);
  const levels = p.touchPx > 0 ? TOUCH_LEVELS : STACK_LEVELS;
  let level = levels[levels.length - 1]!;
  let slotsH = 0;
  for (let i = 0; i < levels.length; i++) {
    const l = levels[i]!;
    if (l.classes && entriesH < 0) continue;
    const sH = l.slots && p.slotCount > 1 ? slotsLine(null, st, p, cx, 0, w) : 0;
    if (sH < 0) continue;
    const h =
      (l.classes ? entriesH : lineH) +
      (many ? gap + Math.max(0, weaponsH) : 0) +
      gap +
      wideCard(null, st, p, cx, 0, w, l) +
      (sH > 0 ? gap + sH : 0);
    level = l;
    slotsH = sH;
    if (top + h <= bottom) break;
  }
  let y = Math.round(top);
  y += level.classes ? chipRows(out, st, p, PICKER_HIT.entry, cx, y, w) : classLine(out, st, p, cx, y, prev, next);
  y += gap;
  if (many) y += Math.max(0, chipRows(out, st, p, PICKER_HIT.weapon, cx, y, w)) + gap;
  y += wideCard(out, st, p, cx, y, w, level);
  if (slotsH > 0) y += gap + slotsLine(out, st, p, cx, y + gap, w);
  return y;
}
