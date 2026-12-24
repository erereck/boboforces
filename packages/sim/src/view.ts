import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import type { ControlPointsView } from './systems/domination.ts';
import type { LadderView } from './systems/gun-game.ts';
import type { OwnerView } from './systems/owner.ts';
import type { NavGrid } from '@boboforces/nav';
import type { BlockRegistry, StaticColliders, WorldGrid } from '@boboforces/world';
import type { MatchMods } from './context.ts';

/**
 * Leitura do estado da sim para render, ui, audio, ai e input (tecnico.md §4.4: "o 3D só lê o estado").
 * Struct-of-arrays com capacidade fixa (`capacity` = MAX_ENTITIES): os arrays são da sim, SOMENTE LEITURA para quem
 * consome, e continuam os mesmos objetos entre ticks (dá para guardar a referência). Iterar de 0 a `count - 1`
 * conferindo `alive[i]`.
 *
 * Posição = centro da base da AABB (os pés), em metros. Ângulos em radianos (convenção do shared: yaw 0 olha para -Z).
 * `prev*` é o estado do tick anterior: o render interpola com `alpha` do passo fixo.
 */
export interface SimView {
  readonly tick: number;
  readonly capacity: number;
  /** Maior índice em uso + 1. */
  readonly count: number;

  readonly alive: Uint8Array;
  readonly generation: Uint16Array;
  /** `ENTITY_KIND`. */
  readonly kind: Uint8Array;
  /** Time 0..3 ou `NO_TEAM`. */
  readonly team: Uint8Array;
  /** Bits de `ENTITY_FLAG`. */
  readonly flags: Uint32Array;
  /** Índice do controlador (0..3 humanos, 4.. bots) ou `NO_CONTROLLER`. */
  readonly controller: Int16Array;

  /** 3 por entidade (x, y, z). */
  readonly position: Float64Array;
  readonly prevPosition: Float64Array;
  readonly velocity: Float64Array;
  readonly yaw: Float64Array;
  readonly prevYaw: Float64Array;
  readonly pitch: Float64Array;
  readonly prevPitch: Float64Array;

