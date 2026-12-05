import { describe, expect, it } from 'vitest';
import { authHeaders, parseDevice } from './device.js';

describe('parseDevice', () => {
  it('reads a saved device and ignores anything else', () => {
    expect(parseDevice('{"username":"mchris105","token":"abc"}')).toEqual({
      username: 'mchris105',
      token: 'abc',
    });
    expect(parseDevice('{"username":"mchris105","token":null}')).toEqual({
      username: 'mchris105',
      token: null,
    });
    expect(parseDevice(null)).toBeNull();
    expect(parseDevice('{"username":"mchris105"}')).toBeNull();
    expect(parseDevice('not json')).toBeNull();
  });
});

describe('authHeaders', () => {
  it('always names the player and sends the token only when the device has one', () => {
    expect(authHeaders(null)).toEqual({});
    expect(authHeaders({ username: 'mchris105', token: 'abc' })).toEqual({
      'x-sparring-player': 'mchris105',
      authorization: 'Bearer abc',
    });
    expect(authHeaders({ username: 'mchris105', token: null })).toEqual({
      'x-sparring-player': 'mchris105',
    });
  });
});
