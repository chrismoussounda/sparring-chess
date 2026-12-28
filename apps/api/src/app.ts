import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { chesscomClaimRoutes, type ChesscomClaimDeps } from './auth/chesscom.js';
import { coachKeyRoutes, type CoachKeyDeps } from './auth/coach-key-routes.js';
import type { OwnCoach } from './auth/coachKey.js';
import { oauthRoutes, type OAuthDeps } from './auth/oauth-routes.js';
import { appConnectionRoutes, appTokenHook, type AppConnectionDeps } from './auth/app-routes.js';
import { accountRoutes, type AccountDeps } from './auth/routes.js';
import { sessionsPlugin, type SessionsOptions } from './auth/sessions.js';
import { coachProxyRoutes, type CoachProxyDeps } from './coach/proxy.js';
import { coachRoutes } from './coach/routes.js';
import { endgamesRoutes, type EndgamesDeps } from './endgames/routes.js';
import { campProgramRoutes, type CampProgramDeps } from './camp/programs.js';
import { campRoutes, type CampRoutesDeps } from './camp/routes.js';
import { explorerRoutes, type ExplorerDeps } from './explorer/routes.js';
import { onlineRoutes, type OnlineDeps } from './online/connection.js';
import { lichessConnectionRoutes, type LichessConnectionDeps } from './lichess/connection.js';
import { gamesRoutes, type GamesDeps } from './games/routes.js';
import type { PlayEngine } from './play/engine.js';
import { playRoutes, type PlayRoutesOptions } from './play/routes.js';
import { playersRoutes, type PlayersDeps } from './players/routes.js';
import { repertoireRoutes, type RepertoireDeps } from './repertoire/routes.js';
import type { SessionCoachDeps } from './play/session.js';
import { SessionStore } from './play/store.js';
import { revengeRoutes, type RevengeDeps } from './revenge/routes.js';
import { scoutsRoutes, type ScoutsDeps } from './scouts/routes.js';
import { thinkingRoutes, type ThinkingDeps } from './thinking/routes.js';
import { goalRoutes, type GoalDeps } from './goals/routes.js';
import { learnRoutes, type LearnDeps } from './learn/routes.js';
import { visionRoutes, type VisionDeps } from './vision/routes.js';
import { reviewRoutes, type ReviewDeps } from './review/routes.js';
import { placementRoutes, type PlacementDeps } from './placement/routes.js';
import { adaptiveRoutes, type AdaptiveRoutesDeps } from './adaptive/routes.js';
import { exportRoutes, type ExportDeps } from './players/export.js';
import { progressRoutes, type ProgressDeps } from './progress/routes.js';
import { skillsRoutes, type SkillsDeps } from './skills/routes.js';
import { trainingRoutes, type TrainingDeps } from './training/routes.js';
import { registerRateLimits } from './rateLimit.js';
import { healthRoutes, type HealthChecks } from './routes/health.js';
import { tablebaseRoutes, type TablebaseRoutesDeps } from './tablebase/routes.js';
import { syncRoutes, type SyncDeps } from './sync/routes.js';
import { voiceRoutes, type VoiceDeps } from './voice/routes.js';
import { API_PREFIX, registerWeb, type WebOptions } from './web.js';

export interface AppDeps {
  webOrigin: string;
  version: string;
  checks: HealthChecks;
  engine: PlayEngine | null;
  coach?: Omit<SessionCoachDeps, 'subject'> | null;
  sessions?: SessionStore;
  players?: PlayersDeps | null;
  games?: GamesDeps | null;
  explorer?: ExplorerDeps | null;
  camp?: CampRoutesDeps | null;
  campPrograms?: CampProgramDeps | null;
  lichessConnection?: LichessConnectionDeps | null;
  /** On the desktop app only. */
  online?: OnlineDeps | null;
  repertoire?: RepertoireDeps | null;
  chances?: PlayRoutesOptions['chances'];
  revenge?: PlayRoutesOptions['revenge'];
  pitfalls?: PlayRoutesOptions['pitfalls'];
  scouts?: PlayRoutesOptions['scouts'];
  training?: PlayRoutesOptions['training'];
  support?: PlayRoutesOptions['support'];
  badges?: PlayRoutesOptions['badges'];
  estimate?: PlayRoutesOptions['estimate'];
  thinking?: ThinkingDeps | null;
  revengeOverview?: RevengeDeps | null;
  scouting?: ScoutsDeps | null;
  plan?: TrainingDeps | null;
  goals?: GoalDeps | null;
  placement?: PlacementDeps | null;
  adaptive?: AdaptiveRoutesDeps | null;
  progress?: ProgressDeps | null;
  skills?: SkillsDeps | null;
  exports?: ExportDeps | null;
  tablebase?: TablebaseRoutesDeps | null;
  endgames?: EndgamesDeps | null;
  learn?: LearnDeps | null;
  vision?: VisionDeps | null;
  review?: ReviewDeps | null;
  sync?: SyncDeps | null;
  coachProxy?: CoachProxyDeps | null;
  voice?: VoiceDeps | null;
  /** Without it requests carry no account: device tokens only. */
  auth?: {
    sessions: SessionsOptions;
    account: AccountDeps;
    chesscom: ChesscomClaimDeps;
    oauth: OAuthDeps;
    coachKey: CoachKeyDeps;
    apps: AppConnectionDeps;
  } | null;
  ownCoach?: OwnCoach | null;
  rateLimits?: boolean;
  /** Serves this web build at the root, with the API under /api. */
  web?: WebOptions | null;
}

