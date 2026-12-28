import { hostname } from 'node:os';
import {
  checkOpenAICompatibleKey,
  Coach,
  CoachBudget,
  createCoachModel,
  publicFetch,
} from '@sparring/coach';
import {
  accountRepo,
  appConnectionRepo,
  createDb,
  onlineSyncRepo,
  syncPlayers,
  SYNC_SCHEMA,
  endgameRepo,
  endgameScanStore,
  gameRepo,
  goalRepo,
  keyValueRepo,
  placementRepo,
  lessonRepo,
  visionRepo,
  guideRepo,
  reviewRepo,
  campProgramRepo,
  campRepo,
  savedCampRepo,
  adaptiveRepo,
  progressRepo,
  skillRepo,
  changesRepo,
  exportRepo,
  lichessTrainingRepo,
  opportunityRepo,
  pitfallRepo,
  revengeRepo,
  playerRepo,
  scoutStore,
  sessionRepo,
  positionIndex,
  repertoireRepo,
  thinkingRepo,
  trainingRepo,
} from '@sparring/db';
import { EnginePool, Maia3Client, syzygyOptions } from '@sparring/engine';
import { chesscomPlayer, lichessUser } from '@sparring/import';
import { jobs, startQueues } from '@sparring/queue';
import { APP_VERSION, type PlayerProfile } from '@sparring/shared';
import { loggedRequest } from './loggedRequest.js';
import { buildApp } from './app.js';
import { ownCoach, ownCoachModel } from './auth/coachKey.js';
import { logMailer, smtpMailer } from './auth/mailer.js';
import { googleProvider, lichessProvider } from './auth/oauth.js';
import { argon2Passwords } from './auth/passwords.js';
import { SESSION_TTL_MS } from './auth/sessions.js';
import { pgSessionEpochs, pgSessionStore } from './auth/store.js';
import { loadConfig } from './config.js';
import { cachedLines } from './coach/cachedLines.js';
import { fallbackStore } from './coach/store.js';
import { startEndgameScans } from './endgames/queue.js';
import { LichessExplorer } from './explorer/lichess.js';
import { fileConnection } from './lichess/connection.js';
import { onlineCoach } from './online/coach.js';
import { onlineAccountFile } from './online/connection.js';
import { onlineSync, startOnlineSync } from './online/sync.js';
import { poolEngine, poolLines, type ExplorerLookup } from './play/engine.js';
import { lichessRating } from './players/rating.js';
import { PitfallFinder, type PitfallDeps } from './revenge/pitfalls.js';
import { localTablebase, localThenLichess } from './tablebase/local.js';
import { Tablebase } from './tablebase/tablebase.js';
import { VoiceBudget } from './voice/budget.js';
import { googleSpeech } from './voice/google.js';

const config = loadConfig();
const { db, ping: pingDb, close: closeDb } = createDb(config.DATABASE_URL);
// Errors before the app exists go to the console; the app's logger takes over once it does.
let queueLog = { error: (obj: object, msg: string) => console.error(msg, obj) };
const boss = await startQueues(
  config.DATABASE_URL,
  (err) => queueLog.error({ err }, 'queue error'),
  { max: 3 },
);
const queue = jobs(boss);
const players = playerRepo(db);
const games = gameRepo(db);
const opportunities = opportunityRepo(db);
const revenge = revengeRepo(db);
const training = trainingRepo(db);
const adaptive = { repo: adaptiveRepo(db), placements: placementRepo(db) };
const skills = skillRepo(db);
const endgames = endgameRepo(db);
const scouts = scoutStore(db);
const accounts = accountRepo(db);
const changes = changesRepo(db);
const enqueueSkills = async (playerId: string) => void (await queue.skills(playerId));
const enqueueAnalysis = async (playerId: string) => void (await queue.analysis(playerId));

