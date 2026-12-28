import { describe, expect, it } from 'vitest';
import {
  CAMP_PROGRAMS,
  CAMP_TARGETS,
  campProgramById,
  campProgress,
  programMoves,
  type CampRecord,
} from './campProgram.js';
import type { CardMove } from './drill.js';
import { OPENING_IDEAS } from './ideas.js';
import { openingById } from './play/openings.js';
import { unreachableMoves } from './repertoire.js';
import { reviewCard, type SrsCard } from './srs.js';

const DAY = 86_400_000;
const start = new Date('2026-12-28T10:00:00Z');
const italian = campProgramById('italian-black')!;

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
  programMoves(italian).map((move) => ({ ...move, card: move.own ? card : null }));
const record = (more: Partial<CampRecord> = {}): CampRecord => ({
  understood: true,
  decided: 0,
  played: 0,
  finished: 0,
  ...more,
});
const states = (moves: CardMove[], r: CampRecord, now: Date) =>
  campProgress(italian, moves, r, now).map(({ state }) => state);

describe('CAMP_PROGRAMS', () => {
  it.each(CAMP_PROGRAMS)(
    '$id plays one move per own position, all of them reachable',
    (program) => {
      const moves = programMoves(program);
      const own = moves.filter((move) => move.own);
      expect(new Set(own.map((move) => move.position)).size).toBe(own.length);
      expect(unreachableMoves(moves)).toEqual([]);
    },
  );

  it.each(CAMP_PROGRAMS)('$id names an opening and an idea that exist', ({ opening, idea }) => {
    expect(openingById(opening)).toBeDefined();
    expect(OPENING_IDEAS.map((i) => i.id)).toContain(idea);
  });
});

describe('campProgress', () => {
  it('opens one stage at a time', () => {
    expect(states([], record({ understood: false }), start)).toEqual([
      'open',
      ...Array<string>(5).fill('locked'),
    ]);
    expect(states([], record(), start).slice(0, 3)).toEqual(['done', 'open', 'locked']);
  });

  it('counts a move as learned after a second success, not after the first', () => {
    expect(states(withCards(reviewed(1).card), record(), start)[1]).toBe('open');
    expect(states(withCards(reviewed(2).card), record(), start)[1]).toBe('done');
  });

  it('is finished only once the lines are held over several days', () => {
    const all = record({
      decided: CAMP_TARGETS.decide,
      played: CAMP_TARGETS.play,
      finished: CAMP_TARGETS.finish + 5,
    });
    const fresh = reviewed(2);
    expect(states(withCards(fresh.card), all, fresh.last).at(-1)).toBe('open');
    const held = reviewed(4);
    expect(held.last.getTime() - start.getTime()).toBeGreaterThan(3 * DAY);
    expect(states(withCards(held.card), all, held.last)).toEqual(Array(6).fill('done'));
    expect(states(withCards(held.card), all, new Date(held.card!.due)).at(-1)).toBe('open');
  });
});
