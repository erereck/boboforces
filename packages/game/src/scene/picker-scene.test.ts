import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import {
  createKeyboardMouseProfile,
  createInputMapper,
  createRawInputState,
  type InputMapper,
} from '@boboforces/input';
import { ARSENAL, WEAPON_CODE as C, weaponDef, type SimView, type WeaponDef } from '@boboforces/sim';
import {
  createDrawList,
  createHudModel,
  createOverlayPlace,
  createWeaponPickerModel,
  drawHud,
  DRAW_OP,
  DRAW_FLOATS_PER_COMMAND,
  layoutHudScreen,
  MIN_TEXT,
  parseFontPack,
  PRIMARY_LAYOUT,
  resetDrawList,
  t,
  type DrawList,
  type HudModel,
  type StringKey,
} from '@boboforces/ui';
import { buildTestArena } from '@boboforces/world';
import { describe, expect, it } from 'vitest';
import { weaponLabel } from '../bot-card.ts';
import { createLocalDriver } from '../local-driver.ts';
import { CLASS_WEAPONS, classOf, WEAPON_CLASSES } from '../weapon-classes.ts';
import { createDeathState } from './death.ts';
import { createLoadoutMemory } from './loadout-memory.ts';
import { createPickerScene, feedLinesAbovePicker, type PickerScene } from './picker-scene.ts';
import { weaponCaption } from './training-weapon.ts';
import { fillSheetBars, weaponHint } from './weapon-sheet.ts';

/** M14 (E): o seletor com as fontes e os textos de verdade: toda arma, nas vistas do PC e da TV. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const RUNTIME = JSON.parse(readFileSync(join(ROOT, 'assets-src', 'runtime-assets.json'), 'utf8')) as {
  files: Record<string, string>;
};
const FONTS = parseFontPack(
  JSON.parse(readFileSync(join(ROOT, 'assets-src', RUNTIME.files['fonts/ui-fonts.json']!), 'utf8')),
).fonts;

const nameOf = (id: string): string => t(`weapon.${id}` as StringKey);

function hudWith(def: WeaponDef, fresh: number): HudModel {
  const cls = classOf(def.id)!;
  const p = createWeaponPickerModel();
  p.active = true;
  p.entryNames = WEAPON_CLASSES.map((c) => t(`weapon.class.${c}` as StringKey));
  p.entrySubs = WEAPON_CLASSES.map((c) => nameOf(CLASS_WEAPONS[c][0]!));
  p.entry = WEAPON_CLASSES.indexOf(cls);
  p.weaponNames = CLASS_WEAPONS[cls].map(nameOf);
  p.weaponFresh.fill(fresh);
  p.weapon = CLASS_WEAPONS[cls].indexOf(def.id);
  p.weaponsMax = 4;
  p.name = nameOf(def.id);
  p.label = weaponCaption(weaponLabel(def.id, def.category), def.clipSize, def.reserve);
  p.hint = weaponHint(def.id);
  p.barNames = ['damage', 'rate', 'range', 'control'].map((b) => t(`weapon.bar.${b}` as StringKey));
  fillSheetBars(def, p.bars);
  p.slotNames = [0, 1, 2].map((i) => t(`weapon.slot.${i}` as StringKey));
  p.slotWeapons.splice(0, 3, p.name, nameOf('pistol.pocket'), nameOf('knife.hammer'));
  p.slotCount = 3;
  p.recentTitle = t('death.recent');
  p.recents.splice(0, 3, p.name, nameOf('smg.drum'), nameOf('shotgun'));
  p.recentCount = 3;
  p.recentKey = 'Q';
  p.freshTag = t('weapon.new');
  p.keysHint = t('death.keys.keyboard');
  const m = createHudModel();
  m.dead = true;
  m.respawnS = 3;
  m.primaryNames = p.entryNames;
  m.primaryCategories = p.entrySubs;
  m.primaryShort = p.entrySubs;
  m.primarySelected = p.entry;
  m.picker = p;
  return m;
}

interface Box {
  readonly op: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
const boxes = (l: DrawList): Box[] =>
  Array.from({ length: l.count }, (_, i) => {
    const o = i * DRAW_FLOATS_PER_COMMAND;
    return { op: l.ops[i]!, x: l.geom[o]!, y: l.geom[o + 1]!, w: l.geom[o + 2]!, h: l.geom[o + 3]! };
  });

/** Uma partida e o P1 com as três armas guardadas (o P2 sem nada). */
const recipe = (over: Partial<MatchRecipe> = {}): MatchRecipe => ({
  format: MATCH_RECIPE_FORMAT,
  mode: 'warfare.tdm',
  map: 'test',
  seed: 1,
  match: { timeLimitS: 0, scoreLimit: 0 },
  teams: [{ humans: 2, bots: [] }, { bots: [] }],
  ...over,
});
/** O P1 com as três guardadas; o P2 sem nada. */
function scene(r: MatchRecipe): PickerScene {
  let text: string | null = null;
  const storage = {
    get: () => text,
    set: (_key: string, value: string) => void (text = value),
    remove: () => {},
    keys: () => [],
    getBackup: () => null,
  } as never;
  const memory = createLoadoutMemory(storage);
  for (const code of [C.burstRifle, C.pocketShotgun, C.hammer]) memory.chose(0, code);
  memory.flush();
  return createPickerScene({
    recipe: r,
    weaponNames: ARSENAL.map((w) => w.id),
    weaponLabels: ARSENAL.map((w) => w.category),
    infiniteAmmo: false,
    storage,
    keyOf: () => ({ key: '', glyph: -1 }),
  } as unknown as Parameters<typeof createPickerScene>[0]);
}
const seats = [
  { controller: 0, player: 0, team: 0 },
  { controller: 1, player: 1, team: 0 },
];

