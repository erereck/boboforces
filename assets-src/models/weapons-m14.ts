/**
 * M14 (frente M): as 16 armas do arsenal novo (docs/PLANO_M14.md, códigos 32 a 47) e os 3 projéteis delas. Cada arma tem
 * a cara do objeto do nome (a chaleira, a torradeira, a máquina de costura…), nas regras de `weapons.ts`: caixas a
 * 32 px/m, 6 a 20 por arma, cano para −Z, origem no topo da empunhadura, os soquetes e as peças de sempre. O id do modelo
 * é o id da arma (o `game` acha o modelo por ele).
 *
 * O que muda em relação às do M10:
 * - duas armas (ou uma arma e um projétil) por camada (`createM14Layers`), para o orçamento do `modelos64`;
 * - o que acende (lâmpadas, resistências, chama, placar) usa a camada emissiva `mdl_glow`, a mesma do holofote;
 * - `tilted`: caixa inclinada de 36,87° (o triângulo 3-4-5), como malha, porque os vértices de malha são texels inteiros
 *   e com 3-4-5 as medidas múltiplas de 5 caem exatas. Só na marreta, que reta perdia a silhueta; o bumerangue também é
 *   malha, uma tira que segue o contorno (`boomerang`).
 *
 * Em 1ª pessoa o jogador vê a face ESQUERDA, o topo e as costas da arma: é onde ficam os detalhes (o mostrador, a chave de
 * corda, o placar). Nada do time na cor do corpo: o roxo, o verde, o azul e o laranja vivos só em detalhes pequenos.
 */
import { MODEL_FLAG, SKIN_FACE_AXES, type TexelVec3 } from '@boboforces/format';
import {
  FACES,
  LayerCanvas,
  ModelBuilder,
  planCrosses,
  shaded,
  type BoxPaint,
  type BuiltModel,
  type FaceName,
  type Painter,
  type PartBuilder,
  type PlannedCross,
  type Tile,
} from '../../tools/modelgen/src/builder.ts';
import { shiftTone, tone } from '../../tools/skingen/src/palette.ts';
import { combine, grooves, lens, SIDE, stripeRow } from './weapons.ts';

const BLOB = MODEL_FLAG.blobShadow;
const FORWARD: TexelVec3 = [0, 0, -1];
const DOWN: TexelVec3 = [0, -1, 0];

const BLACK = tone('neutro', 0);
const WHITE = tone('neutro', 1);
const CREAM = tone('placa', 3);
const CREAM_DARK = tone('placa', 1);
const CHROME = tone('aco', 3);
const STEEL = tone('aco', 2);
const GUNMETAL = tone('aco', 1);
const NAVY = tone('aco', 0);
const POLYMER = tone('concreto', 1);
const POLYMER_DARK = tone('concreto', 0);
const RED = tone('tijolo', 2);
const RED_DARK = tone('tijolo', 1);
const RED_LIGHT = tone('tijolo', 3);
const YELLOW = tone('amarelo', 2);
const GOLD = tone('amarelo', 1);
const WOOD = tone('madeira', 2);
const WOOD_LIGHT = tone('madeira', 3);
const WOOD_DARK = tone('madeira', 1);
const LIME = tone('grama', 4);
const GREEN = tone('grama', 3);
const GREEN_DARK = tone('grama', 1);
const COPPER = tone('laranja', 2);
const COPPER_DARK = tone('laranja', 1);
const COPPER_LIGHT = tone('laranja', 3);
const SKIN = tone('pele', 2);
const SKIN_LIGHT = tone('pele', 3);
const SKIN_DARK = tone('pele', 1);
// As cores vivas (a rampa `time`): só em detalhe pequeno (lâmpada, bolinha, confete), fora o roxo do secador.
const VIVID_ORANGE = tone('time', 0);
const VIVID_BLUE = tone('time', 1);
const VIVID_GREEN = tone('time', 2);
const PURPLE = tone('time', 3);
const GLOW_GAS = tone('emissivo', 0);
const GLOW_WARM = tone('emissivo', 1);
const GLOW_PALE = tone('emissivo', 2);

/** Cores do chiclete, do confete e das frutas. */
const CANDY = [RED_LIGHT, YELLOW, VIVID_BLUE, VIVID_GREEN, PURPLE, VIVID_ORANGE] as const;

// ---------------------------------------------------------------------------------------------------------------
// Pintura e montagem

/** Topo, lados e base com cores próprias (para as cores fora de rampa, em que o `shaded` não acha o tom vizinho). */
function tri(top: number, side: number, bottom: number, detail?: BoxPaint): BoxPaint {
  return (face, p) => {
    p.fill(face === 'top' ? top : face === 'bottom' ? bottom : side);
    detail?.(face, p);
  };
}

/** Retângulo nos dois lados da caixa: `z` a partir da FRENTE e `y` a partir do topo (texels). */
function side(face: FaceName, p: Painter, z: number, y: number, w: number, h: number, rgb: number): void {
  if (face === 'right') p.rect(p.w - z - w, y, w, h, rgb);
  else if (face === 'left') p.rect(z, y, w, h, rgb);
}

/** Anel em volta da caixa (4 faces ao longo de Z), a `z` texels da frente. */
function ring(face: FaceName, p: Painter, z: number, w: number, rgb: number): void {
  if (SIDE(face)) side(face, p, z, 0, w, p.h, rgb);
  else if (face === 'top') p.rect(0, p.h - z - w, p.w, w, rgb);
  else if (face === 'bottom') p.rect(0, z, p.w, w, rgb);
}

/** Boca do cano: um furo preto na face da frente, com `rim` texels de borda. */
function bore(face: FaceName, p: Painter, rim = 0): void {
  if (face === 'front') p.rect(rim, rim, Math.max(1, p.w - 2 * rim), Math.max(1, p.h - 2 * rim), BLACK);
}

/** Bolinhas coloridas em xadrez (chiclete, bola de vidro): uma cor por texel, sem repetir a vizinha. */
function candy(p: Painter, x0: number, y0: number, w: number, h: number, gap: number): void {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      p.px(x0 + x, y0 + y, (x + y) % 2 === 0 ? CANDY[(x * 2 + y * 3 + p.rng.int(0, 2)) % CANDY.length]! : gap);
}

/** Empunhadura com sulcos, guarda e gatilho, com a frente da empunhadura em `z` e o topo em `y`. */
function gripAt(
  body: PartBuilder,
  L: LayerCanvas,
  y: number,
  z: number,
  color: number,
  dark: number,
  trigger = true,
): void {
  body.box([-1, y - 5, z], [2, 5, 3], L, combine(shaded(color), grooves(dark)));
  body.box([-1, y - 2, z - 3], [2, 1, 3], L, shaded(POLYMER_DARK));
  if (trigger) body.box([-0.5, y - 1, z - 2], [1, 1, 1], L, shaded(GUNMETAL));
}

/** cos e sen de 36,87° (3-4-5). */
const TILT_C = 0.8;
const TILT_S = 0.6;

/**
 * Caixa inclinada para a frente (o topo cai para −Z) em 36,87°, em volta de `pivot`: `origin` e `size` são dela, sem
 * giro. A UV é a mesma cruz das caixas (1:1). Vai como malha de 12 triângulos (o `modelgen` conta como uma caixa).
 */
function tilted(
  part: PartBuilder,
  L: LayerCanvas,
  pivot: TexelVec3,
  origin: TexelVec3,
  size: TexelVec3,
  paint: BoxPaint,
): void {
  const [w, h, d] = size;
  const [u, v] = L.allocCross(w, h, d);
  // A mesma ordem do `boxCrossRects`: +X, −X, topo, base, trás, frente.
  const rects = [
    [u, v + d, d, h],
    [u + d + w, v + d, d, h],
    [u + d, v, w, d],
    [u + d + w, v, w, d],
    [u + 2 * d + w, v + d, w, h],
    [u + d, v + d, w, h],
  ] as const;
  const normals: readonly TexelVec3[] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  FACES.forEach((face, f) => {
    const [ru, rv, rw, rh] = rects[f]!;
    paint(face, L.painter(ru, rv, rw, rh, NO_RNG));
    const n = normals[f]!;
    const axes = SKIN_FACE_AXES[f]!;
    const corner = (a: number, b: number): TexelVec3 => {
      const q = [0, 1, 2].map(
        (k) => origin[k]! + size[k]! * (0.5 + n[k]! / 2 + axes.u[k]! * (a - 0.5) + axes.v[k]! * (b - 0.5)),
      );
      return [pivot[0] + q[0]!, pivot[1] + q[1]! * TILT_C + q[2]! * TILT_S, pivot[2] + q[2]! * TILT_C - q[1]! * TILT_S];
    };
    part.quad([corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)], { layer: L, u: ru, v: rv, w: rw, h: rh });
  });
}
/** A pintura das caixas inclinadas não sorteia nada (o `Painter` pede um RNG). */
const NO_RNG = new ModelBuilder('m14', 'pickup', { flags: 0, debrisColor: 0, blocksNav: false }).rng;

// ---------------------------------------------------------------------------------------------------------------
// Camadas

/**
 * As camadas novas, na ordem publicada (a do primeiro uso, pelos códigos das armas). Quem divide cada uma:
 * a Hiccup e Party Popper · b Woodpecker, Comeback e o bumerangue voando · c Pinball e Squeaky Hammer · d Popcorn, Bottle
 * Rocket e o foguetinho · e Sewing Machine e Kettle · f Hair Dryer e Blender · g Chatterbox e Big Sneeze · h Toaster,
 * Gumdrop e o chiclete-bomba.
 */
const LAYER_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export type M14Layers = Readonly<Record<(typeof LAYER_KEYS)[number], LayerCanvas>> & {
  /** A camada emissiva dividida com as props (`mdl_glow`). */
  readonly glow: LayerCanvas;
};

/**
 * As camadas das 16 armas e dos projéteis. Primeiro um ensaio das receitas só mede as caixas; depois cada camada recebe
 * o plano delas da maior para a menor (`planCrosses`): é o que deixa 2 armas caberem em 64×64.
 */
