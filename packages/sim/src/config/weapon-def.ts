import type { FigureGrip } from '@boboforces/format';

/**
 * O que é uma arma (os códigos, os slots, os jeitos de atirar e a ficha `WeaponDef`), separado das fichas: `weapons.ts`
 * (M2 e M10) e `weapons-m14.ts` (M14) importam daqui. Quem usa importa de `weapons.ts`, que reexporta tudo.
 */

/** Como a arma dispara (`WeaponDef.fire`). */
export const WEAPON_FIRE = {
  /** Hitscan de 1 raio. */
  bullet: 0,
  /** Hitscan de `pellets` raios num cone fixo; o dano soma por alvo (um item de dano por alvo e por tiro). */
  pellets: 1,
  /**
   * Projétil que explode no contato (foguete, reto; fase 1b). Com `projectileGravity`, em arco: a bola de tinta e, M10,
   * a granada do lança-granadas.
   */
  projectile: 2,
  /** Golpe à frente até `meleeRangeM` (faca). */
  melee: 3,
  /** Arremesso com gravidade, quica e explode no pavio (granada; fase 1b). */
  thrown: 4,
  /**
   * M10 (fase 7): virote (besta): projétil com gravidade que acerta o corpo como bala (a parte vale: cabeça, membros) e,
   * no bloco, crava (o evento `projectile` `stick`; o render mostra o virote preso por alguns segundos, sem mexer no
   * mundo). Não explode.
   */
  bolt: 5,
} as const;
export type WeaponFire = (typeof WEAPON_FIRE)[keyof typeof WEAPON_FIRE];

/**
 * Slots do loadout, na ordem do `InputFrame.weapon` (gameplay.md §4.1: primária, pistola, faca e 2 granadas). São
 * `WEAPON_SLOT_COUNT` do input (4); os arrays por slot da sim têm esse passo.
 */
export const WEAPON_SLOT = { primary: 0, secondary: 1, melee: 2, throwable: 3 } as const;

/** Código estável de cada arma (= índice em `WEAPONS` nas do M2; as do M10 em `WEAPONS_M10`, as do M14 em `WEAPONS_M14`). */
export const WEAPON_CODE = {
  rifle: 0,
  pistol: 1,
  smg: 2,
  shotgun: 3,
  sniper: 4,
  rocket: 5,
  knife: 6,
  grenade: 7,
  lmg: 8,
  // M10 (fases 6 e 7): as armas novas, depois das armas de modo e das raridades do Royale (9 a 26).
  dmr: 27,
  revolver: 28,
  autoShotgun: 29,
  crossbow: 30,
  grenadeLauncher: 31,
  // M14 (#91): o arsenal novo.
  burstRifle: 32,
  heavyRifle: 33,
  ricochetRifle: 34,
  rapidSmg: 35,
  drumSmg: 36,
  beamSmg: 37,
  autoPistol: 38,
  pocketShotgun: 39,
  doubleShotgun: 40,
  airCannon: 41,
  chargeSniper: 42,
  minigun: 43,
  miniRocket: 44,
  stickyLauncher: 45,
  hammer: 46,
  boomerang: 47,
} as const;
export type WeaponCode = (typeof WEAPON_CODE)[keyof typeof WEAPON_CODE];

/**
 * Categoria exibida ("Rattler · Fuzil") e usada pela IA para o alcance preferido. M10: uma por arma nova (a categoria
 * é o tipo da arma no HUD e no card do bot: "só escopeta" e "só escopeta automática" não se confundem). M14: as armas
 * novas REUSAM uma categoria (a classe que rege a IA, o coice e as regras); o tipo que o jogador lê ("Fuzil de rajada",
 * "Marreta") é um texto por arma (`weapon.label.<id>`), e a categoria é a reserva dele.
 */
export type WeaponCategory =
  | 'pistol'
  | 'smg'
  | 'rifle'
  | 'shotgun'
  | 'sniper'
  | 'explosive'
  | 'melee'
  | 'throwable'
  | 'lmg'
  | 'dmr'
  | 'revolver'
  | 'autoShotgun'
  | 'crossbow'
  | 'launcher';

