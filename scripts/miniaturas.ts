// M13 (frente B, as miniaturas da UI; ARCHITECTURE §24.2): o roteiro de captura. Para cada tomada de
// `assets-src/ui/miniaturas.ts`: abre o jogo no Edge headless (SEMPRE mudo), joga a receita do título com a semente da
// tomada (`__bfDebug.playForPrint`, no Aquário), congela EXATAMENTE no tick (`print.freezeAtTick`), esconde HUD e arma,
// põe a hora, os manequins, a zona e a câmera (`print.setCameraPose`), tira 1344×672 (guardado em `--saida`) e reduz
// para 168×84 pela média exata de cada bloco 8×8 em `assets-src/ui/miniaturas/<arquivo>.png`, anotando a trava
// (`capturas.json`: o hash do mapa e da tomada). Depois: `npm run thumbgen`.
//
// Uso: npm run build && node scripts/miniaturas.ts [ids ou prefixos…] [--explorar] [--saida <pasta>]
//   sem ids = todas; `mode:` = todas as de modo. `--explorar` grava também a vista de cima no tick e os bobos vivos
//   (posição, time) em <saida>/explorar/, para escolher a câmera. Nada aqui abre janela nem som.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { decodePng, encodePng, MATCH_RECIPE_FORMAT } from '@boboforces/format';
import {
  launchEdge,
  REPO_ROOT,
  startPreview,
  waitForTitle,
  type PageDebugApi,
  type PageWindow,
} from '../apps/web/scripts/edge.ts';
import {
  THUMB_SHOT_HEIGHT,
  THUMB_SHOT_SCALE,
  THUMB_SHOT_WIDTH,
  THUMB_SHOTS,
  thumbFileName,
  type ThumbPose,
  type ThumbShot,
} from '../assets-src/ui/miniaturas.ts';
import { downscaleBox } from '../tools/thumbgen/src/image.ts';
import { duelCandidates, framings, loadMapSolid } from './miniaturas-camera.ts';
import {
  CAPTURES_PATH,
  formatCaptures,
  mapHash,
  readCaptures,
  SHOTS_DIR,
  shotHash,
} from '../tools/thumbgen/src/paths.ts';

/** O gancho da web visto daqui (o `WebDebugHook` da casca, com os membros que o roteiro usa). */
interface CaptureHook {
  readonly screen: string;
  readonly simTick: number;
  readonly print: (PageDebugApi & Required<Pick<PageDebugApi, 'setCameraPose' | 'freezeAtTick'>>) | null;
  playForPrint(recipe: unknown, options: { spectate: boolean; seed: number }): boolean;
  actors(): readonly { team: number; kind: number; x: number; y: number; z: number; yaw: number; flags: number }[];
  setMannequins?(list: unknown): boolean;
  log(maxLines?: number): readonly string[];
}
type HookWindow = Omit<PageWindow, '__bfDebug'> & { readonly __bfDebug?: CaptureHook };

const args = process.argv.slice(2);
const explore = args.includes('--explorar');
const outAt = args.indexOf('--saida');
const outDir = outAt >= 0 ? args[outAt + 1]! : join(REPO_ROOT, 'local', 'm13', 'miniaturas');
const sweepAt = args.indexOf('--varrer');
const sweep =
  sweepAt >= 0 ? (args[sweepAt + 1]!.split(':').map(Number) as unknown as readonly [number, number, number]) : null;
