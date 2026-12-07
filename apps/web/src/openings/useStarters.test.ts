import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadStarter } from './api.js';
import { beginnerStarters, loadBeginnerStarters } from './useStarters.js';

vi.mock('./api.js', () => ({ loadStarter: vi.fn() }));

afterEach(() => vi.clearAllMocks());

describe('beginner starters', () => {
  it('gives one White opening and two Black answers', () => {
    expect(beginnerStarters('white').map((s) => s.id)).toEqual(['italian']);
    expect(beginnerStarters('black').map((s) => s.id)).toEqual([
      'open-game',
      'queens-gambit-declined',
    ]);
  });

  it('loads every starter at the first depth', async () => {
    vi.mocked(loadStarter).mockResolvedValue({ added: 1, conflicts: 0 });
    await loadBeginnerStarters();
    expect(vi.mocked(loadStarter).mock.calls).toEqual([
      ['white', 'italian', 4],
      ['black', 'open-game', 4],
      ['black', 'queens-gambit-declined', 4],
    ]);
  });

  it('stops at the first failure', async () => {
    vi.mocked(loadStarter).mockRejectedValueOnce(new Error('offline'));
    await expect(loadBeginnerStarters()).rejects.toThrow('offline');
    expect(loadStarter).toHaveBeenCalledTimes(1);
  });
});
