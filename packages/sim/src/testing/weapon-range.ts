import { builtinBotRef, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import type { InputFrame } from '@boboforces/input';
import { pitchToI16, yawToU16 } from '@boboforces/shared';
import {
  BLOCK_FLAG,
  createBlockRegistry,
  createWorldGrid,
  fillBox,
  makeCell,
  type MapSpawn,
  type WorldGrid,
} from '@boboforces/world';
import { METRICS } from '../config/metrics.ts';
import { BOT_CONTROLLER_BASE, SIM_HZ } from '../constants.ts';
import { ENTITY_FLAG, entityIndex } from '../entity.ts';
import type { SimEvent } from '../events.ts';
import { aimPointWorld, type AimPoint } from '../hitbox.ts';
import { createInputFrames } from '../loop.ts';
import { createSim, type Sim, type SimMap } from '../sim.ts';
import type { SimView } from '../view.ts';

/**
 * M14 (C): o estande de tiro dos testes das armas: um chão liso de 30 × 60 m (o topo em y = 0,5), com as paredes que o
 * teste montar, e os bobos onde ele quiser (o 0 é quem atira; os bots do time de lá ficam parados: aqui não há IA).
 */

const SOLID = BLOCK_FLAG.solid | BLOCK_FLAG.blocksBullets | BLOCK_FLAG.blocksSight | BLOCK_FLAG.walkable;
export const RANGE_BLOCKS = createBlockRegistry([
  { key: 'concrete', shape: 'cube', faces: [1, 1, 1, 1, 1, 1], flags: SOLID, frames: 1, stepSound: 'concrete' },
  // A água dos mapas: uma laje sem colisão nenhuma.
  { key: 'water', shape: 'slab', faces: [1, 1, 1, 1, 1, 1], flags: 0, frames: 1, stepSound: 'water' },
  // A cerca dos mapas: um painel fino no meio da célula, que para bala.
  { key: 'fence', shape: 'panel', faces: [1, 1, 1, 1, 1, 1], flags: SOLID, frames: 1, stepSound: 'concrete' },
]);
export const RANGE_FLOOR = 0.5;
/** Ticks até a proteção de spawn acabar. */
export const RANGE_READY = Math.round(1.6 * SIM_HZ);

const concrete = makeCell(RANGE_BLOCKS.byKey('concrete')!.id);
const water = makeCell(RANGE_BLOCKS.byKey('water')!.id);
const fence = makeCell(RANGE_BLOCKS.byKey('fence')!.id);

export interface RangeBody {
  readonly x: number;
  readonly z: number;
  readonly y?: number;
  /** 0 = -Z (o padrão de quem atira); `Math.PI` = +Z. */
  readonly yaw?: number;
  readonly team?: number;
}

export interface RangeOptions {
  /** As armas permitidas (a 1ª fica na mão de todo mundo). */
  readonly allowed: readonly string[];
  readonly bodies: readonly RangeBody[];
  /** Enche a grade (em metros) antes de criar a sim. */
  readonly build?: (box: RangeBox) => void;
  readonly recipe?: Partial<MatchRecipe>;
  readonly hz?: number;
  readonly killPlaneY?: number;
  readonly gravity?: number;
  readonly spread?: boolean;
}

/** Enche (ou esvazia, com `null`) a caixa em metros [x0, x1) × [y0, y1) × [z0, z1). */
export type RangeBox = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  block?: 'concrete' | 'water' | 'fence' | null,
) => void;

export class WeaponRange {
  readonly sim: Sim;
  readonly v: SimView;
  readonly f: InputFrame[];
  readonly grid: WorldGrid;
  /** Todos os eventos desde o começo (cópias: os da sim são de um pool). */
  readonly log: SimEvent[] = [];
  private readonly controllers: number[] = [];

