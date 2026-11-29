import { TOUCH_CONTROLS, type TouchControlId } from './bindings.ts';

/**
 * Layout do toque no celular (arte-ux.md §7.3, tecnico.md §10). Tudo em px de LAYOUT; o mapeador e a UI multiplicam
 * por `RawInputState.pixelRatio`.
 * - Metade esquerda: joystick que nasce onde o dedo toca (raio 60, zona morta 8); M12 (fase 6): passando do raio, a
 *   base vem atrás do dedo.
 * - Metade direita: arrastar para mirar; os botões de tiro, pulo e ADS também miram enquanto o dedo arrasta.
 * - Botões de pelo menos 64 px (pausa: 48, acima do alvo mínimo de 44), 12 px entre eles.
 * - Nada começa a menos de 24 px da borda (gestos de voltar e deslize do sistema).
 * - Canhoto espelha tudo na horizontal.
 */

/** Canto de referência de um botão. */
export type TouchAnchor = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

export interface TouchButtonDef {
  readonly control: TouchControlId;
  readonly anchor: TouchAnchor;
  /** Distância do centro até a borda vertical do canto (para dentro), px de layout. */
  readonly x: number;
  /** Distância do centro até a borda horizontal do canto (para dentro), px de layout. */
  readonly y: number;
  readonly radius: number;
  /** O dedo que começou neste botão também mira ao arrastar (o ATIRAR, o PULO e o ADS). */
  readonly aims: boolean;
  /**
   * M13 (Q1b, revisão): o botão só vale depois de `confirmS` segundos com o dedo no raio, ou num toque curto que solta
   * dentro dele; o dedo que sai do raio antes vira mira (o USAR: o polegar que encosta nele para mirar não compra nada).
   */
  readonly confirmS?: number;
}

export interface TouchLayout {
  readonly joystickRadius: number;
  readonly joystickDeadzone: number;
  /** Margem morta das bordas: toque que começa aqui é ignorado. */
  readonly edgeMargin: number;
  /** Folga do acerto em volta de cada botão (dedo gordo), px de layout. */
  readonly hitSlop: number;
  /** Espelha o layout (joystick à direita, botões à esquerda). */
  readonly leftHanded: boolean;
  readonly buttons: readonly TouchButtonDef[];
  /**
   * M13 (Q1b): o encaixe na tela de agora (a safe area, a escala das telas apertadas e os botões escondidos), que o
   * `game` reescreve no lugar quando a tela muda (o mapeador, o desenho e as medidas leem sempre o mesmo objeto).
   * Ausente = o layout como está, tudo à mostra.
   */
  readonly fit?: TouchFit;
}

/**
 * M13 (Q1b): o encaixe do layout numa tela (mutável: quem é dono reescreve). As distâncias até a borda (a partir da
 * margem morta) e os raios multiplicam por `scale` (o raio nunca abaixo de `TOUCH_MIN_RADIUS`, o alvo de 44 px), e
 * cada lado ganha a margem segura dele (px de layout). `hidden[i]` = 1 tira o controle `TOUCH_CONTROLS[i]` da tela e do
 * acerto (o USAR sem nada para usar); 2 = desenhado apagado e fora do acerto (o USAR que fica um pouco depois de o aviso
 * sumir, sem aceitar aperto).
 */
export interface TouchFit {
  scale: number;
  insetTop: number;
  insetRight: number;
  insetBottom: number;
  insetLeft: number;
  readonly hidden: Uint8Array;
}

/** M13 (Q1b): o menor raio de um botão encaixado (o alvo de 44 px). */
export const TOUCH_MIN_RADIUS = 22;

export function createTouchFit(): TouchFit {
  return {
    scale: 1,
    insetTop: 0,
    insetRight: 0,
    insetBottom: 0,
    insetLeft: 0,
    hidden: new Uint8Array(TOUCH_CONTROLS.length),
  };
}

/** M13 (Q1b): o controle está escondido pelo encaixe (`TouchFit.hidden`)? */
export function touchControlHidden(layout: TouchLayout, control: TouchControlId): boolean {
  const fit = layout.fit;
  return fit !== undefined && fit.hidden[touchControlIndex(control)] === 1;
}

/** M13 (Q1b, revisão): o controle está à mostra, mas apagado e sem aceitar aperto (`TouchFit.hidden` = 2)? */
export function touchControlGhost(layout: TouchLayout, control: TouchControlId): boolean {
  const fit = layout.fit;
  return fit !== undefined && fit.hidden[touchControlIndex(control)] === 2;
}

/**
 * Layout padrão, pensado para caber em 667×375 (menor paisagem testada, regra 17): todos os botões ficam na metade
 * direita, a 24 px ou mais da borda e a 12 px ou mais um do outro (o teste confere).
 */
