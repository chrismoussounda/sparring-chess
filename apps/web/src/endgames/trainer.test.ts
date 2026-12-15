import { endgameLesson, type TablebaseMove, type TablebasePosition } from '@sparring/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  attemptTime,
  DRAW_TRIES,
  defenderMove,
  drawCandidates,
  endKeepsGoal,
  gameEnd,
  guideFor,
  hintFor,
  judgeMove,
  mateLine,
  mateMoves,
  moveVerdict,
  ownTask,
  playUci,
  replyVerdict,
  retrySlot,
  trickiestDraw,
  verdictSentences,
  moveSan,
  newRun,
} from './trainer.js';

const move = (uci: string, category: TablebaseMove['category'], dtm: number | null = null) => ({
  uci,
  san: uci,
  category,
  dtz: null,
  dtm,
  checkmate: false,
  stalemate: false,
});

const position = (moves: TablebaseMove[]): TablebasePosition => ({
  category: 'win',
  dtz: null,
  dtm: null,
  checkmate: false,
  stalemate: false,
  moves,
  source: 'lichess',
});

describe('endgame trainer', () => {
  const lesson = endgameLesson('queen-mate')!;

  it('keeps a win and catches a move that throws it away', () => {
    const probe = position([move('d1d4', 'win', 9), move('d1e2', 'win', 15), move('d1d5', 'draw')]);
    expect(judgeMove(lesson, probe, 'd1e2')).toEqual({ keeps: true });
    expect(judgeMove(lesson, probe, 'd1d5')).toEqual({
      keeps: false,
      category: 'draw',
      best: probe.moves[0],
    });
  });

  it('lets unknown results and missing moves through', () => {
    const probe = position([move('d1d4', 'win'), move('d1d5', 'unknown')]);
    expect(judgeMove(lesson, probe, 'd1d5').keeps).toBe(true);
    expect(judgeMove(lesson, probe, 'e1e2').keeps).toBe(true);
  });

  it('holds a draw with any drawing move', () => {
    const hold = { ...lesson, goal: 'draw' as const };
    const probe = position([move('a1a2', 'draw'), move('a1b1', 'loss')]);
    expect(judgeMove(hold, probe, 'a1a2').keeps).toBe(true);
    expect(judgeMove(hold, probe, 'a1b1').keeps).toBe(false);
  });

  it('ends the game on mate, stalemate, bare material, repetition or the 50-move rule', () => {
    const start = '8/8/8/4k3/8/8/8/3QK3 w - - 0 1';
    const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
    expect(gameEnd('3k4/3Q4/3K4/8/8/8/8/8 b - - 0 1', [])).toBe('checkmate');
    expect(gameEnd('k7/2Q5/1K6/8/8/8/8/8 b - - 0 1', [])).toBe('stalemate');
    expect(gameEnd('8/8/8/4k3/8/8/8/4K3 w - - 0 1', [])).toBe('material');
    expect(gameEnd(start, [key(start), key(start)])).toBeNull();
    expect(gameEnd(start, [key(start), key(start), key(start)])).toBe('repetition');
    expect(gameEnd('8/8/8/4k3/8/8/8/3QK3 w - - 100 80', [])).toBe('fifty');
    expect(gameEnd(start, [key(start)])).toBeNull();
  });

  it('counts a game end as the goal only when it is the player who mates, or any draw to hold', () => {
    const mated = '3k4/3Q4/3K4/8/8/8/8/8 b - - 0 1';
    expect(endKeepsGoal(lesson, 'checkmate', mated)).toBe(true);
    expect(endKeepsGoal(lesson, 'repetition', lesson.fen)).toBe(false);
    const hold = { ...lesson, goal: 'draw' as const };
    expect(endKeepsGoal(hold, 'repetition', lesson.fen)).toBe(true);
    expect(endKeepsGoal(hold, 'checkmate', '8/8/8/8/8/3k4/3q4/3K4 w - - 0 1')).toBe(false);
  });

  it('starts an own endgame with a fresh 50-move count', () => {
    const own = ownTask({ fen: '7k/7P/6P1/6K1/8/8/8/8 w - - 37 61', before: 'win' });
    expect(own).toEqual({ fen: '7k/7P/6P1/6K1/8/8/8/8 w - - 0 1', goal: 'win', finish: 'hold' });
  });

  it('plays moves and bounds the attempt time', () => {
    expect(playUci('8/7P/8/8/8/8/k7/7K w - - 0 1', 'h7h8q')).toBe('7Q/8/8/8/8/8/k7/7K b - - 0 1');
    expect(playUci('8/7P/8/8/8/8/k7/7K w - - 0 1', 'h7h6')).toBeNull();
    expect(attemptTime(1000, 500)).toBe(0);
    expect(attemptTime(0, 4_000_000)).toBe(3_600_000);
  });

  it('plays a draw that hangs nothing, then sets the most traps', () => {
    const probe = position([move('e5e6', 'draw'), move('d3e3', 'draw'), move('d3c3', 'draw')]);
    expect(drawCandidates(probe).map((m) => m.uci)).toEqual(['e5e6', 'd3e3', 'd3c3']);
    expect(drawCandidates(position([move('a1a2', 'win'), move('a1b1', 'draw')]))).toEqual([]);
    expect(drawCandidates(position([move('a1b1', 'draw')]))).toEqual([]);
    const toE3 = '8/8/8/3kP3/8/4K3/8/8 b - - 0 1';
    const toC3 = '8/8/8/3kP3/8/2K5/8/8 b - - 0 1';
    const picked = trickiestDraw([
      {
        move: probe.moves[1]!,
        after: toE3,
        replies: position([move('d5c6', 'draw'), move('d5c4', 'loss')]),
      },
      {
        move: probe.moves[2]!,
        after: toC3,
        replies: position([move('d5c6', 'draw'), move('d5e4', 'loss'), move('d5e6', 'loss')]),
      },
    ]);
    expect(picked?.uci).toBe('d3c3');
    const hanging = trickiestDraw([
      {
        move: probe.moves[1]!,
        after: toE3,
        replies: position([move('d5e5', 'draw'), move('d5c4', 'loss'), move('d5c6', 'loss')]),
      },
      {
        move: probe.moves[2]!,
        after: toC3,
        replies: position([move('d5c6', 'draw'), move('d5e4', 'loss')]),
      },
    ]);
    expect(hanging?.uci).toBe('d3c3');
    const capturing = trickiestDraw([
      {
        move: probe.moves[2]!,
        after: toC3,
        replies: position([move('d5c6', 'draw'), move('d5e4', 'loss')]),
      },
      {
        move: probe.moves[0]!,
        after: '8/8/4k3/8/8/3K4/8/8 w - - 0 1',
        replies: position([move('d3e3', 'draw'), move('d3c4', 'loss'), move('d3e4', 'loss')]),
      },
    ]);
    expect(capturing?.uci).toBe('e5e6');
    expect(trickiestDraw([])).toBeNull();
  });

  describe('defenderMove', () => {
    const fen = '7k/8/8/8/3K4/8/8/8 w - - 0 1';
    const kingMoves = ['d4c3', 'd4c4', 'd4c5', 'd4d3', 'd4d5', 'd4e3', 'd4e4', 'd4e5'];
    const after = (uci: string) => playUci(fen, uci)!;

    function fakeProbe(replies: (fen: string) => TablebasePosition | Error) {
      const probed: string[] = [];
      let inFlight = 0;
      let maxInFlight = 0;
      const probe = async (f: string) => {
        probed.push(f);
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 1));
        inFlight -= 1;
        if (f === fen) return position(kingMoves.map((m) => move(m, 'draw')));
        const reply = replies(f);
        if (reply instanceof Error) throw reply;
        return reply;
      };
      return { probe, probed, maxInFlight: () => maxInFlight };
    }

    it('probes at most a few drawing moves, two at a time', async () => {
      const fake = fakeProbe(() => position([]));
      await defenderMove(fen, fake.probe);
      expect(fake.probed).toHaveLength(1 + DRAW_TRIES);
      expect(fake.probed.slice(1)).toEqual(kingMoves.slice(0, DRAW_TRIES).map(after));
      expect(fake.maxInFlight()).toBe(2);
    });

    it('skips a failing probe and keeps the trickiest draw that answered', async () => {
      const fake = fakeProbe((f) => {
        if (f === after('d4c3')) return new Error('503');
        if (f === after('d4c5')) return position([move('h8g7', 'loss')]);
        return position([]);
      });
      expect((await defenderMove(fen, fake.probe))?.uci).toBe('d4c5');
    });

    it('falls back to the best move when no probe answers', async () => {
      const fake = fakeProbe(() => new Error('503'));
      expect((await defenderMove(fen, fake.probe))?.uci).toBe('d4c3');
    });

    it('plays the best move without probing when it does not have to draw', async () => {
      const probe = async () => position([move('d4d5', 'win', 3), move('d4e5', 'draw')]);
      const spy = vi.fn(probe);
      expect((await defenderMove(fen, spy))?.uci).toBe('d4d5');
      expect(spy).toHaveBeenCalledTimes(1);
    });
  });

  it('retries the last failed step once', () => {
    const slot = retrySlot();
    const step = vi.fn();
    slot.run();
    slot.set(step);
    slot.run();
    slot.run();
    expect(step).toHaveBeenCalledTimes(1);
    const later = vi.fn();
    slot.set(step);
    slot.set(later);
    slot.run();
    expect(step).toHaveBeenCalledTimes(1);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('drops a hint when the player has moved or restarted since asking', async () => {
    const probe = async () => position([move('d1d4', 'win', 9), move('d1e2', 'win', 15)]);
    expect(await hintFor(lesson.fen, probe, () => true)).toBe('d1d4');
    expect(await hintFor(lesson.fen, probe, () => false)).toBeNull();
    expect(
      await hintFor(
        lesson.fen,
        async () => position([]),
        () => true,
      ),
    ).toBeNull();
    await expect(
      hintFor(
        lesson.fen,
        () => Promise.reject(new Error('503')),
        () => true,
      ),
    ).rejects.toThrow('503');
  });
});