const SLOW_REQUEST_MS = 1000;

export async function buildApp(deps: AppDeps, options: FastifyServerOptions = {}) {
  const app = Fastify(options);

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('server-timing', `app;dur=${reply.elapsedTime.toFixed(1)}`);
    reply.header('timing-allow-origin', deps.webOrigin);
    return payload;
  });
  // Stands out among the per-request info lines, and still shows with LOG_LEVEL=warn.
  app.addHook('onResponse', async (request, reply) => {
    if (reply.elapsedTime < SLOW_REQUEST_MS) return;
    request.log.warn(
      { route: request.routeOptions.url, ms: Math.round(reply.elapsedTime) },
      'slow request',
    );
  });

  if (deps.web) {
    await app.register((api) => registerApi(api, deps, API_PREFIX), { prefix: API_PREFIX });
    await registerWeb(app, deps.web);
  } else {
    await registerApi(app, deps, '');
  }

  return app;
}

async function registerApi(app: FastifyInstance, deps: AppDeps, prefix: string) {
  await app.register(cors, {
    origin: deps.webOrigin,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
  });
  if (deps.rateLimits) await registerRateLimits(app, prefix);
  if (deps.auth) {
    await app.register(sessionsPlugin, deps.auth.sessions);
    await app.register(accountRoutes, deps.auth.account);
    await app.register(chesscomClaimRoutes, deps.auth.chesscom);
    await app.register(oauthRoutes, deps.auth.oauth);
    await app.register(coachKeyRoutes, deps.auth.coachKey);
    await app.register(appConnectionRoutes, deps.auth.apps);
    if (deps.online) await app.register(onlineRoutes, deps.online);
    const { apps } = deps.auth;
    await app.register(async (scope) => {
      scope.addHook('onRequest', appTokenHook(apps));
      if (deps.sync) await scope.register(syncRoutes, deps.sync);
      if (deps.coachProxy) await scope.register(coachProxyRoutes, deps.coachProxy);
    });
    if (deps.voice) await app.register(voiceRoutes, deps.voice);
  } else {
    app.decorateRequest('account', null);
  }
  await app.register(websocket, { options: { maxPayload: 16 * 1024 } });
  await app.register(healthRoutes, { checks: deps.checks, version: deps.version });
  await app.register(playRoutes, {
    engine: deps.engine,
    store: deps.sessions ?? new SessionStore(),
    coach: deps.coach ?? null,
    chances: deps.chances ?? null,
    revenge: deps.revenge ?? null,
    pitfalls: deps.pitfalls ?? null,
    scouts: deps.scouts ?? null,
    training: deps.training ?? null,
    support: deps.support ?? null,
    ownCoach: deps.ownCoach ?? null,
    adaptive: deps.adaptive ?? null,
    badges: deps.badges ?? null,
    estimate: deps.estimate ?? null,
    games: deps.games && {
      players: deps.games.players,
      repo: deps.games.games,
      analyse: deps.games.jobs.analyse,
    },
  });
  await app.register(coachRoutes, {
    coach: deps.coach ?? null,
    players: deps.players?.repo,
    ownCoach: deps.ownCoach ?? null,
  });
  if (deps.players) await app.register(playersRoutes, deps.players);
  if (deps.games) {
    await app.register(gamesRoutes, { ...deps.games, ownCoach: deps.ownCoach ?? null });
  }
  if (deps.explorer) await app.register(explorerRoutes, deps.explorer);
  if (deps.camp) await app.register(campRoutes, deps.camp);
  if (deps.campPrograms) await app.register(campProgramRoutes, deps.campPrograms);
  if (deps.lichessConnection) {
    await app.register(lichessConnectionRoutes, deps.lichessConnection);
  }
  if (deps.repertoire) {
    await app.register(repertoireRoutes, { ...deps.repertoire, ownCoach: deps.ownCoach ?? null });
  }
  if (deps.thinking) await app.register(thinkingRoutes, deps.thinking);
  if (deps.revengeOverview) await app.register(revengeRoutes, deps.revengeOverview);
  if (deps.scouting) await app.register(scoutsRoutes, deps.scouting);
  if (deps.plan) await app.register(trainingRoutes, deps.plan);
  if (deps.goals) await app.register(goalRoutes, deps.goals);
  if (deps.placement) await app.register(placementRoutes, deps.placement);
  if (deps.adaptive) await app.register(adaptiveRoutes, deps.adaptive);
  if (deps.progress) await app.register(progressRoutes, deps.progress);
  if (deps.skills) await app.register(skillsRoutes, deps.skills);
  if (deps.exports) await app.register(exportRoutes, deps.exports);
  if (deps.tablebase) await app.register(tablebaseRoutes, deps.tablebase);
  if (deps.endgames) await app.register(endgamesRoutes, deps.endgames);
  if (deps.learn) await app.register(learnRoutes, deps.learn);
  if (deps.vision) await app.register(visionRoutes, deps.vision);
  if (deps.review) await app.register(reviewRoutes, deps.review);
}
