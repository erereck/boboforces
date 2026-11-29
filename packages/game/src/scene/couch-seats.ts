// M13 (Q2): o jogo junto no sofá, fora do `match.ts` (que só cola): o nome de cada jogador pelo número do assento, os
// assentos que o sofá lembra no fim, a barrinha de quem segura A para entrar no meio e a apresentação de cada vista na
// contagem. Puro (só a sim vista pela partida e a UI desenhada pelo jogo).
import { PAD_BUTTON, type DeviceBinding } from '@boboforces/input';
import {
  capHeightPx,
  COLORS,
  hudLabelPx,
  HUD_METRICS,
  paintIcon,
  paintText,
  PLAYER_COLORS,
  pushRect,
  pushShape,
  t,
  textWidth,
  withAlpha,
  type DrawList,
  type HudViewport,
  type MsdfFont,
} from '@boboforces/ui';
import type { EndSeat, LocalSeat } from './seats.ts';

/** Os números (revisáveis). */
export const COUCH_JOIN = {
  /** Segurar A (o confirmar) por tanto tempo num controle livre entra no meio. */
  holdS: 1,
  /** A barrinha "P3 entrando…" só aparece depois disto (um toque de A no menu não pisca nada). */
  showAfterS: 0.12,
  /** A barrinha: a altura do centro (fração da tela) e a grossura da barra (px de referência). */
  centerFrac: 0.84,
  barPx: 3,
} as const;

/** Revisão: os textos que o quadro desenha, resolvidos uma vez por número (nada de `t()` por quadro). */
const SEAT_LABELS: string[] = [];
const JOINING_LABELS: string[] = [];
function seatLabel(num: number): string {
  return (SEAT_LABELS[num] ??= seatName(num));
}
function joiningLabel(num: number): string {
  return (JOINING_LABELS[num] ??= t('couch.joining', { n: num + 1 }));
}

/** O nome do jogador do sofá pelo número dele (0 = P1): "P1"…"P4" (o feed, o placar, o resultado). */
export function seatName(num: number): string {
  return t('hud.player', { n: num + 1 });
}

/**
 * Os humanos do sofá com o nome do número deles. O `controllerNames` numera pelo controlador da sim, que segue o time
 * (`placeHumans`: os do time do P1 primeiro): com o P2 "Contra" e o P3 "Com", o feed chamava o P2 de "P3".
 */
export function nameSeats(names: string[], seatCtrl: readonly number[], seatNum: readonly number[]): void {
  for (let k = 0; k < seatCtrl.length; k++) {
    const c = seatCtrl[k]!;
    const num = seatNum[k];
    if (c >= 0 && num !== undefined) names[c] = seatName(num);
  }
}

/**
 * O número de cada assento (0 = P1): o que veio do sofá (`LocalSeat.player`) ou a posição. O P1 é sempre o 0; número
 * repetido ou fora de 1..3 volta à posição de todos (o sofá antigo não manda o número).
 */
export function seatNumbers(seats: readonly LocalSeat[], count: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < count; k++) out.push(k === 0 ? 0 : (seats[k]?.player ?? k));
  const seen = new Set<number>();
  for (const n of out) {
    if (!Number.isInteger(n) || n < 0 || n > 3 || seen.has(n)) return out.map((_, k) => k);
    seen.add(n);
  }
  return out;
}

/** Um assento como a partida o deixou (`endSeats`). */
export interface SeatAtEnd {
  readonly device: DeviceBinding;
  readonly num: number;
  readonly padId: string;
  /** O time do boneco dele na receita (o lado escolhido; revisão: não o de agora, que muda na Infection); -1 = nenhum. */
  readonly team: number;
}

/**
 * Os assentos que o sofá guarda no fim (`Scene.couchSeats`), na ordem dos números: quem entrou no meio fica, quem saiu
 * some, quem trocou de controle vai com o controle novo. O lado é o time dele contado a partir do do P1 (`home`), com
 * `teamCount` times; nos modos de um time só (`teamCount` < 2), o lado de antes (`before`; quem entrou no meio: 0).
 */