export function createM14Layers(glow = newGlow()): M14Layers {
  const make = (mode: (key: string, name: string) => 'measure' | readonly PlannedCross[]): Omit<M14Layers, 'glow'> =>
    Object.fromEntries(
      LAYER_KEYS.map((key, i) => {
        const name = `mdl_m14_${i + 1}`;
        return [key, new LayerCanvas(name, 'opaque', POLYMER_DARK, mode(key, name))];
      }),
    ) as unknown as Omit<M14Layers, 'glow'>;
  const trial: M14Layers = { ...make(() => 'measure'), glow: newGlow() };
  for (const recipe of [...M14_WEAPON_RECIPES, ...M14_PROJECTILE_RECIPES]) recipe(trial);
  return { ...make((key, name) => planCrosses(name, trial[key as 'a'].measured!)), glow };
}

function newGlow(): LayerCanvas {
  return new LayerCanvas('mdl_glow', 'emissive', GLOW_WARM);
}

function weapon(id: string, debrisColor: number): ModelBuilder {
  return new ModelBuilder(id, 'weapon', { flags: BLOB, debrisColor, blocksNav: false });
}

// ---------------------------------------------------------------------------------------------------------------
// Fuzis

/**
 * Hiccup (`rifle.burst`): fuzil curto verde-limão, com o pente atrás da empunhadura. Os 3 canos empilhados em escada
 * (comprido, médio, curto) e as 3 lâmpadas de lado (verde, amarela, laranja) contam a rajada: hic, hic, hic.
 */
export function hiccup(layers: M14Layers): BuiltModel {
  const m = weapon('rifle.burst', LIME);
  const L = m.useLayer(layers.a);
  const G = m.useLayer(layers.glow);
  const body = m.part('body');
  const bolt = m.part('bolt', body.index);
  const mag = m.part('mag', body.index, [0, -2, 5.5]);

  body.box([-2, -1, -8], [4, 6, 12], L, (face, p) => {
    shaded(LIME)(face, p);
    if (SIDE(face)) {
      p.rect(0, 0, p.w, 1, CREAM);
      p.rect(0, p.h - 1, p.w, 1, GREEN);
      side(face, p, 1, 2, 9, 2, POLYMER_DARK); // o vão das lâmpadas
    }
    if (face === 'front') p.fill(POLYMER_DARK);
  });
  body.box([-1.5, -2, 4], [3, 5, 5], L, (face, p) => {
    shaded(CREAM)(face, p);
    if (SIDE(face)) p.rect(1, 2, p.w - 2, 1, CREAM_DARK);
  });
  body.box([-1.5, -2.5, 9], [3, 6, 1], L, combine(shaded(GREEN), grooves(GREEN_DARK)));
  body.box([-1, 5, -6], [2, 1, 8], L, (face, p) => {
    shaded(POLYMER_DARK)(face, p);
    if (face === 'top') for (let y = 0; y < p.h; y += 2) p.rect(0, y, p.w, 1, POLYMER);
  });
  // Os 3 canos em escada, cada um com o anel da cor da lâmpada dele.
  const barrel =
    (color: number): BoxPaint =>
    (face, p) => {
      shaded(STEEL)(face, p);
      if (SIDE(face)) p.rect(0, 1, p.w, 1, GUNMETAL);
      ring(face, p, 0, 1, color);
      bore(face, p);
    };
  body.box([-1, 3, -18], [2, 2, 10], L, barrel(VIVID_GREEN));
  body.box([-1, 1, -15], [2, 2, 7], L, barrel(YELLOW));
  body.box([-1, -1, -12], [2, 2, 4], L, barrel(VIVID_ORANGE));
  [VIVID_GREEN, GLOW_WARM, VIVID_ORANGE].forEach((color, i) => {
    body.box([-2.5, 1, -7 + i * 3], [5, 2, 2], G, (_f, p) => p.fill(color));
  });
  gripAt(body, L, 0, -1, POLYMER, POLYMER_DARK);
  body.box([-1, 6, 1], [2, 1, 1], L, shaded(POLYMER_DARK));
  body.box([-0.5, 6, -6], [1, 1, 1], L, shaded(VIVID_ORANGE));

  bolt.box([2, 3, -2], [1, 1, 2], L, shaded(CHROME));

  mag.box([-1, -5, -1.5], [2, 5, 3], L, combine(shaded(POLYMER), stripeRow(1, LIME), stripeRow(3, LIME)));
  mag.box([-1, -6, -1.5], [2, 1, 3], L, shaded(LIME));

  m.socket('hand_r', body.index, [0, -2.5, 0.5], FORWARD);
  m.socket('hand_l', body.index, [0, -1.5, -10], FORWARD);
  m.socket('muzzle', body.index, [0, 4, -18], FORWARD);
  m.socket('mag', body.index, [0, -2, 5.5], DOWN);
  m.socket('sight', body.index, [0, 7.5, 1], FORWARD);
  return m.build();
}

/**
 * Woodpecker (`rifle.heavy`): fuzil comprido de madeira, com furos de bicada no guarda-mão, e a cabeça do pica-pau no
 * cano: a crista vermelha é a massa de mira, a bala sai pelo bico.
 */
export function woodpecker(layers: M14Layers): BuiltModel {
  const m = weapon('rifle.heavy', WOOD);
  const L = m.useLayer(layers.b);
  const body = m.part('body');
  const bolt = m.part('bolt', body.index);
  const mag = m.part('mag', body.index, [0, 0, -3]);

  const grain: BoxPaint = (face, p) => {
    shaded(WOOD_LIGHT)(face, p);
    if (SIDE(face) || face === 'top') for (let x = 1; x < p.w; x += 4) p.rect(x, 1, 3, 1, WOOD);
  };
  body.box([-1.5, -2.5, 5], [3, 5, 9], L, (face, p) => {
    grain(face, p);
    side(face, p, 0, 0, 1, p.h, WOOD_DARK);
    side(face, p, 2, 3, 3, 2, WOOD_DARK);
  });
  body.box([-1.5, 0, -6], [3, 4, 11], L, (face, p) => {
    shaded(GUNMETAL)(face, p);
    if (face === 'right') p.rect(4, 1, 4, 1, NAVY);
    if (SIDE(face)) p.rect(0, p.h - 1, p.w, 1, NAVY);
  });
  body.box([-1.5, 0, -17], [3, 3, 11], L, (face, p) => {
    grain(face, p);
    // Os furos das bicadas.
    for (const [z, y] of [
      [2, 0],
      [4, 2],
      [7, 1],
      [9, 0],
    ] as const)
      side(face, p, z, y, 1, 1, tone('madeira', 0));
  });
  body.box([-1.5, -3, 14], [3, 6, 1], L, combine(shaded(RED), grooves(RED_DARK)));
  body.box([-1, 1, -22], [2, 2, 5], L, shaded(NAVY));
  // A cabeça: preta, com a faixa branca do rosto e o olho; a crista vermelha para trás; o bico em dois.
  body.box([-2.5, -0.5, -28], [5, 5, 6], L, (face, p) => {
    shaded(NAVY)(face, p);
    side(face, p, 0, 3, 6, 1, CREAM);
    side(face, p, 1, 1, 2, 2, WHITE);
    side(face, p, 1, 2, 1, 1, BLACK);
    side(face, p, 0, 4, 3, 1, RED_LIGHT);
    if (face === 'front') p.rect(0, 3, p.w, 1, CREAM);
  });
  body.box([-1.5, 4.5, -28], [3, 1, 6], L, shaded(RED_LIGHT));
  body.box([-1, 5.5, -26], [2, 1, 6], L, shaded(RED_LIGHT));
  body.box([-1, 1.5, -35], [2, 1, 7], L, shaded(YELLOW));
  body.box([-1, 0.5, -33], [2, 1, 5], L, shaded(GOLD));
  body.box([-1, -5, 2], [2, 5, 3], L, combine(shaded(WOOD), grooves(WOOD_DARK)));
  body.box([-1, -2, -1], [2, 1, 3], L, shaded(NAVY));
  body.box([-0.5, -1, 0], [1, 1, 1], L, shaded(CHROME));
  body.box([-1, 4, 1], [2, 2, 1], L, shaded(NAVY));

  bolt.box([1.5, 2, -1], [2, 1, 1], L, shaded(CHROME));
  mag.box([-1, -5, -2], [2, 5, 4], L, combine(shaded(NAVY), stripeRow(4, RED), stripeRow(1, GUNMETAL)));

  m.socket('hand_r', body.index, [0, -2.5, 3.5], FORWARD);
  m.socket('hand_l', body.index, [0, -0.5, -12], FORWARD);
  m.socket('muzzle', body.index, [0, 1.5, -35], FORWARD);
  m.socket('mag', body.index, [0, 0, -3], DOWN);
  m.socket('sight', body.index, [0, 7, 1], FORWARD);
  return m.build();
}

/**
 * Pinball (`rifle.ricochet`): a mesa de pinball virou fuzil. Corpo cromado, o tampo azul com as luzes, os 3 batedores,
 * o placar aceso virado para o jogador, as palhetas de lado, o cano de mola com o para-choque vermelho, as bolinhas no
 * pente e, atrás, o lançador de mola (a peça `bolt`).
 */
