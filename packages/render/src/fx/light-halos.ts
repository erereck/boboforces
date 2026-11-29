// M13 (Q5): o "bloom falso" das luzes à noite (GDD §5.4: sprite aditivo). No loading do mapa, cada bloco emissivo com
// face à mostra (luminária, painel, neon, faixa de LED, placa de saída) entra num balde de 2 m por tipo, e cada balde
// vira UM halo (o centro das faces à mostra, o tamanho pela quantidade); as fontes das props (holofote, poste) também.
// O halo é uma partícula do programa 5 (`PARTICLE_KIND.halo`, aditiva, sem programa novo), parada para sempre: o
// shader a puxa para a câmera (não corta na parede de onde sai), apaga perto da lente e só acende quando o céu da hora
// é escuro (a mesma conta do `BF_LIGHT_FLOOR`: de dia nem é desenhada). Puro (sem three): testável no Node.
// R37: um halo por lado do balde com faces à mostra (cada um de um lado só), com o raio até o bloco mais perto na
// frente da luz (`freeRadius`), e o shader encolhe o disco visto de lado: o disco não cruza mais pilar, laje nem a
// própria parede (onde cruzava, aparecia um quadro de bordas retas, sem textura de profundidade para suavizar).
import {
  AIR,
  BLOCK_FLAG,
  CHUNK_SIZE,
  cellBlock,
  cellIndex,
  type BlockRegistry,
  type WorldGrid,
} from '@boboforces/world';

/**
 * Floats por halo em `LightHalos.data`: x, y, z (m), raio (m), r, g, b, alfa e a normal da luz (nx, ny, nz; zero =
 * dos dois lados ou para todo lado: a luminária pendurada, o painel numa parede de 0,5 m com as duas faces à mostra).
 */
export const HALO_FLOATS = 11;

export const HALO = {
  /**
   * Teto de halos por mapa (os primeiros na ordem da grade; o resto fica sem). R37: 512 → 1024 (um halo por lado com
   * faces: a Lua foi de 392 para ~790, menores; a área somada dos discos, que é o custo, ficou a mesma: um draw só,
   * ~96 KB de buffer).
   */
  capacity: 1024,
  /** Lado do balde, em células de 0,5 m (2 m). */
  bucketCells: 4,
  /** Raio = base + porFace · √(faces à mostra), entre o mínimo e o máximo (m). */
  radiusBase: 0.6,
  radiusPerFace: 0.3,
  radiusMin: 0.8,
  radiusMax: 2.4,
  /** Alfa = base + porFace · √faces (até o teto), vezes o nível emissivo / 15. */
  alphaBase: 0.24,
  alphaPerFace: 0.04,
  alphaMax: 0.45,
  /** Halo da fonte de prop (holofote, poste): raio por nível e alfa. */
  emitterRadiusPerLevel: 0.13,
  emitterAlpha: 0.4,
  /** Quanto o halo anda para a câmera (m): sai da frente da parede ou da laje em que a luz está embutida. */
  pullM: 0.45,
  /** A soma das normais das faces à mostra passa disto × faces: a luz é de um lado só (tem normal). */
  oneSided: 0.5,
  /**
   * R37: a luz de um lado só fica com o raio até o bloco que tapa a vista mais perto na frente dela (`freeRadius`);
   * abaixo deste (m), fica sem halo.
   */
  radiusTight: 0.2,
  /** R37: a luz com faces à mostra em tantos lados (ou mais) é solta: um halo só, para todo lado. */
  loneSides: 5,
  /** R37: o lado com menos que esta fração das faces do lado mais cheio do balde (a ponta da faixa) fica sem halo. */
  sideShare: 0.34,
} as const;