  constructor(o: RangeOptions) {
    const grid = createWorldGrid(60, 60, 120);
    const box: RangeBox = (x0, y0, z0, x1, y1, z1, block = 'concrete') =>
      fillBox(
        grid,
        Math.round(x0 * 2),
        Math.round(y0 * 2),
        Math.round(z0 * 2),
        Math.round(x1 * 2) - 1,
        Math.round(y1 * 2) - 1,
        Math.round(z1 * 2) - 1,
        block === null ? 0 : block === 'water' ? water : block === 'fence' ? fence : concrete,
      );
    box(0, 0, 0, 30, 0.5, 60);
    o.build?.(box);
    this.grid = grid;
    const spawns: MapSpawn[] = o.bodies.map((b, i) => ({
      x: b.x,
      y: b.y ?? RANGE_FLOOR,
      z: b.z,
      yaw: b.yaw ?? (i === 0 ? 0 : Math.PI),
      team: b.team ?? (i === 0 ? 0 : 1),
    }));
    const bots = [0, 0, 0, 0];
    let nextBot = BOT_CONTROLLER_BASE;
    // O 0 e o 1º do outro lado são gente; os outros, bots parados (a ordem dos controladores: por time).
    const human = o.bodies.map((b, i) => i === 0 || (i === 1 && (b.team ?? 1) === 1));
    o.bodies.forEach((b, i) => {
      if (!human[i]) bots[b.team ?? 1]!++;
    });
    const teams = [0, 1].map((t) => ({
      humans: o.bodies.filter((b, i) => human[i] && (b.team ?? (i === 0 ? 0 : 1)) === t).length,
      bots: bots[t]! > 0 ? [{ ref: builtinBotRef('normal'), count: bots[t]! }] : [],
    }));
    const order: number[] = [];
    for (const t of [0, 1]) o.bodies.forEach((b, i) => !human[i] && (b.team ?? 1) === t && order.push(i));
    o.bodies.forEach((_, i) => (this.controllers[i] = human[i] ? i : -1));
    for (const i of order) this.controllers[i] = nextBot++;
    const recipe: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'test',
      seed: 17,
      match: { timeLimitS: 0, scoreLimit: 0 },
      ...o.recipe,
      teams: teams as unknown as MatchRecipe['teams'],
      weapons: { allowed: o.allowed, spread: o.spread ?? false, recoil: false, ...o.recipe?.weapons },
    };
    const map: SimMap = {
      grid,
      blocks: RANGE_BLOCKS,
      spawns,
      ...(o.killPlaneY !== undefined ? { killPlaneY: o.killPlaneY } : {}),
      ...(o.gravity !== undefined ? { gravity: o.gravity } : {}),
    };
    this.sim = createSim({ recipe, map, humans: human.filter(Boolean).length, ...(o.hz ? { hz: o.hz } : {}) });
    this.v = this.sim.view();
    this.f = createInputFrames();
    // Todos no ponto pedido, qualquer que seja o rodízio dos spawns.
    o.bodies.forEach((b, i) => this.place(i, b.x, b.y ?? RANGE_FLOOR, b.z));
    // O quadro começa com a mira do ponto (o padrão dele olha para -Z).
    o.bodies.forEach((b, i) => this.look(i, b.yaw ?? (i === 0 ? 0 : Math.PI), 0));
  }

  /** O índice da entidade do bobo `i`. */
  e(i: number): number {
    return entityIndex(this.sim.controllerEntity(this.controllers[i]!));
  }

  id(i: number): number {
    return this.sim.controllerEntity(this.controllers[i]!);
  }

  frame(i: number): InputFrame {
    return this.f[this.controllers[i]!]!;
  }

  place(i: number, x: number, y: number, z: number): void {
    const e3 = this.e(i) * 3;
    this.v.position.set([x, y, z], e3);
    this.v.velocity.fill(0, e3, e3 + 3);
  }

  pos(i: number): [number, number, number] {
    const e3 = this.e(i) * 3;
    return [this.v.position[e3]!, this.v.position[e3 + 1]!, this.v.position[e3 + 2]!];
  }

  vel(i: number): [number, number, number] {
    const e3 = this.e(i) * 3;
    return [this.v.velocity[e3]!, this.v.velocity[e3 + 1]!, this.v.velocity[e3 + 2]!];
  }

  look(i: number, yaw: number, pitch: number): void {
    const f = this.frame(i);
    f.yaw = yawToU16(yaw);
    f.pitch = pitchToI16(pitch);
  }

  /** Mira `i` (em pé) no ponto. */
  lookAt(i: number, x: number, y: number, z: number): void {
    const [px, py, pz] = this.pos(i);
    const dx = x - px;
    const dy = y - (py + METRICS.eyeHeight);
    const dz = z - pz;
    this.look(i, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  }

  /** Mira `i` no peito (ou na cabeça) de `j`. */
  aimAt(i: number, j: number, head = false): void {
    const p: AimPoint = { x: 0, y: 0, z: 0 };
    aimPointWorld(this.v, this.e(j), head, p);
    this.lookAt(i, p.x, p.y, p.z);
  }

  /** Avança `ticks` e devolve os eventos deles. */
  run(ticks: number, each?: (tick: number) => void): SimEvent[] {
    const from = this.log.length;
    const out: SimEvent[] = [];
    for (let t = 0; t < ticks; t++) {
      this.sim.step(this.f);
      out.length = 0;
      this.sim.drainEvents(out);
      for (const ev of out) this.log.push({ ...ev });
      each?.(t);
    }
    return this.log.slice(from);
  }

  /** A caixa do bobo `i` (em pé ou agachado, na escala dele) toca o miolo de algum bloco sólido? */
  inBlock(i: number): boolean {
    const e = this.e(i);
    const [x, y, z] = this.pos(i);
    const k = this.v.bodyScale[e]! * this.v.chaosScale[e]!;
    const crouch = (this.v.flags[e]! & ENTITY_FLAG.crouching) !== 0;
    const h = (crouch ? METRICS.aabbCrouchHeight : METRICS.aabbHeight) * k;
    const w = (METRICS.aabbWidth / 2) * k;
    const eps = 0.004;
    for (let cx = Math.floor((x - w + eps) * 2); cx <= Math.floor((x + w - eps) * 2); cx++)
      for (let cy = Math.floor((y + eps) * 2); cy <= Math.floor((y + h - eps) * 2); cy++)
        for (let cz = Math.floor((z - w + eps) * 2); cz <= Math.floor((z + w - eps) * 2); cz++)
          if (this.grid.get(cx, cy, cz) === concrete) return true;
    return false;
  }

  /** Aperta os botões por `ticks` e solta. */
  hold(i: number, buttons: number, ticks: number): SimEvent[] {
    this.frame(i).buttons = buttons;
    const out = this.run(ticks);
    this.frame(i).buttons = 0;
    return out;
  }
}

/** Só os eventos de um tipo. */
export function only<K extends SimEvent['type']>(
  events: readonly SimEvent[],
  type: K,
): Extract<SimEvent, { type: K }>[] {
  return events.filter((ev): ev is Extract<SimEvent, { type: K }> => ev.type === type);
}
