import { WEAPON_CODE, type WeaponCategory, type WeaponDef } from '@boboforces/sim';

/**
 * Números da IA do M1 (tecnico.md §8.1–§8.3, gameplay.md §6.3). Tudo em segundos/metros; o diretor converte para ticks
 * pelo `hz` da partida. Orçamentos em UNIDADES DE TRABALHO por tick (raios, nós de A*), nunca em ms (regra 10).
 */

/**
 * Orçamento por tick, somando todos os bots e zumbis (tecnico.md §8.3, perfil do Switch 3–4P). Os valores do M1 ficam
 * aqui (padrão); o perfil da plataforma passa a escolher no M2 (pedido de contrato no relatório da frente).
 */
/** Orçamento de trabalho da IA por tick (unidades de trabalho, nunca ms: regra 10). */
export interface AiBudget {
  readonly raysPerTick: number;
  readonly pathNodesPerTick: number;
  readonly pathSlice: number;
}

/** Orçamento padrão (PC). O `game` passa o do perfil da plataforma em `BotDirectorConfig.budget`. */
export const AI_BUDGET = {
  /** Raios de percepção (DDA de linha de visão) por tick. */
  raysPerTick: 16,
  /** Nós de A* expandidos por tick. */
  pathNodesPerTick: 800,
  /**
   * Fatia de A* por chamada de `findPath`. O contrato não diz quantos nós a chamada expandiu, então o diretor desconta
   * a fatia inteira (conta para cima): no máximo `pathNodesPerTick / pathSlice` chamadas por tick.
   */
  pathSlice: 200,
} as const satisfies AiBudget;

/**
 * LOD de IA (tecnico.md §8.3). A: engajado ou a até `nearM` de um observador (câmera de humano); B: o resto. Sem
 * humanos na partida (golden, robô de balanceamento), todo bot é A. O nível C (Royale) não existe no M1.
 */
export const AI_LOD = {
  nearM: 25,
  /** Percepção (Hz) e candidatos por percepção (cada candidato custa até 2 raios: cabeça e tronco). */
  perceptionHzA: 10,
  perceptionHzB: 4,
  candidatesA: 4,
  candidatesB: 2,
  /** Intervalo mínimo entre pedidos de caminho do mesmo bot (s): replaneja até 2×/s no A e 0,5×/s no B. */
  replanSA: 0.5,
  replanSB: 2,
  /**
   * M7 (fase 7): o nível C (só no Royale): a mais de `farM` de todo humano, percebe a 1 Hz e replaneja a cada 4 s; a
   * luta entre bots longe continua sendo a da sim (o tiro é barato), só a cabeça do bot pensa menos.
   */
  farM: 60,
  perceptionHzC: 1,
  replanSC: 4,
} as const;

/**
 * Percepção (gameplay.md §6.3): cone de 120°, alcance = visão da partida, audição por estado do corpo. M12 (fase 7a):
 * são os padrões; a regra do bot (`rules.visionDeg`, `visionRange`, `hearing`) muda cada um por cérebro.
 */
export const AI_SENSES = {
  viewConeDeg: 120,
  /** Ouve tiro a 50 m, passo correndo a 15 m, andando a 6 m (agachado: nada). */
  hearShotM: 50,
  hearSprintM: 15,
  hearWalkM: 6,
  /** Acima disto (m/s) o corpo "faz barulho de passo". */
  hearStepSpeed: 1.5,
  /** Memória do alvo que sumiu da vista (s) e de onde ele foi visto ou ouvido (s). */
  memoryS: 3,
  chaseS: 6,
  /** Depois de tomar dano, olha em volta (360°) por este tempo (s). */
  alertS: 1,
  /**
   * M12 (fase 7a): o N0 (Zumbi) ouve tiro só até aqui (m) e não ouve passo: investigar sons é do N1 (GDD §4.4.1). Os
   * raios de audição de todos os níveis ainda multiplicam pela regra `hearing` do bot.
   */
  hearShotN0M: 25,
} as const;

/**
 * M12 (fase 7a): os bots percebem e miram como gente (ARCHITECTURE §23.7; `senses.ts` e `aim-feel.ts`). Tempos em
 * segundos, distâncias em metros.
 */