const syzygy = syzygyOptions(config.SYZYGY_PATH);
let pool: EnginePool | null = null;
let engineError: unknown = null;
try {
  pool = await EnginePool.create({
    path: config.STOCKFISH_PATH,
    size: config.ENGINE_POOL_LIVE,
    options: { Threads: 1, Hash: 64, ...syzygy },
  });
} catch (err) {
  engineError = err;
}

const maia = config.MAIA3_URL ? new Maia3Client({ url: config.MAIA3_URL, timeoutMs: 3000 }) : null;

const cacheStore = fallbackStore(keyValueRepo(db));
const coachModel = createCoachModel({
  provider: config.COACH_PROVIDER,
  apiKey: config.COACH_API_KEY,
  baseURL: config.COACH_BASE_URL,
});
const { ONLINE_URL, ONLINE_TOKEN_FILE, ONLINE_TOKEN_KEY, WINDOW_KEY } = config;
const online =
  ONLINE_URL && ONLINE_TOKEN_FILE && ONLINE_TOKEN_KEY && WINDOW_KEY
    ? {
        connection: onlineAccountFile(ONLINE_TOKEN_FILE, ONLINE_TOKEN_KEY),
        siteUrl: new URL(ONLINE_URL).origin,
        windowKey: WINDOW_KEY,
      }
    : null;
const websiteSync =
  online &&
  onlineSync({
    ...online,
    repo: onlineSyncRepo(db),
    changes,
    schema: SYNC_SCHEMA,
    fetch,
    log: { warn: (details, message) => app.log.warn(details, message) },
  });

const coachModels = { fast: config.COACH_MODEL_FAST, deep: config.COACH_MODEL_DEEP };
const websiteCoach =
  !coachModel && online
    ? onlineCoach({
        token: () => online.connection.current()?.token ?? null,
        siteUrl: online.siteUrl,
        models: coachModels,
        fetch,
      })
    : null;
const coach = new Coach({
  // Read at each use: the player may connect or disconnect the account meanwhile.
  get model() {
    return websiteCoach ? websiteCoach.model : coachModel;
  },
  budget:
    websiteCoach?.budget ??
    new CoachBudget(cacheStore, {
      messagesPerPlayer: config.COACH_MESSAGES_PER_PLAYER,
      tokensPerDay: config.COACH_DAILY_TOKEN_CAP,
    }),
  cache: cacheStore,
  models: coachModels,
});

const ownKeys = config.BYOK_ENCRYPTION_KEY
  ? {
      accounts,
      secret: config.BYOK_ENCRYPTION_KEY,
      coach,
      get log() {
        return app.log;
      },
    }
  : null;

const coachProxy = {
  model: coachModel,
  budget: new CoachBudget(cacheStore, {
    messagesPerPlayer: config.COACH_PROXY_CALLS_PER_ACCOUNT,
    tokensPerDay: config.COACH_DAILY_TOKEN_CAP,
  }),
  models: coachModels,
  own: ownKeys && ownCoachModel(ownKeys),
};

const voice = config.VOICE_GOOGLE_API_KEY
  ? {
      synthesize: googleSpeech({
        apiKey: config.VOICE_GOOGLE_API_KEY,
        url: config.VOICE_GOOGLE_URL,
        fetch,
      }),
      // Not cacheStore: its memory fallback would count from zero while the database is away.
      budget: new VoiceBudget(keyValueRepo(db), {
        charactersPerMonth: config.VOICE_CHARACTERS_PER_MONTH,
        charactersPerAccount: config.VOICE_CHARACTERS_PER_ACCOUNT,
      }),
    }
  : null;

const lichessConnection =
  !config.LICHESS_TOKEN && config.LICHESS_TOKEN_FILE && config.LICHESS_TOKEN_KEY
    ? fileConnection(config.LICHESS_TOKEN_FILE, config.LICHESS_TOKEN_KEY)
    : null;
