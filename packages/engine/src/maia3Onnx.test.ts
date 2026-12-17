import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Maia3Error } from './maia3.js';
import { OnnxMaia3 } from './maia3Onnx.js';

let maia: OnnxMaia3;
beforeAll(async () => {
  maia = await OnnxMaia3.load();
});
afterAll(() => maia.close());

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe('OnnxMaia3', () => {
  it('gives every legal move, most likely first, and a WDL in permille', async () => {
    const [start] = await maia.policy([{ eloSelf: 1500, eloOppo: 1500 }]);
    const probs = Object.values(start!.moves);
    expect(probs).toHaveLength(20);
    expect(probs).toEqual([...probs].sort((a, b) => b - a));
    expect(sum(probs)).toBeCloseTo(1, 4);
    expect(sum(start!.wdl)).toBe(1000);
    expect(start!.after).toEqual({});
  });

  it('answers black moves unmirrored', async () => {
    const [policy] = await maia.policy([{ moves: ['e2e4'], eloSelf: 1500, eloOppo: 1500 }]);
    expect(Object.keys(policy!.moves)).toHaveLength(20);
    expect(policy!.moves).toHaveProperty('e7e5');
    expect(policy!.moves).not.toHaveProperty('e2e4');
  });

  it('keeps promotions apart', async () => {
    const [policy] = await maia.policy([
      { fen: '8/P7/8/8/8/8/6k1/4K3 w - - 0 1', eloSelf: 1500, eloOppo: 1500 },
    ]);
    expect(Object.keys(policy!.moves)).toEqual(
      expect.arrayContaining(['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n']),
    );
  });

  it('reads the moves played before the position', async () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'];
    const fen = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4';
    const [withHistory, bare] = await maia.policy([
      { moves, eloSelf: 1500, eloOppo: 1500 },
      { fen, eloSelf: 1500, eloOppo: 1500 },
    ]);
    expect(withHistory!.moves).not.toEqual(bare!.moves);
  });

  it('scores the asked moves from the mover side', async () => {
    const [policy] = await maia.policy([
      { eloSelf: 1500, eloOppo: 1500, wdlFor: ['e2e4', 'g1h3'] },
    ]);
    expect(Object.keys(policy!.after)).toEqual(['e2e4', 'g1h3']);
    expect(sum(policy!.after.e2e4!)).toBe(1000);
    expect(policy!.after.e2e4![0]).toBeGreaterThan(policy!.after.g1h3![0]);
  });

  it('settles finished games without the model', async () => {
    const [mate, stalemate] = await maia.policy([
      { moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], eloSelf: 1500, eloOppo: 1500 },
      { fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', eloSelf: 1500, eloOppo: 1500 },
    ]);
    expect(mate).toEqual({ moves: {}, wdl: [0, 0, 1000], after: {} });
    expect(stalemate).toEqual({ moves: {}, wdl: [0, 1000, 0], after: {} });
  });

  it.each([
    [{ moves: ['e2e5'], eloSelf: 1500, eloOppo: 1500 }, 'position 0: illegal move e2e5'],
    [{ wdlFor: ['e7e5'], eloSelf: 1500, eloOppo: 1500 }, 'position 0: illegal move e7e5'],
    [{ fen: 'not a fen', eloSelf: 1500, eloOppo: 1500 }, 'position 0: bad fen'],
    [{ eloSelf: 6000, eloOppo: 1500 }, 'position 0: rating 6000 out of range'],
  ])('refuses a bad position', async (position, message) => {
    const error = await maia.policy([position]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Maia3Error);
    expect((error as Maia3Error).message).toContain(message);
    expect((error as Maia3Error).status).toBe(422);
  });
});