export interface WeaponDef {
  /** ID de conteúdo sem prefixo (`weapon:rifle`). Nunca muda. */
  readonly id: string;
  /** Código numérico estável (índice em `WEAPONS`). */
  readonly code: number;
  /** Slot do loadout em que a arma vive (`WEAPON_SLOT`). */
  readonly slot: number;
  readonly category: WeaponCategory;
  readonly fire: WeaponFire;
  /**
   * Dano no tronco a até `falloffStartM` (por chumbo na escopeta; o golpe de frente na faca; o acerto direto no
   * foguete). Explosões usam `blastDamage`.
   */
  readonly damage: number;
  /** Multiplicador na cabeça (braços e pernas usam `PART_DAMAGE_MULTIPLIER`). 1 = sem bônus. */
  readonly headMultiplier: number;
  /** Cadência, tiros (ou golpes) por minuto. */
  readonly rpm: number;
  readonly automatic: boolean;
  /** Pente (na granada, quantas por vida). 0 = sem munição (faca). */
  readonly clipSize: number;
  /** Munição de reserva ao nascer (3 pentes, gameplay.md §4.1). */
  readonly reserve: number;
  /** Recarga do pente inteiro (s). */
  readonly reloadS: number;
  /**
   * Recarga por cartucho (s; escopeta 0,5): > 0 põe 1 cartucho a cada intervalo até encher, e atirar com algum no
   * pente interrompe. 0 = pente inteiro em `reloadS`.
   */
  readonly reloadPerRoundS: number;
  /** Dano cheio até aqui; cai em linha reta até `minDamage` em `falloffEndM`, e fica nisso depois. */
  readonly falloffStartM: number;
  readonly falloffEndM: number;
  readonly minDamage: number;
  /** Alcance máximo do hitscan (e do golpe na faca: `meleeRangeM`). */
  readonly rangeM: number;
  /** Chumbos por tiro (1 fora da escopeta) e o meio-ângulo do cone fixo deles (graus). */
  readonly pellets: number;
  readonly pelletSpreadDeg: number;
  /** Meio-ângulo do cone de dispersão no quadril, parado (graus). */
  readonly hipSpreadDeg: number;
  /** Multiplicador da dispersão com o ADS completo (gameplay.md §3.4: 0,3x; a sniper quase zera). */
  readonly adsSpreadMul: number;
  /** Tempo para o ADS completo (0,2–0,35 s, gameplay.md §3.5); sair leva o mesmo. */
  readonly adsInS: number;
  /** Zoom do ADS completo (divide a tangente do FOV; a sniper tem 4x). */
  readonly adsZoom: number;
  /** Recuo vertical por tiro (graus, para cima) e teto acumulado. */
  readonly recoilKickDeg: number;
  readonly recoilMaxDeg: number;
  /**
   * Padrão horizontal fixo, "aprendível" (gameplay.md §4.1): o n-ésimo tiro da rajada desvia
   * `recoilPatternDeg · sen(n · 0,9)` para o lado, mais o ruído pequeno `recoilYawNoiseDeg` (uniforme em ±).
   */
  readonly recoilPatternDeg: number;
  readonly recoilYawNoiseDeg: number;
  /** Depois de parar de atirar por este tempo, o recuo volta ao centro nesta velocidade (graus/s). */
  readonly recoilRecoverDelayS: number;
  readonly recoilRecoverDegPerS: number;
  /**
   * Força do golpe que mata (m/s, `KillEvent.force`): o render joga as partes do bobo que se desmonta nessa
   * velocidade, na direção do golpe. Cosmético (não mexe em nada da sim).
   */
  readonly killForce: number;
  /**
   * Empunhadura do boneco (#56, PLANO do porte §B3): escolhe a postura da tabela de jogo (`figurePosture`), que dá a
   * pose de 3ª pessoa e as hitboxes. Só existem pistola, fuzil e sniper: as armas novas usam a mais parecida (SMG,
   * escopeta, foguete e LMG: fuzil; faca e granada: pistola, uma mão).
   */
  readonly grip: FigureGrip;
  /** Faca: alcance do golpe (m) e o dano pelas costas (gameplay.md §4.3: 55 de frente, 100 pelas costas). */
  readonly meleeRangeM: number;
  readonly backstabDamage: number;
  /**
   * Projéteis (foguete e granada; fase 1b): velocidade de saída (m/s), gravidade (m/s²; 0 = reto), pavio (s; 0 =
   * explode no contato), explosão (dano no centro, raio em m, queda linear até 0 na borda) e a fração do autodano
   * (gameplay.md §5.1: 50%).
   */
  readonly projectileSpeed: number;
  readonly projectileGravity: number;
  readonly fuseS: number;
  readonly blastDamage: number;
  readonly blastRadiusM: number;
  readonly selfDamageMul: number;

