import type { FigureLook, MapCamera, MapDocument } from '@boboforces/format';
import type { MenuInput, RawInputState } from '@boboforces/input';
import { ACTOR_KIND } from '@boboforces/render/data';
import { createRng } from '@boboforces/shared';
import { buildTabbed, hitTest, t, TABBED_ROW_PREFIX, TABBED_TAB_PREFIX, type DrawList } from '@boboforces/ui';
import {
  BOBO_TAB_KEYS,
  BOBO_TABS,
  BOBO_TURN_STEP_DEG,
  boboRows,
  boboSummary,
  normalizeTurn,
  randomBobo,
  stepBobo,
  stepPreview,
} from '../bobo-editor.ts';
import { createMenuController, followTab, type UiFrame } from '../menu.ts';
import type { SceneBobo, SceneSignal } from '../scene-api.ts';

/**
 * M2 (fase 6c): o Meu Bobo numa cena própria (o editor precisa do bobo em 3D, e o 3D só existe no pacote da cena).
 * O Ringue carrega (é pequeno), um manequim entra no meio do tablado e uma câmera fixa o enquadra no terço esquerdo; o
 * painel do editor fica à direita. Cada mudança vale na hora e vai para o `bobo@1`. M13 (Q3a): o bobo não gira mais
 * sozinho (virava as costas enquanto se editava): gira à mão (o analógico direito, o arrasto); nas abas da cabeça a câmera
 * chega perto e ele fica de frente; o Desfazer volta até 20 mudanças.
 */
export const WARDROBE = {
  mannequin: 'vestiario',
  camera: 'vestiario',
  /** Id do look do manequim (refeito a cada mudança pelo `SceneFigures.restyle`). */
  lookId: 'meu-bobo',
  /** O bobo no meio do tablado do Ringue (topo a 1,5 m), de frente para +Z (para a câmera). */
  x: 24,
  y: 1.5,
  z: 24,
  yaw: Math.PI,
  /** A câmera, 3,3 m na frente e 1,6 m à direita, olhando reto (o bobo fica à esquerda da tela, longe do painel). */
  camera3: { x: 25.6, y: 2.7, z: 27.3, lookY: 2.35, fovYDeg: 52, dist: 3.3 },
  /**
   * M13 (Q3a): a câmera da cabeça (as abas Rosto, Cabelo e Acessórios): na frente, na altura dos olhos (o topo a 1,5 m +
   * o olho a 1,55 m), mais fechada. R37: a distância sai do espaço à esquerda do painel: a cabeça (`headM` de largura, a
   * frente a `frontM` do centro dela) fica com `fill` desse espaço, entre `minDist` e `maxDist` (1,8 m no 16:9 de
   * 1280×720, ~2,1 no 640×360, ~1,3 no celular). Era 1,3 m fixo, acertado com o bobo congelado no alto pelo nascer:
   * com ele no chão, a cabeça passava da borda esquerda.
   */
  cameraHead: { y: 3.05, lookY: 2.98, fovYDeg: 40, headM: 0.56, frontM: 0.28, fill: 0.75, minDist: 1.2, maxDist: 3 },
  /**
   * M12 (fase 5): o Meu Bobo vivo. O manequim do vestiário tem entidade PRÓPRIA (a 0 é a dos manequins congelados dos
   * prints e dos testes): o rig respira, pisca e dá o passinho no giro. A cada troca de peça ele nasce de novo (as
   * partes caem e encaixam em `respawnS`, o nascer do rig).
   */
  entity: 0xfffb0001,
  respawnS: 0.4,
  /**
   * R37: o tipo do boneco no `ActorBuffer`: bobo, não manequim. O quadro dos bonecos (`figure-frame.ts`) só posa um
   * manequim quando a chave dele muda (posição, giro, roupa…); no M12 o bobo girava sozinho e a chave mudava todo
   * quadro, mas desde o giro à mão (M13, Q3a) ela fica parada e o boneco congelava no 1º quadro do nascer (as partes no
   * alto, "pulando", com a sombra no chão lá embaixo). Como o boneco do clipe dos prints: entidade própria e tipo bobo.
   */
  actorKind: ACTOR_KIND.bobo,
} as const;

