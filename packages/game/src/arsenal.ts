import { MODEL_TEXELS_PER_METER, type MapCamera, type ModelDocument } from '@boboforces/format';
import type { MenuInput, RawInputState } from '@boboforces/input';
import type { ProjectileBuffer } from '@boboforces/render/data';
import { hitTest, t, WEAPON_GRID, WEAPON_GRID_ACTION, weaponGridScreen, wrapChars } from '@boboforces/ui';
import type { DrawList, LayoutResult, Rect, StringKey } from '@boboforces/ui';
import { createMenuController, type UiFrame } from './menu.ts';
import type { SceneSignal } from './scene-api.ts';
import type { LoadoutMemory } from './scene/loadout-memory.ts';
import { CLASS_WEAPONS, classOf, GRENADE_ID, NEW_WEAPONS, WEAPON_CLASSES, type WeaponClass } from './weapon-classes.ts';

/**
 * M14 (E): o Arsenal: as 30 armas uma a uma, com o modelo girando, a ficha e o Testar (o Bobo Training com ela na mão).
 * Uma cena como a do Meu Bobo (o 3D só existe no pacote da cena): o Ringue vazio, a arma parada no ar como um item do
 * `ProjectileBuffer` (o modelo do chão, sem programa de shader novo) e uma câmera fixa que a enquadra no espaço livre
 * entre a ficha e os botões.
 * Mora no pedaço das telas de edição (o hub de Modos, que o abre, já o trouxe), fora da 1ª partida: o jogo passa a
 * fábrica à cena no pedido (`SceneRequest.arsenal`), e a cena passa as fichas das armas, que saem da sim: aqui ela não
 * entra (viria inteira para este pedaço).
 */
export const ARSENAL_SCENE = {
  /** O centro da arma, em cima do tablado do Ringue. */
  x: 24,
  y: 2.9,
  z: 24,
  fovYDeg: 38,
  /** Quanto do espaço livre a arma ocupa, e as pontas da distância da câmera (m, da frente da arma). */
  fill: 1,
  minDist: 0.35,
  maxDist: 5,
  /** Abre de lado, com o cano para a direita e um pouco para a câmera. */
  startYaw: -Math.PI / 2 - 0.35,
  turnRadS: 0.7,
  bobM: 0.012,
  bobHz: 0.35,
  /** O giro à mão: o analógico direito (rad/s) e o arrasto (a largura toda da tela). */
  stickRadS: 3,
  stickDeadzone: 0.25,
  dragRad: Math.PI * 2,
  /** De noite e com a neblina a poucos metros: o Ringue some no escuro e só a arma, com luz própria, aparece. */
  env: { timeOfDay: 'night', viewDistanceM: 9, fogStartFraction: 0.25 },
  /**
   * Céu, sol e emissivo da arma: o céu da noite (azul) e o emissivo (amarelo) nesta conta somam uma luz branca, e as cores
   * ficam as da arma na mão. Só o emissivo a deixaria amarelada.
   */
  light: [3.6, 1.2, 0.62],
} as const;

export const ARSENAL_ACTION = { back: 'back', test: 'test' } as const;

/** O modelo em volta do próprio centro (m): o raio do giro e a altura decidem o enquadramento. */
export interface ModelFrame {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  /** A maior distância do eixo vertical do centro até um canto. */
  readonly radius: number;
  readonly halfHeight: number;
}

/** O centro e o tamanho de um modelo na pose de repouso (caixas e malhas de todas as peças). */
export function modelFrame(model: ModelDocument): ModelFrame {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const pivots: number[][] = [];
  for (const p of model.parts) {
    const base = p.parent >= 0 ? pivots[p.parent]! : [0, 0, 0];
    const at = [0, 1, 2].map((k) => base[k]! + p.pivot[k]!);
    pivots.push(at);
    const grow = (k: number, v: number): void => {
      min[k] = Math.min(min[k]!, at[k]! + v);
      max[k] = Math.max(max[k]!, at[k]! + v);
    };
    for (const b of p.boxes) {
      for (let k = 0; k < 3; k++) {
        grow(k, b.origin[k]! - b.inflate);
        grow(k, b.origin[k]! + b.size[k]! + b.inflate);
      }
    }
    for (const m of p.meshes) for (let i = 0; i < m.positions.length; i++) grow(i % 3, m.positions[i]!);
  }
  if (min[0]! > max[0]!) return { cx: 0, cy: 0, cz: 0, radius: 0.5, halfHeight: 0.2 };
  const m = 1 / MODEL_TEXELS_PER_METER;
  const half = (k: number): number => ((max[k]! - min[k]!) / 2) * m;
  const mid = (k: number): number => ((max[k]! + min[k]!) / 2) * m;
  return { cx: mid(0), cy: mid(1), cz: mid(2), radius: Math.hypot(half(0), half(2)), halfHeight: half(1) };
}

