import { START_FEN } from '@sparring/shared';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { movePhrases, readHeard } from './heard.js';

const allDests = (fen: string) => {
  const dests = new Map<string, string[]>();
  for (const m of new Chess(fen).moves({ verbose: true })) {
    dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
  }
  return dests;
};

const TWO_KNIGHTS = 'k7/8/8/8/8/8/8/1N1N3K w - - 0 1';

describe('readHeard', () => {
  it('plays the one move the best alternative names', () => {
    const reading = readHeard(['knight f3', 'night f3'], 'en', START_FEN, allDests(START_FEN));
    expect(reading).toMatchObject({ kind: 'move', move: { from: 'g1', to: 'f3', san: 'Nf3' } });
  });

  it('falls back to a later alternative when the first names nothing', () => {
    const reading = readHeard(['hello there', 'e4'], 'en', START_FEN, allDests(START_FEN));
    expect(reading).toMatchObject({ kind: 'move', move: { san: 'e4' } });
  });

  it('offers a choice when two pieces can make the move', () => {
    const reading = readHeard(['knight c3'], 'en', TWO_KNIGHTS, allDests(TWO_KNIGHTS));
    expect(reading.kind).toBe('choices');
    if (reading.kind === 'choices')
      expect(reading.moves.map((m) => m.san)).toEqual(['Nbc3', 'Ndc3']);
  });

  it('only keeps moves the board allows', () => {
    const onlyB1 = new Map([['b1', ['c3', 'a3', 'd2']]]);
    const reading = readHeard(['knight c3'], 'en', TWO_KNIGHTS, onlyB1);
    expect(reading).toMatchObject({ kind: 'move', move: { san: 'Nbc3' } });
    expect(readHeard(['e4'], 'en', START_FEN, new Map())).toEqual({ kind: 'none', heard: 'e4' });
  });

  it('reads commands before moves', () => {
    expect(readHeard(['take back'], 'en', START_FEN, allDests(START_FEN))).toEqual({
      kind: 'command',
      command: { command: 'takeback' },
    });
    expect(readHeard(['indice'], 'fr', START_FEN, allDests(START_FEN))).toEqual({
      kind: 'command',
      command: { command: 'hint' },
    });
  });

  it('says what it heard when nothing matches', () => {
    expect(readHeard(['banana', 'bandana'], 'en', START_FEN, allDests(START_FEN))).toEqual({
      kind: 'none',
      heard: 'banana',
    });
    expect(readHeard([], 'en', START_FEN, allDests(START_FEN))).toEqual({
      kind: 'none',
      heard: '',
    });
  });
});

describe('movePhrases', () => {
  it('lists the allowed moves as words, squares written together', () => {
    const phrases = movePhrases(START_FEN, 'en', allDests(START_FEN));
    expect(phrases).toHaveLength(20);
    expect(phrases).toContain('e4');
    expect(phrases).toContain('knight f3');
    expect(movePhrases(START_FEN, 'fr', allDests(START_FEN))).toContain('cavalier f3');
  });

  it('leaves out checks and moves the board does not allow', () => {
    const fen = 'k7/8/8/8/8/8/8/K6R w - - 0 1';
    expect(movePhrases(fen, 'en', new Map([['h1', ['h8']]]))).toEqual(['rook h8']);
    expect(movePhrases(fen, 'fr', new Map([['h1', ['h8']]]))).toEqual(['tour h8']);
    expect(movePhrases(fen, 'fr', new Map([['a1', ['b1']]]))).toEqual(['roi b1']);
    expect(movePhrases('not a fen', 'en', new Map())).toEqual([]);
  });
});
