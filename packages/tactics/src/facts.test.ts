import { describe, expect, it } from 'vitest';
import { moveFacts, positionFacts } from './facts.js';

describe('positionFacts', () => {
  it('lists forcing moves and loose pieces', () => {
    // Italian: Black just played ...Nf6?? into Qxf7 ideas; White to move.
    const facts = positionFacts(
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    );
    expect(facts.turn).toBe('w');
    expect(facts.captures).toContain('Qxf7#');
    expect(facts.checks).toContain('Qxf7#');
    expect(facts.captures).toContain('Qxe5+');
    expect(facts.hanging.map((p) => p.square)).toContain('h5');
    expect(facts.material).toEqual({ w: 39, b: 39 });
  });

  it('describes king safety', () => {
    const facts = positionFacts('r4rk1/ppp2p1p/8/8/8/8/PPP2PPP/2KR3R w - - 0 1');
    expect(facts.kings.b).toMatchObject({
      square: 'g8',
      castled: true,
      pawnShield: 2,
      openFiles: ['g'],
    });
    expect(facts.kings.w).toMatchObject({
      square: 'c1',
      castled: true,
      pawnShield: 2,
      openFiles: ['d'],
    });
  });

  it('finds threats against undefended pieces', () => {
    const facts = positionFacts('4k3/8/8/3n4/8/8/8/R3K3 w - - 0 1');
    expect(facts.threats).toContain('Ra5');
    expect(facts.loose.map((p) => p.square)).toEqual(expect.arrayContaining(['a1', 'd5']));
  });
});

describe('moveFacts', () => {
  it('describes a capture with check', () => {
    const facts = moveFacts(
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      'h5f7',
    );
    expect(facts).toMatchObject({
      san: 'Qxf7#',
      piece: 'q',
      captured: 'p',
      check: true,
      mate: true,
    });
    expect(facts?.materialChange).toBe(1);
  });

  it('notices a piece left hanging by the move', () => {
    const facts = moveFacts('4k3/8/3p4/8/8/8/8/4K1N1 w - - 0 1', 'g1f3');
    expect(facts?.leftHanging).toEqual([]);
    const blunder = moveFacts('4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1', 'f3e5');
    expect(blunder?.leftHanging).toEqual([{ square: 'e5', piece: 'n', color: 'w' }]);
  });

  it('notices targets it creates', () => {
    const facts = moveFacts('4k3/8/8/3n4/8/8/8/R3K3 w - - 0 1', 'a1a5');
    expect(facts?.createdTargets).toEqual([{ square: 'd5', piece: 'n', color: 'b' }]);
    expect(facts?.attacks.map((p) => p.square)).toContain('d5');
  });

  it('returns null for an illegal move', () => {
    expect(moveFacts('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1e3')).toBeNull();
  });
});