export function pinball(layers: M14Layers): BuiltModel {
  const m = weapon('rifle.ricochet', CHROME);
  const L = m.useLayer(layers.c);
  const G = m.useLayer(layers.glow);
  const body = m.part('body');
  const plunger = m.part('bolt', body.index);
  const mag = m.part('mag', body.index, [0, 0, -7]);

  body.box([-2.5, 0, -14], [5, 4, 15], L, (face, p) => {
    tri(NAVY, CHROME, GUNMETAL)(face, p);
    if (face === 'top') {
      // O tampo: a moldura cromada e as luzes das pistas.
      p.rect(0, 0, 1, p.h, CHROME);
      p.rect(p.w - 1, 0, 1, p.h, CHROME);
      for (const [x, y, c] of [
        [1, 1, RED_LIGHT],
        [3, 1, RED_LIGHT],
        [2, 3, YELLOW],
        [2, 5, YELLOW],
        [2, 7, YELLOW],
        [1, 9, VIVID_GREEN],
        [3, 11, VIVID_GREEN],
      ] as const)
        p.px(x, y, c);
    }
    if (SIDE(face)) {
      p.rect(0, 0, p.w, 1, CREAM);
      side(face, p, 0, 2, p.w, 1, RED);
      for (let x = 1; x < p.w; x += 3) side(face, p, x, 2, 1, 1, YELLOW);
      p.rect(0, 3, p.w, 1, STEEL);
    }
    if (face === 'back') p.rect(1, 1, 3, 2, NAVY);
  });
  const bumper = body.box([-2, 4, -11], [2, 1, 2], L, tri(WHITE, RED, RED));
  body.boxLike([0, 4, -8.5], bumper);
  body.boxLike([-1.5, 4, -5.5], bumper);
  // O placar.
  body.box([-3, 3.5, -15], [6, 5, 2], L, (face, p) => {
    tri(CREAM, RED, RED_DARK)(face, p);
    if (face === 'front') {
      p.rect(1, 1, 4, 3, NAVY);
      p.px(2, 2, YELLOW);
      p.px(3, 2, YELLOW);
    }
  });
  body.box([-2.5, 4.5, -13], [5, 3, 1], G, (face, p) => {
    p.fill(NAVY);
    if (face !== 'back') return;
    // "10" em luz: os dígitos numa tela de 5 × 3.
    for (const [x, y] of [
      [0, 0],
      [0, 1],
      [0, 2],
      [2, 0],
      [3, 0],
      [4, 0],
      [2, 1],
      [4, 1],
      [2, 2],
      [3, 2],
      [4, 2],
    ] as const)
      p.px(x, y, GLOW_WARM);
  });
  const flipper = body.box([-4, 1, -13], [2, 1, 4], L, shaded(YELLOW));
  body.boxLike([2, 1, -13], flipper, { mirror: true });
  // Cano de mola e o para-choque de borracha.
  body.box([-1.5, 0.5, -20], [3, 3, 6], L, (face, p) => {
    p.fill(CHROME);
    for (let z = 0; z < 6; z += 2) ring(face, p, z, 1, GUNMETAL);
  });
  body.box([-2.5, -0.5, -22], [5, 5, 2], L, (face, p) => {
    shaded(RED_LIGHT)(face, p);
    ring(face, p, 1, 1, CREAM);
    bore(face, p, 1);
  });
  gripAt(body, L, 0, -2, RED, RED_DARK);
  // As pernas da mesa são a coronha.
  const leg = body.box([-2.5, 0, 1], [1, 1, 8], L, shaded(CHROME));
  body.boxLike([1.5, 0, 1], leg);
  body.box([-3, -2, 9], [6, 3, 1], L, combine(shaded(RED), stripeRow(1, YELLOW)));

  plunger.box([-0.5, 1.5, 1], [1, 1, 4], L, (face, p) => {
    p.fill(CHROME);
    for (let z = 0; z < 4; z += 2) ring(face, p, z, 1, NAVY);
  });
  plunger.box([-1, 1, 5], [2, 2, 1], L, shaded(RED_LIGHT));

  mag.box([-1.5, -4, -2.5], [3, 4, 5], L, (face, p) => {
    shaded(NAVY)(face, p);
    if (face === 'top' || face === 'bottom') return;
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < p.w; x++) if ((x + y) % 2 === 0) p.px(x, y, y === 0 ? WHITE : CHROME);
    p.rect(0, 3, p.w, 1, RED);
  });

  m.socket('hand_r', body.index, [0, -2.5, -0.5], FORWARD);
  m.socket('hand_l', body.index, [-1, -0.5, -12], FORWARD);
  m.socket('muzzle', body.index, [0, 2, -22], FORWARD);
  m.socket('mag', body.index, [0, 0, -7], DOWN);
  m.socket('sight', body.index, [0, 9.5, -13], FORWARD);
  return m.build();
}

// ---------------------------------------------------------------------------------------------------------------
// SMGs

/**
 * Popcorn (`smg.rapid`): a pipoqueira. O balde listrado de vermelho e creme é o pente, com a pipoca transbordando dos
 * dois lados do cano, que termina num funil amarelo.
 */
export function popcorn(layers: M14Layers): BuiltModel {
  const m = weapon('smg.rapid', CREAM);
  const L = m.useLayer(layers.d);
  const body = m.part('body');
  const bolt = m.part('bolt', body.index);
  const bucket = m.part('mag', body.index, [0, 0, -9]);

  const stripes: BoxPaint = (face, p) => {
    p.fill(face === 'bottom' ? CREAM_DARK : CREAM);
    if (face === 'top' || face === 'bottom') return;
    for (let x = 0; x < p.w; x += 2) p.rect(x, 0, 1, p.h, RED);
  };
  const kernel: BoxPaint = (face, p) => {
    p.fill(face === 'bottom' ? tone('areia', 3) : face === 'top' ? WHITE : CREAM);
    p.px(face === 'left' ? 1 : 0, 1, YELLOW);
  };
  bucket.box([-3.5, -4, -3], [7, 4, 7], L, (face, p) => {
    stripes(face, p);
    if (face !== 'top' && face !== 'bottom') p.rect(0, 0, p.w, 1, WHITE);
  });
  bucket.box([-2.5, -7, -2], [5, 3, 5], L, stripes);
  bucket.box([-3, 0, -2.5], [6, 1, 6], L, (face, p) => {
    p.fill(CREAM);
    p.blotches(3, YELLOW, 1, 2);
    if (face === 'top') p.blotches(3, WHITE, 1, 2);
  });
  const k = bucket.box([-3.5, 0.5, -3], [2, 2, 2], L, kernel);
  bucket.boxLike([1.5, 0.5, -3], k);
  bucket.boxLike([-3, 1, 1], k);
  bucket.boxLike([1.5, 1, 0.5], k);
  bucket.boxLike([-4, -0.5, -1], k); // a que está caindo do balde

  body.box([-1.5, 0, -6], [3, 4, 10], L, (face, p) => {
    shaded(RED)(face, p);
    if (SIDE(face)) {
      p.rect(0, 0, p.w, 1, YELLOW);
      side(face, p, 2, 2, 5, 1, CREAM); // a plaquinha
      side(face, p, 0, 3, p.w, 1, RED_DARK);
    }
  });
  body.box([-1, 1, -15], [2, 2, 9], L, shaded(STEEL));
  body.box([-1.5, 0.5, -17], [3, 3, 2], L, (face, p) => {
    shaded(GOLD)(face, p);
  });
  body.box([-2, 0, -19], [4, 4, 2], L, (face, p) => {
    shaded(YELLOW)(face, p);
    if (face === 'front') {
      p.rect(1, 1, 2, 2, BLACK);
    }
  });
  gripAt(body, L, 0, 0, CREAM, CREAM_DARK);
  body.box([-0.5, 1, 4], [1, 1, 5], L, shaded(STEEL));
  body.box([-1, -2, 9], [2, 4, 1], L, combine(shaded(RED), stripeRow(1, CREAM), stripeRow(3, CREAM)));
  body.box([-1, 4, 2], [2, 1, 1], L, shaded(POLYMER_DARK));

  bolt.box([1.5, 2, -2], [1, 1, 2], L, shaded(CHROME));

  m.socket('hand_r', body.index, [0, -2.5, 1.5], FORWARD);
  m.socket('hand_l', body.index, [-1.5, -6.5, -9], FORWARD);
  m.socket('muzzle', body.index, [0, 2, -19], FORWARD);
  m.socket('mag', body.index, [0, 0, -9], DOWN);
  m.socket('sight', body.index, [0, 5.5, 2], FORWARD);
  return m.build();
}

/**
 * Sewing Machine (`smg.drum`): a máquina de costura de pé de ferro, preta com os filetes dourados: a coluna, o braço, a
 * cabeça com a agulha e a base de madeira, com o vão no meio. O carretel de linha vermelha é o tambor de 50; a roda
 * dourada (a peça `bolt`) fica virada para o jogador, e a linha corre por cima do braço até a mira.
 */
export function sewingMachine(layers: M14Layers): BuiltModel {
  const m = weapon('smg.drum', NAVY);
  const L = m.useLayer(layers.e);
  const body = m.part('body');
  const wheel = m.part('bolt', body.index, [0, 3, 3]);
  const spool = m.part('mag', body.index, [0, -2.5, -9]);

  const iron = shaded(NAVY);
  body.box([-1.5, 2.5, -13], [3, 3, 11], L, (face, p) => {
    iron(face, p);
    if (SIDE(face)) {
      // O filete dourado com as voltas.
      p.rect(1, 1, p.w - 2, 1, GOLD);
      for (let z = 2; z < p.w - 1; z += 3) side(face, p, z, z % 2 === 0 ? 0 : 2, 1, 1, YELLOW);
    }
    if (face === 'top') p.rect(1, 0, 1, p.h, RED_LIGHT); // a linha
  });
  body.box([-2, -1.5, -2], [4, 7, 5], L, (face, p) => {
    iron(face, p);
    if (SIDE(face)) {
      p.rect(1, 1, 3, 1, GOLD);
      p.rect(1, 5, 3, 1, GOLD);
      p.px(2, 3, YELLOW);
    }
  });
  body.box([-2, -0.5, -17], [4, 6, 4], L, (face, p) => {
    iron(face, p);
    if (SIDE(face)) p.rect(1, 1, 2, 4, GOLD);
    if (face === 'front') p.rect(1, 3, 2, 2, GOLD);
    if (face === 'top') p.rect(1, 0, 1, p.h, RED_LIGHT);
  });
  body.box([-0.5, -1.5, -15.5], [1, 1, 1], L, shaded(CHROME));
  const bed = body.box([-2, -2.5, -17], [4, 1, 8], L, (face, p) => {
    shaded(WOOD_LIGHT)(face, p);
    if (SIDE(face)) p.rect(0, 0, p.w, 1, WOOD);
  });
  body.boxLike([-2, -2.5, -9], bed);
  body.box([-1, 3, -20], [2, 2, 3], L, (face, p) => {
    shaded(STEEL)(face, p);
    bore(face, p);
  });
  body.box([-0.5, 5.5, -16], [1, 1, 1], L, shaded(YELLOW));
  body.box([-1, 5.5, 0], [2, 1, 1], L, shaded(GOLD));
  gripAt(body, L, -1.5, -1, WOOD, WOOD_DARK, false); // o gatilho ficaria enterrado na base

  wheel.box([-2.5, -2.5, 0], [5, 5, 1], L, (face, p) => {
    p.fill(face === 'top' ? YELLOW : GOLD);
    if (face !== 'front' && face !== 'back') return;
    // Os raios da roda.
    for (const [x, y] of [
      [1, 1],
      [3, 1],
      [1, 3],
      [3, 3],
    ] as const)
      p.px(x, y, NAVY);
    p.px(0, 0, NAVY);
    p.px(4, 0, NAVY);
    p.px(0, 4, NAVY);
    p.px(4, 4, NAVY);
  });
  wheel.box([-1, -1, 1], [2, 2, 1], L, shaded(CHROME));

  const flange = spool.box([-2.5, -5, -3], [5, 5, 1], L, (face, p) => {
    shaded(WOOD_LIGHT)(face, p);
    if (face === 'front' || face === 'back') p.px(2, 2, tone('madeira', 0));
  });
  spool.boxLike([-2.5, -5, 3], flange);
  spool.box([-2, -4.5, -2], [4, 4, 5], L, (face, p) => {
    shaded(RED_LIGHT)(face, p);
    for (let z = 0; z < 5; z += 2) ring(face, p, z, 1, RED);
  });

  m.socket('hand_r', body.index, [0, -4, 0.5], FORWARD);
  m.socket('hand_l', body.index, [0, -3, -14], FORWARD);
  m.socket('muzzle', body.index, [0, 4, -20], FORWARD);
  m.socket('mag', body.index, [0, -2.5, -9], DOWN);
  m.socket('sight', body.index, [0, 7, 0], FORWARD);
  return m.build();
}

