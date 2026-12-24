import {
  createFigureGameTable,
  createFigureTemplateSet,
  FIGURE_BONE,
  FIGURE_GRIP,
  FIGURE_LOOK_DEFAULT,
  FIGURE_MAX_BOXES,
  FIGURE_MODE,
  FIGURE_PRESETS,
  FIGURE_STANCE,
  figurePosture,
  MODEL_FLAG,
  MODEL_FORMAT,
  type ModelDocument,
} from '@boboforces/format';
import { createBlockRegistry, createWorldGrid, type LightGrid } from '@boboforces/world';
import {
  Frustum,
  InterleavedBufferAttribute,
  Matrix4,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type InstancedMesh,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createFxPass } from '../fx/index.ts';
import { FX_NEAR_CUT_M } from '../fx/fx-pass.ts';
import {
  createFxQueue,
  pushActorImpact,
  pushBlockImpact,
  pushDeath,
  pushDebris,
  pushExplosion,
  pushMuzzleFlash,
  pushTracer,
  pushTrail,
} from '../fx-queue.ts';
import { COMMON_UNIFORM_NAMES } from '../shared/glsl-common.ts';
import {
  createFrameViews,
  type FrameContext,
  type PassContext,
  type SharedTextures,
  type SharedUniforms,
  type ViewContext,
} from '../shared/passes.ts';
import {
  ACTOR_POSE,
  createActorBuffer,
  createProjectileBuffer,
  createRenderDebug,
  createViewDesc,
  createViewItemDesc,
  createViewmodelPartPose,
  NO_MODEL,
  type RenderMap,
  type ViewDesc,
} from '../types.ts';
import { createActorPass } from './index.ts';
import { INST } from './layout.ts';
import { linkFor } from './link.ts';

function fakeContext(): { ctx: PassContext; calls: string[] } {
  const calls: string[] = [];
  const three = {
    autoClear: false,
    clearDepth: () => calls.push('clearDepth'),
    render: (scene: Scene) => calls.push(`render:${scene.name}`),
    compile: (scene: Scene) => calls.push(`compile:${scene.name}`),
  } as unknown as WebGLRenderer;
  const uniforms = Object.fromEntries(COMMON_UNIFORM_NAMES.map((n) => [n, { value: 0 }])) as unknown as SharedUniforms;
  const textures: SharedTextures = {
    blocks: { value: null },
    blocksAtlas: { value: new Vector4() },
    blocksAtlasSize: { value: new Vector2() },
    models: { value: null },
    modelsAtlas: { value: new Vector4() },
    modelsAtlasSize: { value: new Vector2() },
    assets: null,
  };
  const scene = new Scene();
  scene.name = 'principal';
  return {
    ctx: { three, textureMode: 'array', vertexAttributes: 'int', defines: {}, scene, uniforms, textures },
    calls,
  };
}

const rifle: ModelDocument = {
  format: MODEL_FORMAT,
  id: 'rifle',
  kind: 'weapon',
  flags: 0,
  parts: [
    {
      name: 'body',
      parent: -1,
      pivot: [0, 0, 0],
      boxes: [{ origin: [-2, -2, -16], size: [4, 4, 20], uv: [0, 0], layer: 'metal', inflate: 0, mirror: false }],
      meshes: [],
    },
  ],
  sockets: [
    { name: 'hand_r', part: 0, position: [0, -2, 0], direction: [0, 0, -1] },
    { name: 'muzzle', part: 0, position: [0, 0, -16], direction: [0, 0, -1] },
    { name: 'sight', part: 0, position: [0, 2, -4], direction: [0, 0, -1] },
  ],
  colliders: [],
  light: null,
  debrisColor: 0x556b2f,
  blocksNav: false,
};
const barrel: ModelDocument = { ...rifle, id: 'barrel', kind: 'prop', sockets: [] };
const ammoBox: ModelDocument = { ...rifle, id: 'ammo-box', kind: 'pickup', sockets: [] };

function frame(timeS: number, debug = createRenderDebug(), dt = 1 / 60): FrameContext {
  return { dt, timeS, debug, world: null, views: createFrameViews() };
}

function viewContext(view: ViewDesc, index = 0): ViewContext {
  const camera = new PerspectiveCamera(70, 16 / 9, 0.05, 90);
  camera.position.set(0, 1.6, 5);
  camera.updateMatrixWorld();
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  return { index, view, camera, frustum, rect: { x: 0, y: 0, width: 640, height: 360 }, debug: createRenderDebug() };
}

const mesh = (scene: Scene, name: string) => scene.getObjectByName(name) as InstancedMesh;

const templates = createFigureTemplateSet([FIGURE_LOOK_DEFAULT, FIGURE_PRESETS.mechanic]);
const table = createFigureGameTable();

function threeActors() {
  const a = createActorBuffer(8);
  a.count = 3;
  for (let i = 0; i < 3; i++) {
    a.entity[i] = 0x00010000 + i + 1;
    a.position.set([i * 2, 0, 0], i * 3);
    a.weapon[i] = NO_MODEL;
    a.localSlot[i] = 255;
    a.team[i] = i === 2 ? 1 : 0;
    a.skin[i] = 90 + i;
  }
  a.localSlot[0] = 0;
  a.weapon[1] = 0;
  a.pose[2] = ACTOR_POSE.dead;
  return a;
}

