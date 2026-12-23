import { MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { createInputFrame, createInputMapper, createKeyboardMouseProfile } from '@boboforces/input';
import { BitReader, BitWriter } from '@boboforces/shared';
import { createInputFrames, createSim, entityIndex, WEAPON_CODE, weaponMaskBit, type Sim } from '@boboforces/sim';
import { buildSyntheticConstruto } from '@boboforces/sim/testing';
import { describe, expect, it } from 'vitest';
import { applyFrame, captureFrame, createRemoteState } from './frame.ts';
import { InputHistory, RemoteInputBuffer } from './inputs.ts';
import { MSG, NO_TICK } from './protocol.ts';
import { createNetLayout } from './schema.ts';
import { FrameRing, SnapshotAssembler, SnapshotEncoder } from './snapshot.ts';

/** M14 (A0): o pedido de arma de cada slot atravessa a rede (o `InputFrame.primary` leva um por vez). */

const { map } = buildSyntheticConstruto();
const recipe: MatchRecipe = {
  format: MATCH_RECIPE_FORMAT,
  mode: 'warfare.tdm',
  map: 'test',
  seed: 5,
  match: { timeLimitS: 0, scoreLimit: 0 },
  teams: [
    { humans: 1, bots: [] },
    { humans: 1, bots: [] },
  ],
};
const WANT = [WEAPON_CODE.burstRifle, WEAPON_CODE.autoPistol, WEAPON_CODE.hammer];
const ASK_TICK = 10;
const LATENCY = 3;
/** 500 ms a 60 Hz. */
const HICCUP = 30;

function choices(sim: Sim, controller: number): number[] {
  const v = sim.view();
  const e = entityIndex(sim.controllerEntity(controller));
  return [v.primaryChoice[e]!, v.secondaryChoice[e]!, v.meleeChoice[e]!];
}

/**
 * O amigo pede as 3 armas no tick 10; do tick `start` até 500 ms depois nada passa (nem entrada, nem snapshot) e aí chega
 * tudo junto. Devolve as escolhas que o host ficou e o `primary` que o amigo ainda manda no fim.
 */
function play(start: number, confirm: boolean): { host: number[]; asking: number } {
  const sim = createSim({ recipe, map, humans: 2 });
  const mapper = createInputMapper({ kind: 'keyboardMouse' }, createKeyboardMouseProfile());
  const history = new InputHistory();
  const buffer = new RemoteInputBuffer();
  const frames = createInputFrames();
  const mine = createInputFrame();
  const arrive = (t: number): number => {
    const at = t + LATENCY;
    return at >= start && at < start + HICCUP ? start + HICCUP : at;
  };
  const up: { at: number; bytes: Uint8Array }[] = [];
  const down: { at: number; seen: number[] }[] = [];
  for (let t = 0; t < 240; t++) {
    // O amigo: o snapshot que chegou, o pedido, o quadro.
    while (down.length > 0 && down[0]!.at <= t) {
      const [p, s, m] = down.shift()!.seen;
      if (confirm) mapper.confirmWeapons(p!, s!, m!);
    }
    if (t === ASK_TICK) {
      mapper.setPrimary(WANT[0]! + 1);
      mapper.requestWeapon(1, WANT[1]! + 1);
      mapper.requestWeapon(2, WANT[2]! + 1);
    }
    mapper.writeFrame(mine, t + 1);
    history.push(mine);
    const w = new BitWriter(128);
    history.write(w, NO_TICK);
    up.push({ at: arrive(t), bytes: w.bytes().slice() });
    // O host: o que chegou, uma entrada por tick, a sim, o snapshot.
    while (up.length > 0 && up[0]!.at <= t) {
      const r = new BitReader(up.shift()!.bytes);
      expect(r.readBits(8)).toBe(MSG.input);
      buffer.receive(r);
    }
    buffer.consume(frames[1]!);
    sim.step(frames);
    down.push({ at: arrive(t), seen: choices(sim, 1) });
  }
  const out = { host: choices(sim, 1), asking: mine.primary };
  sim.dispose();
  return out;
}

describe('o pedido de arma na rede (M14)', () => {
  it('um soluço de 500 ms em qualquer ponto não perde nenhuma das 3 escolhas (o pedido se repete até o host mostrar)', () => {
    let lostOnce = 0;
    for (let start = 0; start < 44; start++) {
      const r = play(start, true);
      expect(r.host, `soluço no tick ${start}`).toEqual(WANT);
      // Confirmado, o amigo para de pedir.
      expect(r.asking, `soluço no tick ${start}`).toBe(0);
      if (play(start, false).host.some((c, i) => c !== WANT[i])) lostOnce++;
    }
    // O teste morde: sem a confirmação (cada pedido uma vez só), algum soluço come alguma escolha.
    expect(lostOnce).toBeGreaterThan(0);
  });

  it('a máscara de 32 bits (até o do sinal) e as três escolhas voltam iguais, no completo e no delta', () => {
    const host = createSim({ recipe, map, humans: 2 });
    const client = createSim({ recipe, map, humans: 2 });
    const frames = createInputFrames();
    host.step(frames);
    const layout = createNetLayout(host.view());
    const ring = new FrameRing(layout, 8);
    const enc = new SnapshotEncoder(layout);
    const asm = new SnapshotAssembler(layout);
    const state = createRemoteState();
    const v = host.view();
    const e = entityIndex(host.controllerEntity(1));
    const high = (weaponMaskBit(WEAPON_CODE.hammer) | weaponMaskBit(WEAPON_CODE.boomerang)) >>> 0;
    let base = null;
    for (const mask of [high, 0xffffffff, 0x80000001, 0]) {
      v.weaponMask[e] = mask;
      v.primaryChoice[e] = WANT[0]!;
      v.secondaryChoice[e] = mask === 0 ? 255 : WANT[1]!;
      v.meleeChoice[e] = mask === 0 ? 255 : WANT[2]!;
      host.step(frames);
      const f = ring.next();
      captureFrame(layout, host.view(), f);
      enc.encode(f, base, { focus: -1, inputSeq: 0 }, (b) => asm.receive(b.slice()));
      base = f;
      applyFrame(layout, asm.newest!, client, state);
      expect(client.view().weaponMask[e]).toBe(mask);
      expect(choices(client, 1)).toEqual(choices(host, 1));
      expect(choices(client, 1)[2]).toBe(mask === 0 ? 255 : WEAPON_CODE.hammer);
    }
    host.dispose();
    client.dispose();
  });
});