  readonly health: Float32Array;
  /** M3 (fase 2a): o tipo de cada zumbi do Bobo Zombies (`ZOMBIE_TYPE`; 0 fora do modo). */
  readonly zombieType: Uint8Array;
  /** M3 (fase 3b): escala do corpo (o render desenha nela; a hitbox cresce junto). */
  readonly bodyScale: Float32Array;
  /**
   * M9 (fase 1b): a escala dos modificadores (Mini, Bots gigantes) de cada corpo, já apertada debaixo de teto baixo:
   * a das hitboxes, do olho e da mira da IA (`chaosScaleOf`). Multiplica o `bodyScale` no desenho. Derivada do estado
   * do fim do tick (fora do hash e do snapshot; o amigo online calcula a dele). 1 = normal.
   */
  readonly chaosScale: Float32Array;
  /** M3 (fase 4c): as vantagens de cada bobo no Bobo Zombies (bits de `PERK`). */
  readonly perks: Uint8Array;
  /** M3 (fase 2b): os pontos de cada bobo no Bobo Zombies (0 fora do modo). */
  readonly points: Int32Array;
  /** M14 (G): os abates já feitos no nível da escada do Gun Game (só passa de 0 com mais de 1 por nível). */
  readonly ladderKills: Uint8Array;
  /** M7 (fase 2): o colete (0..100) e o kit de desarme (0/1) do BoboStrike. */
  readonly armor: Uint8Array;
  readonly kit: Uint8Array;
  /** M7 (fase 6): os kits de cura do Bobo Royale (0..3) e a cura em curso, em ticks (0 = sem curar). */
  readonly heals: Uint8Array;
  readonly healTicks: Int32Array;
  /**
   * M3 (fase 2c): caído (`ENTITY_FLAG.downed`): ticks até sangrar ou levantar sozinho (`selfUp` 1) e o progresso do
   * reviver em ticks (0 = ninguém levantando).
   */
  readonly downTicks: Int32Array;
  readonly selfUp: Uint8Array;
  readonly reviveTicks: Int32Array;
  /** M2: código da arma na mão (`WEAPON_CODE`, índice em `WEAPONS`), ou `WEAPON_NONE` (zumbi). */
  readonly weapon: Uint8Array;
  /** M2: slot ativo do loadout (0..3: primária, pistola, faca, granada). */
  readonly slot: Uint8Array;
  /**
   * M2: loadout e munição por slot, `WEAPON_SLOT_COUNT` (4) por entidade: `loadout[e * 4 + s]` é o código da arma
   * do slot `s` (`WEAPON_NONE` = vazio), `slotClip` o pente (na granada, quantas sobram) e `slotReserve` a
   * reserva. A munição da arma na mão é `slotClip[e * 4 + slot[e]]` (`heldAmmo`).
   */
  readonly loadout: Uint8Array;
  readonly slotClip: Uint16Array;
  readonly slotReserve: Uint16Array;
  /**
   * Refino R2 (#79): ticks que faltam do pavio da granada cozinhando na mão (-1 = nenhuma) e 1 = é o arremesso rápido
   * (a granada do slot de arremesso, com outra arma no slot ativo).
   */
  readonly cookTicks: Int32Array;
  readonly quickNade: Uint8Array;
  /** M2: quanto do ADS já entrou (0..1); a câmera aplica `WeaponDef.adsZoom` nessa fração. */
  readonly adsAmount: Float32Array;
  readonly kills: Uint16Array;
  readonly deaths: Uint16Array;
  /** M2 (fase 2a): assistências (25 de dano ou mais na vítima nos 10 s antes do abate de outro). */
  readonly assists: Uint16Array;
  /** M2 (fase 2c): ticks até renascer (morto; a tela de morte mostra a contagem). */
  readonly respawnTicks: Int32Array;
  /**
   * M2 (fase 3c): quem causou o último dano (EntityId; `NULL_ENTITY` = ninguém ou queda). A IA usa: o bot sempre sabe de
   * onde tomou dano (gameplay.md §6.3).
   */
  readonly lastAttacker: Uint32Array;
  /**
   * Recuo acumulado da arma (radianos, somado à mira do InputFrame no tiro). A câmera mostra o "chute" e a IA compensa
   * conforme o controle de recoil. Volta a 0 quando o bobo para de atirar.
   */
  readonly recoilPitch: Float32Array;
  readonly recoilYaw: Float32Array;

