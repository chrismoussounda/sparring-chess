import { SESSION_IDLE_MS } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { focusOf, parseSession, resumeSession } from './sessionStore.js';

describe('puzzle session store', () => {
  const saved = { username: 'bob', focus: null, startedAt: 1000, lastAt: 5000 };

  it('reads only a whole session', () => {
    expect(parseSession(JSON.stringify(saved))).toEqual(saved);
    expect(parseSession('{"username":"bob","startedAt":1,"lastAt":2}')?.focus).toBeNull();
    expect(parseSession('{"username":"bob","focus":3,"startedAt":1,"lastAt":2}')).toBeNull();
    expect(parseSession('{"username":"bob"}')).toBeNull();
    expect(parseSession('nope')).toBeNull();
    expect(parseSession(null)).toBeNull();
  });

  it('resumes a recent session of the same player', () => {
    expect(resumeSession(saved, 'bob', null, 6000)).toBe(saved);
  });

  it('starts over after an idle hour or for another player', () => {
    const late = 5000 + SESSION_IDLE_MS;
    expect(resumeSession(saved, 'bob', null, late)).toEqual({
      username: 'bob',
      focus: null,
      startedAt: late,
      lastAt: late,
    });
    expect(resumeSession(saved, 'eve', null, 6000).username).toBe('eve');
    expect(resumeSession(null, 'bob', null, 6000).startedAt).toBe(6000);
  });

  it('starts a new session for another training set', () => {
    const clearance = focusOf({ kind: 'idea', key: 'clearance' });
    expect(clearance).toBe('idea|clearance');
    expect(focusOf(null, 'fork')).toBe('theme|fork');
    expect(resumeSession(saved, 'bob', clearance, 6000)).toEqual({
      username: 'bob',
      focus: clearance,
      startedAt: 6000,
      lastAt: 6000,
    });
    const training = { ...saved, focus: clearance };
    expect(resumeSession(training, 'bob', clearance, 6000)).toBe(training);
    expect(resumeSession(training, 'bob', null, 6000).startedAt).toBe(6000);
    expect(resumeSession(training, 'bob', 'idea|fork', 6000).focus).toBe('idea|fork');
  });
});
