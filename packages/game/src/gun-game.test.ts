import { GUN_GAME_LADDERS, MATCH_RECIPE_FORMAT, type MatchRecipe } from '@boboforces/format';
import { ARSENAL, weaponCodeOf } from '@boboforces/sim';
import { describe, expect, it } from 'vitest';
import { buildLadder, LADDER_ARMS, RANDOM_LADDER, resolveGunGame } from './gun-game.ts';
import { LADDER_LAST } from './gun-game-ladders.ts';
import { LADDER_TIME_S, moreModePreset, withLadder } from './more-modes.ts';

/** M14 (G): as escadas do Gun Game, com o arsenal que o jogo tem e com um falso de 30 (as 16 armas novas do plano). */
const NOW: ReadonlySet<string> = new Set(ARSENAL.map((w) => w.id));
const FAKE30: ReadonlySet<string> = new Set([...LADDER_ARMS.map((a) => a.id), LADDER_LAST, 'grenade']);
const ARM = new Map(LADDER_ARMS.map((a) => [a.id, a]));
const SEEDS = Array.from({ length: 400 }, (_, i) => (0x6b0b0 + i * 0x9e37) >>> 0);
const armOf = (id: string) => ARM.get(id) ?? { id, family: 'knife' };

/** Os degraus antes do fim (a faca e, às vezes, outro corpo a corpo). */
const body = (ladder: readonly string[]): string[] => ladder.filter((id) => armOf(id).melee !== true && id !== 'knife');

function expectFair(ladder: readonly string[], caps: boolean): void {
  const msg = ladder.join(' ');
  expect(ladder.at(-1), msg).toBe(LADDER_LAST);
  expect(new Set(ladder).size, msg).toBe(ladder.length);
  expect(armOf(ladder[0]!).easy, msg).toBe(true);
  const rungs = body(ladder);
  expect(ladder.slice(0, rungs.length), msg).toEqual(rungs);
  for (let i = 0; i < rungs.length; i++) {
    const arm = armOf(rungs[i]!);
    if (arm.side === true) expect(i, msg).toBeGreaterThanOrEqual(Math.floor(ladder.length / 2));
    if (i === 0) continue;
    const prev = armOf(rungs[i - 1]!);
    expect(prev.family, msg).not.toBe(arm.family);
    expect(prev.slow === true && arm.slow === true, msg).toBe(false);
  }
  // O corpo a corpo do fim também é lento: antes dele, nada lento.
  expect(armOf(rungs.at(-1)!).slow ?? false, msg).toBe(false);
  if (!caps) return;
  expect(rungs.filter((id) => armOf(id).slow === true).length, msg).toBeLessThanOrEqual(RANDOM_LADDER.slow);
  for (const f of new Set(LADDER_ARMS.map((a) => a.family))) {
    expect(rungs.filter((id) => armOf(id).family === f).length, msg).toBeLessThanOrEqual(RANDOM_LADDER.perFamily);
  }
}

