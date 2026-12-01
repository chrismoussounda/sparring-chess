import { describe, expect, it } from 'vitest';
import { parseDevice } from './device.js';

describe('parseDevice', () => {
  it('reads a saved device and ignores anything else', () => {
    expect(parseDevice('{"username":"mchris105","token":"abc"}')).toEqual({
      username: 'mchris105',
      token: 'abc',
    });
    expect(parseDevice(null)).toBeNull();
    expect(parseDevice('{"username":"mchris105"}')).toBeNull();
    expect(parseDevice('not json')).toBeNull();
  });
});
