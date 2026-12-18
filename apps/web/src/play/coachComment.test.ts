import { describe, expect, it } from 'vitest';
import { commentShown } from './coachComment.js';

const at = (ply: number | null) => ({ ply, text: `on ${ply}` });

describe('commentShown', () => {
  it("shows a move comment until the player's next move", () => {
    const comments = [at(5)];
    expect(commentShown(comments, 4)).toBeUndefined();
    expect(commentShown(comments, 5)).toEqual(at(5));
    expect(commentShown(comments, 6)).toEqual(at(5));
    expect(commentShown(comments, 7)).toBeUndefined();
  });

  it('shows the newest comment still in view', () => {
    expect(commentShown([at(7), at(5), at(6)], 7)).toEqual(at(7));
    expect(commentShown([at(7), at(5), at(6)], 6)).toEqual(at(6));
  });

  it('ignores answers to questions', () => {
    expect(commentShown([at(null)], 3)).toBeUndefined();
  });
});