  /** M2 (fase 1b): projéteis em voo (foguete, granada). */
  readonly projectiles: ProjectileView;
  /** M2 (fase 2b): pickups no chão (a caixinha de munição). */
  readonly pickups: PickupView;
  readonly match: MatchView;
  /** A grade do mapa (estática); a IA usa para visão e caminho. */
  readonly world: WorldGrid;
  /** Registro de blocos do mapa (flags de "bloqueia visão/bala" para os raios da IA). */
  readonly blocks: BlockRegistry;
  /** M1: caixas das props (`SimMap.colliders`; raios da IA), ou `null`. */
  readonly colliders: StaticColliders | null;
  /** M1: navegação do mapa (`SimMap.nav`), ou `null` (M0 e testes: a IA anda reto). */
  readonly nav: NavGrid | null;
  /** M3 (fase 3d): janelas com barricada e portas pagas (estado ao vivo), ou `null` sem nenhuma no mapa. */
  readonly mapObjects: MapObjectsView | null;
  /** M6 (fase 1): os pontos do Domination (`null` fora dele). */
  readonly controlPoints: ControlPointsView | null;
  /**
   * M6 (fase 4): os modificadores (`null` sem nenhum): `masks[0]` os ligados agora (bits de `MODIFIERS`), `masks[1]` os
   * da próxima troca da Roleta (iguais fora do aviso) e `masks[2]` os ticks até ela (-1 = sem Roleta ou antes da
   * largada). A rede escreve direto aqui no amigo.
   */
  readonly chaos: ChaosView | null;
  /** M6 (fase 6a): o gerador do Bobo Zombies Fortress (`null` fora dele; `hp[0]` é a vida, que a rede escreve). */
  readonly fortress: FortressView | null;
  /**
   * M7 (fase 0): as rodadas (`null` fora dos modos de rodada): `data` pelos índices de `ROUND` (a rodada, a fase, os
   * ticks na fase, as vitórias, os lados trocados e o vencedor; a rede escreve direto aqui no amigo) e as regras.
   */
  readonly rounds: RoundsView | null;
  /**
   * M7 (fase 2): o BoboStrike (`null` fora dele): `data` pelos índices de `STRIKE_DATA` (a Boom Box, quem carrega, o
   * site, os ticks; a rede escreve direto aqui), `pos` a bomba no chão e os sites.
   */
  readonly strike: StrikeView | null;
  /**
   * M7 (fase 6): o Bobo Royale Mini (`null` fora dele): a zona (`data` pelos índices de `ZONE` e `circle` pelos de
   * `CIRCLE`; a rede escreve direto aqui), a colocação de cada esquadrão e as fases da zona.
   */
  readonly royale: RoyaleView | null;
  /** M6 (fase 4b): o tick do último tiro de cada entidade (os Invisíveis aparecem ao atirar; a IA olha daqui). */
  readonly lastShotTick: Int32Array;
  /**
   * M1 (integração): área jogável em metros (`SimMap.playArea`; paredes invisíveis em X/Z), ou `null` = a grade
   * inteira. A IA não escolhe destino fora dela.
   */
  readonly playArea: {
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  } | null;
  /** M2 (fase 4e): os modificadores da partida (a IA lê o ADS e o fogo amigo). */
  readonly mods: MatchMods;
  /** M9 (fase 4): as Ferramentas do Dono (a reserva e quem está congelado), ou `null` sem elas. */
  readonly owner: OwnerView | null;
  /**
   * M11 (fase 4): as armas no mapa (`null` sem a regra, ou sem ponto no mapa: o loadout de sempre). Os pontos e a
   * espera da volta são fixos da partida; o estado ao vivo (a arma ou o ponto vazio) está nos `pickups`.
   */
  readonly mapWeapons: MapWeaponsView | null;
  /**
   * M11 (fase 4): as armas que cada entidade pode ter (o bit de `weaponMaskBit`; 0 = todas): a regra do bot, a do time
   * e as permitidas da partida. A IA não corre atrás da arma do mapa que o bot não pode pegar. Revisão: viaja na rede
   * (o grupo `rules`, protocolo 14): as Ferramentas do Dono mudam a máscara no host, e a dica da troca e o radial do
   * amigo leem daqui.
   */
  readonly weaponMask: Uint32Array;
  /**
   * M14: a arma que cada entidade escolheu para o PRÓXIMO renascer, por slot (código; `NO_WEAPON_CHOICE`, 255 = nenhuma na
   * secundária e no corpo a corpo: a pistola e a faca de sempre, ou a que as armas permitidas citarem: `loadoutWeapon`).
   * É o que o seletor destaca em cada slot; a arma de AGORA está no `loadout`. Viaja na rede (o grupo `rules`).
   */
  readonly primaryChoice: Uint8Array;
  readonly secondaryChoice: Uint8Array;
  readonly meleeChoice: Uint8Array;
  /**
   * M14 (C): o que a arma na mão está fazendo (a HUD, as animações e o som; viaja na rede, o grupo `acts`): a carga da
   * Kettle e o giro da Blender (0 a 1; 0 = parada), quantas balas da rajada ainda vão sair, e 1 = o bumerangue está fora da
   * mão (não há ataque; ele voltou quando cai para 0).
   */
  readonly charge: Float32Array;
  readonly spin: Float32Array;
  readonly burstLeft: Uint8Array;
  readonly weaponAway: Uint8Array;
  /**
   * M14 (G): a escada do Gun Game (`null` sem ela). O nível de cada bobo são os `points` (0 = o primeiro degrau; o
   * tamanho da escada = fechou); `ladderLevel`, `onLastRung`, `ladderLeader` e `ladderTop` (`gun-game.ts`) leem daqui.
   */
  readonly ladder: LadderView | null;
}