const focusAt = args.indexOf('--foco');
const focusTeam = focusAt >= 0 ? Number(args[focusAt + 1]!.replace('t', '')) : null;
const nearAt = args.indexOf('--perto');
const near = nearAt >= 0 ? (args[nearAt + 1]!.split(',').map(Number) as unknown as readonly [number, number]) : null;
const filters = args.filter(
  (a, i) => !a.startsWith('--') && !['--saida', '--varrer', '--perto', '--foco'].includes(args[i - 1] ?? ''),
);
const shots = THUMB_SHOTS.filter((s) => filters.length === 0 || filters.some((f) => s.id === f || s.id.startsWith(f)));
if (shots.length === 0) {
  console.error(`nenhuma tomada casa com ${filters.join(' ')}`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
mkdirSync(SHOTS_DIR, { recursive: true });
if (explore) mkdirSync(join(outDir, 'explorar'), { recursive: true });

/** Quem já jogou (sem as dicas de primeira vez) e a qualidade Alta fixa (o print não depende da GPU da máquina). */
function seedStorage(): void {
  const stats = {
    format: 'boboforces/stats@1',
    totals: {
      matches: 3,
      wins: 1,
      losses: 2,
      draws: 0,
      kills: 10,
      deaths: 12,
      assists: 2,
      shots: 300,
      hits: 90,
      headshots: 9,
      playTimeS: 900,
    },
    records: { mostKills: 6, bestStreak: 3, zombieWaves: [] },
    onboarding: { tipsSeen: [], seenNews: '0.0.1' },
  };
  if (localStorage.getItem('boboforces:stats') === null)
    localStorage.setItem('boboforces:stats', JSON.stringify(stats));
  if (localStorage.getItem('boboforces:settings') === null) {
    localStorage.setItem(
      'boboforces:settings',
      JSON.stringify({ format: 'boboforces/settings@1', video: { quality: 'high' } }),
    );
  }
}

async function shoot(page: Page, shot: ThumbShot): Promise<{ big: Buffer; info: string } | null> {
  await page.goto(server.url);
  await waitForTitle(page, 60_000);
  const recipe = { format: MATCH_RECIPE_FORMAT, seed: shot.seed, ...shot.recipe };
  const started = await page.evaluate(
    ([r, spectate, seed]) =>
      (window as unknown as HookWindow).__bfDebug?.playForPrint(r, {
        spectate: spectate as boolean,
        seed: seed as number,
      }) ?? false,
    [recipe, shot.spectate !== false, shot.seed] as const,
  );
  if (!started) throw new Error('o playForPrint recusou (fora do título?)');
  // O gancho existe assim que a partida é criada (na pré-rodada, antes do 1º tick): o pedido chega antes do tick.
  await page.waitForFunction(
    () => {
      const d = (window as unknown as HookWindow).__bfDebug;
      if (d?.print) return true;
      const failed = d?.log(40).find((l) => l.includes('loading falhou') || l.includes('recusad'));
      if (failed) throw new Error(failed);
      return false;
    },
    undefined,
    { timeout: 120_000, polling: 100 },
  );
  if (sweep !== null) {
    await sweepTicks(page, sweep, shot.recipe.map);
    return null;
  }
  const tick = await page.evaluate(
    (t) => (window as unknown as HookWindow).__bfDebug!.print!.freezeAtTick(t, 16),
    shot.tick,
  );
  if (tick !== shot.tick) throw new Error(`congelou no tick ${tick}, não no ${shot.tick}`);
  await page.evaluate(
    ([s, pose]) => {
      const p = (window as unknown as HookWindow).__bfDebug!.print!;
      p.setHudVisible(false);
      // A vista do jogador (o Training) fica com a arma na mão; as outras, sem.
      p.setViewmodelVisible(pose === 'player');
      if (s.timeOfDay !== undefined) p.setTimeOfDay(s.timeOfDay);
      if (s.zone !== undefined) p.setZone?.(s.zone[0], s.zone[1], s.zone[2]);
      if (s.mannequins !== undefined) {
        const ok = (p as unknown as { setMannequins(l: unknown): boolean }).setMannequins(s.mannequins);
        if (!ok) throw new Error('setMannequins recusou a lista');
      }
      if (pose === 'player') p.setCamera(null);
      else if (!p.setCameraPose(pose.x, pose.y, pose.z, pose.yaw, pose.pitch, pose.fovYDeg, s.mannequinGroup)) {
        throw new Error('setCameraPose recusou a pose');
      }
    },
    [
      {
        timeOfDay: shot.timeOfDay,
        zone: shot.zone,
        mannequins: shot.mannequins,
        mannequinGroup: shot.mannequinGroup,
      },
      shot.camera,
    ] as const,
  );
  await settle(page);
  const big = await page.screenshot({ type: 'png' });
  const info = explore ? await exploreShot(page, shot) : '';
  return { big, info };
}

/** Espera a cena estável (`readyForPrint`) e mais alguns frames desenhados (as skins sob demanda dos manequins). */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as HookWindow).__bfDebug?.print?.readyForPrint === true,
    undefined,
    {
      timeout: 60_000,
      polling: 100,
    },
  );
  await page.evaluate(() => (window as unknown as HookWindow).__bfDebug!.print!.whenReady(8));
}