/** Os 3 atores com gabarito (0, 1, 0) e o do meio armado de fuzil. */
function figureActors() {
  const a = threeActors();
  for (let i = 0; i < 3; i++) a.figure[i] = i % 2;
  a.posture[1] = figurePosture(FIGURE_STANCE.stand, FIGURE_GRIP.rifle, FIGURE_MODE.base, false);
  return a;
}

describe('passe dos atores (three sem GPU)', () => {
  it('sem gabaritos não há corpo; com eles, arma, sombra, o próprio corpo escondido e a conta por vista', () => {
    const { ctx, calls } = fakeContext();
    const pass = createActorPass(ctx);
    pass.setModels([rifle]);
    pass.setActors(figureActors());
    const debug = createRenderDebug();
    pass.update(frame(0, debug));
    // O bobo de 7 partes saiu (#56): sem `setFigures` nenhum corpo, arma nem sombra.
    const bobos = mesh(ctx.scene, 'bobos');
    expect(bobos.count).toBe(0);
    expect(mesh(ctx.scene, 'arma-rifle').count).toBe(0);
    expect(mesh(ctx.scene, 'sombra-blob').count).toBe(0);
    for (const gone of ['bobo-cabeca', 'bobo-rosto', 'bobo-tronco'])
      expect(ctx.scene.getObjectByName(gone)).toBeUndefined();
    pass.setFigures(templates, table);
    pass.update(frame(1 / 60, debug));
    expect(bobos.count).toBeGreaterThan(0); // o morto fica com o desmonte
    expect(mesh(ctx.scene, 'arma-rifle').count).toBe(1);
    expect(mesh(ctx.scene, 'sombra-blob').count).toBe(2);
    // Sem contorno de time (#50): nenhum casco na cena, e o material só tem os uniforms do programa 4 de hoje.
    let hulls = 0;
    ctx.scene.traverse((o) => {
      if (o.name.startsWith('contorno-')) hulls++;
    });
    expect(hulls).toBe(0);
    const uniforms = (bobos.material as ShaderMaterial).uniforms;
    for (const gone of ['uOutlinePx', 'uViewportPx', 'uTeamColors', 'uEnemyColor', 'uViewTeam', 'uDensityLayer']) {
      expect(uniforms[gone], gone).toBeUndefined();
    }

    const view = createViewDesc();
    view.localSlot = 0;
    view.team = 0;
    pass.beforeView(viewContext(view));
    const material = bobos.material as ShaderMaterial;
    expect(material.uniforms['uHideSlot']!.value).toBe(0);
    expect(pass.lastViewActors).toBe(1);
    view.thirdPerson = true;
    pass.beforeView(viewContext(view));
    expect(material.uniforms['uHideSlot']!.value).toBe(-1);
    expect(pass.lastViewActors).toBe(2);

    // Viewmodel: limpa a profundidade e desenha a cena própria; guarda a boca do cano para o clarão.
    view.thirdPerson = false;
    view.viewmodel.visible = true;
    view.viewmodel.model = 0;
    pass.afterView(viewContext(view));
    expect(calls).toContain('clearDepth');
    expect(calls).toContain('render:viewmodel');
    expect(linkFor(ctx.scene).viewmodelMuzzle[3]).toBe(1);
    pass.warmup();
    expect(calls).toContain('compile:principal');
    pass.dispose();
    expect(ctx.scene.getObjectByName('render-atores')).toBeUndefined();
  });

  it('M14: a peça solta do viewmodel vai num 2º draw, com a pose dela; as outras armas seguem com um só', () => {
    const { ctx } = fakeContext();
    const shown: { name: string; start: number; count: number; matrix: Matrix4 }[] = [];
    (ctx.three as unknown as { render: (scene: Scene) => void }).render = (scene) => {
      for (const o of scene.children as InstancedMesh[]) {
        if (!o.visible) continue;
        const { start, count } = o.geometry.drawRange;
        shown.push({ name: o.name, start, count, matrix: o.matrix.clone() });
      }
    };
    const pass = createActorPass(ctx);
    const barrels: ModelDocument['parts'][number] = {
      name: 'bolt',
      parent: 0,
      pivot: [0, 2, -16],
      boxes: [{ origin: [-1, -1, -8], size: [2, 2, 8], uv: [0, 32], layer: 'metal', inflate: 0, mirror: false }],
      meshes: [],
    };
    const blender: ModelDocument = { ...rifle, id: 'lmg.minigun', parts: [barrels, rifle.parts[0]!].reverse() };
    pass.setModels([rifle, blender]);
    pass.setActors(figureActors());
    pass.update(frame(0));
    const view = createViewDesc();
    view.viewmodel.visible = true;
    const draw = (model: number): typeof shown => {
      shown.length = 0;
      view.viewmodel.model = model;
      pass.beforeView(viewContext(view));
      pass.afterView(viewContext(view));
      return [...shown];
    };
    expect(draw(0).map((d) => d.name)).toEqual(['viewmodel-rifle']);
    // Sem pose, a peça fica no repouso: a mesma matriz da arma; as faixas não se cruzam e fecham o total.
    const rest = draw(1);
    expect(rest.map((d) => d.name)).toEqual(['viewmodel-lmg.minigun', 'viewmodel-lmg.minigun-bolt']);
    expect(rest[1]!.matrix.elements).toEqual(rest[0]!.matrix.elements);
    expect(rest[0]!.start).toBe(0);
    expect(rest[1]!.start).toBe(rest[0]!.count);
    expect(rest[1]!.count).toBe(36);
    const part = createViewmodelPartPose();
    view.viewmodel.part = part;
    // Meia volta em torno do pivô (16 texels à frente, 2 acima): o eixo não sai do lugar, o resto vira.
    part.roll = Math.PI;
    const spun = draw(1);
    const axis = [0, 2 / 32, -0.75] as const;
    const off = [1 / 32, 3 / 32, -0.75] as const;
    const at = (m: Matrix4, p: readonly [number, number, number]) => new Vector3(...p).applyMatrix4(m);
    expect(at(spun[1]!.matrix, axis).distanceTo(at(spun[0]!.matrix, axis))).toBeLessThan(1e-5);
    expect(at(spun[1]!.matrix, off).distanceTo(at(spun[0]!.matrix, [-1 / 32, 1 / 32, -0.75]))).toBeLessThan(1e-5);
    part.visible = false;
    expect(draw(1).map((d) => d.name)).toEqual(['viewmodel-lmg.minigun']);
    pass.dispose();
  });

  it('M14 (T): a arma mostrada na HUD: 1 draw a mais só enquanto aparece, no tamanho pedido; a dourada e a da mão', () => {
    const { ctx } = fakeContext();
    const shown: { name: string; scale: number; flash: number }[] = [];
    (ctx.three as unknown as { render: (scene: Scene) => void }).render = (scene) => {
      for (const o of scene.children as InstancedMesh[]) {
        if (!o.visible) continue;
        const data = (o.geometry.getAttribute('iLayer') as InterleavedBufferAttribute).data.array;
        shown.push({ name: o.name, scale: o.matrix.getMaxScaleOnAxis(), flash: data[INST.flash]! });
      }
    };
    const pass = createActorPass(ctx);
    pass.setModels([rifle]);
    pass.setActors(figureActors());
    pass.update(frame(0));
    const view = createViewDesc();
    view.viewmodel.visible = true;
    view.viewmodel.model = 0;
    const draw = (): typeof shown => {
      shown.length = 0;
      pass.beforeView(viewContext(view));
      pass.afterView(viewContext(view));
      return [...shown];
    };
    expect(draw().map((d) => [d.name, d.flash])).toEqual([['viewmodel-rifle', 0]]);
    const item = (view.item = createViewItemDesc());
    expect(draw()).toHaveLength(1);
    item.model = 0;
    item.x = 100;
    item.y = 60;
    item.size = 40;
    item.gold = true;
    view.viewmodel.gold = true;
    const small = draw();
    expect(small.map((d) => [d.name, d.flash])).toEqual([
      ['item-rifle', -1],
      ['viewmodel-rifle', -1],
    ]);
    item.size = 80;
    item.gold = false;
    view.viewmodel.gold = false;
    const big = draw();
    expect(big[0]!.scale / small[0]!.scale).toBeCloseTo(2, 5);
    expect(big.map((d) => d.flash)).toEqual([0, 0]);
    item.model = NO_MODEL;
    expect(draw().map((d) => d.name)).toEqual(['viewmodel-rifle']);
    pass.dispose();
  });

  it('props por grupo: dose da depuração, luz da grade e culling por vista', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    pass.setModels([rifle, barrel]);
    const lightGrid: LightGrid = { sizeX: 1, sizeY: 1, sizeZ: 1, data: new Uint8Array([255, 128, 0]) };
    const map = {
      sizeX: 64,
      sizeY: 16,
      sizeZ: 64,
      regions: [],
      lightGrid,
      grid: createWorldGrid(64, 16, 64),
      blocks: createBlockRegistry([]),
      props: [
        { model: 1, x: 0, y: 0, z: 0, yaw: 0, scale: 1, dose: 0 },
        { model: 1, x: 1, y: 0, z: 0, yaw: 0, scale: 1, dose: 2 },
        { model: 1, x: 0, y: 0, z: 200, yaw: 0, scale: 1, dose: 1 },
      ],
      blockFaceLayers: new Uint8Array(6),
    } as RenderMap;
    pass.setMap(map);
    const debug = createRenderDebug();
    debug.propDose = 'blocks';
    pass.update(frame(0, debug));
    const near = mesh(ctx.scene, 'props-0');
    expect(near.count).toBe(1);
    debug.propDose = 'double';
    pass.update(frame(0, debug));
    expect(near.count).toBe(2);
    pass.beforeView(viewContext(createViewDesc()));
    // O grupo a 200 m está além do plano distante (90 m).
    expect(pass.lastViewPropGroups).toBe(1);
    expect(mesh(ctx.scene, 'props-1').visible).toBe(false);
    pass.dispose();
  });

  it('M2: projéteis em voo entram no conjunto instanciado da arma do modelo, sem malha nova', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    pass.setModels([rifle, barrel]);
    const projectiles = createProjectileBuffer(4);
    projectiles.count = 2;
    projectiles.model[0] = 0;
    projectiles.model[1] = 0;
    projectiles.position.set([0, 1, -3, 2, 1, -3], 0);
    projectiles.yaw[1] = Math.PI / 2;
    projectiles.pitch[1] = 0.3;
    pass.setProjectiles(projectiles);
    pass.update(frame(0));
    const weapon = mesh(ctx.scene, 'arma-rifle');
    expect(weapon.count).toBe(2);
    // A matriz do 1º projétil leva a posição dele (translação na coluna 3).
    const m = weapon.instanceMatrix.array;
    expect([m[12], m[13], m[14]]).toEqual([0, 1, -3]);
    pass.setProjectiles(null);
    pass.update(frame(1 / 60));
    expect(weapon.count).toBe(0);
    pass.dispose();
  });

  it('M2 (fase 2b): a caixinha (modelo pickup) tem conjunto instanciado próprio no mesmo buffer', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    pass.setModels([rifle, barrel, ammoBox]);
    const buffer = createProjectileBuffer(4);
    buffer.count = 2;
    buffer.model[0] = 2;
    buffer.model[1] = 2;
    pass.setProjectiles(buffer);
    pass.update(frame(0));
    expect(mesh(ctx.scene, 'arma-ammo-box').count).toBe(2);
    expect(mesh(ctx.scene, 'arma-rifle').count).toBe(0);
    expect(mesh(ctx.scene, 'prop-barrel').count).toBe(0);
    pass.dispose();
  });

  it('M11: a prop que a sim põe no mundo (o gerador do Fortress) desenha no buffer dos projéteis', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    const generator: ModelDocument = { ...barrel, id: 'generator' };
    pass.setModels([rifle, generator, ammoBox]);
    // Como o `game` monta: os projéteis, as caixinhas e por último o gerador.
    const buffer = createProjectileBuffer(8);
    buffer.count = 3;
    buffer.model[0] = 0;
    buffer.model[1] = 2;
    buffer.model[2] = 1;
    buffer.position.set([58.5, 1, 77], 6);
    buffer.light.set([0.8, 0.6, 0.1], 6);
    pass.setProjectiles(buffer);
    pass.update(frame(0));
    const prop = mesh(ctx.scene, 'prop-generator');
    expect(prop.count).toBe(1);
    expect(prop.visible).toBe(true);
    expect(prop.material).toBe(mesh(ctx.scene, 'arma-rifle').material);
    const m = prop.instanceMatrix.array;
    expect([m[12], m[13], m[14]]).toEqual([58.5, 1, 77]);
    // A luz amostrada pelo `game` vai para os dados da instância.
    const data = (prop.geometry.getAttribute('iLight') as InterleavedBufferAttribute).data.array as Float32Array;
    expect(data[INST.sky]).toBeCloseTo(0.8, 6);
    expect(mesh(ctx.scene, 'arma-rifle').count).toBe(1);
    expect(mesh(ctx.scene, 'arma-ammo-box').count).toBe(1);
    // Fora do Fortress o gerador some.
    buffer.count = 1;
    pass.update(frame(1 / 60));
    expect(prop.count).toBe(0);
    expect(prop.visible).toBe(false);
    pass.dispose();
    expect(ctx.scene.getObjectByName('prop-generator')).toBeUndefined();
  });

  it('M12: sombra-blob das props com a flag (prefixo estático) e dos itens no chão, na mesma malha', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    const shadowed: ModelDocument = { ...barrel, id: 'barrel', flags: MODEL_FLAG.blobShadow };
    const box: ModelDocument = { ...ammoBox, flags: MODEL_FLAG.blobShadow };
    pass.setModels([rifle, shadowed, box, barrel]);
    const map = {
      sizeX: 64,
      sizeY: 16,
      sizeZ: 64,
      regions: [],
      lightGrid: { sizeX: 1, sizeY: 1, sizeZ: 1, data: new Uint8Array([255, 128, 0]) },
      grid: createWorldGrid(64, 16, 64),
      blocks: createBlockRegistry([]),
      props: [
        { model: 1, x: 3, y: 0, z: 4, yaw: 0, scale: 1, dose: 0 },
        // Sem a flag: sem sombra.
        { model: 3, x: 5, y: 0, z: 5, yaw: 0, scale: 1, dose: 0 },
        { model: 1, x: 8, y: 0, z: 8, yaw: 0, scale: 2, dose: 2 },
      ],
      blockFaceLayers: new Uint8Array(6),
    } as RenderMap;
    pass.setMap(map);
    const buffer = createProjectileBuffer(4);
    buffer.count = 3;
    buffer.model[0] = 2;
    buffer.model[1] = 0;
    // A 3ª é a caixinha marcada sem sombra (como a arma na parede do Zombies).
    buffer.model[2] = 2;
    buffer.noShadow[2] = 1;
    buffer.position.set([10, 0, 10, 1, 1, 1, 12, 1.3, 12], 0);
    pass.setProjectiles(buffer);
    const debug = createRenderDebug();
    debug.propDose = 'double';
    pass.update(frame(0, debug));
    const shadow = mesh(ctx.scene, 'sombra-blob');
    // 2 props com a flag + a caixinha (o rifle no buffer não tem a flag; a caixinha marcada não entra); nenhum boneco.
    expect(shadow.count).toBe(3);
    const data = (shadow.geometry.getAttribute('pA') as InterleavedBufferAttribute).data.array as Float32Array;
    // No centro da pegada do modelo (a caixa vai de z −0,5 a 0,125 m: centro em −0,1875) e 1 cm acima da base.
    expect([data[0], data[1], data[2]]).toEqual([3, Math.fround(0.01), 4 - 0.1875]);
    // A segunda prop tem escala 2: a sombra dobra.
    expect(data[24 + 3]).toBeCloseTo(2 * data[3]!, 5);
    // A caixinha vem depois do prefixo, no chão embaixo do centro da pegada dela, no tamanho dela (sem mínimo).
    expect([data[48], data[50]]).toEqual([10, 10 - 0.1875]);
    expect(data[48 + 3]).toBeCloseTo(data[3]!, 5);
    // O disco de prop é marcado (`pC.x` = 1: o corte da vista vale para ele); o do item, não.
    expect([data[8], data[24 + 8], data[48 + 8]]).toEqual([1, 1, 0]);
    // A chave de dose esconde a prop do dobro (alfa 0: o shader descarta), sem tirar do buffer.
    debug.propDose = 'blocks';
    pass.update(frame(1 / 60, debug));
    expect(shadow.count).toBe(3);
    expect(data[24 + 15]).toBe(0);
    expect(data[15]).toBeGreaterThan(0.2);
    pass.dispose();
  });

  it('M12 (prints): o boneco colado na câmera da vista some nela (até 2), menos o da própria vista', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    pass.setModels([rifle]);
    const a = figureActors();
    // A câmera do `viewContext` fica em (0; 1,6; 5). 0: o da vista (o próprio, colado); 1: colado ao lado (0,5 m), com
    // a cabeça na altura da câmera; 2: morto (fora do desenho).
    a.position.set([0, 0, 5.1], 0);
    a.position.set([0.5, 0, 5], 3);
    a.position.set([0.3, 0, 4.8], 6);
    a.scale.fill(1);
    pass.setActors(a);
    pass.setFigures(templates, table);
    pass.update(frame(0));
    const view = createViewDesc();
    view.localSlot = 0;
    pass.beforeView(viewContext(view));
    const uniforms = (mesh(ctx.scene, 'bobos').material as ShaderMaterial).uniforms;
    const h0 = uniforms['uNearHide0']!.value as Vector4;
    const h1 = uniforms['uNearHide1']!.value as Vector4;
    expect([h0.x, h0.y]).toEqual([0.5, 5]);
    expect(h0.z).toBeCloseTo(0.81, 5);
    expect(h1.z).toBe(0);
    // A 3 m: nada some.
    a.position.set([3, 0, 5], 3);
    pass.update(frame(1 / 60));
    pass.beforeView(viewContext(view));
    expect(h0.z).toBe(0);
    // M13 (Q1a): a câmera baixa (o caído, `lowCamera`) com o boneco em pé por cima, a 1,1 m no plano: nenhuma origem
    // de osso a 0,8 m, mas o tronco está acima da câmera (o boneco num degrau de 1,1 m faz a câmera de 1,6 m ficar no
    // chão dele). Sem a regra de cima, só some até 0,9 m.
    a.position.set([1.1, 1.1, 5], 3);
    view.lowCamera = true;
    pass.update(frame(2 / 60));
    pass.beforeView(viewContext(view));
    expect([h0.x, h0.y]).toEqual([Math.fround(1.1), 5]);
    // Revisão: a mesma cena com a câmera de pé (sem `lowCamera`): a regra de cima não vale (quem pula ou sobe num
    // caixote perto não some).
    view.lowCamera = false;
    pass.update(frame(3 / 60));
    pass.beforeView(viewContext(view));
    expect(h0.z).toBe(0);
    // De pé no mesmo chão, à mesma distância, nada some (a regra de cima só pega o que está acima do olho).
    view.lowCamera = true;
    a.position.set([1.1, 0, 5], 3);
    pass.update(frame(4 / 60));
    pass.beforeView(viewContext(view));
    expect(h0.z).toBe(0);
    pass.dispose();
  });

  it('M13 (Q1a, revisão): de pé, o Chonker (escala 1,3) a 1,3–1,4 m não some (só a regra do M12, a 0,8 m × escala)', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    pass.setModels([rifle]);
    const a = figureActors();
    a.position.set([0, 0, 5.1], 0);
    a.position.set([1.2, 0, 5], 3);
    a.position.set([0.3, 0, 40], 6);
    a.scale.fill(1);
    a.scale[1] = 1.3;
    pass.setActors(a);
    pass.setFigures(templates, table);
    pass.update(frame(0));
    const view = createViewDesc();
    view.localSlot = 0;
    const uniforms = (mesh(ctx.scene, 'bobos').material as ShaderMaterial).uniforms;
    const rows: string[] = [];
    let t = 0;
    for (const low of [false, true]) {
      let row = '';
      for (const x of [1.0, 1.1, 1.2, 1.3, 1.4, 1.5]) {
        a.position.set([x, 0, 5], 3);
        view.lowCamera = low;
        t += 1 / 60;
        pass.update(frame(t));
        pass.beforeView(viewContext(view));
        row += (uniforms['uNearHide0']!.value as Vector4).z > 0 ? 'X' : '.';
      }
      rows.push(row);
    }
    // De pé: só a regra do M12 (as origens dos ossos a 0,8 m × 1,3 do olho), até 1,2 m. Com a regra de cima ligada para
    // toda câmera, a cabeça 0,44 m acima do olho escondia até 1,4 m.
    expect(rows).toEqual(['XXX...', 'XXXXX.']);
    pass.dispose();
  });

  it('M12 (revisão): o teto de grupos de props da vista corta junto os discos das props escondidas', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    // 17 modelos com a flag (um grupo cada), uma prop de cada a 3 m uma da outra na frente da câmera (−z).
    const docs: ModelDocument[] = Array.from({ length: 17 }, (_, k) => ({
      ...barrel,
      id: `prop-${k}`,
      flags: MODEL_FLAG.blobShadow,
    }));
    pass.setModels(docs);
    pass.setMap({
      sizeX: 64,
      sizeY: 16,
      sizeZ: 64,
      regions: [],
      lightGrid: { sizeX: 1, sizeY: 1, sizeZ: 1, data: new Uint8Array([255, 128, 0]) },
      grid: createWorldGrid(64, 16, 64),
      blocks: createBlockRegistry([]),
      props: docs.map((_, k) => ({ model: k, x: 0, y: 0, z: -2 - 3 * k, yaw: 0, scale: 1, dose: 0 })),
      blockFaceLayers: new Uint8Array(6),
    } as RenderMap);
    pass.update(frame(0));
    const material = mesh(ctx.scene, 'sombra-blob').material as ShaderMaterial;
    pass.beforeView(viewContext(createViewDesc()));
    // O teto é 15 grupos: os 2 mais longe saem, e o corte fica na superfície do mais perto deles.
    expect(pass.lastViewPropGroups).toBe(15);
    const cut = material.uniforms['uBlobMaxDist']!.value as number;
    expect(cut).toBeLessThan(1e9);
    // A câmera em z = 5: a 16ª prop (k = 15) está em z = −47, a ~52 m (a superfície da esfera um pouco antes).
    expect(cut).toBeGreaterThan(48);
    expect(cut).toBeLessThan(53);
    pass.dispose();
  });
});

