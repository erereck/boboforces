import type { FigurePart } from '@boboforces/format';
import type { BlockId } from '@boboforces/world';
import type { HitPart } from './config/metrics.ts';
import type { EntityId } from './entity.ts';
import type { LadderReason } from './systems/gun-game.ts';
import type { OwnerCommandKind, OwnerFail } from './systems/owner.ts';
import type { MatchPhase } from './view.ts';

/**
 * Eventos que a sim emite (passo 9 da ordem fixa); é o único jeito de render, áudio, UI e rede saberem "o que
 * aconteceu". A sim nunca chama ninguém (tecnico.md §1.1). Cosméticos (detritos, partículas, decals) nascem destes
 * eventos fora da sim, com RNG próprio.
 *
 * VIDA ÚTIL: os objetos vêm de pool da sim e só valem até o próximo `step()`. Quem precisar guardar, copia.
 */
interface EventBase {
  readonly tick: number;
}

/** Disparo (hitscan) com origem no olho e direção unitária; `distance` até o que parou o raio. */
export interface ShotEvent extends EventBase {
  readonly type: 'shot';
  readonly shooter: EntityId;
  readonly weapon: number;
  readonly originX: number;
  readonly originY: number;
  readonly originZ: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly distance: number;
}

/**
 * M9 (fase 1): o Ricochete: a bala (ou o chumbo) do `shot` quicou no cenário em (x, y, z) e seguiu na direção
 * unitária `dir*` por `distance` m (até o que a parou, ou o resto do alcance). O render puxa o rastro dali; o
 * `impact` da parede e o `hit` do alvo saem à parte, como no tiro.
 */
export interface RicochetEvent extends EventBase {
  readonly type: 'ricochet';
  readonly shooter: EntityId;
  readonly weapon: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly distance: number;
}

/**
 * Acerto em bobo (ou zumbi). `bodyPart` diz QUAL dos 12 ossos do boneco foi atingido (`FIGURE_BONE` do format, #56:
 * cabeça, tronco, braço e antebraço D/E, coxa, canela e pé D/E; u8) e `dir*` é a direção do tiro (unitária): o render
 * acha o texel da skin no ponto (cor dos cubinhos) e joga os cubinhos nessa direção. `part` continua sendo a categoria
 * de dano (`FIGURE_PART_CATEGORY` do osso).
 */
export interface HitEvent extends EventBase {
  readonly type: 'hit';
  readonly shooter: EntityId;
  readonly target: EntityId;
  readonly part: HitPart;
  readonly bodyPart: FigurePart;
  readonly damage: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
}

/**
 * Morte. M1: direção do golpe (`dir*`, unitária; zero em queda e plano de morte), força em m/s e a parte que levou o
 * golpe final (`FIGURE_BONE`; corpo a corpo e plano de morte = tronco, queda = pé D). O DESMONTE é cosmético e fica
 * no render (os grupos do boneco viram corpos Verlet que somem em 4 s); a sim só conta a morte.
 */
export interface KillEvent extends EventBase {
  readonly type: 'kill';
  /** `NULL_ENTITY` para queda, plano de morte etc. */
  readonly killer: EntityId;
  readonly victim: EntityId;
  readonly weapon: number;
  readonly headshot: boolean;
  readonly bodyPart: FigurePart;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly force: number;
  /**
   * M2 (fase 2a): o maior assistente (25 de dano ou mais nos últimos 10 s, fora o matador), ou `NULL_ENTITY`. No
   * plano de morte, `weapon` é `WEAPON_KILL_PLANE` e `killer` é quem feriu a vítima nos 5 s antes (ou ninguém).
   */
  readonly assister: EntityId;
}

/**
 * Bala/projétil acertou o cenário (decal, cubinhos com a cor do texel). M1: `face` é o índice da face atingida na
 * `NORMAL_TABLE` do world (0..5 eixos; rampas e cruz a partir do 6; -1 em prop) e `prop` o índice da caixa de prop em
 * `StaticColliders` (-1 = bloco da grade). Com `block` + `face` + o ponto, o render acha a camada e o texel.
 */
export interface ImpactEvent extends EventBase {
  readonly type: 'impact';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly normalX: number;
  readonly normalY: number;
  readonly normalZ: number;
  readonly cellX: number;
  readonly cellY: number;
  readonly cellZ: number;
  readonly block: BlockId;
  readonly face: number;
  readonly prop: number;
}

export interface SpawnEvent extends EventBase {
  readonly type: 'spawn';
  readonly entity: EntityId;
}

/**
 * Movimento com som/câmera: pulo, pouso (com a velocidade de queda), deslize, degrau; M14 (C): `slam` = o empurrado bateu
 * num bloco (a velocidade contra ele; o dano vem no `hit` do mesmo tick).
 */
export interface MoveEvent extends EventBase {
  readonly type: 'move';
  readonly entity: EntityId;
  readonly move: 'jump' | 'land' | 'slide' | 'step' | 'slam';
  readonly speed: number;
}

