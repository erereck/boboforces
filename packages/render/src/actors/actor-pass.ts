// Passe dos atores (programa 4, instanciado): bonecos do FutBobo (#56: UMA `InstancedMesh` "bobos" com uma instância
// por caixa, `figure-frame.ts` + `figure-instances.ts`), armas na mão (1 malha por modelo, matriz pela `rig.weapon`),
// props fora da grade por grupo de 32 m, sombra-blob (programa 5) e viewmodel (arma + braços, depois do mundo, com FOV
// próprio). Sem contorno de time (decisão #50). Matrizes e dados 1x por frame no `update`; por vista só uniforms,
// `visible` e o `count` das props.
//
// Só desenha corpo com gabaritos (`setFigures`) e `ActorBuffer.figure` válido: o bobo de 6 partes + rosto (7
// `InstancedMesh`, `rig.ts`, `bobo-geometry.ts`) saiu no passo 5 do porte.
import {
  FIGURE_PX_M,
  type FigureGameTable,
  type FigureTemplateSet,
  type ModelDocument,
  type PropDoseView,
} from '@boboforces/format';
import { sampleLightGrid } from '@boboforces/world';
import { Group, PerspectiveCamera, Scene, Sphere, type InstancedMesh } from 'three';
import { INITIAL_ACTOR_CAPACITY } from '../limits.ts';
import type { ActorPass, FrameContext, PassContext, ViewContext } from '../shared/passes.ts';
import { createWarmTwins } from '../shared/warm-twins.ts';
import { ACTOR_POSE, NO_FIGURE, NO_MODEL, type ActorBuffer, type ProjectileBuffer, type RenderMap } from '../types.ts';
import { floorBelow } from '../fx/verlet.ts';
import { PARTICLE_FLOATS } from '../fx/particles.ts';
import { createFigureRig, type FigureLodStats } from './anim/index.ts';
import {
  applyPropShadowDose,
  blobFootprint,
  buildPropShadows,
  hasBlobShadow,
  ITEM_SHADOW_ALPHA,
  writeBlob,
  type PropShadows,
} from './blob-shadows.ts';
import { buildFigureCubeGeometry } from './figure-cube.ts';
import { createFigureFrame } from './figure-frame.ts';
import { createFigureInstances, FIGURE_INSTANCES_MAX } from './figure-instances.ts';
import {
  ACTOR_SKY_FLOOR,
  FIGURE_INST,
  INST,
  INSTANCE_FLOATS,
  NO_SLOT,
  writeInstanceDefaults,
  writeRgb01,
} from './layout.ts';
import { linkFor } from './link.ts';
import {
  m4Copy,
  m4Identity,
  m4RotateX,
  m4RotateY,
  m4RotateZ,
  m4Scale,
  m4TransformPoint,
  m4Translate,
  MAT4,
} from './math.ts';
import { buildModelBinding, type LayerRef, type ModelBinding, type PartRange, type SocketM } from './model-geometry.ts';
import {
  buildPropGroups,
  doseIndex,
  limitGroups,
  PROP_DRAWS_PER_VIEW,
  PROP_DRAWS_PER_VIEW_SMALL,
  propSurfaceDistance,
  type PropGroupData,
} from './props.ts';
import {
  createInstancedMaterial,
  createInstancedUniforms,
  createInstanceSet,
  createParticleMaterial,
  createParticleMesh,
  createParticleUniforms,
  createQuadGeometry,
  createVertexBuffers,
  instancedGeometry,
  instancedMesh,
  uploadInstances,
  uploadRange,
  type InstanceSet,
  type ParticleMesh,
  type VertexBuffers,
} from './three-objects.ts';
import { buildViewmodelGeometry, loosePartLast, loosePartOf, VIEWMODEL_POSE } from './viewmodel.ts';

/** Vistas pequenas (3–4P): teto de 8 draw calls de props (tecnico.md §6.6). */
const SMALL_VIEW_COUNT = 3;
/** Sombra-blob do boneco do FutBobo (PLANO do porte §B14): 16 px de ombro a ombro = 0,875 m (× escala). */
const FIGURE_SHADOW_SIZE = 16 * FIGURE_PX_M;
const SHADOW_ALPHA = 0.42;
const SHADOW_MAX_HEIGHT = 3;
/**
 * M12 (consertos dos prints): outro boneco com uma caixa (a origem do osso dela, mais uma folga de meia caixa) ou a arma
 * na mão a menos de `NEAR_HIDE_M` da câmera da vista some nela, com a arma (o aliado colado no nascer virava um bloco
 * na lente); some tudo do boneco num círculo de `NEAR_HIDE_RADIUS_M` (× escala) em volta da raiz. Até 2 por vista.
 */
export const NEAR_HIDE_M = 0.6;
const NEAR_HIDE_SLACK_M = 0.2;
const NEAR_HIDE_RADIUS_M = 0.9;
/**
 * M13 (Q1a): a câmera baixa (o caído do Zombies) com um boneco em pé em cima dela: o centro de uma caixa mais de
 * `NEAR_HIDE_ABOVE_M` acima da câmera e a menos de `NEAR_HIDE_OVER_M` dela no plano também esconde (o braço do zumbi
 * por cima do caído enchia a tela). Revisão: só na vista com `ViewDesc.lowCamera` (de pé, o Chonker, o chefão e quem
 * pula ou sobe num caixote sumiam a 1,4–2 m).
 */
const NEAR_HIDE_ABOVE_M = 0.3;
const NEAR_HIDE_OVER_M = 1.1;
/** Atores que o rig dos bonecos acompanha por índice do `ActorBuffer` (o estado por entidade é dele). */
const FIGURE_RIG_CAPACITY = 256;
/** Instâncias de cada prop no buffer dos projéteis (o gerador do Fortress é uma só). */
const DYNAMIC_PROP_CAPACITY = 4;

/**
 * O que o passe mede além do contrato (`ActorPass`), para a integração ligar no `RenderStats` (pedido do passo 3):
 * draws de corpo de bobo na última vista (`ViewStats.actorDraws`) e os níveis da animação (`figureL0..L2`).
 */
