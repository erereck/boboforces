import { IndexAllocator } from '@boboforces/shared';
import { WEAPON_SLOT_COUNT } from '@boboforces/input';
import { NO_WEAPON_CHOICE } from './config/weapons.ts';
import {
  MAX_CONTROLLERS_WITH_ZOMBIES,
  MAX_ENTITIES,
  MAX_PICKUPS,
  MAX_PROJECTILES,
  PROJ_HIT_WORDS,
  RECENT_ATTACKERS,
} from './constants.ts';
import { makeEntityId, NO_CONTROLLER, NO_TEAM, NULL_ENTITY, type EntityId } from './entity.ts';

/** Array de estado da sim (todos os typed arrays que entram em snapshot e hash). */
export type StateArray = Uint8Array | Uint16Array | Int16Array | Uint32Array | Int32Array | Float32Array | Float64Array;

/** Um componente quente: o array e quantos valores por entidade (3 para vetores). */
export interface StateField {
  readonly name: string;
  readonly array: StateArray;
  readonly stride: number;
}

/**
 * Mundo ECS-lite (tecnico.md §4.1): componentes quentes em typed arrays (SoA) com capacidade fixa, alocados uma vez.
 * A primeira parte é o que a `SimView` expõe; a segunda é interna (timers, entrada do tick, estado de movimento).
 * Toda entidade nova ou campo novo entra em `fields`, que define a ordem do snapshot e do hash (não reordenar à toa:
 * muda o golden).
 */
export class SimState {
  readonly capacity = MAX_ENTITIES;
  /** Maior índice em uso + 1. */
  count = 0;
  readonly allocator = new IndexAllocator(MAX_ENTITIES);

  // --- Expostos na SimView ---
  readonly alive = new Uint8Array(MAX_ENTITIES);
  readonly generation = new Uint16Array(MAX_ENTITIES);
  readonly kind = new Uint8Array(MAX_ENTITIES);
  readonly team = new Uint8Array(MAX_ENTITIES).fill(NO_TEAM);
  readonly flags = new Uint32Array(MAX_ENTITIES);
  readonly controller = new Int16Array(MAX_ENTITIES).fill(NO_CONTROLLER);
  readonly position = new Float64Array(MAX_ENTITIES * 3);
  readonly prevPosition = new Float64Array(MAX_ENTITIES * 3);
  readonly velocity = new Float64Array(MAX_ENTITIES * 3);
  readonly yaw = new Float64Array(MAX_ENTITIES);
  readonly prevYaw = new Float64Array(MAX_ENTITIES);
  readonly pitch = new Float64Array(MAX_ENTITIES);
  readonly prevPitch = new Float64Array(MAX_ENTITIES);
  readonly health = new Float32Array(MAX_ENTITIES);
  /** Código da arma na mão (`WEAPON_CODE`), ou `WEAPON_NONE` (zumbi). */
  readonly weapon = new Uint8Array(MAX_ENTITIES);
  /** Slot ativo do loadout (0..3, `WEAPON_SLOT`). */
  readonly slot = new Uint8Array(MAX_ENTITIES);
  /** M2: loadout e munição POR SLOT (passo `WEAPON_SLOT_COUNT`): código da arma de cada slot, pente e reserva. */
  readonly loadout = new Uint8Array(MAX_ENTITIES * WEAPON_SLOT_COUNT);
  readonly slotClip = new Uint16Array(MAX_ENTITIES * WEAPON_SLOT_COUNT);
  readonly slotReserve = new Uint16Array(MAX_ENTITIES * WEAPON_SLOT_COUNT);
  /** Quanto do ADS já entrou (0..1; a câmera aplica o zoom da arma nessa fração). */
  readonly adsAmount = new Float32Array(MAX_ENTITIES);
  readonly kills = new Uint16Array(MAX_ENTITIES);
  readonly deaths = new Uint16Array(MAX_ENTITIES);
  /** M2 (fase 2a): assistências. */
  readonly assists = new Uint16Array(MAX_ENTITIES);
  readonly recoilPitch = new Float32Array(MAX_ENTITIES);
  readonly recoilYaw = new Float32Array(MAX_ENTITIES);

