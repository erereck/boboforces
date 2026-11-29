// M13 (frente B, as miniaturas da UI; ARCHITECTURE §24.2): o manifesto das TOMADAS. Cada miniatura de modo, mapa e
// destino é um print do próprio jogo: o `scripts/miniaturas.ts` (Edge headless, mudo) joga a receita no Aquário com a
// semente da tomada, congela EXATAMENTE no tick (`freezeAtTick`: a sim é determinística, então o quadro repete em
// qualquer máquina), esconde HUD e arma, põe a câmera (`setCameraPose`), a hora e os manequins, tira 1344×672 e reduz
// para 168×84 (média de área 8×8) em `assets-src/ui/miniaturas/<arquivo>.png`. O `tools/thumbgen` quantiza, monta as
// páginas 512×256 e o manifesto `thumbs@1`. Os ícones 16×16 das categorias são pixel-art desenhada aqui, por código.
//
// Para afinar uma tomada: `npm run build` e `node scripts/miniaturas.ts <id> --explorar` (o print, a vista de cima e
// os bobos vivos no tick, em `local/m13/miniaturas/explorar/`). Os ids dos cards são os do jogo (`more-modes.ts`,
// os Modos do `game.ts`); `sandbox` é o modo da Personalizada (o card novo do hub).
import type { BotRef, MatchRecipe, TimeOfDay } from '@boboforces/format';

/**
 * Ajuste de um manequim nomeado (o `MannequinOverride` do `GameDebugApi.setMannequins`, com os campos que as tomadas
 * usam; o script passa como veio).
 */
export interface ThumbMannequin {
  readonly name: string;
  readonly look?: string;
  readonly team?: number;
  readonly pose?: 'stand' | 'crouch' | 'aim' | 'slide';
  readonly weapon?: string;
  readonly pitch?: number;
  readonly expression?: number;
  readonly turnDeg?: number;
  readonly hairStyle?: number;
  readonly headwear?: number;
}

/** Lado do print grande: 8× a miniatura nos dois eixos (a redução é a média exata de cada bloco 8×8, sem recorte). */
export const THUMB_SHOT_WIDTH = 1344;
export const THUMB_SHOT_HEIGHT = 672;
export const THUMB_SHOT_SCALE = 8;

/** Pose da câmera na convenção da `MapCamera` (metros; `yaw` 0 olha para −Z; `pitch` + = para cima; FOV vertical). */
export interface ThumbPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly fovYDeg: number;
}

/** A receita da tomada, sem o carimbo e a semente (a semente é da tomada). */
export type ThumbRecipe = Omit<MatchRecipe, 'format' | 'seed'>;

export interface ThumbShot {
  /** `mode:<card>`, `map:<mapa>` ou `dest:<destino>` (o id do `thumbs@1`). */
  readonly id: string;
  /** O que a imagem precisa dizer num relance (pt-BR; vai na folha de contato). */
  readonly about: string;
  readonly recipe: ThumbRecipe;
  /** Semente da partida (`playForPrint`): a mesma semente repete a partida inteira. */
  readonly seed: number;
  /** Tick em que a sim congela (60 por segundo). */
  readonly tick: number;
  /** No Aquário (só bots; padrão). O Bobo Training não tem Aquário: lá o jogador fica parado no nascer. */
  readonly spectate?: boolean;
  /** A pose da câmera, ou `player` = a vista do jogador, com a arma na mão (o Training, onde o jogador fica). */
  readonly camera: ThumbPose | 'player';
  /** Câmera `print:*` cujos manequins de print aparecem (a fila, o par do close…); sem ela, só os da vitrine. */
  readonly mannequinGroup?: string;
  readonly mannequins?: readonly ThumbMannequin[];
  /** Hora do dia (padrão: a do mapa). */
  readonly timeOfDay?: TimeOfDay;
  /** No Royale: a zona parada neste círculo (cx, cz, r em metros), para a parede aparecer. */
  readonly zone?: readonly [number, number, number];
}

/** Pose que olha de (x, y, z) para (tx, ty, tz), com o FOV vertical em graus (as contas das câmeras dos mapas). */
export function aim(x: number, y: number, z: number, tx: number, ty: number, tz: number, fovYDeg = 60): ThumbPose {
  return {
    x,
    y,
    z,
    yaw: Math.atan2(-(tx - x), -(tz - z)),
    pitch: Math.atan2(ty - y, Math.hypot(tx - x, tz - z)),
    fovYDeg,
  };
}