export interface ActorPassFigureStats {
  readonly lastViewActorDraws: number;
  readonly figureLod: FigureLodStats;
  /** Instâncias (caixas) da malha "bobos", bonecos nela e estouros da capacidade no último quadro. */
  readonly figureBoxes: number;
  readonly figureCount: number;
  readonly figureOverflow: number;
}

/**
 * Sombras-blob: o prefixo das props (M12) e uma por ator desenhado; `capacity` (atores) também dimensiona as armas na
 * mão.
 */
interface ShadowMeshes {
  readonly capacity: number;
  /** Sombras de prop no começo do buffer (estáticas: sobem só quando o prefixo muda). */
  readonly prefix: number;
  readonly data: Float32Array;
  readonly shadow: ParticleMesh;
}

/** M12 (fase 5): itens do buffer de projéteis com sombra por quadro (armas e caixinhas no chão, granadas). */
const PROJECTILE_SHADOW_CAP = 256;
/** Sombra do item no ar: some aos 3 m de altura, como a do boneco. */
const ITEM_SHADOW_MAX_HEIGHT = 3;

interface WeaponMeshes {
  readonly set: InstanceSet;
  readonly mesh: InstancedMesh;
  readonly handR: SocketM | null;
  count: number;
}

interface ViewmodelMeshes {
  readonly set: InstanceSet;
  readonly mesh: InstancedMesh;
  readonly vertex: VertexBuffers;
  readonly handR: SocketM;
  readonly muzzle: SocketM | null;
  /** M14 (frente V): a peça solta (2º draw, nos mesmos vértices e dados de instância) e o pivô dela. */
  readonly loose: { readonly mesh: InstancedMesh; readonly part: PartRange } | null;
}

/** M14 (T): a malha de um modelo mostrado ao lado da HUD (`ViewDesc.item`), nos vértices da arma da 3ª pessoa. */
interface ItemMeshes {
  readonly set: InstanceSet;
  readonly mesh: InstancedMesh;
}

/** A distância do item até a câmera (m) e quanto ele brilha (lê no escuro). */
const ITEM_DEPTH_M = 1;
const ITEM_GLOW = 0.4;

interface PropMeshes {
  readonly group: PropGroupData;
  readonly set: InstanceSet;
  readonly mesh: InstancedMesh;
}

