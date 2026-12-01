// Renames stored games from their moves (chess.com's URL slug lost the punctuation),
// then rebuilds the profiles whose opening weaknesses are keyed by those names.
import { createDb, gamesToName, mistakeStore, setOpening } from '@sparring/db';
import { renamedOpenings } from './jobs/openings.js';
import { rebuildProfile } from './jobs/profile.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const { db, close } = createDb(url, { max: 2 });
try {
  const renamed = renamedOpenings(await gamesToName(db));
  for (const row of renamed) await setOpening(db, row.id, row.openingEco, row.openingName);
  const players = [...new Set(renamed.map((row) => row.playerId))];
  for (const playerId of players) await rebuildProfile(mistakeStore(db), playerId);
  console.log(`Renamed ${renamed.length} games, rebuilt ${players.length} profiles`);
} finally {
  await close();
}