/** M11 (fase 4): os pontos das armas no mapa (metros nos pés; o código da arma) e os ticks até a arma pega voltar. */
export interface MapWeaponsView {
  readonly spots: readonly { readonly x: number; readonly y: number; readonly z: number; readonly weapon: number }[];
  readonly respawnTicks: number;
  /** Revisão: as armas dos pontos (bits de `weaponMaskBit`): quem nasce sem a primária (`mapWeaponsDropPrimary`). */
  readonly spotMask: number;
}

/**
 * Projéteis em voo (pool fixo; iterar de 0 a `count - 1` conferindo `alive[i]`). 3 valores por projétil em
 * `position`, `prevPosition` (o render interpola) e `velocity` (m/s; o render orienta o foguete por ela).
 */
/** M14 (C): onde o chiclete e o bumerangue estão na vida deles (`ProjectileView.state`; os outros ficam no 0). */
export const PROJECTILE_STATE = {
  flying: 0,
  /** O chiclete num bloco, e num bobo (`target`: ele acompanha o corpo). */
  stuck: 1,
  onBody: 2,
  /** O chiclete de quem morreu: cai e gruda no chão, com o mesmo pavio. */
  loose: 3,
  /** O bumerangue voltando para a mão, e caído depois de bater num bloco (volta sozinho). */
  returning: 4,
  resting: 5,
} as const;

export interface ProjectileView {
  readonly count: number;
  readonly alive: Uint8Array;
  /** Código da arma (`WEAPON_CODE.rocket`, `WEAPON_CODE.grenade`). */
  readonly weapon: Uint8Array;
  readonly owner: Uint32Array;
  readonly position: Float64Array;
  readonly prevPosition: Float64Array;
  readonly velocity: Float64Array;
  /** M14 (C): `PROJECTILE_STATE`, e o bobo em que o chiclete está grudado (EntityId; `NULL_ENTITY` = nenhum). */
  readonly state: Uint8Array;
  readonly target: Uint32Array;
}

/** M2 (fase 2b): tipos de pickup (`PickupView.kind`). Valor novo entra no fim. */
export const PICKUP_KIND = {
  ammoBox: 0,
  maxAmmo: 1,
  nuke: 2,
  doublePoints: 3,
  instaKill: 4,
  carpenter: 5,
  /** M7 (fase 6): os itens do Bobo Royale: os coletes, o kit de cura e as armas (`weaponBase` + código da arma). */
  armor50: 6,
  armor100: 7,
  heal: 8,
  weaponBase: 32,
  /**
   * M11 (fase 4): o ponto vazio de uma arma no mapa (`spotBase` + código da arma que volta), com o `ticksLeft` até ela
   * voltar. A arma no ponto é a do Royale (`weaponBase` + código). M14: 128 (era 64), para caberem os códigos acima do
   * 31: as armas ocupam de 32 a 127 e os pontos vazios de 128 a 223.
   */
  spotBase: 128,
} as const;
/** M11 (fase 4): a arma que volta a um ponto vazio de arma no mapa (255, o `WEAPON_NONE`, se o pickup não for um). */
export function spotWeapon(kind: number): number {
  return kind >= PICKUP_KIND.spotBase ? kind - PICKUP_KIND.spotBase : 255;
}
/** M3 (fase 4d): quantos tipos de drop do Bobo Zombies (de `maxAmmo` a `carpenter`). */
export const DROP_KINDS = 5;