/**
 * Hair Dryer (`smg.beam`): o secador de cabelo de salão, roxo e creme, com o bocal chato largo, a resistência acesa na
 * boca e nas frestas, a grade de entrada de ar atrás, o cabo comprido com o botão vermelho e o fio com a tomada.
 */
export function hairDryer(layers: M14Layers): BuiltModel {
  const m = weapon('smg.beam', PURPLE);
  const L = m.useLayer(layers.f);
  const G = m.useLayer(layers.glow);
  const body = m.part('body');
  const button = m.part('bolt', body.index);
  const cord = m.part('mag', body.index, [0, -7, 0]);

  const plastic = tri(PURPLE, PURPLE, NAVY);
  body.box([-3, 0, -5], [6, 6, 7], L, (face, p) => {
    plastic(face, p);
    if (SIDE(face)) {
      side(face, p, 2, 1, 4, 4, CREAM);
      side(face, p, 3, 2, 2, 2, NAVY);
    }
    ring(face, p, 0, 1, CREAM);
  });
  body.box([-2.5, 0.5, 2], [5, 5, 1], L, (face, p) => {
    p.fill(NAVY);
    if (face === 'back') for (let y = 0; y < 5; y += 2) p.rect(0, y, 5, 1, STEEL);
  });
  body.box([-2.5, 0.5, -10], [5, 5, 5], L, plastic);
  body.box([-5, 1, -15], [10, 4, 5], L, (face, p) => {
    shaded(NAVY)(face, p);
    ring(face, p, 0, 1, GUNMETAL);
  });
  body.box([-4.5, 1.5, -15.5], [9, 3, 1], G, (face, p) => {
    p.fill(VIVID_ORANGE);
    if (face === 'front') p.rect(1, 1, 7, 1, GLOW_WARM);
  });
  // As frestas da resistência, meio texel para fora do bocal.
  body.box([-3, 2, -9], [6, 2, 1], G, (_f, p) => p.fill(VIVID_ORANGE));
  body.box([-3, 2, -7], [6, 2, 1], G, (_f, p) => p.fill(GLOW_WARM));
  body.box([-1, -7, -2], [2, 7, 3], L, (face, p) => {
    shaded(CREAM)(face, p);
    if (SIDE(face)) p.rect(0, p.h - 1, p.w, 1, PURPLE);
    if (face === 'back') p.rect(0, 2, 2, 1, PURPLE);
  });
  body.box([-1, 6, 1], [2, 1, 1], L, shaded(NAVY));
  body.box([-0.5, 6, -4], [1, 1, 1], L, shaded(YELLOW));

  button.box([-0.5, -3, -3], [1, 2, 1], L, shaded(RED_LIGHT));

  cord.box([-0.5, -1, -1], [1, 1, 2], L, shaded(NAVY));
  cord.box([-0.5, -2, 0], [1, 1, 5], L, shaded(NAVY));
  cord.box([-1, -2.5, 5], [2, 2, 2], L, shaded(CREAM));
  cord.box([-0.5, -2, 7], [1, 1, 1], L, shaded(CHROME));

  m.socket('hand_r', body.index, [0, -3.5, -0.5], FORWARD);
  m.socket('hand_l', body.index, [-1.5, 0, -9], FORWARD);
  m.socket('muzzle', body.index, [0, 3, -15.5], FORWARD);
  m.socket('mag', body.index, [0, -7, 0], DOWN);
  m.socket('sight', body.index, [0, 7.5, 1], FORWARD);
  return m.build();
}

// ---------------------------------------------------------------------------------------------------------------
// Secundárias

/**
 * Chatterbox (`pistol.auto`): a dentadura de corda. As duas arcadas, a língua (o cano) no meio, os olhos esbugalhados
 * como alça de mira e a chave de corda atrás. A peça `bolt` é a arcada de cima com os olhos (para bater os dentes).
 */
export function chatterbox(layers: M14Layers): BuiltModel {
  const m = weapon('pistol.auto', RED_LIGHT);
  const L = m.useLayer(layers.g);
  const body = m.part('body');
  // O pivô é a dobradiça, no fundo da boca (a arcada abre em volta dela na 1ª pessoa).
  const jaw = m.part('bolt', body.index, [0, 2, -3]);
  const mag = m.part('mag', body.index, [0, -5, 0.5]);

  const teeth: BoxPaint = (face, p) => {
    p.fill(face === 'top' || face === 'bottom' ? RED_DARK : WHITE);
    if (face === 'top' || face === 'bottom') return;
    for (let x = 1; x < p.w; x += 2) p.rect(x, 0, 1, p.h, CREAM_DARK);
  };
  body.box([-1.5, -1, -3], [3, 6, 5], L, (face, p) => {
    shaded(RED_DARK)(face, p);
    if (SIDE(face)) p.rect(0, p.h - 1, p.w, 1, tone('tijolo', 0));
  });
  body.box([-2.5, -2, -9.5], [5, 2, 7], L, shaded(RED_LIGHT));
  body.box([-2, 0, -9], [4, 1, 6], L, teeth);
  body.box([-1, 1, -11], [2, 1, 9], L, (face, p) => {
    shaded(RED)(face, p);
    bore(face, p);
  });
  body.box([-1, -5, -1], [2, 4, 3], L, combine(shaded(POLYMER), grooves(POLYMER_DARK)));
  body.box([-1, -4, -4], [2, 1, 3], L, shaded(POLYMER_DARK));
  body.box([-0.5, -3, -3], [1, 1, 1], L, shaded(YELLOW));
  // A chave de corda, virada para o jogador.
  body.box([-0.5, 1.5, 2], [1, 1, 1], L, shaded(GOLD));
  body.box([-1.5, 0.5, 3], [3, 3, 1], L, (face, p) => {
    shaded(YELLOW)(face, p);
    if (face === 'back' || face === 'front') {
      p.px(1, 0, RED_DARK);
      p.px(1, 2, RED_DARK);
    }
  });

  jaw.box([-2, 0, -6], [4, 2, 6], L, teeth);
  jaw.box([-2.5, 2, -6.5], [5, 2, 7], L, shaded(RED_LIGHT));
  const eye = jaw.box([-3, 4, -2], [2, 2, 2], L, (face, p) => {
    p.fill(face === 'bottom' ? CREAM_DARK : WHITE);
    if (face === 'front') p.px(1, 1, BLACK);
    if (SIDE(face)) side(face, p, 0, 1, 1, 1, BLACK);
  });
  jaw.boxLike([1, 4, -2], eye);

  mag.box([-0.5, 0, -1.5], [1, 3, 2], L, shaded(GUNMETAL));
  mag.box([-1, -1, -1.5], [2, 1, 3], L, shaded(YELLOW));

  m.socket('hand_r', body.index, [0, -2.5, 0.5], FORWARD);
  m.socket('hand_l', body.index, [-1, -3.5, 0.5], FORWARD);
  m.socket('muzzle', body.index, [0, 1.5, -11], FORWARD);
  m.socket('mag', body.index, [0, -5, 0.5], DOWN);
  m.socket('sight', body.index, [0, 8.5, -4], FORWARD);
  return m.build();
}

/**
 * Party Popper (`pistol.pocket`): dois lança-confetes de festa lado a lado num cabo de madeira: os cones de papel (um
 * roxo, um verde) que abrem até a boca cheia de confete, as serpentinas para fora e a cordinha de puxar atrás.
 */