  // --- Internos ---
  /** Entrada aplicada neste tick (passo 1) e a do tick anterior (bordas de botão). */
  readonly inButtons = new Uint16Array(MAX_ENTITIES);
  readonly prevButtons = new Uint16Array(MAX_ENTITIES);
  readonly inMoveX = new Float32Array(MAX_ENTITIES);
  readonly inMoveY = new Float32Array(MAX_ENTITIES);
  readonly inWeapon = new Uint8Array(MAX_ENTITIES);
  /**
   * RF (o vai-e-volta do online): o pedido de arma do humano que ficou velho quando a sim pôs outra arma na mão por
   * conta própria (`systems/hand.ts`); ignorado até mudar (-1 = nenhum). Fora do hash e do snapshot: só o host decide.
   */
  readonly staleWeapon = new Int16Array(MAX_ENTITIES).fill(-1);
  /** Primária escolhida para o PRÓXIMO spawn (código; vem de `InputFrame.primary` ou de `SimConfig.primaries`). */
  readonly primaryChoice = new Uint8Array(MAX_ENTITIES);
  /**
   * M14: a secundária e o corpo a corpo escolhidos para o PRÓXIMO spawn (código; `NO_WEAPON_CHOICE` = nenhum: a pistola e
   * a faca de sempre). No hash só quando alguém escolheu (`choiceFields`): as partidas sem escolha não mudam.
   */
  readonly secondaryChoice = new Uint8Array(MAX_ENTITIES).fill(NO_WEAPON_CHOICE);
  readonly meleeChoice = new Uint8Array(MAX_ENTITIES).fill(NO_WEAPON_CHOICE);
  /** Movimento. */
  readonly coyoteTicks = new Int16Array(MAX_ENTITIES);
  readonly jumpBufferTicks = new Int16Array(MAX_ENTITIES);
  readonly slideTicks = new Int16Array(MAX_ENTITIES);
  readonly slideCooldownTicks = new Int16Array(MAX_ENTITIES);
  /** M12 (fase 6): o agachar apertado no ar vindo de corrida, guardado para o deslize no pouso (ticks; 0 = nenhum). */
  readonly slideBufferTicks = new Int16Array(MAX_ENTITIES);
  /**
   * M8 (fase 7): o Arcade: os pulos no ar já usados (o duplo), os ticks no chão desde o pouso (a janela do bunny hop),
   * a velocidade no plano no pouso, a do começo do deslize e as paredes dos wall jumps deste voo (`wallKeys`, duas
   * por bobo: o lado e o plano da face, 0 = nenhuma; uma vez por parede e no máximo duas por voo). Só no hash e no
   * snapshot com o Arcade (`arcadeFields`).
   */
  readonly airJumps = new Uint8Array(MAX_ENTITIES);
  readonly groundTicks = new Uint8Array(MAX_ENTITIES);
  readonly landSpeed = new Float64Array(MAX_ENTITIES);
  readonly slideSpeed = new Float64Array(MAX_ENTITIES);
  readonly wallKeys = new Int32Array(MAX_ENTITIES * 2);
  /** Direção do deslize no plano (x, z). */
  readonly slideDir = new Float64Array(MAX_ENTITIES * 2);
  readonly airPeakY = new Float64Array(MAX_ENTITIES);
  /** Arma. */
  /**
   * Tempo até o próximo tiro, em SEGUNDOS (não em ticks): atirando sem parar, o resto do tick passa para o tiro
   * seguinte e a cadência média fica igual à da arma em qualquer `SIM_HZ`. No zumbi (sem arma) é o tempo até o
   * próximo golpe.
   */
  readonly fireCooldownS = new Float64Array(MAX_ENTITIES);
  readonly reloadTicks = new Int16Array(MAX_ENTITIES);
  readonly switchTicks = new Int16Array(MAX_ENTITIES);
  readonly sprintFireDelayTicks = new Int16Array(MAX_ENTITIES);
  readonly lastShotTick = new Int32Array(MAX_ENTITIES).fill(-1_000_000);
  /** Tiros seguidos da rajada atual (o padrão horizontal do recuo anda por ele; zera quando o recuo volta). */
  readonly burstShots = new Uint16Array(MAX_ENTITIES);
  /** Granada sendo cozida: ticks de pavio que sobram, ou -1 (não está cozinhando). */
  readonly cookTicks = new Int32Array(MAX_ENTITIES).fill(-1);
  /**
   * Refino R2 (#79): 1 = o cozimento em `cookTicks` é do arremesso rápido (botão granada, de qualquer arma: solta o
   * botão, joga a granada do slot de arremesso; a arma da mão não muda).
   */
  readonly quickNade = new Uint8Array(MAX_ENTITIES);
  /**
   * M14 (C): os jeitos novos de atirar (`systems/weapon-acts.ts`): as balas que faltam da rajada e o aperto guardado para
   * a próxima, o giro e a carga (0 a 1), e a arma dona disso (`NO_WEAPON_CHOICE` = nada em curso; com outra na mão, não
   * vale).
   */
  readonly burstLeft = new Uint8Array(MAX_ENTITIES);
  readonly burstNext = new Uint8Array(MAX_ENTITIES);
  readonly spin = new Float32Array(MAX_ENTITIES);
  readonly charge = new Float32Array(MAX_ENTITIES);
  readonly actWeapon = new Uint8Array(MAX_ENTITIES).fill(NO_WEAPON_CHOICE);
  /**
   * M14 (C): o último empurrão que o bobo levou (`systems/knockback.ts`): quem, quando e com que arma (a queda e o vazio
   * logo depois são abate de quem empurrou; passada a janela, zera), se ele está no ar pelo próprio canhão (`PUSH_AIR`), se
   * o baque na parede ainda vale (1 = não bateu), a altura do último chão que ele pisou (o teto da subida) e a conta dos
   * empurrões que levou (dá a volta em 256; o amigo do Online sabe por ela que a correção é um empurrão).
   */
  readonly pushFrom = new Uint32Array(MAX_ENTITIES);
  readonly pushTick = new Int32Array(MAX_ENTITIES);
  readonly pushWeapon = new Uint8Array(MAX_ENTITIES);
  readonly pushAir = new Uint8Array(MAX_ENTITIES);
  readonly pushSlam = new Uint8Array(MAX_ENTITIES);
  readonly pushGroundY = new Float64Array(MAX_ENTITIES);
  readonly pushSeq = new Uint8Array(MAX_ENTITIES);
  /**
   * M14 (C): 1 = o bumerangue do bobo está fora da mão (não há ataque). DERIVADO do pool de projéteis no fim do tick
   * (`updateWeaponAway`): fora do hash e do snapshot.
   */
  readonly weaponAway = new Uint8Array(MAX_ENTITIES);
  /** Vida e spawn. */
  readonly respawnTicks = new Int32Array(MAX_ENTITIES);
  readonly spawnProtectTicks = new Int32Array(MAX_ENTITIES);
  readonly lastDamageTick = new Int32Array(MAX_ENTITIES).fill(-1_000_000);
  readonly lastAttacker = new Uint32Array(MAX_ENTITIES);
  /**
   * M2 (fase 2a): os `RECENT_ATTACKERS` últimos inimigos que feriram o bobo nesta vida (passo `RECENT_ATTACKERS`):
   * quem (EntityId, `NULL_ENTITY` = vazio), o dano somado na janela da assistência e o tick do último golpe.
   */
  readonly recentFrom = new Uint32Array(MAX_ENTITIES * RECENT_ATTACKERS);
  readonly recentDamage = new Float32Array(MAX_ENTITIES * RECENT_ATTACKERS);
  readonly recentTick = new Int32Array(MAX_ENTITIES * RECENT_ATTACKERS);
  /** M2 (fase 2b): quantas vezes o bobo usou o Destravar nesta vida (o bot renasce na 3ª). */
  readonly unstuckCount = new Uint8Array(MAX_ENTITIES);

