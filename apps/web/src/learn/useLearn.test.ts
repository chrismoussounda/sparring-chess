import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchLearn } from './api.js';
import { cachedLearnView } from './offline.js';
import { nextLessonLoader } from './useLearn.js';

vi.mock('./api.js', () => ({ fetchLearn: vi.fn() }));
vi.mock('./outbox.js', () => ({ flushLearnOutbox: vi.fn(async () => {}) }));
vi.mock('./offline.js', () => ({
  cachedLearnView: vi.fn(),
  keepLearnView: (_handle: string, view: unknown) => view,
}));

const view = (next: string) => ({ next }) as never;

describe('nextLessonLoader', () => {
  beforeEach(() => {
    vi.mocked(fetchLearn).mockClear();
    vi.mocked(cachedLearnView).mockReturnValue(view('old-start'));
  });

  it('waits for the fresh path when only the offline copy is cached', async () => {
    let answer!: (v: unknown) => void;
    vi.mocked(fetchLearn).mockReturnValue(new Promise((r) => (answer = r)) as never);
    const loader = nextLessonLoader(new QueryClient(), 'lea');
    const prepared = loader.prepare();
    const opened = loader.next();
    answer(view('placed-unit'));
    expect(await opened).toBe('placed-unit');
    expect(await prepared).toBe('placed-unit');
  });

  it('takes the fetched path without asking again', async () => {
    vi.mocked(fetchLearn).mockResolvedValue(view('placed-unit'));
    const loader = nextLessonLoader(new QueryClient(), 'lea');
    await loader.prepare();
    expect(await loader.next()).toBe('placed-unit');
    expect(fetchLearn).toHaveBeenCalledTimes(1);
  });

  it('uses the cached path when nothing was prepared', async () => {
    expect(await nextLessonLoader(new QueryClient(), 'lea').next()).toBe('old-start');
    expect(fetchLearn).not.toHaveBeenCalled();
  });
});