/** Cor do halo por bloco (a da luz que ele faz); o resto usa `DEFAULT_COLOR`. */
const BLOCK_COLORS: Readonly<Record<string, readonly [number, number, number]>> = {
  lamp: [1, 0.82, 0.5],
  'light-panel': [0.86, 0.93, 1],
  'neon-trim': [0.45, 0.92, 1],
  'led-strip': [1, 0.95, 0.82],
  'exit-sign': [0.45, 1, 0.55],
};
const DEFAULT_COLOR: readonly [number, number, number] = [1, 0.88, 0.65];
/** As fontes de prop (holofote, gerador ligado, poste): luz quente. */
const EMITTER_COLOR: readonly [number, number, number] = [1, 0.85, 0.6];

/** Fonte de luz de prop (`MapLightEmitter` do format: a célula de 0,5 m e o nível 1..15). */
export interface HaloEmitter {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly level: number;
}

export interface LightHalos {
  readonly count: number;
  readonly data: Float32Array;
  /** Quantos ficaram de fora pelo teto (`HALO.capacity`); quem chama avisa no log. */
  readonly dropped: number;
}

/**
 * Somas por balde, por lado (os 6 de `NEIGHBORS`): o centro das faces à mostra daquele lado (3) e quantas (1). R37: por
 * lado, para a luz com faces só em dois lados opostos (o painel numa parede fina) virar um halo de cada lado.
 */
const SIDE_SUMS = 4;
const SUMS = 6 * SIDE_SUMS;

const NEIGHBORS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
] as const;

/**
 * Os halos do mapa (no loading; aloca). Face à mostra = vizinha de ar ou de bloco que não tapa a vista (cerca, vidro,
 * grade). A ordem é a da grade (chunks em ordem fixa): determinística.
 */