export const AI_FEEL = {
  /** A reação de cada aquisição: × (1 + `reactionJitter`·N(0,1)), presa entre `reactionMinMul` e `reactionMaxMul`. */
  reactionJitter: 0.15,
  reactionMinMul: 0.7,
  reactionMaxMul: 1.5,
  /** Alvo na borda do cone (mais que `edgeFrac` do meio-cone fora do centro da vista): a reação × `edgeMul`. */
  edgeFrac: 0.6,
  edgeMul: 1.4,
  /** Durante a reação o bot gira a esta fração da velocidade, sem andar, sem pular e sem ADS. */
  reactingTurnMul: 0.3,
  /**
   * O alvo atual fora de vista por mais que `regainGapS`: voltar a ele custa `regainFrac` da reação; `regainHoldFrac`
   * se o bot segurava o ângulo (tática do N2) e o alvo reaparece a até `regainHoldDeg` da mira.
   */
  regainGapS: 0.35,
  regainFrac: 0.5,
  regainHoldFrac: 0.25,
  regainHoldDeg: 10,
  /** O alvo atual colado (a menos disto, m) não precisa do cone: o bot sente quem passa encostado nele. */
  touchM: 2,
  /**
   * Revisão: o zumbi-alvo a até `touchZombieM` (o `AI_SUPPORT.fightM`) também não precisa do cone (ele faz barulho e
   * encosta): o bot de apoio larga o reviver para atirar nele mesmo de costas, como antes da fase 7a.
   */
  touchZombieM: 4,
  /**
   * O erro da mira é um Ornstein-Uhlenbeck (deriva em vez de pular): a cada `errorStepS`, z ← ρ·z + √(1 − ρ²)·N(0,1),
   * com ρ = `errorRho`; o erro é z × a escala do nível (a mesma de antes: 3× na aquisição até 1× no fim).
   */
  errorStepS: 0.1,
  errorRho: 0.7,
  /** A velocidade do alvo que o bot estima segue a real com atraso τ = `lagFrac`·reação; a mira vai em pos − (v − v̂)·τ. */
  lagFrac: 0.3,
  /**
   * Revidar quem bate: levou dano de outro inimigo, mais perto que o alvo atual e com linha de visão (até 2 raios, no
   * máximo a cada `retaliateEveryS`): troca para ele com a reação de `skill.targetSwitchS` e o erro inicial ×
   * `switchErrorMul` (volta a 1× junto com o fechar da mira).
   */
  retaliateEveryS: 0.5,
  switchErrorMul: 2,
  /** Rajadas: arma automática acima de `burstMinM`: `burstBase + burstPerHold·triggerHold` tiros e pausa sorteada. */
  burstMinM: 12,
  burstBase: 3,
  burstPerHold: 10,
  burstPauseMinS: 0.15,
  burstPauseMaxS: 0.3,
  /**
   * Sem fila indiana: indo ao ponto onde ouviu, levou tiro, viu ou pegou o aviso, cada bot desvia `spreadMinM` a
   * `spreadMaxM` para o lado (o lado e a distância pelo índice), no máximo metade da distância até o ponto.
   */
  spreadMinM: 1.5,
  spreadMaxM: 3,
  /** O lado do desvio é refeito quando a pista anda mais que isto (m). */
  spreadRedoM: 2,
  /**
   * O passeio que vai ao tiroteio (N1+): um inimigo atirou nos últimos `gunfireRecentS` entre o raio de audição de
   * tiro e `gunfireMaxM` (× `hearing`): chance `gunfireChance` de passear para um nó a até `gunfireSpreadM` dele.
   */
  gunfireRecentS: 2,
  gunfireMaxM: 120,
  gunfireChance: 0.5,
  gunfireSpreadM: 10,
  /**
   * O mato esconde (GDD §4.4.1): candidato novo com o corpo numa planta (capim alto, flores, arbusto: cruz que balança
   * e não tapa a vista) só é notado a `plantRangeMul` do alcance; agachado, `plantCrouchMul` com teto de
   * `plantCrouchMaxM`; a menos de `plantNearM` ou tendo atirado há até `plantShotS`, normal.
   */
  plantRangeMul: 0.5,
  plantCrouchMul: 0.25,
  plantCrouchMaxM: 12,
  plantNearM: 3,
  plantShotS: 1,
  /** Conhecimento "sabe a área": a cada `areaEveryS`, sem pista, o ponto do inimigo mais perto ± `areaSpreadM`. */
  areaEveryS: 10,
  areaSpreadM: 15,
  /** Andando com pista a até `lookLastKnownM` e a até `lookLastKnownDeg` do rumo, olha para ela na altura do olho. */
  lookLastKnownM: 30,
  lookLastKnownDeg: 100,
  /** Olhando para a pista, corre com ela a até tantos graus do rumo (com a mira no rumo, até 30°). */
  lookSprintDeg: 60,
} as const;