/**
 * M12 (fase 5): o "nascer" do Meu Bobo a cada troca. `restart` na troca; `take(dt)` uma vez por quadro diz se o bit
 * `spawning` do boneco vai ligado. Troca no meio de um nascer: 1 quadro desligado antes (o rig nasce na BORDA do bit).
 */
export interface WardrobePuppet {
  restart(): void;
  take(dt: number): boolean;
}

export function createWardrobePuppet(respawnS: number = WARDROBE.respawnS): WardrobePuppet {
  let t = Infinity;
  let gap = false;
  return {
    restart() {
      if (t < respawnS) gap = true;
      t = 0;
    },
    take(dt) {
      if (gap) {
        gap = false;
        return false;
      }
      if (!(t < respawnS)) return false;
      t += dt > 0 ? dt : 0;
      return true;
    },
  };
}

/** M13 (Q3a): o botão de baixo é o Desfazer (o "Sortear um bobo" da aba Pronto sorteia). */
export const WARDROBE_ACTION = { back: 'back', undo: 'undo' } as const;

/** O mapa com o manequim e a câmera do Meu Bobo (o loading passa este documento para a cena). */
export function wardrobeMap(doc: MapDocument): MapDocument {
  const W = WARDROBE;
  const c = W.camera3;
  const dz = W.z - c.z;
  return {
    ...doc,
    markers: {
      ...doc.markers,
      mannequins: [
        ...doc.markers.mannequins,
        {
          name: W.mannequin,
          x: W.x,
          y: W.y,
          z: W.z,
          yaw: W.yaw,
          look: 'recruit',
          team: -1,
          zombie: false,
          pose: 'stand',
          weapon: 'rifle',
        },
      ],
      cameras: [
        ...doc.markers.cameras,
        {
          name: W.camera,
          x: c.x,
          y: c.y,
          z: c.z,
          // Reto para −Z (yaw 0), um pouco para baixo, até o peito do bobo.
          yaw: 0,
          pitch: Math.atan2(c.lookY - c.y, Math.abs(dz)),
          fovYDeg: c.fovYDeg,
        },
      ],
    },
  };
}

export interface WardrobeDeps {
  readonly bobo: SceneBobo;
  /** Veste o manequim com o look no time da prévia (−1 sem time). */
  apply(look: FigureLook, team: number): void;
  /** O giro do manequim, em graus. */
  turn(deg: number): void;
  readonly seed: number;
  log(line: string): void;
}

export interface Wardrobe {
  /** Um frame do editor: `quit` = Voltar. */
  frame(dt: number, input: MenuInput, raw: Readonly<RawInputState>, ui: UiFrame): SceneSignal;
  draw(list: DrawList, ui: UiFrame): void;
  /**
   * M13 (Q3a): a câmera do editor (a cena usa como a câmera fixa), refeita a cada quadro: de longe (o corpo) ou de perto
   * (a cabeça, nas abas Rosto, Cabelo e Acessórios), com o bobo no meio do espaço à esquerda do painel.
   */
  readonly camera: MapCamera;
  /** M13 (Q3a): quantas mudanças o Desfazer ainda volta (os testes). */
  readonly undoDepth: number;
  /** M13 (Q3a): um botão, aba ou linha (o `frame` chama pelo menu; os testes, direto). */
  act(action: string, delta?: number): SceneSignal;
  /** M13 (Q3a): a aba aberta (as da cabeça: 1 a 3). */
  readonly tab: number;
}

/** M13 (Q3a): as abas da cabeça (a câmera chega perto e o bobo fica de frente). */
const HEAD_TABS: ReadonlySet<string> = new Set(['face', 'hair', 'extras']);
/** M13 (Q3a): o Desfazer guarda até tantas mudanças na sessão do editor. */
export const BOBO_UNDO_MAX = 20;
/** M13 (Q3a): o giro à mão: o analógico direito (graus por segundo, com a zona morta) e o arrasto (a largura toda). */
const STICK_TURN_DEG_S = 180;
const STICK_DEADZONE = 0.25;
const DRAG_TURN_DEG = 360;

