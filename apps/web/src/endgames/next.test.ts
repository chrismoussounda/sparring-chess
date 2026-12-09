import { ENDGAME_LESSONS, type EndgamesView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { nextEndgame } from './next.js';

const view = (own: object[], lessons: object[] = []) =>
  ({ own, lessons, waiting: { due: 0, unseen: 0 } }) as unknown as EndgamesView;
const [first, second] = ENDGAME_LESSONS;

describe('next endgame', () => {
  it('takes what is due before what is new', () => {
    const due = { id: first!.id, due: true, completed: true, timesSeen: 2 };
    expect(nextEndgame(view([{ id: 'a', due: false, timesSeen: 0 }], [due]))).toEqual({
      lesson: first!.id,
    });
    expect(nextEndgame(view([{ id: 'a', due: true, timesSeen: 1 }], [due]))).toEqual({ own: 'a' });
  });

  it('never offers the one just trained', () => {
    expect(nextEndgame(view([{ id: 'a', due: true, timesSeen: 1 }]), 'a')).toEqual({
      lesson: first!.id,
    });
    expect(nextEndgame(view([]), first!.id)).toEqual({ lesson: second!.id });
  });
});
