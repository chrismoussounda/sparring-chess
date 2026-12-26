import { useMutation, useQueryClient } from '@tanstack/react-query';
import { linkPlayer } from '../players/api.js';
import { setDevice, useDevice } from '../players/device.js';
import { usePlayer } from '../players/usePlayer.js';

/** Imports the games of a Lichess account already proven to be the user's, for this device's player. */
export function useLichessLink(lichess: string | null) {
  const client = useQueryClient();
  const device = useDevice();
  const player = usePlayer(lichess ? device?.username : null).data;
  const link = useMutation({
    mutationFn: (to: { handle: string; lichess: string }) =>
      linkPlayer(to.handle, 'lichess', to.lichess),
    onSuccess: async ({ player: into, merged }, { handle }) => {
      if (!merged) return client.setQueryData(['player', handle], into);
      setDevice({ username: into.handle, token: device?.token ?? null }, { merged: true });
      await client.invalidateQueries();
    },
  });
  const offered = !!lichess && !!player?.canEdit && !player.lichessUsername;
  return {
    player: offered ? player.handle : null,
    start: () => offered && link.mutate({ handle: player.handle, lichess }),
    busy: link.isPending,
    done: link.data ? (link.data.merged ? 'link.merged' : 'link.done') : null,
    error: link.error,
  };
}