const NORMAL: BotRef = 'builtin:normal-bob';
const CHILL: BotRef = 'builtin:chill-bob';
const bots = (count: number, ref: BotRef = NORMAL): { ref: BotRef; count: number } => ({ ref, count });

/** Nome do arquivo de uma tomada: o id com `-` no lugar dos dois-pontos (o Windows não aceita `:`). */
export function thumbFileName(id: string): string {
  return id.replace(':', '-') + '.png';
}

// --- as tomadas ---

export const THUMB_SHOTS: readonly ThumbShot[] = [
  // ---------- modos ----------
  {
    id: 'mode:warfare.tdm',
    about: 'Times: o azul e o laranja trocando tiro no pátio do Construto.',
    recipe: {
      mode: 'warfare.tdm',
      map: 'construto',
      match: { timeLimitS: 600, scoreLimit: 75 },
      teams: [{ bots: [bots(7)] }, { bots: [bots(7)] }],
    },
    seed: 11,
    tick: 2040,
    camera: { x: 28.53, y: 2.9, z: 31.05, yaw: -1.571, pitch: -0.075, fovYDeg: 62 },
  },
  {
    // 2ª passada: do Porto (as vielas de contêiner isolam cada bobo; a largada do FFA mudou na fase 12) para o
    // Construto com 16: a briga embolada, um bobo estourando em confete, cada um com a sua farda (sem cor de time).
    id: 'mode:warfare.ffa',
    about: 'Todos contra todos: a briga embolada no Construto, cada bobo com a sua farda, um estourando em confete.',
    recipe: {
      mode: 'warfare.ffa',
      map: 'construto',
      match: { timeLimitS: 600, scoreLimit: 30 },
      teams: [{ bots: [bots(16)] }],
    },
    seed: 12,
    tick: 1800,
    camera: { x: 34.3, y: 4.6, z: 20.8, yaw: 3.1416, pitch: -0.25, fovYDeg: 62 },
  },
  {
    // 2ª passada: a Base mudou na fase 12 e a partida andou diferente; o zumbi que entrou pela janela, de frente
    // para o bobo que atira nele.
    id: 'mode:zombies',
    about: 'Bobo Zombies: o zumbi verde que entrou pela janela e o bobo atirando nele, de noite, na Base Abandonada.',
    recipe: {
      mode: 'zombies',
      map: 'base',
      match: { timeLimitS: 0, scoreLimit: 0 },
      teams: [{ bots: [bots(4)] }],
    },
    seed: 13,
    tick: 3990,
    camera: aim(27.5, 2.0, 36.5, 22.4, 1.8, 32.5, 40),
  },
  {
    id: 'mode:training',
    about: 'Bobo Training: o Ringue com os alvos e os bots de treino.',
    recipe: {
      mode: 'training',
      map: 'ringue',
      match: { timeLimitS: 0, scoreLimit: 0 },
      players: { respawnS: 1 },
      teams: [
        { humans: 'all', bots: [] },
        { bots: [bots(2, 'builtin:training-dummy'), bots(2, 'builtin:training-runner')] },
      ],
    },
    spectate: false,
    seed: 14,
    tick: 300,
    camera: 'player',
  },
  {
    id: 'mode:warfare.domination',
    about: 'Domination: um ponto de captura com a cor do time e a briga em volta.',
    recipe: {
      mode: 'warfare.domination',
      map: 'construto',
      match: { timeLimitS: 600, scoreLimit: 200 },
      teams: [{ bots: [bots(6)] }, { bots: [bots(6)] }],
    },
    seed: 15,
    tick: 420,
    camera: aim(46, 12.5, 67, 45.5, 1, 58.5, 48),
  },
  {
    // Encenado com os manequins da vitrine do Construto (a partida real espalha o Gun Game demais para 168×84).
    id: 'mode:gunGame',
    about: 'Gun Game: a escada das armas, um bobo com cada uma (do fuzil à faca), todos mirando.',
    recipe: {
      name: 'Gun Game',
      mode: 'warfare.ffa',
      map: 'construto',
      match: { timeLimitS: 600, scoreLimit: 0 },
      weapons: { ladder: ['rifle', 'smg', 'shotgun', 'lmg', 'sniper', 'pistol', 'knife'], ammo: 'infiniteReserve' },
      teams: [{ bots: [] }],
    },
    seed: 16,
    tick: 90,
    camera: aim(29.5, 1.9, 56.0, 28.0, 1.35, 61.8, 40),
    mannequins: [
      { name: 'vitrine:1', look: 'classico', pose: 'aim', weapon: 'rifle', expression: 1 },
      { name: 'vitrine:2', look: 'blackpower', pose: 'aim', weapon: 'smg', expression: 1 },
      { name: 'vitrine:3', look: 'sardento', pose: 'aim', weapon: 'shotgun', expression: 1 },
      { name: 'vitrine:4', look: 'dreads', pose: 'aim', weapon: 'lmg', expression: 2 },
      { name: 'vitrine:5', look: 'bandana', pose: 'aim', weapon: 'sniper', expression: 1 },
      { name: 'vitrine:6', look: 'moicano', pose: 'stand', weapon: 'knife', expression: 5 },
    ],
  },
  {
    // Encenado na vitrine: os sobreviventes de costas para o galpão, os infectados chegando pela direita.
    id: 'mode:infection',
    about: 'Infection: os infectados verdes caçando os últimos sobreviventes, que recuam mirando.',
    recipe: {
      name: 'Infection',
      mode: 'warfare.tdm',
      map: 'construto',
      match: { timeLimitS: 180, scoreLimit: 0 },
      infection: {},
      teams: [{ bots: [] }, { bots: [] }],
    },
    seed: 17,
    tick: 90,
    camera: aim(28.3, 2.2, 56.2, 28.1, 1.25, 61.8, 44),
    mannequins: [
      { name: 'vitrine:1', look: 'classico', team: 0, pose: 'aim', weapon: 'shotgun', expression: 3, turnDeg: -59 },
      { name: 'vitrine:2', look: 'trancas', team: 0, pose: 'crouch', weapon: 'pistol', expression: 3, turnDeg: -59 },
      { name: 'vitrine:3', look: 'barbudo', team: 0, pose: 'aim', weapon: 'rifle', expression: 3, turnDeg: -59 },
      { name: 'vitrine:4', look: 'zombie', pose: 'stand', weapon: '', expression: 2, turnDeg: 121 },
      { name: 'vitrine:5', look: 'zombie-sprinter', pose: 'stand', weapon: '', expression: 2, turnDeg: 121 },
      { name: 'vitrine:6', look: 'zombie', pose: 'stand', weapon: '', expression: 2, turnDeg: 121 },
    ],
  },
  {
    // 2ª passada: o Jugg (azul, a Big Brrt na mão) de frente, levando tiro de dois caçadores, em teleobjetiva para
    // ele encher o quadro; a câmera de antes mostrava um bobo sozinho de longe.
    id: 'mode:juggernaut',
    about: 'Juggernaut: o Jugg de frente com a Big Brrt, os caçadores atirando nele.',
    recipe: {
      name: 'Juggernaut',
      mode: 'juggernaut',
      map: 'construto',
      match: { timeLimitS: 600, scoreLimit: 150 },
      teams: [{ bots: [bots(10)] }, { bots: [] }],
    },
    seed: 18,
    tick: 1120,
    camera: aim(50.5, 1.9, 34.0, 47.0, 1.9, 40.0, 34),
  },
  {
    // 2ª passada: encenado na vitrine (a partida real do 1 contra 3 espalha os quatro pelo Construto). O Jugg em
    // primeiro plano, grande, com a Big Brrt, e os três caçadores mirando nele.
    id: 'mode:juggernautFixed',
    about: 'Jugg Fixo: o Jugg grande na frente, três caçadores mirando nele.',
    recipe: {
      name: 'Juggernaut Fixo',
      mode: 'warfare.tdm',
      map: 'construto',
      match: { timeLimitS: 0, scoreLimit: 0 },
      teams: [{ bots: [] }, { bots: [] }],
    },
    seed: 19,
    tick: 90,
    camera: aim(32.6, 1.4, 59.4, 28.4, 1.7, 61.8, 48),
    mannequins: [
      { name: 'vitrine:6', look: 'classico', team: 1, pose: 'aim', weapon: 'big-brrt', expression: 2, turnDeg: 35 },
      { name: 'vitrine:5', look: 'classico', team: 0, pose: 'crouch', weapon: 'shotgun', expression: 1, turnDeg: -60 },
      { name: 'vitrine:4', look: 'blackpower', team: 0, pose: 'aim', weapon: 'rifle', expression: 1, turnDeg: -60 },
      { name: 'vitrine:3', look: 'trancas', team: 0, pose: 'aim', weapon: 'smg', expression: 1, turnDeg: -55 },
      { name: 'vitrine:2', look: 'sardento', team: 0, pose: 'aim', weapon: 'pistol', expression: 3, turnDeg: -50 },
      { name: 'vitrine:1', look: 'moicano', team: 0, pose: 'crouch', weapon: 'sniper', expression: 1, turnDeg: -45 },
    ],
  },
  {
    // 2ª passada: a Lua mudou na fase 12 (o corrimão das rampas) e a partida andou diferente; dois cabeções de frente.
    id: 'mode:chaos',
    about: 'Bobo Chaos: dois bobos cabeções de frente no meio da briga, na Estação Lunar.',
    recipe: {
      name: 'Bobo Chaos',
      mode: 'warfare.tdm',
      map: 'moonbase',
      match: { timeLimitS: 600, scoreLimit: 50 },
      chaos: {},
      teams: [{ bots: [bots(5)] }, { bots: [bots(5)] }],
    },
    seed: 20,
    tick: 3180,
    camera: aim(38.5, 3.9, 37.8, 38.0, 3.3, 43.2, 55),
  },
  {
    id: 'mode:paintball',
    about: 'Bobo Paintball: o Galpão de Paintball, tinta das duas cores.',
    recipe: {
      name: 'Bobo Paintball',
      mode: 'paintball',
      map: 'paint-hall',
      match: { timeLimitS: 300, scoreLimit: 50 },
      players: { respawnS: 1 },
      weapons: { ammo: 'infiniteReserve' },
      paintball: {},
      teams: [{ bots: [bots(6)] }, { bots: [bots(6)] }],
    },
    seed: 21,
    tick: 2700,
    camera: { x: 31.82, y: 8.5, z: 45.77, yaw: -2.749, pitch: -0.471, fovYDeg: 52 },
  },
  {
    id: 'mode:zombiesFortress',
    about: 'Fortaleza: o gerador na Fazenda, de noite, cercado pela horda.',
    recipe: {
      name: 'Fortaleza: Fazenda',
      mode: 'zombies',
      map: 'farm',
      match: { timeLimitS: 0, scoreLimit: 0 },
      zombies: { variant: 'fortress' },
      teams: [{ bots: [bots(4)] }],
    },
    seed: 22,
    tick: 3000,
    camera: { x: 62.28, y: 2.9, z: 77.14, yaw: -1.963, pitch: -0.088, fovYDeg: 62 },
  },
  {
    // 2ª passada: a Base mudou na fase 12 (a sala da tomada ficou vazia); o soldado da horda avançando sobre os bobos
    // entrincheirados no pátio, ao entardecer.
    id: 'mode:zombiesArmed',
    about: 'Horda Armada: o soldado da horda avançando sobre os bobos entrincheirados, ao entardecer, na Base.',
    recipe: {
      name: 'Bobo Zombies: Horda Armada',
      mode: 'zombies',
      map: 'base',
      match: { timeLimitS: 0, scoreLimit: 0 },
      zombies: { variant: 'armed' },
      teams: [{ bots: [bots(3)] }, { bots: [bots(6, CHILL), bots(6)] }],
    },
    seed: 23,
    timeOfDay: 'dusk',
    tick: 1410,
    camera: aim(40.5, 2.2, 34.0, 45.5, 1.8, 37.0, 46),
  },
  {
    // 2ª passada: a Boom Box plantada no sítio B em primeiro plano e os atacantes de frente guardando (antes, as nucas
    // da fila na porta). O tick cai numa rodada adiante, logo depois de plantar (o atacante agachado no sítio).
    id: 'mode:strike',
    about: 'BoboStrike: a Boom Box plantada no sítio B e os atacantes guardando, de frente.',
    recipe: {
      name: 'BoboStrike',
      mode: 'strike',
      map: 'airbase',
      teams: [{ bots: [bots(5)] }, { bots: [bots(5)] }],
    },
    seed: 24,
    tick: 7770,
    camera: aim(55.2, 1.4, 17.2, 57.4, 1.6, 12.8, 52),
  },
  {
    id: 'mode:royale',
    about: 'Bobo Royale: a Ilha Tropical com a parede da zona fechando.',
    recipe: {
      name: 'Bobo Royale',
      mode: 'royale.mini',
      map: 'island',
      match: { viewDistanceM: 140 },
      royale: { squad: 'solo' },
      teams: [{ bots: [bots(24)] }],
    },
    seed: 25,
    tick: 900,
    camera: { x: 85.76, y: 16, z: 115.32, yaw: 2.356, pitch: -0.733, fovYDeg: 62 },
    zone: [100, 110, 40],
  },
  {
    id: 'mode:royaleGrande',
    about: 'Royale Grande: o Arquipélago visto do alto, 48 bobos e a zona.',
    recipe: {
      name: 'Bobo Royale Grande',
      mode: 'royale.grande',
      map: 'archipelago',
      match: { viewDistanceM: 140 },
      royale: { squad: 'solo' },
      teams: [{ bots: [bots(48)] }],
    },
    seed: 26,
    tick: 960,
    camera: aim(200, 55, 290, 200, 2, 205, 55),
    zone: [200, 205, 60],
  },
  {
    // 2ª passada: encenado na vitrine (na partida real os 4 times se espalham e nunca cabem juntos num quadro): seis
    // bobos das 4 cores do Sandbox, em pares mirando um no outro, numa vista de 3/4 diferente da do Sofá.
    id: 'mode:sandbox',
    about: 'Bobo Sandbox: as quatro cores de time brigando juntas, todo mundo mirando em alguém.',
    recipe: {
      mode: 'sandbox',
      map: 'construto',
      match: { timeLimitS: 0, scoreLimit: 0 },
      sandbox: { objective: 'none' },
      teams: [{ bots: [] }, { bots: [] }, { bots: [] }, { bots: [] }],
    },
    seed: 27,
    tick: 90,
    camera: aim(24.5, 2.4, 57.0, 28.2, 1.4, 61.8, 46),
    mannequins: [
      { name: 'vitrine:1', look: 'classico', team: 0, pose: 'aim', weapon: 'rifle', expression: 1, turnDeg: -65 },
      { name: 'vitrine:2', look: 'blackpower', team: 1, pose: 'aim', weapon: 'smg', expression: 2, turnDeg: 65 },
      { name: 'vitrine:3', look: 'sardento', team: 2, pose: 'crouch', weapon: 'shotgun', expression: 1, turnDeg: -60 },
      { name: 'vitrine:4', look: 'trancas', team: 3, pose: 'aim', weapon: 'pistol', expression: 2, turnDeg: 60 },
      { name: 'vitrine:5', look: 'dreads', team: 1, pose: 'aim', weapon: 'lmg', expression: 1, turnDeg: -60 },
      { name: 'vitrine:6', look: 'bandana', team: 2, pose: 'aim', weapon: 'sniper', expression: 2, turnDeg: 65 },
    ],
  },

  // ---------- mapas (a vista que reconhece o lugar) ----------
  // 2ª passada: mais baixo, do nordeste: o prédio de tijolo, a torre do meio e as ruas de faixa amarela (do alto era
  // um labirinto cinza).
  mapShot(
    'construto',
    'O Construto: o prédio de tijolo, a torre e as ruas de faixa amarela.',
    aim(68, 11, 26, 44, 2, 42, 55),
  ),
  mapShot('ringue', 'O Ringue: o tablado no meio da arena e as baias.', aim(24, 13, 46, 24, 1, 22)),
  mapShot('posto', 'O Posto Avançado ao entardecer.', aim(24, 16, 44, 24, 1, 22)),
  mapShot('base', 'A Base Abandonada à noite, com as luzes.', aim(34, 18, 62, 34, 1, 34, 50)),
  // 2ª passada: a boca do hangar A acesa (o corredor de cima era só telhado cinza).
  mapShot('airbase', 'A Base Bobo: a boca do hangar, aceso por dentro.', aim(15, 4.5, 30, 15, 2.6, 12, 62)),
  mapShot('island', 'A Ilha Tropical: a vila, a praia e o farol.', aim(100, 12, 158, 100, 3, 124), 140),
  mapShot('construction', 'O Canteiro de Obras: o prédio em obra e o guindaste.', aim(74, 24, 86, 40, 3, 42)),
  mapShot('port', 'O Porto de Contêineres: as pilhas coloridas e o cais.', aim(20, 20, 78, 48, 4.5, 45, 50)),
  mapShot(
    'moonbase',
    'A Estação Lunar: a estação, a cratera e a antena, sob as estrelas.',
    aim(30, 18, 78, 50, 2, 40, 55),
  ),
  mapShot('paint-hall', 'O Galpão de Paintball: as barricadas coloridas.', aim(36, 9, 30, 36, 1, 62, 55)),
  mapShot('farm', 'A Fazenda à noite: o celeiro, os silos e a casa.', aim(78, 9, 82, 60, 2, 62, 50)),
  mapShot('archipelago', 'O Arquipélago: as ilhas no mar.', aim(290, 16, 120, 318, 4, 82, 55), 140),

  // ---------- destinos ----------
  {
    id: 'dest:sofa',
    about: 'Sofá: quatro bobos das quatro cores lado a lado, prontos para jogar junto.',
    recipe: {
      mode: 'sandbox',
      map: 'construto',
      match: { timeLimitS: 0, scoreLimit: 0 },
      sandbox: { objective: 'none' },
      teams: [{ bots: [] }, { bots: [] }, { bots: [] }, { bots: [] }],
    },
    seed: 31,
    tick: 90,
    camera: aim(30.6, 2.3, 57.2, 28.0, 1.9, 61.6, 34),
    // Os 4 do meio da vitrine com as 4 cores de time (o Sandbox de 4 times dá as cores), de frente e comemorando.
    mannequins: [
      { name: 'vitrine:2', look: 'classico', team: 0, pose: 'stand', weapon: '', expression: 5 },
      { name: 'vitrine:3', look: 'blackpower', team: 1, pose: 'stand', weapon: '', expression: 5 },
      { name: 'vitrine:4', look: 'sardento', team: 2, pose: 'stand', weapon: '', expression: 5 },
      { name: 'vitrine:5', look: 'trancas', team: 3, pose: 'stand', weapon: '', expression: 5 },
    ],
  },
  {
    id: 'dest:online',
    about: 'Online: dois bobos na torre da antena da Estação Lunar (o sinal).',
    recipe: {
      mode: 'warfare.tdm',
      map: 'moonbase',
      match: { timeLimitS: 600, scoreLimit: 75 },
      teams: [{ bots: [bots(3)] }, { bots: [bots(3)] }],
    },
    seed: 32,
    tick: 1980,
    camera: aim(76, 3.4, 36, 64.5, 6.8, 39.5, 70),
  },
  {
    id: 'dest:oficina',
    about: 'Oficina: os bots de fábrica em fila.',
    recipe: {
      mode: 'warfare.tdm',
      map: 'construto',
      match: { timeLimitS: 0, scoreLimit: 0 },
      teams: [{ bots: [] }, { bots: [] }],
    },
    seed: 33,
    tick: 90,
    camera: aim(70.2, 2.3, 29.2, 74.4, 1.5, 33.6, 46),
    // A fila do boneco (8 manequins `linha:*`) com os 8 visuais dos bots de fábrica, em perspectiva.
    mannequinGroup: 'print:linha-frente',
    mannequins: [
      { name: 'linha:1', look: 'classico', team: -1, pose: 'stand', weapon: 'rifle' },
      { name: 'linha:2', look: 'blackpower', team: -1, pose: 'stand', weapon: 'smg' },
      { name: 'linha:3', look: 'sardento', team: -1, pose: 'stand', weapon: 'shotgun' },
      { name: 'linha:4', look: 'dreads', team: -1, pose: 'stand', weapon: 'rifle' },
      { name: 'linha:5', look: 'bandana', team: -1, pose: 'stand', weapon: 'sniper' },
      { name: 'linha:6', look: 'moicano', team: -1, pose: 'stand', weapon: 'pistol' },
      { name: 'linha:7', look: 'barbudo', team: -1, pose: 'stand', weapon: 'lmg' },
      { name: 'linha:8', look: 'trancas', team: -1, pose: 'stand', weapon: 'rifle' },
    ],
  },
  {
    id: 'dest:meu-bobo',
    about: 'Meu Bobo: o bobo de frente, de perto, com a roupa à mostra.',
    recipe: {
      mode: 'warfare.tdm',
      map: 'construto',
      match: { timeLimitS: 0, scoreLimit: 0 },
      teams: [{ bots: [] }, { bots: [] }],
    },
    seed: 34,
    tick: 90,
    camera: aim(30.4, 2.3, 63.1, 30.5, 1.95, 66.25, 42),
    // O manequim sozinho do print de densidade, de frente, com uma fantasia (o Meu Bobo é onde se veste o bobo).
    mannequinGroup: 'print:densidade-3m',
    mannequins: [{ name: 'densidade', look: 'pajamas', pose: 'stand', weapon: '', expression: 5, turnDeg: -12 }],
  },
];

