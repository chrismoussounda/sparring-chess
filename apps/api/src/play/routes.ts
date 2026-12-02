import { chanceChoice, type OpportunityChoice } from '@sparring/coach';
import type { OpportunityRepo, PlayerRepo } from '@sparring/db';
import {
  clientMessageSchema,
  type gameStartSchema,
  type PlayerProfile,
  type ServerMessage,
} from '@sparring/shared';
import type { z } from 'zod';
import type { FastifyBaseLogger, FastifyPluginAsync } from 'fastify';
import { hashToken } from '../players/repo.js';
import type { PlayEngine } from './engine.js';
import { PlaySession, type ChanceLog, type SessionCoachDeps } from './session.js';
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
  } | null;
}

/** Answered chances read to fit the next ones. */
const HISTORY_LIMIT = 50;

type PlayRepo = Omit<OpportunityRepo, 'conversion'>;

function chanceLog(
  repo: PlayRepo,
  playerId: string,
  sessionId: string,
  log: FastifyBaseLogger,
): ChanceLog {
  const run = (write: Promise<void>) =>
    write.catch((error: unknown) => log.warn({ err: error }, 'could not save a chance'));
  return {
    offered: (ply, fen, o, level) =>
      void run(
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
      ),
    answered: (ply, taken) => void run(repo.answered(sessionId, ply, taken)),
    truncate: (plies) => void run(repo.truncate(sessionId, plies)),
  };
}

export const playRoutes: FastifyPluginAsync<PlayRoutesOptions> = async (
  app,
  { engine, store, coach, chances },
) => {
  const playerOf = async (token: string | undefined) => {
    if (!token || !chances) return null;
    try {
      return await chances.players.tokenOwner(hashToken(token));
    } catch (error) {
      app.log.warn({ err: error }, 'could not read the device token');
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

  app.addHook('onClose', () => store.clear());

  app.get('/ws/play', { websocket: true }, (socket, request) => {
    let current: PlaySession | null = null;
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
      const playerId = await playerOf(message.token);
      const choice =
        playerId && message.opportunity && message.opportunity !== 'off'
          ? await choiceFor(playerId)
          : null;
      if (current) {
        store.remove(current);
        current = null;
      }
      if (store.full) return send({ type: 'error', code: 'busy' });
      const session = PlaySession.create(message, {
        engine,
        coach: coach && { ...coach, subject: request.ip },
        chances:
          chances && playerId
            ? (sessionId) => chanceLog(chances.repo, playerId, sessionId, app.log)
            : null,
        chanceChoice: choice,
      });
      if (typeof session === 'string') return send({ type: 'error', code: session });
      store.add(session, owner);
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
      if (current) store.release(current, owner);
    });
  });
};
