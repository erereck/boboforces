import { pushRect, pushShape, type DrawList } from '../draw-list.ts';
import type { MsdfFont, UiFonts } from '../font.ts';
import { fadeCommands } from '../motion.ts';
import { capHeightPx, fitTextPx, paintText, textWidth } from '../paint.ts';
import { COLORS, withAlpha } from '../tokens.ts';
import { LADDER_GOLD, paintCrown } from './crown.ts';
import { HUD_METRICS, hudLabelPx, hudNumberPx, scaleCommands } from './hud-scale.ts';
import type { HudViewport } from './hud.ts';

/**
 * M14 (T): o Gun Game na HUD de uma vista: a escada em fichas (as passadas cheias, a sua acesa, as que faltam apagadas, a
 * última dourada), a coroa em cima do degrau do líder, a seta no de quem está mais perto, e embaixo a arma de agora e a
 * próxima. Ao subir ou cair, a mesma plaquinha cresce com o aviso (`card*`) por um instante, e ao lado dela sobra o lugar
 * da arma que o render desenha girando (`itemX`, `itemY`, `itemSize`). Puro, sem alocar por quadro.
 */

export interface LadderHudModel {
  /** Quantos degraus (0 = não desenha) e o seu (0 = o primeiro). */
  count: number;
  level: number;
  /** O quanto do degrau já foi feito (0..1; com vários abates por nível), ou 1 = a ficha inteira acesa. */
  part: number;
  /** O degrau do líder e o de quem está mais perto de você (-1 = sem a marca), e a cor deste (a do jogador, no sofá). */
  leader: number;
  rival: number;
  rivalColor: number;
  /** A linha de baixo: a arma de agora e a próxima (`''` = no último degrau). */
  name: string;
  next: string;
  /** O clarão da ficha (1 → 0) e se foi uma queda (vermelho). */
  beat: number;
  fell: boolean;
  /** O aviso (`''` = nenhum): o título, o detalhe em cor, a próxima arma, e o quanto dele aparece (0..1). */
  cardTitle: string;
  cardColor: number;
  cardTag: string;
  cardNext: string;
  cardAlpha: number;
  /** A plaquinha não acompanha a largura do nome (a contagem, em que as armas passam). */
  steady: boolean;
  /** Saída: o lugar da arma que gira, em px da vista (o centro e a largura; 0 = sem lugar), e a plaquinha. */
  itemX: number;
  itemY: number;
  itemSize: number;
  left: number;
  right: number;
  bottom: number;
  /** O pé dela sem o aviso, e até onde o aviso mais largo iria à direita (com 1 vista: o kill feed fica de lá). */
  foot: number;
  clear: number;
}

export function createLadderHudModel(): LadderHudModel {
  return {
    count: 0,
    level: 0,
    part: 1,
    leader: -1,
    rival: -1,
    rivalColor: COLORS.texto,
    name: '',
    next: '',
    beat: 0,
    fell: false,
    cardTitle: '',
    cardColor: COLORS.acao,
    cardTag: '',
    cardNext: '',
    cardAlpha: 0,
    steady: false,
    itemX: 0,
    itemY: 0,
    itemSize: 0,
    left: 0,
    right: 0,
    bottom: 0,
    foot: 0,
    clear: 0,
  };
}

/** A seta para baixo (5×3 pixels de lado `u`), com a ponta em (cx, y + 3u). */
function paintArrow(out: DrawList, cx: number, y: number, u: number, color: number): void {
  for (let k = 0; k < 3; k++)
    pushRect(out, Math.round(cx) - (2 - k) * u - (u >> 1), y + k * u, (5 - 2 * k) * u, u, color);
}

/** A setinha para a direita antes da próxima arma (3×5 pixels). */
function paintNextArrow(out: DrawList, x: number, y: number, u: number, color: number): void {
  for (let k = 0; k < 3; k++) pushRect(out, x + k * u, y + k * u, u, (5 - 2 * k) * u, color);
}

/** O quanto o título do aviso entra maior que o tamanho dele. */
const TITLE_KICK = 0.15;