  /** Controlador → entidade (EntityId com geração), `NULL_ENTITY` se não houver. Cobre humanos, bots e zumbis. */
  readonly controllerEntity = new Uint32Array(MAX_CONTROLLERS_WITH_ZOMBIES);

  readonly fields: readonly StateField[];

  // --- Projéteis (M2, fase 1b): pool fixo, separado das entidades ---
  /** Maior índice de projétil em uso + 1. */
  projCount = 0;
  readonly projAlive = new Uint8Array(MAX_PROJECTILES);
  /** Código da arma que lançou (foguete ou granada). */
  readonly projWeapon = new Uint8Array(MAX_PROJECTILES);
  /** Quem lançou (EntityId com geração): o dano e o abate vão para ele. */
  readonly projOwner = new Uint32Array(MAX_PROJECTILES);
  readonly projPosition = new Float64Array(MAX_PROJECTILES * 3);
  readonly projPrevPosition = new Float64Array(MAX_PROJECTILES * 3);
  readonly projVelocity = new Float64Array(MAX_PROJECTILES * 3);
  /** Ticks até explodir no ar (pavio da granada; alcance do foguete). */
  readonly projFuseTicks = new Int32Array(MAX_PROJECTILES);
  /** Os campos dos projéteis, na ordem do snapshot e do hash (até `projCount`). */
  readonly projectileFields: readonly StateField[];
  /**
   * M14 (C): o chiclete e o bumerangue (`systems/projectile-acts.ts`): o estado (`PROJECTILE_STATE`), o bobo em que o
   * chiclete está grudado (EntityId) e onde (m, nos eixos do bobo), e quem o bumerangue já acertou nesta passada (um bit
   * por controlador).
   */
  readonly projState = new Uint8Array(MAX_PROJECTILES);
  readonly projTarget = new Uint32Array(MAX_PROJECTILES);
  readonly projStick = new Float32Array(MAX_PROJECTILES * 3);
  readonly projHits = new Uint32Array(MAX_PROJECTILES * PROJ_HIT_WORDS);
  /** M14 (C): o time de quem lançou, no lançamento (mudou de time, o chiclete e o bumerangue dele somem). */
  readonly projTeam = new Uint8Array(MAX_PROJECTILES);
  /** Os campos acima (sempre no snapshot; no hash, só com um deles no pool). */
  readonly projectileActFields: readonly StateField[];

