import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODEL_FORMAT, type ModelDocument } from '@boboforces/format';
import { createRawInputState, type MenuAction, type MenuInput } from '@boboforces/input';
import { createProjectileBuffer } from '@boboforces/render/data';
import { ARSENAL as SIM_ARSENAL, WEAPON_CODE as C } from '@boboforces/sim';
import { createDrawList, MIN_TEXT, MIN_TOUCH_TARGET, parseFontPack, t, uiScale, type StringKey } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import { ARSENAL_SCENE, arsenalCameraPose, createArsenal, modelFrame, type Arsenal } from './arsenal.ts';
import { weaponLabel } from './bot-card.ts';
import type { UiFrame } from './menu.ts';
import { createLoadoutMemory, type LoadoutMemory } from './scene/loadout-memory.ts';
import { weaponSheets } from './scene/training-weapon.ts';
import { nameGap } from './test-layout.ts';

/** M14 (E): o Arsenal: as 30 armas, o enquadramento do modelo e a tela em todo tamanho. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const FONTS = parseFontPack(
  JSON.parse(readFileSync(join(ROOT, 'assets-src', RUNTIME.files['fonts/ui-fonts.json']!), 'utf8')),
).fonts;

/** Uma arma sintética: 32 texels (1 m) de cano para −Z, 8 de altura, a mão atrás do meio. */
const gun: ModelDocument = {
  format: MODEL_FORMAT,
  id: 'teste',
  kind: 'weapon',
  flags: 0,
  parts: [
    {
      name: 'body',
      parent: -1,
      pivot: [0, 0, 0],
      boxes: [{ origin: [-1, -2, -24], size: [2, 8, 32], uv: [0, 0], layer: 'x', inflate: 0, mirror: false }],
      meshes: [],
    },
  ],
  sockets: [],
  colliders: [],
  light: null,
  debrisColor: 0,
  blocksNav: false,
} as unknown as ModelDocument;

function storage(text: string | null = null) {
  return { get: () => text, set: () => {}, remove: () => {}, keys: () => [], getBackup: () => null } as never;
}

const NAMES: string[] = [];
const LABELS: string[] = [];
for (const w of SIM_ARSENAL) {
  NAMES[w.code] = t(`weapon.${w.id}` as StringKey);
  LABELS[w.code] = weaponLabel(w.id, w.category);
}

function setup(over: { weapon?: number; reduced?: boolean; memory?: LoadoutMemory } = {}): Arsenal {
  return createArsenal({
    weapons: weaponSheets(NAMES, LABELS),
    modelOf: () => 0,
    models: [gun],
    noModel: 255,
    memory: over.memory ?? createLoadoutMemory(storage()),
    reduced: () => over.reduced === true,
    ...(over.weapon !== undefined ? { weapon: over.weapon } : {}),
  });
}

function input(...on: MenuAction[]): MenuInput {
  return { pressed: (a: MenuAction) => on.includes(a), lastDevice: null, lastGamepad: -1 } as unknown as MenuInput;
}
const TARGETS = [
  { name: 'web 1280×720', w: 1280, h: 720, minTextPx: MIN_TEXT.phone, minTarget: 0, user: 1 },
  { name: 'web 640×360', w: 640, h: 360, minTextPx: MIN_TEXT.phone, minTarget: 0, user: 1 },
  { name: 'interface ×1,3', w: 1280, h: 720, minTextPx: MIN_TEXT.phone, minTarget: 0, user: 1.3 },
  { name: 'celular 667×375', w: 1334, h: 750, minTextPx: MIN_TEXT.phone * 2, minTarget: MIN_TOUCH_TARGET * 2, user: 1 },
  { name: 'celular 844×390', w: 1688, h: 780, minTextPx: MIN_TEXT.phone * 2, minTarget: MIN_TOUCH_TARGET * 2, user: 1 },
  { name: 'Switch', w: 1280, h: 720, minTextPx: MIN_TEXT.tv, minTarget: 0, user: 1 },
] as const;
const frameOf = (tg: (typeof TARGETS)[number]): UiFrame => ({
  width: tg.w,
  height: tg.h,
  scale: uiScale(tg.w, tg.h, tg.user),
  userScale: tg.user,
  options: { fonts: FONTS, minTextPx: tg.minTextPx, minTarget: tg.minTarget },
  revision: 1,
});