/** Seguidor de caminho (os dois cérebros). */
export const AI_PATH = {
  /** Chegou no ponto (m, no plano) e diferença de altura aceita (m). */
  arriveM: 0.45,
  arriveDy: 1.2,
  /** O objetivo andou mais que isto (m) desde o pedido: pede caminho de novo. */
  replanGoalM: 2.5,
  /** Longe do próximo ponto mais que isto (m) ou caiu: pede caminho de novo. */
  offPathM: 4,
  /**
   * Caiu: os pés mais que isto (m) abaixo da ponta mais baixa do segmento que o bot segue. M10 (fase 1c): era a ponta
   * de chegada, e a rota caía no pé de todo lance reto de escada mais alto que isto.
   */
  fellM: 2.5,
  /** Pula para o ponto da ligação de pulo a esta distância (m) se ele estiver mais alto que um degrau. */
  jumpTriggerM: 1.3,
  /** Sem andar `stuckMoveM` em `stuckS`: pula; 2 vezes seguidas: pede caminho; 4: desiste do objetivo. */
  stuckS: 0.75,
  stuckMoveM: 0.35,
  /**
   * M2 (fase 2b, GDD §3.8): sem alvo à vista e sem progresso por `unstuckS` (nem `unstuckProgressM` mais perto do
   * objetivo, nem `unstuckMoveM` andados no plano), aperta Destravar; a sim leva ao nó livre mais perto fora da vista
   * dos humanos e, na 3ª vez, a um spawn. Trocar de objetivo sozinho não conta (o bot numa ilha da navegação troca
   * sem sair do lugar).
   */
  unstuckS: 8,
  unstuckProgressM: 1,
  unstuckMoveM: 2,
  /** Afasta-se de corpos a menos disto (m), sem RVO (tecnico.md §8.1). */
  separationM: 0.9,
  separationWeight: 0.8,
  /** Capacidade de cada caminho (nós). */
  pathCapacity: 256,
  /**
   * M9 (fase 1): o bot gigante (Bots gigantes) prefere o céu aberto: cada nó com menos que `giantHeadroomM` (a altura
   * dele, 3 × 1,75 m) do piso ao teto custa `giantHeadroomCost` m a mais no A*. Só preferência: a caixa dele é a
   * normal e ele passa por baixo de tudo que um bobo passa.
   */
  giantHeadroomM: 5.25,
  giantHeadroomCost: 2,
} as const;

/**
 * M2 (fase 3c): cobertura do N1 (gameplay.md §6.3). Ao tomar dano, a chance de correr para a cobertura é
 * `baseChance + cautionWeight·cautela − aggressionWeight·agressividade` (+ `lowHpBonus` com a vida abaixo de
 * `lowHpFrac`). A cobertura é um nó da navegação a `minM`..`maxM` m, para o lado oposto da ameaça (±`spreadDeg`), de
 * onde o olho da ameaça (`threatEyeM`) não vê o olho do bot agachado (`coverEyeM`); `samples` tentativas.
 */
export const AI_COVER = {
  baseChance: 0.35,
  cautionWeight: 0.5,
  aggressionWeight: 0.35,
  lowHpFrac: 0.5,
  lowHpBonus: 0.3,
  samples: 8,
  spreadRad: (75 * Math.PI) / 180,
  minM: 3,
  maxM: 9,
  threatEyeM: 1.55,
  coverEyeM: 0.85,
  arriveM: 0.8,
  /** Indo para a cobertura com o alvo mais perto que isto (m): troca tiro em vez de correr. */
  fightBelowM: 5,
  /** Tempos (s): desiste de chegar, fica agachado (mínimo + até `holdExtraS` pela paciência), espera para a próxima. */
  goingS: 5,
  holdMinS: 1.2,
  holdExtraS: 2.5,
  cooldownS: 4,
} as const;

/**
 * M2 (fase 3d): segurar o ângulo (N2): ao perder o alvo de vista, chance `baseChance + patienceWeight·paciência −
 * aggressionWeight·agressividade` de ficar parado mirando onde ele sumiu, por `minS` + até `extraS` pela paciência.
 */
export const AI_HOLD = { baseChance: 0.2, patienceWeight: 0.6, aggressionWeight: 0.3, minS: 1, extraS: 2 } as const;

/**
 * M2 (fase 3d): flanquear (N2): chance `baseChance + patienceWeight·paciência` ao perder o alvo a `minM`..`maxM` m;
 * o ponto de flanco fica `backM` atrás da última posição do inimigo (do lado do bot) e `sideM` para o lado; desiste
 * em `timeoutS`.
 */
export const AI_FLANK = {
  baseChance: 0.15,
  patienceWeight: 0.5,
  minM: 10,
  maxM: 45,
  backM: 4,
  sideM: 10,
  timeoutS: 8,
} as const;

/**
 * M2 (fase 3d): recuar (N2): com o alvo à vista e a vida abaixo de `belowBase + belowCaution·cautela` da cheia, corre
 * para uma cobertura a `minM`..`maxM` m e fica lá até `untilHpFrac` da vida (ou `holdS`).
 */
export const AI_RETREAT = {
  belowBase: 0.25,
  belowCaution: 0.25,
  minM: 8,
  maxM: 16,
  untilHpFrac: 0.8,
  holdS: 8,
} as const;

/**
 * M2 (fase 3d): granada (N2): o inimigo sumiu há até `memoryS` a `minM`..`maxM` m (fora do raio da própria
 * explosão); sorteio pelo `skill.grenadeUse` no máximo a cada `decideS`. Mira o arco com tolerância `aimTolDeg`, cozinha
 * o pavio menos o voo e `fuseSlackS` (até `maxCookS`), e espera `cooldownS` para a próxima.
 */
export const AI_GRENADE = {
  minM: 7,
  maxM: 25,
  memoryS: 4,
  decideS: 1.5,
  switchS: 0.45,
  aimTolDeg: 3,
  fuseSlackS: 0.4,
  maxCookS: 1.2,
  cooldownS: 8,
} as const;

