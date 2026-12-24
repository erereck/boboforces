import type { MovementProfile } from './movement.ts';
import { METRICS } from './metrics.ts';
import { WEAPON_CODE } from './weapons.ts';

/**
 * Zumbi do teste de estresse do M1 (tecnico.md §24.1: "24 zumbis"; gameplay.md, Bobo Zombies). Corpo e hitboxes do
 * bobo, sem arma: persegue pelo caminho e bate de perto. Os números são da onda 1 do Bobo Zombies (100 de vida,
 * andando) e servem ao bench; o modo de verdade (ondas, especiais, barricadas) é do M3 e lê estes mesmos campos.
 */
export const ZOMBIE_RULES = {
  /** Vida (onda 1). */
  hp: 100,
  /** Dano do golpe no tronco (4 golpes derrubam um bobo de 100 de vida). */
  meleeDamage: 25,
  /** Alcance do golpe: distância no plano entre os centros (0,6 m de corpos encostados + o braço). */
  meleeRangeM: 1.1,
  /** Meio-ângulo do golpe à frente (graus): o zumbi precisa estar virado para o alvo. */
  meleeHalfAngleDeg: 60,
  /** Diferença máxima de altura entre os pés (m) para o golpe alcançar. */
  meleeMaxDy: 1.0,
  /** Intervalo entre golpes, s. */
  meleeIntervalS: 1.0,
  /** Força do golpe que mata (m/s): o render joga as partes nessa direção. */
  meleeForce: 3,
  /** Tempo morto até voltar (num dos spawns mais longe dos bobos). */
  respawnS: 2,
} as const;

/**
 * Movimento do zumbi: o mesmo integrador do bobo com números de "arrastar os pés" (mais lento que o andar do bobo, para
 * dar para correr dele), sem deslize nem dano de queda. Não corre: `sprint` = `walk` (o corredor do M3 é outro perfil).
 */
export const MOVEMENT_ZOMBIE: MovementProfile = {
  // Não é perfil de partida (regra `movement` da receita): é o corpo do zumbi.
  id: 'custom',
  walk: 3.4,
  sprint: 3.4,
  crouch: 2.0,
  accel: 30,
  airControl: 0.3,
  friction: 12,
  jump: METRICS.jumpHeight,
  gravity: 20,
  mantleHeight: 1.5,
  coyoteS: 0.1,
  jumpBufferS: 0.1,
  sprintFireDelayS: 0,
  adsMoveMul: 1,
  fallDamage: false,
  bhop: false,
  wallJump: false,
  doubleJump: false,
};

/**
 * M3 (fase 2a): o Bobo Zombies (GDD §4.1.5; gameplay.md "Bobo Zombies"). As fórmulas das ondas e os tempos do diretor.
 * Z1 (19/12/2026): as ondas começam numa rampa ("segunda rodada já tem muito zumbi"; no robô das ondas,
 * `local/z1/medir-ondas.ts`, o jogador sozinho de pistola caía na 2ª onda em 15 de 16 partidas: os 14 zumbis saíam em
 * 8 s e chegavam juntos). A regra: a rampa vai da 1ª onda até a última da partida, no máximo a `rampUntil` (o
 * Relâmpago acaba na 5ª, a Curta e o Sem fim na 10ª; `zombieRampUntil`). Nela, o total da onda (`waveRamp`) e a
 * subida da vida (`hpRamp`) valem só uma parte da conta do GDD, os zumbis saem de 2 s em 2 s até 0,6 s e o teto de
 * vivos ao mesmo tempo vai de 4 a 22 (sozinho). Na última onda da rampa, a conta do GDD inteira (o total, a vida e o
 * ritmo de antes); depois dela, o GDD (vida × 1,1 por onda) e o teto subindo 6 por onda até o pool do aparelho. O
 * intervalo entre as ondas, a rampa e o teto são escolhas minhas (revisáveis); a conta das ondas e da vida é a do GDD.
 */