/**
 * M2: `weapon` é o código da arma (`WEAPON_CODE`). `cook` = puxou o pino da granada (segurando o gatilho). RF
 * (revisão): `forced` = a troca foi da sim, não do pedido (`switch`: o loot, a arma do mapa, a compra, o dono, a
 * última granada que saiu da mão): só essa o mapeador do humano segue (as pedidas ele já sabe).
 */
export interface WeaponEvent extends EventBase {
  readonly type: 'weapon';
  readonly entity: EntityId;
  readonly weapon: number;
  readonly action: 'switch' | 'reloadStart' | 'reloadEnd' | 'empty' | 'cook';
  readonly forced: boolean;
}

/**
 * M2 (fase 1b): projétil (foguete, granada). `launch` quando sai (da arma, ou caindo da mão de quem morreu
 * cozinhando), `bounce` quando a granada quica forte (som). `index` é o slot no pool
 * (`SimView.projectiles`); o render acompanha a posição por lá. M10 (fase 7): `stick` quando o virote da besta crava
 * num bloco: (x, y, z) é o ponto na superfície e (vx, vy, vz) a velocidade da chegada (a direção do virote preso). O
 * projétil sai do pool no mesmo tick; o virote preso é só do render.
 */
export interface ProjectileEvent extends EventBase {
  readonly type: 'projectile';
  readonly action: 'launch' | 'bounce' | 'stick';
  readonly index: number;
  readonly weapon: number;
  readonly owner: EntityId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
}

