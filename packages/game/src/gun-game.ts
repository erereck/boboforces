import type { GunGameLadder, MatchRecipe } from '@boboforces/format';
import { createRng, type Rng } from '@boboforces/shared';
import { ARSENAL } from '@boboforces/sim';

/**
 * M14 (G): as escadas do Gun Game (puro). A receita guarda a opção (`gunGame.ladder`); quem abre a partida monta a
 * lista (`resolveGunGame`: a cena no jogo local, a sala no Online) e ela viaja pronta em `weapons.ladder`: a sim só
 * conhece a lista. A *Sorteada* e a *Arsenal completo* saem da semente da partida (as mesmas para todo mundo); as
 * outras são fixas. As armas que o jogo ainda não tem ficam de fora (`known`), então arma nova do arsenal entra aqui
 * sozinha.
 */

/** O que o sorteio precisa saber de cada arma. */
interface LadderArm {
  readonly id: string;
  /** A família: duas da mesma nunca vêm seguidas. */
  readonly family: string;
  /** Demora para render abate: duas lentas nunca vêm seguidas. */
  readonly slow?: boolean;
  /** Boa para começar (fácil de acertar). */
  readonly easy?: boolean;
  /** Secundária: da metade da escada em diante. */
  readonly side?: boolean;
  /** Corpo a corpo (fora a faca): só no penúltimo degrau, às vezes. */
  readonly melee?: boolean;
  /** Trava o degrau: fora da Sorteada (continua na Arsenal completo e nas fixas que a citam). */
  readonly stuck?: boolean;
}

/** As armas das escadas sorteadas (todas menos a granada e a faca, que fecha; as `stuck`, só na Arsenal completo). */
export const LADDER_ARMS: readonly LadderArm[] = [
  { id: 'rifle', family: 'rifle', easy: true },
  { id: 'rifle.dmr', family: 'rifle' },
  { id: 'rifle.burst', family: 'rifle', easy: true },
  { id: 'rifle.heavy', family: 'rifle' },
  { id: 'rifle.ricochet', family: 'rifle' },
  { id: 'smg', family: 'smg', easy: true },
  { id: 'smg.rapid', family: 'smg', easy: true },
  { id: 'smg.drum', family: 'smg', easy: true },
  { id: 'smg.beam', family: 'smg' },
  { id: 'shotgun', family: 'shotgun' },
  { id: 'shotgun.auto', family: 'shotgun', easy: true },
  { id: 'shotgun.double', family: 'shotgun' },
  // A Big Sneeze fica fora da Sorteada: 84 s no degrau (as outras, 16 a 52 s) e 250 s por abate com ela. Sem ela, o
  // último do placar vê 63% da escada, contra 57% (160 partidas, 8 Normal, Construto). Medido só com os 45 de dano, sem
  // o empurrão: medir de novo quando ele existir.
  { id: 'shotgun.air', family: 'shotgun', stuck: true },
  { id: 'sniper', family: 'sniper', slow: true },
  { id: 'sniper.crossbow', family: 'sniper', slow: true },
  { id: 'sniper.charge', family: 'sniper', slow: true },
  { id: 'lmg', family: 'lmg', easy: true },
  { id: 'lmg.minigun', family: 'lmg' },
  { id: 'rocket', family: 'explosive', slow: true },
  { id: 'rocket.grenade-launcher', family: 'explosive' },
  { id: 'rocket.mini', family: 'explosive' },
  { id: 'rocket.sticky', family: 'explosive', slow: true },
  { id: 'pistol', family: 'pistol', side: true },
  { id: 'pistol.revolver', family: 'pistol', side: true },
  { id: 'pistol.auto', family: 'pistol', side: true },
  // A Party Popper é secundária, mas joga como escopeta.
  { id: 'pistol.pocket', family: 'shotgun', side: true },
  { id: 'knife.hammer', family: 'melee', slow: true, melee: true },
  { id: 'knife.boomerang', family: 'melee', slow: true, melee: true },
];

/** O último degrau de toda escada. */
export const LADDER_LAST = 'knife';

/** Os números da Sorteada (o tamanho saiu das medições: 3 a 6 min com 8 bobos Normal). */
export const RANDOM_LADDER = {
  length: 15,
  /** No máximo quantas da mesma família e quantas lentas (sem contar o fim). */
  perFamily: 3,
  slow: 4,
  /** A chance de o penúltimo degrau ser outra arma de corpo a corpo. */
  meleeChance: 0.5,
} as const;

/**
 * As escadas fixas. Cada degrau lista as opções em ordem de preferência: vale a primeira que o jogo tem (com o arsenal
 * novo, a Relâmpago troca as de sempre pelas rápidas dele); sem nenhuma, o degrau sai.
 */
