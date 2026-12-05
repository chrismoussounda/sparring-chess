import { describe, expect, it } from 'vitest';
import { hashToken } from '../players/repo.js';
import { editorOf, PLAYER_HEADER } from './editor.js';
import type { SessionAccount } from './sessions.js';

const tokens = {
  // tok-a is p1's device; p2 is owned by an account, so its device token no longer edits.
  tokenOwner: async (hash: string) => (hash === hashToken('tok-a') ? 'p1' : null),
};

function account(owned: { id: string; chesscomUsername: string }[]): SessionAccount {
  return {
    id: 'acc',
    owns: async (playerId) => owned.some((p) => p.id === playerId),
    players: async () => owned,
  };
}

const request = (headers: Record<string, string> = {}, signedIn: SessionAccount | null = null) => ({
  headers,
  account: signedIn,
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('editorOf', () => {
  it('lets a device token edit its own player and nothing else', async () => {
    expect(await editorOf(tokens, request(bearer('tok-a')), 'p1')).toBe('p1');
    expect(await editorOf(tokens, request(bearer('tok-a')), 'p2')).toBeNull();
    expect(await editorOf(tokens, request(bearer('other')), 'p1')).toBeNull();
    expect(await editorOf(tokens, request(), 'p1')).toBeNull();
    expect(await editorOf(tokens, request(bearer('tok-a')))).toBe('p1');
    expect(await editorOf(tokens, request())).toBeNull();
  });

  it('lets the account edit the players it owns', async () => {
    const owner = account([{ id: 'p2', chesscomUsername: 'bob' }]);
    expect(await editorOf(tokens, request({}, owner), 'p2')).toBe('p2');
    expect(await editorOf(tokens, request({}, owner), 'p1')).toBeNull();
    expect(await editorOf(tokens, request(bearer('tok-a'), owner), 'p1')).toBe('p1');
  });

  it("acts for the token's player first, else the account's only player", async () => {
    const one = account([{ id: 'p2', chesscomUsername: 'bob' }]);
    expect(await editorOf(tokens, request({}, one))).toBe('p2');
    expect(await editorOf(tokens, request(bearer('tok-a'), one))).toBe('p1');
    const two = account([
      { id: 'p2', chesscomUsername: 'bob' },
      { id: 'p3', chesscomUsername: 'carl' },
    ]);
    expect(await editorOf(tokens, request({}, two))).toBeNull();
  });

  it('acts for the player the header names, when the account owns it', async () => {
    const two = account([
      { id: 'p2', chesscomUsername: 'bob' },
      { id: 'p3', chesscomUsername: 'carl' },
    ]);
    expect(await editorOf(tokens, request({ [PLAYER_HEADER]: 'Carl' }, two))).toBe('p3');
    expect(
      await editorOf(tokens, request({ ...bearer('tok-a'), [PLAYER_HEADER]: 'bob' }, two)),
    ).toBe('p2');
    expect(await editorOf(tokens, request({ [PLAYER_HEADER]: 'dave' }, two))).toBeNull();
    expect(await editorOf(tokens, request({ ...bearer('tok-a'), [PLAYER_HEADER]: 'bob' }))).toBe(
      'p1',
    );
  });

  it("keeps a guest's own player when they sign in before claiming it", async () => {
    const none = account([]);
    expect(
      await editorOf(tokens, request({ ...bearer('tok-a'), [PLAYER_HEADER]: 'alice' }, none)),
    ).toBe('p1');
    expect(await editorOf(tokens, request({ [PLAYER_HEADER]: 'alice' }, none))).toBeNull();
  });

  it('reads the token the play socket passes instead of the header', async () => {
    expect(await editorOf(tokens, request(), undefined, 'tok-a')).toBe('p1');
    expect(await editorOf(tokens, request(bearer('tok-a')), undefined, null)).toBeNull();
  });
});
