// M13 (Q5): o "bloom falso" das luzes à noite (GDD §5.4: sprite aditivo). No loading do mapa, cada bloco emissivo com
// face à mostra (luminária, painel, neon, faixa de LED, placa de saída) entra num balde de 2 m por tipo, e cada balde
// vira UM halo (o centro das faces à mostra, o tamanho pela quantidade); as fontes das props (holofote, poste) também.
// O halo é uma partícula do programa 5 (`PARTICLE_KIND.halo`, aditiva, sem programa novo), parada para sempre: o
// shader a puxa para a câmera (não corta na parede de onde sai), apaga perto da lente e só acende quando o céu da hora
// é escuro (a mesma conta do `BF_LIGHT_FLOOR`: de dia nem é desenhada). Puro (sem three): testável no Node.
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
  /** Teto de halos por mapa (os primeiros na ordem da grade; o resto fica sem). */
  capacity: 512,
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

/** Somas por balde: centro das faces à mostra (3), faces, normal das faces (3). */
const SUMS = 7;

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
          for (const [dx, dy, dz] of NEIGHBORS) {
            if (!exposedFace(x + dx, y + dy, z + dz)) continue;
            let k = index.get(key);
            if (k === undefined) {
              k = blockOf.length;
              index.set(key, k);
              blockOf.push(id);
              sums.push(0, 0, 0, 0, 0, 0, 0);
            }
            // O centro da face à mostra (m), um nada para fora.
            const o = k * SUMS;
            sums[o]! += (x + 0.5 + dx * 0.55) * 0.5;
            sums[o + 1]! += (y + 0.5 + dy * 0.55) * 0.5;
            sums[o + 2]! += (z + 0.5 + dz * 0.55) * 0.5;
            sums[o + 3]!++;
            sums[o + 4]! += dx;
            sums[o + 5]! += dy;
            sums[o + 6]! += dz;
          }
        }
      }
    }
  });
  const wanted = blockOf.length + emitters.length;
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
  for (let k = 0; k < blockOf.length && n < total; k++, n++) {
    const s = k * SUMS;
    const faces = sums[s + 3]!;
    const root = Math.sqrt(faces);
    const id = blockOf[k]!;
    const color = BLOCK_COLORS[blocks.get(id).key] ?? DEFAULT_COLOR;
    const o = n * HALO_FLOATS;
    data[o] = sums[s]! / faces;
    data[o + 1] = sums[s + 1]! / faces;
    data[o + 2] = sums[s + 2]! / faces;
    data[o + 3] = Math.min(HALO.radiusMax, Math.max(HALO.radiusMin, HALO.radiusBase + HALO.radiusPerFace * root));
    data[o + 4] = color[0];
    data[o + 5] = color[1];
    data[o + 6] = color[2];
    data[o + 7] = Math.min(HALO.alphaMax, HALO.alphaBase + HALO.alphaPerFace * root) * (level[id]! / 15);
    // A luz de um lado só (a soma das normais quase do tamanho das faces): o shader só a puxa para a câmera e só a
    // mostra do lado de onde ela sai (revisão: vista de trás, em ângulo, vazava pela parede). Dos dois lados, zero.
    const nx = sums[s + 4]!;
    const ny = sums[s + 5]!;
    const nz = sums[s + 6]!;
    const len = Math.hypot(nx, ny, nz);
    if (len > HALO.oneSided * faces) {
      data[o + 8] = nx / len;
      data[o + 9] = ny / len;
      data[o + 10] = nz / len;
    }
  }
  return { count: n, data, dropped: wanted - n };
}

/**
 * Quanto a hora é noite (0 de dia, 1 à noite): a mesma conta do `BF_LIGHT_FLOOR` da `bfSceneLight` (luminância da cor
 * do céu vezes a força dele). A CPU usa para nem desenhar os halos de dia; o shader repete a conta.
 */
export function haloNight(skyR: number, skyG: number, skyB: number, skyStrength: number): number {
  const lum = (skyR * 0.299 + skyG * 0.587 + skyB * 0.114) * skyStrength;
  return Math.max(0, Math.min(1, (0.5 - lum) * 5));
}
