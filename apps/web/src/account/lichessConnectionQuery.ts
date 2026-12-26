import type { LichessConnectionView } from '@sparring/shared';
import { QueryObserver, type Query, type QueryClient } from '@tanstack/react-query';
import { fetchLichessConnection } from './api.js';

type View = LichessConnectionView | null;

const KEY = ['lichessConnection'];
const POLL_MS = 2000;
const EXPLORER_KEYS = [['coverage'], ['game-book'], ['fix-lines']];

/** Answers read while no account was connected miss what the explorer now gives. */
async function readConnection(client: QueryClient): Promise<View> {
  const before = client.getQueryData<View>(KEY);
  const view = await fetchLichessConnection();
  if (before && view?.username && view.username !== before.username) {
    for (const queryKey of EXPLORER_KEYS) void client.resetQueries({ queryKey });
  }
  return view;
}

export const lichessConnectionQuery = (client: QueryClient) => ({
  queryKey: KEY,
  queryFn: () => readConnection(client),
  // The API is on this computer: it answers offline too.
  networkMode: 'always' as const,
  // The sign-in finishes in the system browser: only asking again shows it here.
  refetchInterval: (query: Query<View>) => (query.state.data?.pending ? POLL_MS : false),
});

/** Follows a sign-in just started until it ends, even once the player left the account page. */
export function watchSignIn(client: QueryClient) {
  client.setQueryData<LichessConnectionView>(KEY, { username: null, pending: true });
  const stop = new QueryObserver<View, Error, View, View>(
    client,
    lichessConnectionQuery(client),
  ).subscribe(({ data }) => {
    if (!data?.pending) stop();
  });
}
