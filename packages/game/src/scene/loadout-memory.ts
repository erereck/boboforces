import {
  DEFAULT_LOADOUT,
  EMPTY_LOADOUT_PLAYER,
  LOADOUT_FORMAT,
  LOADOUT_LIMITS,
  validateLoadout,
  type LoadoutPlayer,
} from '@boboforces/format';
import type { Storage } from '@boboforces/platform-api';
import { weaponCodeOf, weaponDef, weaponSlotOf } from '@boboforces/sim';
import { classOf, type WeaponClass } from '../weapon-classes.ts';

/**
 * M14 (E): as armas que cada jogador local usa (o `loadout@1`), por número do jogador (0 = P1): a última escolha de cada
 * slot (a próxima partida começa com ela), a última usada de cada classe, as usadas há pouco e as já experimentadas.
 * Uma chave própria do storage, lida no começo da partida e gravada no fim (o menu da web não paga por ela). Aqui as
 * armas são códigos da sim; no documento, ids.
 */
export const LOADOUT_KEY = 'loadout';

export interface LoadoutMemory {
  /** A última escolha do jogador no slot (0 a 2), ou -1. */
  slot(player: number, slot: number): number;
  /** A última usada da classe, ou -1. */
  last(player: number, c: WeaponClass): number;
  /** As primárias usadas há pouco, da mais nova à mais velha. */
  recent(player: number): readonly number[];
  tried(player: number, code: number): boolean;
  /** O jogador escolheu a arma (vale na próxima partida também). */
  chose(player: number, code: number): void;
  /** O jogador nasceu com a arma na mão ou no bolso. */
  used(player: number, code: number): void;
  /** Grava o que mudou (no fim da partida e ao sair). */
  flush(): void;
}

interface Seat {
  /** O documento lido: os ids que esta versão não conhece voltam a ele no `flush`. */
  readonly doc: LoadoutPlayer;
  readonly slots: number[];
  readonly last: Map<WeaponClass, number>;
  readonly recent: number[];
  readonly tried: Set<number>;
}

const codesOf = (ids: readonly string[]): number[] => ids.map(weaponCodeOf).filter((c) => weaponSlotOf(c) >= 0);

function readSeat(p: LoadoutPlayer): Seat {
  const slots = [-1, -1, -1];
  p.slots.forEach((id, slot) => {
    const code = weaponCodeOf(id);
    if (slot < 3 && weaponSlotOf(code) === slot) slots[slot] = code;
  });
  const last = new Map<WeaponClass, number>();
  for (const code of codesOf(p.last)) {
    const c = classOf(weaponDef(code)!.id);
    if (c !== null) last.set(c, code);
  }
  return { doc: p, slots, last, recent: codesOf(p.recent), tried: new Set(codesOf(p.tried)) };
}

const idOf = (code: number): string => weaponDef(code)?.id ?? '';
/** Um id de uma versão mais nova do jogo (não é arma daqui). */
const foreign = (id: string): boolean => id !== '' && weaponCodeOf(id) < 0;
/** As armas daqui e, depois delas, as desconhecidas que o documento já tinha, até o teto. */
const idsWith = (codes: Iterable<number>, before: readonly string[], max: number): string[] =>
  [...[...codes].map(idOf), ...before.filter(foreign)].slice(0, max);

export function createLoadoutMemory(storage: Storage): LoadoutMemory {
  let doc = DEFAULT_LOADOUT;
  /** Um documento de versão maior (o jogo voltou de versão) fica como está: vale como nenhuma escolha, e nada o regrava. */
  let newer = false;
  const text = storage.get(LOADOUT_KEY);
  if (text !== null) {
    try {
      const r = validateLoadout(JSON.parse(text));
      if (r.ok) doc = r.value;
      else newer = r.errors.some((e) => e.code === 'format.newerVersion');
    } catch {
      // Um texto quebrado vale como nenhuma escolha.
    }
  }
  const seats = Array.from({ length: LOADOUT_LIMITS.players }, (_, i) =>
    readSeat(doc.players[i] ?? EMPTY_LOADOUT_PLAYER),
  );
  let dirty = false;
  return {
    slot: (player, slot) => seats[player]?.slots[slot] ?? -1,
    last: (player, c) => seats[player]?.last.get(c) ?? -1,
    recent: (player) => seats[player]?.recent ?? [],
    tried: (player, code) => seats[player]?.tried.has(code) ?? false,
    chose(player, code) {
      const seat = seats[player];
      const slot = weaponSlotOf(code);
      if (seat === undefined || slot < 0 || slot > 2 || seat.slots[slot] === code) return;
      seat.slots[slot] = code;
      dirty = true;
    },
    used(player, code) {
      const seat = seats[player];
      const slot = weaponSlotOf(code);
      if (seat === undefined || slot < 0 || slot > 2) return;
      const c = classOf(idOf(code));
      if (c !== null && seat.last.get(c) !== code) {
        seat.last.set(c, code);
        dirty = true;
      }
      if (!seat.tried.has(code)) {
        seat.tried.add(code);
        dirty = true;
      }
      // Só as primárias: a pistola e a faca de sempre tomariam a lista (e elas têm 3 ou 4 opções).
      if (slot !== 0 || seat.recent[0] === code) return;
      const at = seat.recent.indexOf(code);
      if (at >= 0) seat.recent.splice(at, 1);
      seat.recent.unshift(code);
      if (seat.recent.length > LOADOUT_LIMITS.recent) seat.recent.length = LOADOUT_LIMITS.recent;
      dirty = true;
    },
    flush() {
      if (!dirty || newer) return;
      dirty = false;
      const players = seats.map((s): LoadoutPlayer => ({
        slots: s.slots.map((code, slot) =>
          code < 0 && foreign(s.doc.slots[slot] ?? '') ? s.doc.slots[slot]! : idOf(code),
        ),
        last: idsWith(s.last.values(), s.doc.last, LOADOUT_LIMITS.last),
        recent: idsWith(s.recent, s.doc.recent, LOADOUT_LIMITS.recent),
        tried: idsWith(s.tried, s.doc.tried, LOADOUT_LIMITS.tried),
      }));
      storage.set(LOADOUT_KEY, JSON.stringify({ format: LOADOUT_FORMAT, players }));
    },
  };
}
