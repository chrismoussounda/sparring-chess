import { describe, expect, it } from 'vitest';
import { humanSuggestions } from './human.js';
import { movePrompt } from './prompts.js';
import { buildMoveReport } from './report.js';
import { templateComment } from './templates.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ITALIAN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const FORK = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';

const startLines = [
  { moves: ['e2e4', 'e7e5'], score: { cp: 30 } },
  { moves: ['d2d4', 'd7d5'], score: { cp: 25 } },
  { moves: ['g1f3', 'd7d5'], score: { cp: 20 } },
  { moves: ['h2h4', 'd7d5'], score: { cp: -20 } },
];

describe('humanSuggestions', () => {
  it('keeps moves within the margin and puts the likeliest human move first', () => {
    const result = humanSuggestions({
      fen: START,
      lines: startLines,
      humanProbabilities: { e2e4: 0.3, d2d4: 0.35, g1f3: 0.1, h2h4: 0.001 },
    });
    expect(result.map((s) => s.san)).toEqual(['d4', 'e4', 'Nf3']);
    expect(result[0]).toMatchObject({
      kind: 'principle',
      principle: 'centre',
      difficulty: 'easy',
      engineRank: 2,
      humanProbability: 0.35,
      line: ['d4', 'd5'],
    });
    expect(result[2]).toMatchObject({ principle: 'develop', difficulty: 'medium' });
  });

  it('rates a move that follows a named rule medium at worst, even when Maia rarely plays it', () => {
    const result = humanSuggestions({
      fen: START,
      lines: startLines,
      humanProbabilities: { e2e4: 0.63, d2d4: 0.25, g1f3: 0.015, h2h4: 0.001 },
    });
    expect(result.find((s) => s.san === 'Nf3')).toMatchObject({
      kind: 'principle',
      principle: 'develop',
      difficulty: 'medium',
    });
    const rare = humanSuggestions({
      fen: START,
      lines: startLines,
      humanProbabilities: { e2e4: 0.63, d2d4: 0.25, g1f3: 0.005 },
    });
    expect(rare.find((s) => s.san === 'Nf3')).toMatchObject({ kind: 'engine-only' });
  });

  it('takes a wider margin when asked', () => {
    const sans = humanSuggestions({ fen: START, lines: startLines, marginCp: 50 }).map(
      (s) => s.san,
    );
    expect(sans).toEqual(['e4', 'd4', 'Nf3', 'h4']);
  });

  it('leaves the difficulty out without Maia, except for engine-only moves', () => {
    const result = humanSuggestions({ fen: START, lines: startLines, marginCp: 50 });
    expect(result[0]).not.toHaveProperty('difficulty');
    expect(result[0]).not.toHaveProperty('humanProbability');
    expect(result[3]).toMatchObject({ san: 'h4', kind: 'engine-only', difficulty: 'advanced' });
  });

  it('puts an engine-only best move after the human ones', () => {
    const result = humanSuggestions({
      fen: START,
      lines: [
        { moves: ['a2a3'], score: { cp: 35 } },
        { moves: ['e2e4'], score: { cp: 30 } },
      ],
      humanProbabilities: { a2a3: 0.001, e2e4: 0.4 },
    });
    expect(result.map((s) => [s.san, s.kind, s.engineRank])).toEqual([
      ['e4', 'principle', 2],
      ['a3', 'engine-only', 1],
    ]);
  });

  it('calls a principle move Maia never plays engine-only', () => {
    const [nf3] = humanSuggestions({
      fen: START,
      lines: [{ moves: ['g1f3'], score: { cp: 20 } }],
      humanProbabilities: { e2e4: 0.9 },
    });
    expect(nf3).toMatchObject({ kind: 'engine-only', principle: 'develop', humanProbability: 0 });
  });

  it('calls a move humans often play natural even without a named rule', () => {
    const [kd2] = humanSuggestions({
      fen: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1',
      lines: [{ moves: ['e1d2'], score: { cp: 290 } }],
      humanProbabilities: { e1d2: 0.5 },
    });
    expect(kd2).toMatchObject({ kind: 'principle', difficulty: 'easy' });
    expect(kd2).not.toHaveProperty('principle');
  });

  it('labels castling', () => {
    const [castle] = humanSuggestions({
      fen: ITALIAN,
      lines: [{ moves: ['e1g1', 'f6e4'], score: { cp: 40 } }],
    });
    expect(castle).toMatchObject({ san: 'O-O', kind: 'principle', principle: 'castle' });
  });

  it('does not call a quiet move tactical for a tactic later in its line', () => {
    const [d3] = humanSuggestions({
      fen: 'r1b1kbnr/pppp1Npp/8/8/2BnP3/8/PPPP1PqP/RNBQK2R w KQkq - 0 6',
      lines: [
        {
          moves: ['d2d3', 'g2h1', 'e1d2', 'h1d1', 'd2d1', 'd7d5', 'c4d5', 'c8g4'],
          score: { cp: -493 },
        },
      ],
      humanProbabilities: { d2d3: 0.015, h1f1: 0.85 },
    });
    expect(d3).toMatchObject({ san: 'd3', kind: 'engine-only', motifs: [] });
  });

  it('labels a short winning line as tactical', () => {
    const [fork] = humanSuggestions({
      fen: FORK,
      lines: [{ moves: ['d5c7', 'e8e7', 'c7a8'], score: { cp: 900 } }],
      humanProbabilities: { d5c7: 0.05 },
    });
    expect(fork).toMatchObject({ san: 'Nc7+', kind: 'tactical', difficulty: 'advanced' });
    expect(fork!.motifs).toContain('fork');
    expect(fork!.motifs).not.toContain('short');
  });

  it('keeps any mate over an evaluation', () => {
    const result = humanSuggestions({
      fen: FORK,
      lines: [
        { moves: ['d5c7'], score: { mate: 3 } },
        { moves: ['d5f6'], score: { mate: 4 } },
        { moves: ['e1d2'], score: { cp: 900 } },
      ],
    });
    expect(result.map((s) => s.uci)).toEqual(['d5c7', 'd5f6']);
  });

  it('returns nothing without an engine line', () => {
    expect(humanSuggestions({ fen: START, lines: [] })).toEqual([]);
    expect(humanSuggestions({ fen: START, lines: [{ moves: [], score: { cp: 0 } }] })).toEqual([]);
  });
});