interface ArsenalCameraPose {
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fovYDeg: number;
}

/**
 * A câmera que põe a arma no meio do retângulo livre (frações da tela: `cx`, `cy` o centro; `w`, `h` o tamanho). Olha
 * reto para −Z; quem anda é ela, a arma fica no lugar.
 */
export function arsenalCameraPose(
  f: Readonly<ModelFrame>,
  aspect: number,
  cx: number,
  cy: number,
  w: number,
  h: number,
  out: ArsenalCameraPose,
): ArsenalCameraPose {
  const A = ARSENAL_SCENE;
  const tan = Math.tan(((A.fovYDeg / 2) * Math.PI) / 180);
  const wide = f.radius / (A.fill * Math.max(0.05, w) * tan * aspect);
  const tall = f.halfHeight / (A.fill * Math.max(0.05, h) * tan);
  // A arma de lado cabe no espaço; apontada para cá, a frente dela fica mais perto (e maior): meio raio de folga na
  // largura (de frente ela é estreita) e o raio inteiro na altura (a granada e a tagarela são quase tão largas quanto altas).
  const need = Math.max(wide + f.radius * 0.5, tall + f.radius);
  const dist = Math.max(A.minDist, Math.min(A.maxDist, need));
  out.x = A.x - (cx - 0.5) * 2 * tan * aspect * dist;
  out.y = A.y + (cy - 0.5) * 2 * tan * dist;
  out.z = A.z + dist;
  out.yaw = 0;
  out.pitch = 0;
  out.fovYDeg = A.fovYDeg;
  return out;
}

/** Uma arma com a ficha pronta (a cena monta da `WeaponDef`: `weaponSheets`). */
export interface ArsenalWeapon {
  readonly code: number;
  readonly id: string;
  readonly name: string;
  /** O tipo e a munição de nascer. */
  readonly caption: string;
  readonly hint: string;
  readonly bars: readonly { readonly name: string; readonly value: number }[];
}

export interface ArsenalDeps {
  /** O arsenal inteiro da sim. */
  readonly weapons: readonly ArsenalWeapon[];
  /** O modelo de cada código (`NO_MODEL` = sem) e os documentos, na mesma ordem. */
  readonly modelOf: (code: number) => number;
  readonly models: readonly ModelDocument[];
  readonly noModel: number;
  readonly memory: LoadoutMemory;
  /** A arma com que abre (a do Testar, na volta do Treino). */
  readonly weapon?: number;
  /** "Reduzir efeitos": a arma não gira sozinha nem flutua (à mão, gira). */
  reduced(): boolean;
}

export interface Arsenal {
  readonly camera: MapCamera;
  /** A luz e a neblina do Ringue. */
  readonly env: typeof ARSENAL_SCENE.env;
  /** O código da arma à mostra (a do Testar). */
  readonly weapon: number;
  /** O layout do último quadro e o foco (os testes). */
  readonly layout: LayoutResult | null;
  readonly focus: string | null;
  frame(dt: number, input: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame): SceneSignal;
  draw(list: DrawList, ui: UiFrame): void;
  /** Põe a arma no buffer dos itens; devolve quantos. */
  place(out: ProjectileBuffer): number;
  /** Um botão (o `frame` chama pelo menu; os testes, direto). */
  act(action: string): SceneSignal;
}

const THROWABLE = 'throwable';
type ArsenalClass = WeaponClass | typeof THROWABLE;
const CLASSES: readonly ArsenalClass[] = [...WEAPON_CLASSES, THROWABLE];