describe('M14 (E): as armas guardadas já no 1º nascer (offline)', () => {
  it('as três do P1 por cima do sorteio; o P2 fica com as de sempre', () => {
    const base = [C.rifle, C.smg, C.sniper];
    const out = scene(recipe()).startWeapons(base, seats)!;
    expect(out.primaries).toEqual([C.burstRifle, C.smg, C.sniper]);
    expect([out.secondaries[0], out.melees[0]]).toEqual([C.pocketShotgun, C.hammer]);
    expect([out.secondaries[1], out.melees[1]]).toEqual([undefined, undefined]);
    expect(base[0]).toBe(C.rifle);
  });

  it('só as que a partida deixa; onde a arma se compra, nenhuma', () => {
    const only = recipe({ weapons: { allowed: ['rifle', 'pistol', 'knife.hammer', 'knife'] } });
    const out = scene(only).startWeapons([C.rifle], seats)!;
    expect(out.primaries[0]).toBe(C.rifle);
    expect(out.secondaries[0]).toBeUndefined();
    expect(out.melees[0]).toBe(C.hammer);
    expect(scene(recipe({ mode: 'strike' })).startWeapons([C.rifle], seats)).toBeNull();
  });
});

describe('M14 (E): o seletor fora dos modos dele, e o reset', () => {
  const view = (): SimView =>
    ({ count: 1, team: [0], mapWeapons: null, weaponMask: [0xffffffff] }) as unknown as SimView;

  it('nos dois Royales: sem seletor, sem memória e sem pedido (a partida é a de quem nunca escolheu nada)', () => {
    for (const mode of ['royale.mini', 'royale.grande']) {
      const s = scene(recipe({ mode }));
      const asked: number[] = [];
      s.requestSaved({ requestWeapon: (slot: number) => asked.push(slot) } as unknown as InputMapper, 0, 0);
      expect([s.memory, s.listFor(view(), 0), s.startWeapons([C.rifle], seats), asked], mode).toEqual([
        null,
        -1,
        null,
        [],
      ]);
      expect(s.fill(createHudModel(), view(), 0, 0, 'keyboardMouse', 0), mode).toBe(false);
    }
    expect(scene(recipe()).listFor(view(), 0)).toBe(0);
  });

  it('a partida do Royale de quem tem armas guardadas é a mesma de quem não tem (o hash)', () => {
    const run = (r: MatchRecipe, saved: boolean): number => {
      const s = scene(r);
      const m = createInputMapper({ kind: 'keyboardMouse' }, createKeyboardMouseProfile());
      const driver = createLocalDriver({
        recipe: r,
        map: buildTestArena(),
        humans: 1,
        writeHumanFrame: (_slot, out, seq) => m.writeFrame(out, seq),
        ...((saved && s.startWeapons([C.rifle], seats)) || {}),
      });
      if (saved) s.requestSaved(m, 0, 0);
      for (let i = 0; i < 90; i++) driver.update(1 / 60);
      const hash = driver.sim.stateHash();
      driver.dispose();
      return hash;
    };
    const teams = [{ humans: 1, bots: [] }];
    for (const mode of ['royale.mini', 'royale.grande'])
      expect(run(recipe({ mode, teams }), true), mode).toBe(run(recipe({ mode, teams }), false));
    // No mata-mata a memória muda a partida: o teste vê a diferença.
    const tdm = recipe({ teams: [...teams, { bots: [] }] });
    expect(run(tdm, true)).not.toBe(run(tdm, false));
  });

  it('morto, só o direcional do controle fica com o seletor; trocar de bobo sem morrer o solta', () => {
    const s = scene(recipe());
    const update = (): void =>
      s.update({
        st: createDeathState(),
        hud: createHudModel(),
        m: { yaw: 0, pitch: 0, setAngles: () => {} } as unknown as InputMapper,
        raw: createRawInputState(),
        player: 0,
        kind: 'gamepad',
        pad: 0,
        dt: 1 / 60,
      });
    expect(s.busy(0, 'gamepad')).toBe(false);
    update();
    expect([s.busy(0, 'gamepad'), s.busy(0, 'keyboardMouse'), s.busy(0, 'touch'), s.busy(1, 'gamepad')]).toEqual([
      true,
      false,
      false,
      false,
    ]);
    s.reset(0);
    expect(s.busy(0, 'gamepad')).toBe(false);
  });
});

