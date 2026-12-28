import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '../client.js';
import type { PLAYER_TABLES, PRIVATE_PLAYER_TABLES } from './export.js';

export type PlayerTableName =
  'games' | keyof typeof PLAYER_TABLES | (typeof PRIVATE_PLAYER_TABLES)[number];

interface Clash {
  keys: string[];
  newer: (alias: 'f' | 'i') => string;
  where?: (alias: 'f' | 'i') => string;
}

/** A trained card beats an untrained one made later, whose creation date says nothing of training. */
const trainedFirst = (trainedAt: string, createdAt: string) =>
  `(${trainedAt} is not null, coalesce(${trainedAt}, ${createdAt}))`;

const reviewed = (a: string) =>
  trainedFirst(`(${a}.card->>'lastReview')::timestamptz`, `${a}.created_at`);

/** Between two different choices, the last one made or trained is what the player wants now. */
const lastTouched = (a: string) =>
  `coalesce((${a}.card->>'lastReview')::timestamptz, ${a}.created_at)`;

// Typed over the export's tables so a new table without a rule does not compile.
export const MERGE_RULES: Record<PlayerTableName, Clash[]> = {
  games: [],
  mistakes: [],
  puzzle_attempts: [],
  bot_games: [],
  opportunities: [],
  pitfall_encounters: [],
  revenge_encounters: [],
  thinking_runs: [],
  guided_questions: [],
  coach_messages: [],
  placements: [],
  endgame_mistakes: [],
  game_positions: [],
  device_tokens: [],
  player_profiles: [{ keys: [], newer: (a) => `${a}.updated_at` }],
  // A placement seeds a rating with no games, which must not beat one earned over many puzzles.
  puzzle_ratings: [{ keys: [], newer: (a) => `(${a}.games, ${a}.updated_at)` }],
  play_ratings: [{ keys: [], newer: (a) => `(${a}.games, ${a}.updated_at)` }],
  adaptive_levels: [{ keys: [], newer: (a) => `${a}.updated_at` }],
  imports: [{ keys: ['source'], newer: (a) => `coalesce(${a}.last_sync_at, '-infinity')` }],
  lichess_puzzle_reviews: [{ keys: ['puzzle_id'], newer: reviewed }],
  endgame_lessons: [{ keys: ['lesson_id'], newer: reviewed }],
  camp_cards: [{ keys: ['color', 'fen'], newer: reviewed }],
  camps: [{ keys: ['plan'], newer: (a) => `${a}.updated_at` }],
  camp_programs: [
    {
      keys: ['program'],
      newer: (a) =>
        `(${a}.built, ${a}.decided + ${a}.played + ${a}.finished, ${a}.understood, ${a}.updated_at)`,
    },
  ],
  camp_moves: [
    { keys: ['program', 'position', 'uci'], newer: reviewed },
    { keys: ['program', 'position'], newer: lastTouched, where: (a) => `${a}.own` },
  ],
  lesson_positions: [{ keys: ['lesson_id', 'idx'], newer: reviewed }],
  // `into`'s row, already holding both players' scores (mergePlayers), is the one kept.
  lesson_progress: [{ keys: ['lesson_id'], newer: () => 'false' }],
  vision_scores: [{ keys: ['game'], newer: () => 'false' }],
  learn_syncs: [{ keys: ['sync_id'], newer: () => 'false' }],
  player_skills: [{ keys: ['skill'], newer: (a) => `${a}.level` }],
  // The first time either player earned it.
  badges: [{ keys: ['key'], newer: (a) => `-extract(epoch from ${a}.earned_at)` }],
  repertoire_moves: [
    { keys: ['color', 'position', 'uci'], newer: reviewed },
    { keys: ['color', 'position'], newer: lastTouched, where: (a) => `${a}.own` },
  ],
  opening_fixes: [
    {
      keys: ['color', 'position', 'habit_uci', 'fix_uci'],
      newer: reviewed,
      where: (a) => `${a}.dismissed_at is null`,
    },
    { keys: ['color', 'position'], newer: lastTouched },
  ],
  repertoire_removed: [{ keys: ['color', 'position', 'uci'], newer: (a) => `${a}.created_at` }],
  goals: [
    { keys: ['kind'], newer: (a) => `${a}.created_at`, where: (a) => `${a}.achieved_at is null` },
  ],
  training_days: [{ keys: ['day'], newer: (a) => `${a}.items` }],
  daily_plans: [{ keys: ['day'], newer: (a) => `${a}.created_at` }],
  verification_codes: [{ keys: ['account_id'], newer: (a) => `${a}.expires_at` }],
};

/** `fg` is `from`'s copy of a game both players imported, the one that goes. */
const duplicates = (from: string, into: string) => sql`
  select f.id as fg, i.id as ig from games f
  join games i on i.source = f.source and i.external_id = f.external_id
  where f.player_id = ${from} and i.player_id = ${into}`;

function clashing(table: string, clash: Clash, from: string, into: string): SQL {
  const on = clash.keys.map((k) => ` and f.${k} = i.${k}`).join('');
  const where = clash.where ? ` and ${clash.where('f')} and ${clash.where('i')}` : '';
  return sql`f.player_id = ${from} and i.player_id = ${into}${sql.raw(on + where)}`;
}

