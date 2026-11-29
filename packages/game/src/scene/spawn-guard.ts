import { ENTITY_FLAG, type SimView } from '@boboforces/sim';

/**
 * M13 (Q1b): o nascer protegido à vista. A regra é da sim (não muda aqui): quem nasce fica `spawnProtectionS` (1,5 s
 * por padrão, `players.spawnProtectionS` da receita) sem tomar dano de ninguém (`ENTITY_FLAG.spawnProtected`), e a
 * proteção acaba antes ao atirar ou jogar a granada (`weapons.ts`), no Destravar do Jugg e na compra do BoboStrike. A
 * view só tem a bandeira; o começo de cada proteção é guardado aqui (a borda de subida dela, pelo `tick` da view),
 * para a HUD mostrar o tempo que falta, e os outros ganham um brilho leve no boneco (a piscada branca do dano em
 * `ActorBuffer.damageFlash`, bem abaixo do limiar que faz o boneco se encolher: sem programa de shader novo).
 */
export const SPAWN_GUARD = {
  /**
   * O brilho: entre `glowLow` e `glowHigh`, pulsando a `glowHz` (≤ 3 clarões por segundo); parado com Reduzir efeitos
   * (no meio do pulso). R37: o pico de 0,22 para 0,28 (quase não se via; abaixo dos 0,3 que encolhem o boneco).
   */
  glowLow: 0.1,
  glowHigh: 0.28,
  glowHz: 2,
  glowReduced: 0.19,
} as const;

export interface SpawnGuard {
  /** O tick da view em que a proteção de cada entidade começou e a bandeira no último quadro. */
  since: Int32Array;
  on: Uint8Array;
}

export function createSpawnGuard(capacity: number): SpawnGuard {
  return { since: new Int32Array(capacity), on: new Uint8Array(capacity) };
}

/** Um quadro: anota o começo de cada proteção nova. Sem alocar (cresce só se a view passar da capacidade). */
export function trackSpawnGuard(g: SpawnGuard, v: SimView): void {
  if (g.on.length < v.count) {
    const since = new Int32Array(v.capacity);
    since.set(g.since);
    const on = new Uint8Array(v.capacity);
    on.set(g.on);
    g.since = since;
    g.on = on;
  }
  for (let i = 0; i < v.count; i++) {
    const now =
      v.alive[i] === 1 &&
      (v.flags[i]! & (ENTITY_FLAG.spawnProtected | ENTITY_FLAG.dead)) === ENTITY_FLAG.spawnProtected;
    if (now && g.on[i] === 0) g.since[i] = v.tick;
    g.on[i] = now ? 1 : 0;
  }
}

/** Os segundos de proteção que faltam para `i` (0 = sem proteção), pelo tempo total `protectS` da partida. */
export function protectLeftS(g: SpawnGuard, v: SimView, i: number, protectS: number, hz: number): number {
  if (i < 0 || i >= g.on.length || g.on[i] === 0 || protectS <= 0) return 0;
  const left = protectS - (v.tick - g.since[i]!) / hz;
  // Uma fração de tick ainda é proteção: nunca 0 com a bandeira ligada.
  return Math.max(0.05, Math.min(protectS, left));
}

/** O brilho do boneco protegido agora (0..1, a força da piscada branca), pelo relógio `timeS`. */
export function protectGlow(timeS: number, reduce: boolean): number {
  if (reduce) return SPAWN_GUARD.glowReduced;
  const k = 0.5 + 0.5 * Math.sin(timeS * Math.PI * 2 * SPAWN_GUARD.glowHz);
  return SPAWN_GUARD.glowLow + (SPAWN_GUARD.glowHigh - SPAWN_GUARD.glowLow) * k;
}
