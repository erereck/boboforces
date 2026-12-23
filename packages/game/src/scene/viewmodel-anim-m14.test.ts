import { createViewmodelDesc, VIEWMODEL_LOOSE_PART, type ViewmodelDesc } from '@boboforces/render/data';
import { WEAPONS_M14 } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import {
  ANIM_M14,
  animM14,
  boomerangSpin,
  createAnimM14,
  createAnimM14Sample,
  gumdropFlash,
  resetAnimM14,
  type AnimM14,
  type AnimM14Sample,
} from './viewmodel-anim-m14.ts';

const code = (id: string): number => WEAPONS_M14.find((w) => w.id === id)!.code;

/** Roda `seconds` a `hz` quadros, com um tiro a cada `every` s (0 = só no primeiro quadro), e devolve cada quadro. */
function play(
  id: string,
  seconds: number,
  set: Partial<AnimM14Sample> = {},
  every = Infinity,
  hz = 60,
): { a: AnimM14; frames: ViewmodelDesc[] } {
  const a = createAnimM14();
  const s = { ...createAnimM14Sample(), code: code(id), dt: 1 / hz, ...set };
  const frames: ViewmodelDesc[] = [];
  let next = 0;
  for (let k = 0; k < seconds * hz; k++) {
    s.shot = k / hz >= next;
    if (s.shot) next += every;
    const vm = createViewmodelDesc();
    animM14(a, s, vm);
    frames.push({ ...vm, part: { ...vm.part! } });
  }
  return { a, frames };
}
/** Quanto a arma inteira se mexeu no pior quadro (m + rad). */
const moved = (v: ViewmodelDesc): number =>
  Math.abs(v.offsetX) + Math.abs(v.offsetY) + Math.abs(v.offsetZ) + Math.abs(v.pitch) + Math.abs(v.roll);
const peak = (f: readonly ViewmodelDesc[], of: (v: ViewmodelDesc) => number): number => Math.max(...f.map(of));

