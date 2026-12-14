import { describe, expect, it, vi } from 'vitest';
import { loadNamed } from './lazyNamed.js';

const Sheet = () => null;
const failed = () => Promise.reject(new TypeError('Failed to fetch'));

function reloaderOf({ reloaded = false, stored = true, online = true } = {}) {
  return {
    reloaded: vi.fn(() => reloaded),
    mark: vi.fn(() => stored),
    online: () => online,
    reload: vi.fn(),
  };
}

const pending = async (promise: Promise<unknown>) =>
  Promise.race([promise.then(() => 'settled'), new Promise((r) => setTimeout(() => r('pending')))]);

describe('loadNamed', () => {
  it('gives the named export and clears its reload mark', async () => {
    const reloader = reloaderOf({ reloaded: true });
    await expect(loadNamed(async () => ({ Sheet }), 'Sheet', reloader)).resolves.toEqual({
      default: Sheet,
    });
    expect(reloader.mark).toHaveBeenCalledWith('Sheet', false);
    expect(reloader.reload).not.toHaveBeenCalled();
  });

  it('reloads once when the chunk fails to load', async () => {
    const reloader = reloaderOf();
    expect(await pending(loadNamed(failed, 'Sheet', reloader))).toBe('pending');
    expect(reloader.reloaded).toHaveBeenCalledWith('Sheet');
    expect(reloader.mark).toHaveBeenCalledWith('Sheet', true);
    expect(reloader.reload).toHaveBeenCalledOnce();
  });

  it('reloads when the chunk lacks the export', async () => {
    const reloader = reloaderOf();
    const load = loadNamed(async () => ({}) as { Sheet: typeof Sheet }, 'Sheet', reloader);
    expect(await pending(load)).toBe('pending');
    expect(reloader.reload).toHaveBeenCalledOnce();
  });

  it.each([
    ['a reload already happened', { reloaded: true }],
    ['the mark cannot be stored', { stored: false }],
    ['the device is offline', { online: false }],
  ])('fails without a reload when %s', async (_, state) => {
    const reloader = reloaderOf(state);
    await expect(loadNamed(failed, 'Sheet', reloader)).rejects.toThrow('Failed to fetch');
    expect(reloader.reload).not.toHaveBeenCalled();
  });
});