export const ZOMBIES_MODE = {
  /** Antes da 1ª onda (depois da contagem) e entre as ondas, s. */
  firstWaveS: 5,
  intermissionS: 10,
  /**
   * Um zumbi novo a cada tanto, s (enquanto a onda ainda tem zumbis para soltar, há lugar no pool e abaixo do teto de
   * vivos). Z1: `spawnStartS` na 1ª onda, em linha reta até `spawnMinS` (o ritmo de antes) na última onda da rampa e
   * dali em diante: na Curta, 2, 1,84, 1,69… 0,6 s. 2 s dão tempo de derrubar um zumbi de pistola antes do próximo
   * chegar (antes, 0,6 s desde a 1ª onda).
   */
  spawnStartS: 2,
  spawnMinS: 0.6,
  /**
   * Total da onda = (base + porOnda × onda) × rampa × (1 + porHumano × (humanos − 1)) × quantidade. Z1: a rampa
   * (`waveRamp`) é `rampStart` na 1ª onda e sobe pelo quadrado do caminho até 1 na última onda da rampa. Sozinho, na
   * Curta e no Sem fim: 6, 8, 10, 13, 17, 21, 26, 31, 38 e 46 (antes 10, 14, 18…, 46); no Relâmpago, 6, 8, 12, 18 e 26
   * (a 1ª e a 2ª como no gênero, 6 e 8, crescendo mais da 4ª–5ª).
   */
  baseCount: 6,
  perWave: 4,
  perExtraHuman: 0.5,
  rampStart: 0.55,
  /** A última onda da rampa, no máximo (a da partida, se ela acaba antes: `zombieRampUntil`). */
  rampUntil: 10,
  /**
   * Z1: o teto de zumbis vivos ao mesmo tempo (`zombieMaxAlive`), sozinho: de `aliveBase` na 1ª onda, em linha reta,
   * até `aliveRampEnd` na última onda da rampa; depois, `aliveLatePerWave` a mais por onda. Tudo × (1 + porHumano ×
   * (humanos − 1)) × quantidade, e o pool do aparelho por cima. Na Curta e no Sem fim, sozinho: 4, 6, 8, 10, 12… 22 na
   * 10ª, 28, 34, 40 (o pool do `pcSplit`) na 13ª, 58 na 16ª e o pool do PC (60) na 17ª. O que passa do teto espera um cair. Antes, só
   * o pool (60 no PC): a onda 2 punha os 14 de uma vez.
   */
  aliveBase: 4,
  aliveRampEnd: 22,
  aliveLatePerWave: 6,
  /**
   * Vida: base + porOnda × (onda − 1) × rampa da vida até a onda `linearUntil`; depois × `growth` por onda. Z1: a
   * rampa da vida (`hpRamp`) é própria, mais baixa que a da contagem: `hpRampStart` na 1ª onda e o quadrado do caminho
   * até 1 na última da rampa, para as primeiras ondas não passarem dos pontos de quebra da pistola (25 de dano, 37,5
   * na cabeça) e da faca (55): na Curta, 100, 107, 117, 136, 167, 213, 280, 371, 489 e 640 (a 2ª onda ainda cai com 5
   * tiros no tronco, 3 na cabeça e 2 facadas; antes 100, 160, 220…, 640); da 10ª em diante, igual.
   */
  hpBase: 100,
  hpPerWave: 60,
  hpRampStart: 0.1,
  hpLinearUntil: 10,
  hpGrowth: 1.1,
  /** Andando até a onda `runnersFrom − 1`, misto até `allRunFrom − 1`, todos correndo dali em diante. */
  runnersFrom: 5,
  allRunFrom: 10,
  /** O zumbi nasce a pelo menos isto (m, no plano) de todo bobo vivo, se algum ponto deixar. */
  minSpawnDistM: 12,
  /** Pool quando a partida não diz (o teto do aparelho é do `game`). */
  poolDefault: 24,
} as const;

/**
 * M3 (fase 2b): os pontos do Bobo Zombies (GDD §4.1.5): por acerto que tira vida de um zumbi e o bônus do abate (na
 * cabeça e de faca valem mais). Tudo × a economia da partida. Começar com 500 é escolha minha (o GDD não diz).
 */
