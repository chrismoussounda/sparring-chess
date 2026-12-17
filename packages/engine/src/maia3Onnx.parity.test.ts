import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Maia3Client, type Maia3Position } from './maia3.js';
import { OnnxMaia3 } from './maia3Onnx.js';

// Compares the in-process model with the Python service, e.g. MAIA3_URL=http://localhost:8100.
const url = process.env.MAIA3_URL;

const GAMES: [label: string, fen: string | undefined, moves: string[]][] = [
  ['start', undefined, []],
  ['ruy', undefined, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6']],
  [
    'ruy, past 8 plies',
    undefined,
    [
      'e2e4',
      'e7e5',
      'g1f3',
      'b8c6',
      'f1b5',
      'a7a6',
      'b5a4',
      'g8f6',
      'e1g1',
      'f8e7',
      'f1e1',
      'b7b5',
      'a4b3',
      'd7d6',
    ],
  ],
  ['sicilian', undefined, ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3']],
  ['en passant', undefined, ['e2e4', 'a7a6', 'e4e5', 'd7d5']],
  ['castling', 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 6 8', []],
  [
    'black after castling',
    'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 6 8',
    ['e1c1'],
  ],
  ['middlegame, black', 'r2q1rk1/pb1nbppp/1p2pn2/2pp4/2PP4/1PN1PN2/PB2BPPP/R2Q1RK1 b - - 3 10', []],
  ['check', 'rnbqkbnr/ppp2ppp/8/3pp3/4P3/5P2/PPPP2PP/RNBQKBNR w KQkq - 0 3', ['f1b5']],
  ['promotion', '8/P7/8/8/8/8/6k1/4K3 w - - 0 1', []],
  ['black promotion', '4k3/8/8/8/8/8/p5K1/8 b - - 0 1', []],
  ['underpromotion', '5n2/4P3/8/8/8/2k5/8/4K3 w - - 0 1', []],
  ['rook ending', '8/5pk1/6p1/8/3R4/6P1/r4P1K/8 b - - 0 40', []],
  ['mate in one', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', []],
  ['opposite bishops', '8/5k2/3b4/1p1P1p2/1P3P2/4B3/5K2/8 w - - 0 50', []],
  ['many queens', '1Q3Q2/8/8/3k4/8/8/2q3q1/4K3 w - - 0 1', []],
];
const RATINGS = [
  [600, 600],
  [1100, 1100],
  [1500, 1500],
  [1900, 1900],
  [2400, 2400],
  [1200, 1800],
  [2000, 1300],
] as const;

const cases = GAMES.flatMap(([label, fen, moves]) =>
  RATINGS.map(([eloSelf, eloOppo]) => ({
    label: `${label} ${eloSelf}/${eloOppo}`,
    position: { ...(fen && { fen }), moves, eloSelf, eloOppo } satisfies Maia3Position,
  })),
);

const maxDiff = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((v, k) => Math.abs(v - b[k]!)));

describe.skipIf(!url)('OnnxMaia3 against the Maia-3 service', () => {
  let onnx: OnnxMaia3;
  beforeAll(async () => {
    onnx = await OnnxMaia3.load();
  });
  afterAll(() => onnx?.close());

  it('gives the same moves, probabilities and WDL', { timeout: 120_000 }, async () => {
    const service = new Maia3Client({ url: url!, timeoutMs: 60_000 });
    expect((await service.health()).model).toBe((await onnx.health()).model);

    const local = await onnx.policy(cases.map((c) => c.position));
    // Score each position's five likeliest moves too, so the second pass is compared as well.
    const asked = cases.map((c, i) => ({
      ...c.position,
      wdlFor: Object.keys(local[i]!.moves).slice(0, 5),
    }));
    const ours = await onnx.policy(asked);
    const theirs = await service.policy(asked);

    cases.forEach(({ label }, i) => {
      const a = ours[i]!;
      const b = theirs[i]!;
      expect(Object.keys(a.moves).sort(), label).toEqual(Object.keys(b.moves).sort());
      expect(Object.keys(a.moves)[0], label).toBe(Object.keys(b.moves)[0]);
      for (const [move, p] of Object.entries(b.moves)) {
        expect(Math.abs(a.moves[move]! - p), `${label} ${move}`).toBeLessThanOrEqual(1e-3);
      }
      expect(maxDiff(a.wdl, b.wdl), label).toBeLessThanOrEqual(1);
      for (const [move, wdl] of Object.entries(b.after)) {
        expect(maxDiff(a.after[move]!, wdl), `${label} after ${move}`).toBeLessThanOrEqual(1);
      }
    });
  });
});
