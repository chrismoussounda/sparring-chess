import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { disconnectLichess, fetchLichessConnection } from '../account/api.js';
import { deletePlayer } from './api.js';
import { deletePlayerData } from './deletePlayerData.js';

vi.mock('../account/api.js', () => ({
  fetchLichessConnection: vi.fn(),
  disconnectLichess: vi.fn(),
}));
vi.mock('./api.js', () => ({ deletePlayer: vi.fn() }));

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
afterEach(() => void vi.resetAllMocks());

it('disconnects Lichess, a sign-in under way included', async () => {
  for (const view of [
    { username: 'Bob', pending: false },
    { username: null, pending: true },
  ]) {
    vi.mocked(fetchLichessConnection).mockResolvedValue(view);
    await deletePlayerData(client(), 'ana');
  }
  expect(disconnectLichess).toHaveBeenCalledTimes(2);
  expect(deletePlayer).toHaveBeenCalledTimes(2);
});

it('only deletes the player where there is no Lichess connection', async () => {
  vi.mocked(fetchLichessConnection).mockResolvedValue(null);
  await deletePlayerData(client(), 'ana');
  expect(disconnectLichess).not.toHaveBeenCalled();
  expect(deletePlayer).toHaveBeenCalledWith('ana');
});

it('keeps the player when Lichess could not be disconnected', async () => {
  vi.mocked(fetchLichessConnection).mockResolvedValue({ username: 'Bob', pending: false });
  vi.mocked(disconnectLichess).mockRejectedValue(new Error('disk'));
  await expect(deletePlayerData(client(), 'ana')).rejects.toThrow('disk');
  expect(deletePlayer).not.toHaveBeenCalled();
});
