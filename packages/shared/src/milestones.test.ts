import { describe, expect, it } from 'vitest';
import { badgeParts, gameMilestones, puzzleMilestones } from './milestones.js';

describe('milestones', () => {
  it('rewards a win by its engine level and a checkmate', () => {
    expect(gameMilestones({ won: true, reason: 'checkmate', engineRating: 650 })).toEqual([
      'first-mate',
      'win:600',
    ]);
    expect(gameMilestones({ won: true, reason: 'resign', engineRating: 400 })).toEqual(['win:400']);
    expect(gameMilestones({ won: true, reason: 'timeout', engineRating: null })).toEqual([]);
    expect(gameMilestones({ won: false, reason: 'checkmate', engineRating: 500 })).toEqual([]);
  });

  it('lists every puzzle rating threshold reached once the rating is settled', () => {
    expect(puzzleMilestones({ rating: 599, deviation: 60 })).toEqual([]);
    expect(puzzleMilestones({ rating: 812, deviation: 110 })).toEqual(['puzzle:600', 'puzzle:800']);
    expect(puzzleMilestones({ rating: 812, deviation: 111 })).toEqual([]);
  });

  it('reads a badge key back', () => {
    expect(badgeParts('skill:forks')).toEqual({ kind: 'skill', skill: 'forks' });
    expect(badgeParts('win:700')).toEqual({ kind: 'win', value: 700 });
    expect(badgeParts('puzzle:1000')).toEqual({ kind: 'puzzle', value: 1000 });
    expect(badgeParts('first-mate')).toEqual({ kind: 'first-mate' });
    expect(badgeParts('clean-game')).toEqual({ kind: 'clean-game' });
    expect(badgeParts('win:x')).toBeNull();
    expect(badgeParts('other')).toBeNull();
  });
});