const FIXED: Readonly<Record<'classic' | 'lightning' | 'crazy', readonly (readonly string[])[]>> = {
  classic: [
    ['rifle'],
    ['smg'],
    ['shotgun'],
    ['lmg'],
    ['sniper.crossbow'],
    ['rifle.dmr'],
    ['rocket'],
    ['shotgun.auto'],
    ['pistol.revolver'],
    ['sniper'],
    ['pistol'],
    [LADDER_LAST],
  ],
  // Só arma que mata rápido.
  lightning: [
    ['smg.rapid', 'smg'],
    ['rifle.burst', 'rifle'],
    ['shotgun.double', 'shotgun'],
    ['lmg'],
    ['shotgun.auto'],
    ['pistol.auto', 'pistol'],
    [LADDER_LAST],
  ],
  // As esquisitas, uma de cada jeito, sem duas lentas seguidas até o fim. A Big Sneeze (80 s no degrau) vem no meio: no
  // 2º degrau, um em cada dez últimos do placar não passava dela (p10 de 14% da escada; no 7º, 50%, em 80 partidas).
  crazy: [
    ['rifle.ricochet', 'rocket'],
    ['rocket.mini'],
    ['smg.beam'],
    ['sniper.crossbow'],
    ['lmg.minigun'],
    ['rocket.sticky'],
    ['shotgun.air', 'shotgun.auto'],
    ['sniper.charge'],
    ['pistol.pocket'],
    ['rocket.grenade-launcher'],
    ['pistol.revolver'],
    ['knife.hammer'],
    ['knife.boomerang'],
    [LADDER_LAST],
  ],
};

/** Os ids das armas que o jogo tem. */
const ARSENAL_IDS: ReadonlySet<string> = new Set(ARSENAL.map((w) => w.id));

function fixedLadder(rungs: readonly (readonly string[])[], known: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const options of rungs) {
    const id = options.find((o) => known.has(o));
    if (id !== undefined) out.push(id);
  }
  return out;
}

/**
 * O teto de passos de uma busca e quantas vezes recomeçar. Quase todo sorteio fecha em dezenas de passos; o azarado
 * (no começo da completa) levaria milhares desfazendo, e recomeçar do zero fecha logo.
 */
const MAX_STEPS = 300;
const TRIES = 20;

/**
 * Põe as armas em ordem: a 1ª fácil, sem duas da mesma família nem duas lentas seguidas (nem uma lenta antes do corpo a
 * corpo do fim), as secundárias da metade em diante e o teto por família e de lentas. Busca com volta (a ordem das
 * candidatas é sorteada em cada degrau); `null` = não coube.
 */
function arrange(
  pool: readonly LadderArm[],
  slots: number,
  total: number,
  rng: Rng,
  caps: { readonly perFamily: number; readonly slow: number },
): LadderArm[] | null {
  const out: LadderArm[] = [];
  const used = new Set<string>();
  const half = Math.floor(total / 2);
  let steps = 0;
  const fits = (arm: LadderArm): boolean => {
    const i = out.length;
    if (used.has(arm.id)) return false;
    if (i === 0) return arm.easy === true;
    // Depois vem o corpo a corpo, que também é lento.
    if (arm.slow === true && i === slots - 1) return false;
    if (arm.side === true && i < half) return false;
    const prev = out[i - 1]!;
    if (prev.family === arm.family || (prev.slow === true && arm.slow === true)) return false;
    if (out.filter((o) => o.family === arm.family).length >= caps.perFamily) return false;
    return arm.slow !== true || out.filter((o) => o.slow === true).length < caps.slow;
  };
  const place = (): boolean => {
    if (out.length === slots) return true;
    if (++steps > MAX_STEPS) return false;
    const order = [...pool];
    rng.shuffle(order);
    for (const arm of order) {
      if (!fits(arm)) continue;
      out.push(arm);
      used.add(arm.id);
      if (place()) return true;
      out.pop();
      used.delete(arm.id);
    }
    return false;
  };
  return place() ? out : null;
}

function drawnLadder(seed: number, known: ReadonlySet<string>, all: boolean): string[] {
  const rng = createRng(seed >>> 0).fork('gunGame');
  const arms = LADDER_ARMS.filter((a) => known.has(a.id));
  const pool = arms.filter((a) => a.melee !== true && (all || a.stuck !== true));
  const melee = arms.filter((a) => a.melee === true);
  // O fim: a faca, às vezes (na completa, sempre) com o corpo a corpo antes dela.
  rng.shuffle(melee);
  const finale = all ? melee : melee.length > 0 && rng.chance(RANDOM_LADDER.meleeChance) ? melee.slice(0, 1) : [];
  const room = pool.length + finale.length + 1;
  const total = all ? room : Math.min(RANDOM_LADDER.length, room);
  const slots = total - finale.length - 1;
  const caps = all ? { perFamily: Infinity, slow: Infinity } : RANDOM_LADDER;
  let body: LadderArm[] | null = null;
  for (let i = 0; i < TRIES && body === null; i++) body = arrange(pool, slots, total, rng, caps);
  // Só com um arsenal que não fecha de jeito nenhum: a ordem do acaso.
  body ??= rng.shuffle([...pool]).slice(0, slots);
  return [...body, ...finale].map((a) => a.id).concat(LADDER_LAST);
}

/** A lista de armas (ids) da opção `kind` com a semente `seed`; `known` são as armas que o jogo tem. */
export function buildLadder(kind: GunGameLadder, seed: number, known: ReadonlySet<string> = ARSENAL_IDS): string[] {
  if (kind === 'random' || kind === 'full') return drawnLadder(seed, known, kind === 'full');
  return fixedLadder(FIXED[kind], known);
}

/**
 * A receita com a escada da opção montada (a mesma receita quando não há opção: a lista à mão vale como está). Só quem
 * abre a partida chama, com a semente dela; de novo com a mesma semente, dá a mesma lista.
 */
export function resolveGunGame(recipe: MatchRecipe, seed: number): MatchRecipe {
  const kind = recipe.gunGame?.ladder;
  if (kind === undefined || recipe.weapons?.ladder === undefined) return recipe;
  return { ...recipe, weapons: { ...recipe.weapons, ladder: buildLadder(kind, seed) } };
}