export const ZOMBIE_POINTS = {
  start: 500,
  hit: 10,
  kill: 60,
  headshotKill: 100,
  knifeKill: 130,
} as const;

/**
 * M3 (fase 2c): caído e reviver (GDD §4.1.5; gameplay.md §5.4). O bobo que levaria o golpe final cai: rasteja só com a
 * pistola e não toma mais dano; sangra até morrer em `bleedS`; um colega de pé segurando o usar por `reviveS` a até
 * `reviveRangeM` levanta ele com uma parte da vida. Sem ninguém de pé para ajudar, gasta um "levanta sozinho" e volta
 * em `selfReviveS`. Os 4 s do levanta sozinho e a metade da vida são escolhas minhas.
 */
export const ZOMBIES_DOWN = {
  bleedS: 30,
  reviveS: 3,
  reviveRangeM: 1.5,
  selfReviveS: 4,
  revivedHpFrac: 0.5,
  /**
   * M13 (Q1a): o "levanta sozinho" não devolve o bobo com o zumbi em cima (o playtest caiu de novo na hora: "Caiu 4,
   * Levantou 0"). Ao levantar sozinho: `selfUpGraceS` sem dano de ninguém (atirar não acaba com ela, ao contrário da
   * proteção do nascer); os zumbis a até `selfUpPushM` (no plano, até 1,5 m de altura) voam para trás a
   * `selfUpPushSpeed` m/s (e `selfUpPushUp` para cima) e só golpeiam de novo depois de `selfUpStunS`.
   */
  selfUpGraceS: 2,
  selfUpPushM: 2.5,
  selfUpPushSpeed: 7,
  selfUpPushUp: 4,
  selfUpStunS: 1.5,
} as const;

/** M3 (fase 2c): rastejando (caído): 1 m/s, sem pulo nem escalada. */
export const MOVEMENT_DOWNED: MovementProfile = {
  ...MOVEMENT_ZOMBIE,
  walk: 1,
  sprint: 1,
  crouch: 1,
  jump: 0,
  mantleHeight: 0,
};

/**
 * O tipo de cada zumbi (`SimState.zombieType`): M3 (fase 2a) o que anda e o que corre; fase 3b os especiais (GDD
 * §4.1.5): Sprinter (rápido, pouca vida), Chonker (maior; explode em gosma ao morrer), Spitter (cospe) e o chefão Mega
 * Bobo (1,8× maior).
 */
export const ZOMBIE_TYPE = { walker: 0, runner: 1, sprinter: 2, chonker: 3, spitter: 4, boss: 5 } as const;

/** M3 (fase 3b): o que muda por tipo: vida (× a da onda), escala do corpo (e da hitbox) e o golpe. */
export interface ZombieKind {
  readonly hpMul: number;
  readonly scale: number;
  readonly damage: number;
  readonly rangeM: number;
  readonly intervalS: number;
}

/**
 * M3 (fase 3b): os tipos, no índice do `ZOMBIE_TYPE`. O que anda e o que corre são o zumbi do M1 (`ZOMBIE_RULES`); os
 * números dos especiais são escolhas minhas (revisáveis). A vida do chefão é `bossHpPerHuman` × humanos (não a da onda).
 */
export const ZOMBIE_KINDS: readonly ZombieKind[] = [
  { hpMul: 1, scale: 1, damage: 25, rangeM: 1.1, intervalS: 1 },
  { hpMul: 1, scale: 1, damage: 25, rangeM: 1.1, intervalS: 1 },
  { hpMul: 0.5, scale: 0.9, damage: 20, rangeM: 1.1, intervalS: 0.8 },
  { hpMul: 1.6, scale: 1.3, damage: 30, rangeM: 1.3, intervalS: 1.2 },
  { hpMul: 0.9, scale: 1, damage: 20, rangeM: 1.1, intervalS: 1 },
  { hpMul: 1, scale: 1.8, damage: 60, rangeM: 1.8, intervalS: 1.5 },
];

/**
 * M3 (fase 3b): quando os especiais aparecem (da onda `*From` em diante, com a chance por zumbi solto), o chefão (uma
 * vez a cada `bossEvery` ondas), a gosma do Chonker e o cuspe do Spitter. Escolhas minhas (revisáveis).
 */
