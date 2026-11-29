// M13 (frente B): o "diretor" do `scripts/miniaturas.ts --explorar`: dado o tick congelado (os bobos vivos) e o mapa
// (a grade de blocos do `.bfmap`), procura câmeras que mostram uma briga de perto SEM parede na frente: em volta de
// cada duelo quente, várias alturas, distâncias e ângulos; cada uma ganha pontos pelos bobos que ela vê de verdade
// (raio livre até o peito e a cabeça) e perde por parede perto da lente. As melhores viram prints candidatos; a
// escolhida vai à mão para `assets-src/ui/miniaturas.ts`. Só ferramenta (não roda no jogo).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeMap, MAP_CELL_SIZE_M, type MapDocument } from '@boboforces/format';
import type { ThumbPose } from '../assets-src/ui/miniaturas.ts';

export interface SceneActor {
  readonly team: number;
  readonly kind: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly flags: number;
}

/** Blocos que não tapam a vista (grade, vidro, mato, cabo). */
const SEE_THROUGH =
  /^(air|tall-grass|bush|flowers|glass|glass-pane|railing|crane-lattice|crane-cable|fence-wire|water|rebar|scaffold-rail|barrier-rail|wood-rail-fence)$/;

export interface MapSolid {
  readonly doc: MapDocument;
  solid(x: number, y: number, z: number): boolean;
}

export function loadMapSolid(root: string, map: string): MapSolid {
  const doc = decodeMap(new Uint8Array(readFileSync(join(root, 'assets-src', 'maps', 'generated', `${map}.bfmap`))));
  const opaque = doc.blocks.map((name, i) => i !== 0 && !SEE_THROUGH.test(name));
  const chunks = new Map<number, (typeof doc.grid.chunks)[number]>();
  const key = (cx: number, cy: number, cz: number): number => (cx * 256 + cy) * 256 + cz;
  for (const c of doc.grid.chunks) chunks.set(key(c.cx, c.cy, c.cz), c);
  return {
    doc,
    solid(x, y, z) {
      const gx = Math.floor(x / MAP_CELL_SIZE_M);
      const gy = Math.floor(y / MAP_CELL_SIZE_M);
      const gz = Math.floor(z / MAP_CELL_SIZE_M);
      if (gx < 0 || gy < 0 || gz < 0 || gx >= doc.grid.sizeX || gy >= doc.grid.sizeY || gz >= doc.grid.sizeZ)
        return false;
      const c = chunks.get(key(gx >> 5, gy >> 5, gz >> 5));
      if (!c) return false;
      const cell = c.cells ? c.cells[(gx & 31) | ((gz & 31) << 5) | ((gy & 31) << 10)]! : c.uniform;
      return opaque[cell & 0x3ff] === true;
    },
  };
}

/** O raio de (x0..) a (x1..) passa sem bloco opaco (amostras a cada 10 cm; os últimos 30 cm não contam). */
export function clear(m: MapSolid, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const n = Math.max(1, Math.floor((len - 0.3) / 0.1));
  for (let i = 1; i <= n; i++) {
    const t = (i * 0.1) / len;
    if (m.solid(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t)) return false;
  }
  return true;
}

function lookAt(x: number, y: number, z: number, tx: number, ty: number, tz: number, fovYDeg: number): ThumbPose {
  return {
    x,
    y,
    z,
    yaw: Math.atan2(-(tx - x), -(tz - z)),
    pitch: Math.atan2(ty - y, Math.hypot(tx - x, tz - z)),
    fovYDeg,
  };
}

/** O ponto está no quadro (2:1) da pose? Devolve a distância ao centro em fração da meia tela, ou −1 fora. */
function inFrame(p: ThumbPose, x: number, y: number, z: number): number {
  const dx = x - p.x;
  const dy = y - p.y;
  const dz = z - p.z;
  // Base da câmera: frente (yaw, pitch), direita e cima.
  const fx = -Math.sin(p.yaw) * Math.cos(p.pitch);
  const fy = Math.sin(p.pitch);
  const fz = -Math.cos(p.yaw) * Math.cos(p.pitch);
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);
  const ux = Math.sin(p.yaw) * Math.sin(p.pitch);
  const uy = Math.cos(p.pitch);
  const uz = Math.cos(p.yaw) * Math.sin(p.pitch);
  const depth = dx * fx + dy * fy + dz * fz;
  if (depth < 0.5) return -1;
  const t = Math.tan((p.fovYDeg * Math.PI) / 360);
  const sx = (dx * rx + dz * rz) / depth / (t * 2);
  const sy = (dx * ux + dy * uy + dz * uz) / depth / t;
  if (Math.abs(sx) > 0.92 || Math.abs(sy) > 0.92) return -1;
  return Math.hypot(sx, sy);
}

