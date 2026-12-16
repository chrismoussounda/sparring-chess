import { Chess } from 'chess.js';
import { buildPuzzle, chanceChoice, type OpportunityChoice } from '@sparring/coach';
import type { CoachSupport } from '@sparring/tactics';
import {
  gameRow,
  type GameRepo,
  type GuideRepo,
  type OpportunityRepo,
  type PlayerRatingRow,
  type PlayerRepo,
  type RevengeRepo,
  type RevengeTargetRow,
  type ScoutRow,
  type ScoutStore,
  type SkillRepo,
  type TrainingRepo,
} from '@sparring/db';
import {
  appGameRecord,
  automaticPitfall,
  clientMessageSchema,
  coachSupportAfter,
  gameMilestones,
  GUIDE_MASTERED_AFTER,
  MIN_STORED_PLIES,
  pickPitfall,
  parsePgn,
  parseTimeControl,
  pickRevengeTarget,
  playerResult,
  replayGoal,
  scheduleRevenge,
  type SrsCard,
  parseUci,
  timeClassOfControl,
  scoutRating,
  type gameStartSchema,
  type ImitateStart,
  type ScoutStyle,
  type RevengeStart,
  type PlayerProfile,
  type MistakeTarget,
  type ServerMessage,
  type TimeControl,
} from '@sparring/shared';
import type { z } from 'zod';
import type { FastifyBaseLogger, FastifyPluginAsync, FastifyRequest } from 'fastify';
import { lichessRating } from '../players/rating.js';
import { currentLevel, recordResult, type AdaptiveDeps } from '../adaptive/level.js';
import { recordPlayedGame, type EstimateRepo } from '../skills/estimate.js';
import { editorOf, PLAYER_HEADER } from '../auth/editor.js';
import { coachSubject } from '../coach/subject.js';
import type { LineEngine } from '../coach/gameCoach.js';
import { coachFor, type OwnCoach } from '../auth/coachKey.js';
import type { PitfallAim, PitfallDeps } from '../revenge/pitfalls.js';
import type { PlayEngine } from './engine.js';
import {
  PlaySession,
  type ChanceLog,
  type EndedGame,
  type ImitateGoal,
  type RevengeGoal,
  type SessionCoachDeps,
  type SessionGuide,
} from './session.js';
import type { SessionOwner, SessionStore } from './store.js';

export interface PlayRoutesOptions {
  engine: PlayEngine | null;
  store: SessionStore;
  coach: Omit<SessionCoachDeps, 'subject'> | null;
  /** Keeps the chances of players who send their device token. */
  chances?: {
    players: PlayerRepo;
    repo: PlayRepo;
    profile: (playerId: string) => Promise<PlayerProfile | null>;
    rating?: (playerId: string, timeClass: string | null) => Promise<PlayerRatingRow | null>;
    /** Builds the puzzles of missed chances; without it they are only counted. */
    lines?: LineEngine | null;
  } | null;
  /** Past mistakes for revenge games; reached with the same device token. */
  revenge?: Pick<RevengeRepo, 'candidates' | 'target' | 'recordEncounter'> | null;
  /** Common mistakes at the player's level, met in revenge games like their own. */
  pitfalls?: PitfallDeps | null;
  scouts?: Pick<ScoutStore, 'scout' | 'moves'> | null;
  /** Finished games of known players count toward their daily plan. */
  training?: Pick<TrainingRepo, 'recordBotGame'> | null;
  /** The beginner coach's support, eased after each game by the warnings it gave. */
  support?: {
    players: Pick<PlayerRepo, 'findById' | 'setCoachSupport' | 'setLevelUp'>;
    warnings: Pick<TrainingRepo, 'recentWarnings'>;
    /** The answers to guided questions; kinds the player has down are not asked again. */
    guide?: Pick<GuideRepo, 'record' | 'mastered'> | null;
  } | null;
  ownCoach?: OwnCoach | null;
  adaptive?: AdaptiveDeps | null;
  badges?: Pick<SkillRepo, 'addBadges'> | null;
  estimate?: EstimateRepo | null;
  games?: {
    players: Pick<PlayerRepo, 'findById'>;
    repo: Pick<GameRepo, 'insertGames' | 'appGame' | 'saveReasons'>;
    analyse(playerId: string): Promise<void>;
  } | null;
}

