import type { AccountView, AppConnectRequest } from '@sparring/shared';

/** The link the desktop app opens here; empty when a part of it is missing. */
export type ConnectSearch = AppConnectRequest | Record<string, never>;

/** Only the shape: the server checks the values. */
export function parseConnectSearch(search: Record<string, unknown>): ConnectSearch {
  const { challenge, state, name } = search;
  const port = Number(search.port);
  if (typeof challenge !== 'string' || typeof state !== 'string' || !port) return {};
  // The router reads a computer named "1984" as a number.
  if (typeof name !== 'string' && typeof name !== 'number') return {};
  return { challenge, state, port, name: String(name) };
}

export function connectRequest(search: Record<string, unknown>): AppConnectRequest | null {
  const parsed = parseConnectSearch(search);
  return 'challenge' in parsed ? (parsed as AppConnectRequest) : null;
}

const KEY = 'sparring.connectApp';

/** Kept for this tab: a Google or Lichess sign-in comes back to the account page. */
export function holdConnect(request: AppConnectRequest) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(request));
  } catch {
    // Without storage the player opens the link again from the app.
  }
}

export function heldConnect(): AppConnectRequest | null {
  try {
    return connectRequest(
      JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, unknown>,
    );
  } catch {
    return null;
  }
}

export function dropConnect() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

export const accountName = (account: AccountView): string =>
  account.email ?? account.lichess ?? account.players[0] ?? '';