describe('passe de VFX (three sem GPU)', () => {
  it('M12 (prints): os VFX do mundo têm o corte da lente (0,6 m); os atores e as sombras, não', () => {
    const { ctx } = fakeContext();
    const fx = createFxPass(ctx);
    const actors = createActorPass(ctx);
    const cut = (name: string): number =>
      (mesh(ctx.scene, name).material as ShaderMaterial).uniforms['uNearCut']!.value as number;
    expect(cut('fx-alfa')).toBe(FX_NEAR_CUT_M);
    expect(cut('fx-aditivo')).toBe(FX_NEAR_CUT_M);
    expect(cut('desmonte-bonecos')).toBe(FX_NEAR_CUT_M);
    expect(cut('cubinhos')).toBe(FX_NEAR_CUT_M);
    // O material dos atores desenha também o viewmodel, colado na câmera: sem o corte.
    expect(cut('bobos')).toBe(0);
    expect(cut('sombra-blob')).toBe(0);
    fx.dispose();
    actors.dispose();
  });

  it('consome a fila, divide os programas e some sozinho; ≤ 5 malhas no mundo', () => {
    const { ctx, calls } = fakeContext();
    const actors = createActorPass(ctx);
    const fx = createFxPass(ctx);
    actors.setModels([rifle]);
    const buffer = figureActors();
    actors.setActors(buffer);
    actors.setFigures(templates, table);
    fx.setFigures(templates);
    fx.setDebrisBudget(200);
    const q = createFxQueue(16);
    pushMuzzleFlash(q, buffer.entity[1]!, 2, 1.4, -0.5, 0, 0, -1, 0, 0);
    pushTracer(q, 2, 1.4, -0.5, 2, 1.4, -30);
    pushBlockImpact(q, 2, 1, -30, 0, 0, 1, 1, 4, 6);
    pushActorImpact(q, buffer.entity[0]!, 0, 1.2, 0, 0, 0, -1, FIGURE_BONE.torso, 5);
    pushDebris(q, 0, 1, 0, 0, 2, 0, 0xffd56b, 3, 1);
    pushDeath(q, {
      victim: buffer.entity[2]!,
      x: 4,
      y: 0,
      z: 0,
      yaw: 0,
      dirX: 0,
      dirY: 0,
      dirZ: -1,
      force: 6,
      bodyPart: FIGURE_BONE.head,
      skin: 92,
      scale: 1,
      kind: 0,
      figure: 0,
    });
    fx.submit(q);
    actors.update(frame(0));
    fx.update(frame(0));
    const group = ctx.scene.getObjectByName('render-fx')!;
    const visible = group.children.filter((c: Object3D) => c.visible);
    expect(visible.length).toBeLessThanOrEqual(5);
    expect(mesh(ctx.scene, 'cubinhos').count).toBeGreaterThanOrEqual(6 + 5 + 3 + 8);
    // O morto saiu do quadro: desmonta da pose de repouso; um cadáver ocupa um bloco de FIGURE_MAX_BOXES instâncias.
    expect(mesh(ctx.scene, 'desmonte-bonecos').count).toBe(FIGURE_MAX_BOXES);
    expect(ctx.scene.getObjectByName('desmonte')).toBeUndefined();
    expect(mesh(ctx.scene, 'fx-aditivo').visible).toBe(true);
    expect(mesh(ctx.scene, 'fx-marcas').count).toBe(1);

    // M2: explosão e rastro do foguete usam os mesmos anéis e o mesmo pool de cubinhos (nenhuma malha nova).
    const before = mesh(ctx.scene, 'cubinhos').count;
    pushExplosion(q, 0, 1, -10, 4);
    pushTrail(q, 0, 1.5, -5, 0, 0, -1);
    fx.submit(q);
    fx.update(frame(1 / 60));
    expect(mesh(ctx.scene, 'cubinhos').count).toBeGreaterThanOrEqual(before + 14);
    expect(
      ctx.scene.getObjectByName('render-fx')!.children.filter((c: Object3D) => c.visible).length,
    ).toBeLessThanOrEqual(5);

    // Todo material do passe usa um dos 2 programas (instanciado ou partículas).
    const shaders = new Set<string>();
    ctx.scene.traverse((o) => {
      const m = (o as InstancedMesh).material;
      if (m instanceof ShaderMaterial) shaders.add(m.vertexShader + m.fragmentShader + JSON.stringify(m.defines));
    });
    expect(shaders.size).toBe(2);

    // Clarão do viewmodel na vista do dono (slot 0), depois do viewmodel.
    const view = createViewDesc();
    view.localSlot = 0;
    view.viewmodel.visible = true;
    view.viewmodel.model = 0;
    const v = viewContext(view);
    fx.beforeView(v);
    actors.beforeView(v);
    actors.afterView(v);
    fx.afterView(v);
    expect(calls.filter((c) => c.startsWith('render:')).length).toBe(2);

    // 5 s depois: só as marcas de tiro (20 s) continuam.
    for (let t = 1; t <= 300; t++) {
      actors.update(frame(t / 60));
      fx.update(frame(t / 60));
    }
    expect(mesh(ctx.scene, 'cubinhos').visible).toBe(false);
    expect(mesh(ctx.scene, 'desmonte-bonecos').visible).toBe(false);
    expect(mesh(ctx.scene, 'fx-aditivo').visible).toBe(false);
    expect(mesh(ctx.scene, 'fx-marcas').visible).toBe(true);
    fx.setMap(null);
    fx.update(frame(6));
    expect(mesh(ctx.scene, 'fx-marcas').visible).toBe(false);
    fx.dispose();
    actors.dispose();
  });
});