/**
 * M2 (fases 3e e 3f): o time (N3) e o leitor (N4).
 * - Avisos: anel de `pingCapacity`; cada bot avisa no máximo a cada `pingEveryS`; quem está sem pista vai atrás de
 *   aviso com até `pingMaxAgeS` a até `pingMaxM`.
 * - Dupla/trio: segue o objetivo de um líder (aliado N3 de controlador menor) a até `buddyM`, escolhido há até
 *   `buddyGoalAgeS`, com `buddyOffsetM` de folga. Cerco: o flanco ganha `siegeFlankBonus` e o lado vem do índice.
 * - Calor (N4): células de `heatCellM`, amostra a cada `heatSampleS`, meia-vida `heatHalfLifeS` (a memória decai em
 *   ~2 min, gameplay.md §6.3); abate de humano pesa `heatKillWeight`, morte do time pesa `dangerWeight`.
 * - Uso do calor: caçar (`huntChance` de passear para a célula quente a `huntMinM`..`huntMaxM`), evitar passeio em
 *   célula com perigo ≥ `dangerAvoid`, pré-mirar a célula quente a `preAimMinM`..`preAimMaxM` a cada `preAimEveryS`,
 *   granada na célula quente (metade da chance de granada) e fingir recuar (`fakeRetreatChance` ao achar um alvo com
 *   mais de `fakeRetreatHpFrac` da vida).
 */
export const AI_TEAM = {
  pingCapacity: 16,
  pingEveryS: 1,
  pingMaxAgeS: 3,
  pingMaxM: 60,
  buddyM: 25,
  buddyGoalAgeS: 10,
  buddyOffsetM: 3,
  siegeFlankBonus: 0.3,
  heatCellM: 4,
  heatSampleS: 1,
  heatHalfLifeS: 60,
  heatKillWeight: 5,
  dangerWeight: 3,
  minHeat: 3,
  huntChance: 0.5,
  huntMinM: 12,
  huntMaxM: 60,
  dangerAvoid: 2.5,
  preAimMinM: 8,
  preAimMaxM: 40,
  preAimEveryS: 1,
  fakeRetreatChance: 0.15,
  fakeRetreatHpFrac: 0.7,
} as const;

/**
 * M2 (fase 3g): o comportamento visível de cada personalidade (gameplay.md §6.4; `persona.ts`). Tempos em segundos e
 * distâncias em metros.
 */
export const AI_PERSONA = {
  /** Pulinhos de bobeira andando: a cada `hopEveryS`, chance `bobeira·hopWeight`. */
  hopEveryS: 1,
  /** M2 (fase 5d): o Alvo que anda troca de lado a cada tanto. */
  dummyStrideS: 1.4,
  hopWeight: 0.4,
  /** Rusher e Kamikaze: correm até o contato (passando desta folga além da distância preferida) e pulam em combate. */
  sprintGapM: 6,
  rusherJumpMinS: 0.7,
  rusherJumpMaxS: 1.6,
  /** Lunático: troca de intenção a cada 2–5 s; distância sorteada; tiro pro alto (graus acima do horizonte, s). */
  lunaticIntentMinS: 2,
  lunaticIntentMaxS: 5,
  lunaticRangeMinM: 2,
  lunaticRangeMaxM: 35,
  lunaticSkyDeg: 65,
  lunaticSkyS: 0.8,
  lunaticJumpS: 0.6,
  /**
   * Covarde: foge com a vida abaixo de `cowardFleeHp` (precisa do recuo do N2) e manda um aviso de ajuda; mantém
   * `cowardKeepFrac` da distância preferida; finge de morto com a vida abaixo de `playDeadBelowHp` (uma vez por vida).
   */
  cowardFleeHp: 0.6,
  cowardKeepFrac: 0.5,
  playDeadBelowHp: 0.4,
  playDeadChance: 0.35,
  playDeadS: 4,
  /**
   * Camper: um ponto com visão (o mais alto de `campSamples` nós a `campMinM`..`campMaxM` m); fica lá
   * `campHoldS + paciência·campHoldExtraS`, agachado, olhando em volta ±`campScanDeg`; sai depois de `campKills`
   * abates, ao tomar dano (foi descoberto) ou no fim do tempo, e tenta outro ponto depois de `campRetryS`.
   */
  campSamples: 10,
  campMinM: 8,
  campMaxM: 50,
  campHoldS: 20,
  campHoldExtraS: 40,
  campKills: 2,
  campScanDeg: 35,
  campRetryS: 5,
  /** Estrategista (N2+): bônus na chance de flanquear ao perder o alvo; anda com o time sem precisar do N3. */
  strategistFlankBonus: 0.35,
  /**
   * Kamikaze e Caçador: a presa (o Caçador escolhe o humano com mais abates; o Kamikaze, o humano mais perto), refeita
   * a cada `quarryEveryS`; sem pista, vão até ela com um erro de até `pursuitNoiseM`, refeito a cada `pursuitEveryS`.
   */
  quarryEveryS: 10,
  pursuitEveryS: 4,
  pursuitNoiseM: 6,
  /** Kamikaze: com granada, a menos disto do alvo troca para ela e segura o gatilho até explodir na mão. */
  kamikazeBoomM: 3,
  // M12 (fase 7b): o Suporte segue numa vaga (`AI_GROUP`) e o Palhaço comemora pelo `AI_CELEBRATE` (`config-group.ts`).
} as const;