type RevengeAim = { kind: 'mistake'; row: RevengeTargetRow } | { kind: 'pitfall'; aim: PitfallAim };

/** Mistakes read to draw an automatic revenge target from. */
const REVENGE_CANDIDATES = 20;

/** The past game up to the mistake, with the time each side had left there. */
export function jumpStart(row: RevengeTargetRow) {
  const past = parsePgn(row.pgn);
  if (!past) return null;
  const moves = past.moves.slice(0, row.ply - 1);
  const timeControl = parseTimeControl(row.timeControl);
  const firstMover = new Chess(past.startFen).turn() === 'w' ? 'white' : 'black';
  const clockOf = (side: 'white' | 'black') => {
    const first = side === firstMover ? 0 : 1;
    let last: number | null = null;
    for (let i = first; i < moves.length; i += 2) last = past.clocksMs[i] ?? null;
    return last ?? timeControl!.initialMs;
  };
  return {
    startFen: past.startFen,
    moves,
    timeControl,
    clocks: timeControl && { white: clockOf('white'), black: clockOf('black') },
  };
}

export function revengeTarget(
  row: Omit<RevengeTargetRow, 'pgn' | 'timeControl' | 'card'>,
): MistakeTarget {
  return {
    kind: 'mistake',
    mistakeId: row.mistakeId,
    playedAt: row.playedAt.toISOString(),
    opponent: row.myColor === 'white' ? row.black : row.white,
    color: row.myColor,
    ply: row.ply,
    move: sanOf(row.fen, row.played),
    fen: row.fen,
    best: sanOf(row.fen, row.best),
    allowed: row.allowedMotifs,
    missed: row.missedMotifs,
    goal: replayGoal(row.winBefore),
  };
}

function revengeGoal(
  row: RevengeTargetRow,
  repo: Pick<RevengeRepo, 'recordEncounter'>,
  playerId: string,
  sessionId: () => string,
  log: FastifyBaseLogger,
): RevengeGoal {
  const past = parsePgn(row.pgn);
  const state = {
    status: row.status,
    timesFixed: row.timesFixed,
    card: row.card as SrsCard | null,
  };
  return {
    target: revengeTarget(row),
    played: row.played,
    drop: row.drop,
    line: past?.headers.FEN ? [] : (past?.moves.slice(0, row.ply - 1) ?? []),
    record: ({ outcome, ply, fen, played, helped }) => {
      const update = scheduleRevenge(state, outcome, new Date(), helped);
      Object.assign(state, update);
      repo
        .recordEncounter(
          {
            playerId,
            mistakeId: row.mistakeId,
            sessionId: sessionId(),
            ply,
            fen,
            outcome,
            played,
            helped,
          },
          update,
        )
        .catch((error: unknown) => log.warn({ err: error }, 'could not save a revenge encounter'));
    },
  };
}

function pitfallGoal(
  aim: PitfallAim,
  record: PitfallDeps['record'],
  playerId: string,
  sessionId: () => string,
  log: FastifyBaseLogger,
): RevengeGoal {
  return {
    target: aim.target,
    played: aim.played,
    drop: aim.drop,
    line: aim.line,
    record: ({ outcome, ply, fen, played, helped }) => {
      record({
        playerId,
        pitfallId: aim.target.pitfallId,
        sessionId: sessionId(),
        ply,
        fen,
        outcome,
        played,
        helped,
      }).catch((error: unknown) => log.warn({ err: error }, 'could not save a pitfall encounter'));
    },
  };
}