export function endSeats(
  seats: readonly SeatAtEnd[],
  home: number,
  teamCount: number,
  before: readonly LocalSeat[],
): EndSeat[] {
  const sideBefore = (num: number): number => {
    for (let k = 0; k < before.length; k++) if ((before[k]!.player ?? k) === num) return before[k]!.side;
    return 0;
  };
  const out: EndSeat[] = [];
  for (const s of seats) {
    const side =
      s.num === 0
        ? 0
        : teamCount >= 2 && s.team >= 0 && home >= 0
          ? (((s.team - home) % teamCount) + teamCount) % teamCount
          : sideBefore(s.num);
    out.push({ device: s.device, side, player: s.num, padId: s.padId });
  }
  return out.sort((a, b) => a.player - b.player);
}

/** O progresso da barrinha de entrar (0 = nada na tela) pelo maior tempo segurando (`hold`, s; negativo = já entrou). */
export function joinHoldProgress(hold: Readonly<Float32Array>): number {
  let best = 0;
  for (let i = 0; i < hold.length; i++) if (hold[i]! > best) best = hold[i]!;
  return best < COUCH_JOIN.showAfterS ? 0 : Math.min(1, best / COUCH_JOIN.holdS);
}

/** O menor número de jogador livre (quem entra no meio pega este), ou -1 com os 4 sentados. */
export function freeSeatNumber(seatNum: readonly number[]): number {
  for (let n = 0; n < 4; n++) if (!seatNum.includes(n)) return n;
  return -1;
}

/**
 * "P3 entrando…" com o símbolo e a cor dele e a barra enchendo, embaixo no meio da tela, enquanto alguém segura A num
 * controle livre (`progress` de 0 a 1).
 */
export function drawJoinHold(
  out: DrawList,
  font: MsdfFont | null,
  num: number,
  progress: number,
  width: number,
  height: number,
  minTextPx: number,
): void {
  if (progress <= 0 || num < 0) return;
  const s = Math.min(width / 640, height / 360);
  const px = hudLabelPx(s, minTextPx);
  const pad = Math.max(3, Math.round(HUD_METRICS.pad * s));
  const cap = capHeightPx(font, px);
  const icon = Math.round(cap * 1.3);
  const label = joiningLabel(num);
  const textW = textWidth(font, label, px, HUD_METRICS.labelTracking);
  const bar = Math.max(2, Math.round(COUCH_JOIN.barPx * s));
  const w = Math.round(icon + pad + textW + pad * 2);
  const h = Math.round(Math.max(icon, cap) + pad * 3 + bar);
  const x = Math.round((width - w) / 2);
  const y = Math.round(height * COUCH_JOIN.centerFrac - h / 2);
  const color = PLAYER_COLORS[num] ?? COLORS.texto;
  pushShape(out, x, y, w, h, withAlpha(COLORS.hudFundo, 0.8), Math.round(HUD_METRICS.chamfer * s));
  paintIcon(out, num, x + pad, y + pad + Math.round((cap - icon) / 2), icon, color);
  paintText(out, font, label, x + pad * 2 + icon, y + pad, px, COLORS.texto, HUD_METRICS.labelTracking);
  const by = y + h - pad - bar;
  pushRect(out, x + pad, by, w - pad * 2, bar, withAlpha(COLORS.texto, 0.2));
  pushRect(out, x + pad, by, Math.max(1, Math.round((w - pad * 2) * Math.min(1, progress))), bar, color);
}

/** Um retângulo de vista (px da superfície). */
export interface SeatRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A vista se apresenta na contagem (tela dividida): o símbolo grande do jogador (▲ ● ■ ◆) e "P2" na cor dele, perto
 * do meio da vista, empurrados para longe do meio da tela (onde fica a plaquinha da contagem). `alpha` de 0 a 1.
 */