/** M2 (fase 3c): patrulha do N1: olhando em volta enquanto anda sem pista do inimigo (a cada 1,5–3,5 s, ±`deg`). */
export const AI_PATROL = { everyMinS: 1.5, everyMaxS: 3.5, holdS: 0.7, deg: 40 } as const;

/** Soldado N0 (o bot "burro" do M1: alvo visível, rota pelo A*, fuzil; sem tática). */
export const AI_SOLDIER = {
  /** Folga angular extra para apertar o gatilho, além do tamanho aparente do alvo (graus). */
  fireToleranceDeg: 1,
  /** ADS a partir desta distância (m). */
  adsMinM: 8,
  /** Troca tiro chegando mais perto acima desta distância (m). */
  approachM: 30,
  /** Corre se o caminho restante passar disto (m) e estiver virado para onde vai. */
  sprintMinM: 8,
  sprintMaxTurnDeg: 30,
  /** Passeio: novo objetivo depois deste tempo (s) e tentativas de achar um nó alcançável. */
  wanderS: 15,
  wanderTries: 4,
  /**
   * M10 (fase 1c): o prazo do passeio cresce com a rota recebida: rota ÷ `wanderPaceMps` (ritmo folgado: curva, escada
   * e briga no caminho), contado de quando a rota chega, nunca menos que `wanderS` nem mais que `wanderMaxS` desde a
   * escolha. Com 15 s fixos, o andar de cima do outro lado do mapa vencia antes de o bot chegar.
   */
  wanderPaceMps: 3,
  wanderMaxS: 45,
  /**
   * M10 (fase 1c): o passeio às vezes sobe. Com a chance `upperChance`, sorteia um dos lugares com o piso a pelo menos
   * `upperRiseM` acima dos pés do bot (M11, fase 2: o lugar é um piso plano, `NavLevels`; era o andar, uma faixa de
   * 3 m) e até `upperSamples` nós dele; vale o primeiro na área jogável (o andar de cima, a torre, o deque, a
   * passarela); senão, o passeio de sempre. Sem isso, o sorteio uniforme por nó quase nunca caía no alto (o térreo tem
   * muito mais nós).
   */
  upperChance: 0.3,
  upperSamples: 8,
  upperRiseM: 2.5,
  /**
   * M11 (fase 2): o lugar (`NavLevels`): nós em pé ligados com degrau de no máximo `upperPlaceStepM` (o piso de 3,75 e
   * 4 m do Construto é um lugar só; o degrau de 0,5 m da escada separa), com pelo menos `upperPlaceMinNodes` nós, 2
   * colunas em X e 2 em Z e `upperPlaceMinNodes` nós na área jogável (revisão da fase 2).
   */
  upperPlaceStepM: 0.25,
  upperPlaceMinNodes: 4,
  /**
   * M6 (fase 1): no Domination, 1 bot em cada tantos defende um ponto do time. M10: contados dentro de cada time (com
   * 3: o 2º, o 5º…; `markPointDefenders`), não pelo controlador global.
   */
  pointDefenderEvery: 3,
  /** M6 (fase 1): quem ataca escolhe outro ponto (não o mais perto) com esta chance, para o time se espalhar. */
  pointSpreadChance: 0.25,
  /**
   * M6 (fase 3): no Juggernaut, os caçadores vão ao Jugg (sempre sabem onde ele está) num ponto a até tantos metros
   * dele, para cercar em vez de fazer fila; o Jugg vai no caçador mais perto.
   */
  juggSpreadM: 5,
  /**
   * M6 (fase 6b): na Horda armada, o soldado vai num ponto a até tantos metros do bobo do time dos humanos mais perto (a
   * horda chega por janelas diferentes); o bot de apoio fica a até `hordeGuardM` do humano.
   */
  hordeSpreadM: 3,
  hordeGuardM: 3,
  /**
   * M9 (fase 2): na eliminação do Bobo Sandbox (sem respawn), o passeio é o inimigo vivo mais perto, num ponto a até
   * tantos metros dele: ninguém fica rodando à toa e a partida acaba.
   */
  huntSpreadM: 6,
  /**
   * Refaz a escolha da parte visível da cabeça ou do tronco do alvo (`visibleAimOffset`, ~26 raios: ~10 µs com JIT e
   * 0,23–0,26 ms jitless) a cada (s), além de na troca de alvo e de postura dele.
   */
  visibleAimRefreshS: 0.5,
  /**
   * Teto de escolhas da mira visível por tick, somando todos os bots; quem passa do teto espera o tick seguinte com a
   * escolha anterior. Sem o teto, até 9 (1 humano + 24 bots) e 17 (4 + 48) escolhas caíam no mesmo tick: um pico de
   * vários ms no interpretador (proxy do Switch). A demanda média é 0,3–1,1 por tick nesses cenários.
   */
  visibleAimPerTick: 2,
} as const;