/** Tomada de mapa: o Aquário com bots normais no modo de sempre do mapa (a ação fica de fundo). */
function mapShot(map: string, about: string, camera: ThumbPose, viewDistanceM?: number): ThumbShot {
  const zombies = map === 'farm' || map === 'base' || map === 'posto';
  const royale = map === 'island' || map === 'archipelago';
  const recipe: ThumbRecipe = royale
    ? {
        mode: map === 'island' ? 'royale.mini' : 'royale.grande',
        map,
        match: viewDistanceM !== undefined ? { viewDistanceM } : {},
        royale: { squad: 'solo' },
        teams: [{ bots: [bots(12)] }],
      }
    : zombies
      ? { mode: 'zombies', map, match: { timeLimitS: 0, scoreLimit: 0 }, teams: [{ bots: [bots(4)] }] }
      : map === 'ringue'
        ? { mode: 'warfare.tdm', map, match: { timeLimitS: 0 }, teams: [{ bots: [bots(2)] }, { bots: [bots(2)] }] }
        : { mode: 'warfare.tdm', map, match: { timeLimitS: 0 }, teams: [{ bots: [bots(4)] }, { bots: [bots(4)] }] };
  return { id: `map:${map}`, about, recipe, seed: 40, tick: 600, camera };
}

/** Os ids de categoria do hub de Modos (os ícones). */
export const THUMB_ICON_IDS = ['continue', 'classics', 'party', 'survival', 'create', 'ready'] as const;
export type ThumbIconId = (typeof THUMB_ICON_IDS)[number];