export function drawSeatBadge(
  out: DrawList,
  display: MsdfFont | null,
  num: number,
  rect: SeatRect,
  width: number,
  height: number,
  alpha: number,
): void {
  if (alpha <= 0.01 || num < 0 || num > 3) return;
  const side = Math.min(rect.width, rect.height);
  const icon = Math.max(8, Math.round(side * 0.22));
  const px = Math.max(8, Math.round(icon * 0.5));
  const cap = capHeightPx(display, px);
  const gap = Math.round(icon * 0.12);
  const cx0 = rect.x + rect.width / 2;
  const cy0 = rect.y + rect.height / 2;
  const away = (v: number, mid: number, span: number): number => (v < mid - 1 ? -span : v > mid + 1 ? span : 0);
  const cx = Math.round(cx0 + away(cx0, width / 2, rect.width * 0.12));
  const top = Math.round(cy0 + away(cy0, height / 2, rect.height * 0.12) - (icon + gap + cap) / 2);
  const color = withAlpha(PLAYER_COLORS[num] ?? COLORS.texto, alpha);
  const shadow = withAlpha(COLORS.bunker, 0.6 * alpha);
  const o = Math.max(1, Math.round(icon / 28));
  paintIcon(out, num, cx - icon / 2 + o, top + o, icon, shadow);
  paintIcon(out, num, cx - icon / 2, top, icon, color);
  const label = seatLabel(num);
  paintText(out, display, label, cx + o, top + icon + gap + o, px, shadow, 0, 0.5);
  paintText(out, display, label, cx, top + icon + gap, px, color, 0, 0.5);
}

/**
 * M13 (Q2): o sinal fraco do amigo online (ping acima de `WEAK_PING_MS`): 3 barrinhas em escada, só a primeira acesa,
 * em vermelho. Revisão: embaixo da plaquinha de ABATES do alto à esquerda da vista (as mesmas contas do `drawHud`).
 */
export function drawWeakSignal(out: DrawList, hud: MsdfFont | null, view: HudViewport): void {
  const s = view.scale > 0 ? view.scale : Math.min(view.width / 640, view.height / 360);
  const pad0 = Math.max(3, Math.round(HUD_METRICS.pad * s));
  const gap0 = Math.max(3, Math.round(HUD_METRICS.gap * s));
  const chipH = Math.round(capHeightPx(hud, hudLabelPx(s, view.minTextPx)) + pad0 * 2);
  const left = Math.round(view.x + Math.max(view.insetLeft, HUD_METRICS.marginX * s));
  const top = Math.round(view.y + Math.max(view.insetTop, HUD_METRICS.marginY * s)) + chipH + gap0;
  const w = Math.max(2, Math.round(3 * s));
  const gap = Math.max(1, Math.round(1.5 * s));
  const h = Math.max(6, Math.round(12 * s));
  const pad = Math.max(2, Math.round(3 * s));
  const total = w * 3 + gap * 2;
  const x0 = left;
  const y0 = top;
  pushShape(out, x0, y0, total + pad * 2, h + pad * 2, withAlpha(COLORS.hudFundo, 0.8), 0);
  for (let i = 0; i < 3; i++) {
    const bh = Math.round((h * (i + 1)) / 3);
    const color = i === 0 ? COLORS.perigo : withAlpha(COLORS.texto, 0.25);
    pushRect(out, x0 + pad + i * (w + gap), y0 + pad + h - bh, w, bh, color);
  }
}

/**
 * M13 (Q2): a letra do botão de face no Switch (as letras da Nintendo pela posição: baixo B, direita A, esquerda Y,
 * cima X); `''` fora dos botões de face. Na web o glifo da cruz fica (o controle pode ser de qualquer marca).
 */
export function switchFaceLetter(button: number): string {
  return button === PAD_BUTTON.faceDown
    ? 'B'
    : button === PAD_BUTTON.faceRight
      ? 'A'
      : button === PAD_BUTTON.faceLeft
        ? 'Y'
        : button === PAD_BUTTON.faceUp
          ? 'X'
          : '';
}