/**
 * Como o soldado usa cada categoria de arma (M2, fase 1d; gameplay.md §4.2 "cada arma tem 1 papel e 1 fraqueza"). A
 * IA decide pela arma NA MÃO (troca de slot leva 0,4 s).
 */
export interface AiWeaponUse {
  /** Chega mais perto acima desta distância (m). */
  readonly approachM: number;
  /** Recua abaixo desta distância (m; 0 = nunca). */
  readonly retreatM: number;
  /** ADS a partir desta distância (m; `Infinity` = nunca). */
  readonly adsMinM: number;
  /** Só atira com o ADS completo (a sniper espalha 6° no quadril). */
  readonly needFullAds: boolean;
  /** Abaixo desta distância (m) troca a primária pela pistola (0 = nunca): foguete (autodano) e sniper (lenta). */
  readonly pistolBelowM: number;
  /**
   * Mira no pé do alvo com antecipação pela velocidade do projétil (foguete; M10: o lança-granadas, com a queda do arco
   * também).
   */
  readonly splash: boolean;
  /** M14: com ela na primária, nada de faca com o alvo colado (as escopetas matam de perto). Ausente = não. */
  readonly closeKill?: boolean;
  /** M14 (B): não puxa o gatilho além disto (m): o jato, o confete e o sopro não chegam lá. Ausente = sem teto. */
  readonly fireMaxM?: number;
  /** M14 (B): além disto (m), corre para cima do alvo em vez de trocar tiro. Ausente = nunca. */
  readonly rushM?: number;
  /** M14 (B): além disto (m), usa a secundária (se tiver bala). Ausente = nunca. */
  readonly pistolBeyondM?: number;
  /** M14 (B): pente vazio com o alvo à vista: saca a secundária em vez de recarregar na cara dele. Ausente = não. */
  readonly swapEmpty?: boolean;
  /**
   * M14 (B): no Gun Game, chega até isto (m), não recua e, de perto, saca a faca como com a sniper: na escada o que conta
   * é o tempo no degrau, não segurar a distância da arma. Ausente = como nos outros modos.
   */
  readonly ladderM?: number;
}

export const AI_WEAPON_USE: Readonly<Record<WeaponCategory, AiWeaponUse>> = {
  rifle: { approachM: 30, retreatM: 0, adsMinM: 8, needFullAds: false, pistolBelowM: 0, splash: false },
  lmg: { approachM: 30, retreatM: 0, adsMinM: 10, needFullAds: false, pistolBelowM: 0, splash: false },
  smg: { approachM: 12, retreatM: 0, adsMinM: 12, needFullAds: false, pistolBelowM: 0, splash: false },
  shotgun: {
    approachM: 6,
    retreatM: 0,
    adsMinM: Infinity,
    needFullAds: false,
    pistolBelowM: 0,
    splash: false,
    closeKill: true,
  },
  sniper: { approachM: 60, retreatM: 12, adsMinM: 0, needFullAds: true, pistolBelowM: 6, splash: false },
  explosive: { approachM: 30, retreatM: 8, adsMinM: 10, needFullAds: false, pistolBelowM: 5, splash: true },
  pistol: { approachM: 20, retreatM: 0, adsMinM: 10, needFullAds: false, pistolBelowM: 0, splash: false },
  melee: { approachM: 0, retreatM: 0, adsMinM: Infinity, needFullAds: false, pistolBelowM: 0, splash: false },
  throwable: { approachM: 20, retreatM: 0, adsMinM: Infinity, needFullAds: false, pistolBelowM: 0, splash: false },
  // M10 (fases 6 e 7): as armas novas. O DMR segura média e longa (recua de quem chega perto) e mira quase sempre (do
  // quadril abre 2,5°); o revólver é a pistola; a escopeta automática chega ainda mais perto que a pump; a besta (3,5° no
  // quadril, revisão) só atira com a mira cheia, como a sniper, e segura a média (o virote cai: a mira compensa o arco,
  // `combat`); o lança-granadas no pé, como o foguete, sem atirar colado.
  dmr: { approachM: 40, retreatM: 8, adsMinM: 4, needFullAds: false, pistolBelowM: 0, splash: false },
  revolver: { approachM: 18, retreatM: 0, adsMinM: 10, needFullAds: false, pistolBelowM: 0, splash: false },
  autoShotgun: {
    approachM: 5,
    retreatM: 0,
    adsMinM: Infinity,
    needFullAds: false,
    pistolBelowM: 0,
    splash: false,
    closeKill: true,
  },
  // M14 (B): na escada, de perto (era o degrau mais lento: 50 → 36 s).
  crossbow: { approachM: 30, retreatM: 6, adsMinM: 0, needFullAds: true, pistolBelowM: 0, splash: false, ladderM: 12 },
  launcher: { approachM: 22, retreatM: 8, adsMinM: 12, needFullAds: false, pistolBelowM: 5, splash: true },
};