describe('M14 (G): as escadas do Gun Game', () => {
  it('o arsenal inteiro está na lista do sorteio (menos a granada; a faca fecha)', () => {
    expect(FAKE30.size).toBe(30);
    // A Party Popper joga como escopeta: não cola em outra na sorteada (a regra vale para a família).
    expect(armOf('pistol.pocket')).toMatchObject({ family: 'shotgun', side: true });
    for (const id of NOW) expect(FAKE30.has(id), id).toBe(true);
  });

  it('a Sorteada: a semente manda (igual para todos) e as regras valem em toda semente, hoje e com 30 armas', () => {
    for (const [known, length] of [
      [NOW, Math.min(RANDOM_LADDER.length, NOW.size - 1)],
      [FAKE30, RANDOM_LADDER.length],
    ] as const) {
      for (const seed of SEEDS) {
        const ladder = buildLadder('random', seed, known);
        expect(ladder).toEqual(buildLadder('random', seed, known));
        expect(ladder).toHaveLength(length);
        for (const id of ladder) expect(known.has(id), id).toBe(true);
        expectFair(ladder, true);
      }
    }
  });

  it('a Big Sneeze trava o degrau: fora da Sorteada, no 7º da Maluca e na Arsenal completo', () => {
    const without = new Set([...NOW].filter((id) => id !== 'shotgun.air'));
    for (const seed of SEEDS) {
      const ladder = buildLadder('random', seed);
      expect(ladder).not.toContain('shotgun.air');
      expect(ladder).toEqual(buildLadder('random', seed, without));
    }
    expect(buildLadder('crazy', 1).indexOf('shotgun.air')).toBe(6);
    expect(buildLadder('full', 1)).toContain('shotgun.air');
  });

  it('duas partidas seguidas parecem diferentes', () => {
    const measure = (known: ReadonlySet<string>): { fresh: number; moved: number; finale: number } => {
      let fresh = 0;
      let moved = 0;
      let finale = 0;
      for (let i = 1; i < SEEDS.length; i++) {
        const a = buildLadder('random', SEEDS[i - 1]!, known);
        const b = buildLadder('random', SEEDS[i]!, known);
        fresh += b.filter((id) => !a.includes(id)).length;
        moved += b.filter((id, k) => a[k] !== id).length;
        if (armOf(b.at(-2)!).melee === true) finale++;
      }
      const n = SEEDS.length - 1;
      return { fresh: fresh / n, moved: moved / n, finale: finale / n };
    };
    const now = measure(NOW);
    const full = measure(FAKE30);
    const f = (m: { fresh: number; moved: number; finale: number }): string =>
      `${m.fresh.toFixed(1)} armas novas, ${m.moved.toFixed(1)} degraus trocados, ${Math.round(m.finale * 100)}% com o penúltimo de corpo a corpo`;
    console.log(`[escadas] hoje: ${f(now)} · com 30 armas: ${f(full)}`);
    // Hoje a escada leva o arsenal todo (só a ordem muda); com 30, umas 6 das 15 são outras.
    expect(now.moved).toBeGreaterThan(8);
    expect(full.fresh).toBeGreaterThan(5);
    expect(full.moved).toBeGreaterThan(12);
    expect(full.finale).toBeGreaterThan(0.35);
    expect(full.finale).toBeLessThan(0.65);
  });

  it('a Arsenal completo leva tudo (a faca por último, o corpo a corpo antes dela)', () => {
    for (const known of [NOW, FAKE30]) {
      for (const seed of SEEDS.slice(0, 100)) {
        const ladder = buildLadder('full', seed, known);
        expect(new Set([...ladder, 'grenade'])).toEqual(new Set(known));
        expectFair(ladder, false);
      }
    }
  });

  it('as fixas: a Clássica de 12 e a Relâmpago de 7 hoje e com as armas novas; a Maluca cresce com elas', () => {
    expect(buildLadder('classic', 1)).toHaveLength(12);
    expect(buildLadder('classic', 1)).toEqual(buildLadder('classic', 2, FAKE30));
    expect(buildLadder('lightning', 1, NOW)).toHaveLength(7);
    expect(buildLadder('lightning', 1, FAKE30)).toHaveLength(7);
    expect(buildLadder('crazy', 1, FAKE30)).toHaveLength(14);
    expect(buildLadder('crazy', 1, NOW).length).toBeGreaterThanOrEqual(5);
    for (const known of [NOW, FAKE30]) {
      for (const kind of ['classic', 'lightning', 'crazy'] as const) {
        const ladder = buildLadder(kind, 1, known);
        expect(ladder.at(-1)).toBe(LADDER_LAST);
        expect(new Set(ladder).size).toBe(ladder.length);
        const rungs = body(ladder);
        for (let i = 1; i < rungs.length; i++) {
          const [a, b] = [armOf(rungs[i - 1]!), armOf(rungs[i]!)];
          expect(a.family === b.family || (a.slow === true && b.slow === true), `${kind}: ${a.id} ${b.id}`).toBe(false);
        }
        expect(armOf(rungs.at(-1)!).slow ?? false, kind).toBe(false);
      }
    }
    for (const kind of GUN_GAME_LADDERS) {
      for (const id of buildLadder(kind, 7)) expect(weaponCodeOf(id), id).toBeGreaterThanOrEqual(0);
    }
  });

  it('trocar a escada troca o tempo junto (a completa leva 20 min), menos o que alguém escolheu', () => {
    const card = moreModePreset('gunGame')!;
    const full = withLadder(card, 'full');
    expect(full).toMatchObject({ gunGame: { ladder: 'full' }, match: { timeLimitS: 1200, scoreLimit: 0 } });
    expect(withLadder(full, 'random')).toEqual(card);
    const chosen: MatchRecipe = { ...card, match: { timeLimitS: 300 }, gunGame: { ladder: 'classic', stab: false } };
    expect(withLadder(chosen, 'full')).toMatchObject({
      gunGame: { ladder: 'full', stab: false },
      match: { timeLimitS: 300 },
    });
    for (const kind of GUN_GAME_LADDERS) expect(LADDER_TIME_S[kind], kind).toBeGreaterThanOrEqual(600);
  });

  it('a receita: a opção vira a lista pela semente; a lista à mão e os outros modos ficam como estão', () => {
    const card = moreModePreset('gunGame')!;
    expect(card.gunGame?.ladder).toBe('random');
    const a = resolveGunGame(card, 7);
    expect(a.weapons?.ladder).toEqual(buildLadder('random', 7));
    expect(a.weapons?.ammo).toBe('infiniteReserve');
    expect(a.gunGame).toEqual(card.gunGame);
    expect(resolveGunGame(a, 7)).toEqual(a);
    const hand: MatchRecipe = { ...card, gunGame: { stab: false }, weapons: { ladder: ['smg', 'knife'] } };
    expect(resolveGunGame(hand, 7)).toBe(hand);
    const tdm: MatchRecipe = {
      format: MATCH_RECIPE_FORMAT,
      mode: 'warfare.tdm',
      map: 'construto',
      seed: 1,
      teams: [{ humans: 'all', bots: [] }, { bots: [] }],
    };
    expect(resolveGunGame(tdm, 7)).toBe(tdm);
  });
});