/**
 * Os ícones 16×16 das categorias, desenhados por código: `2` = branco (o corpo; a UI pode tingir com a cor da
 * categoria), `1` = cinza-claro (o volume), `0` = vazio. O `thumbgen` põe o contorno escuro de 1 px em volta (nas 8
 * direções) e o fundo transparente: cada desenho cabe nos 14×14 do meio.
 */
export function iconPixel(icon: ThumbIconId, x: number, y: number): 0 | 1 | 2 {
  // Coordenadas no centro do pixel, relativas ao meio do ícone (7,5; 7,5).
  const px = x - 7.5;
  const py = y - 7.5;
  const r = Math.hypot(px, py);
  switch (icon) {
    case 'classics': {
      // A mira: anel, cruz com o vão no meio e o ponto.
      if (r >= 4.3 && r <= 6.1) return 2;
      const onV = Math.abs(px) < 1 && Math.abs(py) >= 2.5 && Math.abs(py) <= 6.6;
      const onH = Math.abs(py) < 1 && Math.abs(px) >= 2.5 && Math.abs(px) <= 6.6;
      if (onV || onH) return 1;
      return Math.abs(px) < 1 && Math.abs(py) < 1 ? 2 : 0;
    }
    case 'party':
      // A estrela de 5 pontas (o volume na metade de baixo à direita).
      return fromArt(STAR, x, y);
    case 'survival': {
      // A caveira: o crânio redondo, os olhos e os dentes.
      const skull = Math.hypot(px / 6, (py + 1.2) / 5.2) <= 1;
      const jaw = Math.abs(px) <= 3.6 && py >= 2 && py <= 6.5;
      if (!skull && !jaw) return 0;
      const eye = Math.hypot(Math.abs(px) - 2.4, py + 0.6) < 1.5;
      const nose = Math.abs(px) < 0.6 && py >= 1.6 && py < 2.6;
      const teeth = py >= 4.5 && py <= 5.5 && Math.round(px + 0.5) % 2 === 0 && Math.abs(px) <= 3;
      if (eye || nose || teeth) return 0;
      return py > 2 ? 1 : 2;
    }
    case 'create': {
      // A chave inglesa na diagonal: o cabo e a boca aberta em cima à direita.
      const u = (px + py) / Math.SQRT2;
      const v = (px - py) / Math.SQRT2;
      const handle = Math.abs(v) <= 1.3 && u >= -1 && u <= 7.6;
      const head = Math.hypot(u + 3.6, v) <= 3.4;
      const mouth = u < -3.6 && Math.abs(v) < 1.1;
      if (head && !mouth) return 2;
      return handle ? 1 : 0;
    }
    case 'continue': {
      // A seta em volta (o "de novo", no sentido do relógio): o arco com o vão em cima à direita e a ponta no fim
      // dele, apontando para o vão.
      const a = (Math.atan2(py, px) * 180) / Math.PI;
      const arc = r >= 3.5 && r <= 5.7 && !(a > -78 && a < -8);
      const tip = px >= 0 && px <= 4.6 && Math.abs(py + 4.6) <= (4.6 - px) * 0.8;
      if (tip) return 2;
      return arc ? (py > 1 ? 1 : 2) : 0;
    }
    case 'ready':
      // O raio (a partida pronta).
      return fromArt(BOLT, x, y);
  }
}

