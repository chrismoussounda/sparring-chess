import {
  learnSyncSchema,
  type LearnSyncResult,
  type QueuedLessonAttempt,
  type QueuedVisionScore,
} from '@sparring/shared';
import { API_BASE } from '../api.js';
import { authHeaders, getDevice } from '../players/device.js';
import { readStorage, removeStorage, writeStorage } from '../storage.js';
import { onReturn } from '../onReturn.js';

export const learnOutboxKey = (handle: string) => `sparring.offlineLearn.${handle}`;

interface Queue {
  lessons: QueuedLessonAttempt[];
  vision: QueuedVisionScore[];
}

const EMPTY: Queue = { lessons: [], vision: [] };

const lessonItem = learnSyncSchema.shape.lessons.unwrap().element;
const visionItem = learnSyncSchema.shape.vision.unwrap().element;

/** One item that no longer reads (an older app version, a damaged write) drops alone. */
function readQueue(handle: string): Queue {
  let stored: unknown;
  try {
    stored = JSON.parse(readStorage(learnOutboxKey(handle)) ?? '{}');
  } catch {
    return EMPTY;
  }
  const raw = (stored ?? {}) as { lessons?: unknown; vision?: unknown };
  return { lessons: valid(raw.lessons, lessonItem), vision: valid(raw.vision, visionItem) };
}

function valid<T>(
  list: unknown,
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } },
): T[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function writeQueue(handle: string, queue: Queue) {
  if (queue.lessons.length === 0 && queue.vision.length === 0) {
    removeStorage(learnOutboxKey(handle));
  } else {
    writeStorage(
      learnOutboxKey(handle),
      JSON.stringify({ lessons: queue.lessons.slice(-50), vision: queue.vision.slice(-100) }),
    );
  }
}

export function pendingLearn(handle: string): number {
  const queue = readQueue(handle);
  return queue.lessons.length + queue.vision.length;
}

// The id stays with the run through every resend, so the server counts it once.
export function queueLessonAttempt(handle: string, attempt: QueuedLessonAttempt) {
  const queue = readQueue(handle);
  const run = { ...attempt, syncId: attempt.syncId ?? crypto.randomUUID() };
  writeQueue(handle, { ...queue, lessons: [...queue.lessons, run] });
}

export function queueVisionScore(handle: string, score: Omit<QueuedVisionScore, 'syncId'>) {
  const queue = readQueue(handle);
  const play = { ...score, syncId: crypto.randomUUID() };
  writeQueue(handle, { ...queue, vision: [...queue.vision, play] });
}

const RETRY_STATUSES = new Set([401, 408, 429]);

/** A failure worth keeping the run for: no network, a server error, a rate limit. */
export const worthRetrying = (status: number | null) =>
  status === null || status >= 500 || RETRY_STATUSES.has(status);

let flushing: Promise<number> | null = null;

/**
 * Sends this player's queued runs in one request. Once the server answers, even with a refusal,
 * they leave the queue; runs queued while the request was out stay. Returns how many it took.
 */
export function flushLearnOutbox(fetcher: typeof fetch = fetch): Promise<number> {
  flushing ??= send(fetcher).finally(() => {
    flushing = null;
  });
  return flushing;
}

async function send(fetcher: typeof fetch): Promise<number> {
  const handle = getDevice()?.username;
  if (!handle) return 0;
  const queue = readQueue(handle);
  if (queue.lessons.length === 0 && queue.vision.length === 0) return 0;
  let response: Response;
  try {
    response = await fetcher(`${API_BASE}/learn/sync`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders() },
      credentials: 'include',
      body: JSON.stringify(queue),
    });
  } catch {
    return 0;
  }
  if (worthRetrying(response.status)) return 0;
  const sent = new Set([...queue.lessons, ...queue.vision].map((item) => JSON.stringify(item)));
  const now = readQueue(handle);
  writeQueue(handle, {
    lessons: now.lessons.filter((item) => !sent.has(JSON.stringify(item))),
    vision: now.vision.filter((item) => !sent.has(JSON.stringify(item))),
  });
  if (!response.ok) return 0;
  try {
    const taken = (await response.json()) as LearnSyncResult;
    return taken.lessons + taken.vision;
  } catch {
    return 0;
  }
}

/** Sends the queue now and again each time the browser comes back online. */
export function startLearnOutbox(onSent?: () => void) {
  const flush = () =>
    void flushLearnOutbox().then((sent) => {
      if (sent > 0) onSent?.();
    });
  flush();
  onReturn(flush);
}