export function buildLightHalos(
  grid: WorldGrid,
  blocks: BlockRegistry,
  emitters: readonly HaloEmitter[] = [],
): LightHalos {
  const flags = blocks.flags;
  const level = blocks.emissive;
  const b = HALO.bucketCells;
  const bx = Math.ceil(grid.sizeX / b);
  const by = Math.ceil(grid.sizeY / b);
  // Balde → índice na lista (por tipo de bloco); somas das faces à mostra.
  const index = new Map<number, number>();
  const sums: number[] = [];
  const blockOf: number[] = [];
  const exposedFace = (x: number, y: number, z: number): boolean => {
    if (!grid.inBounds(x, y, z)) return true;
    const cell = grid.get(x, y, z);
    if (cell === AIR) return true;
    return (flags[cellBlock(cell)]! & BLOCK_FLAG.blocksSight) === 0;
  };
  grid.forEachChunk((chunk) => {
    const ox = chunk.cx * CHUNK_SIZE;
    const oy = chunk.cy * CHUNK_SIZE;
    const oz = chunk.cz * CHUNK_SIZE;
    if (chunk.cells === null && chunk.uniform === AIR) return;
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const cell = chunk.cells === null ? chunk.uniform : chunk.cells[cellIndex(lx, ly, lz)]!;
          if (cell === AIR) continue;
          const id = cellBlock(cell);
          if ((flags[id]! & BLOCK_FLAG.emissive) === 0 || level[id]! === 0) continue;
          const x = ox + lx;
          const y = oy + ly;
          const z = oz + lz;
          if (!grid.inBounds(x, y, z)) continue;
          const key = ((Math.floor(x / b) + Math.floor(z / b) * bx) * by + Math.floor(y / b)) * 1024 + id;
          for (let d = 0; d < 6; d++) {
            const [dx, dy, dz] = NEIGHBORS[d]!;
            if (!exposedFace(x + dx, y + dy, z + dz)) continue;
            let k = index.get(key);
            if (k === undefined) {
              k = blockOf.length;
              index.set(key, k);
              blockOf.push(id);
              for (let q = 0; q < SUMS; q++) sums.push(0);
            }
            // O centro da face à mostra (m), um nada para fora, somado no lado dela.
            const o = k * SUMS + d * SIDE_SUMS;
            sums[o]! += (x + 0.5 + dx * 0.55) * 0.5;
            sums[o + 1]! += (y + 0.5 + dy * 0.55) * 0.5;
            sums[o + 2]! += (z + 0.5 + dz * 0.55) * 0.5;
            sums[o + 3]!++;
          }
        }
      }
    }
  });
  // R37: os halos dos baldes: um por lado com faces à mostra (o painel numa parede fina, a faixa de LED que dá a volta
  // num pilar), cada um de um lado só (o shader o apaga visto de lado e o puxa da face certa) e com o raio livre dele. O
  // disco único, com o centro no meio da parede ou do pilar, puxado para a câmera, só aparecia onde passava da frente
  // da face: um quadro de bordas retas do tamanho do pilar. O lado com poucas faces (a ponta de uma faixa) fica sem; a
  // luz solta (faces em 5 ou 6 lados: a luminária pendurada) continua com um halo só, para todo lado (lado -1).
  const specs: number[] = [];
  for (let k = 0; k < blockOf.length; k++) {
    const s = k * SUMS;
    let sides = 0;
    let most = 0;
    for (let d = 0; d < 6; d++) {
      const c = sums[s + d * SIDE_SUMS + 3]!;
      if (c === 0) continue;
      sides++;
      if (c > most) most = c;
    }
    if (sides >= HALO.loneSides) specs.push(k, -1);
    else for (let d = 0; d < 6; d++) if (sums[s + d * SIDE_SUMS + 3]! >= most * HALO.sideShare) specs.push(k, d);
  }
  const wanted = specs.length / 2 + emitters.length;
  const total = Math.min(HALO.capacity, wanted);
  const data = new Float32Array(total * HALO_FLOATS);
  let n = 0;
  // As fontes das props primeiro (poucas, e a luz forte da cena): o teto corta os baldes do fim da grade.
  for (let k = 0; k < emitters.length && n < total; k++, n++) {
    const e = emitters[k]!;
    const lv = Math.max(1, Math.min(15, e.level));
    const o = n * HALO_FLOATS;
    data[o] = (e.x + 0.5) * 0.5;
    data[o + 1] = (e.y + 0.5) * 0.5;
    data[o + 2] = (e.z + 0.5) * 0.5;
    data[o + 3] = Math.min(HALO.radiusMax, Math.max(HALO.radiusMin, HALO.emitterRadiusPerLevel * lv));
    data[o + 4] = EMITTER_COLOR[0];
    data[o + 5] = EMITTER_COLOR[1];
    data[o + 6] = EMITTER_COLOR[2];
    data[o + 7] = HALO.emitterAlpha * (lv / 15);
    // Normal zero: a lâmpada da prop brilha para todo lado.
  }
  let tight = 0;
  for (let h = 0; h < specs.length && n < total; h += 2) {
    const k = specs[h]!;
    const side = specs[h + 1]!;
    // As somas do lado do halo (ou de todos os lados) e a soma das normais das faces.
    let faces = 0;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let d = side < 0 ? 0 : side; d < (side < 0 ? 6 : side + 1); d++) {
      const q = k * SUMS + d * SIDE_SUMS;
      const c = sums[q + 3]!;
      faces += c;
      sx += sums[q]!;
      sy += sums[q + 1]!;
      sz += sums[q + 2]!;
      nx += NEIGHBORS[d]![0] * c;
      ny += NEIGHBORS[d]![1] * c;
      nz += NEIGHBORS[d]![2] * c;
    }
    const root = Math.sqrt(faces);
    const id = blockOf[k]!;
    const color = BLOCK_COLORS[blocks.get(id).key] ?? DEFAULT_COLOR;
    const o = n * HALO_FLOATS;
    const cx = sx / faces;
    const cy = sy / faces;
    const cz = sz / faces;
    let radius = Math.min(HALO.radiusMax, Math.max(HALO.radiusMin, HALO.radiusBase + HALO.radiusPerFace * root));
    // A luz de um lado só (a soma das normais quase do tamanho das faces): o shader só a puxa para a câmera e só a
    // mostra do lado de onde ela sai (revisão: vista de trás, em ângulo, vazava pela parede). Dos dois lados, zero.
    const len = Math.hypot(nx, ny, nz);
    const sided = len > HALO.oneSided * faces;
    if (sided) {
      radius = freeRadius(grid, flags, cx, cy, cz, nx / len, ny / len, nz / len, radius);
      // R37: sem espaço nem para um halo pequeno (a luz espremida entre pilares), fica sem.
      if (radius < HALO.radiusTight) {
        tight++;
        continue;
      }
    }
    data[o] = cx;
    data[o + 1] = cy;
    data[o + 2] = cz;
    data[o + 3] = radius;
    data[o + 4] = color[0];
    data[o + 5] = color[1];
    data[o + 6] = color[2];
    data[o + 7] = Math.min(HALO.alphaMax, HALO.alphaBase + HALO.alphaPerFace * root) * (level[id]! / 15);
    if (sided) {
      data[o + 8] = nx / len;
      data[o + 9] = ny / len;
      data[o + 10] = nz / len;
    }
    n++;
  }
  return { count: n, data, dropped: wanted - n - tight };
}

