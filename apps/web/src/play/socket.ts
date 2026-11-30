import { serverMessageSchema, type ClientMessage, type ServerMessage } from '@sparring/shared';
import { API_BASE } from '../api.js';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

export function playSocketUrl(base = API_BASE, location: Location = window.location): string {
  const absolute = new URL(`${base.replace(/\/$/, '')}/ws/play`, location.href);
  absolute.protocol = absolute.protocol === 'https:' ? 'wss:' : 'ws:';
  return absolute.toString();
}

interface Handlers {
  onMessage: (message: ServerMessage) => void;
  onStatus: (status: ConnectionStatus) => void;
}

/** A WebSocket that reconnects with backoff and queues messages sent while offline. */
export class PlaySocket {
  private ws: WebSocket | null = null;
  private queue: ClientMessage[] = [];
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private readonly url: string,
    private readonly handlers: Handlers,
  ) {}

  connect() {
    this.stopped = false;
    this.handlers.onStatus('connecting');
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.handlers.onStatus('open');
      for (const message of this.queue.splice(0)) ws.send(JSON.stringify(message));
    };
    ws.onmessage = (event) => {
      try {
        const parsed = serverMessageSchema.safeParse(JSON.parse(String(event.data)));
        if (parsed.success) this.handlers.onMessage(parsed.data);
      } catch {
        // Ignore frames that are not JSON.
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.handlers.onStatus('closed');
      if (this.stopped) return;
      const delay = Math.min(10_000, 500 * 2 ** this.attempt++);
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
  }

  send(message: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
    else this.queue.push(message);
  }

  /** Drops queued messages, e.g. a stale resume when the player starts over. */
  clearQueue() {
    this.queue = [];
  }

  close() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
