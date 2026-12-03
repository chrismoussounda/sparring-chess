import { buildMoveReport } from '@sparring/coach';
import type { OpeningPositionRow, PitfallRepo, PitfallRow } from '@sparring/db';
import {
  gamesIn,
  parseUci,
  PITFALL_MAX_PLY,
  PITFALL_MIN_DROP,
  PITFALL_MIN_GAMES,
  PITFALL_MIN_POSITION_GAMES,
  PITFALL_MIN_SHARE,
  pitfallStatus,
  ratingBucket,
  type ExplorerPosition,
  type MistakeStatus,
  type PitfallMove,
  type PitfallOption,
  type PitfallTarget,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import type { FastifyBaseLogger } from 'fastify';
import type { LineEngine } from '../coach/gameCoach.js';

/** Common moves checked with the engine per position; rarer ones are not "often" played. */
const CHECKED_MOVES = 5;

export type PitfallExplorer = (request: {
  fen: string;
  rating: number;
}) => Promise<ExplorerPosition>;

export interface PitfallFinderDeps {
  repo: PitfallRepo;
  explorer: PitfallExplorer | null;
  /** Engine lines for the scan; they should not hold up live games. */
  lines: LineEngine | null;
  log: FastifyBaseLogger;
}

/** What a revenge game needs to aim at a pitfall. */
export interface PitfallAim {
  target: PitfallTarget;
  /** The common wrong move, in UCI. */
  played: string;
  drop: number;
  /** The player's own moves to it from the standard start. */
  line: string[];
}

export interface PlayerPitfalls {
  options: PitfallOption[];
  counts: Record<MistakeStatus, number>;
  scanning: boolean;
  aims: Map<string, PitfallAim>;
}

/** What the routes need to list pitfalls and aim revenge games at them. */
export interface PitfallDeps {
  finder: Pick<PitfallFinder, 'forPlayer' | 'aimFor'>;
  record: PitfallRepo['recordEncounter'];
  /** The player's rating on the Lichess scale, whatever the time control, so ids stay stable. */
  rating: (playerId: string) => Promise<number | null>;
}

const STATUS_ORDER: Record<MistakeStatus, number> = { new: 0, repeated: 1, improving: 2, fixed: 3 };

/**
 * Finds the positions of the player's openings where many Lichess players at their rating go wrong.
 * Scans run in the background, one position at a time behind the explorer's queue, and are kept
 * per position and rating group, so a player's list fills in over a few minutes the first time.
 */
export class PitfallFinder {
  private readonly scans = new Map<string, Promise<void>>();

  constructor(private readonly deps: PitfallFinderDeps) {}

  get available() {
    return !!this.deps.explorer && !!this.deps.lines;
  }

  /**
   * The player's pitfalls at their Lichess rating; unless `scan` is false, starts a scan of what is
   * not known yet.
   */
  async forPlayer(
    playerId: string,
    lichessRating: number,
    { scan = true }: { scan?: boolean } = {},
  ): Promise<PlayerPitfalls> {
    const rating = ratingBucket(lichessRating);
    const positions = await this.deps.repo.openingPositions(playerId, {
      minGames: PITFALL_MIN_GAMES,
      maxPly: PITFALL_MAX_PLY,
    });
    const [rows, encounters] = await Promise.all([
      this.deps.repo.scanned(
        positions.map((p) => p.position),
        rating,
      ),
      this.deps.repo.encounters(playerId),
    ]);
    const missing = positions.filter((p) => !rows.some((r) => r.position === p.position));
    const wanted = scan && this.available && missing.length > 0;
    if (wanted) this.scan(playerId, rating, missing);
    const scanning = wanted || this.scans.has(`${playerId}|${rating}`);

    const options: PitfallOption[] = [];
    const aims = new Map<string, PitfallAim>();
    const counts = { new: 0, repeated: 0, improving: 0, fixed: 0 };
    for (const position of positions) {
      const row = rows.find((r) => r.position === position.position);
      const aim = row && aimAt(row, position);
      if (!aim) continue;
      const met = encounters.filter((e) => e.pitfallId === row.id);
      const status = pitfallStatus(met);
      counts[status] += 1;
      options.push({ ...aim.target, status, met: met.length });
      aims.set(row.id, aim);
    }
    options.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.share - a.share);
    return { options, counts, scanning, aims };
  }

  /**
   * A pitfall picked by id, whatever rating group it was scanned at: a link or a pick made before
   * the player's rating moved names a row their current list no longer holds.
   */
  async aimFor(playerId: string, pitfallId: string): Promise<PitfallAim | null> {
    const row = await this.deps.repo.pitfall(pitfallId);
    if (!row) return null;
    const positions = await this.deps.repo.openingPositions(playerId, {
      minGames: PITFALL_MIN_GAMES,
      maxPly: PITFALL_MAX_PLY,
    });
    const position = positions.find((p) => p.position === row.position);
    return (position && aimAt(row, position)) ?? null;
  }

  /** Waits for the scan running for this player, if any. */
  async settled(playerId: string, lichessRating: number) {
    await this.scans.get(`${playerId}|${ratingBucket(lichessRating)}`);
  }

  private scan(playerId: string, rating: number, positions: OpeningPositionRow[]) {
    const key = `${playerId}|${rating}`;
    if (this.scans.has(key)) return;
    const run = (async () => {
      for (const position of positions) await this.scanPosition(position.position, rating);
    })()
      .catch((error: unknown) => this.deps.log.warn({ err: error }, 'could not scan for pitfalls'))
      .finally(() => this.scans.delete(key));
    this.scans.set(key, run);
  }

  private async scanPosition(position: string, rating: number) {
    const { explorer, lines, repo } = this.deps;
    if (!explorer || !lines) return;
    const fen = `${position} 0 1`;
    const stats = await explorer({ fen, rating });
    const total = gamesIn(stats);
    if (total < PITFALL_MIN_POSITION_GAMES) {
      return repo.save({ position, rating, games: total, best: null, moves: [] });
    }
    const linesBefore = await lines.lines(fen, 1);
    const moves: PitfallMove[] = [];
    for (const move of stats.moves.slice(0, CHECKED_MOVES)) {
      const share = gamesIn(move) / total;
      if (share < PITFALL_MIN_SHARE) continue;
      const after = new Chess(fen);
      after.move(parseUci(move.uci));
      const report = buildMoveReport({
        fen,
        played: move.uci,
        linesBefore,
        linesAfter: after.isGameOver() ? [] : await lines.lines(after.fen(), 1),
      });
      const drop = report?.classification.drop ?? 0;
      if (!report || drop < PITFALL_MIN_DROP) continue;
      moves.push({
        uci: move.uci,
        san: move.san,
        share,
        drop,
        allowed: report.replyMotifs.map(String),
        missed: report.bestMotifs.map(String),
      });
    }
    await repo.save({
      position,
      rating,
      games: total,
      best: linesBefore[0]?.moves[0] ?? null,
      moves: moves.sort((a, b) => b.share - a.share),
    });
  }
}

/** The most common losing move the player has not played there themselves: that one is theirs. */
function aimAt(row: PitfallRow, position: OpeningPositionRow): PitfallAim | null {
  const move = (row.moves as PitfallMove[]).find((m) => !position.played.includes(m.uci));
  if (!move || !row.best) return null;
  const fen = `${position.position} 0 ${Math.ceil(position.ply / 2)}`;
  let best: string;
  try {
    best = new Chess(fen).move(parseUci(row.best)).san;
  } catch {
    return null;
  }
  return {
    target: {
      kind: 'pitfall',
      pitfallId: row.id,
      share: move.share,
      rating: row.rating,
      color: position.color,
      ply: position.ply,
      move: move.san,
      fen,
      best,
      allowed: move.allowed,
      missed: move.missed,
    },
    played: move.uci,
    drop: move.drop,
    line: position.line,
  };
}