describe('moveSan', () => {
  it('turns a UCI move into SAN, promotions included', () => {
    expect(moveSan('8/4P3/8/8/8/8/k7/4K3 w - - 0 1', 'e7e8q')).toBe('e8=Q');
    expect(moveSan('8/8/8/8/8/8/k7/4K2R w K - 0 1', 'e1g1')).toBe('O-O');
  });
});

describe('newRun', () => {
  it('starts a run with no moves recorded', () => {
    expect(newRun(3, '8/8/8/4k3/8/8/8/3QK3 w - - 0 1')).toMatchObject({
      id: 3,
      seen: ['8/8/8/4k3/8/8/8/3QK3 w - -'],
      reached: false,
      playerMoves: 0,
      guides: 0,
      recorded: false,
    });
  });
});

describe('guideFor', () => {
  const lesson = endgameLesson('queen-mate')!;
  const fen = 'k7/8/1K6/8/8/8/8/2Q5 w - - 0 1';
  const mate = { ...move('c1c8', 'win'), checkmate: true };
  const probe = position([
    mate,
    { ...move('c1c7', 'draw'), stalemate: true },
    move('c1a1', 'win', 2),
    move('b6c5', 'win', 8),
  ]);
  const guide = (uci: string) => guideFor(lesson, probe, uci, playUci(fen, uci)!);

  it('takes back a stalemate and a much slower mate, pointing at the best move', () => {
    expect(guide('c1c7')).toEqual({ drift: 'stalemate', best: mate });
    expect(guide('b6c5')).toEqual({ drift: 'slower', best: mate });
  });

  it('lets good moves through', () => {
    expect(guide('c1c8')).toBeNull();
    expect(guide('c1a1')).toBeNull();
  });
});