export const DEFAULT_TOUCH_LAYOUT: TouchLayout = {
  joystickRadius: 60,
  joystickDeadzone: 8,
  edgeMargin: 24,
  hitSlop: 6,
  leftHanded: false,
  // M12 (fase 6): o PULO e o ADS também miram ao arrastar (o polegar direito pula ou mira sem parar de mirar).
  buttons: [
    { control: 'jump', anchor: 'bottomRight', x: 56, y: 56, radius: 32, aims: true },
    { control: 'crouch', anchor: 'bottomRight', x: 56, y: 132, radius: 32, aims: false },
    { control: 'grenade', anchor: 'bottomRight', x: 56, y: 208, radius: 32, aims: false },
    { control: 'fire', anchor: 'bottomRight', x: 140, y: 100, radius: 40, aims: true },
    { control: 'reload', anchor: 'bottomRight', x: 140, y: 184, radius: 32, aims: false },
    { control: 'ads', anchor: 'bottomRight', x: 224, y: 56, radius: 32, aims: true },
    { control: 'weapon', anchor: 'bottomRight', x: 224, y: 140, radius: 32, aims: false },
    { control: 'pause', anchor: 'topRight', x: 56, y: 56, radius: 24, aims: false },
    // M2 (fase 6e): a faca à esquerda da troca de arma (fora da área de mirar, no alto) e a câmera (1ª/3ª pessoa) ao
    // lado da pausa, pequena como ela.
    { control: 'melee', anchor: 'bottomRight', x: 300, y: 132, radius: 32, aims: false },
    { control: 'camera', anchor: 'topRight', x: 128, y: 56, radius: 24, aims: false },
    // M8 (fase 6): as ordens aos bots aliados ao lado da câmera, pequenas como ela.
    { control: 'orders', anchor: 'topRight', x: 200, y: 56, radius: 24, aims: false },
    // M13 (Q1b): o USAR em cima da faca (o mais perto da plaquinha de interagir, no meio, sem sair da metade da mira);
    // só aparece com o que usar perto. Revisão: vale depois de 0,12 s no raio (ou num toque curto); o arrasto que
    // começa nele e sai do raio é mira, sem apertar nada (uma compra ou uma troca de arma sem querer).
    { control: 'use', anchor: 'bottomRight', x: 300, y: 216, radius: 32, aims: false, confirmS: 0.12 },
  ],
};

export function touchControlIndex(control: string): number {
  return (TOUCH_CONTROLS as readonly string[]).indexOf(control);
}

/** Círculo de um botão na superfície, em px reais. */
export interface TouchButtonRect {
  control: TouchControlId;
  x: number;
  y: number;
  radius: number;
}

/** Centro e raio do botão `i` do layout numa superfície `width`×`height` (px reais). Sem alocação. */
export function placeTouchButton(
  layout: TouchLayout,
  i: number,
  width: number,
  height: number,
  pixelRatio: number,
  out: TouchButtonRect,
): TouchButtonRect {
  const b = layout.buttons[i]!;
  const right = b.anchor === 'topRight' || b.anchor === 'bottomRight';
  const bottom = b.anchor === 'bottomLeft' || b.anchor === 'bottomRight';
  const onRight = right !== layout.leftHanded;
  out.control = b.control;
  let bx = b.x;
  let by = b.y;
  let r = b.radius;
  const fit = layout.fit;
  if (fit !== undefined) {
    // M13 (Q1b): o vão entre a margem morta e a borda de fora do botão encolhe com a escala (quem encosta na margem
    // continua nela, mesmo com o raio no piso) e cada lado ganha a margem segura dele.
    const k = fit.scale;
    const m = layout.edgeMargin;
    r = Math.max(b.radius * k, Math.min(b.radius, TOUCH_MIN_RADIUS));
    bx = m + Math.max(0, b.x - b.radius - m) * k + r + (onRight ? fit.insetRight : fit.insetLeft);
    by = m + Math.max(0, b.y - b.radius - m) * k + r + (bottom ? fit.insetBottom : fit.insetTop);
  }
  out.x = onRight ? width - bx * pixelRatio : bx * pixelRatio;
  out.y = bottom ? height - by * pixelRatio : by * pixelRatio;
  out.radius = r * pixelRatio;
  return out;
}

/** Todos os botões posicionados (para a UI desenhar; aloca, chame quando a tela mudar de tamanho). */
export function layoutTouchButtons(
  layout: TouchLayout,
  width: number,
  height: number,
  pixelRatio: number,
): TouchButtonRect[] {
  const out: TouchButtonRect[] = [];
  for (let i = 0; i < layout.buttons.length; i++) {
    out.push(placeTouchButton(layout, i, width, height, pixelRatio, { control: 'fire', x: 0, y: 0, radius: 0 }));
  }
  return out;
}

const scratchRect: TouchButtonRect = { control: 'fire', x: 0, y: 0, radius: 0 };

/** Índice do botão do layout sob o ponto (px reais), ou -1. Com sobreposição, o mais próximo do centro ganha. */
export function hitTouchButton(
  layout: TouchLayout,
  px: number,
  py: number,
  width: number,
  height: number,
  pixelRatio: number,
): number {
  let best = -1;
  let bestDist = Infinity;
  const hidden = layout.fit?.hidden;
  for (let i = 0; i < layout.buttons.length; i++) {
    // M13 (Q1b): o botão escondido (o USAR sem nada perto) não pega o dedo: ali é a área de mirar.
    if (hidden !== undefined && hidden[touchControlIndex(layout.buttons[i]!.control)] !== 0) continue;
    const r = placeTouchButton(layout, i, width, height, pixelRatio, scratchRect);
    const dx = px - r.x;
    const dy = py - r.y;
    const d2 = dx * dx + dy * dy;
    const reach = r.radius + layout.hitSlop * pixelRatio;
    if (d2 <= reach * reach && d2 < bestDist) {
      best = i;
      bestDist = d2;
    }
  }
  return best;
}

/** O toque começou dentro da margem morta das bordas. */
export function inTouchEdgeMargin(
  layout: TouchLayout,
  px: number,
  py: number,
  width: number,
  height: number,
  pixelRatio: number,
): boolean {
  const m = layout.edgeMargin * pixelRatio;
  return px < m || py < m || px > width - m || py > height - m;
}

/** O ponto está na metade do joystick (a esquerda; a direita no layout canhoto). */
export function inJoystickHalf(layout: TouchLayout, px: number, width: number): boolean {
  return layout.leftHanded ? px >= width / 2 : px < width / 2;
}