export const ZOMBIE_SPECIALS = {
  sprinterFrom: 3,
  sprinterChance: 0.08,
  chonkerFrom: 4,
  chonkerChance: 0.07,
  spitterFrom: 6,
  spitterChance: 0.07,
  bossEvery: 5,
  bossHpPerHuman: 3000,
  /** Gosma do Chonker: dano no centro e raio (m). */
  gooDamage: 40,
  gooRadiusM: 3,
  /** Cuspe do Spitter: dano no acerto, velocidade (m/s), espera entre cuspes (s) e alcance para cuspir (m). */
  spitDamage: 20,
  spitSpeed: 12,
  spitCooldownS: 3,
  spitRangeM: 15,
} as const;

/** M3 (fase 3b): o Sprinter (mais rápido que o bobo correndo, por pouco). */
export const MOVEMENT_ZOMBIE_SPRINTER: MovementProfile = { ...MOVEMENT_ZOMBIE, walk: 6.4, sprint: 6.4, accel: 45 };

/** M3 (fase 3b): o Chonker e o chefão (devagar). */
export const MOVEMENT_ZOMBIE_SLOW: MovementProfile = { ...MOVEMENT_ZOMBIE, walk: 2.7, sprint: 2.7 };

/** M3 (fase 2a): o zumbi que corre (da onda 5 em diante, e o último de cada onda). Mais rápido que o andar do bobo. */
export const MOVEMENT_ZOMBIE_RUNNER: MovementProfile = { ...MOVEMENT_ZOMBIE, walk: 5.2, sprint: 5.2, accel: 40 };

/**
 * Z1: a última onda da rampa da partida: a última onda dela (o Relâmpago, 5), no máximo a `rampUntil` (a Curta e o Sem
 * fim, 10); 0 = sem a rampa (`SimConfig.zombieRamp: false`, os benches: as ondas de antes do Z1).
 */
export function zombieRampUntil(waves: number, ramp = true): number {
  if (!ramp) return 0;
  return waves > 0 ? Math.min(ZOMBIES_MODE.rampUntil, waves) : ZOMBIES_MODE.rampUntil;
}

/** Z1: onde a onda `wave` está na rampa que acaba na `until`: 0 na 1ª, 1 na `until` e depois (sem rampa, 1). */
function rampPos(wave: number, until: number): number {
  if (until <= 1 || wave >= until) return 1;
  return (Math.max(1, wave) - 1) / (until - 1);
}

/**
 * Z1: a rampa da contagem (0..1): `rampStart` na 1ª onda, subindo pelo quadrado do caminho até 1 na `until` (e 1 dali
 * em diante). O quadrado deixa as primeiras ondas perto umas das outras e acelera perto do fim da rampa.
 */
export function waveRamp(wave: number, until: number = ZOMBIES_MODE.rampUntil): number {
  const k = rampPos(wave, until);
  return ZOMBIES_MODE.rampStart + (1 - ZOMBIES_MODE.rampStart) * k * k;
}

/** Z1: a rampa da subida da vida (0..1), como a da contagem, mas a partir de `hpRampStart`. */
export function hpRamp(wave: number, until: number = ZOMBIES_MODE.rampUntil): number {
  const k = rampPos(wave, until);
  return ZOMBIES_MODE.hpRampStart + (1 - ZOMBIES_MODE.hpRampStart) * k * k;
}

/** O multiplicador dos humanos a mais (a contagem e o teto de vivos): 1 sozinho, 1,5 em 2, 2,5 em 4. */
function humansMul(humans: number): number {
  return 1 + ZOMBIES_MODE.perExtraHuman * (Math.max(1, humans) - 1);
}

/** Quantos zumbis a onda `wave` (1..) solta, com a rampa que acaba na `until` (Z1; 0 = sem rampa, a conta do GDD). */
export function zombiesInWave(
  wave: number,
  humans: number,
  quantity: number,
  until: number = ZOMBIES_MODE.rampUntil,
): number {
  const Z = ZOMBIES_MODE;
  const base = (Z.baseCount + Z.perWave * wave) * waveRamp(wave, until);
  return Math.max(1, Math.round(base * humansMul(humans) * quantity));
}