describe('bonecos do FutBobo nos passes (#56, three sem GPU, rig real da F4)', () => {
  it('UMA malha "bobos" (1 draw por vista), arma pela rig.weapon, sombra, morto fora, o mesmo programa 4', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    pass.setModels([rifle]);
    const a = figureActors();
    pass.setActors(a);
    pass.setFigures(templates, table);
    pass.update(frame(0));
    const bobos = mesh(ctx.scene, 'bobos');
    expect(bobos.count).toBe(templates.length[0]! + templates.length[1]!);
    expect(bobos.visible).toBe(true);
    expect(bobos.boundingSphere?.radius).toBe(1e6);
    expect(mesh(ctx.scene, 'arma-rifle').count).toBe(1);
    expect(mesh(ctx.scene, 'sombra-blob').count).toBe(2);
    expect(bobos.material).toBe(mesh(ctx.scene, 'arma-rifle').material);
    const view = createViewDesc();
    view.localSlot = 0;
    pass.beforeView(viewContext(view));
    expect(pass.lastViewActorDraws).toBe(1);
    expect(pass.lastViewActors).toBe(1);
    expect(pass.figureCount).toBe(2);
    expect(pass.figureBoxes).toBe(bobos.count);
    // Viewmodel com os braços do FutBobo: a arma + 2 braços de 3 caixas.
    view.viewmodel.visible = true;
    view.viewmodel.model = 0;
    pass.afterView(viewContext(view));
    expect(linkFor(ctx.scene).viewmodelCamera).not.toBeNull();
    // Sem gabaritos de novo (fim da partida): nenhum corpo.
    pass.setFigures(null, null);
    pass.update(frame(1 / 60));
    expect(mesh(ctx.scene, 'bobos').count).toBe(0);
    expect(mesh(ctx.scene, 'sombra-blob').count).toBe(0);
    pass.beforeView(viewContext(view));
    expect(pass.lastViewActorDraws).toBe(0);
    pass.dispose();
  });

  it('upload: o prefixo dos manequins sobe só no loading; depois, 1 faixa de matrizes e dados só no evento', () => {
    const { ctx } = fakeContext();
    const pass = createActorPass(ctx);
    const a = figureActors();
    // Manequim DEPOIS das entidades, como no `game`.
    a.count = 4;
    a.entity[3] = 0;
    a.figure[3] = 1;
    a.position.set([5, 0, 5], 9);
    a.weapon[3] = NO_MODEL;
    a.localSlot[3] = 255;
    a.skin[3] = 70;
    pass.setActors(a);
    pass.setFigures(templates, table);
    pass.update(frame(0));
    const bobos = mesh(ctx.scene, 'bobos');
    const matrices = bobos.instanceMatrix.updateRanges[0]!;
    const data = (bobos.geometry.getAttribute('iLayer') as InterleavedBufferAttribute).data.updateRanges[0]!;
    const prefix = templates.length[1]!;
    const total = prefix + templates.length[0]! + templates.length[1]!;
    expect(bobos.count).toBe(total);
    // 1º quadro (loading): tudo sobe.
    expect([matrices.start, matrices.count]).toEqual([0, total * 16]);
    expect([data.start, data.count]).toEqual([0, total * 16]);
    data.count = -1;
    for (let f = 1; f < 5; f++) {
      a.position[0] = f * 0.1;
      pass.update(frame(f / 60));
      expect([matrices.start, matrices.count], `quadro ${f}`).toEqual([prefix * 16, (total - prefix) * 16]);
      expect(data.count, `quadro ${f}`).toBe(-1);
    }
    // O morto (entidade 2) sai de vez do buffer: o manequim sobe um índice e o prefixo continua parado.
    a.count = 3;
    a.entity[2] = 0;
    a.figure[2] = 1;
    a.position.set([5, 0, 5], 6);
    a.skin[2] = 70;
    a.team[2] = a.team[3]!;
    a.pose[2] = 0;
    a.weapon[2] = NO_MODEL;
    pass.update(frame(5 / 60));
    expect([matrices.start, matrices.count]).toEqual([prefix * 16, (total - prefix) * 16]);
    expect(data.count).toBe(-1);
    // Sombra-blob do boneco: 16 px de ombro a ombro = 0,875 m (× escala).
    const shadow = mesh(ctx.scene, 'sombra-blob');
    const blob = (shadow.geometry.getAttribute('pA') as InterleavedBufferAttribute).data.array as Float32Array;
    expect(blob[3]).toBeCloseTo(0.875, 6);
    pass.dispose();
    expect(linkFor(ctx.scene).figure).toBeNull();
  });

  it('desmonte de 6 grupos a partir da faixa do ator e cubinho pela caixa atingida', () => {
    const { ctx } = fakeContext();
    const actors = createActorPass(ctx);
    const fx = createFxPass(ctx);
    actors.setModels([rifle]);
    const a = figureActors();
    actors.setActors(a);
    actors.setFigures(templates, table);
    fx.setFigures(templates);
    actors.update(frame(0));
    fx.update(frame(0));
    const q = createFxQueue(8);
    pushActorImpact(q, a.entity[0]!, 0, 1.2, 0, 0, 0, -1, FIGURE_BONE.torso, 5);
    pushDeath(q, {
      victim: a.entity[1]!,
      x: 2,
      y: 0,
      z: 0,
      yaw: 0,
      dirX: 0,
      dirY: 0,
      dirZ: -1,
      force: 6,
      bodyPart: FIGURE_BONE.head,
      skin: 91,
      scale: 1,
      kind: 0,
      figure: 1,
    });
    fx.submit(q);
    actors.update(frame(1 / 60));
    fx.update(frame(1 / 60));
    expect(mesh(ctx.scene, 'desmonte-bonecos').count).toBe(44);
    expect(mesh(ctx.scene, 'cubinhos').count).toBeGreaterThanOrEqual(5 + 8);
    const shaders = new Set<string>();
    ctx.scene.traverse((o) => {
      const m = (o as InstancedMesh).material;
      if (m instanceof ShaderMaterial) shaders.add(m.vertexShader + m.fragmentShader + JSON.stringify(m.defines));
    });
    expect(shaders.size).toBe(2);
    fx.dispose();
    actors.dispose();
  });

  it('M12 (prints): o desmonte da vítima que é a vista local some na câmera da morte dela (a do confete na lente)', () => {
    const { ctx } = fakeContext();
    const actors = createActorPass(ctx);
    const fx = createFxPass(ctx);
    actors.setModels([rifle]);
    const a = figureActors();
    actors.setActors(a);
    actors.setFigures(templates, table);
    fx.setFigures(templates);
    actors.update(frame(0));
    fx.update(frame(0));
    const q = createFxQueue(8);
    const death = {
      victim: a.entity[0]!,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      dirX: 0,
      dirY: 0,
      dirZ: -1,
      force: 6,
      bodyPart: FIGURE_BONE.head,
      skin: 90,
      scale: 1,
      kind: 0,
      figure: 0,
      headshot: true,
      ownerSlot: 0,
    };
    // O tiro na cabeça dela (a vista 0) antes: os cubinhos do acerto nascem no olho dela.
    pushActorImpact(q, a.entity[0]!, 0, 1.6, 0, 0, 0, -1, FIGURE_BONE.head, 5, 0);
    pushDeath(q, death);
    fx.submit(q);
    actors.update(frame(1 / 60));
    fx.update(frame(1 / 60));
    const slotOf = (name: string): number =>
      (
        (mesh(ctx.scene, name).geometry.getAttribute('iLayer') as InterleavedBufferAttribute).data.array as Float32Array
      )[INST.slot]!;
    // As caixas do desmonte e os cubinhos (do acerto e do desmonte) levam a vista dela (o shader esconde no
    // `uHideSlot` = 0 da câmera da morte).
    expect(slotOf('desmonte-bonecos')).toBe(0);
    expect(slotOf('cubinhos')).toBe(0);
    // O confete (quadrado, tipo 1) leva o dono 0: código 1 + 16 · (0 + 1).
    const pe = (mesh(ctx.scene, 'fx-alfa').geometry.getAttribute('pE') as InterleavedBufferAttribute).data
      .array as Float32Array;
    const codes = new Set<number>();
    for (let k = 0; k < 40; k++) codes.add(Math.round(pe[k * 24 + 18]!));
    expect(codes.has(1 + 16)).toBe(true);
    expect(codes.has(1)).toBe(false);
    fx.dispose();
    actors.dispose();
  });
});
