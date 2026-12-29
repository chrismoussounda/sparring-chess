import { describe, expect, it } from 'vitest';
import {
  campAdoption,
  campProgress,
  campScale,
  lineEnds,
  parseProgramId,
  programId,
  type CampRecord,
} from './campProgram.js';
import type { CardMove } from './drill.js';
import { OPENINGS } from './play/openings.js';
import { REPERTOIRE_COLORS, pgnMoves } from './repertoire.js';
import { reviewCard, type SrsCard } from './srs.js';

const DAY = 86_400_000;
const start = new Date('2026-12-28T10:00:00Z');
const RATING = 1500;
const lines = pgnMoves('black', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 (4. d3 Nf6) 4... Nf6 *');

const reviewed = (times: number) => {
  let card: SrsCard | null = null;
  let at = start;
  for (let i = 0; i < times; i += 1) {
    card = reviewCard(card, 'good', at);
    at = new Date(card.due);
  }
  return { card, last: new Date(card?.lastReview ?? start) };
};
const withCards = (card: SrsCard | null): CardMove[] =>
  lines.map((move) => ({ ...move, card: move.own ? card : null }));
const record = (more: Partial<CampRecord> = {}): CampRecord => ({
  understood: true,
  reached: 0,
  decided: 0,
  played: 0,
  finished: 0,
  winnable: 9,
  ...more,
});
const states = (moves: CardMove[], r: CampRecord, now: Date) =>
  campProgress({ rating: RATING, lines: moves }, r, now).map(({ state }) => state);

describe('parseProgramId', () => {
  it('reads back every opening from both sides, and nothing else', () => {
    for (const { id } of OPENINGS) {
      for (const color of REPERTOIRE_COLORS) {
        expect(parseProgramId(programId(id, color))).toEqual({ opening: id, color });
      }
    }
    for (const id of ['italian', 'nope-black', 'italian-red', '-white', '']) {
      expect(parseProgramId(id)).toBeNull();
    }
  });
});

describe('campScale', () => {
  it('never asks less of a stronger player', () => {
    const scales = [800, 1400, 1700, 2000, 2600].map(campScale);
    scales.slice(1).forEach((scale, i) => {
      for (const key of ['ownMoves', 'decide', 'play', 'finish'] as const) {
        expect(scale[key]).toBeGreaterThanOrEqual(scales[i]![key]);
      }
    });
  });
});

describe('campProgress', () => {
  it('opens one stage at a time', () => {
    expect(states(withCards(null), record({ understood: false }), start)).toEqual([
      'open',
      ...Array<string>(5).fill('locked'),
    ]);
    expect(states(withCards(null), record(), start).slice(0, 3)).toEqual([
      'done',
      'open',
      'locked',
    ]);
  });

  it('counts a move as learned after a second success, not after the first', () => {
    expect(states(withCards(reviewed(1).card), record(), start)[1]).toBe('open');
    expect(states(withCards(reviewed(2).card), record(), start)[1]).toBe('done');
  });

  it('is finished only once the lines are recalled a week after their last review', () => {
    const { decide, play, finish } = campScale(RATING);
    const all = record({ decided: decide, played: play, finished: finish + 5 });
    const fresh = reviewed(2);
    expect(states(withCards(fresh.card), all, fresh.last).at(-1)).toBe('open');
    const nextDay = reviewCard(reviewed(1).card, 'good', new Date(start.getTime() + DAY));
    expect(nextDay.scheduledDays).toBeGreaterThanOrEqual(7);
    for (const early of [nextDay, reviewed(3).card!]) {
      expect(states(withCards(early), all, new Date(early.lastReview!)).at(-1)).toBe('open');
    }
    const held = reviewed(4);
    const missed = reviewCard(held.card, 'again', new Date(held.card!.due));
    expect(states(withCards(missed), all, new Date(missed.lastReview!)).at(-1)).not.toBe('done');
    expect(states(withCards(held.card), all, held.last)).toEqual(Array(6).fill('done'));
    expect(states(withCards(held.card), all, new Date(held.card!.due)).at(-1)).toBe('open');
  });
});

describe('the exercises a programme can offer', () => {
  const totals = (r: CampRecord) =>
    Object.fromEntries(
      campProgress({ rating: RATING, lines: withCards(null) }, r, start).map((s) => [
        s.stage,
        s.total,
      ]),
    );

  it('asks only about the ends of the lines', () => {
    expect(lineEnds(lines).map((move) => move.san)).toEqual(['Nf6', 'Nf6']);
    expect(totals(record()).decide).toBe(4);
  });

  it('asks for no more won positions than the player threw away', () => {
    expect(totals(record({ winnable: 1 })).finish).toBe(1);
    expect(totals(record({ finished: 2, winnable: 0 })).finish).toBe(2);
    const { finish } = campScale(RATING);
    expect(totals(record({ winnable: 9 })).finish).toBe(finish);
  });
});

describe('a stage once finished', () => {
  it('stays so when a card is missed or another win is thrown away', () => {
    const { decide, play } = campScale(RATING);
    const done = record({ reached: 5, decided: decide, played: play, finished: 1, winnable: 2 });
    expect(states(withCards(null), done, start)).toEqual([
      ...Array<string>(5).fill('done'),
      'open',
    ]);
    expect(states(withCards(null), { ...done, reached: 6 }, start).at(-1)).toBe('done');
  });
});

describe('campAdoption', () => {
  const plain = withCards(null);

  it('takes the later training of a move both have', () => {
    const trained = withCards(reviewed(2).card);
    const own = trained.filter((move) => move.own);
    const { trained: count, missing, change } = campAdoption(trained, plain);
    expect([count, missing]).toEqual([own.length, 0]);
    expect(change).toEqual({ remove: own, add: own, deleted: [] });
    expect(campAdoption(plain, trained).trained).toBe(0);
  });

  it('adds only what the repertoire lacks', () => {
    expect(campAdoption(plain, plain)).toMatchObject({ missing: 0, conflict: null });
    const { missing, change } = campAdoption(plain, plain.slice(0, 4));
    expect(missing).toBe(plain.slice(4).filter((move) => move.own).length);
    expect(change).toEqual({ remove: [], add: plain.slice(4), deleted: [] });
  });

  it('counts every move the repertoire loses, not only the one replaced', () => {
    const mine = pgnMoves('black', '1. e4 c5 2. Nf3 d6 3. d4 (3. c3 Nf6) 3... cxd4 *').map(
      (move) => ({ ...move, card: null }),
    );
    expect(campAdoption(plain, mine).conflict).toEqual({
      program: 'e5',
      repertoire: 'c5',
      removed: 4,
    });
  });
});
