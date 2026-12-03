import { and, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { games as playerGames } from '../schema/games.js';
import { scoutedPlayers, scoutGames, scoutPositions } from '../schema/scout.js';

export type ScoutRow = typeof scoutedPlayers.$inferSelect;
export type ScoutGameRow = typeof scoutGames.$inferInsert;
export type ScoutPositionRow = Omit<typeof scoutPositions.$inferInsert, 'scoutId'>;
type Source = ScoutRow['source'];
type Depth = ScoutRow['depth'];
type ScoutAction = 'fetch' | 'analyse' | null;

export interface ScoutGameToAnalyse {
  externalId: string;
  pgn: string;
  color: 'white' | 'black';
  timeControl: string | null;
  rating: number | null;
  opponentRating: number | null;
}

export interface ScoutEvals {
  evals: number[];
  classes: string[] | null;
  accuracy: number | null;
  depth: number;
}

export interface ScoutStore {
  /**
   * Creates the scout or asks for a deeper one. `decide` sees the current row under a lock and
   * says what has to run; the depth only ever goes up.
   */
  request(
    source: Source,
    username: string,
    depth: Depth,
    decide: (current: ScoutRow | null) => ScoutAction,
  ): Promise<{ scout: ScoutRow; action: ScoutAction }>;
  scout(id: string): Promise<ScoutRow | null>;
  find(source: Source, username: string): Promise<ScoutRow | null>;
  setStatus(id: string, status: ScoutRow['status'], error?: string | null): Promise<void>;
  /** Replaces the scout's games and opening tree with a fresh fetch. */
  saveFetched(
    id: string,
    fetched: {
      displayName: string;
      ratings: Record<string, number>;
      games: Omit<ScoutGameRow, 'scoutId'>[];
      positions: ScoutPositionRow[];
    },
  ): Promise<void>;
  /** The next of the latest `latest` games without evaluations at `depth`; site evaluations count as enough. */
  nextToAnalyse(id: string, latest: number, depth: number): Promise<ScoutGameToAnalyse | null>;
  saveEvals(id: string, externalId: string, evals: ScoutEvals): Promise<void>;
  /** Stores the style and the prep report built from the games, and opens the scout to readers. */
  markReady(id: string, builtAt: Date, built: { style: unknown; report: unknown }): Promise<void>;
  /** Scouts a worker restart left half done. */
  unfinished(): Promise<Pick<ScoutRow, 'id' | 'status'>[]>;
  games(id: string): Promise<(typeof scoutGames.$inferSelect)[]>;
  /** The scouted player's moves from a position, most played first. */
  moves(id: string, color: 'white' | 'black', position: string): Promise<ScoutPositionRow[]>;
  /** A player's own results against the scouted player, from their imported games. */
  record(
    playerId: string,
    source: Source,
    username: string,
  ): Promise<{ wins: number; draws: number; losses: number }>;
}

const DEPTHS: Depth[] = ['quick', 'standard', 'deep'];
const deeper = (a: Depth, b: Depth) => (DEPTHS.indexOf(a) >= DEPTHS.indexOf(b) ? a : b);
const POSITION_BATCH = 1000;

export function scoutStore(db: Db): ScoutStore {
  return {
    request: (source, username, depth, decide) =>
      db.transaction(async (tx) => {
        const name = username.toLowerCase();
        const inserted = await tx
          .insert(scoutedPlayers)
          .values({ source, username: name, depth, status: 'queued' })
          .onConflictDoNothing()
          .returning({ id: scoutedPlayers.id });
        const [current] = await tx
          .select()
          .from(scoutedPlayers)
          .where(and(eq(scoutedPlayers.source, source), eq(scoutedPlayers.username, name)))
          .for('update');
        const action = decide(inserted.length > 0 ? null : current!);
        const [scout] = await tx
          .update(scoutedPlayers)
          .set({
            depth: deeper(current!.depth, depth),
            requestedAt: new Date(),
            ...(action === 'fetch' && { status: 'queued' as const, error: null }),
            ...(action === 'analyse' && { status: 'analysing' as const }),
          })
          .where(eq(scoutedPlayers.id, current!.id))
          .returning();
        return { scout: scout!, action };
      }),

    scout: async (id) => {
      const [row] = await db.select().from(scoutedPlayers).where(eq(scoutedPlayers.id, id));
      return row ?? null;
    },

    find: async (source, username) => {
      const [row] = await db
        .select()
        .from(scoutedPlayers)
        .where(
          and(
            eq(scoutedPlayers.source, source),
            eq(scoutedPlayers.username, username.toLowerCase()),
          ),
        );
      return row ?? null;
    },

    setStatus: async (id, status, error = null) => {
      await db.update(scoutedPlayers).set({ status, error }).where(eq(scoutedPlayers.id, id));
    },

    saveFetched: (id, fetched) =>
      db.transaction(async (tx) => {
        await tx.delete(scoutGames).where(eq(scoutGames.scoutId, id));
        await tx.delete(scoutPositions).where(eq(scoutPositions.scoutId, id));
        if (fetched.games.length > 0) {
          await tx.insert(scoutGames).values(fetched.games.map((g) => ({ ...g, scoutId: id })));
        }
        for (let i = 0; i < fetched.positions.length; i += POSITION_BATCH) {
          await tx
            .insert(scoutPositions)
            .values(
              fetched.positions.slice(i, i + POSITION_BATCH).map((p) => ({ ...p, scoutId: id })),
            );
        }
        await tx
          .update(scoutedPlayers)
          .set({
            displayName: fetched.displayName,
            ratings: fetched.ratings,
            games: fetched.games.length,
          })
          .where(eq(scoutedPlayers.id, id));
      }),

    async nextToAnalyse(id, latest, depth) {
      const recent = db
        .select({ externalId: scoutGames.externalId })
        .from(scoutGames)
        .where(eq(scoutGames.scoutId, id))
        .orderBy(desc(scoutGames.playedAt))
        .limit(latest);
      const [row] = await db
        .select({
          externalId: scoutGames.externalId,
          pgn: scoutGames.pgn,
          color: scoutGames.color,
          timeControl: scoutGames.timeControl,
          rating: scoutGames.rating,
          opponentRating: scoutGames.opponentRating,
        })
        .from(scoutGames)
        .where(
          and(
            eq(scoutGames.scoutId, id),
            sql`${scoutGames.externalId} in ${recent}`,
            or(
              isNull(scoutGames.evals),
              and(eq(scoutGames.evalSource, 'engine'), lt(scoutGames.evalDepth, depth)),
            ),
          ),
        )
        .orderBy(desc(scoutGames.playedAt))
        .limit(1);
      return row ?? null;
    },

    saveEvals: async (id, externalId, { evals, classes, accuracy, depth }) => {
      await db
        .update(scoutGames)
        .set({ evals, classes, accuracy, evalSource: 'engine', evalDepth: depth })
        .where(and(eq(scoutGames.scoutId, id), eq(scoutGames.externalId, externalId)));
    },

    markReady: async (id, builtAt, { style, report }) => {
      await db
        .update(scoutedPlayers)
        .set({ status: 'ready', error: null, builtAt, style, report })
        .where(eq(scoutedPlayers.id, id));
    },

    unfinished: () =>
      db
        .select({ id: scoutedPlayers.id, status: scoutedPlayers.status })
        .from(scoutedPlayers)
        .where(inArray(scoutedPlayers.status, ['queued', 'fetching', 'analysing'])),

    games: (id) =>
      db
        .select()
        .from(scoutGames)
        .where(eq(scoutGames.scoutId, id))
        .orderBy(desc(scoutGames.playedAt)),

    moves: (id, color, position) =>
      db
        .select({
          color: scoutPositions.color,
          position: scoutPositions.position,
          uci: scoutPositions.uci,
          san: scoutPositions.san,
          white: scoutPositions.white,
          draws: scoutPositions.draws,
          black: scoutPositions.black,
        })
        .from(scoutPositions)
        .where(
          and(
            eq(scoutPositions.scoutId, id),
            eq(scoutPositions.color, color),
            eq(scoutPositions.position, position),
          ),
        )
        .orderBy(
          desc(sql`${scoutPositions.white} + ${scoutPositions.draws} + ${scoutPositions.black}`),
        ),

    record: async (playerId, source, username) => {
      const g = playerGames;
      const won = sql`(${g.result} = '1-0' and ${g.myColor} = 'white') or (${g.result} = '0-1' and ${g.myColor} = 'black')`;
      const [row] = await db
        .select({
          wins: sql<number>`count(*) filter (where ${won})::int`,
          draws: sql<number>`count(*) filter (where ${g.result} = '1/2-1/2')::int`,
          losses: sql<number>`count(*) filter (where ${g.result} in ('1-0', '0-1') and not (${won}))::int`,
        })
        .from(g)
        .where(
          and(
            eq(g.playerId, playerId),
            eq(g.source, source),
            sql`lower(case when ${g.myColor} = 'white' then ${g.black} else ${g.white} end) = ${username.toLowerCase()}`,
          ),
        );
      return row ?? { wins: 0, draws: 0, losses: 0 };
    },
  };
}
