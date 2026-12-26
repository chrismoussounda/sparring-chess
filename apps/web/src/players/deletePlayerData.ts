import type { QueryClient } from '@tanstack/react-query';
import { disconnectLichess } from '../account/api.js';
import { lichessConnectionQuery } from '../account/lichessConnectionQuery.js';
import { deletePlayer } from './api.js';

/**
 * Deletes the player and, in the desktop app, the Lichess token kept on this computer. The token
 * goes first: a failure then leaves the player, so the button can be pressed again.
 */
export async function deletePlayerData(client: QueryClient, username: string) {
  const lichess = await client.fetchQuery(lichessConnectionQuery(client));
  if (lichess?.username || lichess?.pending) await disconnectLichess();
  await deletePlayer(username);
}
