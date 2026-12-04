import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeContext {
  static made: FakeContext[] = [];
  state: AudioContextState = 'suspended';
  currentTime = 0;
  destination = {};
  resume = vi.fn(() => {
    if (this.wakes) this.state = 'running';
    return Promise.resolve();
  });
  constructor(public wakes = false) {
    FakeContext.made.push(this);
  }
  createOscillator() {
    const node = { frequency: { value: 0 }, connect: () => node, start() {}, stop() {} };
    return node;
  }
  createGain() {
    const node = {
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: () => node,
    };
    return node;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  FakeContext.made = [];
});

describe('playTone', () => {
  it('wakes a context created outside a tap on the next tap', async () => {
    const page = new EventTarget();
    vi.stubGlobal('window', page);
    vi.stubGlobal('AudioContext', FakeContext);
    const { playTone } = await import('./tones.js');
    playTone('listen');
    playTone('heard');
    const [context] = FakeContext.made;
    expect(FakeContext.made).toHaveLength(1);
    expect(context!.resume).toHaveBeenCalledTimes(2);
    context!.wakes = true;
    page.dispatchEvent(new Event('pointerdown'));
    expect(context!.resume).toHaveBeenCalledTimes(3);
    expect(context!.state).toBe('running');
    playTone('missed');
    expect(context!.resume).toHaveBeenCalledTimes(3);
  });
});