  // --- Pickups (M2, fase 2b): pool fixo da caixinha de munição ---
  /** Maior índice de pickup em uso + 1. */
  pickCount = 0;
  readonly pickAlive = new Uint8Array(MAX_PICKUPS);
  /** `PICKUP_KIND`. */
  readonly pickKind = new Uint8Array(MAX_PICKUPS);
  /** 3 por pickup (pés da caixinha, m). */
  readonly pickPosition = new Float64Array(MAX_PICKUPS * 3);
  readonly pickPrevPosition = new Float64Array(MAX_PICKUPS * 3);
  /** Velocidade de queda (m/s; 0 = no chão). */
  readonly pickVelY = new Float64Array(MAX_PICKUPS);
  /** Ticks até sumir. */
  readonly pickTicks = new Int32Array(MAX_PICKUPS);
  /** Os campos dos pickups, na ordem do snapshot e do hash (até `pickCount`). */
  readonly pickupFields: readonly StateField[];
  /** M3 (fase 2a): o tipo de cada zumbi do Bobo Zombies (`ZOMBIE_TYPE`). */
  readonly zombieType = new Uint8Array(MAX_ENTITIES);
  /** M3 (fase 3b): escala do corpo (Chonker 1,3, chefão 1,8): a hitbox e o desenho crescem juntos; 1 = normal. */
  readonly bodyScale = new Float32Array(MAX_ENTITIES).fill(1);
  /**
   * M9 (fase 1b): a escala dos modificadores de cada corpo (Mini, Bots gigantes), já apertada debaixo de teto baixo
   * (`updateChaosScales`). DERIVADA, fora de `fields` (não entra no hash nem no snapshot): sai só da posição, dos bits,
   * do controlador, do tipo, da máscara e da grade, depois do movimento e no fim de cada tick (e na criação, na leitura
   * de snapshot e no `commit` do amigo online, que calcula a dele). 1 = normal; multiplica o `bodyScale`.
   */
  readonly chaosScale = new Float32Array(MAX_ENTITIES).fill(1);
  /** M3 (fase 4c): as vantagens do Bobo Zombies (bits de `PERK`); perdidas ao cair. */
  readonly perks = new Uint8Array(MAX_ENTITIES);
  /** M3 (fase 3d): pontos de conserto de barricada ganhos nesta onda (o teto é `repairPointsPerWave`). */
  readonly repairPoints = new Uint8Array(MAX_ENTITIES);
  /** M3 (fase 2b): os pontos de cada bobo no Bobo Zombies. */
  readonly points = new Int32Array(MAX_ENTITIES);
  /** M14 (G): os abates já feitos no nível da escada do Gun Game (só com mais de 1 por nível). */
  readonly ladderKills = new Uint8Array(MAX_ENTITIES);
  /**
   * M3 (fase 2c): o bobo caído: ticks até sangrar (ou até levantar sozinho, com `selfUp` 1), o progresso do reviver e
   * quem está levantando.
   */
  readonly downTicks = new Int32Array(MAX_ENTITIES);
  readonly selfUp = new Uint8Array(MAX_ENTITIES);
  readonly reviveTicks = new Int32Array(MAX_ENTITIES);
  readonly reviver = new Uint32Array(MAX_ENTITIES);
  /**
   * M3 (fase 2a): os campos que só existem no Bobo Zombies. Entram no snapshot e no hash só nesse modo (o golden dos
   * outros modos não muda).
   */
  readonly zombieFields: readonly StateField[];
  /** M7 (fase 2): o colete (0..100), o kit de desarme (0/1) e o pedido de compra (índice da loja + 1) do BoboStrike. */
  readonly armor = new Uint8Array(MAX_ENTITIES);
  readonly kit = new Uint8Array(MAX_ENTITIES);
  readonly buyRequest = new Uint8Array(MAX_ENTITIES);
  /** M7 (fase 2, revisão): o último `InputFrame.primary` (a compra é na borda: o valor persiste no quadro). */
  readonly lastPrimary = new Uint8Array(MAX_ENTITIES);
  /** M7 (fase 6): os kits de cura do Bobo Royale e a cura em curso (ticks). */
  readonly heals = new Uint8Array(MAX_ENTITIES);
  readonly healTicks = new Int32Array(MAX_ENTITIES);
  /** M7 (fase 2): os campos que só existem no BoboStrike (o dinheiro é o `points`). */
  readonly strikeFields: readonly StateField[];
  /** M7 (fase 6): os campos que só existem no Bobo Royale (o caído usa os do Bobo Zombies, que também entram). */
  readonly royaleFields: readonly StateField[];
  /** M8 (fase 7): os campos do Arcade (só no hash e no snapshot com ele). */
  readonly arcadeFields: readonly StateField[];
  /** M14: as escolhas de secundária e de corpo a corpo (sempre no snapshot; no hash, só com alguma: `anyChoice`). */
  readonly choiceFields: readonly StateField[];
  /** M14 (C): a rajada, o giro, a carga e o empurrão (sempre no snapshot; no hash, só com algum em curso: `anyAct`). */
  readonly actFields: readonly StateField[];
  /** M14 (G): os campos do Gun Game (o nível e os abates nele; só no hash e no snapshot com a escada). */
  readonly ladderFields: readonly StateField[];