/**
 * Pickups no chão (pool fixo; iterar de 0 a `count - 1` conferindo `alive[i]`). Posição = pés da caixinha (m);
 * `prevPosition` para o render interpolar a queda.
 */
export interface PickupView {
  readonly count: number;
  readonly alive: Uint8Array;
  readonly kind: Uint8Array;
  readonly position: Float64Array;
  readonly prevPosition: Float64Array;
  /** Ticks até sumir (o render pisca no fim). */
  readonly ticksLeft: Int32Array;
}

/**
 * Fases da partida. `warmup` é a contagem inicial (M2: olhar em volta pode; andar, atirar e trocar de arma não; o
 * relógio parado). `suddenDeath` (M2) é a morte súbita depois de um empate no fim do tempo: o relógio conta os 60 s e
 * o primeiro abate que desempata encerra. Valor novo entra no FIM (o snapshot guarda o índice).
 */
export type MatchPhase = 'warmup' | 'playing' | 'ended' | 'suddenDeath';

/** M2: a partida está valendo (tiro, golpe e placar): jogando ou na morte súbita. */
export function isLivePhase(phase: MatchPhase): boolean {
  return phase === 'playing' || phase === 'suddenDeath';
}

export interface MatchView {
  readonly phase: MatchPhase;
  /** Ticks restantes no relógio da partida (na morte súbita, os dela), ou -1 sem limite. */
  readonly ticksLeft: number;
  /** M2: ticks que faltam da contagem inicial (`warmup`); 0 fora dela. */
  readonly countdownTicks: number;
  /** Placar por time (`MAX_TEAMS`). */
  readonly teamScore: Int32Array;
  /** Time vencedor quando `phase === 'ended'`, ou -1 (empate). */
  readonly winnerTeam: number;
  /** M2: no FFA, o bobo vencedor quando `phase === 'ended'` (`NULL_ENTITY` no empate e nos modos de time). */
  readonly winnerEntity: number;
  /**
   * M3 (fase 2a): Bobo Zombies (0 e -1 nos outros modos): a onda atual (0 = antes da 1ª), os zumbis que faltam (por
   * soltar + vivos), os ticks do intervalo antes da próxima onda (-1 = no meio de uma onda) e o último zumbi da onda
   * (`NULL_ENTITY` = nenhum). No fim, `winnerTeam` 0 = vitória, -1 = derrota.
   */
  readonly zombieWave: number;
  readonly zombiesLeft: number;
  readonly zombieRestTicks: number;
  /** M3 (fase 4d): ticks que sobram dos pontos em dobro e do insta-kill (0 = desligado). */
  readonly doublePointsTicks: number;
  readonly instaKillTicks: number;
  readonly lastZombie: number;
  /** M3 (fase 2c): "levanta sozinho" que sobram (-1 = sem limite; 0 fora do modo). */
  readonly selfRevivesLeft: number;
}

/** M2: pente da arma na mão de `e` (`slotClip` do slot ativo; na granada, quantas sobram). */
export function heldClip(view: SimView, e: number): number {
  return view.slotClip[e * WEAPON_SLOT_COUNT + view.slot[e]!]!;
}

/** M2: reserva da arma na mão de `e`. */
export function heldReserve(view: SimView, e: number): number {
  return view.slotReserve[e * WEAPON_SLOT_COUNT + view.slot[e]!]!;
}

/**
 * M3 (fase 3d): janelas e portas para o render, o HUD e a IA (SOMENTE LEITURA). Janela `i`: centro do vão nos pés
 * (`bx/by/bz`), normal para fora (`bnx/bnz`), meia largura (`bhw`), altura (`bh`) e tábuas (`planks`, 0..6).
 * Porta `d`: caixa (`doorBox[d*6..]`), preço e aberta.
 */