const explorerToken = config.LICHESS_TOKEN ?? (lichessConnection && lichessConnection.token);
const lichessExplorer = explorerToken
  ? new LichessExplorer({
      token: explorerToken,
      onUnauthorized: (refused) =>
        void lichessConnection
          ?.forget(refused)
          .catch((err: unknown) => app.log.warn({ err }, 'could not delete the Lichess token')),
      cache: cacheStore,
      baseUrl: config.LICHESS_EXPLORER_URL,
    })
  : null;

const tablebase = new Tablebase({
  cache: cacheStore,
  baseUrl: config.LICHESS_TABLEBASE_URL,
  ...(pool && syzygy.SyzygyPath && { local: localTablebase(pool, syzygy.SyzygyPath) }),
});

const batchTablebase =
  pool && syzygy.SyzygyPath ? localTablebase(pool, syzygy.SyzygyPath, 'batch') : null;

const pitfallStore = pitfallRepo(db);
const pitfalls: PitfallDeps = {
  finder: new PitfallFinder({
    repo: pitfallStore,
    explorer:
      lichessExplorer &&
      (({ fen, rating }) =>
        lichessExplorer.position({ db: 'lichess', fen, rating }, { priority: 'low' })),
    connected: () => !lichessConnection || lichessConnection.token() !== null,
    lines: pool && poolLines(pool, config.COACH_ANALYSIS_DEPTH, 'batch'),
    get log() {
      return app.log;
    },
  }),
  record: pitfallStore.recordEncounter,
  rating: async (playerId) => lichessRating(await games.playerRating(playerId, null)),
};

const lichessBook: ExplorerLookup | null =
  lichessExplorer && ((request) => lichessExplorer.position({ db: 'lichess', ...request }));
const playEngine =
  pool &&
  poolEngine(pool, {
    maia,
    explorer: lichessBook,
    // The game goes on with Stockfish held to the rating.
    onMaiaError: (err) => app.log.warn({ err }, 'Maia-3 failed, Stockfish plays instead'),
    onExplorerError: (err) =>
      app.log.warn({ err }, 'the explorer failed, a revenge opponent plays its own move'),
  });

