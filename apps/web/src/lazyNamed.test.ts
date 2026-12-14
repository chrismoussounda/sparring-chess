import { describe, expect, it, vi } from 'vitest';
import { loadNamed } from './lazyNamed.js';

const Sheet = () => null;

function reloaderOf(reloaded: boolean) {
  return { reloaded: () => reloaded, mark: vi.fn(), reload: vi.fn() };
}

const pending = async (promise: Promise<unknown>) =>
  Promise.race([promise.then(() => 'settled'), new Promise((r) => setTimeout(() => r('pending')))]);

describe('loadNamed', () => {
  it('gives the named export and clears the reload mark', async () => {
    const reloader = reloaderOf(true);
    await expect(loadNamed(async () => ({ Sheet }), 'Sheet', reloader)).resolves.toEqual({
      default: Sheet,
    });
    expect(reloader.mark).toHaveBeenCalledWith(false);
    expect(reloader.reload).not.toHaveBeenCalled();
  });

  it('reloads once when the chunk fails to load', async () => {
    const reloader = reloaderOf(false);
    const load = loadNamed(
      () => Promise.reject(new TypeError('Failed to fetch')),
      'Sheet',
      reloader,
    );
    expect(await pending(load)).toBe('pending');
    expect(reloader.mark).toHaveBeenCalledWith(true);
    expect(reloader.reload).toHaveBeenCalledOnce();
  });

  it('reloads when the chunk lacks the export', async () => {
    const reloader = reloaderOf(false);
    const load = loadNamed(async () => ({}) as { Sheet: typeof Sheet }, 'Sheet', reloader);
    expect(await pending(load)).toBe('pending');
    expect(reloader.reload).toHaveBeenCalledOnce();
  });

  it('fails after a reload already happened', async () => {
    const reloader = reloaderOf(true);
    await expect(
      loadNamed(() => Promise.reject(new TypeError('Failed to fetch')), 'Sheet', reloader),
    ).rejects.toThrow('Failed to fetch');
    expect(reloader.reload).not.toHaveBeenCalled();
  });
});
