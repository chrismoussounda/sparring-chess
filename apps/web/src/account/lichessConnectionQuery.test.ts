import { environmentManager, QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchLichessConnection } from './api.js';
import { watchSignIn } from './lichessConnectionQuery.js';

vi.mock('./api.js', () => ({ fetchLichessConnection: vi.fn() }));
const fetched = vi.mocked(fetchLichessConnection);

// Without a window, the library takes the tests for a server and never polls.
environmentManager.setIsServer(() => false);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  fetched.mockReset();
});

it('follows a sign-in with no page open, then drops what the explorer could not give', async () => {
  const client = new QueryClient();
  await client.fetchQuery({
    queryKey: ['fix-lines', 'ana'],
    queryFn: async () => 'read without the explorer',
  });
  fetched.mockResolvedValue({ username: null, pending: true });
  watchSignIn(client);
  await vi.advanceTimersByTimeAsync(5000);
  expect(client.getQueryData(['fix-lines', 'ana'])).toBeDefined();

  fetched.mockResolvedValue({ username: 'Bob', pending: false });
  await vi.advanceTimersByTimeAsync(2500);
  expect(client.getQueryData(['fix-lines', 'ana'])).toBeUndefined();
  const calls = fetched.mock.calls.length;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(fetched).toHaveBeenCalledTimes(calls);
});