/** A vista de cima no tick congelado e os bobos vivos (para escolher a câmera da tomada). */
async function exploreShot(page: Page, shot: ThumbShot): Promise<string> {
  const actors = await page.evaluate(() => (window as unknown as HookWindow).__bfDebug!.actors());
  const base = thumbFileName(shot.id).replace('.png', '');
  writeFileSync(join(outDir, 'explorar', `${base}.json`), JSON.stringify(actors, null, 1));
  const live = actors.filter((a) => (a.flags & 128) === 0);
  const cx = live.reduce((s, a) => s + a.x, 0) / Math.max(1, live.length);
  const cz = live.reduce((s, a) => s + a.z, 0) / Math.max(1, live.length);
  const gy = live.length > 0 ? Math.min(...live.map((a) => a.y)) : 0;
  const put = (p: ThumbPose): Promise<unknown> =>
    page.evaluate(
      (q) =>
        (window as unknown as HookWindow).__bfDebug!.print!.setCameraPose(q.x, q.y, q.z, q.yaw, q.pitch, q.fovYDeg),
      p,
    );
  // Bem do alto, quase a prumo (o norte, −Z, para cima da imagem).
  await put({ x: cx, y: gy + 45, z: cz + 6, yaw: 0, pitch: -1.45, fovYDeg: 80 });
  await settle(page);
  await page.screenshot({ path: join(outDir, 'explorar', `${base}-cima.png`) });
  // Candidatas de câmera nos duelos mais quentes, sem parede na frente (`miniaturas-camera.ts`).
  const lines: string[] = [];
  const duels = rankDuels(live).slice(0, 3);
  const solid = loadMapSolid(REPO_ROOT, shot.recipe.map);
  // `--foco t<time>`: o assunto é o time pedido (o Juggernaut, o esquadrão…) e quem está a até 10 m dele.
  if (focusTeam !== null) {
    const subject = live.filter((a) => a.team === focusTeam && a.kind === 1);
    for (const [s, one] of subject.slice(0, 2).entries()) {
      const near = live.filter((c) => c !== one && Math.hypot(c.x - one.x, c.z - one.z) < 10);
      const found = framings(solid, live, [one, ...near.slice(0, 3)]);
      const list = found.length > 0 ? found : framings(solid, live, [one]);
      for (const [k, c] of list.entries()) {
        await put(c.pose);
        await settle(page);
        const name = `${base}-f${s}${k}`;
        await page.screenshot({ path: join(outDir, 'explorar', `${name}.png`) });
        lines.push(`${name}: ${JSON.stringify(round(c.pose))}`);
      }
    }
  }
  for (let d = 0; d < duels.length; d++) {
    const [a, b] = duels[d]!;
    const found = duelCandidates(solid, live, a, b);
    // As 3 do diretor e a de trás do ombro de `a` (às vezes a mais viva, mesmo com algo na frente).
    for (const [k, pose] of [...found.map((c) => c.pose), duelPoses(a, b)[0]!].entries()) {
      await put(pose);
      await settle(page);
      const name = `${base}-c${d}${k}`;
      await page.screenshot({ path: join(outDir, 'explorar', `${name}.png`) });
      lines.push(
        `${name}: aim(${pose.x.toFixed(2)}, ${pose.y.toFixed(2)}, ${pose.z.toFixed(2)}, ...) = ${JSON.stringify(round(pose))}`,
      );
    }
  }
  const list = live
    .map((a) => `${a.kind === 6 ? 'z' : 't' + a.team}@${a.x.toFixed(1)},${a.y.toFixed(1)},${a.z.toFixed(1)}`)
    .join(' ');
  return `\n    vivos ${live.length} (centro ${cx.toFixed(1)}, ${cz.toFixed(1)}): ${list}\n    ${lines.join('\n    ')}`;
}

type Actor = Awaited<ReturnType<CaptureHook['actors']>>[number];

/**
 * `--varrer de:até:passo`: congela em cada tick da faixa (a sim anda até lá e para), mede o duelo mais quente e lista
 * os melhores ticks (a partir daí a tomada congela de novo no tick dela, que tem de vir depois da faixa).
 */