/** As medidas da tira (em px de referência da vista) e do aviso; com 2 a 4 vistas, uma fração da largura. */
const STRIP_MAX_W = 230;
const STRIP_MULTI = 0.42;
const RUNG_W = 9;
/** A arma que gira: a largura, e a altura como fração dela. */
const ITEM_W = 88;
const ITEM_ASPECT = 0.5;
/**
 * A largura máxima do aviso (fração da área útil) com 1 vista e com 2: mais que isto, um nome comprido entra no kill
 * feed, à direita.
 */
const CARD_MAX = 0.42;
const CARD_MAX_2P = 0.5;
/**
 * Abaixo desta altura (px), a vista dividida é baixa demais para o aviso inteiro sem cobrir a mira: enquanto ele aparece,
 * as marcas recolhem e fica só o detalhe (a próxima arma volta na linha de sempre).
 */
const LOW_VIEW_PX = 200;
/** A plaquinha parada da contagem. */
const STEADY_W = 210;

/**
 * Desenha a tira na vista `view`, com o topo em `top`: centrada com 1 vista, presa à margem esquerda (embaixo da
 * plaquinha do nível) com 2 a 4; `cx` (px) escolhe outro eixo (a queda, na tela de morte, embaixo da contagem). Escreve o
 * lugar da arma que gira e o pé da plaquinha no modelo.
 */
