import { sql } from 'drizzle-orm';
import type { Db } from '../client.js';

export type ReviewSource =
  'lesson' | 'mistake' | 'chance' | 'lichess' | 'endgame' | 'opening' | 'camp';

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

/** The lesson positions (`lessonId:idx`) and endgame lessons the content still has. */
export interface ReviewContent {
  lessonPositions: readonly string[];
  endgameLessons: readonly string[];
  /**
   * Each repertoire colour's longest overdue drilled move. The drill swaps habits for their fixes
   * and drops what followed, which the stored moves alone cannot tell, so the caller works it out.
   */
  openings: readonly { color: string; position: string; uci: string; due: Date }[];
}

export interface ReviewRepo {
  /** Every source's due cards, the longest overdue first. */
  due(playerId: string, now: Date, limit: number, content: ReviewContent): Promise<ReviewDueRow[]>;
  count(playerId: string, now: Date, content: ReviewContent): Promise<number>;
}

/**
 * A lesson's positions and a repertoire colour's moves are trained together in their own trainer,
 * so each gives one card: its longest overdue position. Cards whose content was removed or
 * renumbered can never be reviewed, so they are left out rather than stay due for ever.
 */
const dueCards = (playerId: string, now: Date, content: ReviewContent) => {
  const at = sql`${now.toISOString()}::timestamptz`;
  const known = (ids: readonly string[]) =>
    sql`(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`;
  return sql`
    (select distinct on (lesson_id)
        'lesson' as source, lesson_id || ':' || idx as id, null::text as fen, next_due_at as due_at
      from lesson_positions where player_id = ${playerId} and next_due_at <= ${at}
        and lesson_id || ':' || idx in ${known(content.lessonPositions)}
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
        and lesson_id in ${known(content.endgameLessons)}
    union all
    select 'endgame', id::text, fen, next_due_at
      from endgame_mistakes where player_id = ${playerId} and next_due_at <= ${at}
    union all
    select 'camp', id::text, fen, next_due_at
      from camp_cards where player_id = ${playerId} and next_due_at <= ${at}
    union all
    select 'opening', (o->>'color') || ':' || (o->>'position') || ':' || (o->>'uci'), o->>'position',
        (o->>'due')::timestamptz
      from jsonb_array_elements(${JSON.stringify(content.openings)}::jsonb) o
      where (o->>'due')::timestamptz <= ${at}`;
};

export function reviewRepo(db: Db): ReviewRepo {
  return {
    async due(playerId, now, limit, content) {
      const rows = await db.execute<{
        source: ReviewSource;
        id: string;
        fen: string | null;
        due_at: string | Date;
      }>(
        sql`select * from (${dueCards(playerId, now, content)}) cards order by due_at, source, id limit ${limit}`,
      );
      return rows.map((row) => ({
        source: row.source,
        id: row.id,
        fen: row.fen,
        dueAt: new Date(row.due_at),
      }));
    },
    async count(playerId, now, content) {
      const [row] = await db.execute<{ count: number }>(
        sql`select count(*)::int as count from (${dueCards(playerId, now, content)}) cards`,
      );
      return row?.count ?? 0;
    },
  };
}