describe('M14 (E): o seletor com os textos de verdade', { timeout: 60_000 }, () => {
  it('toda arma, no PC, na TV e no sofá: nada sai da vista e nenhum texto passa da plaquinha dele', () => {
    const list = createDrawList(6000);
    for (const [w, h, min] of [
      [640, 360, MIN_TEXT.phone],
      [1280, 720, MIN_TEXT.phone],
      [1280, 720, MIN_TEXT.tv],
      [1920, 1080, MIN_TEXT.tv],
    ] as const) {
      for (const count of [1, 2, 4]) {
        const screen = layoutHudScreen(count, w, h, { minTextPx: count > 2 ? MIN_TEXT.switchSplit : min });
        const r = screen.rects[0]!;
        for (const def of ARSENAL.filter((d) => classOf(d.id) !== null)) {
          for (const fresh of [0, 1]) {
            resetDrawList(list, w, h);
            drawHud(list, FONTS, hudWith(def, fresh), screen.views[0]!);
            const all = boxes(list);
            const at = `${w}×${h} (${min}) ${count} vista(s): ${def.id}`;
            const out = all.filter(
              (b) => b.x < r.x - 1 || b.x + b.w > r.x + r.width + 1 || b.y + b.h > r.y + r.height + 1,
            );
            expect(out, at).toEqual([]);
            const plates = all.filter((b) => b.op !== DRAW_OP.glyph && b.h > min * 1.2 && b.w > min * 2);
            const long = all.filter((g) => {
              if (g.op !== DRAW_OP.glyph) return false;
              const mid = g.y + g.h / 2;
              const own = plates.find((p) => g.x >= p.x - 1 && g.x <= p.x + p.w && mid >= p.y && mid <= p.y + p.h);
              return own !== undefined && g.x + g.w * 0.7 > own.x + own.w;
            });
            expect(long, at).toEqual([]);
          }
        }
      }
    }
  });

  it('as plaquinhas do anel não se encavalam (Fuzis e Corpo a corpo, Pesadas e Explosivos)', () => {
    let rings = 0;
    for (const [w, h, min] of [
      [1280, 720, MIN_TEXT.phone],
      [1280, 720, MIN_TEXT.tv],
      [1366, 768, MIN_TEXT.phone],
      [1920, 1080, MIN_TEXT.phone],
      [1920, 1080, MIN_TEXT.tv],
      [2560, 1080, MIN_TEXT.phone],
    ] as const) {
      for (const count of [1, 2]) {
        for (const cls of WEAPON_CLASSES) {
          const m = hudWith(
            ARSENAL.find((d) => d.id === CLASS_WEAPONS[cls][0])!,
            0,
          );
          // A linha curta de cada classe com a arma de nome mais comprido.
          m.primaryShort = WEAPON_CLASSES.map(
            (c) => CLASS_WEAPONS[c].map(nameOf).sort((p, q) => q.length - p.length)[0]!,
          );
          drawHud(createDrawList(6000), FONTS, m, layoutHudScreen(count, w, h, { minTextPx: min }).views[0]!);
          if (m.primaryHit.layout !== PRIMARY_LAYOUT.ring) continue;
          rings++;
          const r = Array.from({ length: 8 }, (_, i) => [...m.primaryHit.rects.slice(i * 4, i * 4 + 4)]);
          r.forEach(([x, y, bw, bh], i) =>
            r.slice(i + 1).forEach(([qx, qy, qw, qh], j) => {
              const apart = Math.max(qx! - x! - bw!, x! - qx! - qw!, qy! - y! - bh!, y! - qy! - qh!);
              const at = `${w}×${h} (${min}) ${count} vista(s): ${WEAPON_CLASSES[i]} e ${WEAPON_CLASSES[i + 1 + j]}`;
              expect(apart, at).toBeGreaterThanOrEqual(1);
            }),
          );
        }
      }
    }
    expect(rings).toBeGreaterThanOrEqual(8 * 6);
  });

  it('o feed de abates só usa as linhas acima da coluna da direita', () => {
    const place = createOverlayPlace();
    const m = hudWith(weaponDef(0)!, 0);
    const rects = [{ x: 0, y: 0, width: 640, height: 360 }];
    Object.assign(place, { feedX: 620, feedTop: 60, feedAlign: 1, feedLines: 5, feedScale: 1 });
    // Sem colunas (empilhado, ou vivo), o feed inteiro.
    m.picker!.hit.sideTop = 0;
    expect(feedLinesAbovePicker(place, rects, [{ model: m }], FONTS, 13)).toBe(5);
    m.picker!.hit.sideTop = 110;
    const some = feedLinesAbovePicker(place, rects, [{ model: m }], FONTS, 13);
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThan(5);
    m.picker!.hit.sideTop = 62;
    expect(feedLinesAbovePicker(place, rects, [{ model: m }], FONTS, 13)).toBe(0);
    // O feed de outra vista não muda.
    expect(feedLinesAbovePicker(place, [{ x: 0, y: 100, width: 640, height: 260 }], [{ model: m }], FONTS, 13)).toBe(5);
    m.picker!.active = false;
    expect(feedLinesAbovePicker(place, rects, [{ model: m }], FONTS, 13)).toBe(5);
  });
});