export function drawLadderHud(
  out: DrawList,
  fonts: UiFonts | null,
  m: LadderHudModel,
  view: HudViewport,
  top: number,
  cx = view.viewCount <= 1 ? view.x + view.width / 2 : -1,
): void {
  const centered = cx >= 0;
  m.itemSize = 0;
  m.bottom = top;
  m.foot = top;
  m.clear = 0;
  const n = m.count;
  if (n < 1) return;
  const s = view.scale;
  const hud: MsdfFont | null = fonts?.hud ?? null;
  const display: MsdfFont | null = fonts?.display ?? null;
  const labelPx = hudLabelPx(s, view.minTextPx);
  const capL = capHeightPx(hud, labelPx);
  const pad = Math.max(3, Math.round(HUD_METRICS.pad * s * 0.8));
  const gap = Math.max(2, Math.round(HUD_METRICS.gap * s * 0.7));
  const u = Math.max(1, Math.round(capL / 7));
  const marginX = HUD_METRICS.marginX * s;
  const left = Math.round(view.x + Math.max(view.insetLeft, marginX));
  const right = Math.round(view.x + view.width - Math.max(view.insetRight, marginX));
  const y0 = Math.round(top);

  // As fichas: do tamanho cheio nas escadas curtas, estreitando nas longas até caber.
  const maxW = view.viewCount <= 1 ? Math.min(STRIP_MAX_W * s, view.width * 0.5) : view.width * STRIP_MULTI;
  const rungGap = n > 16 ? Math.max(1, Math.round(s)) : Math.max(1, Math.round(1.5 * s));
  const rungW = Math.max(2, Math.floor(Math.min(RUNG_W * s, (maxW - (n - 1) * rungGap) / n)));
  const stripW = n * rungW + (n - 1) * rungGap;

  // O texto: a linha de sempre ou o aviso.
  const card = m.cardTitle !== '' && m.cardAlpha > 0.01;
  const linePx = labelPx * 0.92;
  const capT = capHeightPx(hud, linePx);
  const share = view.viewCount <= 1 ? CARD_MAX : centered ? 0.8 : view.viewCount === 2 ? CARD_MAX_2P : 0.62;
  const room = Math.max(stripW, (right - left) * share) - pad * 2;
  const tracking = 0.06;
  const lineW =
    textWidth(hud, m.name, linePx, tracking) +
    (m.next !== '' ? gap * 2 + u * 3 + gap + textWidth(hud, m.next, linePx, tracking) : 0);
  let textW = lineW;
  let textH = capT;
  let titlePx = 0;
  let titleFont = display;
  let capTitle = 0;
  let tagW = 0;
  let nextW = 0;
  // O detalhe e a próxima arma numa linha, se couberem; senão, uma embaixo da outra.
  let side = false;
  const low = !centered && view.height < LOW_VIEW_PX;
  if (card) {
    const want = low || view.viewCount >= 3 ? labelPx * 1.25 : hudNumberPx(s, view.minTextPx) * 0.95;
    titlePx = fitTextPx(display, m.cardTitle, want, 0.02, room, Math.min(want, view.minTextPx));
    if (textWidth(display, m.cardTitle, titlePx, 0.02) > room && hud !== null) {
      titleFont = hud;
      titlePx = fitTextPx(hud, m.cardTitle, want, 0.02, room, Math.min(want, view.minTextPx));
    }
    capTitle = capHeightPx(titleFont, titlePx);
    if (m.cardTag !== '') tagW = textWidth(hud, m.cardTag, linePx, tracking);
    if (m.cardNext !== '' && !(low && tagW > 0)) nextW = textWidth(hud, m.cardNext, linePx) + u * 3 + gap;
    const both = tagW > 0 && nextW > 0;
    side = both && tagW + nextW + gap * 3 <= room;
    // (com o tranco do título na conta: preso à esquerda, ele cresce para a direita)
    const kick = centered ? 1 : 1 + TITLE_KICK * Math.max(0, m.beat);
    const cardW = Math.max(
      textWidth(titleFont, m.cardTitle, titlePx, 0.02) * kick,
      side ? tagW + nextW + gap * 3 : Math.max(tagW, nextW),
    );
    const lines = both ? (side ? 1 : 2) : tagW > 0 || nextW > 0 ? 1 : 0;
    // A plaquinha cresce com o aviso e volta com ele.
    textW += (cardW - lineW) * m.cardAlpha;
    textH += (capTitle + lines * (gap * 1.5 + capT) - capT) * m.cardAlpha;
  }

  const marks = low && card ? 1 - m.cardAlpha : 1;
  // Na contagem não há marcas, e os nomes passam depressa: a plaquinha (e a arma ao lado) fica baixa e parada.
  const intro = m.steady && centered;
  const markH = intro ? 0 : Math.round(u * 5 * marks);
  const rungH = Math.max(3, Math.round(capL * 0.5));
  const tallH = Math.max(rungH + 2, Math.round(capL * (0.6 + 0.35 * marks)));
  const steady = intro ? STEADY_W * s : 0;
  const w = Math.round(Math.max(stripW, textW, steady) + pad * 2);
  const h = Math.round(pad + markH + u + tallH + gap * 1.5 + textH + pad);
  const x = centered ? Math.round(cx - w / 2) : left;
  pushShape(out, x, y0, w, h, COLORS.hudFundo, Math.round(5 * s));

  const sx = centered ? Math.round(x + (w - stripW) / 2) : x + pad;
  const markY = y0 + pad;
  const mid = markY + markH + u + tallH / 2;
  const level = Math.min(Math.max(0, m.level), n - 1);
  const beat = m.beat > 0 ? Math.min(1, m.beat) : 0;
  for (let i = 0; i < n; i++) {
    const rx = sx + i * (rungW + rungGap);
    const last = i === n - 1;
    const here = i === level;
    const rh = here || last ? tallH : rungH;
    const ry = Math.round(mid - rh / 2);
    if (here) {
      const color = last ? LADDER_GOLD : COLORS.acao;
      if (m.part < 1) {
        pushRect(out, rx, ry, rungW, rh, withAlpha(color, 0.35));
        const fill = Math.round(rh * Math.max(0, m.part));
        pushRect(out, rx, ry + rh - fill, rungW, fill, color);
      } else pushRect(out, rx, ry, rungW, rh, color);
      if (beat > 0) {
        // O clarão curto: branco (ou vermelho, na queda) por cima, saindo para os lados.
        const grow = Math.round((1 - beat) * 4 * s);
        const flash = m.fell ? COLORS.perigo : COLORS.texto;
        pushRect(out, rx - grow, ry - grow, rungW + grow * 2, rh + grow * 2, withAlpha(flash, 0.85 * beat));
      }
    } else if (i < level) pushRect(out, rx, ry, rungW, rh, last ? LADDER_GOLD : withAlpha(COLORS.texto, 0.8));
    else pushRect(out, rx, ry, rungW, rh, last ? withAlpha(LADDER_GOLD, 0.55) : withAlpha(COLORS.textoBaixo, 0.3));
  }
  const center = (i: number): number => sx + i * (rungW + rungGap) + rungW / 2;
  // Quem está mais perto (sem repetir a coroa) e, por cima, a coroa do líder.
  if (marks === 1 && m.rival >= 0 && m.rival < n && m.rival !== m.leader) {
    paintArrow(out, center(m.rival), markY + markH - u * 3, u, m.rivalColor);
  }
  if (marks === 1 && m.leader >= 0 && m.leader < n) paintCrown(out, center(m.leader) - u * 3.5, markY, u, LADDER_GOLD);

  const ty = y0 + pad + markH + u + tallH + Math.round(gap * 1.5);
  const tx = centered ? x + w / 2 : x + pad;
  const align = centered ? 0.5 : 0;
  if (card) {
    const c0 = out.count;
    paintText(out, titleFont, m.cardTitle, tx, ty, titlePx, m.cardColor, 0.02, align);
    if (beat > 0) scaleCommands(out, c0, tx, ty + capTitle / 2, 1 + TITLE_KICK * beat);
    let ly = Math.round(ty + capTitle + gap * 1.5);
    let pen = tx - (side ? tagW + nextW + gap * 3 : tagW > 0 ? tagW : nextW) * align;
    if (tagW > 0) {
      paintText(out, hud, m.cardTag, pen, ly, linePx, COLORS.texto, tracking);
      if (side) pen += tagW + gap * 3;
      else {
        ly = Math.round(ly + capT + gap * 1.5);
        pen = tx - nextW * align;
      }
    }
    if (nextW > 0) {
      paintNextArrow(out, Math.round(pen), Math.round(ly + capT / 2 - u * 2.5), u, COLORS.textoBaixo);
      paintText(out, hud, m.cardNext, pen + u * 3 + gap, ly, linePx, COLORS.textoBaixo);
    }
    if (m.cardAlpha < 1) fadeCommands(out, c0, m.cardAlpha);
    // A arma que gira: ao lado da plaquinha (à esquerda no meio da tela, à direita no canto), com o que couber.
    const free = centered ? x - left - gap : right - (x + w) - gap;
    const size = Math.min(ITEM_W * s, free);
    if (size >= ITEM_W * s * 0.5) {
      m.itemSize = size;
      m.itemX = (centered ? x - gap - size / 2 : x + w + gap + size / 2) - view.x;
      // (na contagem, embaixo da linha da plaquinha do nível, no canto)
      m.itemY = y0 + (intro ? h : Math.max(h / 2, (size * ITEM_ASPECT) / 2)) - view.y;
    }
  }
  if (!card || m.cardAlpha < 1) {
    const c0 = out.count;
    let pen = tx - lineW * align;
    const nameColor = m.next === '' ? LADDER_GOLD : COLORS.texto;
    pen += paintText(out, hud, m.name, pen, ty, linePx, nameColor, tracking);
    if (m.next !== '') {
      pen += gap * 2;
      paintNextArrow(out, Math.round(pen), Math.round(ty + capT / 2 - u * 2.5), u, COLORS.textoBaixo);
      paintText(out, hud, m.next, pen + u * 3 + gap, ty, linePx, COLORS.textoBaixo, tracking);
    }
    if (card) fadeCommands(out, c0, 1 - m.cardAlpha);
  }
  m.left = x;
  m.right = x + w;
  m.bottom = y0 + h;
  m.foot = m.bottom - Math.round(textH - capT);
  if (view.viewCount <= 1) m.clear = Math.max(m.right, cx + room / 2 + pad);
}

/** O topo da tira numa vista dividida: embaixo da plaquinha do alto à esquerda (o nível e os abates, do `drawHud`). */
export function ladderHudTop(fonts: UiFonts | null, view: HudViewport): number {
  const s = view.scale;
  const cap = capHeightPx(fonts?.hud, hudLabelPx(s, view.minTextPx));
  const pad = Math.max(3, Math.round(HUD_METRICS.pad * s));
  return view.y + Math.max(view.insetTop, HUD_METRICS.marginY * s) + cap + pad * 2 + Math.max(3, HUD_METRICS.gap * s);
}