async function sweepTicks(
  page: Page,
  [from, to, step]: readonly [number, number, number],
  sweepMap: string,
): Promise<void> {
  let sweepSolid: ReturnType<typeof loadMapSolid> | null = null;
  const found: { tick: number; score: number; text: string }[] = [];
  for (let t = from; t <= to; t += step) {
    await page.evaluate((x) => (window as unknown as HookWindow).__bfDebug!.print!.freezeAtTick(x, 16), t);
    const live = (await page.evaluate(() => (window as unknown as HookWindow).__bfDebug!.actors())).filter(
      (a) => (a.flags & 128) === 0,
    );
    if (focusTeam !== null) {
      // `--foco t<n>` na varredura: o bobo do time pedido ao ar livre (sem teto até 8 m) e quantos estão perto dele.
      const solid: ReturnType<typeof loadMapSolid> = sweepSolid ?? loadMapSolid(REPO_ROOT, sweepMap);
      sweepSolid = solid;
      for (const one of live.filter((a) => a.team === focusTeam && a.kind === 1)) {
        let roof = false;
        for (let h = 2.5; h < 8 && !roof; h += 0.5) roof = solid.solid(one.x, one.y + h, one.z);
        if (roof) continue;
        const crowd = live.filter((c) => c !== one && Math.hypot(c.x - one.x, c.z - one.z) < 12).length;
        if (crowd > 0) {
          const where = `${one.x.toFixed(1)},${one.y.toFixed(1)},${one.z.toFixed(1)}`;
          found.push({ tick: t, score: crowd, text: `${crowd} perto do t${focusTeam} em ${where}` });
        }
      }
      continue;
    }
    if (near !== null) {
      // `--perto x,z`: quantos bobos a até 9 m do ponto (o lugar da tomada já escolhido).
      const here = live.filter((c) => Math.hypot(c.x - near[0], c.z - near[1]) < 9);
      if (here.length > 0) {
        const where = here.map((c) => `t${c.team}@${c.x.toFixed(1)},${c.y.toFixed(1)},${c.z.toFixed(1)}`).join(' ');
        found.push({ tick: t, score: here.length, text: `${here.length} perto: ${where}` });
      }
      continue;
    }
    const duels = rankDuels(live);
    if (duels.length === 0) continue;
    const [a, b] = duels[0]!;
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    const crowd = live.filter((c) => Math.hypot(c.x - mx, c.z - mz) < 10).length;
    found.push({
      tick: t,
      score: crowd + duels.length * 0.2,
      text: `${duels.length} duelos, ${crowd} perto do 1º (${mx.toFixed(1)}, ${mz.toFixed(1)})`,
    });
  }
  found.sort((p, q) => q.score - p.score);
  console.log(
    `  varredura: ${found
      .slice(0, 8)
      .map((f) => `tick ${f.tick}: ${f.text}`)
      .join('\n             ')}`,
  );
}

function round(p: ThumbPose): ThumbPose {
  const r = (v: number, n = 100): number => Math.round(v * n) / n;
  return { x: r(p.x), y: r(p.y), z: r(p.z), yaw: r(p.yaw, 1000), pitch: r(p.pitch, 1000), fovYDeg: p.fovYDeg };
}

/** Pares de inimigos a 4–18 m, o de frente para o outro primeiro, com mais gente em volta e atirando. */
function rankDuels(live: readonly Actor[]): [Actor, Actor][] {
  const out: { a: Actor; b: Actor; score: number }[] = [];
  // Todos os bobos do mesmo time = todos contra todos (o FFA e o Gun Game põem todo mundo no time 0).
  const bobos = live.filter((a) => a.kind === 1);
  const ffa = bobos.length > 1 && bobos.every((a) => a.team === bobos[0]!.team);
  for (const a of live) {
    for (const b of live) {
      if (a === b || (!ffa && a.team === b.team && a.kind === b.kind && a.team !== 255)) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4 || dist > 18 || Math.abs(b.y - a.y) > 3) continue;
      // Quanto `a` olha para `b` (1 = de frente).
      const facing = (-Math.sin(a.yaw) * dx - Math.cos(a.yaw) * dz) / dist;
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      const crowd = live.filter((c) => Math.hypot(c.x - mx, c.z - mz) < 10).length;
      const firing = ((a.flags & 32) !== 0 ? 1 : 0) + ((b.flags & 32) !== 0 ? 1 : 0);
      out.push({ a, b, score: facing * 2 + crowd + firing * 1.5 - Math.abs(dist - 9) * 0.15 });
    }
  }
  out.sort((p, q) => q.score - p.score);
  // Um duelo por par de bobos (o par invertido não conta de novo).
  const seen = new Set<string>();
  const res: [Actor, Actor][] = [];
  for (const d of out) {
    const key = [d.a.x, d.b.x].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    res.push([d.a, d.b]);
  }
  return res;
}

