import { Chess, DEFAULT_POSITION, SQUARES } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { whyIllegal } from './illegal.js';

describe('whyIllegal', () => {
  it('says nothing for a legal move or a square without a piece to move', () => {
    expect(whyIllegal(DEFAULT_POSITION, 'e2', 'e4')).toBeNull();
    expect(whyIllegal(DEFAULT_POSITION, 'e4', 'e5')).toBeNull();
    expect(whyIllegal(DEFAULT_POSITION, 'e7', 'e5')).toBeNull();
  });

  it('names a move the piece cannot make, and a piece in the way', () => {
    expect(whyIllegal(DEFAULT_POSITION, 'g1', 'g3')).toEqual({ reason: 'piece-move', piece: 'n' });
    expect(whyIllegal(DEFAULT_POSITION, 'f1', 'c4')).toEqual({
      reason: 'blocked',
      piece: 'b',
      by: 'e2',
    });
    expect(whyIllegal(DEFAULT_POSITION, 'd1', 'd2')).toEqual({
      reason: 'own-piece',
      piece: 'q',
      by: 'd2',
    });
  });

  it('explains the pawn rules', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/8/3p4/4P3/PPP2PPP/RNBQKBNR w KQkq - 0 3';
    expect(whyIllegal(fen, 'e3', 'e2')).toEqual({ reason: 'pawn-forward', piece: 'p' });
    expect(whyIllegal(fen, 'e3', 'e5')).toEqual({ reason: 'pawn-double', piece: 'p' });
    expect(whyIllegal(fen, 'c2', 'd3')).toEqual({ reason: 'pawn-capture-empty', piece: 'p' });
    const blocked = 'rnbqkbnr/pppp1ppp/8/8/8/4p3/PPPPPPPP/RNBQKBNR w KQkq - 0 3';
    expect(whyIllegal(blocked, 'e2', 'e3')).toEqual({
      reason: 'pawn-blocked',
      piece: 'p',
      by: 'e3',
    });
    expect(whyIllegal(blocked, 'e2', 'e4')).toEqual({
      reason: 'pawn-blocked',
      piece: 'p',
      by: 'e3',
    });
  });

  it('says en passant is only right after the pawn moved two squares', () => {
    const now = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
    expect(whyIllegal(now, 'e5', 'd6')).toBeNull();
    const late = 'rnbqkbnr/ppp1ppp1/7p/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 4';
    expect(whyIllegal(late, 'e5', 'd6')).toEqual({
      reason: 'en-passant-late',
      piece: 'p',
      by: 'd5',
    });
  });

  it('gives the castling rule that stops it', () => {
    const blocked = 'r3k2r/8/8/8/8/8/8/R2QKB1R w KQkq - 0 1';
    expect(whyIllegal(blocked, 'e1', 'g1')).toEqual({
      reason: 'castle-blocked',
      piece: 'k',
      by: 'f1',
    });
    expect(whyIllegal('r3k2r/8/8/8/8/8/8/R3K2R w Qkq - 0 1', 'e1', 'g1')).toEqual({
      reason: 'castle-rights',
      piece: 'k',
    });
    expect(whyIllegal('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1', 'g1')).toBeNull();
    expect(whyIllegal('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'g1')).toBeNull();
    expect(whyIllegal('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'g1')).toEqual({
      reason: 'castle-through-check',
      piece: 'k',
      by: 'f8',
    });
    expect(whyIllegal('4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'g1')).toEqual({
      reason: 'castle-in-check',
      piece: 'k',
      by: 'e8',
    });
  });

  it('points at the piece behind a check or a pin', () => {
    expect(whyIllegal('4k3/8/8/8/8/8/3r4/4K3 w - - 0 1', 'e1', 'd1')).toEqual({
      reason: 'king-into-check',
      piece: 'k',
      by: 'd2',
    });
    expect(whyIllegal('4k3/4r3/8/8/8/8/8/R3K3 w - - 0 1', 'a1', 'a2')).toEqual({
      reason: 'still-in-check',
      piece: 'r',
      by: 'e7',
    });
    expect(whyIllegal('4k3/4r3/8/8/8/8/4N3/4K3 w - - 0 1', 'e2', 'c3')).toEqual({
      reason: 'pinned',
      piece: 'n',
      by: 'e7',
    });
  });

  it('sees a king stepping back along the checking line', () => {
    expect(whyIllegal('4k3/8/8/8/8/8/8/r3K3 w - - 0 1', 'e1', 'f1')).toEqual({
      reason: 'king-into-check',
      piece: 'k',
      by: 'a1',
    });
  });

  it('gives a reason for every refused move and none for a legal one, along a game', () => {
    const chess = new Chess();
    chess.loadPgn(
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O ' +
        '9. h3 Nb8 10. d4 Nbd7 11. Nbd2 Bb7 12. Bc2 Re8 13. Nf1 Bf8 14. Ng3 g6 15. a4 c5 ' +
        '16. d5 c4 17. Bg5 h6 18. Be3 Nc5 19. Qd2 h5 20. Bg5 Be7 21. Bxf6 Bxf6 22. Nxh5 gxh5 ' +
        '23. Qh6 Bg7 24. Qxh5 Qf6 25. Nh2',
    );
    const fens = [chess.fen()];
    while (chess.undo()) fens.push(chess.fen());
    for (const fen of fens.filter((_, i) => i % 6 === 0)) {
      const position = new Chess(fen);
      const legal = new Set(position.moves({ verbose: true }).map((m) => m.from + m.to));
      for (const from of SQUARES) {
        if (position.get(from)?.color !== position.turn()) continue;
        for (const to of SQUARES) {
          if (to === from) continue;
          const why = whyIllegal(fen, from, to);
          expect(why === null, `${fen} ${from}${to}`).toBe(legal.has(from + to));
        }
      }
    }
  }, 30_000);
});