export function createActorPass(ctx: PassContext): ActorPass & ActorPassFigureStats {
  const link = linkFor(ctx.scene);
  const perView = createInstancedUniforms();
  const material = createInstancedMaterial(ctx, perView, 'instanciado-atores');
  const shadowUniforms = createParticleUniforms();
  const shadowMaterial = createParticleMaterial(ctx, shadowUniforms, 'decal');
  const root = new Group();
  root.name = 'render-atores';
  ctx.scene.add(root);
  const quad = createQuadGeometry();

  // Bonecos do FutBobo (#56): o cubo, a faixa por ator e UMA malha para todos.
  const figureRig = createFigureRig(FIGURE_RIG_CAPACITY);
  const figureInstances = createFigureInstances();
  const figureFrame = createFigureFrame(figureRig, figureInstances);
  const figureSet = createInstanceSet(FIGURE_INSTANCES_MAX, figureInstances.matrices, figureInstances.data);
  const figureMesh = instancedMesh(
    instancedGeometry(createVertexBuffers(buildFigureCubeGeometry()), figureSet.dataBuffer),
    material,
    figureSet.matrixAttribute,
    'bobos',
  );
  root.add(figureMesh);
  let frameIndex = 0;
  let lastViewActorDraws = 0;

  const vmScene = new Scene();
  vmScene.name = 'viewmodel';
  const vmCamera = new PerspectiveCamera(60, 16 / 9, 0.01, 10);
  vmCamera.rotation.order = 'YXZ';
  link.viewmodelCamera = vmCamera;
  const warmCamera = new PerspectiveCamera();

  // M12 (fase 5): o prefixo das sombras das props (antes de criar a malha, que o copia) e se ele precisa subir.
  let propShadows: PropShadows = buildPropShadows([], []);
  let shadowPrefixDirty = true;
  let appliedDose: PropDoseView | null = null;
  let shadows = createShadows(INITIAL_ACTOR_CAPACITY);
  let actors: ActorBuffer | null = null;
  let projectiles: ProjectileBuffer | null = null;
  let boboCount = 0;
  const slotCounts = new Int32Array(4);

  let modelDocs: readonly ModelDocument[] | null = null;
  let bindings: (ModelBinding | null)[] = [];
  let modelVertex: (VertexBuffers | null)[] = [];
  let weapons: (WeaponMeshes | null)[] = [];
  let viewmodels: (ViewmodelMeshes | null)[] = [];
  /** M14 (T): criadas no 1º uso, por modelo. */
  const items = new Map<number, ItemMeshes>();
  let layersResolved = true;
  const warnedLayers = new Set<string>();

  let map: RenderMap | null = null;
  let props: PropMeshes[] = [];
  let propVisible = new Uint8Array(0);
  /** M12 (fase 5): o grupo era candidato da vista antes do teto de draw calls (para o corte dos discos de prop). */
  let propCandidate = new Uint8Array(0);
  let propDistance = new Float32Array(0);
  let propOrder = new Int32Array(0);

  let viewsLastFrame = 1;
  let viewsThisFrame = 0;
  let lastViewActors = 0;
  let lastViewPropGroups = 0;
  let disposed = false;
  // Gabaritos e tabela de jogo da partida (#56): o quadro das figuras é quem usa; aqui só para soltar no `dispose`.
  let figureTemplates: FigureTemplateSet | null = null;
  let figureTable: FigureGameTable | null = null;
  let figureNearM = 0;
  let figureHalfRate = false;

  const vmMatrix = new Float32Array(MAT4);
  const partMatrix = new Float32Array(MAT4);
  const sphere = new Sphere();

  /**
   * A malha "sombra-blob": M12 (fase 5) o prefixo estático das props (`propShadows`), depois uma por boneco
   * (`capacity`) e uma por item do buffer de projéteis com a flag (`PROJECTILE_SHADOW_CAP`). Um draw para tudo.
   */
  function createShadows(capacity: number): ShadowMeshes {
    const prefix = propShadows.count;
    const data = new Float32Array((prefix + Math.max(1, capacity) + PROJECTILE_SHADOW_CAP) * PARTICLE_FLOATS);
    data.set(propShadows.data.subarray(0, prefix * PARTICLE_FLOATS));
    if (appliedDose) applyPropShadowDose(propShadows, data, doseIndex(appliedDose));
    const shadow = createParticleMesh(quad, data, shadowMaterial, 'sombra-blob');
    root.add(shadow.mesh);
    shadowPrefixDirty = true;
    return { capacity, prefix, data, shadow };
  }

  function disposeShadows(b: ShadowMeshes): void {
    b.shadow.mesh.removeFromParent();
    b.shadow.mesh.geometry.dispose();
  }

  function lookupLayer(name: string): LayerRef | null {
    const assets = ctx.textures.assets;
    if (!assets) return null;
    const index = assets.models.layers.get(name);
    if (index === undefined) return null;
    const info = assets.models.info[index];
    return { index, cutout: info?.cutout ?? false, emissive: info?.kind === 'emissive' };
  }

  function disposeModels(): void {
    for (const w of weapons) {
      if (!w) continue;
      w.mesh.removeFromParent();
      w.mesh.geometry.dispose();
    }
    for (const vm of viewmodels) {
      if (!vm) continue;
      vm.mesh.removeFromParent();
      vm.mesh.geometry.dispose();
      vm.loose?.mesh.removeFromParent();
      vm.loose?.mesh.geometry.dispose();
    }
    for (const item of items.values()) {
      item.mesh.removeFromParent();
      item.mesh.geometry.dispose();
    }
    items.clear();
    weapons = [];
    viewmodels = [];
    bindings = [];
    modelVertex = [];
    link.models = bindings;
  }

  function buildWeapons(): void {
    for (const w of weapons) {
      if (!w) continue;
      w.mesh.removeFromParent();
      w.mesh.geometry.dispose();
    }
    weapons = bindings.map((binding, i) => {
      const vertex = modelVertex[i];
      // Armas, projéteis (modelo `weapon`) e pickups (M2, fase 2b: a caixinha) dividem o mesmo desenho instanciado.
      // M11 (consertos dos prints): a prop que a sim põe no mundo (o gerador do Fortress, M6) também vem no buffer
      // dos projéteis; sem conjunto próprio ela era pulada e só a plaquinha aparecia. Conjunto pequeno: as props do
      // mapa vão pelos grupos, e no buffer só cabe uma ou outra.
      if (!binding || !vertex || binding.kind === 'accessory') return null;
      if (vertex.vertexCount === 0) return null;
      const prop = binding.kind === 'prop';
      const set = createInstanceSet(prop ? DYNAMIC_PROP_CAPACITY : shadows.capacity);
      const mesh = instancedMesh(
        instancedGeometry(vertex, set.dataBuffer),
        material,
        set.matrixAttribute,
        `${prop ? 'prop' : 'arma'}-${binding.id}`,
      );
      root.add(mesh);
      return { set, mesh, handR: binding.sockets.get('hand_r') ?? null, count: 0 };
    });
  }

  function buildModels(): void {
    disposeModels();
    if (!modelDocs) return;
    layersResolved = ctx.textures.assets !== null;
    bindings = modelDocs.map((doc) => {
      try {
        const binding = buildModelBinding(doc, lookupLayer);
        for (const name of binding.missingLayers) {
          if (layersResolved && !warnedLayers.has(name)) {
            warnedLayers.add(name);
            console.warn(`render-atores: camada "${name}" do modelo ${doc.id} não existe em modelos64`);
          }
        }
        return binding;
      } catch (error) {
        console.warn(`render-atores: modelo ${doc.id} ignorado (${String(error)})`);
        return null;
      }
    });
    modelVertex = bindings.map((b) => (b ? createVertexBuffers(b.geometry) : null));
    link.models = bindings;
    buildWeapons();
    viewmodels = bindings.map((binding) => {
      const handR = binding?.sockets.get('hand_r');
      if (!binding || binding.kind !== 'weapon' || !handR) return null;
      const part = loosePartOf(binding);
      const whole = buildViewmodelGeometry(binding);
      const vertex = createVertexBuffers(part ? loosePartLast(whole, part) : whole);
      const set = createInstanceSet(1);
      m4Identity(set.matrices, 0);
      writeInstanceDefaults(set.data, 0);
      uploadInstances(set, 1, 0, 0);
      const mesh = instancedMesh(
        instancedGeometry(vertex, set.dataBuffer),
        material,
        set.matrixAttribute,
        `viewmodel-${binding.id}`,
      );
      mesh.count = 1;
      vmScene.add(mesh);
      let loose: ViewmodelMeshes['loose'] = null;
      if (part) {
        const main = whole.indexCount - part.count;
        mesh.geometry.setDrawRange(0, main);
        const geometry = instancedGeometry(vertex, set.dataBuffer);
        geometry.setDrawRange(main, part.count);
        const piece = instancedMesh(geometry, material, set.matrixAttribute, `viewmodel-${binding.id}-${part.name}`);
        piece.count = 1;
        vmScene.add(piece);
        loose = { mesh: piece, part };
      }
      return { set, mesh, vertex, handR, muzzle: binding.sockets.get('muzzle') ?? null, loose };
    });
  }

  /**
   * M14 (T): o modelo do `ViewDesc.item`, no espaço da câmera do viewmodel: o centro dele cai no px pedido e o tamanho é
   * o da esfera envolvente. Só mais um draw enquanto aparece, no mesmo programa.
   */
  function drawItem(v: ViewContext): void {
    const it = v.view.item;
    if (it === undefined || it.model === NO_MODEL || it.size <= 0) return;
    const binding = bindings[it.model];
    const vertex = modelVertex[it.model];
    if (!binding || !vertex || vertex.vertexCount === 0 || binding.bounds.radius <= 0) return;
    let item = items.get(it.model);
    if (item === undefined) {
      const set = createInstanceSet(1);
      m4Identity(set.matrices, 0);
      const mesh = instancedMesh(
        instancedGeometry(vertex, set.dataBuffer),
        material,
        set.matrixAttribute,
        `item-${binding.id}`,
      );
      mesh.count = 1;
      mesh.visible = false;
      vmScene.add(mesh);
      item = { set, mesh };
      items.set(it.model, item);
    }
    const w = Math.max(1, v.view.width);
    const h = Math.max(1, v.view.height);
    vmCamera.position.copy(v.camera.position);
    vmCamera.quaternion.copy(v.camera.quaternion);
    vmCamera.fov = 40;
    vmCamera.aspect = w / h;
    vmCamera.near = 0.01;
    vmCamera.far = 10;
    vmCamera.updateProjectionMatrix();
    vmCamera.updateMatrixWorld();
    const mPerPx = (2 * ITEM_DEPTH_M * Math.tan((vmCamera.fov * Math.PI) / 360)) / h;
    const x = (it.x - w / 2) * mPerPx;
    const b = binding.bounds;
    const s = (it.size * mPerPx) / (2 * b.radius);
    const e = vmCamera.matrixWorld.elements;
    for (let k = 0; k < 16; k++) vmMatrix[k] = e[k]!;
    m4Translate(vmMatrix, x, (h / 2 - it.y) * mPerPx, -ITEM_DEPTH_M);
    // Longe do meio da tela a câmera vê o modelo de lado: o giro desconta o ângulo.
    m4RotateY(vmMatrix, it.yaw - Math.atan2(x, ITEM_DEPTH_M));
    m4RotateX(vmMatrix, it.pitch);
    m4Scale(vmMatrix, s, s, s);
    m4Translate(vmMatrix, -b.x, -b.y, -b.z);
    item.mesh.matrix.fromArray(vmMatrix);
    item.mesh.matrixWorldNeedsUpdate = true;
    const d = item.set.data;
    writeInstanceDefaults(d, 0);
    d[INST.emissive] = ITEM_GLOW;
    if (it.gold) d[INST.flash] = -1;
    uploadInstances(item.set, 1, 0, 0);
    for (const vm of viewmodels) if (vm) vm.mesh.visible = false;
    item.mesh.visible = true;
    const three = ctx.three;
    const autoClear = three.autoClear;
    three.autoClear = false;
    three.clearDepth();
    three.render(vmScene, vmCamera);
    three.autoClear = autoClear;
    item.mesh.visible = false;
  }

  function disposeProps(): void {
    for (const p of props) {
      p.mesh.removeFromParent();
      p.mesh.geometry.dispose();
    }
    props = [];
  }

  function rebuildProps(): void {
    disposeProps();
    appliedDose = null;
    // M12 (fase 5): o prefixo das sombras das props com `blobShadow` (vazio sem mapa ou sem modelos).
    propShadows =
      map && bindings.length > 0
        ? buildPropShadows(map.props, bindings, { grid: map.grid, blocks: map.blocks })
        : buildPropShadows([], []);
    disposeShadows(shadows);
    shadows = createShadows(shadows.capacity);
    if (!map || bindings.length === 0) return;
    const grid = map.lightGrid;
    const groups = buildPropGroups(map.props, bindings, (x, y, z, out, o) => sampleLightGrid(grid, x, y, z, out, o));
    props = groups.map((group, i) => {
      const set = createInstanceSet(group.count, group.matrices, group.data, false);
      uploadInstances(set, group.count, 0, group.count - 1);
      const vertex = modelVertex[group.model]!;
      const mesh = instancedMesh(
        instancedGeometry(vertex, set.dataBuffer),
        material,
        set.matrixAttribute,
        `props-${i}`,
      );
      root.add(mesh);
      return { group, set, mesh };
    });
    propVisible = new Uint8Array(props.length);
    propCandidate = new Uint8Array(props.length);
    propDistance = new Float32Array(props.length);
    propOrder = new Int32Array(props.length);
  }

  function applyDose(view: PropDoseView): void {
    const k = doseIndex(view);
    for (const p of props) p.mesh.count = p.group.countByDose[k];
    appliedDose = view;
    applyPropShadowDose(propShadows, shadows.data, k);
    shadowPrefixDirty = true;
  }

  /** Sombra do boneco i na posição n do buffer (depois do prefixo das props). */
  function writeShadow(n: number, a: ActorBuffer, i: number, frame: FrameContext, size: number): void {
    const x = a.position[i * 3]!;
    const y = a.position[i * 3 + 1]!;
    const z = a.position[i * 3 + 2]!;
    let ground = y;
    if (frame.world && (a.pose[i]! & ACTOR_POSE.airborne) !== 0)
      ground = floorBelow(frame.world, x, y + 0.05, z, SHADOW_MAX_HEIGHT);
    const height = Number.isNaN(ground) ? SHADOW_MAX_HEIGHT : Math.max(0, y - ground);
    const fade = Math.max(0, 1 - height / SHADOW_MAX_HEIGHT);
    const scale = a.scale[i]! > 0 ? a.scale[i]! : 1;
    writeBlob(
      shadows.data,
      n,
      x,
      Number.isNaN(ground) ? y : ground,
      z,
      size * scale * (1 - 0.3 * (1 - fade)),
      SHADOW_ALPHA * fade,
    );
  }

  /**
   * M12 (fase 5): sombra do item p do buffer de projéteis (o modelo tem `blobShadow` e o item não tem `noShadow`) na
   * posição n: no chão embaixo do centro da pegada (girado pelo yaw do item), no tamanho da pegada, menor e mais clara
   * com a altura. Devolve se escreveu.
   */
  function writeItemShadow(
    n: number,
    pj: ProjectileBuffer,
    p: number,
    binding: ModelBinding,
    frame: FrameContext,
  ): boolean {
    if (pj.noShadow[p] === 1) return false;
    const fp = blobFootprint(binding);
    const yaw = pj.yaw[p]!;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const x = pj.position[p * 3]! + fp.cx * c + fp.cz * s;
    const y = pj.position[p * 3 + 1]!;
    const z = pj.position[p * 3 + 2]! - fp.cx * s + fp.cz * c;
    const ground = frame.world ? floorBelow(frame.world, x, y + 0.05, z, ITEM_SHADOW_MAX_HEIGHT) : y;
    if (Number.isNaN(ground)) return false;
    const fade = Math.max(0, 1 - Math.max(0, y - ground) / ITEM_SHADOW_MAX_HEIGHT);
    if (fade <= 0) return false;
    writeBlob(shadows.data, n, x, ground, z, fp.size * (1 - 0.3 * (1 - fade)), ITEM_SHADOW_ALPHA * fade);
    return true;
  }

  /** Dados da arma na mão: os do dono (skin, luz, clarão, slot que a esconde na 1ª pessoa). */
  function writeActorData(data: Float32Array, d: number, a: ActorBuffer, i: number): void {
    writeInstanceDefaults(data, d);
    data[d + INST.layer] = a.skin[i]!;
    data[d + INST.slot] = a.localSlot[i]!;
    data[d + INST.sky] = Math.max(ACTOR_SKY_FLOOR, a.light[i * 3]!);
    data[d + INST.sun] = a.light[i * 3 + 1]!;
    data[d + INST.emissive] = a.light[i * 3 + 2]!;
    data[d + INST.flash] = a.damageFlash[i]!;
    data[d + INST.team] = a.team[i]!;
    // M12: arma na mão (o corte do boneco colado na câmera vale para ela também; `iPart.w`).
    data[d + 15] = 1;
  }

  /** As malhas instanciadas do passe (o aquecimento liga e desliga todas). */
  function passMeshes(): InstancedMesh[] {
    return [
      figureMesh,
      shadows.shadow.mesh,
      ...props.map((p) => p.mesh),
      ...weapons.flatMap((w) => (w ? [w.mesh] : [])),
      ...viewmodels.flatMap((v) => (v ? (v.loose ? [v.mesh, v.loose.mesh] : [v.mesh]) : [])),
    ];
  }

  function setVisibleAll(visible: boolean | null, saved: boolean[]): void {
    const meshes: InstancedMesh[] = [
      figureMesh,
      shadows.shadow.mesh,
      ...props.map((p) => p.mesh),
      ...weapons.flatMap((w) => (w ? [w.mesh] : [])),
      ...viewmodels.flatMap((v) => (v ? (v.loose ? [v.mesh, v.loose.mesh] : [v.mesh]) : [])),
    ];
    meshes.forEach((mesh, k) => {
      if (visible === null) mesh.visible = saved[k] ?? false;
      else {
        saved[k] = mesh.visible;
        mesh.visible = visible;
      }
    });
  }

  /**
   * Alguma caixa do boneco i (a origem do osso dela ou o centro, neste quadro) ou a arma na mão a menos de `d` da
   * câmera? M13 (Q1a): ou o centro de uma caixa acima da câmera (`NEAR_HIDE_ABOVE_M`) a menos de `over` no plano.
   */
  function nearBoxes(i: number, cx: number, cy: number, cz: number, d: number, over: number): boolean {
    const r = figureInstances.actorRecord[i] ?? -1;
    if (r < 0) return false;
    const m = figureInstances.matrices;
    const d2 = d * d;
    const over2 = over * over;
    const data = figureInstances.data;
    const start = figureInstances.recStart[r]!;
    const end = start + figureInstances.recBoxes[r]!;
    for (let b = start; b < end; b++) {
      const o = b * MAT4;
      const dx = m[o + 12]! - cx;
      const dy = m[o + 13]! - cy;
      const dz = m[o + 14]! - cz;
      if (dx * dx + dy * dy + dz * dz < d2) return true;
      // M13 (Q1a): o centro da caixa também (o mesmo `anchor` do shader): o braço estendido do zumbi em cima do caído
      // tinha a origem do osso longe e a ponta na lente.
      const q = b * INSTANCE_FLOATS;
      const bx = data[q + FIGURE_INST.cx]!;
      const by = data[q + FIGURE_INST.cy]!;
      const bz = data[q + FIGURE_INST.cz]!;
      const ex = m[o]! * bx + m[o + 4]! * by + m[o + 8]! * bz + dx;
      const ey = m[o + 1]! * bx + m[o + 5]! * by + m[o + 9]! * bz + dy;
      const ez = m[o + 2]! * bx + m[o + 6]! * by + m[o + 10]! * bz + dz;
      if (ex * ex + ey * ey + ez * ez < d2) return true;
      if (ey > NEAR_HIDE_ABOVE_M && ex * ex + ez * ez < over2) return true;
    }
    if (figureInstances.recArmed[r] === 1) {
      const w = figureInstances.recWeapon;
      const o = r * MAT4;
      const dx = w[o + 12]! - cx;
      const dy = w[o + 13]! - cy;
      const dz = w[o + 14]! - cz;
      if (dx * dx + dy * dy + dz * dz < d2) return true;
    }
    return false;
  }

  /** M12 (consertos dos prints): os até 2 bonecos colados na câmera desta vista (`uNearHide0/1`), menos o da vista. */
  function nearHide(v: ViewContext, cx: number, cy: number, cz: number): void {
    const h0 = perView.uNearHide0.value;
    const h1 = perView.uNearHide1.value;
    h0.set(0, 0, 0, 0);
    h1.set(0, 0, 0, 0);
    const a = actors;
    if (!a) return;
    const own = v.view.localSlot;
    // M13 (Q1a, revisão): a regra da caixa acima do olho só com a câmera baixa (de pé, `over` 0 a desliga).
    const over = v.view.lowCamera === true ? NEAR_HIDE_OVER_M : 0;
    const reach = over > 0 ? NEAR_HIDE_OVER_M : NEAR_HIDE_M;
    // M13 (Q1a): os 2 mais perto da câmera (no plano), não os 2 primeiros da lista: o caído no meio dos zumbis.
    let d0 = Infinity;
    let d1 = Infinity;
    for (let i = 0; i < a.count; i++) {
      if (a.figure[i] === NO_FIGURE) continue;
      if (own >= 0 && a.localSlot[i] === own) continue;
      const sc = a.scale[i]! > 0 ? a.scale[i]! : 1;
      const x = a.position[i * 3]!;
      const z = a.position[i * 3 + 2]!;
      // Longe da raiz (mais que o boneco inteiro): nem olha as caixas.
      const fx = x - cx;
      const fz = z - cz;
      const f2 = fx * fx + fz * fz;
      const far = (NEAR_HIDE_RADIUS_M + reach) * sc;
      if (f2 > far * far || f2 >= d1) continue;
      if (!nearBoxes(i, cx, cy, cz, (NEAR_HIDE_M + NEAR_HIDE_SLACK_M) * sc, over * sc)) continue;
      const r = NEAR_HIDE_RADIUS_M * sc;
      if (f2 < d0) {
        h1.copy(h0);
        d1 = d0;
        h0.set(x, z, r * r, 0);
        d0 = f2;
      } else {
        h1.set(x, z, r * r, 0);
        d1 = f2;
      }
    }
  }

  const pass: ActorPass & ActorPassFigureStats = {
    programs: 1,

    get lastViewActors() {
      return lastViewActors;
    },
    get lastViewPropGroups() {
      return lastViewPropGroups;
    },
    get lastViewActorDraws() {
      return lastViewActorDraws;
    },
    get figureLod() {
      return figureRig.stats;
    },
    get figureBoxes() {
      return figureInstances.count;
    },
    get figureCount() {
      return figureFrame.stats.figures;
    },
    get figureOverflow() {
      return figureInstances.overflow;
    },

    setModels(models) {
      if (disposed) return;
      modelDocs = models;
      buildModels();
      rebuildProps();
    },

    setMap(next) {
      if (disposed) return;
      map = next;
      rebuildProps();
    },

    setActors(buffer) {
      actors = buffer;
    },

    setProjectiles(buffer) {
      projectiles = buffer;
    },

    setFigures(templates, table) {
      if (disposed) return;
      figureTemplates = templates;
      figureTable = table;
      figureFrame.setFigures(templates, table);
      link.figure = figureInstances;
      link.figureTemplates = templates;
    },

    setFigureLod(nearM, halfRate) {
      if (disposed) return;
      figureNearM = nearM;
      figureHalfRate = halfRate;
      figureRig.setLod(figureNearM, figureHalfRate);
    },

    update(frame) {
      if (disposed) return;
      viewsLastFrame = Math.max(1, viewsThisFrame);
      viewsThisFrame = 0;
      if (!layersResolved && ctx.textures.assets) {
        buildModels();
        rebuildProps();
      }
      if (frame.debug.propDose !== appliedDose) applyDose(frame.debug.propDose);

      const a = actors;
      // Laço por índice (sem iterador): no interpretador do Switch o for-of aloca.
      for (let k = 0; k < weapons.length; k++) {
        const w = weapons[k];
        if (w) w.count = 0;
      }
      slotCounts.fill(0);
      const figureOn = figureFrame.active;
      if (a && a.count > shadows.capacity) {
        disposeShadows(shadows);
        shadows = createShadows(Math.max(a.count, a.capacity));
        buildWeapons();
      }
      // M12 (fase 5): as sombras dos bonecos e dos itens vêm depois do prefixo das props.
      const shadowPrefix = shadows.prefix;
      let shadowCount = shadowPrefix;
      if (a) {
        if (figureOn) figureFrame.update(frame, a, frameIndex++);
        for (let i = 0; figureOn && i < a.count; i++) {
          // Sem gabarito o ator não tem corpo (o `game` sempre preenche `figure`).
          if (a.figure[i] === NO_FIGURE) continue;
          // As caixas já estão nas faixas; aqui só a arma, a sombra e as contas da vista.
          const r = figureInstances.actorRecord[i]!;
          if (r < 0) continue;
          const slot = a.localSlot[i]!;
          if (slot < 4) slotCounts[slot]!++;
          const model = a.weapon[i]!;
          const weapon = model !== NO_MODEL ? (weapons[model] ?? null) : null;
          if (weapon && figureInstances.recArmed[r] === 1 && weapon.count < weapon.set.capacity) {
            const wm = weapon.count * MAT4;
            m4Copy(weapon.set.matrices, wm, figureInstances.recWeapon, r * MAT4);
            // A matriz do rig é a do soquete `hand_r` (m): a malha da arma começa na origem do modelo.
            if (weapon.handR) m4Translate(weapon.set.matrices, -weapon.handR.x, -weapon.handR.y, -weapon.handR.z, wm);
            writeActorData(weapon.set.data, weapon.count * INSTANCE_FLOATS, a, i);
            weapon.count++;
          }
          writeShadow(shadowCount++, a, i, frame, FIGURE_SHADOW_SIZE);
        }
      }
      // M2: projéteis em voo nos conjuntos instanciados das armas (o modelo do projétil é `kind: 'weapon'`); depois
      // deles, as caixinhas e as props da sim (cada modelo no seu conjunto).
      const pj = projectiles;
      for (let i = 0; pj !== null && i < pj.count; i++) {
        const model = pj.model[i]!;
        const weapon = model !== NO_MODEL ? (weapons[model] ?? null) : null;
        if (!weapon || weapon.count >= weapon.set.capacity) continue;
        const wm = weapon.count * MAT4;
        const mat = weapon.set.matrices;
        m4Identity(mat, wm);
        m4Translate(mat, pj.position[i * 3]!, pj.position[i * 3 + 1]!, pj.position[i * 3 + 2]!, wm);
        m4RotateY(mat, pj.yaw[i]!, wm);
        m4RotateX(mat, pj.pitch[i]!, wm);
        m4RotateZ(mat, pj.roll[i]!, wm);
        const d = weapon.count * INSTANCE_FLOATS;
        writeInstanceDefaults(weapon.set.data, d);
        weapon.set.data[d + INST.sky] = pj.light[i * 3]!;
        weapon.set.data[d + INST.sun] = pj.light[i * 3 + 1]!;
        weapon.set.data[d + INST.emissive] = pj.light[i * 3 + 2]!;
        weapon.set.data[d + INST.flash] = pj.flash[i]!;
        weapon.count++;
        // M12 (fase 5): a arma, a caixinha e a granada no chão (ou no ar, até 3 m) com a sombra-blob do modelo.
        const binding = bindings[model];
        if (hasBlobShadow(binding) && shadowCount < shadowPrefix + shadows.capacity + PROJECTILE_SHADOW_CAP) {
          if (writeItemShadow(shadowCount, pj, i, binding, frame)) shadowCount++;
        }
      }
      boboCount = figureOn ? figureFrame.stats.figures : 0;

      // Bonecos: as matrizes num upload só (sem o prefixo dos manequins, salvo no quadro em que ele muda) e os dados só
      // no quadro de evento.
      const fc = figureOn ? figureInstances.count : 0;
      figureMesh.count = fc;
      figureMesh.visible = fc > 0;
      if (fc > 0) {
        const first = figureInstances.prefixDirty ? 0 : figureInstances.prefixEnd;
        uploadRange(figureSet.matrixAttribute, figureSet.matrixRange, MAT4, first, fc - 1);
        uploadRange(
          figureSet.dataBuffer,
          figureSet.dataRange,
          INSTANCE_FLOATS,
          figureInstances.dataFirst,
          figureInstances.dataLast,
        );
      }

      // O prefixo das props só sobe quando muda (mapa, modelos, dose); o resto sobe todo quadro.
      const shadow = shadows.shadow;
      shadow.mesh.count = shadowCount;
      shadow.mesh.visible = shadowCount > 0;
      uploadRange(shadow.buffer, shadow.range, PARTICLE_FLOATS, shadowPrefixDirty ? 0 : shadowPrefix, shadowCount - 1);
      if (shadowCount > 0) shadowPrefixDirty = false;
      for (let k = 0; k < weapons.length; k++) {
        const w = weapons[k];
        if (!w) continue;
        w.mesh.count = w.count;
        w.mesh.visible = w.count > 0;
        uploadInstances(w.set, w.count, 0, w.count - 1);
      }
      link.actors = a;
    },

    beforeView(v: ViewContext) {
      if (disposed) return;
      viewsThisFrame = Math.max(viewsThisFrame, v.index + 1);
      const small = viewsLastFrame >= SMALL_VIEW_COUNT;
      const view = v.view;
      const hide = !view.thirdPerson && view.localSlot >= 0 ? view.localSlot : -1;
      perView.uHideSlot.value = hide;
      lastViewActors = boboCount - (hide >= 0 && hide < 4 ? slotCounts[hide]! : 0);
      // Draws de corpo nesta vista: só a malha "bobos" (#56: de 7 draws para 1).
      lastViewActorDraws = figureMesh.count > 0 ? 1 : 0;
      if (v.index < 4) link.viewmodelMuzzle[v.index * 4 + 3] = 0;

      // Props: frustum da vista + distância (a fog termina no plano distante) + teto de draw calls. O teto corta pela
      // distância à SUPERFÍCIE da esfera do grupo, não ao centro: com a dose do jogo (#52) toda prop colide, e um grupo
      // grande com o centro longe pode ter prop a poucos metros, no quadro.
      const cam = v.camera.position;
      nearHide(v, cam.x, cam.y, cam.z);
      const far = v.camera.far;
      for (let g = 0; g < props.length; g++) {
        const p = props[g]!;
        const grp = p.group;
        const surface = propSurfaceDistance(grp, cam.x, cam.y, cam.z);
        propDistance[g] = surface;
        sphere.center.set(grp.sphereX, grp.sphereY, grp.sphereZ);
        sphere.radius = grp.radius;
        propVisible[g] = p.mesh.count > 0 && surface < far && v.frustum.intersectsSphere(sphere) ? 1 : 0;
      }
      const cap = small ? PROP_DRAWS_PER_VIEW_SMALL : PROP_DRAWS_PER_VIEW;
      propCandidate.set(propVisible);
      lastViewPropGroups = limitGroups(propVisible, propDistance, propOrder, props.length, cap);
      // M12 (fase 5): os discos de prop além do grupo mais perto que o teto cortou somem nesta vista (o grupo cortado
      // está mais longe que ele; sem isso a sombra do pinheiro escondido ficava sozinha no chão).
      let cut = 1e9;
      for (let g = 0; g < props.length; g++) {
        if (propCandidate[g] === 1 && propVisible[g] === 0 && propDistance[g]! < cut) cut = propDistance[g]!;
      }
      shadowUniforms.uBlobMaxDist.value = cut;
      for (let g = 0; g < props.length; g++) props[g]!.mesh.visible = propVisible[g] === 1;
    },

    afterView(v: ViewContext) {
      if (disposed) return;
      drawItem(v);
      const view = v.view;
      const vm = view.viewmodel;
      if (v.debug.hideViewmodel || !vm.visible || view.thirdPerson || vm.model === NO_MODEL) return;
      const set = viewmodels[vm.model];
      if (!set) return;

      // Câmera do viewmodel: mesma pose da vista, FOV próprio, perto (a arma nunca atravessa parede).
      vmCamera.position.copy(v.camera.position);
      vmCamera.quaternion.copy(v.camera.quaternion);
      vmCamera.fov = (vm.fovY * 180) / Math.PI;
      vmCamera.aspect = Math.max(1, v.rect.width) / Math.max(1, v.rect.height);
      vmCamera.near = 0.01;
      vmCamera.far = 10;
      vmCamera.updateProjectionMatrix();
      vmCamera.updateMatrixWorld();

      // Mundo = câmera · T(mão + deslocamentos) · giros · escala · T(−hand_r).
      const e = vmCamera.matrixWorld.elements;
      for (let k = 0; k < 16; k++) vmMatrix[k] = e[k]!;
      const hand = VIEWMODEL_POSE.hand;
      const s = vm.scale > 0 ? vm.scale : 1;
      // A escala encolhe a arma em torno da mão (o canto da tela fica onde está).
      m4Translate(vmMatrix, hand[0] + vm.offsetX, hand[1] + vm.offsetY, hand[2] + vm.offsetZ);
      m4RotateY(vmMatrix, vm.yaw);
      m4RotateX(vmMatrix, vm.pitch);
      m4RotateZ(vmMatrix, vm.roll);
      m4Scale(vmMatrix, s, s, s);
      m4Translate(vmMatrix, -set.handR.x, -set.handR.y, -set.handR.z);
      set.mesh.matrix.fromArray(vmMatrix);
      set.mesh.matrixWorldNeedsUpdate = true;
      if (set.muzzle && v.index < 4) {
        m4TransformPoint(vmMatrix, 0, set.muzzle.x, set.muzzle.y, set.muzzle.z, link.viewmodelMuzzle, v.index * 4);
        link.viewmodelMuzzle[v.index * 4 + 3] = 1;
      }

      const d = set.set.data;
      writeInstanceDefaults(d, 0);
      d[INST.layer] = vm.skin;
      // M12 (fase 1): a luva sólida na cor do jogador, ou o vermelho negativo (a mão lê a skin).
      const glove = vm.glove ?? -1;
      if (glove >= 0) writeRgb01(d, INST.r, glove);
      else d[INST.r] = -1;
      d[INST.sky] = Math.max(ACTOR_SKY_FLOOR, vm.lightSky);
      d[INST.sun] = vm.lightSun;
      d[INST.emissive] = vm.lightEmissive;
      if (vm.gold === true) d[INST.flash] = -1;
      d[INST.slot] = NO_SLOT;
      d[INST.team] = view.team;
      uploadRange(set.set.dataBuffer, set.set.dataRange, INSTANCE_FLOATS, 0, 0);
      for (let k = 0; k < viewmodels.length; k++) {
        const other = viewmodels[k];
        if (!other) continue;
        other.mesh.visible = other === set;
        if (other.loose) other.loose.mesh.visible = false;
      }
      const loose = set.loose;
      const pose = vm.part;
      if (loose && pose?.visible !== false) {
        for (let k = 0; k < 16; k++) partMatrix[k] = vmMatrix[k]!;
        if (pose) {
          const o = loose.part;
          m4Translate(partMatrix, o.x + pose.x, o.y + pose.y, o.z + pose.z);
          m4RotateY(partMatrix, pose.yaw);
          m4RotateX(partMatrix, pose.pitch);
          m4RotateZ(partMatrix, pose.roll);
          m4Scale(partMatrix, pose.scaleX, pose.scaleY, pose.scaleZ);
          m4Translate(partMatrix, -o.x, -o.y, -o.z);
        }
        loose.mesh.matrix.fromArray(partMatrix);
        loose.mesh.matrixWorldNeedsUpdate = true;
        loose.mesh.visible = true;
      }

      const three = ctx.three;
      const autoClear = three.autoClear;
      three.autoClear = false;
      three.clearDepth();
      three.render(vmScene, vmCamera);
      three.autoClear = autoClear;
      set.mesh.visible = false;
      if (loose) loose.mesh.visible = false;
    },

    warmDraw(camera) {
      if (disposed) return () => undefined;
      const meshes = passMeshes();
      const undo = showForWarmDraw(meshes);
      // M12 (fase 5): os gêmeos de 1 instância válida (fragmento de verdade no pixel do aquecimento).
      const twins = camera ? createWarmTwins(meshes, camera, root, 0) : null;
      const three = ctx.three;
      const autoClear = three.autoClear;
      three.autoClear = false;
      three.render(vmScene, warmCamera);
      three.autoClear = autoClear;
      return () => {
        twins?.dispose();
        undo();
      };
    },

    warmup() {
      if (disposed) return;
      const saved: boolean[] = [];
      setVisibleAll(true, saved);
      ctx.three.compile(ctx.scene, warmCamera);
      ctx.three.compile(vmScene, warmCamera);
      setVisibleAll(null, saved);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      // Solta a tabela de jogo e os gabaritos (são da partida; regra 21).
      figureTemplates = null;
      figureTable = null;
      disposeProps();
      disposeModels();
      disposeShadows(shadows);
      figureMesh.removeFromParent();
      figureMesh.geometry.dispose();
      // O quadro também guarda os gabaritos e as faixas do cabelo: solta antes do rig.
      figureFrame.setFigures(null, null);
      figureRig.dispose();
      figureInstances.clear();
      link.figure = null;
      link.figureTemplates = null;
      root.removeFromParent();
      material.dispose();
      shadowMaterial.dispose();
      vmScene.clear();
      if (link.viewmodelCamera === vmCamera) link.viewmodelCamera = null;
      link.actors = null;
    },
  };
  return pass;
}

/**
 * M4 (fase 5b): as `meshes` com espaço para instância ficam visíveis, sem corte por frustum e com 1 instância (os dados
 * zerados desenham um ponto degenerado no pixel do canto); devolve quem desfaz.
 */
function showForWarmDraw(all: readonly InstancedMesh[]): () => void {
  const meshes = all.filter((m) => m.instanceMatrix.count >= 1);
  const saved = meshes.map((m) => [m.visible, m.frustumCulled, m.count] as const);
  for (const m of meshes) {
    m.visible = true;
    m.frustumCulled = false;
    m.count = 1;
  }
  return () => {
    meshes.forEach((m, k) => {
      const s = saved[k]!;
      m.visible = s[0];
      m.frustumCulled = s[1];
      m.count = s[2];
    });
  };
}
