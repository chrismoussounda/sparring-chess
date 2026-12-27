import type { AccountView } from '@sparring/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { getDevice, setDevice } from '../players/device.js';
import { getPrefs, setPrefs } from '../prefs.js';
import { deviceAfterSignOut, deviceForAccount } from './account.js';
import { fetchAccount } from './api.js';
import { forgetCode } from './chesscomCode.js';

export const ACCOUNT_KEY = ['account'] as const;

function adopt(account: AccountView | null) {
  if (!account) forgetCode();
  // The next person on this browser has not agreed to send the coach's text to Google.
  if (!account?.naturalVoice && getPrefs().voiceNatural) setPrefs({ voiceNatural: '' });
  const device = getDevice();
  const next = deviceForAccount(account, device);
  if (next !== device) setDevice(next);
}

/** The signed-in account (null signed out); a browser with no player takes the account's. */
export function useAccount() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ACCOUNT_KEY, queryFn: fetchAccount, staleTime: 60_000 });

  useEffect(() => {
    if (query.data !== undefined) adopt(query.data);
  }, [query.data]);

  const signedIn = useCallback(
    (account: AccountView) => {
      client.setQueryData(ACCOUNT_KEY, account);
      adopt(account);
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== ACCOUNT_KEY[0] });
    },
    [client],
  );

  // A deleted account hands its players back to their device tokens; a signed-out one keeps them.
  const signedOut = useCallback(
    (deleted = false) => {
      const players = deleted ? [] : client.getQueryData<AccountView | null>(ACCOUNT_KEY)?.players;
      client.setQueryData(ACCOUNT_KEY, null);
      const device = getDevice();
      if (deviceAfterSignOut(device, players) !== device) setDevice(null);
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== ACCOUNT_KEY[0] });
    },
    [client],
  );

  const refresh = useCallback(() => client.invalidateQueries({ queryKey: ACCOUNT_KEY }), [client]);

  return {
    account: query.data,
    loading: query.isPending,
    failed: query.isError,
    signedIn,
    signedOut,
    refresh,
  };
}