const app = await buildApp(
  {
    webOrigin: config.WEB_ORIGIN,
    version: APP_VERSION,
    checks: {
      database: pingDb,
      engine: async () => {
        if (!pool) throw new Error('Stockfish is not running');
      },
    },
    engine: playEngine,
    camp: playEngine && {
      engine: playEngine,
      explorer: lichessBook,
      maia,
      players,
      cards: campRepo(db),
      saved: savedCampRepo(db),
    },
    campPrograms: pool && {
      players,
      programs: campProgramRepo(db),
      repertoire: repertoireRepo(db),
      positions: positionIndex(db),
      rating: async (playerId) => lichessRating(await games.playerRating(playerId, null)),
      live: poolLines(pool, config.COACH_ANALYSIS_DEPTH),
      sources: (rating) => ({
        engine: poolLines(pool, config.COACH_ANALYSIS_DEPTH, 'batch'),
        // Without a connected account the lookups fail: Maia or the player's games then do.
        players:
          lichessExplorer && (!lichessConnection || lichessConnection.token() !== null)
            ? (fen) => lichessExplorer.position({ db: 'lichess', fen, rating }, { priority: 'low' })
            : null,
        masters:
          lichessExplorer &&
          ((fen) => lichessExplorer.position({ db: 'masters', fen }, { priority: 'low' })),
        human:
          maia &&
          (async (line) => {
            const [policy] = await maia.policy([
              { moves: [...line], eloSelf: rating, eloOppo: rating },
            ]);
            return policy?.moves ?? {};
          }),
      }),
    },
    coach: pool && {
      service: coach,
      engine: {
        ...poolLines(pool, config.COACH_ANALYSIS_DEPTH),
        probe: (fen) => tablebase.probe(fen),
      },
      human: maia && ((positions) => maia.policy(positions).then((r) => r.map((p) => p.moves))),
    },
    players: {
      repo: players,
      jobs: {
        sync: async (playerId, older) => {
          await websiteSync?.heard();
          await queue.sync(playerId, older);
        },
        analyse: enqueueAnalysis,
        skills: enqueueSkills,
      },
      chesscomExists: async (username) => !!(await chesscomPlayer(fetch, username)),
      lichessExists: async (username) => !!(await lichessUser(fetch, username)),
    },
    games: {
      games,
      chances: opportunities,
      lichess: lichessTrainingRepo(db),
      players,
      training,
      badges: skills,
      coach: {
        service: coach,
        summariesPerDay: config.COACH_SUMMARIES_PER_DAY,
        threesPerDay: config.COACH_THREES_PER_DAY,
      },
      jobs: {
        analyse: enqueueAnalysis,
        skills: enqueueSkills,
      },
    },
    explorer: { lichess: lichessExplorer, positions: positionIndex(db), players },
    online: online &&
      websiteSync && {
        ...online,
        sync: websiteSync,
        accounts,
        port: config.API_PORT,
        computer: hostname().slice(0, 64) || 'Sparring',
        webOrigin: config.WEB_ORIGIN,
        fetch,
      },
    lichessConnection: lichessConnection && {
      connection: lichessConnection,
      players,
      apiUrl: config.API_PUBLIC_URL,
      clientId: config.LICHESS_CLIENT_ID,
      fetch,
    },
    repertoire: {
      repo: repertoireRepo(db),
      players,
      explorer: lichessExplorer,
      positions: positionIndex(db),
      programs: campProgramRepo(db),
      coach: pool && {
        service: coach,
        engine: cachedLines(
          poolLines(pool, config.COACH_ANALYSIS_DEPTH, 'batch'),
          cacheStore,
          `d${config.COACH_ANALYSIS_DEPTH}`,
        ),
      },
    },
    chances: {
      players,
      repo: opportunities,
      profile: (playerId) => games.profile(playerId) as Promise<PlayerProfile | null>,
      rating: games.playerRating,
      lines: pool && poolLines(pool, config.COACH_ANALYSIS_DEPTH),
    },
    revenge,
    pitfalls,
    scouts,
    training,
    support: { players, warnings: training, guide: guideRepo(db) },
    revengeOverview: { repo: revenge, players, pitfalls },
    thinking: { repo: thinkingRepo(db), players },
    plan: {
      repo: training,
      players,
      games,
      repertoire: repertoireRepo(db),
      endgames,
      lessons: lessonRepo(db),
      placements: placementRepo(db),
      vision: visionRepo(db),
    },
    goals: { repo: goalRepo(db), players, training, games },
    placement: { repo: placementRepo(db), players, adaptive },
    adaptive: { ...adaptive, players },
    progress: { repo: progressRepo(db), players, games },
    skills: { repo: skills, players },
    badges: skills,
    estimate: skills,
    exports: { repo: exportRepo(db), players },
    sync: {
      changes,
      players: (accountId) => syncPlayers(db, accountId),
      schema: SYNC_SCHEMA,
    },
    coachProxy,
    voice,
    tablebase: { tablebase },
    endgames: { repo: endgames, players },
    learn: {
      repo: lessonRepo(db),
      placements: adaptive.placements,
      players,
      vision: visionRepo(db),
      jobs: { skills: enqueueSkills },
    },
    vision: { repo: visionRepo(db), players },
    review: { repo: reviewRepo(db), players, repertoire: repertoireRepo(db) },
    auth: {
      sessions: {
        secret: config.SESSION_SECRET,
        secure: config.SESSION_COOKIE_SECURE,
        webOrigin: config.WEB_ORIGIN,
        store: pgSessionStore(sessionRepo(db), SESSION_TTL_MS),
        epochs: pgSessionEpochs(sessionRepo(db)),
        accounts,
        windowAccounts: () => websiteSync?.accounts() ?? [],
      },
      account: {
        accounts,
        passwords: argon2Passwords(),
        mail: config.SMTP_URL
          ? smtpMailer(config.SMTP_URL, config.MAIL_FROM)
          : (mail) => logMailer(app.log)(mail),
        webOrigin: config.WEB_ORIGIN,
        coachKeys: !!config.BYOK_ENCRYPTION_KEY,
        naturalVoice: !!voice,
      },
      chesscom: {
        accounts,
        players,
        location: async (username) => (await chesscomPlayer(fetch, username))?.location,
      },
      oauth: {
        accounts,
        providers: [
          ...(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET
            ? [
                googleProvider({
                  clientId: config.GOOGLE_CLIENT_ID,
                  clientSecret: config.GOOGLE_CLIENT_SECRET,
                  fetch,
                }),
              ]
            : []),
          lichessProvider({ clientId: config.LICHESS_CLIENT_ID, fetch }),
        ],
        apiUrl: config.API_PUBLIC_URL,
        webOrigin: config.WEB_ORIGIN,
      },
      apps: { apps: appConnectionRepo(db), accounts },
      coachKey: {
        accounts,
        secret: config.BYOK_ENCRYPTION_KEY ?? null,
        check: ({ baseUrl, key, model }) =>
          checkOpenAICompatibleKey({ baseURL: baseUrl, apiKey: key, model, fetch: publicFetch }),
      },
    },
    ownCoach: ownKeys && ownCoach(ownKeys),
    rateLimits: true,
    web: config.WEB_DIR ? { dir: config.WEB_DIR } : null,
    scouting: {
      store: scouts,
      players,
      jobs: {
        scout: async (scoutId, action) => void (await queue.scout(scoutId, action)),
      },
    },
  },
  {
    trustProxy: config.TRUST_PROXY,
    logger: {
      level: config.LOG_LEVEL,
      serializers: { req: loggedRequest },
      ...(config.NODE_ENV === 'development' && { transport: { target: 'pino-pretty' } }),
    },
  },
);