/** Desenho em texto, 16×16: `#` corpo, `+` volume, `.` vazio. */
function fromArt(art: readonly string[], x: number, y: number): 0 | 1 | 2 {
  const c = art[y]?.[x];
  return c === '#' ? 2 : c === '+' ? 1 : 0;
}

const STAR: readonly string[] = [
  '................',
  '.......##.......',
  '.......##.......',
  '......####......',
  '......###+......',
  '.#############+.',
  '..###########+..',
  '...#########+...',
  '....#######++...',
  '....#####+++....',
  '...####..+++....',
  '...###....++....',
  '..###......++...',
  '..##........+...',
  '................',
  '................',
];

const BOLT: readonly string[] = [
  '................',
  '........######..',
  '.......######...',
  '......######....',
  '.....######.....',
  '....######......',
  '...##########...',
  '...#########....',
  '........###+....',
  '.......###+.....',
  '......##+.......',
  '.....##+........',
  '.....#+.........',
  '....#...........',
  '................',
  '................',
];

/**
 * Miniaturas MONTADAS pelo `thumbgen` com as capturadas (sem print próprio):
 * - `mosaic`: a Personalizada, 4 mapas em 2×2 e a chave inglesa (o ícone `create` a 3×) no meio: "você monta";
 * - `surprise`: o Surpreenda-me, 6 modos em 3×2 escurecidos e o "?" âmbar grande por cima (`SURPRISE_GLYPH`).
 */