  constructor() {
    const f = (name: string, array: StateArray, stride = 1): StateField => ({ name, array, stride });
    this.fields = [
      f('alive', this.alive),
      f('generation', this.generation),
      f('kind', this.kind),
      f('team', this.team),
      f('flags', this.flags),
      f('controller', this.controller),
      f('position', this.position, 3),
      f('prevPosition', this.prevPosition, 3),
      f('velocity', this.velocity, 3),
      f('yaw', this.yaw),
      f('prevYaw', this.prevYaw),
      f('pitch', this.pitch),
      f('prevPitch', this.prevPitch),
      f('health', this.health),
      f('weapon', this.weapon),
      f('slot', this.slot),
      f('loadout', this.loadout, WEAPON_SLOT_COUNT),
      f('slotClip', this.slotClip, WEAPON_SLOT_COUNT),
      f('slotReserve', this.slotReserve, WEAPON_SLOT_COUNT),
      f('adsAmount', this.adsAmount),
      f('kills', this.kills),
      f('deaths', this.deaths),
      f('assists', this.assists),
      f('recoilPitch', this.recoilPitch),
      f('recoilYaw', this.recoilYaw),
      f('inButtons', this.inButtons),
      f('prevButtons', this.prevButtons),
      f('inMoveX', this.inMoveX),
      f('inMoveY', this.inMoveY),
      f('inWeapon', this.inWeapon),
      f('primaryChoice', this.primaryChoice),
      f('coyoteTicks', this.coyoteTicks),
      f('jumpBufferTicks', this.jumpBufferTicks),
      f('slideTicks', this.slideTicks),
      f('slideCooldownTicks', this.slideCooldownTicks),
      f('slideBufferTicks', this.slideBufferTicks),
      f('slideDir', this.slideDir, 2),
      f('airPeakY', this.airPeakY),
      f('fireCooldownS', this.fireCooldownS),
      f('reloadTicks', this.reloadTicks),
      f('switchTicks', this.switchTicks),
      f('sprintFireDelayTicks', this.sprintFireDelayTicks),
      f('lastShotTick', this.lastShotTick),
      f('burstShots', this.burstShots),
      f('cookTicks', this.cookTicks),
      f('quickNade', this.quickNade),
      f('respawnTicks', this.respawnTicks),
      f('spawnProtectTicks', this.spawnProtectTicks),
      f('lastDamageTick', this.lastDamageTick),
      f('lastAttacker', this.lastAttacker),
      f('recentFrom', this.recentFrom, RECENT_ATTACKERS),
      f('recentDamage', this.recentDamage, RECENT_ATTACKERS),
      f('recentTick', this.recentTick, RECENT_ATTACKERS),
      f('unstuckCount', this.unstuckCount),
    ];
    this.projectileFields = [
      f('projAlive', this.projAlive),
      f('projWeapon', this.projWeapon),
      f('projOwner', this.projOwner),
      f('projPosition', this.projPosition, 3),
      f('projPrevPosition', this.projPrevPosition, 3),
      f('projVelocity', this.projVelocity, 3),
      f('projFuseTicks', this.projFuseTicks),
    ];
    this.projectileActFields = [
      f('projState', this.projState),
      f('projTarget', this.projTarget),
      f('projStick', this.projStick, 3),
      f('projHits', this.projHits, PROJ_HIT_WORDS),
      f('projTeam', this.projTeam),
    ];
    this.pickupFields = [
      f('pickAlive', this.pickAlive),
      f('pickKind', this.pickKind),
      f('pickPosition', this.pickPosition, 3),
      f('pickPrevPosition', this.pickPrevPosition, 3),
      f('pickVelY', this.pickVelY),
      f('pickTicks', this.pickTicks),
    ];
    this.zombieFields = [
      f('zombieType', this.zombieType),
      f('bodyScale', this.bodyScale),
      f('points', this.points),
      f('downTicks', this.downTicks),
      f('selfUp', this.selfUp),
      f('reviveTicks', this.reviveTicks),
      f('reviver', this.reviver),
      f('repairPoints', this.repairPoints),
      f('perks', this.perks),
    ];
    this.strikeFields = [
      f('points', this.points),
      f('armor', this.armor),
      f('kit', this.kit),
      f('buyRequest', this.buyRequest),
      f('lastPrimary', this.lastPrimary),
    ];
    this.royaleFields = [f('armor', this.armor), f('heals', this.heals), f('healTicks', this.healTicks)];
    this.arcadeFields = [
      f('airJumps', this.airJumps),
      f('groundTicks', this.groundTicks),
      f('landSpeed', this.landSpeed),
      f('slideSpeed', this.slideSpeed),
      f('wallKeys', this.wallKeys, 2),
    ];
    this.ladderFields = [f('points', this.points), f('ladderKills', this.ladderKills)];
    this.choiceFields = [f('secondaryChoice', this.secondaryChoice), f('meleeChoice', this.meleeChoice)];
    this.actFields = [
      f('burstLeft', this.burstLeft),
      f('burstNext', this.burstNext),
      f('spin', this.spin),
      f('charge', this.charge),
      f('actWeapon', this.actWeapon),
      f('pushFrom', this.pushFrom),
      f('pushTick', this.pushTick),
      f('pushWeapon', this.pushWeapon),
      f('pushAir', this.pushAir),
      f('pushSlam', this.pushSlam),
      f('pushGroundY', this.pushGroundY),
      f('pushSeq', this.pushSeq),
    ];
  }