describe('human suggestions in the coach', () => {
  const report = buildMoveReport({
    fen: START,
    played: 'g1f3',
    linesBefore: [
      { moves: ['a2a3', 'e7e5'], score: { cp: 50 } },
      { moves: ['g1f3', 'd7d5'], score: { cp: 20 } },
    ],
    linesAfter: [{ moves: ['d7d5'], score: { cp: -20 } }],
    humanProbabilities: { a2a3: 0.001, g1f3: 0.3 },
  })!;

  it('lists them in the prompt with the rule about engine-only moves', () => {
    const en = movePrompt(report, 'player', { lang: 'en', tone: 'neutral' });
    expect(en).toContain(
      'the human best move first: Nf3 (principle: develop a piece, easy); a3 (engine-only, advanced)',
    );
    expect(en).toContain('say it is the computer’s choice');
    const fr = movePrompt(report, 'player', { lang: 'fr', tone: 'neutral' });
    expect(fr).toContain(
      'Cf3 (principe: développer une pièce, facile); a3 (coup de machine, avancé)',
    );
    expect(movePrompt(report, 'opponent', { lang: 'en', tone: 'neutral' })).not.toContain(
      'computer’s choice',
    );
  });

  it('calls the natural move as good as an engine-only best move', () => {
    expect(report.classification.class).toBe('good');
    expect(templateComment(report, 'en')).toBe(
      'Nf3 is the natural move here and just as good. The computer prefers a3, which is hard to find and not needed at your level.',
    );
    expect(templateComment(report, 'fr')).toContain('Cf3 est le coup naturel ici');
  });
});