export interface ThumbComposite {
  readonly id: string;
  readonly about: string;
  readonly kind: 'mosaic' | 'surprise';
  /** As miniaturas que entram, na ordem de leitura (4 no mosaico, 6 no Surpreenda-me). */
  readonly sources: readonly string[];
}

export const THUMB_COMPOSITES: readonly ThumbComposite[] = [
  {
    id: 'mode:custom',
    about: 'Partida personalizada: quatro mapas em mosaico e a chave inglesa (você monta a partida).',
    kind: 'mosaic',
    sources: ['map:construto', 'map:port', 'map:island', 'map:moonbase'],
  },
  {
    id: 'mode:surprise',
    about: 'Surpreenda-me: o "?" âmbar grande sobre um mosaico de modos.',
    kind: 'surprise',
    sources: ['mode:warfare.tdm', 'mode:zombies', 'mode:paintball', 'mode:royale', 'mode:chaos', 'mode:strike'],
  },
];

/**
 * O "?" do Surpreenda-me, em pixels grossos (`#` = âmbar; o `thumbgen` amplia 6×, põe o brilho em cima, o contorno
 * escuro e a sombra).
 */
export const SURPRISE_GLYPH: readonly string[] = [
  '..######..',
  '.########.',
  '###....###',
  '###....###',
  '......####',
  '.....####.',
  '....####..',
  '....###...',
  '....###...',
  '..........',
  '....###...',
  '....###...',
];