/** Moves what the player did on each `fg` to its `ig`, then deletes `fg`; `dup` lists the pairs. */
export async function mergeDuplicateGames(tx: Pick<Db, 'execute'>, dup: SQL): Promise<void> {
  const mistakeScore = (m: string, c: string) =>
    sql.raw(
      trainedFirst(
        `coalesce((${c}.card->>'lastReview')::timestamptz, ${m}.reviewed_at)`,
        `${m}.created_at`,
      ),
    );
  await tx.execute(sql`
    with dup as (${dup}),
    pairs as (
      select fm.id as f, im.id as i, ${mistakeScore('fm', 'fc')} > ${mistakeScore('im', 'ic')} as from_wins
      from mistakes fm
      join dup on fm.game_id = dup.fg
      join mistakes im on im.game_id = dup.ig and im.ply = fm.ply
      left join mistake_contexts fc on fc.mistake_id = fm.id
      left join mistake_contexts ic on ic.mistake_id = im.id
    ),
    outcome as (
      select case when from_wins then i else f end as loser,
             case when from_wins then f else i end as winner
      from pairs
    ),
    attempts as (
      update puzzle_attempts set puzzle_id = outcome.winner::text
      from outcome
      where puzzle_attempts.source = 'mistake' and puzzle_attempts.puzzle_id = outcome.loser::text
      returning 1
    ),
    revenge as (
      update revenge_encounters r set mistake_id = outcome.winner
      from outcome
      where r.mistake_id = outcome.loser
        and not exists (
          select 1 from revenge_encounters w
          where w.mistake_id = outcome.winner and w.session_id = r.session_id
        )
      returning 1
    )
    delete from mistakes where id in (select loser from outcome)`);
  await tx.execute(sql`
    with dup as (${dup})
    update mistakes set game_id = dup.ig from dup where mistakes.game_id = dup.fg`);
  await tx.execute(sql`
    with dup as (${dup}),
    pairs as (
      select fe.id as f, ie.id as i, ${sql.raw(reviewed('fe'))} > ${sql.raw(reviewed('ie'))} as from_wins
      from endgame_mistakes fe
      join dup on fe.game_id = dup.fg
      join endgame_mistakes ie on ie.game_id = dup.ig and ie.ply = fe.ply
    )
    delete from endgame_mistakes
    where id in (select case when from_wins then i else f end from pairs)`);
  await tx.execute(sql`
    with dup as (${dup})
    delete from coach_messages f using dup, coach_messages i
    where f.game_id = dup.fg and i.game_id = dup.ig and f.role = 'comment' and i.role = 'comment'
      and f.ply = i.ply and f.lang = i.lang and f.style = i.style`);
  for (const table of ['endgame_mistakes', 'coach_messages']) {
    await tx.execute(sql`
      with dup as (${dup})
      update ${sql.identifier(table)} t set game_id = dup.ig from dup where t.game_id = dup.fg`);
  }
  await tx.execute(sql`with dup as (${dup}) delete from games where id in (select fg from dup)`);
}

export async function mergePlayers(
  db: Pick<Db, 'transaction'>,
  from: string,
  into: string,
): Promise<void> {
  if (from === into) throw new Error('cannot merge a player into itself');
  await db.transaction(async (tx) => {
    await mergeDuplicateGames(tx, duplicates(from, into));

    await tx.execute(sql`
      update lesson_progress i set
        best = greatest(i.best, f.best),
        attempts = i.attempts + f.attempts,
        passed_at = least(i.passed_at, f.passed_at),
        updated_at = greatest(i.updated_at, f.updated_at)
      from lesson_progress f
      where f.player_id = ${from} and i.player_id = ${into} and f.lesson_id = i.lesson_id`);
    await tx.execute(sql`
      update vision_scores i set
        best = greatest(i.best, f.best),
        plays = i.plays + f.plays,
        last = case when f.updated_at > i.updated_at then f.last else i.last end,
        created_at = least(i.created_at, f.created_at),
        updated_at = greatest(i.updated_at, f.updated_at)
      from vision_scores f
      where f.player_id = ${from} and i.player_id = ${into} and f.game = i.game`);

    for (const [table, clashes] of Object.entries(MERGE_RULES)) {
      const t = sql.identifier(table);
      for (const clash of clashes) {
        const both = clashing(table, clash, from, into);
        const fromNewer = sql.raw(`${clash.newer('f')} > ${clash.newer('i')}`);
        await tx.execute(sql`delete from ${t} f using ${t} i where ${both} and not (${fromNewer})`);
        await tx.execute(sql`delete from ${t} i using ${t} f where ${both}`);
      }
      await tx.execute(sql`update ${t} set player_id = ${into} where player_id = ${from}`);
    }

    const [gone] = await tx.execute<{
      chesscom_username: string | null;
      lichess_username: string | null;
      account_id: string | null;
    }>(sql`
      delete from players where id = ${from}
      returning chesscom_username, lichess_username, account_id`);
    if (!gone) throw new Error(`unknown player ${from}`);
    await tx.execute(sql`
      update players set
        chesscom_username = coalesce(chesscom_username, ${gone.chesscom_username}),
        lichess_username = coalesce(lichess_username, ${gone.lichess_username}),
        account_id = coalesce(account_id, ${gone.account_id}::uuid)
      where id = ${into}`);
  });
}