describe('moveVerdict', () => {
  const lesson = endgameLesson('queen-mate')!;
  const hold = { ...lesson, goal: 'draw' as const };
  const fen = '8/8/8/4k3/8/8/8/3QK3 w - - 0 1';

  it('names the only move that keeps the goal', () => {
    const probe = position([move('d1d4', 'win', 9), move('d1d5', 'draw')]);
    expect(moveVerdict(lesson, fen, probe, 'd1d4')).toEqual({
      fen,
      san: 'd1d4',
      only: true,
      fastest: false,
      line: null,
    });
    const drawn = position([move('a1a2', 'draw'), move('a1b1', 'loss')]);
    expect(moveVerdict(hold, fen, drawn, 'a1a2')?.only).toBe(true);
  });

  it('calls the shortest win the fastest, and only when winning', () => {
    const probe = position([move('d1d4', 'win', -9), move('d1e2', 'win', 15)]);
    expect(moveVerdict(lesson, fen, probe, 'd1d4')).toMatchObject({ only: false, fastest: true });
    expect(moveVerdict(lesson, fen, probe, 'd1e2')).toMatchObject({ fastest: false });
    const drawn = position([move('a1a2', 'draw', 3), move('a1b1', 'draw', 5)]);
    expect(moveVerdict(hold, fen, drawn, 'a1a2')).toMatchObject({ only: false, fastest: false });
  });

  it('says nothing of a move the tablebase does not list or confirm', () => {
    expect(moveVerdict(lesson, fen, position([move('d1d4', 'win')]), 'e1e2')).toBeNull();
    const unsure = position([move('d1d4', 'win'), move('d1e2', 'unknown')]);
    expect(moveVerdict(lesson, fen, unsure, 'd1e2')).toBeNull();
  });

  it('does not call a lone legal move the only one', () => {
    expect(moveVerdict(lesson, fen, position([move('d1d4', 'win')]), 'd1d4')?.only).toBe(false);
  });
});

