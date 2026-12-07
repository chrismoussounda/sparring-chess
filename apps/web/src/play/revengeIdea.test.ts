import type { RevengeTarget } from '@sparring/shared';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { ideaOf } from './revengeIdea.js';

const names: Record<string, string> = { 'ideas.fork': 'a fork', 'ideas.pin': 'a pin' };
const t = ((key: string) => names[key] ?? '') as unknown as TFunction;
const target = (allowed: string[], missed: string[]) =>
  ({ allowed, missed }) as unknown as RevengeTarget;

describe('ideaOf', () => {
  it('prefers what the old move allowed', () => {
    expect(ideaOf(t, target(['fork'], ['pin']))).toEqual({ kind: 'allowed', name: 'a fork' });
  });

  it('skips motifs without a name, then looks at what was missed', () => {
    expect(ideaOf(t, target(['unknown'], ['pin']))).toEqual({ kind: 'missed', name: 'a pin' });
    expect(ideaOf(t, target([], []))).toBeNull();
  });
});