  // --- M14 (#91): os jeitos novos de atirar. Cada campo tem um valor neutro (`WEAPON_BASE`): as armas de antes não
  // mudam. Quem os lê: `systems/weapon-acts.ts` (a rajada, o giro, a carga), `systems/weapons.ts` (o calor, o quique, o
  // atravessar), `systems/knockback.ts` (o empurrão) e `systems/projectile-acts.ts` (grudar e voltar).
  /**
   * Rajada: quantas balas saem por aperto do gatilho (1 = sem rajada). Com rajada, `rpm` é a cadência MÉDIA de quem
   * emenda uma rajada na outra (balas por minuto) e `burstRpm` a de dentro da rajada: a pausa entre a última bala de uma
   * e a primeira da outra é `burstPauseS(def)`.
   * Contrato (C): as balas que faltam moram num estado PRÓPRIO (não no `burstShots`, que é do desenho do recuo), zerado na
   * troca de arma e na morte.
   */
  readonly burstCount: number;
  readonly burstRpm: number;
  /**
   * Quique da bala: quantas vezes ela reflete no bloco (0 = para no 1º) e por quanto cada quique multiplica o dano.
   * Contrato (C): com o modificador Ricochete vale o MAIOR dos dois números de quiques, nunca a soma.
   */
  readonly bounces: number;
  readonly bounceDamageMul: number;
  /**
   * Calor, no lugar da recarga: cada tiro esquenta `heatPerShot` (0 a 1; 0 = arma com pente) e, `heatCoolDelayS` depois do
   * último, a arma esfria `heatCoolPerS` por segundo. O PENTE é o calor (o contrato da Big Brrt): `clipSize` =
   * `1 / heatPerShot` e a munição do pente = `(1 − calor) · clipSize`; no zero, trava por `reloadS` e volta fria. A
   * reserva é IGNORADA: a arma nunca acaba (o `reserve` fica maior que 0 só para ninguém a tomar por vazia). Sem estado
   * novo, e a HUD já lê o pente. Já vale na sim (`weapons.ts`, `heatCooled`), da Big Brrt à Hair Dryer.
   */
  readonly heatPerShot: number;
  readonly heatCoolPerS: number;
  readonly heatCoolDelayS: number;
  /**
   * Giro (s): com o gatilho apertado, o 1º tiro só sai depois de `spinUpS` (0 = na hora); solto, o giro cai de cheio a
   * zero em `spinDownS`, e quem aperta no meio só espera o que falta. Contrato (C): mirar (ADS) mantém girando.
   */
  readonly spinUpS: number;
  readonly spinDownS: number;
  /**
   * Carga (s): segurar enche em `chargeS` e soltar atira; o dano no tronco vai de `chargeMinDamage` (sem carga) a
   * `damage` (cheia), em linha reta. 0 = atira ao apertar. Contrato (C): segurar cheia não tem limite; a carga é um
   * estado PRÓPRIO (não o `cookTicks`, que é da granada), com um campo para a HUD na view e na rede.
   */
  readonly chargeS: number;
  readonly chargeMinDamage: number;
  /** A bala (ou o bumerangue) atravessa os bobos e só para no bloco; cada bobo leva o dano uma vez por passada. */
  readonly pierce: boolean;
  /**
   * Empurrão (m/s somados à velocidade): em quem leva o tiro, na direção do golpe, e em quem atira, na direção contrária
   * à da mira (o canhão de ar no chão joga você para cima). Contrato (C): é POR TIRO, não por chumbo; cai em linha reta
   * até 0 no `rangeM`; e não vale em aliado sem fogo amigo.
   */
  readonly knockbackMps: number;
  readonly selfKnockbackMps: number;
  /**
   * Gruda no 1º contato (bloco ou bobo) e explode depois disto (s). 0 = explode no contato (ou no `fuseS`). Contrato (C):
   * grudar não fere; na explosão, o bobo em que está grudado leva `damage` e os outros a área (`blastDamage`), nunca
   * os dois.
   */
  readonly stickFuseS: number;
  /**
   * O projétil volta para a mão de quem jogou (bumerangue). Contrato (C): `returns` manda sobre o `fire` (o ataque é o
   * arremesso, não o golpe); `rangeM` é a distância da ida; o arremesso solta só o evento `projectile` de lançamento,
   * nunca o `melee`; e com a arma fora da mão não há ataque nenhum.
   */
  readonly returns: boolean;
}

/** Valores neutros das armas que não usam um campo (chumbos, faca, projétil). */
export const WEAPON_BASE = {
  reloadPerRoundS: 0,
  pellets: 1,
  pelletSpreadDeg: 0,
  meleeRangeM: 0,
  backstabDamage: 0,
  projectileSpeed: 0,
  projectileGravity: 0,
  fuseS: 0,
  blastDamage: 0,
  blastRadiusM: 0,
  selfDamageMul: 0,
  // M14
  burstCount: 1,
  burstRpm: 0,
  bounces: 0,
  bounceDamageMul: 1,
  heatPerShot: 0,
  heatCoolPerS: 0,
  heatCoolDelayS: 0,
  spinUpS: 0,
  spinDownS: 0,
  chargeS: 0,
  chargeMinDamage: 0,
  pierce: false,
  knockbackMps: 0,
  selfKnockbackMps: 0,
  stickFuseS: 0,
  returns: false,
} as const;

/** Sem queda de dano (sniper, foguete, faca, granada). */
export const NO_FALLOFF = 1e9;

/** M14: a pausa (s) entre a última bala de uma rajada e a primeira da próxima, para a média ser a do `rpm`. */
export function burstPauseS(def: WeaponDef): number {
  if (def.burstCount <= 1 || def.burstRpm <= 0) return 60 / def.rpm;
  return (def.burstCount * 60) / def.rpm - ((def.burstCount - 1) * 60) / def.burstRpm;
}