/**
 * R37: o raio livre de um halo de um lado só. O disco encara a câmera e é cortado pela profundidade da cena: onde ele
 * cruza um pilar, a laje ou a parede do canto na frente da luz, aparece um quadro de bordas retas (sem textura de
 * profundidade para suavizar, regras 6 e 8). Então o raio não passa da distância do centro ao bloco que tapa a vista
 * mais perto do lado de onde a luz sai (o centro de cada célula na frente do plano da face; a parede e a própria luz,
 * atrás dele, não contam). Só as células mais perto que o raio de agora são lidas da grade.
 */
function freeRadius(
  grid: WorldGrid,
  flags: Uint16Array,
  cx: number,
  cy: number,
  cz: number,
  nx: number,
  ny: number,
  nz: number,
  radius: number,
): number {
  let r = radius;
  const x0 = Math.floor((cx - r) * 2);
  const x1 = Math.floor((cx + r) * 2);
  const y0 = Math.floor((cy - r) * 2);
  const y1 = Math.floor((cy + r) * 2);
  const z0 = Math.floor((cz - r) * 2);
  const z1 = Math.floor((cz + r) * 2);
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        // O centro da célula do lado de onde a luz sai (o plano da face passa a ~2,5 cm atrás do centro do halo).
        const mx = (x + 0.5) * 0.5 - cx;
        const my = (y + 0.5) * 0.5 - cy;
        const mz = (z + 0.5) * 0.5 - cz;
        if (mx * nx + my * ny + mz * nz <= 0) continue;
        // A distância do centro do halo à caixa da célula (0,5 m de lado).
        const dx = Math.max(0, Math.abs(mx) - 0.25);
        const dy = Math.max(0, Math.abs(my) - 0.25);
        const dz = Math.max(0, Math.abs(mz) - 0.25);
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d >= r || !grid.inBounds(x, y, z)) continue;
        const cell = grid.get(x, y, z);
        if (cell === AIR || (flags[cellBlock(cell)]! & BLOCK_FLAG.blocksSight) === 0) continue;
        r = d;
      }
    }
  }
  return r;
}

/**
 * Quanto a hora é noite (0 de dia, 1 à noite): a mesma conta do `BF_LIGHT_FLOOR` da `bfSceneLight` (luminância da cor
 * do céu vezes a força dele). A CPU usa para nem desenhar os halos de dia; o shader repete a conta.
 */
export function haloNight(skyR: number, skyG: number, skyB: number, skyStrength: number): number {
  const lum = (skyR * 0.299 + skyG * 0.587 + skyB * 0.114) * skyStrength;
  return Math.max(0, Math.min(1, (0.5 - lum) * 5));
}
