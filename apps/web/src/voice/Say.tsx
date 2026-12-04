import { useSpeak } from './useSpeech.js';

/** Speaks `text` when it changes, for screens that render conditionally. */
export function Say({ text, channel }: { text: string | null | undefined; channel?: string }) {
  useSpeak(text, { channel });
  return null;
}
