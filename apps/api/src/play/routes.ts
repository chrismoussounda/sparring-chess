import { clientMessageSchema, type ServerMessage } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { PlayEngine } from './engine.js';
import { PlaySession, type SessionCoachDeps } from './session.js';
import type { SessionOwner, SessionStore } from './store.js';

export interface PlayRoutesOptions {
  engine: PlayEngine | null;
  store: SessionStore;
  coach: Omit<SessionCoachDeps, 'subject'> | null;
}

export const playRoutes: FastifyPluginAsync<PlayRoutesOptions> = async (
  app,
  { engine, store, coach },
) => {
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
        case 'game.start': {
          if (!engine) return send({ type: 'error', code: 'engine-unavailable' });
          if (current) {
            store.remove(current);
            current = null;
          }
          if (store.full) return send({ type: 'error', code: 'busy' });
          const session = PlaySession.create(message, {
            engine,
            coach: coach && { ...coach, subject: request.ip },
          });
          if (typeof session === 'string') return send({ type: 'error', code: session });
          store.add(session, owner);
          return join(session);
        }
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