describe('M14 (E): o Arsenal', () => {
  it('o quadro do modelo: o centro, o raio do giro e a altura; a câmera põe a arma no espaço livre', () => {
    const f = modelFrame(gun);
    expect([f.cx, f.cy, f.cz]).toEqual([0, 2 / 32, -8 / 32]);
    expect(f.halfHeight).toBeCloseTo(4 / 32, 6);
    expect(f.radius).toBeCloseTo(Math.hypot(1, 16) / 32, 6);
    const A = ARSENAL_SCENE;
    const cam = { name: '', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fovYDeg: 0 };
    for (const [aspect, cx, cy, w, h] of [
      [16 / 9, 0.76, 0.6, 0.38, 0.45],
      [844 / 390, 0.72, 0.62, 0.4, 0.4],
      [4 / 3, 0.8, 0.5, 0.3, 0.6],
    ] as const) {
      arsenalCameraPose(f, aspect, cx, cy, w, h, cam);
      const tan = Math.tan((A.fovYDeg / 2) * (Math.PI / 180));
      const d = cam.z - A.z;
      // O centro da arma projeta no centro pedido, e ela (de lado) cabe no espaço.
      expect(0.5 + (A.x - cam.x) / (2 * tan * aspect * d)).toBeCloseTo(cx, 5);
      expect(0.5 - (A.y - cam.y) / (2 * tan * d)).toBeCloseTo(cy, 5);
      expect((2 * f.radius) / (2 * tan * aspect * d)).toBeLessThanOrEqual(w);
      // Na altura, até com a face da frente virada para cá.
      expect((2 * f.halfHeight) / (2 * tan * (d - f.radius))).toBeLessThanOrEqual(h);
    }
  });

  it('o foco leva a arma ao palco; confirmar leva ao Testar; a → dela também', () => {
    const a = setup();
    const ui = frameOf(TARGETS[0]);
    const raw = createRawInputState();
    const go = (...on: MenuAction[]): string => a.frame(1 / 60, input(...on), raw, ui);
    go();
    expect(a.weapon).toBe(C.rifle);
    go('down');
    expect(a.weapon).toBe(C.burstRifle);
    go('right');
    expect([a.focus, a.weapon]).toEqual(['test', C.burstRifle]);
    // De volta, cai na arma à mostra (não na última da lista).
    go('up');
    expect([a.focus, a.weapon]).toEqual([`weapon:${C.burstRifle}`, C.burstRifle]);
    go('left');
    go('down');
    expect([a.focus, a.weapon]).toEqual(['class:smgs', C.smg]);
    go('confirm');
    expect(a.focus).toBe(`weapon:${C.smg}`);
    go('confirm');
    expect(a.focus).toBe('test');
    expect(go('confirm')).toBe('test');
    expect(go('back')).toBe('quit');
  });

  it('NOVA é só a do M14 que o P1 ainda não usou, e o título conta as usadas', () => {
    const memory = createLoadoutMemory(storage());
    memory.used(0, C.burstRifle);
    const a = setup({ memory });
    a.frame(1 / 60, input(), createRawInputState(), frameOf(TARGETS[0]));
    const l = a.layout!;
    const value = (code: number): unknown => l.focusable.find((n) => n.id === `weapon:${code}`)?.value;
    expect(value(C.rifle)).toEqual({ literal: '' });
    expect(value(C.burstRifle)).toEqual({ literal: '' });
    expect(value(C.heavyRifle)).toEqual({ literal: 'NOVA' });
    expect([...l.texts.values()].map((x) => x.text)).toContain('1 de 16 armas novas já usadas');
  });

  it('confirmada com o mouse, passar por cima de outra a caminho do Testar não a troca', () => {
    const a = setup();
    const ui = frameOf(TARGETS[0]);
    const raw = createRawInputState();
    const at = (id: string): { x: number; y: number } => {
      const r = a.layout!.rects.get(a.layout!.byId.get(id)!)!;
      return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    };
    const move = (id: string, down: boolean): void => {
      const p = at(id);
      raw.pointerX = p.x;
      raw.pointerY = p.y;
      raw.pointerInside = true;
      raw.mouseButtons = down ? 1 : 0;
      a.frame(1 / 60, input(), raw, ui);
      a.draw(list, ui);
    };
    const list = createDrawList(4000);
    a.frame(1 / 60, input(), raw, ui);
    a.draw(list, ui);
    move(`weapon:${C.rifle}`, false);
    move(`weapon:${C.burstRifle}`, false);
    move(`weapon:${C.burstRifle}`, true);
    move(`weapon:${C.burstRifle}`, false);
    expect([a.focus, a.weapon]).toEqual(['test', C.burstRifle]);
    move(`weapon:${C.ricochetRifle}`, false);
    move('test', false);
    expect(a.weapon).toBe(C.burstRifle);
  });

  it('abre na arma do Testar; gira sozinha, menos com "Reduzir efeitos"; as 30 entram no buffer', () => {
    const a = setup({ weapon: C.hammer });
    expect(a.weapon).toBe(C.hammer);
    const ui = frameOf(TARGETS[0]);
    const raw = createRawInputState();
    const buf = createProjectileBuffer(4);
    const yawAfter = (x: Arsenal): number => {
      for (let i = 0; i < 30; i++) x.frame(1 / 60, input(), raw, ui);
      expect(x.place(buf)).toBe(1);
      return buf.yaw[0]!;
    };
    expect(yawAfter(a)).not.toBeCloseTo(ARSENAL_SCENE.startYaw, 2);
    expect(yawAfter(setup({ reduced: true }))).toBeCloseTo(ARSENAL_SCENE.startYaw, 5);
    for (const w of SIM_ARSENAL.filter((d) => !d.id.startsWith('paint'))) {
      const s = setup({ weapon: w.code });
      s.act(`weapon:${w.code}`);
      expect(s.weapon, w.id).toBe(w.code);
      expect(s.place(buf)).toBe(1);
    }
  });

  it('cabe em toda tela: o nome não chega no "Nova", a ficha inteira e o palco livre', () => {
    const raw = createRawInputState();
    for (const tg of TARGETS) {
      const ui = frameOf(tg);
      for (const code of [
        C.rifle,
        C.smg,
        C.shotgun,
        C.chargeSniper,
        C.minigun,
        C.grenadeLauncher,
        C.revolver,
        C.hammer,
      ]) {
        const a = setup({ weapon: code });
        a.frame(1 / 60, input(), raw, ui);
        a.draw(createDrawList(4000), ui);
        const l = a.layout!;
        const rect = (id: string) => l.rects.get(l.byId.get(id)!)!;
        for (const node of l.order) {
          if (node.kind !== 'button') continue;
          const r = l.rects.get(node)!;
          const at = `${tg.name}: ${node.id}`;
          expect(nameGap(l, node), at).toBeGreaterThan(l.values.has(node) ? 6 * l.scale : 0);
          expect(r.h, at).toBeGreaterThanOrEqual(tg.minTarget);
        }
        const card = rect('stage-card');
        for (const [node, text] of l.texts) {
          const r = l.rects.get(node);
          if (r === undefined || node.kind !== 'text' || r.x < card.x || r.y > card.y + card.h) continue;
          expect(r.x + text.width, `${tg.name} ficha "${text.text}"`).toBeLessThanOrEqual(card.x + card.w);
        }
        const list = rect('weapons');
        const foot = rect('buttons');
        expect(card.x, tg.name).toBeGreaterThanOrEqual(list.x + list.w);
        expect(foot.y - (card.y + card.h), `${tg.name} palco`).toBeGreaterThan(l.content.h * 0.2);
      }
    }
  });
});
