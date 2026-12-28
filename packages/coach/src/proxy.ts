import type { CoachProxyLine, CoachProxyRequest } from '@sparring/shared';
import type { CoachModel, CoachReply } from './client.js';

export interface ProxyModelOptions {
  url: string;
  /** The model names this coach was given; each is sent as its tier, the server picks the model. */
  models: { fast: string; deep: string };
  /** The account's credentials, read for each call since the user may sign in or out meanwhile. */
  headers: () => Record<string, string> | Promise<Record<string, string>>;
  fetch?: typeof globalThis.fetch;
}

export class CoachProxyError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** The server's own word for it, e.g. `player-limit`. */
    readonly reason?: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

/** A coach model that runs on the Sparring server, on the account's quota. */
export function proxyModel({
  url,
  models,
  headers,
  fetch = globalThis.fetch,
}: ProxyModelOptions): CoachModel {
  return {
    async complete({ model, system, prompt, effort, format }, onText) {
      const body: CoachProxyRequest = {
        tier: model === models.deep ? 'deep' : 'fast',
        system,
        prompt,
        effort,
        ...(format && { format }),
      };
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await headers()) },
        body: JSON.stringify(body),
      });
      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        const seconds = Number(response.headers.get('retry-after'));
        throw new CoachProxyError(
          `coach proxy answered ${response.status}`,
          response.status,
          body?.error,
          seconds > 0 ? seconds * 1000 : undefined,
        );
      }
      let reply: CoachReply | null = null;
      const read = (line: string) => {
        if (!line.trim()) return;
        const parsed = JSON.parse(line) as CoachProxyLine;
        if ('delta' in parsed) onText?.(parsed.delta);
        else if ('reply' in parsed) reply = parsed.reply;
        else throw new CoachProxyError(parsed.error);
      };
      const decoder = new TextDecoder();
      let buffered = '';
      for await (const chunk of response.body) {
        buffered += decoder.decode(chunk, { stream: true });
        const lines = buffered.split('\n');
        buffered = lines.pop()!;
        lines.forEach(read);
      }
      read(buffered + decoder.decode());
      if (!reply) throw new CoachProxyError('coach proxy ended without a reply');
      return reply;
    },
  };
}