/**
 * M14: a exceção POR ARMA (o código), quando a categoria não serve. Sem linha aqui, vale a da categoria.
 *
 * M14 (B): medido na arena (4 com a arma × 4 com o fuzil, Normal, 60 partidas de 90 s cada; K/D ± 0,03). O defeito era o
 * alcance: o bot soltava o confete a 11 m (ele chega a 9) e o jato a 9. As de perto agora só atiram onde pegam, correm até
 * lá e, de longe ou com o pente vazio na cara do alvo, sacam a pistola; o chiclete e o foguetinho miram no corpo (o
 * acerto direto é que mata), não no pé. As outras novas já rendiam o que a categoria rende.
 */
export const AI_WEAPON_USE_BY_CODE: Readonly<Partial<Record<number, AiWeaponUse>>> = {
  // O jato acaba aos 12 m (0,53 → 0,59).
  [WEAPON_CODE.beamSmg]: {
    ...AI_WEAPON_USE.smg,
    approachM: 5,
    adsMinM: Infinity,
    fireMaxM: 12,
    rushM: 14,
    pistolBeyondM: 14,
  },
  // É secundária: longe, quem atira é a primária (só com ela, 0,20 → 0,28).
  [WEAPON_CODE.pocketShotgun]: { ...AI_WEAPON_USE.shotgun, approachM: 2, fireMaxM: 6, rushM: 7 },
  // Dois tiros e 2 s de recarga: a pistola cobre a recarga (0,44 → 0,63).
  [WEAPON_CODE.doubleShotgun]: {
    ...AI_WEAPON_USE.shotgun,
    approachM: 4,
    fireMaxM: 9,
    pistolBeyondM: 12,
    swapEmpty: true,
  },
  // Empurra mais do que mata: com o inimigo colado, a faca; de longe, a pistola (0,06 → 0,39).
  [WEAPON_CODE.airCannon]: {
    ...AI_WEAPON_USE.shotgun,
    approachM: 3,
    closeKill: false,
    fireMaxM: 7,
    rushM: 7.5,
    pistolBeyondM: 8,
  },
  // O raio da explosão é curto (0,43 → 0,49) e o do chiclete só mata quem ficou com ele (0,55 → 0,57, um terço dos
  // suicídios).
  [WEAPON_CODE.miniRocket]: {
    ...AI_WEAPON_USE.explosive,
    approachM: 20,
    retreatM: 5,
    pistolBelowM: 3,
    splash: false,
    swapEmpty: true,
  },
  [WEAPON_CODE.stickyLauncher]: {
    ...AI_WEAPON_USE.launcher,
    approachM: 12,
    retreatM: 6,
    pistolBelowM: 3,
    splash: false,
    swapEmpty: true,
  },
};

/** Como o bot usa a arma: a linha dela (`AI_WEAPON_USE_BY_CODE`) ou a da categoria; sem arma, a do fuzil. */
export function aiWeaponUse(def: WeaponDef | null): AiWeaponUse {
  return def === null ? AI_WEAPON_USE.rifle : (AI_WEAPON_USE_BY_CODE[def.code] ?? AI_WEAPON_USE[def.category]);
}

/** Faca: troca para ela com o alvo colado (m) e volta para a arma de fogo longe disto (m). */
export const AI_KNIFE = { switchM: 1.6, backM: 3 } as const;

/**
 * M14 (G): a faca do Gun Game (`gun-game.ts`): até onde (m) o N1+ a saca com o pente vazio ou recarregando (`emptyM`),
 * com a arma ruim de perto (`awkwardM`: sniper, foguete, lança-granadas) e com o alvo de costas (`behindM`, dentro do
 * cone `behindCos`), e a folga para largar (`keepM`). `huntChance` é a chance de o passeio ir atrás de quem está no
 * último degrau, por inteligência, num ponto a até `huntSpreadM` dele.
 */
export const AI_GUN_GAME = {
  emptyM: 3,
  awkwardM: 4,
  behindM: 4,
  behindCos: 0.6,
  keepM: 1.5,
  huntChance: [0, 0.25, 0.35, 0.45, 0.55],
  huntSpreadM: 12,
} as const;

/** Volta da pistola para a primária só com o alvo esta folga (m) além do `pistolBelowM` (sem trocar sem parar). */
export const AI_PISTOL_HYSTERESIS_M = 2;

/** Zumbi do estresse (N0 puro: sabe onde estão os bobos, persegue pelo caminho e bate). */
/**
 * M3 (fase 3a): os bots de apoio do Bobo Zombies. Vão levantar o colega caído até esta distância (m) e seguram o usar
 * colados nele; com um zumbi à vista a menos de `fightM`, atiram primeiro.
 */