export function createArsenal(deps: ArsenalDeps): Arsenal {
  const A = ARSENAL_SCENE;
  const G = WEAPON_GRID_ACTION;
  const byId = new Map(deps.weapons.map((w) => [w.id, w]));
  const byCode = new Map(deps.weapons.map((w) => [w.code, w]));
  const newCodes = NEW_WEAPONS.map((id) => byId.get(id)?.code ?? -1);
  const codesIn = (c: ArsenalClass): number[] =>
    (c === THROWABLE ? [GRENADE_ID] : CLASS_WEAPONS[c])
      .map((id) => byId.get(id)?.code ?? -1)
      .filter((code) => code >= 0);
  const classOfCode = (code: number): ArsenalClass => classOf(byCode.get(code)?.id ?? '') ?? THROWABLE;
  const menu = createMenuController();
  const camera: ArsenalCameraPose = { name: 'arsenal', x: A.x, y: A.y, z: A.z + 2, yaw: 0, pitch: 0, fovYDeg: 38 };
  const frames = new Map<number, ModelFrame>();
  const first = deps.weapon !== undefined && byCode.has(deps.weapon) ? deps.weapon : codesIn(CLASSES[0]!)[0]!;
  let shown = first;
  let cls = classOfCode(first);
  /** A arma confirmada: o ponteiro que passa por cima das outras a caminho do Testar não a troca. */
  let locked = false;
  let built: string | null = null;
  let yaw: number = A.startYaw;
  let clock = 0;
  let dragging = false;
  let dragX = 0;
  let narrow = false;
  /** O espaço livre do último desenho (frações da tela): a tela refeita só tem layout de novo no `draw`. */
  const room = { cx: 0.76, cy: 0.6, w: 0.38, h: 0.45, left: 0.55 };

  // A mesma regra do seletor: NOVA é a arma do M14 que o P1 ainda não usou (as de antes ele já conhece).
  const isNew = (code: number): boolean => newCodes.includes(code) && !deps.memory.tried(0, code);
  const used = newCodes.filter((code) => !isNew(code)).length;

  function frameOf(code: number): ModelFrame {
    let f = frames.get(code);
    if (f === undefined) {
      const doc = deps.models[deps.modelOf(code)];
      f = doc !== undefined ? modelFrame(doc) : { cx: 0, cy: 0, cz: 0, radius: 0.5, halfHeight: 0.2 };
      frames.set(code, f);
    }
    return f;
  }

  function show(code: number): void {
    if (code === shown) return;
    shown = code;
    yaw = A.startYaw;
  }

  function rebuild(): void {
    built = menu.focusedId;
    const weapon = byCode.get(shown)!;
    menu.setRoot(
      weaponGridScreen({
        titleKey: 'mode.name.arsenal',
        note: t('arsenal.used', { n: used, all: newCodes.length }),
        back: 'none',
        stage: true,
        narrow,
        classes: CLASSES.map((c) => ({
          id: c,
          name: t((c === THROWABLE ? 'weapon.category.throwable' : `weapon.class.${c}`) as StringKey),
          selected: c === cls,
        })),
        weapons: codesIn(cls).map((code) => ({
          id: String(code),
          name: byCode.get(code)!.name,
          selected: code === shown,
          // O valor vazio deixa todos os nomes à esquerda, com a marca ou sem ela.
          ...(narrow ? {} : { value: isNew(code) ? t('weapon.new') : '' }),
        })),
        card: {
          name: weapon.name,
          lines: [weapon.caption, ...(narrow && isNew(shown) ? [t('weapon.new')] : [])],
          hint: wrapChars(weapon.hint, narrow ? 27 : 36),
          bars: weapon.bars,
        },
        buttons: [
          { id: ARSENAL_ACTION.back, labelKey: 'menu.back', variant: 'secondary' },
          { id: ARSENAL_ACTION.test, labelKey: 'arsenal.test', variant: 'primary' },
        ],
        focus: G.weapon + String(shown),
      }),
    );
  }

  /** O foco andou: a classe abre na última usada dela (ou na 1ª); a arma com o foco vai para o palco. */
  function follow(): void {
    const f = menu.focusedId ?? '';
    if (f.startsWith(G.class)) {
      const next = f.slice(G.class.length) as ArsenalClass;
      if (next !== cls && CLASSES.includes(next)) {
        cls = next;
        const own = codesIn(next);
        const last = next === THROWABLE ? -1 : deps.memory.last(0, next);
        show(own.includes(last) ? last : own[0]!);
        locked = false;
      }
    } else if (f.startsWith(G.weapon) && !locked) {
      const code = Number(f.slice(G.weapon.length));
      if (codesIn(cls).includes(code)) show(code);
    }
    rebuild();
  }

  function rectOf(id: string): Rect | null {
    const l = menu.layout;
    const node = l?.byId.get(id);
    return (node !== undefined ? l!.rects.get(node) : undefined) ?? null;
  }

  /** O espaço livre: à direita das armas, entre a ficha e os botões. */
  function measure(ui: UiFrame): void {
    const w = Math.max(1, ui.width);
    const h = Math.max(1, ui.height);
    const list = rectOf('weapons');
    const card = rectOf('stage-card');
    const foot = rectOf('buttons');
    const left = list !== null ? list.x + list.w : w * 0.5;
    const right = card !== null ? card.x + card.w : w * 0.95;
    const top = card !== null ? card.y + card.h : h * 0.4;
    const bottom = foot !== null ? foot.y : h * 0.9;
    room.left = left / w;
    room.cx = (left + right) / 2 / w;
    room.cy = (top + bottom) / 2 / h;
    room.w = (right - left) / w;
    room.h = (bottom - top) / h;
  }

  function turn(dt: number, raw: Readonly<RawInputState>, ui: UiFrame): void {
    let hand = 0;
    for (const pad of raw.gamepads) {
      const x = pad.connected ? (pad.axes[2] ?? 0) : 0;
      if (Math.abs(x) > A.stickDeadzone) hand += x * A.stickRadS * dt;
    }
    const touch = raw.touches[0];
    const touching = touch?.active === true;
    const x = touching ? touch.x : raw.pointerX;
    const y = touching ? touch.y : raw.pointerY;
    if ((raw.mouseButtons & 1) === 0 && !touching) dragging = false;
    else if (dragging) {
      hand += ((x - dragX) / Math.max(1, ui.width)) * A.dragRad;
      dragX = x;
    } else if (menu.layout !== null && hitTest(menu.layout, x, y) === null && x > room.left * ui.width) {
      dragging = true;
      dragX = x;
    }
    yaw += hand;
    if (hand === 0 && !dragging && !deps.reduced()) yaw += A.turnRadS * dt;
    yaw %= Math.PI * 2;
    clock += dt;
  }

  const api: Arsenal = {
    camera,
    env: A.env,
    get weapon() {
      return shown;
    },
    get layout() {
      return menu.layout;
    },
    get focus() {
      return menu.focusedId;
    },
    act(action) {
      if (action === ARSENAL_ACTION.back) return 'quit';
      if (action === ARSENAL_ACTION.test) return 'test';
      if (action.startsWith(G.weapon)) {
        locked = false;
        menu.focus(action);
        follow();
        locked = true;
        // Confirmar a arma leva ao Testar: mais um confirmar abre o Treino.
        menu.focus(ARSENAL_ACTION.test);
      } else if (action.startsWith(G.class)) {
        menu.focus(action);
        follow();
        menu.focus(G.weapon + String(shown));
      }
      rebuild();
      return 'none';
    },
    frame(dt, input, raw, ui) {
      if (input.pressed('up') || input.pressed('down') || input.pressed('left') || input.pressed('right'))
        locked = false;
      const tight = ui.width / Math.max(1e-6, ui.scale) < WEAPON_GRID.narrowBelow;
      if (tight !== narrow) {
        narrow = tight;
        rebuild();
      }
      const nav = menu.update(input, raw, ui);
      if (nav.back) return 'quit';
      if (nav.activated !== null) {
        const signal = api.act(nav.activated);
        if (signal !== 'none') return signal;
      } else if (menu.focusedId !== built) follow();
      turn(dt, raw, ui);
      const aspect = ui.width / Math.max(1, ui.height);
      arsenalCameraPose(frameOf(shown), aspect, room.cx, room.cy, room.w, room.h, camera);
      return 'none';
    },
    draw(list, ui) {
      menu.draw(list, ui);
      measure(ui);
    },
    place(out) {
      const model = deps.modelOf(shown);
      if (model === deps.noModel) return 0;
      const f = frameOf(shown);
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      out.model[0] = model;
      // O modelo gira em volta do centro dele (a origem é a mão).
      out.position[0] = A.x - (f.cx * c + f.cz * s);
      out.position[1] = A.y - f.cy + (deps.reduced() ? 0 : Math.sin(clock * A.bobHz * Math.PI * 2) * A.bobM);
      out.position[2] = A.z - (-f.cx * s + f.cz * c);
      out.yaw[0] = yaw;
      out.pitch[0] = 0;
      out.roll[0] = 0;
      for (let k = 0; k < 3; k++) out.light[k] = A.light[k]!;
      // Longe do chão: a sombra-blob só apareceria atrás da ficha.
      out.noShadow[0] = 1;
      return 1;
    },
  };
  menu.focus(G.weapon + String(shown));
  rebuild();
  return api;
}