/** Vida dos zumbis da onda `wave` (1..), com o multiplicador da partida e a rampa da vida até a `until` (Z1). */
export function zombieWaveHp(wave: number, hpMul: number, until: number = ZOMBIES_MODE.rampUntil): number {
  const Z = ZOMBIES_MODE;
  const w = Math.min(Math.max(1, wave), Z.hpLinearUntil);
  const linear = Z.hpBase + Z.hpPerWave * (w - 1) * hpRamp(w, until);
  const grown = wave > Z.hpLinearUntil ? linear * Z.hpGrowth ** (wave - Z.hpLinearUntil) : linear;
  return Math.max(1, Math.round(grown * hpMul));
}

/** Z1: de quanto em quanto tempo (s) a onda `wave` (1..) solta um zumbi (sem a rampa, `until` 0: o ritmo de antes). */
export function zombieSpawnIntervalS(wave: number, until: number = ZOMBIES_MODE.rampUntil): number {
  const Z = ZOMBIES_MODE;
  const k = rampPos(wave, until);
  return k >= 1 ? Z.spawnMinS : Z.spawnStartS + (Z.spawnMinS - Z.spawnStartS) * k;
}

/**
 * Z1: quantos zumbis da onda `wave` (1..) ficam em jogo ao mesmo tempo, no máximo (o pool do aparelho vale por cima;
 * sem a rampa, `until` 0, não há teto: quem chama não pergunta).
 */
export function zombieMaxAlive(
  wave: number,
  humans: number,
  quantity: number,
  until: number = ZOMBIES_MODE.rampUntil,
): number {
  const Z = ZOMBIES_MODE;
  const end = Math.max(1, until);
  const solo =
    wave <= end
      ? Z.aliveBase + (Z.aliveRampEnd - Z.aliveBase) * rampPos(wave, until)
      : Z.aliveRampEnd + Z.aliveLatePerWave * (wave - end);
  return Math.max(1, Math.floor(solo * humansMul(humans) * quantity));
}

/**
 * Z1: o bônus do abate de zumbi (`base`: `ZOMBIE_POINTS.kill`, `headshotKill` ou `knifeKill`) na onda `wave`: ÷ a rampa da
 * contagem, em dezenas. A onda da rampa tem menos zumbis; cada abate vale mais, e a onda paga em abates quase o mesmo
 * que a do GDD (sozinho até a 5ª, ~5.400 pontos de abate, contra ~5.100 de antes). Na Curta, o abate comum vale 110,
 * 110, 100, 100, 90, 90, 80, 70, 70 e 60; da última onda da rampa em diante (e sem a rampa), os 60 do GDD.
 */
export function zombieKillBonus(base: number, wave: number, until: number = ZOMBIES_MODE.rampUntil): number {
  return Math.round(base / waveRamp(wave, until) / 10) * 10;
}

/**
 * M6 (fase 6b): a Horda armada (`zombies.variant: 'armed'`): as ondas são de soldados (os bots do time 1, com a IA do
 * Warfare) no lugar dos zumbis. Os números são escolhas minhas (revisáveis): o soldado atira de longe, então a onda é
 * menor e entra aos poucos.
 */
export const HORDE = {
  /** O total da onda é o dos zumbis vezes isto (no mínimo `minCount`). */
  countMul: 0.5,
  minCount: 2,
  /** Soldados em jogo ao mesmo tempo: base + por onda + por humano a mais (no máximo os bots do time 1). */
  aliveBase: 2,
  alivePerWave: 0.5,
  alivePerHuman: 2,
  /** Um soldado novo a cada tanto, s. */
  spawnIntervalS: 1.5,
  /** A vida cresce isto por onda (vezes o `hpMul` da partida). */
  hpPerWave: 0.1,
  /** As primárias da horda na ordem em que liberam: 2 na 1ª onda e mais uma a cada `unlockEvery` ondas. */
  primaries: [WEAPON_CODE.smg, WEAPON_CODE.rifle, WEAPON_CODE.shotgun, WEAPON_CODE.lmg, WEAPON_CODE.sniper],
  unlockEvery: 2,
  /** A granada da horda só a partir desta onda (antes, o slot dela fica vazio). */
  grenadesFrom: 3,
} as const;

