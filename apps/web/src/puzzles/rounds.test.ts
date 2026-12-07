import type { TFunction } from 'i18next';
import type { PuzzleSessionItem } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { sessionRounds, resultLabel } from './rounds.js';

const item = (puzzleId: string, success: boolean, hints = 0): PuzzleSessionItem => ({
  puzzleId,
  source: 'mistake',
  gameId: 'g',
  ply: 10,
  opponent: 'eve',
  playedAt: '2026-11-30T10:00:00.000Z',
  motifs: [],
  success,
  hints,
  timeMs: 1000,
  at: '2026-12-01T10:00:00.000Z',
  status: 'improving',
  nextDueAt: null,
});

describe('sessionRounds', () => {
  it('keeps one round per puzzle in the order first tried', () => {
    const rounds = sessionRounds([
      item('a', false),
      item('b', true, 1),
      item('c', true),
      item('a', true),
      item('d', false),
      item('d', false),
    ]);
    expect(rounds.map((r) => [r.item.puzzleId, r.result])).toEqual([
      ['a', 'thenSolved'],
      ['b', 'hints'],
      ['c', 'firstTry'],
      ['d', 'failed'],
    ]);
  });
});

describe('resultLabel', () => {
  const t = ((key: string, options?: { count?: number }) =>
    options ? `${key}:${options.count}` : key) as unknown as TFunction;
  it('counts the hints, else names the result', () => {
    expect(resultLabel(t, { item: item('a', true, 2), result: 'hints' })).toBe(
      'puzzles.session.row.hints:2',
    );
    expect(resultLabel(t, { item: item('a', true), result: 'firstTry' })).toBe(
      'puzzles.session.row.firstTry',
    );
  });
});
