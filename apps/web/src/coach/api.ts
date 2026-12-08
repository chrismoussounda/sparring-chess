import type { CoachStage, CoachStep, CoachTone, Language } from '@sparring/shared';
import { API_BASE } from '../api.js';
import { authHeaders } from '../players/device.js';

export interface AskBody {
  fen: string;
  question: string;
  history: string[];
  lang: Language;
  tone: CoachTone;
  simple?: boolean;
  about?: StudyRef;
}

export interface StudyRef {
  kind: 'trap' | 'idea';
  id: string;
  color?: 'white' | 'black';
}

type AskEvent =
  | { type: 'delta'; text: string }
  | { type: 'stage'; stage: CoachStage }
  | { type: 'done'; text: string; source: string; steps?: CoachStep[] }
  | { type: 'error' };

/** Asks the coach outside a game; `onDelta` gets the answer as it is written. */
export async function askCoach(
  body: AskBody,
  onDelta: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(`${API_BASE}/coach/ask`, {
    method: 'POST',
    // Counts the coach's daily quota for the player rather than the network.
    headers: { 'content-type': 'application/json', ...authHeaders() },
    credentials: 'include',
    body: JSON.stringify(body),
    signal,
  });
  return (await readCoachStream(response, onDelta)).text;
}

/** Reads a coach answer sent as one JSON event per line. */
export async function readCoachStream(
  response: Response,
  onDelta: (text: string) => void,
  onStage?: (stage: CoachStage) => void,
): Promise<{ text: string; source: string; steps?: CoachStep[] }> {
  if (!response.ok || !response.body) throw new Error(`coach ${response.status}`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as AskEvent;
      if (event.type === 'delta') onDelta(event.text);
      if (event.type === 'stage') onStage?.(event.stage);
      if (event.type === 'done') return event;
      if (event.type === 'error') throw new Error('coach error');
    }
  }
  throw new Error('coach stream ended early');
}
