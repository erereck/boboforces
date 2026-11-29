import { PAD_BUTTON } from '@boboforces/input';
import { createDrawList, PLAYER_COLORS } from '@boboforces/ui';
import { describe, expect, it } from 'vitest';
import {
  drawJoinHold,
  drawSeatBadge,
  endSeats,
  freeSeatNumber,
  joinHoldProgress,
  nameSeats,
  seatNumbers,
  switchFaceLetter,
} from './couch-seats.ts';
import type { LocalSeat } from './seats.ts';

const pad = (index: number) => ({ kind: 'gamepad', index }) as const;

describe('o jogo junto no sofá (M13 Q2)', () => {
  it('o nome segue o número do assento, não o controlador (o P2 "Contra" não vira "P3")', () => {
    // P1 e P3 no time 0 (controladores 0 e 1), o P2 no time 1 (controlador 2): o `controllerNames` diria P1, P2, P3.
    const names = ['P1', 'P2', 'P3', 'Chill Bob'];
    nameSeats(names, [0, 2, 1], [0, 1, 2]);
    expect(names).toEqual(['P1', 'P3', 'P2', 'Chill Bob']);
    // Quem entra no meio no lugar de um bot ganha o nome do número dele.
    nameSeats(names, [0, 2, 1, 3], [0, 1, 2, 3]);
    expect(names[3]).toBe('P4');
  });

  it('o número vem do sofá (o P3 com o P2 vago continua P3); repetido ou torto volta à posição', () => {
    const seat = (index: number, player?: number): LocalSeat => ({
      device: pad(index),
      side: 0,
      ...(player !== undefined ? { player } : {}),
    });
    expect(seatNumbers([seat(0, 0), seat(1, 2)], 2)).toEqual([0, 2]);
    expect(seatNumbers([seat(0), seat(1)], 2)).toEqual([0, 1]);
    expect(seatNumbers([seat(0, 0), seat(1, 2), seat(2, 2)], 3)).toEqual([0, 1, 2]);
    expect(seatNumbers([seat(0, 3), seat(1, 9)], 2)).toEqual([0, 1]);
    expect(freeSeatNumber([0, 2])).toBe(1);
    expect(freeSeatNumber([0, 1, 2, 3])).toBe(-1);
  });

  it('o sofá lembra no fim: quem entrou, o controle novo e o lado pelo time de agora', () => {
    const before: LocalSeat[] = [
      { device: pad(0), side: 0, player: 0 },
      { device: pad(1), side: 1, player: 1 },
    ];
    // O P1 no time 1 (o Sandbox de 3 times), o P2 trocou para o time 2 na pausa, o P4 entrou no meio no time 0.
    const end = endSeats(
      [
        { device: pad(0), num: 0, padId: 'a', team: 1 },
        { device: pad(5), num: 3, padId: 'd', team: 0 },
        { device: pad(1), num: 1, padId: 'b', team: 2 },
      ],
      1,
      3,
      before,
    );
    expect(end.map((s) => [s.player, s.side, s.padId])).toEqual([
      [0, 0, 'a'],
      [1, 1, 'b'],
      [3, 2, 'd'],
    ]);
    expect(end[2]!.device).toEqual(pad(5));
    // Num modo de um time só (FFA), o lado de antes; quem entrou no meio, "com o P1".
    const ffa = endSeats(
      [
        { device: pad(0), num: 0, padId: '', team: 0 },
        { device: pad(1), num: 1, padId: '', team: 0 },
        { device: pad(2), num: 2, padId: '', team: 0 },
      ],
      0,
      1,
      before,
    );
    expect(ffa.map((s) => s.side)).toEqual([0, 1, 0]);
  });

  it('a barrinha de entrar só aparece segurando de verdade, e desenha o símbolo na cor do jogador', () => {
    const hold = new Float32Array(5);
    expect(joinHoldProgress(hold)).toBe(0);
    hold[2] = 0.05;
    expect(joinHoldProgress(hold)).toBe(0);
    hold[2] = 0.5;
    hold[4] = -1;
    expect(joinHoldProgress(hold)).toBeCloseTo(0.5);
    const list = createDrawList(64);
    drawJoinHold(list, null, 2, 0.5, 1280, 720, 0);
    expect(list.count).toBeGreaterThan(3);
    const empty = createDrawList(16);
    drawJoinHold(empty, null, 2, 0, 1280, 720, 0);
    drawSeatBadge(empty, null, 1, { x: 0, y: 0, width: 640, height: 360 }, 1280, 720, 0);
    expect(empty.count).toBe(0);
    drawSeatBadge(empty, null, 1, { x: 0, y: 0, width: 640, height: 360 }, 1280, 720, 1);
    expect(empty.count).toBeGreaterThan(0);
    expect(PLAYER_COLORS[2]).toBeDefined();
  });

  it('no Switch, a letra da Nintendo pela posição do botão', () => {
    expect(
      [PAD_BUTTON.faceDown, PAD_BUTTON.faceRight, PAD_BUTTON.faceLeft, PAD_BUTTON.faceUp].map(switchFaceLetter),
    ).toEqual(['B', 'A', 'Y', 'X']);
    expect(switchFaceLetter(PAD_BUTTON.start)).toBe('');
  });
});
