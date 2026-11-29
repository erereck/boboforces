import type { StatsDocument, ZombieWaveRecord } from '@boboforces/format';
import { t } from '@boboforces/ui';
import { mapName } from './maps.ts';

/**
 * M2 (fase 4g): as estatísticas e os recordes em texto, para a aba Dados dos Ajustes. M9 (fase 0): saiu do `stats.ts`
 * junto com os Ajustes, para o pedaço dos editores (o menu da web só soma e marca; quem mostra chega depois).
 */

/** M3 (fase 6a): a maior onda de todas as configurações e o mapa dela (`null` = nunca jogou o Bobo Zombies). */
export function bestZombieWave(doc: StatsDocument): { readonly wave: number; readonly map: string } | null {
  let best: ZombieWaveRecord | null = null;
  for (const r of doc.records.zombieWaves) if (best === null || r.wave > best.wave) best = r;
  return best === null || best.wave === 0 ? null : { wave: best.wave, map: best.key.split('|')[0] ?? '' };
}

/** "1 h 12 min", "35 min", "menos de 1 min". */
export function playTimeText(seconds: number): string {
  const min = Math.floor(seconds / 60);
  if (min < 1) return t('stats.lessThanMinute');
  const h = Math.floor(min / 60);
  return h > 0 ? t('stats.hours', { h, m: min % 60 }) : t('stats.minutes', { m: min });
}

/**
 * M13 (Q4): as melhores ondas do Bobo Zombies: a melhor de cada mapa (de qualquer configuração), até `n`, da maior para
 * a menor (o mapa sai da chave). Revisão: antes o mesmo mapa podia aparecer 3 vezes (uma por configuração).
 */
export function bestZombieWaves(doc: StatsDocument, n: number): { readonly wave: number; readonly map: string }[] {
  const best = new Map<string, number>();
  for (const r of doc.records.zombieWaves) {
    const map = r.key.split('|')[0] ?? '';
    if (r.wave > (best.get(map) ?? 0)) best.set(map, r.wave);
  }
  return [...best]
    .map(([map, wave]) => ({ wave, map }))
    .sort((a, b) => b.wave - a.wave)
    .slice(0, n);
}

/**
 * As linhas da aba Dados. M13 (Q4): "Seus números": vitórias, derrotas e empates; abates, mortes, K/D e assistências;
 * precisão, cabeça e o tempo de jogo (com as partidas abandonadas); os recordes; o maior rival (o Nêmesis guardado); as
 * 3 melhores ondas do Bobo Zombies. Sem partida terminada, uma linha (e o tempo, se já jogou alguma pela metade).
 */
export function statsLines(doc: StatsDocument): string[] {
  const s = doc.totals;
  if (s.matches === 0) {
    return [t('stats.none'), ...(s.playTimeS >= 60 ? [t('stats.timeOnly', { time: playTimeText(s.playTimeS) })] : [])];
  }
  const accuracy = s.shots > 0 ? Math.round((Math.min(s.hits, s.shots) * 100) / s.shots) : 0;
  const kd = Math.round((s.kills * 10) / Math.max(1, s.deaths)) / 10;
  const rival = doc.nemesis;
  const waves = bestZombieWaves(doc, 3);
  return [
    t('stats.results', { matches: s.matches, wins: s.wins, losses: s.losses, draws: s.draws }),
    t('stats.combat', { kills: s.kills, deaths: s.deaths, kd, assists: s.assists }),
    t('stats.more', { accuracy, heads: s.headshots, time: playTimeText(s.playTimeS) }),
    t('stats.records', { kills: doc.records.mostKills, streak: doc.records.bestStreak }),
    ...(rival !== undefined
      ? [t('stats.rival', { name: rival.name, them: rival.killedYou, you: rival.youKilled })]
      : []),
    // M3 (fase 6a): a melhor onda do Bobo Zombies; M13 (Q4): as 3 melhores (de qualquer configuração).
    ...(waves.length > 0
      ? [
          t('stats.waves', {
            list: waves.map((w) => t('stats.wave', { wave: w.wave, map: mapName(w.map) })).join(t('summary.separator')),
          }),
        ]
      : []),
  ];
}
