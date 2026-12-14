import { afterEach, describe, expect, it, vi } from 'vitest';
import { onReturn } from './onReturn.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('onReturn', () => {
  it('runs when the device is back online and when the app is shown again, not when hidden', () => {
    const page = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', page);
    const run = vi.fn();
    onReturn(run);

    page.dispatchEvent(new Event('visibilitychange'));
    expect(run).not.toHaveBeenCalled();
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    win.dispatchEvent(new Event('online'));
    expect(run).toHaveBeenCalledTimes(2);
  });
});
