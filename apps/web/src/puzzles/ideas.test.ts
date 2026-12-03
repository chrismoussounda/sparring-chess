import { describe, expect, it } from 'vitest';
import { lichessThemes, puzzleIdeas } from './ideas.js';

describe('puzzleIdeas', () => {
  it('keeps only the trainable ideas of a lichess puzzle', () => {
    const themes = ['crushing', 'fork', 'middlegame', 'master', 'short', 'zugzwang', 'endgame'];
    expect(puzzleIdeas(themes, 'lichess')).toEqual(['fork', 'zugzwang']);
    expect(puzzleIdeas(['overloading', 'mateIn2', 'pin'], 'mistake')).toEqual([
      'overloading',
      'pin',
    ]);
  });

  it('names the themes of a lichess puzzle, mates included', () => {
    expect(lichessThemes(['mateIn2', 'short', 'opening', 'pin'])).toEqual(['mateIn2', 'pin']);
  });
});