describe('mateLine', () => {
  const mateIn1 = '7k/8/6K1/8/8/8/8/Q7 w - - 0 1';
  const mating = { ...move('a1a8', 'win', 1), san: 'Qa8#', checkmate: true };

  it('follows the best moves to mate', async () => {
    const probe = vi.fn(async () => position([mating, move('a1a2', 'win', 5)]));
    await expect(mateLine(mateIn1, probe)).resolves.toEqual(['Qa8#']);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('gives up when no mate comes within the plies', async () => {
    const plies = ['d1d2', 'e5e6', 'd2d1'];
    const probe = vi.fn(async () => position([move(plies.shift()!, 'win', 9)]));
    await expect(mateLine('8/8/8/4k3/8/8/8/3QK3 w - - 0 1', probe, 3)).resolves.toBeNull();
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it('gives up when the tablebase has no move or an illegal one', async () => {
    await expect(mateLine(mateIn1, async () => position([]))).resolves.toBeNull();
    await expect(
      mateLine(mateIn1, async () => position([move('a1b3', 'win', 1)])),
    ).resolves.toBeNull();
  });

  it("counts the player's moves to mate", () => {
    expect(mateMoves(['Qa8#'])).toBe(1);
    expect(mateMoves(['Qd4', 'Kf5', 'Qe3', 'Kg4', 'Qg3#'])).toBe(3);
  });
});

describe('replyVerdict', () => {
  const lesson = endgameLesson('queen-mate')!;

  it('counts the moves that keep the goal and those that lose', () => {
    const probe = position([
      move('a1a2', 'draw'),
      move('a1b1', 'loss'),
      move('a1b2', 'loss'),
      move('a1a3', 'unknown'),
    ]);
    expect(replyVerdict({ ...lesson, goal: 'draw' }, 'f', 'Kb7', probe)).toEqual({
      fen: 'f',
      san: 'Kb7',
      keeping: 1,
      losing: 2,
    });
    expect(replyVerdict(lesson, 'f', 'Kb7', probe)).toMatchObject({ keeping: 0, losing: 2 });
  });
});

describe('verdictSentences', () => {
  const verdict = { fen: '', san: 'Qd5', only: false, fastest: true, line: null };

  it('picks the strongest thing to say of the move, then the mate', () => {
    expect(verdictSentences('win', { ...verdict, only: true }, null)).toEqual([
      { key: 'only.win', move: 'Qd5' },
    ]);
    expect(verdictSentences('win', { ...verdict, line: ['Qd5', 'Kg4', 'Qg2#'] }, null)).toEqual([
      { key: 'fastest', move: 'Qd5' },
      { key: 'mate', count: 2 },
    ]);
    expect(verdictSentences('draw', { ...verdict, fastest: false }, null)).toEqual([
      { key: 'keeps.draw', move: 'Qd5' },
    ]);
  });

  it('says how the defence went and what is left to the player', () => {
    const reply = { fen: '', san: 'Kg4', keeping: 1, losing: 0 };
    expect(verdictSentences('win', null, reply)).toEqual([
      { key: 'longest', move: 'Kg4' },
      { key: 'onlyWin' },
    ]);
    expect(verdictSentences('win', null, { ...reply, keeping: 3 })).toEqual([
      { key: 'longest', move: 'Kg4' },
    ]);
    expect(verdictSentences('draw', null, reply)).toEqual([{ key: 'onlyDraw', move: 'Kg4' }]);
    expect(verdictSentences('draw', null, { ...reply, keeping: 4, losing: 2 })).toEqual([
      { key: 'traps', move: 'Kg4', count: 2 },
    ]);
    expect(verdictSentences('draw', null, { ...reply, keeping: 4 })).toEqual([
      { key: 'safe', move: 'Kg4' },
    ]);
  });

  it('says nothing before a move', () => {
    expect(verdictSentences('win', null, null)).toEqual([]);
  });
});