/**
 * M13 (Q3a): a pose da câmera do Meu Bobo (pura): `close` = a cabeça; `aspect` = largura/altura da tela; `center` = onde
 * o bobo deve aparecer, em fração da largura (o meio do espaço livre à esquerda do painel: no celular, o painel toma
 * mais da tela e a câmera abre espaço). A câmera olha reto para −Z, deslocada para a direita.
 */
export function wardrobeCameraPose(
  close: boolean,
  aspect: number,
  center: number,
  out: WardrobeCameraPose,
): WardrobeCameraPose {
  const W = WARDROBE;
  const c = close ? W.cameraHead : W.camera3;
  const half = Math.tan(((c.fovYDeg / 2) * Math.PI) / 180) * Math.max(0.5, aspect);
  const f = Math.max(0.1, Math.min(0.5, center));
  // R37: de perto, a distância em que a cabeça ocupa `fill` do espaço livre (2 × `f` da largura).
  const H = W.cameraHead;
  const dist = close
    ? Math.max(H.minDist, Math.min(H.maxDist, H.frontM + H.headM / (H.fill * 4 * f * half)))
    : W.camera3.dist;
  out.x = W.x + dist * (0.5 - f) * 2 * half;
  out.y = c.y;
  out.z = W.z + dist;
  out.yaw = 0;
  out.pitch = Math.atan2(c.lookY - c.y, dist);
  out.fovYDeg = c.fovYDeg;
  return out;
}

/** A pose mutável da câmera (o `MapCamera` que a cena lê a cada quadro). */
export interface WardrobeCameraPose {
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fovYDeg: number;
}