export function partyPopper(layers: M14Layers): BuiltModel {
  const m = weapon('pistol.pocket', PURPLE);
  const L = m.useLayer(layers.a);
  const body = m.part('body');
  const strings = m.part('bolt', body.index);
  const confetti = m.part('mag', body.index, [0, 2, -10]);

  // Cada cone são 4 caixas que alargam até a boca, com as listras em anel.
  const cone = (x: number, color: number, stripe: number): void => {
    const paper: BoxPaint = (face, p) => {
      p.fill(face === 'bottom' ? NAVY : color);
      ring(face, p, 1, 1, stripe);
    };
    body.box([x - 1, 1, -4], [2, 2, 3], L, paper);
    body.box([x - 1.5, 0.5, -7], [3, 3, 3], L, paper);
    body.box([x - 2, 0, -10], [4, 4, 3], L, paper);
    body.box([x - 2.5, -0.5, -13], [5, 5, 3], L, (face, p) => {
      paper(face, p);
      ring(face, p, 0, 1, YELLOW);
      if (face !== 'front') return;
      // A boca cheia de confete, em blocos de 2 texels (de 1 texel, de longe, virava serrilhado).
      p.fill(NAVY);
      let color = 0;
      for (let y = 0; y < p.h; y += 2)
        for (let x = 0; x < p.w; x += 2)
          if ((x + y) % 4 === 0) p.rect(x, y, Math.min(2, p.w - x), Math.min(2, p.h - y), CANDY[color++]!);
    });
  };
  cone(-2.5, PURPLE, CREAM);
  cone(2.5, GREEN, YELLOW);
  body.box([-2.5, 0, -1], [5, 3, 4], L, (face, p) => {
    shaded(WOOD_LIGHT)(face, p);
    ring(face, p, 0, 1, GOLD);
  });
  body.box([-1, -5, 0], [2, 5, 3], L, combine(shaded(WOOD), grooves(WOOD_DARK)));
  body.box([-1, -2, -3], [2, 1, 3], L, shaded(GOLD));
  body.box([-0.5, -1, -2], [1, 1, 1], L, shaded(RED_LIGHT));
  body.box([-0.5, 3, 0], [1, 1, 1], L, shaded(GOLD));

  strings.box([-0.5, 1, 3], [1, 1, 3], L, shaded(WHITE));
  strings.box([-1, -1, 5], [2, 2, 1], L, shaded(RED_LIGHT));

  // As serpentinas: saem da boca e dobram.
  confetti.box([-3.5, 0.5, -6], [1, 1, 3], L, shaded(YELLOW));
  confetti.box([-3.5, 1.5, -6], [1, 2, 1], L, shaded(YELLOW));
  confetti.box([2.5, -1, -5], [1, 1, 2], L, shaded(RED_LIGHT));

  m.socket('hand_r', body.index, [0, -2.5, 1.5], FORWARD);
  m.socket('hand_l', body.index, [-1, -3.5, 1.5], FORWARD);
  m.socket('muzzle', body.index, [0, 2, -13], FORWARD);
  m.socket('mag', body.index, [0, 2, -10], FORWARD);
  m.socket('sight', body.index, [0, 5, 0], FORWARD);
  return m.build();
}

// ---------------------------------------------------------------------------------------------------------------
// Escopetas

/**
 * Toaster (`shotgun.double`): a torradeira cromada com os dois canos serrados na frente. As fendas brilham, as duas
 * torradas (a peça `mag`) saltam para fora, e a mira passa por cima delas; atrás, a alavanca e o botão do tostado.
 */
export function toaster(layers: M14Layers): BuiltModel {
  const m = weapon('shotgun.double', CHROME);
  const L = m.useLayer(layers.h);
  const G = m.useLayer(layers.glow);
  const body = m.part('body');
  const lever = m.part('bolt', body.index);
  const bread = m.part('mag', body.index, [0, 4, -4]);

  body.box([-3.5, -1, -9], [7, 6, 11], L, (face, p) => {
    tri(tone('placa', 2), CHROME, GUNMETAL)(face, p);
    if (face === 'top') return;
    if (face !== 'bottom') {
      p.rect(0, 0, p.w, 1, tone('placa', 2));
      p.rect(0, p.h - 1, p.w, 1, NAVY);
    }
    if (SIDE(face)) {
      side(face, p, 2, 2, 7, 1, STEEL);
      side(face, p, 1, 1, 1, 2, WHITE); // o brilho
    }
    if (face === 'back') {
      p.rect(3, 1, 1, 3, NAVY); // o trilho da alavanca
      p.rect(5, 2, 1, 2, YELLOW); // o botão do tostado
    }
  });
  const slot = body.box([-3, 4.5, -8], [2, 1, 8], G, (face, p) => {
    p.fill(VIVID_ORANGE);
    if (face === 'top') p.rect(0, 1, p.w, p.h - 2, GLOW_WARM);
  });
  body.boxLike([1, 4.5, -8], slot);
  const slice = bread.box([-2.5, 0, -3], [1, 4, 6], L, (face, p) => {
    p.fill(SIDE(face) ? tone('areia', 3) : WOOD);
    if (!SIDE(face)) return;
    p.rect(0, 0, p.w, 1, WOOD);
    p.rect(0, 0, 1, p.h, WOOD);
    p.rect(p.w - 1, 0, 1, p.h, WOOD);
    p.px(2, 2, tone('areia', 2));
  });
  bread.boxLike([1.5, 0, -3], slice);

  lever.box([-1, 3, 2], [2, 1, 1], L, shaded(RED_LIGHT));
  body.box([-1.5, -2.5, 2], [3, 4, 7], L, (face, p) => {
    shaded(WOOD)(face, p);
    if (SIDE(face)) for (let x = 1; x < p.w; x += 4) p.rect(x, 2, 2, 1, WOOD_DARK);
  });
  body.box([-1.5, -3, 9], [3, 5, 1], L, combine(shaded(WOOD_DARK), grooves(tone('madeira', 0))));
  const barrel = body.box([-2.5, 1.5, -20], [2, 2, 11], L, (face, p) => {
    shaded(GUNMETAL)(face, p);
    ring(face, p, 0, 1, STEEL);
    bore(face, p);
  });
  body.boxLike([0.5, 1.5, -20], barrel);
  body.box([-3, 1, -17], [6, 3, 1], L, shaded(STEEL));
  body.box([-2, -0.5, -16], [4, 2, 7], L, combine(shaded(WOOD), grooves(WOOD_DARK)));
  body.box([-0.5, 3.5, -19], [1, 2, 1], L, (face, p) => {
    shaded(RED_LIGHT)(face, p);
  });
  gripAt(body, L, -1, -1, POLYMER, POLYMER_DARK);

  m.socket('hand_r', body.index, [0, -3.5, 0.5], FORWARD);
  m.socket('hand_l', body.index, [0, -1, -13], FORWARD);
  m.socket('muzzle', body.index, [0, 2.5, -20], FORWARD);
  m.socket('mag', body.index, [0, 5, -4], FORWARD);
  m.socket('sight', body.index, [0, 8.5, -4], FORWARD);
  return m.build();
}

/**
 * Big Sneeze (`shotgun.air`): o canhão de ar com um nariz enorme na ponta, resfriado (a ponta vermelha e a gota verde).
 * O tanque branco com a cruz verde, o fole atrás do nariz (a peça `bolt`: puxa o ar), a caixa de lenços como pente e o
 * mostrador da pressão virado para o jogador.
 */
export function bigSneeze(layers: M14Layers): BuiltModel {
  const m = weapon('shotgun.air', SKIN);
  const L = m.useLayer(layers.g);
  const body = m.part('body');
  const bellows = m.part('bolt', body.index, [0, 2.5, -10.5]);
  const tissues = m.part('mag', body.index, [0, 0, -5]);

  body.box([-2.5, 0, -9], [5, 5, 12], L, (face, p) => {
    shaded(CREAM)(face, p);
    if (SIDE(face)) {
      p.rect(0, 4, p.w, 1, CREAM_DARK);
      // A cruz verde da farmácia.
      side(face, p, 5, 0, 1, 3, GREEN);
      side(face, p, 4, 1, 3, 1, GREEN);
    }
    ring(face, p, 11, 1, GREEN);
  });
  bellows.box([-2, -2, -1.5], [4, 4, 3], L, (face, p) => {
    p.fill(GUNMETAL);
    ring(face, p, 1, 1, NAVY);
  });
  // O nariz: a ponte desce em degraus até a ponta vermelha; embaixo, as asas com as narinas (é por onde sai o tiro).
  const skin = shaded(SKIN_LIGHT);
  body.box([-2, -1, -15], [4, 8, 3], L, skin);
  body.box([-2, 0, -17], [4, 6, 2], L, skin);
  body.box([-2.5, 0, -19], [5, 4, 2], L, skin);
  body.box([-3, -3, -23], [6, 6, 6], L, (face, p) => {
    skin(face, p);
    ring(face, p, 0, 3, RED_LIGHT);
    if (face === 'top') p.rect(1, p.h - 2, 2, 1, SKIN_LIGHT); // o brilho
    if (face === 'front') {
      p.fill(RED_LIGHT);
      p.rect(1, 1, 2, 1, SKIN_LIGHT);
      p.rect(1, 4, 1, 2, BLACK);
      p.rect(4, 4, 1, 2, BLACK);
    }
  });
  body.box([-5, -4, -20], [10, 5, 6], L, (face, p) => {
    skin(face, p);
    if (SIDE(face)) {
      p.rect(0, p.h - 1, p.w, 1, SKIN);
      side(face, p, 5, 0, 1, p.h, SKIN);
    }
    if (face === 'front' || face === 'bottom') {
      const y = face === 'front' ? 2 : 0;
      p.rect(0, y, 2, 3, SKIN_DARK);
      p.rect(p.w - 2, y, 2, 3, SKIN_DARK);
      p.rect(1, y + 1, 1, 2, BLACK);
      p.rect(p.w - 2, y + 1, 1, 2, BLACK);
    }
  });
  body.box([-2, -6, -22], [1, 3, 1], L, shaded(LIME));
  body.box([-1.5, -1.5, 3], [3, 4, 5], L, (face, p) => {
    shaded(GREEN)(face, p);
    if (SIDE(face)) p.rect(1, 1, p.w - 2, 1, GREEN_DARK);
  });
  body.box([-1.5, -2, 8], [3, 5, 1], L, combine(shaded(GREEN), grooves(GREEN_DARK)));
  body.box([-1, 5, 0], [2, 2, 1], L, (face, p) => {
    shaded(GUNMETAL)(face, p);
    if (face === 'back') {
      p.fill(WHITE);
      p.px(1, 0, RED);
    }
  });
  gripAt(body, L, 0, 0, POLYMER, POLYMER_DARK);

  tissues.box([-2.5, -5, -3], [5, 5, 6], L, (face, p) => {
    tri(VIVID_BLUE, VIVID_BLUE, NAVY)(face, p);
    if (face === 'top' || face === 'bottom') return;
    p.rect(0, 0, p.w, 1, WHITE);
    p.rect(1, 2, p.w - 2, 2, CREAM);
    side(face, p, 2, 2, 2, 1, NAVY);
  });
  tissues.box([-3.5, -3.5, -1.5], [1, 2, 3], L, shaded(WHITE));

  m.socket('hand_r', body.index, [0, -2.5, 1.5], FORWARD);
  m.socket('hand_l', body.index, [-1, -5, -5], FORWARD);
  m.socket('muzzle', body.index, [0, -0.5, -23], FORWARD);
  m.socket('mag', body.index, [0, 0, -5], DOWN);
  m.socket('sight', body.index, [0, 8.5, 0], FORWARD);
  return m.build();
}