/** M2 (fase 1b): explosão (clarão, cubinhos, som, tremor). O dano vem em `hit`s à parte. */
export interface ExplosionEvent extends EventBase {
  readonly type: 'explosion';
  readonly owner: EntityId;
  readonly weapon: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

/** M1: golpe corpo a corpo do zumbi (animação e som; o dano vem num `hit` à parte quando acerta). */
export interface MeleeEvent extends EventBase {
  readonly type: 'melee';
  readonly attacker: EntityId;
  /** `NULL_ENTITY` quando errou. */
  readonly target: EntityId;
  /**
   * M14: o código da arma que golpeou (no Gun Game a da mão pode trocar no mesmo tick); `WEAPON_NONE` = o golpe do zumbi.
   */
  readonly weapon: number;
}

/**
 * M2 (fase 2b): caixinha de munição. `drop` quando cai de quem morreu (`entity` = o morto), `take` quando alguém pega
 * (`entity` = quem pegou). `index` é o slot no pool (`SimView.pickups`).
 */
export interface PickupEvent extends EventBase {
  readonly type: 'pickup';
  readonly action: 'drop' | 'take';
  readonly index: number;
  readonly entity: EntityId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** M3 (fase 4d): `PICKUP_KIND` (a caixinha do Warfare ou um drop do Zombies). */
  readonly kind: number;
}

/**
 * M2 (fase 2b): Destravar. De onde (`from*`) para onde (pés, m); `respawned` = o bot travou pela 3ª vez na vida e
 * foi para um spawn. O F2 registra o ponto de origem para corrigir o mapa.
 */
export interface UnstuckEvent extends EventBase {
  readonly type: 'unstuck';
  readonly entity: EntityId;
  readonly fromX: number;
  readonly fromY: number;
  readonly fromZ: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly respawned: boolean;
}

/**
 * M5 (fase 5d): um aviso de bobo, sem texto. `kind` 0 = ping no ponto (x, y, z) onde a mira bateu, para o time; 1..4 =
 * um dos 4 emotes, para todos (x, y, z = acima da cabeça de quem mandou). Ver `systems/signals.ts`.
 */
export interface SignalEvent extends EventBase {
  readonly type: 'signal';
  readonly entity: EntityId;
  readonly kind: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * M6 (fase 1): um ponto do Domination mudou de dono: `captured` (o time `team` dominou o ponto `index`) ou
 * `neutralized` (o time `team` perdeu o ponto, que ficou neutro). Ver `systems/domination.ts`.
 */
export interface PointEvent extends EventBase {
  readonly type: 'point';
  readonly index: number;
  readonly team: number;
  readonly action: 'captured' | 'neutralized';
}

export interface MatchPhaseEvent extends EventBase {
  readonly type: 'matchPhase';
  readonly phase: MatchPhase;
}

/**
 * M3 (fase 2c): o bobo `entity` caiu (`down`, por `by`), foi levantado (`revive`, por `by`) ou levantou sozinho
 * (`selfRevive`). Sangrar até morrer sai como um `kill` com a arma `WEAPON_BLEED_OUT`.
 */
export interface DownEvent extends EventBase {
  readonly type: 'down';
  readonly entity: EntityId;
  readonly by: EntityId;
  readonly action: 'down' | 'revive' | 'selfRevive';
}

/** M3 (fase 2a): o Bobo Zombies abriu (`start`) ou limpou (`clear`) a onda `wave`. */
export interface WaveEvent extends EventBase {
  readonly type: 'wave';
  readonly wave: number;
  readonly action: 'start' | 'clear';
}

/**
 * M3 (fase 3d): janela `index`: um zumbi arrancou uma tábua (`tear`), o chefão arrancou todas (`break`) ou um bobo
 * repôs uma (`repair`); `planks` = quantas sobraram; `by` = quem.
 */
export interface BarricadeEvent extends EventBase {
  readonly type: 'barricade';
  readonly index: number;
  readonly action: 'tear' | 'break' | 'repair';
  readonly planks: number;
  readonly by: EntityId;
}

/** M3 (fase 3d): porta `index`: `by` comprou (`open`) ou tentou sem pontos (`denied`); `cost` = o preço. */
export interface DoorEvent extends EventBase {
  readonly type: 'door';
  readonly index: number;
  readonly action: 'open' | 'denied';
  readonly cost: number;
  readonly by: EntityId;
}

/**
 * M3 (fase 4a): compra na parede `index`: `by` levou a arma `item` (`weapon`) ou recarregou a munição dela
 * (`ammo`), por `cost`; `denied` = sem pontos.
 */
export interface PurchaseEvent extends EventBase {
  readonly type: 'purchase';
  readonly index: number;
  readonly kind: 'weapon' | 'ammo' | 'perk';
  readonly action: 'ok' | 'denied';
  readonly item: number;
  readonly cost: number;
  readonly by: EntityId;
}

/**
 * M3 (fase 4b): a Caixa Misteriosa na posição `index`: `by` pagou (`open`; sem pontos, `denied`), saiu a arma
 * `weapon` (`offer`), `by` pegou (`take`), ninguém pegou a tempo (`expire`) ou saiu o ursinho e ela foi para a
 * posição `index` (`move`; `by` recebeu os pontos de volta).
 */
export interface BoxEvent extends EventBase {
  readonly type: 'box';
  readonly index: number;
  readonly action: 'open' | 'denied' | 'offer' | 'take' | 'expire' | 'move';
  readonly weapon: number;
  readonly by: EntityId;
}

/**
 * M9 (fase 4): a resposta de um comando do dono (`Sim.command`), no passo em que ele valeu. `seq` é o número que o
 * `command` devolveu; `entity` é o bot (no `spawnBot`, o que entrou; `NULL_ENTITY` no `setModifier` e no `spawnBot`
 * recusado); `reason` é o motivo da recusa (`none` quando `ok`). Só local: não vai pela rede (quem usa as ferramentas
 * é o host; os amigos veem o efeito pelo snapshot).
 */
export interface OwnerEvent extends EventBase {
  readonly type: 'owner';
  readonly seq: number;
  readonly command: OwnerCommandKind;
  readonly entity: EntityId;
  readonly ok: boolean;
  readonly reason: OwnerFail;
}

/**
 * RF (o Royale de faca, 29/11/2026): o abate deu `amount` balas de reserva à arma `weapon` (o código) de `entity` (a da
 * mão; de faca, a primária, senão a secundária). Só no Royale; a HUD mostra o "+N" perto da munição.
 */
export interface AmmoEvent extends EventBase {
  readonly type: 'ammo';
  readonly entity: EntityId;
  readonly weapon: number;
  readonly amount: number;
}

/**
 * M14 (G): o nível de `entity` mudou no Gun Game, de `from` para `to` (0 = o primeiro degrau; `to` igual ao tamanho da
 * escada = fechou e venceu). `reason`: `kill` (um abate), `stab` (deu a facada), `catchUp` (o empurrãozinho: subiu 2 ou
 * 3) ou `stabbed` (levou a facada e caiu; com `from` e `to` 0, estava no primeiro degrau e só perdeu os abates dele).
 * `by` é o outro lado: quem morreu nas subidas, quem deu a facada na queda. Sai no fim do dano, depois dos `kill` do
 * tick: um por bobo que subiu (com todos os abates dele no tick), o de quem venceu e depois as quedas.
 */
export interface LadderEvent extends EventBase {
  readonly type: 'ladder';
  readonly entity: EntityId;
  readonly from: number;
  readonly to: number;
  readonly reason: LadderReason;
  /** Foi de facada (o `reason` pode ser `catchUp`). */
  readonly stab: boolean;
  readonly by: EntityId;
}

export type SimEvent =
  | ShotEvent
  | HitEvent
  | KillEvent
  | ImpactEvent
  | SpawnEvent
  | MoveEvent
  | WeaponEvent
  | MeleeEvent
  | MatchPhaseEvent
  | WaveEvent
  | DownEvent
  | ProjectileEvent
  | ExplosionEvent
  | PickupEvent
  | UnstuckEvent
  | BarricadeEvent
  | DoorEvent
  | PurchaseEvent
  | BoxEvent
  | SignalEvent
  | PointEvent
  | RicochetEvent
  | OwnerEvent
  | AmmoEvent
  | LadderEvent;

export type SimEventType = SimEvent['type'];
