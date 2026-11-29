import { MAX_TOUCHES, MOUSE_BUTTON, type MenuAction, type MenuInput, type RawInputState } from '@boboforces/input';
import {
  createFocusMemory,
  createMenuNavigation,
  defaultFocus,
  drawTree,
  hitOptionArrow,
  hitTest,
  layoutTree,
  navigateMenu,
  resetFocusMemory,
  scrollAt,
  scrollLayoutBy,
  TABBED_ROW_PREFIX,
  TABBED_TAB_PREFIX,
  type ButtonNode,
  type DrawList,
  type LayoutOptions,
  type LayoutResult,
  type MenuNavigation,
  type ScrollInfo,
  type UiNode,
} from '@boboforces/ui';

/** Tamanho e opções de layout da UI neste frame (o `game` monta 1x por frame e divide entre menus e HUD). */
export interface UiFrame {
  /** Alvo em px reais (a superfície inteira). */
  readonly width: number;
  readonly height: number;
  /** Escala final da UI: referência 1280×720 × tamanho escolhido (`uiScale`). O HUD usa direto. */
  readonly scale: number;
  /** Só o tamanho escolhido pelo jogador (1 no M0). É o que o `layoutTree` recebe: ele mesmo aplica a referência. */
  readonly userScale: number;
  readonly options: LayoutOptions;
  /** Muda quando qualquer coisa acima muda (o menu refaz o layout só aí). */
  readonly revision: number;
}

/**
 * M2 (fase 4f): numa tela com abas, ao trocar de aba o foco que estava numa aba ou numa linha (que some com a aba
 * velha) vai para a aba nova; um botão de baixo (Voltar, Começar) fica onde está.
 */
export function followTab(menu: MenuController, tab: number): void {
  const id = menu.focusedId;
  if (id === null || id.startsWith(TABBED_TAB_PREFIX) || id.startsWith(TABBED_ROW_PREFIX)) {
    menu.focus(TABBED_TAB_PREFIX + String(tab));
  }
}

/**
 * M2 (fase 7c): os sons dos menus saem daqui, para toda tela que usa o controlador (título, menus, pausa, resultado):
 * foco que andou, confirmar, voltar e trocar valor ou aba. O `game` liga no mixer; sem ligação (testes), mudo.
 */
export type MenuSound = 'move' | 'confirm' | 'back' | 'change' | 'edge';
let menuSound: ((sound: MenuSound) => void) | null = null;
export function setMenuSoundSink(sink: ((sound: MenuSound) => void) | null): void {
  menuSound = sink;
}

/** M12 (fase 3): o D-pad bateu na borda (a direção apertada não levou o foco a lugar nenhum) neste `update`. */
let edgeBump = false;
/**
 * M12 (fase 3, revisão): a borda toca uma vez por aperto, não no ritmo da auto-repetição (0,4 s e depois a cada 0,1 s):
 * depois do som, só toca de novo quando o foco anda, outra ação acontece ou as direções ficam soltas por este tanto de
 * quadros (mais que o intervalo da repetição).
 */
const EDGE_QUIET_FRAMES = 60;

function emitMenuSound(nav: MenuNavigation, before: string | null): MenuNavigation {
  if (menuSound === null) return nav;
  if (nav.back) menuSound('back');
  else if (nav.tab !== 0) menuSound('change');
  else if (nav.activated !== null) menuSound(nav.delta !== 0 ? 'change' : 'confirm');
  else if (nav.focusedId !== before && nav.focusedId !== null) menuSound('move');
  // M12 (fase 3): toda tecla responde: a borda dá o som de erro, baixinho.
  else if (edgeBump) menuSound('edge');
  return nav;
}

const isDirection = (a: MenuAction): boolean => a === 'up' || a === 'down' || a === 'left' || a === 'right';

/** Ações de menu na ordem em que são tratadas num frame (a primeira que ativa ou volta encerra o frame). */
const MENU_ORDER: readonly MenuAction[] = ['up', 'down', 'left', 'right', 'confirm', 'back', 'tabPrev', 'tabNext'];