export const AI_SUPPORT = {
  reviveSeekM: 30,
  reviveReachM: 1.1,
  fightM: 4,
  /** Zumbi mais perto que isto (m): o bot recua atirando. */
  kiteM: 6,
  /**
   * M3 (fase 3d): sem alvo à vista e sem colega caído, conserta a janela com tábua faltando mais perto, até
   * `repairSeekM`: fica `repairSpotM` para dentro do vão, olhando para fora, e segura o usar.
   */
  repairSeekM: 20,
  repairSpotM: 0.8,
  repairReachM: 0.5,
} as const;

/** M3 (fase 3c): o flow field dos zumbis (`flow.ts`); o orçamento por tick é o de nós do A* (`AiBudget`). */
export const AI_FLOW = {
  /** Confere a cada (s) se o campo precisa ser refeito a partir dos bobos de pé. */
  rebuildS: 0.5,
  /** Refaz quando algum bobo de pé andou mais que isto (m) desde o último campo (perto, o zumbi vai direto). */
  sourceMoveM: 2,
} as const;

export const AI_ZOMBIE = {
  /** M6 (fase 6a): no Fortress, o zumbi que vai no gerador troca por um bobo a menos disto (m). */
  fortressPreyM: 5,
  /** Reavalia o alvo (o bobo vivo mais perto) a cada (s), no LOD A e no B. */
  retargetSA: 0.5,
  retargetSB: 1,
  /** Perto disto (m, mesma altura) vai direto, sem caminho. */
  directM: 4,
  /** Começa a golpear a esta distância (m) do alvo (o golpe da sim alcança 1,1 m). */
  attackM: 1.05,
  /** Giro do corpo (graus/s). */
  turnDegPerS: 360,
  /** Replaneja no máximo a cada (s), no LOD A e no B. */
  replanSA: 1,
  replanSB: 2,
} as const;

/**
 * M8 (fase 5): o Diretor de Partida (gameplay.md §6.8; GDD §4.4.4). Mede o K/D dos humanos (somados: no sofá, o do
 * grupo) numa janela móvel de 3 min amostrada a cada 10 s e, a cada 30 s, mexe só na mira dos bots: 1/4 de nível por
 * vez, dentro de ±1 nível do escolhido. Tudo nos ticks da sim (determinístico; no online, só o host tem bots).
 */
export const AI_DIRECTOR = {
  /** A cada quantos segundos de partida o Diretor lê o placar dos humanos. */
  sampleS: 10,
  /** A janela móvel, em amostras (18 × 10 s = 3 min). */
  windowSamples: 18,
  /** Um ajuste a cada quantas amostras (3 × 10 s = 30 s). */
  adjustSamples: 3,
  /** Abates + mortes dos humanos na janela para a medida valer (com menos, o Diretor espera). */
  minEvents: 4,
  /** A faixa do ajuste em quartos de nível (4 = ±1 nível). */
  maxQuarters: 4,
  /** A faixa de K/D dos humanos de cada objetivo: acima, os bots melhoram 1/4; abaixo, pioram 1/4. */
  targets: {
    relax: { min: 2, max: 3 },
    balanced: { min: 1, max: 1.5 },
    challenge: { min: 0.7, max: 1 },
  },
} as const;

/**
 * M8 (fase 6): as ordens aos bots aliados (gameplay.md §6.10). Ouvem os bots aliados mais perto de quem mandou (até
 * `maxBots`, dentro de `rangeM`); do N2 para cima, obedecem pela lealdade (com os cortes da pergunta Z6). A ordem vale
 * um tempo e cai quando o bot morre; o Vem comigo e o Me cobre caem também quando quem mandou morre.
 */
export const AI_ORDERS = {
  rangeM: 50,
  maxBots: 4,
  /** N0 e N1 ignoram. */
  minIntelligence: 2,
  /** Quanto tempo cada ordem vale (s). */
  followS: 60,
  holdS: 45,
  attackS: 40,
  coverS: 60,
  // M12 (fase 7b): o Vem comigo e o Me cobre seguem numa vaga atrás de quem mandou (`AI_GROUP`, `config-group.ts`).
  /** Segura aqui: fora de `holdM` do ponto, volta para ele. */
  holdM: 2.5,
  /** Ataca ali: chegando a `attackReachM` do ponto, a ordem acaba (caça dali); o "ali" vai até `attackRangeM`. */
  attackReachM: 4,
  attackRangeM: 80,
  /** Me revive: vai levantar quem mandou até esta distância (m). */
  reviveSeekM: 40,
  /** Quem recusou não sorteia de novo a mesma ordem do mesmo humano por este tempo (s): reenviar não vence a lealdade. */
  refuseS: 15,
  /** O Ataca ali cai no chão embaixo do ponto da mira até esta altura (m); sem chão, a ordem não vale. */
  groundDropM: 20,
  /** Os cortes da lealdade (pergunta Z6): o Covarde no Ataca ali (70% → 50%) e o Camper no Vem comigo (70% → 30%). */
  cowardAttackMul: 5 / 7,
  camperFollowMul: 3 / 7,
} as const;