  /** M14 (C): alguém com uma rajada, um giro, uma carga ou um empurrão em curso? */
  anyAct(): boolean {
    for (let e = 0; e < this.count; e++) {
      if (this.actWeapon[e] !== NO_WEAPON_CHOICE || this.pushFrom[e] !== NULL_ENTITY || this.pushAir[e] !== 0)
        return true;
    }
    return false;
  }

  /** M14 (C): a rajada, o giro e a carga de `e` acabam (trocou de arma, morreu, caiu). */
  clearAct(e: number): void {
    this.burstLeft[e] = 0;
    this.burstNext[e] = 0;
    this.spin[e] = 0;
    this.charge[e] = 0;
    this.actWeapon[e] = NO_WEAPON_CHOICE;
  }

  /** M14 (C): esquece o empurrão que `e` levou. */
  clearPush(e: number): void {
    this.pushFrom[e] = NULL_ENTITY;
    this.pushTick[e] = 0;
    this.pushWeapon[e] = 0;
    this.pushAir[e] = 0;
    this.pushSlam[e] = 0;
  }

  /** M14: alguém escolheu a secundária ou o corpo a corpo? */
  anyChoice(): boolean {
    for (let e = 0; e < this.count; e++) {
      if (this.secondaryChoice[e] !== NO_WEAPON_CHOICE || this.meleeChoice[e] !== NO_WEAPON_CHOICE) return true;
    }
    return false;
  }