/**
 * M13 (Q3b): o portão do hover de toda tela. O mouse só mexe no foco depois de andar isto (px de layout) a partir de
 * onde estava quando o portão fechou, ou de um botão descer. O portão fecha na tela nova ou que volta (outro controlador
 * andou no meio), com o ponteiro preso (pointer lock) ou fora da tela, e a cada ação do D-pad ou do teclado: o ponteiro
 * parado em cima de um botão não rouba mais o foco (o `createHoverGate` do resultado continua por cima).
 */
export const HOVER_SLOP = 6;
/** M13 (Q3b): o dedo que anda isto (px de layout) numa lista com rolagem vira arrasto (e não confirma ao soltar). */
export const DRAG_SLOP = 10;
/** M13 (Q3b): um passo da roda rola isto (px de referência: uma linha de opção e a folga). */
export const WHEEL_STEP = 68;

/** M13 (Q3b): atualizações de qualquer controlador (quem vê que outro andou no meio sabe que a tela voltou). */
let menuUpdates = 0;
/**
 * M13 (Q3b, revisão): o quadro do jogo (o `game` chama `tickMenuFrame` 1x por quadro): o controlador que pulou quadros
 * (a pausa que reabre sem outra tela no meio) também é tela que voltou.
 */
let menuFrame = 0;
export function tickMenuFrame(): void {
  menuFrame++;
}

/**
 * Uma tela de menu viva: árvore → layout (refeito só quando a árvore ou o tamanho mudam) → foco → DrawList.
 * Navegação por AÇÕES de qualquer dispositivo (D-pad + confirmar/voltar bastam, regra 12) e, por cima, ponteiro:
 * mouse sem pointer lock (passar por cima foca, clique confirma) e toque (soltar no mesmo botão confirma).
 */
export interface MenuController {
  readonly layout: LayoutResult | null;
  readonly focusedId: string | null;
  /** Troca a árvore (tela nova ou estado novo). O foco continua se o id ainda existir; senão vai para o inicial. */
  setRoot(root: UiNode): void;
  /** M2 (fase 4c): põe o foco num id (vale no próximo `update`; id que não existe cai no foco inicial). */
  focus(id: string | null): void;
  /** 1x por frame. A navegação devolvida é reaproveitada (não guarde). */
  update(menu: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame): MenuNavigation;
  /** Desenha (refaz o layout antes, se o tamanho mudou desde o último `update`). */
  draw(out: DrawList, ui: UiFrame): void;
}