describe('as armas do M14 se mexem na mão (frente V)', () => {
  it('a peça solta de cada arma existe no arsenal, e o que não é do M14 não muda nada', () => {
    const ids = new Set(WEAPONS_M14.map((w) => w.id));
    for (const id of Object.keys(VIEWMODEL_LOOSE_PART)) expect(ids.has(id), id).toBe(true);
    const vm = createViewmodelDesc();
    const a = createAnimM14();
    const s = { ...createAnimM14Sample(), dt: 1 / 60, code: 1, shot: true };
    animM14(a, s, vm);
    const { part, ...rest } = vm;
    const { part: _none, ...still } = createViewmodelDesc();
    expect(rest).toEqual(still);
    expect(part).toMatchObject({ visible: true, x: 0, y: 0, z: 0, pitch: 0, roll: 0, scaleX: 1, scaleZ: 1 });
  });

  it('parada, sem tiro nem carga, nenhuma arma se mexe', () => {
    for (const w of WEAPONS_M14) {
      const a = createAnimM14();
      const s = { ...createAnimM14Sample(), code: w.code, dt: 1 / 60 };
      const vm = createViewmodelDesc();
      for (let k = 0; k < 90; k++) animM14(a, s, vm);
      expect(moved(vm), w.id).toBe(0);
      const { visible, x, y, z, pitch, yaw, roll, scaleX, scaleY, scaleZ } = vm.part!;
      expect(visible, w.id).toBe(true);
      expect(Math.hypot(x, y, z, pitch, yaw, roll), w.id).toBe(0);
      expect([scaleX, scaleY, scaleZ], w.id).toEqual([1, 1, 1]);
    }
  });

  it('todo tiro mexe a arma ou a peça dela, e tudo volta ao repouso', () => {
    for (const w of WEAPONS_M14) {
      // Só o coice de sempre na Bottle Rocket; o bumerangue se mexe ao sair da mão e ao voltar, não no golpe.
      if (w.id === 'rocket.mini' || w.id === 'knife.boomerang') continue;
      const { frames } = play(w.id, 3);
      const any = peak(
        frames,
        (v) =>
          moved(v) +
          Math.abs(v.part!.y) +
          Math.abs(v.part!.z) +
          Math.abs(v.part!.pitch) +
          Math.abs(v.part!.roll) +
          Math.abs(v.part!.scaleX - 1),
      );
      expect(any, w.id).toBeGreaterThan(0.001);
      const last = frames[frames.length - 1]!;
      expect(moved(last), w.id).toBeLessThan(1e-3);
      expect(last.part!.visible, w.id).toBe(true);
      expect(Math.abs(last.part!.y) + Math.abs(last.part!.z) + Math.abs(last.part!.pitch), w.id).toBeLessThan(1e-3);
      expect(last.part!.scaleZ, w.id).toBeCloseTo(1, 3);
    }
  });

  it('o Hiccup dá três soluços na rajada de 3 (900/min)', () => {
    const a = createAnimM14();
    const s = { ...createAnimM14Sample(), code: code('rifle.burst'), dt: 1 / 240 };
    const y: number[] = [];
    for (let k = 0; k < 120; k++) {
      s.shot = k === 0 || k === 16 || k === 32;
      const vm = createViewmodelDesc();
      animM14(a, s, vm);
      y.push(vm.offsetY);
    }
    let tops = 0;
    for (let k = 1; k < 60; k++) if (y[k]! > y[k - 1]! && y[k]! >= y[k + 1]! && y[k]! > 0.004) tops++;
    expect(tops).toBe(3);
  });

  it('o Blender acelera atirando e para sozinho; com o giro da sim, segue o dela', () => {
    const { a, frames } = play('lmg.minigun', 1, {}, 0.06);
    expect(a.spin).toBeCloseTo(1, 1);
    expect(peak(frames, (v) => v.part!.roll)).toBeGreaterThan(3);
    const s = { ...createAnimM14Sample(), code: a.code, dt: 1 / 60 };
    for (let k = 0; k < 60; k++) animM14(a, s, createViewmodelDesc());
    expect(a.spin).toBe(0);
    s.spin = 0.4;
    animM14(a, s, createViewmodelDesc());
    expect(a.spin).toBe(0.4);
  });

  it('a chaleira treme e a tampa bate com a carga; as torradas saem e voltam na recarga; o bumerangue some da mão', () => {
    const boil = play('sniper.charge', 1, { charge: 1 }).frames.slice(30);
    const warm = play('sniper.charge', 1, { charge: 0.3 }).frames.slice(30);
    expect(peak(boil, moved)).toBeGreaterThan(3 * peak(warm, moved));
    expect(peak(boil, (v) => v.part!.y)).toBeGreaterThan(0.02);
    expect(play('shotgun.double', 0.1, { reload: 0.1 }).frames[3]!.part!.y).toBeGreaterThan(0.1);
    expect(play('shotgun.double', 0.1, { reload: 0.4 }).frames[3]!.part!.visible).toBe(false);
    expect(play('shotgun.double', 0.1, { reload: 0.95 }).frames[3]!.part!.visible).toBe(true);
    expect(play('knife.boomerang', 0.1, { away: true }).frames[3]!.part!.visible).toBe(false);
  });

  it('a cabeça da marreta achata na batida, sem virar do avesso', () => {
    const { frames } = play('knife.hammer', 1);
    expect(Math.min(...frames.map((v) => v.part!.scaleZ))).toBeLessThan(0.7);
    expect(Math.min(...frames.map((v) => v.part!.scaleZ))).toBeGreaterThan(0.3);
    expect(Math.min(...frames.map((v) => v.pitch))).toBeLessThan(-0.9);
    // A cabeça é inclinada no plano YZ: escalas diferentes em Y e Z a entortariam. O alargamento é só em X.
    for (const v of frames) expect(v.part!.scaleY).toBe(v.part!.scaleZ);
    const flat = frames.reduce((a, b) => (b.part!.scaleZ < a.part!.scaleZ ? b : a));
    expect(flat.part!.scaleX).toBeGreaterThan(1.1);
  });

  it('Reduzir efeitos: nada treme, o giro cai e a mira não sai do lugar', () => {
    for (const id of ['smg.rapid', 'smg.drum', 'smg.beam', 'lmg.minigun']) {
      expect(peak(play(id, 1, { reduced: true }, 0.06).frames, moved), id).toBe(0);
      expect(peak(play(id, 1, {}, 0.06).frames, moved), id).toBeGreaterThan(0.0005);
    }
    expect(peak(play('sniper.charge', 1, { charge: 1, reduced: true }).frames.slice(30), moved)).toBe(0);
    const slow = play('lmg.minigun', 0.7, { spin: 1, reduced: true }).a.angle;
    expect(slow).toBeLessThan(0.5 * 0.7 * 22);
    // Mirando, o que treme fica abaixo de 1 mm.
    for (const id of ['smg.rapid', 'smg.drum', 'smg.beam', 'lmg.minigun']) {
      const f = play(id, 1, { ads: 1 }, 0.06).frames;
      expect(
        peak(f, (v) => Math.hypot(v.offsetX, v.offsetY)),
        id,
      ).toBeLessThan(0.0012);
    }
  });

  it('mirando, a dentadura quase não abre (não tapa o alvo), nem batendo o queixo na recarga', () => {
    for (const set of [{}, { reload: 0.5 }]) {
      const open = (ads: number): number =>
        peak(play('pistol.auto', 0.5, { ...set, ads }).frames, (v) => v.part!.pitch);
      expect(open(0)).toBeGreaterThan(0.2);
      expect(open(1)).toBeCloseTo(open(0) * ANIM_M14.adsKeep, 5);
    }
  });

  it('a tampa da chaleira nunca sobe mais que `lidTexels` (a luneta fica em cima), nem atirando com a carga cheia', () => {
    const { frames } = play('sniper.charge', 2, { charge: 1 }, 0.3);
    expect(peak(frames, (v) => v.part!.y * 32)).toBeLessThanOrEqual(ANIM_M14.lidTexels + 1e-6);
    expect(peak(play('sniper.charge', 0.5).frames, (v) => v.part!.y * 32)).toBeGreaterThan(1);
  });

  it('na recarga, as torradas somem encolhendo e voltam crescendo; com Reduzir efeitos, voam a metade', () => {
    const at = (reload: number, reduced = false): ViewmodelDesc =>
      play('shotgun.double', 0.05, { reload, reduced }).frames[1]!;
    expect(at(ANIM_M14.toastOutAt - 0.005).part!.scaleX).toBeLessThan(0.05);
    expect(at(ANIM_M14.toastInAt).part!.visible).toBe(false);
    expect(at(ANIM_M14.toastInAt + 0.005).part!.scaleX).toBeLessThan(0.1);
    expect(at(ANIM_M14.toastDownAt).part!.scaleX).toBe(1);
    expect(at(0.15, true).part!.y).toBeCloseTo(at(0.15).part!.y / 2, 6);
    expect(at(0.6, true).part!.y).toBeLessThan(at(0.6).part!.y * 0.55);
  });

  it('a manivela do chiclete dá sempre voltas inteiras: não salta no fim do tiro nem da recarga', () => {
    const TAU = Math.PI * 2;
    for (const reduced of [false, true]) {
      const a = createAnimM14();
      const s = { ...createAnimM14Sample(), code: code('rocket.sticky'), dt: 1 / 60, reduced };
      let last = 0;
      let jump = 0;
      // O tiro que esvazia o pente, a recarga que começa 0,1 s depois (2,8 s) e o repouso.
      for (let k = 0; k < 240; k++) {
        s.shot = k === 0;
        s.reload = k >= 6 && k < 174 ? (k - 6) / 168 : -1;
        const vm = createViewmodelDesc();
        animM14(a, s, vm);
        const step = (((vm.part!.roll - last) % TAU) + TAU) % TAU;
        jump = Math.max(jump, Math.min(step, TAU - step));
        last = vm.part!.roll;
      }
      expect(jump, String(reduced)).toBeLessThan(0.6);
      expect(last).toBe(0);
    }
  });

  it('morrer ou trocar de bobo observado zera tudo: nada continua do anterior', () => {
    for (const id of ['lmg.minigun', 'knife.hammer', 'shotgun.double', 'rifle.burst']) {
      const { a } = play(id, 0.15, {}, 0.05);
      resetAnimM14(a);
      const vm = createViewmodelDesc();
      animM14(a, { ...createAnimM14Sample(), code: code(id), dt: 1 / 60 }, vm);
      expect(moved(vm), id).toBe(0);
      expect(Math.abs(vm.part!.roll) + Math.abs(vm.part!.y) + Math.abs(vm.part!.scaleZ - 1), id).toBe(0);
    }
  });

  it('o mesmo movimento a 30, 60 e 144 quadros', () => {
    for (const id of ['rifle.burst', 'shotgun.double', 'knife.hammer', 'pistol.pocket']) {
      const at = (hz: number): number => {
        const { frames } = play(id, 0.5, {}, Infinity, hz);
        const v = frames[Math.round(0.2 * hz) - 1]!;
        return v.offsetY * 20 + v.pitch + v.part!.y * 10 + v.part!.z * 10;
      };
      // O 1º quadro já anda um passo: a folga é a de um quadro a 30 FPS.
      expect(Math.abs(at(60) - at(144)), id).toBeLessThan(0.12);
      expect(Math.abs(at(30) - at(144)), id).toBeLessThan(0.25);
    }
  });
});