// ---------------------------------------------------------------------------------------------------------------
// Precisão e metralhadora

/**
 * Kettle (`sniper.charge`): a chaleira de cobre. O bico comprido é o cano, com o apito vermelho na ponta (a massa de
 * mira); a alça em C atrás é a coronha; a tampa com a luneta em cima é a peça `bolt` (treme ao ferver); embaixo, a chama
 * azul acesa e o botijãozinho (o pente).
 */
export function kettle(layers: M14Layers): BuiltModel {
  const m = weapon('sniper.charge', COPPER);
  const L = m.useLayer(layers.e);
  const G = m.useLayer(layers.glow);
  const body = m.part('body');
  const lid = m.part('bolt', body.index, [0, 6, -4]);
  const gas = m.part('mag', body.index, [0, -3, -4]);
  // Alta o bastante para a tampa bater embaixo sem atravessar o tubo.
  const scope = m.part('scope', body.index, [0, 9.5, -4]);

  const copper = shaded(COPPER);
  body.box([-3, -1, -8], [6, 7, 7], L, copper);
  // A barriga, mais larga (e um texel mais funda atrás: as duas costas não podem cair no mesmo plano).
  body.box([-4, -0.5, -9], [8, 5, 9], L, (face, p) => {
    copper(face, p);
    if (face === 'top' || face === 'bottom') return;
    p.rect(0, 4, p.w, 1, COPPER_DARK);
    if (face === 'back') p.rect(1, 1, 1, 2, COPPER_LIGHT);
    side(face, p, 2, 1, 2, 1, COPPER_LIGHT);
    side(face, p, 2, 1, 1, 2, COPPER_LIGHT);
  });
  lid.box([-2.5, 0, -2.5], [5, 1, 5], L, shaded(COPPER_LIGHT));
  lid.box([-1, 1, -1], [2, 1, 2], L, shaded(WOOD_DARK));

  // O bico: a base sai baixa da barriga, sobe e vira o cano.
  body.box([-1.5, -0.5, -12], [3, 4, 3], L, copper);
  body.box([-1.5, 1.5, -15], [3, 3, 4], L, copper);
  body.box([-1, 2.5, -25], [2, 2, 10], L, (face, p) => {
    copper(face, p);
    if (SIDE(face)) p.rect(0, 1, p.w, 1, COPPER_DARK);
  });
  body.box([-1.5, 2, -28], [3, 3, 3], L, (face, p) => {
    shaded(COPPER_LIGHT)(face, p);
    bore(face, p, 1);
  });
  body.box([-0.5, 5, -27], [1, 1, 2], L, shaded(RED_LIGHT));

  // A alça em C: o ferro de baixo, o de cima e a soleira de madeira.
  const iron = body.box([-1, 3, 0], [2, 1, 9], L, shaded(NAVY));
  body.boxLike([-1, -1, 0], iron);
  body.box([-1.5, -2, 9], [3, 7, 2], L, combine(shaded(WOOD), grooves(WOOD_DARK)));
  // Só o cabo: o gatilho e o guarda-mato (escondidos sob a alça) deram lugar aos pés da luneta, no teto de 20 caixas.
  body.box([-1, -6, 1], [2, 5, 3], L, combine(shaded(WOOD), grooves(WOOD_DARK)));

  body.box([-3, -2, -7], [6, 1, 6], G, (face, p) => {
    p.fill(GLOW_GAS);
    if (face === 'top' || face === 'bottom') return;
    for (let x = 1; x < p.w; x += 2) p.px(x, 0, VIVID_BLUE);
  });
  gas.box([-2, -3, -2], [4, 4, 4], L, (face, p) => {
    shaded(RED)(face, p);
    if (face !== 'top' && face !== 'bottom') {
      p.rect(0, 0, p.w, 1, CHROME);
      p.rect(0, 2, p.w, 1, YELLOW);
    }
  });

  // Os pés: um na frente da tampa, na chaleira, e um atrás, no ferro da alça.
  scope.box([-0.5, -3.5, -4], [1, 4, 1], L, shaded(NAVY));
  scope.box([-0.5, -5.5, 4.5], [1, 6, 1], L, shaded(NAVY));
  scope.box([-1, 0.5, -4], [2, 2, 8], L, shaded(NAVY));
  scope.box([-1.5, 0, -6], [3, 3, 2], L, (face, p) => (face === 'front' ? lens(p) : shaded(NAVY)(face, p)));
  scope.box([-1.5, 0, 4], [3, 3, 2], L, (face, p) => (face === 'back' ? lens(p) : shaded(NAVY)(face, p)));

  m.socket('hand_r', body.index, [0, -3.5, 2.5], FORWARD);
  m.socket('hand_l', body.index, [0, 1, -14], FORWARD);
  m.socket('muzzle', body.index, [0, 3.5, -28], FORWARD);
  m.socket('mag', body.index, [0, -3, -4], DOWN);
  // Meio texel acima da luneta: com luneta de verdade a arma some no ADS; sem ela, a lente não tapa o centro.
  m.socket('sight', scope.index, [0, 3.5, 6], FORWARD);
  return m.build();
}

/**
 * Blender (`lmg.minigun`): o liquidificador deitado. A base vermelha com os botões e o seletor fica na mão, o copo de
 * vidro com a vitamina verde é a carcaça do rotor, a tampa preta segura os 4 canos e a alça do copo é a de carregar.
 */
export function blender(layers: M14Layers): BuiltModel {
  const m = weapon('lmg.minigun', RED);
  const L = m.useLayer(layers.f);
  const body = m.part('body');
  const jar = m.part('mag', body.index, [0, 2, -4]);
  const barrels = m.part('bolt', body.index, [0, 2, -17]);

  body.box([-2.5, -1, -4], [5, 5, 7], L, (face, p) => {
    shaded(RED)(face, p);
    ring(face, p, 0, 1, CHROME);
    if (SIDE(face)) {
      side(face, p, 2, 1, 4, 3, CREAM);
      // Os botões das velocidades.
      side(face, p, 2, 1, 1, 1, VIVID_ORANGE);
      side(face, p, 4, 1, 1, 1, YELLOW);
      side(face, p, 2, 3, 1, 1, GREEN);
      side(face, p, 4, 3, 1, 1, VIVID_BLUE);
    }
  });
  // O copo abre para a boca: o vidro nas quinas, a vitamina até a marca e os pedaços de fruta.
  const smoothie =
    (glass: number): BoxPaint =>
    (face, p) => {
      p.fill(face === 'bottom' ? GREEN : LIME);
      if (SIDE(face)) p.rect(0, 0, p.w, 1, CHROME);
      else if (face === 'top') {
        p.rect(0, 0, 1, p.h, CHROME);
        p.rect(p.w - 1, 0, 1, p.h, CHROME);
      }
      ring(face, p, 0, glass, tone('placa', 2));
      if (SIDE(face)) for (let z = 0; z < p.w; z += 2) side(face, p, z, 1, 1, 1, WHITE);
    };
  jar.box([-2.5, -2.5, -5], [5, 5, 5], L, (face, p) => {
    smoothie(0)(face, p);
    side(face, p, 1, 3, 2, 1, YELLOW);
    if (face === 'top') p.px(2, 2, RED_LIGHT);
  });
  jar.box([-3, -3, -11], [6, 6, 6], L, (face, p) => {
    smoothie(2)(face, p);
    side(face, p, 3, 3, 1, 1, RED_LIGHT);
    side(face, p, 4, 4, 1, 1, RED_LIGHT);
    if (face === 'top') p.px(3, 1, YELLOW);
  });
  // A tampa gira com os canos: em 1ª pessoa o copo esconde os canos, e são os cantos dela que mostram o giro.
  barrels.box([-3.5, -3.5, 0], [7, 7, 2], L, (face, p) => {
    shaded(NAVY)(face, p);
    ring(face, p, 1, 1, GUNMETAL);
  });
  const post = jar.box([-0.5, 3, -10], [1, 2, 1], L, shaded(CHROME));
  jar.boxLike([-0.5, 3, -3], post);
  jar.box([-0.5, 5, -10], [1, 1, 8], L, shaded(NAVY));

  const barrel = barrels.box([-1.5, 0.5, -11], [1, 1, 11], L, (face, p) => {
    shaded(STEEL)(face, p);
    bore(face, p);
  });
  barrels.boxLike([0.5, 0.5, -11], barrel);
  barrels.boxLike([-1.5, -1.5, -11], barrel);
  barrels.boxLike([0.5, -1.5, -11], barrel);
  barrels.box([-2, -2, -9], [4, 4, 1], L, shaded(CHROME));

  // Atrás, o seletor virado para o jogador e o fio com a tomada.
  body.box([-1.5, 0, 3], [3, 3, 1], L, (face, p) => {
    shaded(CREAM)(face, p);
    if (face === 'back') {
      p.px(1, 0, RED);
      p.px(1, 1, NAVY);
    }
  });
  body.box([1, -2, 2], [1, 1, 5], L, shaded(NAVY));
  body.box([0.5, -2.5, 7], [2, 2, 1], L, shaded(CREAM));
  gripAt(body, L, -1, 0, POLYMER, POLYMER_DARK);

  m.socket('hand_r', body.index, [0, -3.5, 1.5], FORWARD);
  m.socket('hand_l', body.index, [-1, -1, -11], FORWARD);
  m.socket('muzzle', body.index, [0, 2, -28], FORWARD);
  m.socket('mag', body.index, [0, 2, -4], DOWN);
  m.socket('sight', body.index, [0, 8.5, 0], FORWARD);
  return m.build();
}

// ---------------------------------------------------------------------------------------------------------------
// Explosivos

/** O rojão de garrafa: o tubo listrado e o anel da ponta. */
function fireworkPaint(color: number, tip: number): BoxPaint {
  return (face, p) => {
    p.fill(color);
    ring(face, p, 0, 1, tip);
    ring(face, p, 2, 1, CREAM);
    ring(face, p, 4, 1, CREAM);
  };
}

