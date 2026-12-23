import { M14_SYNTH_RATE, M14_SYNTH_SOUNDS } from '@boboforces/audio';
import { describe, expect, it } from 'vitest';
import type { MatchSoundId } from './sound-bank-m14.ts';
import { createGunGameSound, GUN_GAME_SOUND, levelSemis } from './sound-gungame.ts';

/** M14 (frente S): os sons do Gun Game. */

function setup() {
  const played: { id: MatchSoundId; at: number; volume: number; rate: number }[] = [];
  const gg = createGunGameSound({ flat: (id, at, volume, rate) => played.push({ id, at, volume, rate }) });
  const ids = (): MatchSoundId[] => played.map((p) => p.id);
  return { played, gg, ids };
}
/** A nota (Hz) que a subida para o degrau `to` toca: as duas amostras são o dó central e o de cima. */
function hz(to: number, levels: number): number {
  const { played, gg } = setup();
  gg.level(to - 1, to, levels, true, 0);
  const p = played[0]!;
  return (p.id === 'gungame-sobe-agudo' ? 523.25 : 261.63) * p.rate;
}

describe('sons do Gun Game (M14)', () => {
  it('subir: mais agudo a cada nível, do dó central a duas oitavas acima no penúltimo degrau', () => {
    for (const levels of [5, 12, 15, 16, 20, 30]) {
      let last = 0;
      for (let to = 1; to <= levels - 2; to++) {
        const f = hz(to, levels);
        expect(f, `${levels} armas, degrau ${to}`).toBeGreaterThan(last);
        last = f;
      }
      // Agradável até o fim: nada acima do dó de 1.047 Hz.
      expect(last).toBeLessThan(1050);
      if (levels >= 12) expect(last).toBeGreaterThan(1040);
    }
    // A escada curta não salta de uma ponta à outra.
    expect(levelSemis(1, 5)).toBe(0);
    expect(levelSemis(2, 5)).toBeLessThanOrEqual(5);
  });

  it('nenhuma subida estica a amostra mais que uma oitava', () => {
    const { played, gg } = setup();
    for (let to = 1; to <= 18; to++) gg.level(to - 1, to, 20, true, to);
    for (const p of played) {
      expect(p.rate).toBeGreaterThanOrEqual(1);
      expect(p.rate).toBeLessThanOrEqual(2 + 1e-9);
    }
    expect(played.some((p) => p.id === 'gungame-sobe-agudo')).toBe(true);
  });

  it('cair toca só para quem caiu; a última arma na sua mão tem a fanfarra', () => {
    const { played, gg } = setup();
    gg.level(6, 5, 15, true, 1);
    gg.level(6, 5, 15, false, 1);
    gg.level(13, 14, 15, true, 2);
    expect(played.map((p) => p.id)).toEqual(['gungame-cai', 'gungame-ultima']);
  });

  it('alguém chegou à última arma: o aviso para todos; os outros degraus dos outros são mudos', () => {
    const { played, gg } = setup();
    for (let to = 1; to <= 13; to++) gg.level(to - 1, to, 15, false, to);
    expect(played).toHaveLength(0);
    gg.frame(19);
    gg.level(13, 14, 15, false, 20);
    gg.frame(20);
    gg.frame(20.1);
    expect(played.map((p) => p.id)).toEqual(['gungame-faca']);
  });

  it('o tempo da fanfarra é o da amostra', () => {
    expect(GUN_GAME_SOUND.lastS).toBeCloseTo(M14_SYNTH_SOUNDS['gungame-ultima']!().length / M14_SYNTH_RATE, 2);
  });

  it('você e um bot chegam à última no mesmo tick (em qualquer ordem): só a sua fanfarra', () => {
    for (const order of [
      [true, false],
      [false, true],
    ]) {
      const { gg, ids } = setup();
      for (const local of order) gg.level(13, 14, 15, local, 5);
      gg.frame(5);
      // Outro chega enquanto ela ainda toca: também não atropela.
      gg.level(13, 14, 15, false, 5.5);
      gg.frame(5.5);
      expect(ids()).toEqual(['gungame-ultima']);
      // Depois dela, o aviso volta.
      gg.level(13, 14, 15, false, 5 + GUN_GAME_SOUND.lastS + 0.1);
      gg.frame(5 + GUN_GAME_SOUND.lastS + 0.1);
      expect(ids()).toEqual(['gungame-ultima', 'gungame-faca']);
    }
  });

  it('uma chamada por bobo e por tick, do nível de antes para o de depois: subir 2 é uma subida só, no tom de onde chegou', () => {
    const { played, gg } = setup();
    // Dois abates no mesmo tick, ou o empurrãozinho.
    gg.level(3, 5, 15, true, 1);
    expect(played).toHaveLength(1);
    const direct = setup();
    direct.gg.level(4, 5, 15, true, 1);
    expect(played[0]!.id).toBe(direct.played[0]!.id);
    expect(played[0]!.rate).toBe(direct.played[0]!.rate);
    // Passou da última direto (ganhou), e subiu e caiu no mesmo tick: nada.
    gg.level(13, 15, 15, true, 2);
    gg.level(6, 6, 15, true, 3);
    gg.frame(4);
    expect(played).toHaveLength(1);
  });

  it('escadas de 2 a 4 degraus: sobe de tom, tem fanfarra no último e não quebra', () => {
    const climb = (levels: number): { ids: MatchSoundId[]; rates: number[] } => {
      const { played, gg, ids } = setup();
      for (let to = 1; to <= levels; to++) {
        gg.level(to - 1, to, levels, true, to * 10);
        gg.frame(to * 10);
      }
      return { ids: ids(), rates: played.map((p) => p.rate) };
    };
    expect(climb(2).ids).toEqual(['gungame-ultima']);
    expect(climb(3).ids).toEqual(['gungame-sobe', 'gungame-ultima']);
    const four = climb(4);
    expect(four.ids).toEqual(['gungame-sobe', 'gungame-sobe', 'gungame-ultima']);
    expect(four.rates[1]).toBeGreaterThan(four.rates[0]!);
    for (const levels of [1, 2, 3, 4])
      for (let to = 0; to <= levels; to++) expect(Number.isFinite(levelSemis(to, levels))).toBe(true);
    // Uma arma só: subir já é ganhar.
    expect(climb(1).ids).toEqual([]);
  });

  it('o degrau que ganha a partida e o que não mudou não tocam (a vinheta fala)', () => {
    const { played, gg } = setup();
    gg.level(14, 15, 15, true, 1);
    gg.level(4, 4, 15, true, 1);
    expect(played).toHaveLength(0);
  });

  it('o líder mudou: discreto, uma vez, e depois do som de subir (chegue antes ou depois dele)', () => {
    for (const first of ['level', 'leader'] as const) {
      const { played, gg } = setup();
      if (first === 'leader') gg.leader(true, 1);
      gg.level(3, 4, 15, true, 1);
      if (first === 'level') gg.leader(true, 1);
      gg.frame(1);
      gg.frame(1.2);
      expect(played.map((p) => p.id)).toEqual(['gungame-sobe']);
      gg.frame(1 + GUN_GAME_SOUND.leaderWaitS);
      gg.frame(2);
      expect(played.map((p) => p.id)).toEqual(['gungame-sobe', 'gungame-lider']);
    }
    // Sem som de subir, toca no frame; o dos outros é mais baixo.
    const { played, gg } = setup();
    gg.leader(false, 5);
    gg.frame(5);
    expect(played).toEqual([{ id: 'gungame-lider', at: 5, volume: 1, rate: 1 }]);
  });
});