/** O lugar dos ícones numa página: uma célula de miniatura com os 6 ícones lado a lado. */
export const THUMB_ICONS_CELL = 'icons';

/**
 * As 4 páginas (9 lugares cada, 3×3, na ordem de leitura). A paleta é por página, então as noturnas ficam juntas (as
 * cores escuras não brigam com o céu de dia pelos lugares da paleta). `icons` = a célula dos ícones das categorias.
 */
export const THUMB_PAGES: readonly (readonly string[])[] = [
  // Os modos de dia.
  [
    'mode:warfare.tdm',
    'mode:warfare.ffa',
    'mode:training',
    'mode:warfare.domination',
    'mode:gunGame',
    'mode:infection',
    'mode:juggernaut',
    'mode:juggernautFixed',
    'mode:sandbox',
  ],
  // O resto dos modos de dia, as duas montadas e os destinos.
  [
    'mode:paintball',
    'mode:strike',
    'mode:royale',
    'mode:royaleGrande',
    'mode:custom',
    'mode:surprise',
    'dest:sofa',
    'dest:oficina',
    'dest:meu-bobo',
  ],
  // Os mapas de dia (e o Posto, ao entardecer).
  [
    'map:construto',
    'map:ringue',
    'map:posto',
    'map:airbase',
    'map:island',
    'map:construction',
    'map:port',
    'map:paint-hall',
    'map:archipelago',
  ],
  // A noite (os zumbis e a Lua) e os ícones.
  [
    'mode:zombies',
    'mode:zombiesFortress',
    'mode:zombiesArmed',
    'mode:chaos',
    'dest:online',
    'map:base',
    'map:moonbase',
    'map:farm',
    THUMB_ICONS_CELL,
  ],
];