export function createWardrobe(deps: WardrobeDeps): Wardrobe {
  let doc = deps.bobo.current;
  let tab = 0;
  let preview = -1;
  /** M13 (Q3a): o giro é à mão (o bobo não vira as costas sozinho enquanto se edita); 0 = de frente. */
  let turn = 0;
  const rng = createRng(deps.seed >>> 0).fork('meu-bobo');
  const menu = createMenuController();
  /** M13 (Q3a): os bobos de antes de cada mudança (o Desfazer volta um por vez). */
  const undo: (typeof doc)[] = [];
  let note = '';
  const camera: WardrobeCameraPose = { name: WARDROBE.camera, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fovYDeg: 52 };
  wardrobeCameraPose(false, 16 / 9, 0.27, camera);
  // O arrasto: o mouse ou o 1º dedo que desceu fora dos botões.
  let dragging = false;
  /** O grau que a linha Girar mostra. */
  let shownTurn = 0;
  let dragX = 0;

  function rebuild(): void {
    shownTurn = normalizeTurn(turn);
    menu.setRoot(
      buildTabbed({
        titleKey: 'menu.bobo',
        tabs: BOBO_TABS.map((k) => BOBO_TAB_KEYS[k]),
        tab,
        rows: boboRows(BOBO_TABS[tab]!, doc, preview, turn),
        summary: boboSummary(doc),
        note,
        buttons: [
          { id: WARDROBE_ACTION.back, labelKey: 'menu.back', variant: 'secondary' },
          // M13 (Q3a): o botão de baixo é o Desfazer (o "Aleatório" fazia o mesmo que o "Sortear um bobo" da aba).
          { id: WARDROBE_ACTION.undo, labelKey: 'bobo.undo', variant: 'secondary' },
        ],
        panel: true,
      }),
    );
  }

  function commit(next: typeof doc): void {
    if (next === doc) return;
    undo.push(doc);
    if (undo.length > BOBO_UNDO_MAX) undo.shift();
    doc = next;
    deps.bobo.save(doc);
    deps.apply(doc.look, preview);
  }

  function setTab(next: number): void {
    tab = next;
    // Nas abas da cabeça, o bobo fica de frente (a câmera chega perto).
    if (HEAD_TABS.has(BOBO_TABS[tab]!)) turn = 0;
  }

  /** O giro à mão: o analógico direito e o arrasto fora do painel. */
  function manualTurn(dt: number, raw: Readonly<RawInputState>, ui: UiFrame): void {
    for (let i = 0; i < raw.gamepads.length; i++) {
      const pad = raw.gamepads[i]!;
      if (!pad.connected) continue;
      const x = pad.axes[2] ?? 0;
      if (Math.abs(x) > STICK_DEADZONE) turn += x * STICK_TURN_DEG_S * dt;
    }
    const touch = raw.touches[0];
    const down = (raw.mouseButtons & 1) !== 0 || touch?.active === true;
    const x = touch?.active === true ? touch.x : raw.pointerX;
    const y = touch?.active === true ? touch.y : raw.pointerY;
    if (!down) dragging = false;
    else if (!dragging) {
      const layout = menu.layout;
      if (layout !== null && hitTest(layout, x, y) === null && x < panelLeft(ui)) {
        dragging = true;
        dragX = x;
      }
    } else {
      turn += ((x - dragX) / Math.max(1, ui.width)) * DRAG_TURN_DEG;
      dragX = x;
    }
    turn %= 360;
  }

  /** A borda esquerda do painel, em px reais (sem layout ainda, 55% da tela). */
  function panelLeft(ui: UiFrame): number {
    const layout = menu.layout;
    const node = layout?.byId.get('panel');
    const rect = node !== undefined ? layout!.rects.get(node) : undefined;
    return rect !== undefined ? rect.x : ui.width * 0.55;
  }

  deps.apply(doc.look, preview);
  rebuild();
  deps.log(`[meu bobo] abriu: ${doc.preset}`);

  return {
    camera,
    get undoDepth() {
      return undo.length;
    },
    get tab() {
      return tab;
    },
    act(a, delta = 0) {
      if (a === WARDROBE_ACTION.back) {
        deps.log(`[meu bobo] saiu: ${doc.preset}`);
        return 'quit';
      }
      if (a === WARDROBE_ACTION.undo) {
        const prev = undo.pop();
        if (prev !== undefined) {
          doc = prev;
          deps.bobo.save(doc);
          deps.apply(doc.look, preview);
          note = '';
        } else note = t('bobo.undoEmpty');
      } else if (a === `${TABBED_ROW_PREFIX}random`) {
        commit(randomBobo(doc, rng));
        note = '';
      } else if (a.startsWith(TABBED_TAB_PREFIX)) {
        setTab(Number(a.slice(TABBED_TAB_PREFIX.length)));
        note = '';
      } else if (a.startsWith(TABBED_ROW_PREFIX)) {
        const id = a.slice(TABBED_ROW_PREFIX.length);
        if (id === 'preview') {
          preview = stepPreview(preview, delta);
          deps.apply(doc.look, preview);
        } else if (id === 'turn') {
          // Revisão: girar pelo D-pad (sem o analógico, o giro à mão do teclado), de 45 em 45.
          turn = normalizeTurn(turn + BOBO_TURN_STEP_DEG * (delta === 0 ? 1 : delta));
        } else commit(stepBobo(BOBO_TABS[tab]!, doc, id, delta));
        note = '';
      }
      rebuild();
      return 'none';
    },
    frame(dt, input, raw, ui) {
      const nav = menu.update(input, raw, ui);
      if (nav.tab !== 0) {
        setTab((tab + nav.tab + BOBO_TABS.length) % BOBO_TABS.length);
        followTab(menu, tab);
        note = '';
        rebuild();
      } else if (nav.back) return this.act(WARDROBE_ACTION.back);
      else if (nav.activated !== null && this.act(nav.activated, nav.delta) === 'quit') return 'quit';
      manualTurn(dt, raw, ui);
      deps.turn(turn);
      // A linha Girar acompanha o giro à mão (refeita só quando o grau mostrado muda).
      if (normalizeTurn(turn) !== shownTurn) rebuild();
      const close = HEAD_TABS.has(BOBO_TABS[tab]!);
      wardrobeCameraPose(close, ui.width / Math.max(1, ui.height), panelLeft(ui) / 2 / Math.max(1, ui.width), camera);
      return 'none';
    },
    draw(list, ui) {
      menu.draw(list, ui);
    },
  };
}