/** Duas câmeras para o duelo: atrás do ombro de `a` e de lado, um pouco mais alto. */
function duelPoses(a: Actor, b: Actor): ThumbPose[] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const ux = dx / dist;
  const uz = dz / dist;
  // Perpendicular (à direita de quem olha de a para b).
  const px = -uz;
  const pz = ux;
  const tx = a.x + dx * 0.55;
  const tz = a.z + dz * 0.55;
  const ty = (a.y + b.y) / 2 + 0.9;
  const pose = (x: number, y: number, z: number, fov: number): ThumbPose => ({
    x,
    y,
    z,
    yaw: Math.atan2(-(tx - x), -(tz - z)),
    pitch: Math.atan2(ty - y, Math.hypot(tx - x, tz - z)),
    fovYDeg: fov,
  });
  return [
    pose(a.x - ux * 3.5 + px * 1.4, a.y + 2.4, a.z - uz * 3.5 + pz * 1.4, 55),
    pose(tx + px * (dist * 0.7 + 3), ty + 3.5, tz + pz * (dist * 0.7 + 3), 55),
  ];
}

const server = await startPreview();
// O `launchEdge` headless já pede o pointer lock comum; o `--mute-audio` deixa o Edge mudo (pedido do Erick).
const { browser } = await launchEdge({ args: ['--mute-audio'] });
const captures = readCaptures();
const errors: string[] = [];
let failed = 0;
try {
  for (const shot of shots) {
    const ctx = await browser.newContext({
      viewport: { width: THUMB_SHOT_WIDTH, height: THUMB_SHOT_HEIGHT },
      deviceScaleFactor: 1,
    });
    await ctx.addInitScript(seedStorage);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${shot.id}: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`${shot.id}: ${m.text()}`);
    });
    const t0 = Date.now();
    try {
      const shotResult = await shoot(page, shot);
      if (shotResult === null) {
        console.log(`ok ${shot.id} (só a varredura, sem print)`);
        continue;
      }
      const { big, info } = shotResult;
      const file = thumbFileName(shot.id);
      writeFileSync(join(outDir, file), big);
      const image = decodePng(new Uint8Array(big));
      if (image.width !== THUMB_SHOT_WIDTH || image.height !== THUMB_SHOT_HEIGHT) {
        throw new Error(`print de ${image.width}×${image.height}`);
      }
      const small = downscaleBox(image, THUMB_SHOT_SCALE);
      writeFileSync(join(SHOTS_DIR, file), encodePng(small, { dropOpaqueAlpha: true }));
      const map = shot.recipe.map;
      captures[shot.id] = { map, mapHash: mapHash(map) ?? 'sem-mapa', shotHash: shotHash(shot) };
      writeFileSync(CAPTURES_PATH, formatCaptures(captures));
      console.log(`ok ${shot.id} (${((Date.now() - t0) / 1000).toFixed(1)} s)${info}`);
    } catch (error) {
      failed++;
      const log = await page
        .evaluate(() => (window as unknown as HookWindow).__bfDebug?.log(12) ?? [])
        .catch(() => [] as readonly string[]);
      console.error(`FALHOU ${shot.id}: ${String(error).split('\n')[0]}\n  ${log.join('\n  ')}`);
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
if (errors.length > 0) console.warn(`erros do console:\n  ${errors.slice(0, 20).join('\n  ')}`);
console.log(`${shots.length - failed}/${shots.length} tomadas; os grandes em ${outDir}`);
if (failed > 0) process.exit(1);
