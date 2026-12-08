import { describe, expect, it } from 'vitest';
import { blunderRisk, warns } from './blunder.js';

describe('blunderRisk', () => {
  it('finds a queen moved where a knight takes it', () => {
    const risk = blunderRisk('4k3/8/5n2/8/8/8/8/3QK3 w - - 0 1', 'd1h5');
    expect(risk).toMatchObject({ mate: null, loss: 9, level: 1 });
    expect(risk!.hanging).toEqual([{ square: 'h5', piece: 'q', color: 'w' }]);
    expect(blunderRisk('4k3/8/5n2/8/8/8/8/3QK3 w - - 0 1', 'd1d2')).toBeNull();
  });

  it('finds a queen left attacked while another piece moves', () => {
    // The king defends the queen, so the knight wins it for itself.
    const risk = blunderRisk('4k3/8/8/8/8/2n5/8/3QK1N1 w - - 0 1', 'g1h3');
    expect(risk).toMatchObject({ loss: 6, level: 1 });
    expect(risk!.hanging[0]).toMatchObject({ square: 'd1', piece: 'q' });
  });

  it('lets an even trade through', () => {
    expect(blunderRisk('4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1', 'f3e5')).toBeNull();
  });

  it('finds a mate in one left open', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2';
    expect(blunderRisk(fen, 'g2g4')).toMatchObject({ mate: 'Qh4#', level: 1 });
  });

  it('grades the loss: a pawn, then a minor piece', () => {
    expect(blunderRisk('4k3/8/8/3p4/8/8/4P3/4K3 w - - 0 1', 'e2e4')).toMatchObject({
      loss: 1,
      level: 3,
    });
    expect(blunderRisk('4k3/8/8/3p4/8/8/8/4KB2 w - - 0 1', 'f1c4')).toMatchObject({
      loss: 3,
      level: 2,
    });
  });

  it('warns from the support level of the risk up', () => {
    const pawn = blunderRisk('4k3/8/8/3p4/8/8/4P3/4K3 w - - 0 1', 'e2e4');
    expect([0, 1, 2, 3].map((s) => warns(pawn, s as 0 | 1 | 2 | 3))).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(warns(null, 3)).toBe(false);
  });
});