  /** Projétil num slot livre (`projAlive` ligado); -1 = pool cheio. */
  allocateProjectile(): number {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      if (this.projAlive[i] === 0) {
        this.projAlive[i] = 1;
        this.projState[i] = 0;
        this.projTarget[i] = NULL_ENTITY;
        this.projStick.fill(0, i * 3, i * 3 + 3);
        this.projHits.fill(0, i * PROJ_HIT_WORDS, (i + 1) * PROJ_HIT_WORDS);
        if (i + 1 > this.projCount) this.projCount = i + 1;
        return i;
      }
    }
    return -1;
  }

  /** Solta o projétil `i` e encolhe `projCount` até o último vivo. */
  freeProjectile(i: number): void {
    this.projAlive[i] = 0;
    while (this.projCount > 0 && this.projAlive[this.projCount - 1] === 0) this.projCount--;
  }

  /** Pickup num slot livre (`pickAlive` ligado); -1 = pool cheio. */
  allocatePickup(): number {
    for (let i = 0; i < MAX_PICKUPS; i++) {
      if (this.pickAlive[i] === 0) {
        this.pickAlive[i] = 1;
        if (i + 1 > this.pickCount) this.pickCount = i + 1;
        return i;
      }
    }
    return -1;
  }

  /** Solta o pickup `i` e encolhe `pickCount` até o último vivo. */
  freePickup(i: number): void {
    this.pickAlive[i] = 0;
    while (this.pickCount > 0 && this.pickAlive[this.pickCount - 1] === 0) this.pickCount--;
  }

  /** Cria uma entidade num slot livre (geração nova, começando em 1). `NULL_ENTITY` = cheio. */
  allocate(kind: number, team: number, controller: number): EntityId {
    const i = this.allocator.alloc();
    if (i < 0) return NULL_ENTITY;
    const gen = (this.generation[i]! + 1) & 0xffff || 1;
    this.generation[i] = gen;
    this.alive[i] = 1;
    this.kind[i] = kind;
    this.team[i] = team;
    this.controller[i] = controller;
    this.flags[i] = 0;
    this.staleWeapon[i] = -1;
    this.secondaryChoice[i] = NO_WEAPON_CHOICE;
    this.meleeChoice[i] = NO_WEAPON_CHOICE;
    this.clearAct(i);
    this.clearPush(i);
    if (i + 1 > this.count) this.count = i + 1;
    return makeEntityId(i, gen);
  }

  /** A entidade deste id ainda existe (mesma geração)? */
  isCurrent(id: EntityId): boolean {
    if (id === NULL_ENTITY) return false;
    const i = id & 0xffff;
    return i < this.count && this.alive[i] === 1 && this.generation[i] === id >>> 16;
  }

  idOf(index: number): EntityId {
    return makeEntityId(index, this.generation[index]!);
  }
}