/** Their rating for the game's time class, on the Lichess scale Maia learned from. */
function imitateGoal(
  scout: ScoutRow,
  scouts: Pick<ScoutStore, 'moves'>,
  timeControl: TimeControl,
): ImitateGoal | null {
  const style = scout.style as ScoutStyle | null;
  if (scout.status !== 'ready' || style?.version !== 1) return null;
  return {
    view: {
      source: scout.source,
      username: scout.username,
      displayName: scout.displayName ?? scout.username,
    },
    style: { aggression: style.aggression, tradeTendency: style.tradeTendency, clock: style.clock },
    rating: scoutRating(scout, timeControl),
    tree: (color, position) => scouts.moves(scout.id, color, position),
  };
}

function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move(parseUci(uci)).san;
  } catch {
    return uci;
  }
}

/** Answered chances read to fit the next ones. */
const HISTORY_LIMIT = 50;
/** Lines per position when a missed chance becomes a puzzle, as the worker reads them for mistakes. */
const PUZZLE_LINES = 3;

type PlayRepo = Pick<
  OpportunityRepo,
  'offered' | 'answered' | 'truncate' | 'history' | 'setPuzzle'
>;

function chanceLog(
  repo: PlayRepo,
  lines: LineEngine | null,
  playerId: string,
  sessionId: string,
  log: FastifyBaseLogger,
): ChanceLog {
  // One write at a time, so an answer or a takeback never reaches the database before its offer.
  let queue = Promise.resolve();
  const run = (write: () => Promise<void>) => {
    queue = queue
      .then(write)
      .catch((error: unknown) => log.warn({ err: error }, 'could not save a chance'));
  };
  const fens = new Map<number, string>();
  const keepPuzzle = async (ply: number, played: string) => {
    const fen = fens.get(ply);
    if (!lines || !fen) return;
    const at = (position: string) => lines.lines(position, PUZZLE_LINES);
    const puzzle = await buildPuzzle(fen, played, await at(fen), at);
    if (puzzle) await repo.setPuzzle(sessionId, ply, puzzle);
  };
  return {
    offered: (ply, fen, o, level) => {
      fens.set(ply, fen);
      run(() =>
        repo.offered({
          playerId,
          sessionId,
          ply,
          fen,
          offeredMove: o.uci,
          expectedReply: o.reply,
          theme: o.theme,
          gain: o.gain,
          findProbability: o.findProbability ?? null,
          naturalness: o.naturalness ?? null,
          level,
        }),
      );
    },
    answered: (ply, taken, played) =>
      run(async () => {
        await repo.answered(sessionId, ply, taken, played);
        if (taken === false && played) await keepPuzzle(ply, played);
      }),
    truncate: (plies) => run(() => repo.truncate(sessionId, plies)),
  };
}