/**
 * Bottle Rocket (`rocket.mini`): o engradado de madeira com 4 garrafinhas em pé (a silhueta), 3 rojões saindo da frente
 * (o pente) e o pavio aceso no meio. A mira passa por cima das tampinhas.
 */
export function bottleRocket(layers: M14Layers): BuiltModel {
  const m = weapon('rocket.mini', WOOD_LIGHT);
  const L = m.useLayer(layers.d);
  const G = m.useLayer(layers.glow);
  const body = m.part('body');
  const lighter = m.part('bolt', body.index);
  const load = m.part('mag', body.index, [0, 3, -7]);

  body.box([-3.5, 0, -7], [7, 4, 10], L, (face, p) => {
    p.fill(face === 'top' ? WOOD_DARK : WOOD_LIGHT);
    if (face === 'top') {
      p.rect(0, 0, 1, p.h, tone('madeira', 4));
      p.rect(p.w - 1, 0, 1, p.h, tone('madeira', 4));
      return;
    }
    // As ripas, com o vão escuro no meio, e os montantes nas pontas.
    p.rect(0, 2, p.w, 1, tone('madeira', 0));
    if (SIDE(face)) {
      ring(face, p, 0, 1, WOOD);
      ring(face, p, 9, 1, WOOD);
      side(face, p, 0, 0, 1, 1, CHROME);
      side(face, p, 9, 0, 1, 1, CHROME);
    }
  });
  // As 4 garrafas em pé no engradado, duas de cada lado. O gargalo leva a tampinha.
  const glass = body.box([-3.5, 4, -6.5], [2, 3, 3], L, (face, p) => {
    p.fill(face === 'top' ? LIME : GREEN);
    if (face === 'top' || face === 'bottom') return;
    p.rect(0, 1, p.w, 1, CREAM);
    p.px(0, 0, LIME);
  });
  const neck = body.box([-3, 7, -5.5], [1, 3, 1], L, (face, p) => {
    p.fill(GREEN);
    if (face === 'top') p.fill(YELLOW);
    else if (face !== 'bottom') p.rect(0, 0, p.w, 1, YELLOW);
  });
  for (const [x, z] of [
    [1.5, -6.5],
    [-3.5, -1.5],
    [1.5, -1.5],
  ] as const) {
    body.boxLike([x, 4, z], glass);
    body.boxLike([x + 0.5, 7, z + 1], neck);
  }
  // Os 3 rojões saindo da frente, com a ponta de cada um.
  const red = load.box([-3.5, -1.5, -10], [2, 3, 10], L, fireworkPaint(RED_LIGHT, YELLOW));
  load.box([-1, -0.5, -10], [2, 3, 10], L, fireworkPaint(VIVID_BLUE, RED_LIGHT));
  load.boxLike([1.5, -1.5, -10], red);
  const tip = load.box([-3, -0.5, -12], [1, 1, 2], L, shaded(YELLOW));
  load.boxLike([-0.5, 0.5, -12], tip);
  load.boxLike([2, -0.5, -12], tip);

  body.box([-1.5, -1.5, 3], [3, 4, 5], L, (face, p) => {
    shaded(WOOD)(face, p);
    if (face === 'back') grooves(WOOD_DARK)(face, p);
  });
  gripAt(body, L, 0, 0, WOOD, WOOD_DARK);

  // O pavio aceso do meio (o "ferrolho").
  lighter.box([-0.5, 4, -6], [1, 1, 1], G, (_face, p) => p.fill(GLOW_WARM));

  m.socket('hand_r', body.index, [0, -2.5, 1.5], FORWARD);
  m.socket('hand_l', body.index, [0, -0.5, -7], FORWARD);
  m.socket('muzzle', body.index, [0, 3, -19], FORWARD);
  m.socket('mag', body.index, [0, 3, -7], FORWARD);
  m.socket('sight', body.index, [0, 10.5, 0], FORWARD);
  return m.build();
}

/**
 * Gumdrop (`rocket.sticky`): a máquina de chiclete de bola: a base vermelha é o receptor, o globo cheio de bolinhas
 * coloridas (o pente) com a tampa em cima, a manivela da moeda atrás e o chiclete roxo escorrendo da boca do cano.
 */
export function gumdrop(layers: M14Layers): BuiltModel {
  const m = weapon('rocket.sticky', PURPLE);
  const L = m.useLayer(layers.h);
  const body = m.part('body');
  const crank = m.part('bolt', body.index, [0, 1, 3.5]);
  const globe = m.part('mag', body.index, [0, 3, -5]);

  body.box([-2.5, -1, -9], [5, 4, 11], L, (face, p) => {
    shaded(RED)(face, p);
    if (SIDE(face)) {
      p.rect(0, 0, p.w, 1, YELLOW);
      side(face, p, 3, 2, 4, 1, CREAM);
    }
  });
  globe.box([-3, 0, -3], [6, 5, 6], L, (face, p) => {
    p.fill(CREAM);
    if (face === 'bottom') return;
    candy(p, 0, face === 'top' ? 0 : 1, p.w, face === 'top' ? p.h : p.h - 1, tone('placa', 2));
    if (face !== 'top') {
      p.px(1, 0, WHITE);
      p.px(1, 1, WHITE);
      p.px(2, 0, WHITE);
    }
  });
  globe.box([-2.5, 5, -2.5], [5, 1, 5], L, shaded(RED_LIGHT));
  globe.box([-0.5, 6, -0.5], [1, 1, 1], L, shaded(YELLOW));

  body.box([-2, -0.5, -17], [4, 4, 8], L, (face, p) => {
    shaded(CHROME)(face, p);
    if (SIDE(face)) p.rect(0, 2, p.w, 1, STEEL);
    ring(face, p, 7, 1, RED);
  });
  // O chiclete na boca do cano, escorrendo.
  body.box([-2.5, -1, -19], [5, 5, 3], L, (face, p) => {
    tri(PURPLE, PURPLE, PURPLE)(face, p);
    if (face === 'front') p.rect(1, 1, 3, 3, BLACK);
    if (face === 'left' || face === 'top') p.px(1, 1, WHITE);
  });
  body.box([-1.5, -3, -18.5], [1, 2, 1], L, tri(PURPLE, PURPLE, PURPLE));

  // Atrás: o prato da moeda e a manivela.
  body.box([-1.5, -0.5, 2], [3, 3, 1], L, (face, p) => {
    shaded(CHROME)(face, p);
    if (face === 'back') p.px(0, 0, NAVY);
  });
  crank.box([-0.5, -1.5, -0.5], [1, 3, 1], L, shaded(YELLOW));
  const rod = body.box([-2.5, -0.5, 2], [1, 1, 6], L, shaded(CHROME));
  body.boxLike([1.5, -0.5, 2], rod);
  body.box([-2.5, -2, 8], [5, 3, 1], L, combine(shaded(RED), stripeRow(1, YELLOW)));
  gripAt(body, L, -1, -1, POLYMER, POLYMER_DARK);

  m.socket('hand_r', body.index, [0, -3.5, 0.5], FORWARD);
  m.socket('hand_l', body.index, [0, -1, -13], FORWARD);
  m.socket('muzzle', body.index, [0, 1.5, -19], FORWARD);
  m.socket('mag', body.index, [0, 3, -5], FORWARD);
  m.socket('sight', globe.index, [0, 7.5, 0], FORWARD);
  return m.build();
}

// ---------------------------------------------------------------------------------------------------------------
// Corpo a corpo (uma mão; a esquerda fica fora da tela na 1ª pessoa)

/** Onde fica a mão esquerda das armas de uma mão só: abaixo e atrás, fora do quadro da 1ª pessoa. */
const LEFT_HAND_AWAY: TexelVec3 = [-6, -16, 8];

/**
 * Squeaky Hammer (`knife.hammer`): a marreta de brinquedo, inclinada para a frente: o cabo amarelo com a ponta de
 * borracha, a cabeça vermelha com a cinta do apito e os dois foles amarelos com a estrela.
 */
export function squeakyHammer(layers: M14Layers): BuiltModel {
  const m = weapon('knife.hammer', YELLOW);
  const L = m.useLayer(layers.c);
  const body = m.part('body');
  // A cabeça é a peça que achata na batida: o pivô no meio dela, e a inclinação em volta da mão, como o cabo.
  const head = m.part('bolt', body.index, [0, 10, -8]);
  const O: TexelVec3 = [0, 0, 0];
  const fromHead: TexelVec3 = [0, -10, 8];

  tilted(head, L, fromHead, [-3, 10, -6], [6, 5, 12], (face, p) => {
    shaded(RED)(face, p);
    if (SIDE(face)) p.rect(1, 1, p.w - 2, 1, RED_LIGHT);
    ring(face, p, 5, 2, CREAM);
  });
  const cap: BoxPaint = (face, p) => {
    shaded(YELLOW)(face, p);
    // O fole: uma dobra escura no meio.
    ring(face, p, 1, 1, GOLD);
    if (face !== 'front' && face !== 'back') return;
    // A estrela vermelha.
    p.rect(3, 1, 2, 5, RED_LIGHT);
    p.rect(1, 3, 6, 1, RED_LIGHT);
    p.rect(2, 2, 4, 3, RED_LIGHT);
  };
  tilted(head, L, fromHead, [-4, 9, -9], [8, 7, 4], cap);
  tilted(head, L, fromHead, [-4, 9, 5], [8, 7, 4], cap);
  // O cabo: amarelo em cima e a borracha vermelha com sulcos onde a mão fecha, com a ponta creme (fino assim, não fura
  // o antebraço em 1ª pessoa).
  tilted(body, L, O, [-1, 4, -1], [2, 7, 2], (face, p) => {
    shaded(YELLOW)(face, p);
    if (face !== 'top' && face !== 'bottom') p.rect(0, 1, p.w, 1, GOLD);
  });
  tilted(body, L, O, [-1, -3, -1], [2, 7, 2], (face, p) => {
    combine(shaded(RED), grooves(RED_DARK))(face, p);
    if (face !== 'top' && face !== 'bottom') p.rect(0, p.h - 1, p.w, 1, CREAM);
  });
  tilted(head, L, fromHead, [-1, 14, -1], [2, 3, 2], shaded(CREAM)); // o apito

  m.socket('hand_r', body.index, O, FORWARD);
  m.socket('hand_l', body.index, LEFT_HAND_AWAY, FORWARD);
  m.socket('muzzle', body.index, [0, 6, -16], FORWARD);
  // Mirando, a cabeça da marreta fica logo abaixo do centro da tela (o corpo a corpo também "mira").
  m.socket('sight', body.index, [0, 20, 0], FORWARD);
  return m.build();
}

