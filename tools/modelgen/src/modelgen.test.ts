import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  contentIdsOfKind,
  decodeModelPack,
  MODEL_FLAG,
  modelTriangleCount,
  parseLayerManifest,
  propNavCells,
  REQUIRED_WEAPON_SOCKETS,
  WEAPON_SOCKETS,
  type ModelDocument,
} from '@boboforces/format';
import { describe, expect, it } from 'vitest';
import { createMapKitLayers, MAP_KIT_RECIPES } from '../../../assets-src/models/map-kit.ts';
import { createM14Layers, M14_PROJECTILE_RECIPES, M14_WEAPON_RECIPES } from '../../../assets-src/models/weapons-m14.ts';
import {
  buildModelOutputs,
  buildModels,
  MODEL_LAYER_BUDGET,
  modelBoxCount,
  validateModels,
  WEAPON_BOX_RANGE,
} from './generate.ts';
import { MODELGEN_OUTPUTS, MODELS_OUT_DIR, ROOT } from './paths.ts';

const build = buildModels();
const byId = new Map<string, ModelDocument>(build.pack.models.map((m) => [m.id, m]));

describe('modelgen', () => {
  it('saídas cadastradas no runtime-assets.json', () => {
    const table = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
      files: Record<string, string>;
    };
    const sources = new Set(Object.values(table.files));
    for (const file of Object.values(MODELGEN_OUTPUTS))
      expect(sources.has(`models/generated/${file}`), file).toBe(true);
    // M12 (§23.9): o jogo gera os mips no loading; o `.mips.png` saiu da pasta e da tabela.
    expect(existsSync(join(MODELS_OUT_DIR, 'modelos64-modelos.mips.png'))).toBe(false);
    expect([...sources].filter((s) => s.endsWith('.mips.png'))).toEqual([]);
  });

  it('todo model:* do registro de conteúdo tem modelo, e o pacote passa na validação', () => {
    expect([...byId.keys()]).toEqual(contentIdsOfKind('model'));
    expect(validateModels(build)).toEqual([]);
  });

  it('é determinístico e os arquivos gravados estão em dia (rode npm run modelgen)', () => {
    const a = buildModelOutputs().files;
    const b = buildModelOutputs().files;
    for (const [name, bytes] of a) {
      expect(Buffer.compare(bytes, b.get(name)!), name).toBe(0);
      const path = join(MODELS_OUT_DIR, name);
      expect(existsSync(path), name).toBe(true);
      expect(Buffer.compare(readFileSync(path), bytes), `${name} desatualizado`).toBe(0);
    }
  });

  it('o .bfmodel gravado volta igual e o manifesto de camadas lê', () => {
    const pack = decodeModelPack(readFileSync(join(MODELS_OUT_DIR, MODELGEN_OUTPUTS.pack)));
    expect(pack).toEqual(build.pack);
    const manifest = parseLayerManifest(
      JSON.parse(readFileSync(join(MODELS_OUT_DIR, MODELGEN_OUTPUTS.layersJson), 'utf8')),
    );
    const names = new Set(manifest.layers.map((l) => l.name));
    for (const m of pack.models) {
      for (const p of m.parts) {
        for (const b of p.boxes) expect(names.has(b.layer), b.layer).toBe(true);
        for (const s of p.meshes) expect(names.has(s.layer), s.layer).toBe(true);
      }
    }
    expect(manifest.layers.find((l) => l.name === 'mdl_glow')?.kind).toBe('emissive');
  });

  it('armas: soquetes obrigatórios, só nomes de arma, 6 a 20 caixas e peças para animar', () => {
    for (const id of ['pistol', 'rifle', 'sniper']) {
      const m = byId.get(id)!;
      const names = m.sockets.map((s) => s.name);
      for (const s of REQUIRED_WEAPON_SOCKETS) expect(names, id).toContain(s);
      expect(names.every((n) => (WEAPON_SOCKETS as readonly string[]).includes(n))).toBe(true);
      expect(names).toContain('mag');
      const boxes = m.parts.reduce((n, p) => n + p.boxes.length, 0);
      expect(boxes).toBeGreaterThanOrEqual(WEAPON_BOX_RANGE.min);
      expect(boxes).toBeLessThanOrEqual(WEAPON_BOX_RANGE.max);
      expect(m.parts.map((p) => p.name)).toEqual(expect.arrayContaining(['body', 'mag', 'bolt']));
      // O cano aponta para −Z: o muzzle é o ponto mais à frente.
      const muzzle = m.sockets.find((s) => s.name === 'muzzle')!;
      expect(muzzle.direction).toEqual([0, 0, -1]);
      for (const p of m.parts)
        for (const b of p.boxes) expect(b.origin[2] + p.pivot[2]).toBeGreaterThanOrEqual(muzzle.position[2]);
    }
  });

  it('props: colisor apoiado no chão, pegada em múltiplos de 0,5 m e regras de navegação', () => {
    for (const m of build.pack.models.filter((d) => d.kind === 'prop')) {
      expect(m.colliders.length, m.id).toBeGreaterThan(0);
      expect(Math.min(...m.colliders.map((c) => c.min[1])), m.id).toBe(0);
      for (const c of m.colliders) {
        expect((c.max[0] - c.min[0]) % 16, `${m.id} largura`).toBe(0);
        expect((c.max[2] - c.min[2]) % 16, `${m.id} profundidade`).toBe(0);
      }
      const cells = propNavCells(m, { x: 0, y: 0, z: 0, yaw: 0, scale: 16 });
      if (m.blocksNav) expect(cells.length, m.id).toBeGreaterThan(0);
      else
        expect(Math.max(...m.colliders.map((c) => c.max[1])), `${m.id} sem nav precisa ser degrau`).toBeLessThanOrEqual(
          16,
        );
    }
    expect(byId.get('floodlight')!.light?.level).toBe(14);
    expect(byId.get('floodlight')!.flags & MODEL_FLAG.emissive).not.toBe(0);
    expect(byId.get('tree')!.flags & MODEL_FLAG.swaysInWind).not.toBe(0);
  });

  it('malhas: o sentido dos triângulos bate com a normal gravada (anti-horário visto de fora)', () => {
    for (const m of build.pack.models) {
      for (const part of m.parts) {
        for (const mesh of part.meshes) {
          const p = mesh.positions;
          for (let t = 0; t < mesh.indices.length; t += 3) {
            const [a, b, c] = [mesh.indices[t]!, mesh.indices[t + 1]!, mesh.indices[t + 2]!];
            const e1 = [p[b * 3]! - p[a * 3]!, p[b * 3 + 1]! - p[a * 3 + 1]!, p[b * 3 + 2]! - p[a * 3 + 2]!];
            const e2 = [p[c * 3]! - p[a * 3]!, p[c * 3 + 1]! - p[a * 3 + 1]!, p[c * 3 + 2]! - p[a * 3 + 2]!];
            const n = [
              e1[1]! * e2[2]! - e1[2]! * e2[1]!,
              e1[2]! * e2[0]! - e1[0]! * e2[2]!,
              e1[0]! * e2[1]! - e1[1]! * e2[0]!,
            ];
            const area = Math.hypot(n[0]!, n[1]!, n[2]!);
            if (area < 1) continue; // triângulo degenerado pelo arredondamento ao texel (ponta de cone)
            const dot =
              n[0]! * mesh.normals[a * 3]! + n[1]! * mesh.normals[a * 3 + 1]! + n[2]! * mesh.normals[a * 3 + 2]!;
            expect(dot, `${m.id} triângulo ${t / 3}`).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('ordem publicada das camadas de modelo: as de antes não mudam de índice (camada nova só no fim)', () => {
    const published = `
      mdl_pistol mdl_rifle mdl_sniper mdl_barrel mdl_water_tank mdl_jeep mdl_floodlight mdl_glow mdl_pipe mdl_column
      mdl_tarp mdl_generator mdl_tree mdl_sandbags mdl_crate_large mdl_smg mdl_shotgun mdl_rocket mdl_knife
      mdl_grenade mdl_lmg mdl_rocket_shell mdl_ammo_box mdl_zombie_misc mdl_zombie_door mdl_mystery_box
      mdl_perk_chonky mdl_perk_speedy mdl_perk_buddy mdl_desmontador mdl_big_brrt mdl_map_kit_1 mdl_map_kit_2
      mdl_dmr mdl_revolver mdl_auto_shotgun mdl_crossbow mdl_grenade_launcher mdl_m10_projectiles
      mdl_m14_1 mdl_m14_2 mdl_m14_3 mdl_m14_4 mdl_m14_5 mdl_m14_6 mdl_m14_7 mdl_m14_8
    `
      .trim()
      .split(/\s+/);
    expect(build.layers.slice(0, published.length).map((l) => l.name)).toEqual(published);
    expect(build.layers.length).toBeLessThanOrEqual(MODEL_LAYER_BUDGET);
  });

  it('M10: as 8 props do kit dos mapas dividem 2 camadas e seguem as regras de cobertura', () => {
    const kit = MAP_KIT_RECIPES.map((r) => r(createMapKitLayers()).doc.id);
    expect(kit.sort()).toEqual(
      [
        'bollard',
        'silo',
        'tractor',
        'hay-roll',
        'inflatable-can',
        'inflatable-cube',
        'inflatable-wedge',
        'inflatable-wall',
      ].sort(),
    );
    const layers = new Set(kit.flatMap((id) => byId.get(id)!.parts.flatMap((p) => p.meshes.map((s) => s.layer))));
    expect([...layers].sort()).toEqual(['mdl_map_kit_1', 'mdl_map_kit_2']);
    const top = (id: string): number => Math.max(...byId.get(id)!.colliders.map((c) => c.max[1])) / 32;
    // Cobertura alta (≥ 1,75 m) para bala e visão; a baixa (1 m) só tapa a visão em parte.
    for (const id of ['inflatable-can', 'inflatable-wall', 'silo']) {
      expect(top(id), id).toBeGreaterThanOrEqual(2);
      expect(byId.get(id)!.flags & MODEL_FLAG.partialSight, id).toBe(0);
    }
    for (const id of ['inflatable-cube', 'inflatable-wedge', 'hay-roll', 'tractor']) {
      expect(byId.get(id)!.flags & MODEL_FLAG.partialSight, id).not.toBe(0);
    }
    expect(top('inflatable-cube')).toBe(1);
    // Colisão em degraus onde uma caixa só faria parede invisível (as encostas da cunha, as rodas e o assento do trator).
    expect(byId.get('inflatable-wedge')!.colliders.length).toBe(2);
    expect(byId.get('tractor')!.colliders.length).toBe(6);
    // O cabeço do cais é um degrau (sem navegação), como o cano.
    expect(byId.get('bollard')!.blocksNav).toBe(false);
  });

  it('M10 (fases 6 e 7): as 5 armas novas (id do modelo = id da arma) e os 2 projéteis, camadas só no fim', () => {
    const weapons = ['rifle.dmr', 'pistol.revolver', 'shotgun.auto', 'sniper.crossbow', 'rocket.grenade-launcher'];
    for (const id of weapons) {
      const m = byId.get(id);
      expect(m?.kind, id).toBe('weapon');
      // Uma camada por arma, como as do M2.
      const layers = new Set(m!.parts.flatMap((p) => p.boxes.map((b) => b.layer)));
      expect(layers.size, id).toBe(1);
    }
    // O virote e a granada do lança-granadas dividem uma camada (o orçamento do `modelos64`).
    const shared = new Set(
      ['crossbow-bolt', 'grenade-launcher-shell'].flatMap((id) =>
        byId.get(id)!.parts.flatMap((p) => p.boxes.map((b) => b.layer)),
      ),
    );
    expect([...shared]).toEqual(['mdl_m10_projectiles']);
  });

  it('M14: as 16 armas do arsenal novo e os 3 projéteis: soquetes, peças, caixas, triângulos e 8 camadas', () => {
    const layers = createM14Layers();
    const weapons = M14_WEAPON_RECIPES.map((r) => r(layers).doc);
    expect(weapons.map((m) => m.id)).toEqual([
      'rifle.burst',
      'rifle.heavy',
      'rifle.ricochet',
      'smg.rapid',
      'smg.drum',
      'smg.beam',
      'pistol.auto',
      'pistol.pocket',
      'shotgun.double',
      'shotgun.air',
      'sniper.charge',
      'lmg.minigun',
      'rocket.mini',
      'rocket.sticky',
      'knife.hammer',
      'knife.boomerang',
    ]);
    const projectiles = M14_PROJECTILE_RECIPES.map((r) => r(layers).doc);
    expect(projectiles.map((m) => m.id)).toEqual(['bottle-rocket', 'gumdrop', 'boomerang']);
    const used = new Set<string>();
    for (const m of [...weapons, ...projectiles]) {
      for (const p of m.parts) for (const b of [...p.boxes, ...p.meshes]) used.add(b.layer);
      expect(modelTriangleCount(m), m.id).toBeLessThanOrEqual(600);
    }
    // As lâmpadas usam a camada emissiva das props; as 8 novas deixam folga até o teto do `modelos64`.
    expect([...used].sort()).toEqual(['mdl_glow', ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `mdl_m14_${n}`)]);
    expect(build.layers.length).toBeLessThanOrEqual(50);
    for (const m of weapons) {
      expect(m.kind, m.id).toBe('weapon');
      expect(modelBoxCount(m), m.id).toBeGreaterThanOrEqual(WEAPON_BOX_RANGE.min);
      expect(modelBoxCount(m), m.id).toBeLessThanOrEqual(WEAPON_BOX_RANGE.max);
      const names = m.sockets.map((s) => s.name);
      const melee = m.id.startsWith('knife.');
      expect(names, m.id).toEqual(expect.arrayContaining([...REQUIRED_WEAPON_SOCKETS, 'sight', 'hand_l']));
      if (!melee) {
        expect(names, m.id).toContain('mag');
        expect(
          m.parts.map((p) => p.name),
          m.id,
        ).toEqual(expect.arrayContaining(['body', 'mag', 'bolt']));
      }
      const muzzle = m.sockets.find((s) => s.name === 'muzzle')!;
      expect(muzzle.direction, m.id).toEqual([0, 0, -1]);
      // A mira do ADS no eixo da arma, acima do cano (ou, no corpo a corpo, da mão).
      const sight = m.sockets.find((s) => s.name === 'sight')!;
      expect(sight.position[0], m.id).toBe(0);
      expect(m.parts[sight.part]!.pivot[1] + sight.position[1], m.id).toBeGreaterThan(muzzle.position[1]);
    }
  });

  it('M14: a tampa da chaleira tem 2 texels de folga até o tubo da luneta (ela sobe até 1,6 fervendo)', () => {
    const kettle = byId.get('sniper.charge')!;
    const part = (name: string): ModelDocument['parts'][number] => kettle.parts.find((p) => p.name === name)!;
    const lid = part('bolt');
    const top = Math.max(...lid.boxes.map((b) => lid.pivot[1] + b.origin[1] + b.size[1]));
    const scope = part('scope');
    // Só o que passa em cima da tampa: os pés e as lentes ficam na frente e atrás dela.
    const [z0, z1] = [lid.pivot[2] - 2.5, lid.pivot[2] + 2.5];
    const over = scope.boxes.filter((b) => {
      const z = scope.pivot[2] + b.origin[2];
      return z < z1 && z + b.size[2] > z0;
    });
    expect(over).toHaveLength(1);
    expect(scope.pivot[1] + over[0]!.origin[1] - top).toBe(2);
  });

  it('modelo pronto com ID não registrado fica fora do pacote', () => {
    for (const m of build.pending) expect(byId.has(m.doc.id)).toBe(false);
  });
});