/**
 * M6 (fase 6b): quantos soldados a onda `wave` (1..) da Horda armada solta. Z1: sem a rampa dos zumbis (`until` 0, o
 * padrão: a Horda conta como antes do Z1, 5, 7, 9, 11, 13…; a queixa era dos zumbis).
 */
export function hordeInWave(wave: number, humans: number, quantity: number, until = 0): number {
  return Math.max(HORDE.minCount, Math.round(zombiesInWave(wave, humans, quantity, until) * HORDE.countMul));
}

/** M6 (fase 6b): quantos soldados ficam em jogo ao mesmo tempo na onda `wave` (`pool` = os bots do time 1). */
export function hordeMaxAlive(wave: number, humans: number, pool: number): number {
  const H = HORDE;
  const n = H.aliveBase + H.alivePerWave * (Math.max(1, wave) - 1) + H.alivePerHuman * (Math.max(1, humans) - 1);
  return Math.min(pool, Math.max(1, Math.floor(n)));
}

/** M6 (fase 6b): o multiplicador da vida do soldado da onda `wave`. */
export function hordeHpMul(wave: number, hpMul: number): number {
  return (1 + HORDE.hpPerWave * (Math.max(1, wave) - 1)) * hpMul;
}

/** Chance de um zumbi da onda `wave` correr: 0 até a 4, cresce até a 9, 1 da 10 em diante. */
export function runnerChance(wave: number): number {
  const Z = ZOMBIES_MODE;
  if (wave < Z.runnersFrom) return 0;
  if (wave >= Z.allRunFrom) return 1;
  return (wave - Z.runnersFrom + 1) / (Z.allRunFrom - Z.runnersFrom + 1);
}

/**
 * M3 (fase 3d): janelas com barricada e portas pagas (GDD §4.1.5, gameplay.md §8.7). 6 tábuas; o zumbi do lado de fora
 * arranca 1 a cada 1,5 s (o chefão, todas de uma vez); o bobo do lado de dentro segurando o usar repõe 1 por
 * `repairS`, com 10 pontos por tábua até 50 por onda. A porta abre com o usar (na borda) a até `doorReachM` dela, se
 * o bobo tem os pontos. O tempo do conserto, os alcances e as medidas da caixa são escolhas minhas (revisáveis).
 */
export const ZOMBIE_BARRICADES = {
  planks: 6,
  tearS: 1.5,
  repairS: 1,
  repairPoints: 10,
  repairPointsPerWave: 50,
  /** Do plano da janela até o centro do zumbi, do lado de fora, para arrancar (m). */
  tearReachM: 0.9,
  /** Do plano da janela até o centro do bobo, do lado de dentro, para consertar (m). */
  repairReachM: 1.5,
  /** Folga além da meia largura do vão, no plano da parede (m). */
  sideSlackM: 0.4,
  /** Da caixa da porta até o centro do bobo, no plano, para comprar (m). */
  doorReachM: 1.5,
  /** Espessura da caixa das tábuas e altura padrão do vão (m). */
  thicknessM: 0.2,
  heightM: 2,
} as const;

/**
 * M3 (fase 4a): as armas na parede do Bobo Zombies (GDD §4.1.5: 500–1500). O bobo de pé na frente da arma (até
 * `wallReachM` da parede e `wallSideM` do centro, de lado) aperta o usar: arma nova vai para o slot da primária com
 * munição cheia; a que ele já tem recarrega pente e reserva por `ammoCostFrac` do preço. Escolhas minhas (revisáveis),
 * como o equipamento do começo: no Zombies o humano nasce com a pistola, a faca e 2 granadas (a primária vem da parede
 * ou da caixa); os bots de apoio continuam com a primária do loadout.
 */