/**
 * O contorno do bumerangue, da ponta da mão (na origem) até a outra: pares de pontos (de fora, de dentro) no plano dele,
 * em texels, com `f` para a frente e `y` para cima.
 */
const BOOMERANG: readonly (readonly [fo: number, yo: number, fi: number, yi: number])[] = [
  [-2, -2, 1, -4],
  [-1, 2, 3, 0],
  [1, 7, 5, 4],
  [3, 11, 8, 8],
  [6, 14, 10, 10],
  [10, 15, 11, 10],
  [14, 13, 13, 8],
  [17, 9, 14, 6],
  [20, 5, 17, 2],
  [23, 0, 20, -2],
];
/** Texels de textura por trecho do contorno, e a largura da tira pintada. */
const BOOMERANG_STEP = 5;
const BOOMERANG_WIDTH = 5;

/**
 * O bumerangue como malha (9 trechos, 2 texels de espessura): a tira pintada corre pelo contorno, das pontas vermelhas e
 * creme ao cotovelo pintado. `at` leva (f, y, lado −1 ou 1) ao espaço do modelo.
 */
function boomerang(
  m: ModelBuilder,
  body: PartBuilder,
  L: LayerCanvas,
  at: (f: number, y: number, side: number) => TexelVec3,
): void {
  const n = BOOMERANG.length - 1;
  const strip = m.tile(L, n * BOOMERANG_STEP, BOOMERANG_WIDTH, (p) => {
    p.fill(WOOD_LIGHT);
    p.rect(0, 0, p.w, 1, tone('madeira', 4));
    p.rect(0, p.h - 1, p.w, 1, WOOD);
    for (const end of [false, true]) {
      const band = (x: number, w: number, rgb: number): void => p.rect(end ? p.w - x - w : x, 0, w, p.h, rgb);
      band(0, 4, RED_LIGHT);
      band(5, 2, CREAM);
      band(8, 1, NAVY);
      band(10, 1, RED_LIGHT);
    }
    // O cotovelo: a faixa vermelha com os pingos amarelos.
    p.rect(17, 0, 11, p.h, RED_LIGHT);
    p.rect(17, 0, 1, p.h, CREAM);
    p.rect(27, 0, 1, p.h, CREAM);
    for (const x of [19, 22, 25]) p.rect(x, 1, 1, 2, YELLOW);
  });
  const edge = m.tile(L, BOOMERANG_STEP * 2, 2, (p) => {
    p.rect(0, 0, BOOMERANG_STEP, 2, tone('madeira', 4));
    p.rect(BOOMERANG_STEP, 0, BOOMERANG_STEP, 2, WOOD);
  });
  type Uv = readonly [number, number];
  /** Um quad qualquer (cantos em volta); o sentido é acertado para a normal apontar para longe de `inside`. */
  const quad = (
    c: readonly [TexelVec3, TexelVec3, TexelVec3, TexelVec3],
    uv: readonly [Uv, Uv, Uv, Uv],
    tile: Tile,
    inside: TexelVec3,
  ): void => {
    const e = (a: TexelVec3, b: TexelVec3): TexelVec3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [p, q, o] = [e(c[0], c[1]), e(c[0], c[2]), e(inside, c[0])];
    const out =
      (p[1] * q[2] - p[2] * q[1]) * o[0] + (p[2] * q[0] - p[0] * q[2]) * o[1] + (p[0] * q[1] - p[1] * q[0]) * o[2];
    const [i, j] = out > 0 ? ([1, 3] as const) : ([3, 1] as const);
    body.tri([c[0], c[i], c[2]], [uv[0], uv[i], uv[2]], tile);
    body.tri([c[0], c[2], c[j]], [uv[0], uv[2], uv[j]], tile);
  };
  BOOMERANG.forEach(([fo, yo, fi, yi], i) => {
    const next = BOOMERANG[i + 1];
    const mid = next ? at((fo + fi + next[0] + next[2]) / 4, (yo + yi + next[1] + next[3]) / 4, 0) : at(10, 8, 0);
    if (i === 0 || next === undefined) {
      const u = i === 0 ? 0 : BOOMERANG_STEP;
      quad(
        [at(fo, yo, -1), at(fi, yi, -1), at(fi, yi, 1), at(fo, yo, 1)],
        [
          [u, 0],
          [u + 4, 0],
          [u + 4, 2],
          [u, 2],
        ],
        edge,
        mid,
      );
    }
    if (next === undefined) return;
    const u = i * BOOMERANG_STEP;
    for (const s of [-1, 1]) {
      quad(
        [at(fo, yo, s), at(next[0], next[1], s), at(next[2], next[3], s), at(fi, yi, s)],
        [
          [u, 0],
          [u + BOOMERANG_STEP, 0],
          [u + BOOMERANG_STEP, BOOMERANG_WIDTH],
          [u, BOOMERANG_WIDTH],
        ],
        strip,
        mid,
      );
    }
    const rim = (f0: number, y0: number, f1: number, y1: number, u0: number): void =>
      quad(
        [at(f0, y0, -1), at(f1, y1, -1), at(f1, y1, 1), at(f0, y0, 1)],
        [
          [u0, 0],
          [u0 + BOOMERANG_STEP, 0],
          [u0 + BOOMERANG_STEP, 2],
          [u0, 2],
        ],
        edge,
        mid,
      );
    rim(fo, yo, next[0], next[1], 0);
    rim(fi, yi, next[2], next[3], BOOMERANG_STEP);
  });
}

/**
 * Comeback (`knife.boomerang`): o bumerangue de madeira pintado, seguro por uma ponta: o braço da mão sobe para a frente,
 * o cotovelo pintado fica no alto e o outro braço desce.
 */
export function comeback(layers: M14Layers): BuiltModel {
  const m = weapon('knife.boomerang', WOOD_LIGHT);
  const L = m.useLayer(layers.b);
  const body = m.part('body');
  const O: TexelVec3 = [0, 0, 0];
  boomerang(m, body, L, (f, y, side) => [side, y, -f]);

  m.socket('hand_r', body.index, O, FORWARD);
  m.socket('hand_l', body.index, LEFT_HAND_AWAY, FORWARD);
  m.socket('muzzle', body.index, [0, 1, -23], FORWARD);
  m.socket('sight', body.index, [0, 16, -10], FORWARD);
  return m.build();
}

// ---------------------------------------------------------------------------------------------------------------
// Projéteis (origem no meio; a ponta para −Z)

function projectile(id: string, debrisColor: number): ModelBuilder {
  return new ModelBuilder(id, 'pickup', { flags: BLOB, debrisColor, blocksNav: false });
}

/** O foguetinho em voo (`bottle-rocket`): o rojão listrado com a ponta amarela e a vareta atrás. */
export function miniRocket(layers: M14Layers): BuiltModel {
  const m = projectile('bottle-rocket', RED_LIGHT);
  const L = m.useLayer(layers.d);
  const body = m.part('body');
  // Mais grosso que os da arma (3 × 3): é o que se vê voando de longe.
  body.box([-1.5, -1.5, -5], [3, 3, 7], L, fireworkPaint(RED_LIGHT, YELLOW));
  body.box([-1, -1, -7], [2, 2, 2], L, shaded(YELLOW));
  body.box([-0.5, -2.5, -1], [1, 1, 10], L, shaded(WOOD_LIGHT));
  body.box([-1, -1, 2], [2, 2, 1], m.useLayer(layers.glow), (_f, p) => p.fill(GLOW_WARM));
  return m.build();
}

/** O chiclete-bomba (`gumdrop`): a bola roxa (três caixas cruzadas) com a luzinha do pavio que acende. */
export function gumdropBomb(layers: M14Layers): BuiltModel {
  const m = projectile('gumdrop', PURPLE);
  const L = m.useLayer(layers.h);
  const G = m.useLayer(layers.glow);
  const body = m.part('body');
  const gum: BoxPaint = (face, p) => {
    p.fill(PURPLE);
    if (face !== 'bottom') p.px(1, 0, WHITE);
  };
  body.box([-2.5, -1.5, -1.5], [5, 3, 3], L, gum);
  body.box([-1.5, -2.5, -1.5], [3, 5, 3], L, gum);
  body.box([-1.5, -1.5, -2.5], [3, 3, 5], L, gum);
  body.box([-0.5, 2, -0.5], [1, 1, 1], G, (_f, p) => p.fill(VIVID_ORANGE));
  return m.build();
}

/**
 * O bumerangue voando (`boomerang`): deitado no plano XZ, com o centro do giro na origem (o render só precisa girar em
 * Y). Mesma pintura da arma.
 */
export function flyingBoomerang(layers: M14Layers): BuiltModel {
  const m = projectile('boomerang', WOOD_LIGHT);
  const L = m.useLayer(layers.b);
  const body = m.part('body');
  // Deitado: o plano do bumerangue vira o XZ, e o meio do giro (o miolo do V) vai para a origem.
  boomerang(m, body, L, (f, y, side) => [y - 6, -side, 9 - f]);
  return m.build();
}

/** As 16 armas, na ordem do código (32 a 47). */
export const M14_WEAPON_RECIPES: readonly ((layers: M14Layers) => BuiltModel)[] = [
  hiccup,
  woodpecker,
  pinball,
  popcorn,
  sewingMachine,
  hairDryer,
  chatterbox,
  partyPopper,
  toaster,
  bigSneeze,
  kettle,
  blender,
  bottleRocket,
  gumdrop,
  squeakyHammer,
  comeback,
];

export const M14_PROJECTILE_RECIPES: readonly ((layers: M14Layers) => BuiltModel)[] = [
  miniRocket,
  gumdropBomb,
  flyingBoomerang,
];
