import type { Heard } from './recognition.js';

const QUICK_SILENCE_MS = 250;
const QUICK_SILENCES = 3;

/**
 * What a hands-free session's end means for the next one. A silence restarts listening quietly,
 * but a microphone that keeps stopping at once (or fails) pauses hands-free instead of looping.
 */
export function afterHandsFree(
  quickSilences: number,
  heard: Heard,
): { quickSilences: number; pause: boolean } {
  if (heard.kind !== 'silence') return { quickSilences: 0, pause: heard.kind === 'error' };
  const quick = heard.ms < QUICK_SILENCE_MS ? quickSilences + 1 : 0;
  return quick >= QUICK_SILENCES
    ? { quickSilences: 0, pause: true }
    : { quickSilences: quick, pause: false };
}