export const ZOMBIE_SHOP = {
  wallReachM: 1.5,
  wallSideM: 0.9,
  ammoCostFrac: 0.5,
  /**
   * Z1 (19/12/2026): a reserva da pistola do humano no Bobo Zombies (fora da Horda Armada), no nascer e na munição
   * cheia do drop: a da tabela (36, 3 pentes) não chegava ao fim da 2ª onda (as ondas 1 e 2 pedem 64 tiros no tronco;
   * no robô, o jogador de pistola ficava 44 s da onda 2 sem bala). 96 = 8 pentes, perto do gênero (8 + 80).
   */
  pistolReserve: 96,
} as const;

/**
 * M3 (fase 4b): a Caixa Misteriosa (GDD §4.1.5): 950 pontos; gira `rollS` e oferece uma primária sorteada por
 * `offerS` (só quem pagou pega, com o usar); depois de `moveAfterMin`..`moveAfterMax` usos sorteados, sai o ursinho:
 * devolve os pontos e a caixa muda para outra posição. Tempos, alcance e a contagem do ursinho são escolhas minhas.
 */
export const ZOMBIE_BOX = {
  cost: 950,
  rollS: 4,
  offerS: 10,
  reachM: 1.6,
  sideM: 1.1,
  moveAfterMin: 4,
  moveAfterMax: 8,
} as const;

/** M3 (fase 4b): fases da caixa (`MapObjects.boxState[BOX.phase]`). */
export const BOX_PHASE = { idle: 0, rolling: 1, offering: 2 } as const;

/**
 * M3 (fase 4c): as vantagens do Bobo Zombies (GDD §4.1.5, nomes provisórios): bits de `SimState.perks`. Chonky Cola
 * (vida 150), Speedy Soda (recarga na metade do tempo) e Buddy Brew (levanta o colega na metade do tempo); perdidas ao
 * cair. Preços dentro dos 1500–3000 do GDD (escolhas minhas, revisáveis).
 */
export const PERK = { chonky: 1, speedy: 2, buddy: 4 } as const;

/** M3 (fase 4c): ID de cada vantagem (no mapa e na tabela de textos), na ordem dos bits. */
export const PERK_IDS = ['chonky', 'speedy', 'buddy'] as const;
export type PerkId = (typeof PERK_IDS)[number];

export const ZOMBIE_PERKS = {
  chonkyHpMul: 1.5,
  speedyReloadMul: 0.5,
  buddyReviveMul: 0.5,
  /** Na frente da máquina (m) e de lado. */
  reachM: 1.5,
  sideM: 0.8,
  /** Caixa da máquina: largura, altura e fundo (m). */
  widthM: 1,
  heightM: 2,
  depthM: 0.8,
} as const;

/** O bit de uma vantagem pelo ID (-1 = desconhecida). */
export function perkBit(id: string): number {
  const i = (PERK_IDS as readonly string[]).indexOf(id);
  return i < 0 ? -1 : 1 << i;
}

/**
 * M3 (fase 4d): os drops do Bobo Zombies (GDD §4.1.5): chance de 2% por zumbi abatido por um bobo, até 4 por onda; o
 * drop fica `lifeS` no chão e qualquer bobo de pé pega passando por cima. Munição cheia (todos os bobos), bomba (mata
 * os zumbis em jogo; `nukePoints` para quem pegou), pontos em dobro e insta-kill por `effectS` (o chefão não morre
 * de uma vez), carpinteiro (todas as janelas cheias; `carpenterPoints` para quem pegou). Tempos e pontos: os do gênero
 * (escolhas minhas, revisáveis).
 */
export const ZOMBIE_DROPS = {
  chance: 0.02,
  perWave: 4,
  lifeS: 30,
  effectS: 30,
  nukePoints: 400,
  carpenterPoints: 200,
} as const;

/**
 * M3 (fase 4e): o peso do Desmontador no sorteio da caixa (cada primária do M2 pesa 1: ~5% por giro). M14: era 0,35; com as
 * armas novas na caixa (`BOX_POOL`), 0,67 dá os mesmos 5%.
 */
export const ZOMBIE_WONDER_WEIGHT = 0.67;