export function createMenuController(): MenuController {
  let root: UiNode | null = null;
  let layout: LayoutResult | null = null;
  let revision = -1;
  let focusedId: string | null = null;
  /** M2 (fase 4a): deslocamento das colunas com rolagem por id, e o foco com que o layout foi feito. */
  const scrollState = new Map<string, number>();
  /**
   * M13 (Q3b): o foco que a rolagem acompanha (o do D-pad, do `focus()` ou o inicial; o ponteiro não rola a lista) e o
   * do layout atual. `null` = rolagem solta (a roda ou o dedo rolaram; o próximo passo do D-pad traz o foco à vista).
   */
  let scrollFocus: string | null = null;
  let layoutFocus: string | null = null;
  const nav = createMenuNavigation();
  /** M13 (Q3b): a memória do D-pad (a faixa da coluna e o passo de volta). */
  const memory = createFocusMemory();
  /** M13 (Q3b): a última atualização deste controlador no contador de todos e o quadro dela (−1 = nunca). */
  let lastUpdate = -1;
  let lastFrame = -1;
  /** M12 (fase 3, revisão): a direção cuja borda já tocou neste aperto; quantos quadros seguidos sem direção. */
  let edgeLatched: MenuAction | null = null;
  let edgeQuiet = 0;
  /** M13 (Q3b, revisão): a direção que já deu a volta neste aperto (a auto-repetição não dá outra). */
  let wrapLatched: MenuAction | null = null;
  // Ponteiro: o mouse confirma ao soltar no botão em que desceu; cada dedo idem.
  let mouseWasDown = false;
  let mousePressedId: string | null = null;
  let lastPointerX = Number.NaN;
  let lastPointerY = Number.NaN;
  // M13 (Q3b): o portão do hover (fechado = o ponteiro não mexe no foco) e onde o ponteiro estava quando fechou.
  let hoverClosed = true;
  let anchorX = Number.NaN;
  let anchorY = Number.NaN;
  /** M13 (Q3b, revisão): a fração de pixel da roda que ainda não rolou. */
  let wheelRest = 0;
  const touchActive = new Uint8Array(MAX_TOUCHES);
  const touchIds = new Int32Array(MAX_TOUCHES);
  const touchX = new Float32Array(MAX_TOUCHES);
  const touchY = new Float32Array(MAX_TOUCHES);
  const touchPressed: (string | null)[] = new Array<string | null>(MAX_TOUCHES).fill(null);
  // M13 (Q3b): o dedo que começou numa lista que rola: a lista (pelo id), se já virou arrasto, o deslocamento dela
  // quando o arrasto começou (o dedo leva a lista a partir dele: o arredondamento não se acumula) e o foco de antes (o
  // toque mostra o aperto no item; o arrasto devolve o foco).
  const touchScroll: (string | null)[] = new Array<string | null>(MAX_TOUCHES).fill(null);
  const touchDrag = new Uint8Array(MAX_TOUCHES);
  const touchStartOffset = new Float32Array(MAX_TOUCHES);
  const touchPrevFocus: (string | null)[] = new Array<string | null>(MAX_TOUCHES).fill(null);

  function closeHover(): void {
    hoverClosed = true;
    anchorX = Number.NaN;
    anchorY = Number.NaN;
  }

  function relayout(ui: UiFrame): LayoutResult | null {
    if (root === null) return null;
    // Com coluna com rolagem, o foco novo pode pedir outra janela: refaz o layout (só quando o foco muda).
    const scrolled = layout !== null && layout.scrolls.length > 0 && layoutFocus !== scrollFocus;
    if (layout !== null && revision === ui.revision && !scrolled) return layout;
    layout = layoutTree(root, { x: 0, y: 0, w: ui.width, h: ui.height }, ui.userScale, {
      ...ui.options,
      focusedId: scrollFocus,
      scrollState,
    });
    revision = ui.revision;
    if (focusedId === null || !layout.focusable.some((b) => b.id === focusedId)) {
      focusedId = defaultFocus(layout);
      scrollFocus = focusedId;
      if (layout.scrolls.length > 0) {
        layout = layoutTree(root, { x: 0, y: 0, w: ui.width, h: ui.height }, ui.userScale, {
          ...ui.options,
          focusedId: scrollFocus,
          scrollState,
        });
      }
    }
    layoutFocus = scrollFocus;
    return layout;
  }

  /** M13 (Q3b): a roda e o dedo rolam a lista no lugar (sem refazer o layout) e soltam a rolagem do foco. */
  function scrollBy(l: LayoutResult, sc: ScrollInfo, delta: number): number {
    const moved = scrollLayoutBy(l, sc, delta, scrollState);
    if (moved === 0) return 0;
    scrollFocus = null;
    layoutFocus = null;
    return moved;
  }

  /**
   * M13 (Q3b, revisão): o foco está numa lista e fora da janela dela (a roda ou o dedo o levaram embora)? O 1º aperto
   * (confirmar ou direção) só o traz à vista, para não agir numa linha escondida.
   */
  function focusHidden(l: LayoutResult): boolean {
    const node = focusedId === null ? undefined : l.byId.get(focusedId);
    const clip = node === undefined ? undefined : l.clips.get(node);
    const r = node === undefined ? undefined : l.rects.get(node);
    if (clip === undefined || r === undefined) return false;
    return !(r.x < clip.x + clip.w && clip.x < r.x + r.w && r.y < clip.y + clip.h && clip.y < r.y + r.h);
  }

  function scrollById(l: LayoutResult, id: string): ScrollInfo | null {
    for (let i = 0; i < l.scrolls.length; i++) if (l.scrolls[i]!.node.id === id) return l.scrolls[i]!;
    return null;
  }

  function activate(l: LayoutResult, id: string, x: number): void {
    const node = l.byId.get(id) as ButtonNode | undefined;
    if (!node || node.kind !== 'button' || node.disabled) return;
    focusedId = id;
    nav.focusedId = id;
    nav.activated = node.action;
    // M2 (fase 4a): nas setas de uma linha de opção, o toque e o clique mudam o valor.
    nav.delta = hitOptionArrow(l, id, x);
  }

  function pointer(l: LayoutResult, raw: Readonly<RawInputState>): void {
    const mouseDown = (raw.mouseButtons & MOUSE_BUTTON.left) !== 0;
    const ratio = raw.pixelRatio > 0 ? raw.pixelRatio : 1;
    if (!raw.pointerLocked && raw.pointerInside) {
      if (hoverClosed) {
        if (Number.isNaN(anchorX)) {
          anchorX = raw.pointerX;
          anchorY = raw.pointerY;
        }
        const dx = raw.pointerX - anchorX;
        const dy = raw.pointerY - anchorY;
        const slop = HOVER_SLOP * ratio;
        if (dx * dx + dy * dy >= slop * slop || (mouseDown && !mouseWasDown)) hoverClosed = false;
      }
      const moved = !hoverClosed && (raw.pointerX !== lastPointerX || raw.pointerY !== lastPointerY);
      if (moved || (mouseDown && !mouseWasDown) || (!mouseDown && mouseWasDown)) {
        const id = hitTest(l, raw.pointerX, raw.pointerY);
        if (moved && id !== null) focusedId = id;
        if (mouseDown && !mouseWasDown) mousePressedId = id;
        else if (!mouseDown && mouseWasDown) {
          if (id !== null && id === mousePressedId) activate(l, id, raw.pointerX);
          mousePressedId = null;
        }
      }
      // M13 (Q3b): a roda rola a lista debaixo do ponteiro (pela fração do quadro: o trackpad anda liso). Com o mouse
      // mandando (o portão aberto), o foco vai ao item que passou a ficar debaixo dele; senão, fica (a rolagem do D-pad
      // volta no próximo passo dele).
      const steps = raw.wheelFine !== 0 ? raw.wheelFine : raw.wheel;
      const sc = steps !== 0 ? scrollAt(l, raw.pointerX, raw.pointerY) : null;
      if (sc !== null) {
        // O que o arredondamento ao pixel deixou fica para o próximo quadro.
        wheelRest += steps * WHEEL_STEP * l.scale;
        const moved = scrollBy(l, sc, wheelRest);
        wheelRest = moved !== 0 || Math.abs(wheelRest) < 1 ? wheelRest - moved : 0;
        if (moved !== 0 && !hoverClosed) {
          const id = hitTest(l, raw.pointerX, raw.pointerY);
          if (id !== null) focusedId = id;
        }
      }
    } else {
      // Preso (a partida) ou fora da tela: o portão fecha e reabre só quando ele andar de verdade depois de voltar.
      closeHover();
      if (!mouseDown) mousePressedId = null;
    }
    mouseWasDown = mouseDown;
    lastPointerX = raw.pointerX;
    lastPointerY = raw.pointerY;

    for (let i = 0; i < MAX_TOUCHES; i++) {
      const t = raw.touches[i];
      if (!t) continue;
      if (t.active) {
        if (touchActive[i] === 0 || touchIds[i] !== t.id) {
          touchPressed[i] = hitTest(l, t.x, t.y);
          // M13 (Q3b): numa lista que rola, o dedo pode virar arrasto (aí o foco volta para onde estava).
          const sc = scrollAt(l, t.x, t.y);
          touchScroll[i] = sc !== null && sc.total > sc.view ? (sc.node.id ?? null) : null;
          touchDrag[i] = 0;
          touchPrevFocus[i] = focusedId;
          if (touchPressed[i] !== null) focusedId = touchPressed[i]!;
        } else if (touchScroll[i] !== null) {
          const sc = scrollById(l, touchScroll[i]!);
          if (touchDrag[i] === 0 && sc !== null) {
            const dx = t.x - t.startX;
            const dy = t.y - t.startY;
            const slop = DRAG_SLOP * ratio;
            // Arrasto: o botão onde começou não confirma e perde o foco; o conteúdo anda com o dedo desde onde ele
            // desceu.
            if (dx * dx + dy * dy >= slop * slop) {
              touchDrag[i] = 1;
              touchStartOffset[i] = sc.offset;
              if (touchPressed[i] !== null && focusedId === touchPressed[i]) focusedId = touchPrevFocus[i] ?? null;
              touchPressed[i] = null;
            }
          }
          if (touchDrag[i] === 1 && sc !== null) scrollBy(l, sc, touchStartOffset[i]! + t.startY - t.y - sc.offset);
        }
        touchActive[i] = 1;
        touchIds[i] = t.id;
        touchX[i] = t.x;
        touchY[i] = t.y;
      } else if (touchActive[i] === 1) {
        touchActive[i] = 0;
        const id = touchDrag[i] === 1 ? null : hitTest(l, touchX[i]!, touchY[i]!);
        if (id !== null && id === touchPressed[i] && nav.activated === null) activate(l, id, touchX[i]!);
        touchPressed[i] = null;
        touchScroll[i] = null;
        touchDrag[i] = 0;
      }
    }
  }

  return {
    get layout(): LayoutResult | null {
      return layout;
    },
    get focusedId(): string | null {
      return focusedId;
    },
    focus(id: string | null): void {
      focusedId = id;
      scrollFocus = id;
    },
    setRoot(next: UiNode): void {
      root = next;
      layout = null;
      revision = -1;
    },
    update(menu, raw, ui): MenuNavigation {
      nav.activated = null;
      nav.back = false;
      nav.delta = 0;
      nav.tab = 0;
      nav.focusedId = focusedId;
      // M13 (Q3b): a tela que abre ou volta (outro controlador andou no meio, ou quadros sem ela) fecha o portão do hover.
      menuUpdates++;
      if (lastUpdate !== menuUpdates - 1 || menuFrame - lastFrame > 1) {
        closeHover();
        resetFocusMemory(memory);
      }
      lastUpdate = menuUpdates;
      lastFrame = menuFrame;
      const l = relayout(ui);
      if (l === null) return nav;
      const before = focusedId;
      edgeBump = false;
      let direction = false;
      let pad = false;
      let bumped: MenuAction | null = null;
      for (let i = 0; i < MENU_ORDER.length; i++) {
        const action = MENU_ORDER[i]!;
        if (!menu.pressed(action)) continue;
        // M13 (Q3b): o D-pad ou o teclado mandam: o hover espera o mouse andar de novo e a rolagem segue o foco.
        if (!pad) {
          pad = true;
          closeHover();
        }
        if (isDirection(action)) direction = true;
        // Revisão: o foco que a roda ou o dedo esconderam: o 1º aperto só o traz à vista.
        if ((isDirection(action) || action === 'confirm') && focusHidden(l)) {
          scrollFocus = focusedId;
          continue;
        }
        // Revisão: a volta do laço só num aperto novo (segurado, a auto-repetição para na ponta).
        if (wrapLatched !== null && wrapLatched !== action) wrapLatched = null;
        memory.noWrap = wrapLatched === action;
        memory.wrapped = false;
        navigateMenu(l, focusedId, action, nav, memory);
        if (memory.wrapped) wrapLatched = action;
        if (isDirection(action) && focusedId !== null && nav.focusedId === focusedId && nav.activated === null) {
          edgeBump = true;
          bumped = action;
        }
        focusedId = nav.focusedId;
        scrollFocus = focusedId;
        if (nav.activated !== null || nav.back || nav.tab !== 0) {
          edgeLatched = null;
          edgeBump = false;
          return emitMenuSound(nav, before);
        }
      }
      pointer(l, raw);
      nav.focusedId = focusedId;
      if (nav.activated !== null || focusedId !== before) edgeLatched = null;
      edgeQuiet = direction ? 0 : edgeQuiet + 1;
      if (edgeQuiet > EDGE_QUIET_FRAMES) {
        edgeLatched = null;
        wrapLatched = null;
      }
      // A mesma direção segurada contra a mesma borda: em silêncio; outra direção toca.
      if (edgeBump) {
        if (edgeLatched === bumped) edgeBump = false;
        else edgeLatched = bumped;
      }
      return emitMenuSound(nav, before);
    },
    draw(out: DrawList, ui: UiFrame): void {
      const l = relayout(ui);
      if (l !== null) drawTree(l, focusedId, out);
    },
  };
}
