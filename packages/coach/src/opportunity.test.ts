import { describe, expect, it } from 'vitest';
import {
  chanceChoice,
  DEFAULT_FIND_TARGET,
  findOpportunities,
  pickOpportunity,
  tookOpportunity,
  type Opportunity,
  type OpportunityCandidate,
} from './opportunity.js';

// Black to move; Ke8 walks into Nc7+, forking the king and the rook.
const FEN = 'r4k2/8/8/3N4/8/8/8/4K3 b - - 0 1';
const forkReplies = (cp: number) => [{ moves: ['d5c7', 'e8d7', 'c7a8'], score: { cp } }];
const ke8: OpportunityCandidate = { uci: 'f8e8', replies: forkReplies(200) };
const kf7: OpportunityCandidate = {
  uci: 'f8f7',
  replies: [{ moves: ['d5c7', 'a8c8', 'c7b5'], score: { cp: -100 } }],
};

describe('findOpportunities', () => {
  it('finds a move that hands the player a short fork', () => {
    const [chance, ...rest] = findOpportunities({
      fen: FEN,
      bestScore: { cp: 100 },
      candidates: [kf7, { ...ke8, naturalness: 0.1, findProbabilities: { d5c7: 0.55 } }],
    });
    expect(rest).toEqual([]);
    expect(chance).toMatchObject({
      uci: 'f8e8',
      san: 'Ke8',
      reply: 'd5c7',
      replySan: 'Nc7+',
      line: ['Nc7+', 'Kd7', 'Nxa8'],
      theme: 'fork',
      naturalness: 0.1,
      findProbability: 0.55,
    });
    expect(chance!.gain).toBeGreaterThan(20);
  });

  it('tags the shortest line, before the engine line runs past the gain', () => {
    // After 11. Bd4, 11...a5 leaves the h8 rook to Bxh8; the engine line goes on Qe4+ Kf1.
    const [chance] = findOpportunities({
      fen: 'r1b1k1nr/pp1ppp1p/6p1/8/2qBP3/2P5/P1P2PPP/1R1QK2R b Kkq - 3 11',
      bestScore: { cp: -50 },
      candidates: [
        { uci: 'a7a5', replies: [{ moves: ['d4h8', 'c4e4', 'e1f1'], score: { cp: 250 } }] },
      ],
    });
    expect(chance).toMatchObject({ replySan: 'Bxh8', theme: 'hangingPiece' });
  });

  it('keeps outright blunders for the beginner level', () => {
    const input = {
      fen: FEN,
      bestScore: { cp: 100 },
      candidates: [{ ...ke8, replies: forkReplies(700) }],
    };
    expect(findOpportunities(input)).toEqual([]);
    expect(findOpportunities({ ...input, level: 'beginner' })).toHaveLength(1);
  });

  it('leaves out a gift a human at the opponent level would not give', () => {
    const candidates = [{ ...ke8, naturalness: 0.005 }];
    expect(findOpportunities({ fen: FEN, bestScore: { cp: 100 }, candidates })).toEqual([]);
  });

  it('needs a tactic in the short line, not only a better score', () => {
    const quiet = {
      uci: 'f8e8',
      replies: [{ moves: ['e1d2', 'a8a2', 'd2c3'], score: { cp: 200 } }],
    };
    expect(findOpportunities({ fen: FEN, bestScore: { cp: 100 }, candidates: [quiet] })).toEqual(
      [],
    );
  });
});

const chance = (theme: Opportunity['theme'], findProbability: number): Opportunity => ({
  uci: theme,
  san: '',
  reply: '',
  replySan: '',
  line: [],
  theme,
  motifs: [theme],
  gain: 20,
  win: 70,
  findProbability,
  naturalness: 0.2,
});

describe('pickOpportunity', () => {
  it('aims at the target difficulty', () => {
    const pick = pickOpportunity([chance('fork', 0.1), chance('pin', 0.6)]);
    expect(pick?.theme).toBe('pin');
  });

  it('favours the player weak themes', () => {
    const pick = pickOpportunity([chance('fork', 0.5), chance('pin', 0.6)], {
      themeWeights: { fork: 2 },
    });
    expect(pick?.theme).toBe('fork');
  });

  it('returns null without a chance', () => {
    expect(pickOpportunity([])).toBeNull();
  });
});

describe('tookOpportunity', () => {
  const offered = { reply: 'd5c7', gain: 26 };

  it('counts the winning reply', () => {
    expect(tookOpportunity(offered, 'd5c7', { offered: 67, after: 60 })).toBe(true);
  });

  it('counts another move that keeps most of the gain', () => {
    expect(tookOpportunity(offered, 'd5b6', { offered: 67, after: 62 })).toBe(true);
  });

  it('counts a move that lets the chance go as missed', () => {
    expect(tookOpportunity(offered, 'e1d2', { offered: 67, after: 41 })).toBe(false);
  });
});

describe('chanceChoice', () => {
  const answered = (theme: string, taken: number, missed: number) => [
    ...Array.from({ length: taken }, () => ({ theme, taken: true })),
    ...Array.from({ length: missed }, () => ({ theme, taken: false })),
  ];

  it('weights the motifs the player misses most in their games', () => {
    const { themeWeights } = chanceChoice(
      [
        { motif: 'fork', count: 10 },
        { motif: 'pin', count: 5 },
      ],
      [],
    );
    expect(themeWeights).toEqual({ fork: 3, pin: 2 });
  });

  it('weights up a theme the player lets go and down one they always take', () => {
    const { themeWeights } = chanceChoice(
      [],
      [...answered('fork', 0, 3), ...answered('pin', 3, 0)],
    );
    expect(themeWeights).toEqual({ fork: 1.5, pin: 0.5 });
  });

  it('aims at harder chances once the player takes most of them', () => {
    expect(chanceChoice([], answered('fork', 2, 2)).findTarget).toBe(DEFAULT_FIND_TARGET);
    expect(chanceChoice([], answered('fork', 4, 0)).findTarget).toBe(DEFAULT_FIND_TARGET);
    expect(chanceChoice([], answered('fork', 5, 0)).findTarget).toBeCloseTo(0.4);
    expect(chanceChoice([], answered('fork', 6, 2)).findTarget).toBeCloseTo(0.5);
  });
});