export interface MapObjectsView {
  readonly barricades: number;
  /** M6 (fase 6b): na Horda armada as janelas são vãos abertos (sem tábua nem conserto). */
  readonly openWindows: boolean;
  readonly doors: number;
  readonly bx: Float32Array;
  readonly by: Float32Array;
  readonly bz: Float32Array;
  readonly bnx: Float32Array;
  readonly bnz: Float32Array;
  readonly bhw: Float32Array;
  readonly bh: Float32Array;
  readonly planks: Uint8Array;
  readonly doorBox: Float32Array;
  readonly doorCost: Int32Array;
  readonly doorOpen: Uint8Array;
  /** M3 (fase 4a): armas na parede: ponto na face da parede (altura do chão), normal da parede, arma (`WeaponCode`) e preço. */
  readonly wallBuys: number;
  readonly wbx: Float32Array;
  readonly wby: Float32Array;
  readonly wbz: Float32Array;
  readonly wbnx: Float32Array;
  readonly wbnz: Float32Array;
  readonly wbWeapon: Uint8Array;
  readonly wbCost: Int32Array;
  /**
   * M3 (fase 4b): a Caixa Misteriosa: as posições (pé da caixa e a frente) e o estado (`boxState` nos índices de
   * `BOX`: posição ativa, fase `BOX_PHASE`, ticks da fase, arma oferecida, usos, usos até o ursinho) e quem pagou.
   */
  readonly boxSpots: number;
  readonly boxX: Float32Array;
  readonly boxY: Float32Array;
  readonly boxZ: Float32Array;
  readonly boxNx: Float32Array;
  readonly boxNz: Float32Array;
  readonly boxState: Int32Array;
  readonly boxUser: Uint32Array;
  /** M3 (fase 4c): máquinas de vantagem: meio da frente no chão, normal da frente, vantagem (bit) e preço. */
  readonly machines: number;
  readonly pmx: Float32Array;
  readonly pmy: Float32Array;
  readonly pmz: Float32Array;
  readonly pmnx: Float32Array;
  readonly pmnz: Float32Array;
  readonly pmPerk: Uint8Array;
  readonly pmCost: Int32Array;
}

/** M6 (fase 4): o que a view mostra dos modificadores. */
export interface ChaosView {
  readonly masks: Int32Array;
}

/** M7 (fase 6): o que a view mostra do Bobo Royale. */
export interface RoyaleView {
  /** Participantes por esquadrão (1, 2 ou 4; o `team` é o esquadrão) e quantos esquadrões. */
  readonly squad: number;
  readonly squads: number;
  readonly data: Int32Array;
  readonly circle: Float64Array;
  readonly place: Uint8Array;
  /** M7 (fase 7): os pontos de loot do mapa (a IA usa como destinos dentro da zona: estão na navegação). */
  readonly loot: readonly { readonly x: number; readonly y: number; readonly z: number }[];
  readonly zone: readonly {
    readonly waitS: number;
    readonly shrinkS: number;
    readonly radiusM: number;
    readonly dps: number;
  }[];
}

/** M7 (fase 2): o que a view mostra do BoboStrike. */
export interface StrikeView {
  readonly data: Int32Array;
  readonly pos: Float32Array;
  readonly sites: readonly { readonly x: number; readonly y: number; readonly z: number; readonly radius: number }[];
}

/** M7 (fase 0): o que a view mostra das rodadas. */
export interface RoundsView {
  readonly data: Int32Array;
  readonly buyTicks: number;
  readonly liveTicks: number;
  readonly overTicks: number;
  readonly winRounds: number;
  readonly totalRounds: number;
  readonly swapAfter: number;
}

/** M6 (fase 6a): o que a view mostra do gerador do Fortress. */
export interface FortressView {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly maxHp: number;
  readonly hp: Float32Array;
}
