import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  connectRequest,
  dropConnect,
  heldConnect,
  holdConnect,
  parseConnectSearch,
} from './connectApp.js';

const request = { challenge: 'c'.repeat(43), state: 's'.repeat(43), port: 50123, name: 'Laptop' };

describe('parseConnectSearch', () => {
  it('reads a complete link', () => {
    expect(parseConnectSearch({ ...request, port: '50123', other: 1 })).toEqual(request);
  });

  it('keeps a computer name the router read as a number', () => {
    expect(parseConnectSearch({ ...request, name: 1984 })).toMatchObject({ name: '1984' });
  });

  it.each(['challenge', 'state', 'port', 'name'])('is empty without %s', (part) => {
    expect(parseConnectSearch({ ...request, [part]: undefined })).toEqual({});
  });
});

describe('connectRequest', () => {
  it('reads a complete link', () => {
    expect(connectRequest({ ...request, other: 1 })).toEqual(request);
  });

  it('is nothing when only a part of the link is there', () => {
    expect(connectRequest({ challenge: 'x' })).toBeNull();
  });
});

describe('the link kept during a sign-in', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('comes back until it is dropped', () => {
    expect(heldConnect()).toBeNull();
    holdConnect(request);
    expect(heldConnect()).toEqual(request);
    dropConnect();
    expect(heldConnect()).toBeNull();
  });

  it('is nothing when the storage is refused', () => {
    vi.stubGlobal('sessionStorage', undefined);
    holdConnect(request);
    expect(heldConnect()).toBeNull();
  });
});