// Started once the app exists: its jobs log through it.
queueLog = app.log;
const endgameScans = await startEndgameScans({
  boss,
  store: endgameScanStore(db),
  // The local files answer up to 5 pieces without spending the Lichess rate limit.
  probe: localThenLichess(batchTablebase, (fen) => tablebase.probe(fen, { priority: 'low' })),
  log: app.log,
});

if (!coachModel && !websiteCoach) {
  app.log.warn(
    `No key or base URL for COACH_PROVIDER=${config.COACH_PROVIDER}: the coach uses templates and engine facts only`,
  );
}
if (!lichessExplorer) {
  app.log.warn("No LICHESS_TOKEN: the opening explorer only shows the player's own games");
} else if (lichessConnection && !lichessConnection.token()) {
  app.log.warn('No Lichess account connected: the opening explorer waits for one');
}
if (!config.SMTP_URL) app.log.warn('No SMTP_URL: account mails are written to this log');
if (!maia) app.log.warn('No MAIA3_URL: human-like opponents play with Stockfish');
if (!syzygy.SyzygyPath) {
  app.log.warn(
    `No Syzygy files in ${config.SYZYGY_PATH}: endgames need the Lichess tablebase (pnpm syzygy:download)`,
  );
}
if (engineError) {
  app.log.error({ err: engineError, path: config.STOCKFISH_PATH }, 'Stockfish could not start');
}

async function shutdown(signal: string) {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  // Done within the 30 s the container is given to stop.
  await boss.stop({ graceful: true, timeout: 20_000 });
  await pool?.close();
  await closeDb();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host: config.API_HOST, port: config.API_PORT });

if (websiteSync) {
  startOnlineSync(websiteSync, (err) => app.log.error({ err }, 'the online sync stopped'));
}

endgameScans
  .backfill()
  .then((players) => {
    if (players > 0) app.log.info({ players }, 'queued endgame scans');
  })
  .catch((err: unknown) => app.log.error({ err }, 'could not queue the endgame scans'));