export const playRoutes: FastifyPluginAsync<PlayRoutesOptions> = async (
  app,
  {
    engine,
    store,
    coach,
    chances,
    revenge,
    pitfalls,
    scouts,
    training,
    support,
    ownCoach,
    games,
    adaptive,
    badges,
    estimate,
  },
) => {
  const storeGame = async (playerId: string, game: EndedGame) => {
    if (!games || game.plies < MIN_STORED_PLIES) return;
    const player = await games.players.findById(playerId);
    if (!player) return;
    const record = appGameRecord(
      { ...game, id: game.sessionId, event: 'Sparring game' },
      player.displayName,
    );
    if ((await games.repo.insertGames([gameRow(playerId, record)])) === 0) return;
    // Saved before the analysis, which reads them for the summary and the three things.
    const reasons = await game.reasons;
    const id = reasons.length > 0 ? await games.repo.appGame(playerId, game.sessionId) : null;
    if (id) await games.repo.saveReasons(id, reasons);
    await games.analyse(playerId);
  };

  const playerOf = async (
    request: FastifyRequest,
    { token, player }: Pick<z.output<typeof gameStartSchema>, 'token' | 'player'>,
  ) => {
    if (!chances) return null;
    const named = player
      ? { account: request.account, headers: { ...request.headers, [PLAYER_HEADER]: player } }
      : request;
    try {
      return await editorOf(chances.players, named, undefined, token ?? null);
    } catch (error) {
      app.log.warn({ err: error }, 'could not read the device token or the account');
      return null;
    }
  };

  const choiceFor = async (playerId: string): Promise<OpportunityChoice | null> => {
    if (!chances) return null;
    try {
      const [profile, history] = await Promise.all([
        chances.profile(playerId),
        chances.repo.history(playerId, HISTORY_LIMIT),
      ]);
      return chanceChoice(profile?.missedMotifs ?? [], history);
    } catch (error) {
      app.log.warn({ err: error }, "could not read the player's chances");
      return null;
    }
  };

  const supportFor = async (playerId: string): Promise<CoachSupport> => {
    if (!support) return 0;
    try {
      return ((await support.players.findById(playerId))?.coachSupport ?? 0) as CoachSupport;
    } catch (error) {
      app.log.warn({ err: error }, "could not read the player's coach support");
      return 0;
    }
  };

  const guideFor = async (playerId: string): Promise<SessionGuide | null> => {
    const repo = support?.guide;
    if (!repo) return null;
    let skip: SessionGuide['skip'] = [];
    try {
      skip = await repo.mastered(playerId, GUIDE_MASTERED_AFTER);
    } catch (error) {
      app.log.warn({ err: error }, "could not read the player's guided answers");
    }
    return {
      skip,
      answered: (kind, correct) =>
        void repo
          .record(playerId, kind, correct)
          .catch((err: unknown) => app.log.warn({ err }, 'guided answer not stored')),
    };
  };

  const fadeSupport = async (playerId: string) => {
    const player = support && (await support.players.findById(playerId));
    if (!support || !player || player.coachSupport === 0) return;
    const warnings = await support.warnings.recentWarnings(playerId, player.coachSupportAt, 3);
    const next = coachSupportAfter(player.coachSupport, warnings);
    if (next === player.coachSupport) return;
    await support.players.setCoachSupport(playerId, next);
    if (next === 0 && player.level === 'new') await support.players.setLevelUp(playerId, true);
  };

  const ratingFor = async (
    playerId: string,
    timeControl: z.output<typeof gameStartSchema>['timeControl'],
  ): Promise<number | null> => {
    if (!chances?.rating) return null;
    try {
      return lichessRating(await chances.rating(playerId, timeClassOfControl(timeControl)));
    } catch (error) {
      app.log.warn({ err: error }, "could not read the player's rating");
      return null;
    }
  };

  const pitfallsOf = async (playerId: string) => {
    if (!pitfalls) return null;
    const rating = await pitfalls.rating(playerId);
    return rating === null ? null : pitfalls.finder.forPlayer(playerId, rating);
  };

  const findAim = async (playerId: string, start: RevengeStart): Promise<RevengeAim | null> => {
    try {
      if (start.pitfallId) {
        const aim =
          (await pitfallsOf(playerId))?.aims.get(start.pitfallId) ??
          (await pitfalls?.finder.aimFor(playerId, start.pitfallId));
        return aim ? { kind: 'pitfall', aim } : null;
      }
      if (start.mistakeId) {
        const row = revenge && (await revenge.target(playerId, start.mistakeId));
        return row ? { kind: 'mistake', row } : null;
      }
      const [rows, found] = await Promise.all([
        revenge ? revenge.candidates(playerId, REVENGE_CANDIDATES) : [],
        pitfallsOf(playerId),
      ]);
      const now = new Date();
      const pitfall = found && pickPitfall(found.options);
      const aim = pitfall && found.aims.get(pitfall.pitfallId);
      const mistakeDue = rows.some(
        (r) => r.status !== 'fixed' && (!r.nextDueAt || r.nextDueAt <= now),
      );
      if (aim && automaticPitfall({ mistakeDue, pitfall: true })) return { kind: 'pitfall', aim };
      const row = pickRevengeTarget(rows, now);
      if (row) return { kind: 'mistake', row };
      return aim ? { kind: 'pitfall', aim } : null;
    } catch (error) {
      app.log.warn({ err: error }, 'could not read the revenge targets');
      return null;
    }
  };

  const findImitation = async (
    start: ImitateStart,
    timeControl: TimeControl,
  ): Promise<ImitateGoal | null> => {
    if (!scouts) return null;
    try {
      const scout = await scouts.scout(start.scoutId);
      return scout && imitateGoal(scout, scouts, timeControl);
    } catch (error) {
      app.log.warn({ err: error }, 'could not read the scouted player');
      return null;
    }
  };

  app.addHook('onClose', () => store.clear());

  app.get('/ws/play', { websocket: true }, (socket, request) => {
    let current: PlaySession | null = null;
    let closed = false;
    // Starts wait on the database; only the latest one may create a game.
    let starts = 0;
    const send = (message: ServerMessage) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
    };
    const owner: SessionOwner = {
      evict: () => {
        current = null;
        send({ type: 'error', code: 'game-taken' });
      },
    };
    const join = (session: PlaySession) => {
      if (current && current !== session) {
        if (current.isOver) store.remove(current);
        else store.release(current, owner);
      }
      current = session;
      send({ type: 'game.started', game: session.snapshot() });
      session.attach(send);
    };

    const start = async (message: z.output<typeof gameStartSchema>) => {
      if (!engine) return send({ type: 'error', code: 'engine-unavailable' });
      const attempt = ++starts;
      const playerId = await playerOf(request, message);
      const adaptiveGame = message.mode === 'adaptive';
      if (adaptiveGame && (!adaptive || !playerId || message.imitate)) {
        return send({ type: 'error', code: 'adaptive-unavailable' });
      }
      const [level, choice, playerRating, target, imitate, ownService, coachSupport, guide] =
        await Promise.all([
          adaptiveGame && adaptive && playerId ? currentLevel(adaptive, playerId) : null,
          playerId && message.opportunity && message.opportunity !== 'off'
            ? choiceFor(playerId)
            : null,
          playerId ? ratingFor(playerId, message.timeControl) : null,
          playerId && message.revenge ? findAim(playerId, message.revenge) : null,
          message.imitate ? findImitation(message.imitate, message.timeControl) : null,
          coach && coachFor(request, coach.service, ownCoach),
          playerId ? supportFor(playerId) : (0 as const),
          playerId ? guideFor(playerId) : null,
        ]);
      if (closed || attempt !== starts) return;
      if (message.revenge && !target) return send({ type: 'error', code: 'revenge-unavailable' });
      if (message.imitate && !imitate) return send({ type: 'error', code: 'imitate-unavailable' });
      const jump =
        !target || !message.revenge?.jump
          ? null
          : target.kind === 'mistake'
            ? jumpStart(target.row)
            : { startFen: undefined, moves: target.aim.line };
      if (message.revenge?.jump && !jump)
        return send({ type: 'error', code: 'revenge-unavailable' });
      if (current) {
        store.remove(current);
        current = null;
      }
      if (store.full || !store.roomFor(request.ip)) return send({ type: 'error', code: 'busy' });
      let sessionId = '';
      let live: PlaySession | null = null;
      // Maia plays the scouted player; Stockfish has no style to lean.
      const options = imitate
        ? { ...message, personality: 'human' as const }
        : level
          ? { ...message, rating: level.rating }
          : message;
      const session = PlaySession.create(jump ? { ...options, ...jump } : options, {
        engine,
        coach: coach && {
          ...coach,
          service: ownService?.service ?? coach.service,
          subject: coachSubject(request, playerId),
        },
        chances:
          chances && playerId
            ? (sessionId) =>
                chanceLog(chances.repo, chances.lines ?? null, playerId, sessionId, app.log)
            : null,
        chanceChoice: choice,
        playerRating,
        revenge:
          !target || !playerId
            ? null
            : target.kind === 'pitfall'
              ? pitfalls &&
                pitfallGoal(target.aim, pitfalls.record, playerId, () => sessionId, app.log)
              : revenge && revengeGoal(target.row, revenge, playerId, () => sessionId, app.log),
        imitate,
        coachSupport,
        guide,
        ended: playerId
          ? (game) => {
              void (
                training?.recordBotGame(playerId, {
                  sessionId: game.sessionId,
                  result: playerResult(game.over, game.color),
                  reason: game.over.reason,
                  plies: game.plies,
                  revenge: !!target,
                  opportunity: !!choice,
                  imitate: !!imitate,
                  warnings: game.warnings,
                }) ?? Promise.resolve()
              ).then(
                () =>
                  fadeSupport(playerId).catch((err: unknown) =>
                    app.log.warn({ err }, 'coach support not updated'),
                  ),
                (err: unknown) => app.log.warn({ err }, 'bot game not recorded'),
              );
              storeGame(playerId, game).catch((err: unknown) =>
                app.log.warn({ err }, 'game not stored'),
              );
              // A flag with no device connected may be a handover: the page plays on offline.
              const handedOver = !game.attended && game.over.reason.startsWith('timeout');
              const counted = game.plies >= MIN_STORED_PLIES && !handedOver;
              const result = playerResult(game.over, game.color);
              // Revenge and scouted opponents do not play at an engine level.
              const engineRating = target || imitate || !game.measured ? null : game.rating;
              if (estimate && counted && engineRating !== null) {
                recordPlayedGame(estimate, playerId, engineRating, result).catch((err: unknown) =>
                  app.log.warn({ err }, 'estimated rating not updated'),
                );
              }
              if (badges && counted) {
                const keys = gameMilestones({
                  won: result === 'win',
                  reason: game.over.reason,
                  engineRating,
                });
                badges
                  .addBadges(playerId, keys)
                  .then((earned) => {
                    if (earned.length === 0) return;
                    live?.notify({
                      type: 'badges',
                      badges: earned.map((b) => ({
                        key: b.key,
                        earnedAt: b.earnedAt.toISOString(),
                      })),
                    });
                  })
                  .catch((err: unknown) => app.log.warn({ err }, 'milestones not recorded'));
              }
              if (level && adaptive && counted) {
                recordResult(adaptive, playerId, result)
                  .then(({ previous, level: next }) =>
                    live?.notify({
                      type: 'adaptive.level',
                      previous: previous?.rating ?? level.rating,
                      level: next,
                    }),
                  )
                  .catch((err: unknown) => app.log.warn({ err }, 'adaptive level not recorded'));
              }
            }
          : null,
      });
      if (typeof session === 'string') return send({ type: 'error', code: session });
      sessionId = session.id;
      live = session;
      store.add(session, owner, request.ip);
      join(session);
    };
    socket.on('message', (raw) => {
      let parsed;
      try {
        parsed = clientMessageSchema.safeParse(JSON.parse(String(raw)));
      } catch {
        return send({ type: 'error', code: 'bad-message' });
      }
      if (!parsed.success) return send({ type: 'error', code: 'bad-message' });
      const message = parsed.data;

      switch (message.type) {
        case 'game.start':
          return void start(message);
        case 'game.resume': {
          starts++;
          const session = store.claim(message.gameId, owner);
          if (!session) return send({ type: 'error', code: 'game-not-found' });
          return join(session);
        }
        default:
          if (!current) return send({ type: 'error', code: 'no-game' });
          return current.handle(message);
      }
    });

    socket.on('close', () => {
      closed = true;
      if (current) store.release(current, owner);
    });
  });
};