export interface Candidate {
  readonly pose: ThumbPose;
  readonly score: number;
  readonly seen: number;
}

/**
 * Câmeras para um grupo de bobos (`focus`, os do assunto): em volta do centro deles (16 ângulos × 4 distâncias × 4
 * alturas, do olho a 12 m), olhando o centro na altura do peito, com o FOV que põe o grupo no quadro. Pontos: cada bobo
 * do quadro com o peito ou a cabeça à vista (os do assunto valem 3× e todos precisam aparecer), maior (mais perto) e
 * mais no meio do quadro melhor. A lente dentro de bloco ou com parede a menos de 2,3 m na frente desclassifica.
 */
export function framings(m: MapSolid, live: readonly SceneActor[], focus: readonly SceneActor[]): Candidate[] {
  const cx = focus.reduce((s, a) => s + a.x, 0) / focus.length;
  const cz = focus.reduce((s, a) => s + a.z, 0) / focus.length;
  const gy = Math.min(...focus.map((a) => a.y));
  const radius = Math.max(1, ...focus.map((a) => Math.hypot(a.x - cx, a.z - cz)));
  const out: Candidate[] = [];
  for (let k = 0; k < 16; k++) {
    const ang = (k / 16) * Math.PI * 2;
    for (const extra of [3, 5.5, 9, 14]) {
      const dist = radius + extra;
      for (const h of [1.9, 4, 7.5, 12]) {
        const x = cx + Math.cos(ang) * dist;
        const z = cz + Math.sin(ang) * dist;
        const y = gy + h;
        if (m.solid(x, y, z) || m.solid(x, y - 0.4, z) || m.solid(x, y + 0.4, z)) continue;
        const fov = Math.min(62, Math.max(30, ((Math.atan2(radius + 1.5, dist) * 2 * 180) / Math.PI) * 1.15));
        const pose = lookAt(x, y, z, cx, gy + 1, cz, fov);
        const fx = -Math.sin(pose.yaw) * Math.cos(pose.pitch);
        const fy = Math.sin(pose.pitch);
        const fz = -Math.cos(pose.yaw) * Math.cos(pose.pitch);
        if (!clear(m, x, y, z, x + fx * 2.3, y + fy * 2.3, z + fz * 2.3)) continue;
        let score = 0;
        let seen = 0;
        let hit = 0;
        for (const c of live) {
          const chest = c.y + 1.1;
          const head = c.y + 1.6;
          const f = inFrame(pose, c.x, chest, c.z);
          if (f < 0) continue;
          const vis = (clear(m, x, y, z, c.x, chest, c.z) ? 1 : 0) + (clear(m, x, y, z, c.x, head, c.z) ? 1 : 0);
          if (vis === 0) continue;
          const d = Math.hypot(c.x - x, c.y - y, c.z - z);
          // O tamanho no quadro: a altura do bobo (1,8 m) sobre a altura do quadro àquela distância.
          const size = Math.min(1, 1.8 / (2 * d * Math.tan((fov * Math.PI) / 360)) / 0.35);
          const inFocus = focus.includes(c);
          // 2ª passada: de frente ou de 3/4 vale mais que de nuca (a miniatura precisa da cara dos bobos).
          const facing =
            (-Math.sin(c.yaw) * (x - c.x) - Math.cos(c.yaw) * (z - c.z)) / Math.max(0.1, Math.hypot(x - c.x, z - c.z));
          score += (inFocus ? 3 : 1) * vis * (0.3 + size) * (1.2 - f * 0.4) * (0.55 + 0.45 * Math.max(0, facing));
          seen++;
          if (inFocus) hit++;
        }
        if (hit < focus.length) continue;
        out.push({ pose, score, seen });
      }
    }
  }
  out.sort((p, q) => q.score - p.score);
  // As melhores com ângulos diferentes.
  const picked: Candidate[] = [];
  for (const c of out) {
    if (picked.some((p) => Math.abs(angleDiff(p.pose.yaw, c.pose.yaw)) < 0.5)) continue;
    picked.push(c);
    if (picked.length >= 4) break;
  }
  return picked;
}

/** O duelo e quem está a até 7 m do meio dele. */
export function duelCandidates(m: MapSolid, live: readonly SceneActor[], a: SceneActor, b: SceneActor): Candidate[] {
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const near = live.filter((c) => c !== a && c !== b && Math.hypot(c.x - mx, c.z - mz) < 7 && Math.abs(c.y - a.y) < 3);
  // Os vizinhos entram no assunto se der (senão, só os dois).
  const full = framings(m, live, [a, b, ...near]);
  return full.length > 0 ? full : framings(m, live, [a, b]);
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
