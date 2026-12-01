import { SESSION_IDLE_MS } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { parseSession, resumeSession } from './sessionStore.js';

describe('puzzle session store', () => {
  const saved = { username: 'bob', startedAt: 1000, lastAt: 5000 };

  it('reads only a whole session', () => {
    expect(parseSession(JSON.stringify(saved))).toEqual(saved);
    expect(parseSession('{"username":"bob"}')).toBeNull();
    expect(parseSession('nope')).toBeNull();
    expect(parseSession(null)).toBeNull();
  });

  it('resumes a recent session of the same player', () => {
    expect(resumeSession(saved, 'bob', 6000)).toBe(saved);
  });

  it('starts over after an idle hour or for another player', () => {
    const late = 5000 + SESSION_IDLE_MS;
    expect(resumeSession(saved, 'bob', late)).toEqual({
      username: 'bob',
      startedAt: late,
      lastAt: late,
    });
    expect(resumeSession(saved, 'eve', 6000).username).toBe('eve');
    expect(resumeSession(null, 'bob', 6000).startedAt).toBe(6000);
  });
});
