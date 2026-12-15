import { describe, expect, it } from 'vitest';
import {
  cardStatus,
  drillCounts,
  drillGrade,
  drillSession,
  fixSession,
  repertoireLines,
  replyShares,
  type CardMove,
  type FixCard,
  withFixes,
} from './drill.js';
import type { ExplorerPosition } from './explorer.js';
import { lineMoves, type RepertoireMove } from './repertoire.js';
import { reviewCard } from './srs.js';

const now = new Date('2026-12-02T12:00:00Z');
const later = reviewCard(null, 'good', now);
const due = { ...later, due: '2026-12-01T00:00:00Z' };

function tree(lines: string[][]): CardMove[] {
  const found = new Map<string, CardMove>();
  for (const line of lines) {
    for (const move of lineMoves('white', line)!) {
      found.set(`${move.position}|${move.uci}`, { ...move, card: null });
    }
  }
  return [...found.values()];
}

const withCard = (moves: CardMove[], san: string, card: CardMove['card']) =>
  moves.map((move) => (move.san === san ? { ...move, card } : move));

const sans = (line: { san: string }[]) => line.map((move) => move.san).join(' ');

describe('drill', () => {
  it('grades and reads cards', () => {
    expect(drillGrade('missed')).toBe('again');
    expect(drillGrade('hinted')).toBe('hard');
    expect(drillGrade('clean')).toBe('good');
    expect(cardStatus(null, now)).toBe('new');
    expect(cardStatus(due, now)).toBe('due');
    expect(cardStatus(later, now)).toBe('later');
  });

  it('lists every line to its end', () => {
    const moves = tree([
      ['e2e4', 'e7e5', 'g1f3'],
      ['e2e4', 'c7c5', 'c2c3'],
    ]);
    expect(repertoireLines(moves).map(sans)).toEqual(['e4 e5 Nf3', 'e4 c5 c3']);
    expect(drillCounts(withCard(moves, 'e4', due), now)).toEqual({
      due: 1,
      new: 2,
      total: 3,
      next: null,
    });
  });

  it('gives the next card to come due and how many follow within a day', () => {
    const moves = tree([['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']]);
    const at = (iso: string) => ({ ...later, due: iso });
    const carded = withCard(
      withCard(
        withCard(moves, 'e4', at('2026-12-03T08:00:00Z')),
        'Nf3',
        at('2026-12-04T07:00:00Z'),
      ),
      'Bc4',
      at('2026-12-05T08:00:00Z'),
    );
    expect(drillCounts(carded, now)).toMatchObject({
      due: 0,
      new: 0,
      next: { at: '2026-12-03T08:00:00.000Z', count: 2 },
    });
  });

  it('ends a line that comes back to a position on it', () => {
    const moves = tree([['g1f3', 'g8f6', 'f3g1', 'f6g8']]);
    expect(repertoireLines(moves).map(sans)).toEqual(['Nf3 Nf6 Ng1 Ng8']);
  });

  it('splits replies by explorer counts, evenly without them', () => {
    const moves = tree([
      ['e2e4', 'e7e5', 'g1f3'],
      ['e2e4', 'c7c5', 'c2c3'],
    ]);
    const afterE4 = moves.find((m) => m.san === 'e5')!.position;
    const stats: ExplorerPosition = {
      white: 0,
      draws: 0,
      black: 0,
      opening: null,
      moves: [
        {
          uci: 'e7e5',
          san: 'e5',
          white: 30,
          draws: 0,
          black: 0,
          averageRating: null,
          opening: null,
        },
        {
          uci: 'c7c5',
          san: 'c5',
          white: 10,
          draws: 0,
          black: 0,
          averageRating: null,
          opening: null,
        },
      ],
    };
    const share = replyShares(moves, (p) => (p === afterE4 ? stats : undefined));
    const c5 = moves.find((m) => m.san === 'c5')!;
    expect(share(c5)).toBe(0.25);
    expect(replyShares(moves, () => undefined)(c5)).toBe(0.5);
  });

  it('drills the most played lines first, each with new cards, cut after the last one', () => {
    let moves = tree([
      ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'],
      ['e2e4', 'c7c5', 'c2c3'],
      ['e2e4', 'e7e6', 'd2d4'],
    ]);
    moves = withCard(withCard(withCard(moves, 'e4', due), 'Nf3', due), 'Bc4', later);
    moves = withCard(withCard(moves, 'c3', due), 'd4', later);
    const weights: Record<string, number> = { e5: 0.6, c5: 0.3, e6: 0.1 };
    const share = (move: RepertoireMove) => weights[move.san] ?? 1;

    const review = drillSession('review', moves, share, now);
    expect(review.lines.map((line) => sans(line.moves))).toEqual(['e4 e5 Nf3', 'e4 c5 c3']);
    expect(review.lines[0]!.moves.map((m) => m.status)).toEqual(['due', null, 'due']);

    const learn = drillSession('learn', moves, share, now);
    expect(learn.lines).toEqual([]);
    const fresh = drillSession('learn', tree([['e2e4', 'e7e5', 'g1f3']]), share, now);
    expect(fresh.lines.map((line) => sans(line.moves))).toEqual(['e4 e5 Nf3']);
  });

  it("asks the player's own move, then its fix from the same position", () => {
    const moves = tree([['e2e4', 'e7e5', 'f1e2', 'g8f6', 'd2d3']]);
    const habitAt = moves.find((m) => m.san === 'Be2')!;
    const fix: FixCard = {
      position: habitAt.position,
      line: ['e2e4', 'e7e5'],
      habit: { uci: 'f1e2', san: 'Be2' },
      fix: { uci: 'g1f3', san: 'Nf3' },
      card: null,
    };
    const fixed = withFixes(moves, [fix]);
    expect(sans(fixed)).toBe(sans(moves));
    expect(fixed.find((m) => m.san === 'Be2')).toMatchObject({ fix: { ...fix.fix, card: null } });
    expect(drillCounts(fixed, now)).toEqual({ due: 0, new: 4, total: 4, next: null });

    const learn = drillSession('learn', fixed, () => 1, now).lines;
    expect(learn.map((l) => sans(l.moves))).toEqual(['e4 e5 Be2 Nf3 Nf6 d3']);
    expect(learn[0]!.moves[2]).toMatchObject({ san: 'Be2', fix: fix.fix, status: 'new' });
    expect(learn[0]!.moves[3]).toMatchObject({
      position: fix.position,
      habit: fix.habit,
      followUp: true,
      status: 'new',
    });

    const fixLater = withFixes(moves, [{ ...fix, card: later }]);
    const noFollowUp = drillSession('learn', fixLater, () => 1, now).lines;
    expect(noFollowUp.map((l) => sans(l.moves))).toEqual(['e4 e5 Be2 Nf6 d3']);
    expect(noFollowUp[0]!.moves[2]).toMatchObject({ fix: fix.fix });

    const later2 = { ...fix, position: 'p2', card: later };
    const lines = fixSession('white', [fix, later2], fixed, now).lines;
    expect(lines.map((l) => sans(l.moves))).toEqual(['e4 e5 Nf3']);
    expect(lines[0]!.moves.map((m) => m.status)).toEqual([null, null, 'new']);
    expect(lines[0]!.moves[2]).toMatchObject({ position: fix.position, habit: fix.habit });
  });

  it('leaves out a fix whose habit the repertoire no longer plays', () => {
    const moves = tree([['e2e4', 'e7e5', 'f1e2', 'g8f6', 'd2d3']]);
    const changed: FixCard = {
      position: moves.find((m) => m.san === 'Be2')!.position,
      line: ['e2e4', 'e7e5'],
      habit: { uci: 'f1c4', san: 'Bc4' },
      fix: { uci: 'b1c3', san: 'Nc3' },
      card: null,
    };
    expect(withFixes(moves, [changed])).toEqual(moves);
    expect(fixSession('white', [changed], withFixes(moves, [changed]), now).lines).toEqual([]);
  });
});
