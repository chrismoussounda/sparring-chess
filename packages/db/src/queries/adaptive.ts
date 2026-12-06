import { eq } from 'drizzle-orm';
import type { Db } from '../client.js';
import { adaptiveLevels } from '../schema/adaptive.js';

export interface AdaptiveRow {
  rating: number;
  wins: number;
  losses: number;
  streak: number;
}

export interface AdaptiveRepo {
  get(playerId: string): Promise<AdaptiveRow | null>;
  /** Reads and writes under a row lock, so two games ending together both count. */
  update(
    playerId: string,
    change: (current: AdaptiveRow | null) => AdaptiveRow,
  ): Promise<{ previous: AdaptiveRow | null; level: AdaptiveRow }>;
}

const columns = {
  rating: adaptiveLevels.rating,
  wins: adaptiveLevels.wins,
  losses: adaptiveLevels.losses,
  streak: adaptiveLevels.streak,
};

export function adaptiveRepo(db: Db): AdaptiveRepo {
  return {
    async get(playerId) {
      const [row] = await db
        .select(columns)
        .from(adaptiveLevels)
        .where(eq(adaptiveLevels.playerId, playerId));
      return row ?? null;
    },
    update: (playerId, change) =>
      db.transaction(async (tx) => {
        const [previous] = await tx
          .select(columns)
          .from(adaptiveLevels)
          .where(eq(adaptiveLevels.playerId, playerId))
          .for('update');
        const next = change(previous ?? null);
        const level = {
          rating: next.rating,
          wins: next.wins,
          losses: next.losses,
          streak: next.streak,
        };
        await tx
          .insert(adaptiveLevels)
          .values({ playerId, ...level, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: adaptiveLevels.playerId,
            set: { ...level, updatedAt: new Date() },
          });
        return { previous: previous ?? null, level };
      }),
  };
}
