import { sql } from 'drizzle-orm';
import type { Db } from '../client.js';

export type ReviewSource = 'lesson' | 'mistake' | 'chance' | 'lichess' | 'endgame' | 'opening';

export interface ReviewDueRow {
  source: ReviewSource;
  /**
   * `lessonId:idx` for a lesson position, `lesson:lessonId` for an endgame lesson,
   * `color:position:uci` for a repertoire move, else the row's own id.
   */
  id: string;
  /** Null when the position comes from lesson content, not the database. */
  fen: string | null;
  dueAt: Date;
}

export interface ReviewRepo {
  /** Every source's due cards, the longest overdue first. */
  due(playerId: string, now: Date, limit: number): Promise<ReviewDueRow[]>;
  count(playerId: string, now: Date): Promise<number>;
}

/**
 * A lesson's positions and a repertoire colour's moves are trained together in their own trainer,
 * so each gives one card: its longest overdue position.
 */
const dueCards = (playerId: string, now: Date) => {
  const at = sql`${now.toISOString()}::timestamptz`;
  return sql`
    (select distinct on (lesson_id)
        'lesson' as source, lesson_id || ':' || idx as id, null::text as fen, next_due_at as due_at
      from lesson_positions where player_id = ${playerId} and next_due_at <= ${at}
      order by lesson_id, next_due_at, idx)
    union all
    select 'mistake', m.id::text, m.fen, c.next_due_at
      from mistakes m join mistake_contexts c on c.mistake_id = m.id
      where m.player_id = ${playerId} and c.next_due_at <= ${at}
        and coalesce((m.puzzle->>'skip')::boolean, false) = false
    union all
    select 'chance', id::text, fen, next_due_at
      from opportunities
      where player_id = ${playerId} and taken = false and puzzle is not null and next_due_at <= ${at}
    union all
    select 'lichess', r.puzzle_id, p.fen, r.next_due_at
      from lichess_puzzle_reviews r join lichess_puzzles p on p.id = r.puzzle_id
      where r.player_id = ${playerId} and r.next_due_at <= ${at}
    union all
    select 'endgame', 'lesson:' || lesson_id, null, next_due_at
      from endgame_lessons where player_id = ${playerId} and next_due_at <= ${at}
    union all
    select 'endgame', id::text, fen, next_due_at
      from endgame_mistakes where player_id = ${playerId} and next_due_at <= ${at}
    union all
    (select distinct on (color)
        'opening', color || ':' || position || ':' || uci, position, (card->>'due')::timestamptz
      from repertoire_moves
      where player_id = ${playerId} and own and card is not null and (card->>'due')::timestamptz <= ${at}
      order by color, (card->>'due')::timestamptz, position, uci)`;
};

export function reviewRepo(db: Db): ReviewRepo {
  return {
    async due(playerId, now, limit) {
      const rows = await db.execute<{
        source: ReviewSource;
        id: string;
        fen: string | null;
        due_at: string | Date;
      }>(
        sql`select * from (${dueCards(playerId, now)}) cards order by due_at, source, id limit ${limit}`,
      );
      return rows.map((row) => ({
        source: row.source,
        id: row.id,
        fen: row.fen,
        dueAt: new Date(row.due_at),
      }));
    },
    async count(playerId, now) {
      const [row] = await db.execute<{ count: number }>(
        sql`select count(*)::int as count from (${dueCards(playerId, now)}) cards`,
      );
      return row?.count ?? 0;
    },
  };
}
