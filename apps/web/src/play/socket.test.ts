import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlaySocket } from './socket.js';

class FakeWebSocket {
  static readonly OPEN = 1;
  static last: FakeWebSocket | undefined;
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() {
    FakeWebSocket.last = this;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {}
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PlaySocket', () => {
  it('sends queued messages once open', () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const socket = new PlaySocket('ws://test', { onMessage: () => {}, onStatus: () => {} });
    socket.connect();
    socket.send({ type: 'resign' });
    FakeWebSocket.last?.open();
    expect(FakeWebSocket.last?.sent).toEqual([{ type: 'resign' }]);
  });

  it('reports the connection open before flushing, so the queue can be replaced', () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const socket: PlaySocket = new PlaySocket('ws://test', {
      onMessage: () => {},
      onStatus: (status) => {
        if (status !== 'open') return;
        socket.clearQueue();
        socket.send({ type: 'game.resume', gameId: 'g1' });
      },
    });
    socket.connect();
    socket.send({ type: 'move', uci: 'e2e4' });
    FakeWebSocket.last?.open();
    expect(FakeWebSocket.last?.sent).toEqual([{ type: 'game.resume', gameId: 'g1' }]);
  });
});