describe('os projéteis do M14 em voo (frente V)', () => {
  it('o chiclete pisca cada vez mais rápido; com Reduzir efeitos, clareia sem piscar', () => {
    const flips = [0, 0];
    let on = false;
    for (let k = 0; k < 1000; k++) {
      const v = gumdropFlash((k / 1000) * 1.1, 1.1, false) > 0;
      if (v && !on) flips[k < 500 ? 0 : 1]!++;
      on = v;
    }
    expect(flips).toEqual([1, 2]);
    let last = 0;
    for (let k = 0; k <= 20; k++) {
      const v = gumdropFlash((k / 20) * 1.1, 1.1, true);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    expect(gumdropFlash(-1, 1.1, false)).toBe(0);
    expect(gumdropFlash(0.5, 0, false)).toBe(0);
  });

  it('trocar para o bumerangue que já está voando mostra a mão vazia, sem o gesto de jogar', () => {
    const { frames } = play('knife.boomerang', 0.3, { away: true });
    expect(frames.every((v) => v.part!.visible === false)).toBe(true);
    expect(peak(frames, moved)).toBe(0);
  });

  it('mirando, a torrada quase não pula (não tapa o alvo)', () => {
    const top = (ads: number): number => peak(play('shotgun.double', 0.5, { ads }).frames, (v) => v.part!.y);
    expect(top(1)).toBeCloseTo(top(0) * 0.25, 5);
    expect(top(0)).toBeGreaterThan(3 / 32);
  });

  it('o bumerangue gira, e mais devagar com Reduzir efeitos', () => {
    expect(boomerangSpin(0.1, false)).toBeGreaterThan(2 * boomerangSpin(0.1, true));
  });
});
