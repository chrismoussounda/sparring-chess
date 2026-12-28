import type { OnlineConnectionView } from '@sparring/shared';
import { QueryObserver, queryOptions, type QueryClient } from '@tanstack/react-query';
import { getDevice, setDevice } from '../players/device.js';
import { readStorage, writeStorage } from '../storage.js';
import { fetchOnlineConnection } from './api.js';
import { deviceAfterSync, parseFollowed } from './deviceAfterSync.js';

export type View = OnlineConnectionView | null;

export const KEY = ['onlineConnection'];
const POLL_MS = 2000;
const IDLE_POLL_MS = 30_000;
const FOLLOWED_KEY = 'sparring.onlineSync';

/** Whose players this window may change follows the connection, so everything is read again. */
export const refreshOthers = (client: QueryClient) =>
  void client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== KEY[0] });

function followPlayer(view: OnlineConnectionView) {
  const before = getDevice();
  const { device, merged, followed } = deviceAfterSync(
    before,
    view,
    parseFollowed(readStorage(FOLLOWED_KEY)),
  );
  if (device !== before) setDevice(device, { merged });
  writeStorage(FOLLOWED_KEY, JSON.stringify(followed));
}

async function readConnection(client: QueryClient): Promise<View> {
  const before = client.getQueryData<View>(KEY);
  const view = await fetchOnlineConnection();
  if (view) followPlayer(view);
  // New rows came down, or the window now acts for the account.
  if (before && view && before.sync.syncedAt !== view.sync.syncedAt) refreshOthers(client);
  return view;
}

export const onlineConnectionQuery = (client: QueryClient) =>
  queryOptions({
    queryKey: KEY,
    queryFn: () => readConnection(client),
    // The API is on this computer: it answers offline too.
    networkMode: 'always',
    // The sign-in finishes in the system browser: only asking again shows it here.
    refetchInterval: ({ state: { data } }) => {
      if (data?.pending || data?.sync.state === 'running') return POLL_MS;
      return data?.connected ? IDLE_POLL_MS : false;
    },
  });

/** In the desktop app a sync can change the player or its data on any page. */
export const followSyncs = (client: QueryClient) =>
  new QueryObserver(client, onlineConnectionQuery(client)).subscribe(() => {});
