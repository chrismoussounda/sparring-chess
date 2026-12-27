import type { Language, NaturalVoice, SpeechRequest } from '@sparring/shared';

export interface NaturalEvents {
  started: () => void;
  ended: () => void;
  /** Something outside the page paused it: a headset button, a call. */
  interrupted: () => void;
  failed: () => void;
}

/** Reads one piece of text; `failed` hands it to the device's own voice. */
export interface NaturalReader {
  ready(): boolean;
  /** Fetches a piece early, so that it follows the one playing without a gap. */
  prepare(text: string, lang: Language): void;
  /** Returns how to stop it; once stopped, nothing more is reported. */
  read(
    text: string,
    lang: Language,
    sound: { rate: number; volume: number },
    on: NaturalEvents,
  ): () => void;
}

const PAUSE_MS = 60_000;
const TIMEOUT_MS = 5000;
const KEPT = 20;
/** Messages replace each other quickly while a player clicks through a game: those cost nothing. */
const SETTLE_MS = 250;

/** A WAV header and 10 ms of silence. */
const SILENCE = `data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0Ya${'A'.repeat(218)}`;

const refused = (err: unknown) => err instanceof Error && err.name === 'NotAllowedError';

export function createNaturalReader({
  fetchSpeech,
  voice,
  audio,
  now = Date.now,
}: {
  fetchSpeech: (request: SpeechRequest, signal: AbortSignal) => Promise<Blob>;
  /** The chosen natural voice; null while the device's voice reads. */
  voice: () => NaturalVoice | null;
  audio: HTMLAudioElement;
  now?: () => number;
}): NaturalReader & { resume(): void; unlock(): void } {
  const kept = new Map<string, Promise<Blob>>();
  let pausedUntil = 0;
  let unlocked = false;
  let stopCurrent: () => void = () => undefined;
  const keyOf = (text: string, lang: Language, name: NaturalVoice) => `${name}:${lang}:${text}`;

  function load(text: string, lang: Language, name: NaturalVoice) {
    const key = keyOf(text, lang, name);
    const found = kept.get(key);
    if (found) return found;
    const speech = fetchSpeech({ text, lang, voice: name }, AbortSignal.timeout(TIMEOUT_MS));
    kept.set(key, speech);
    speech.catch(() => kept.delete(key));
    if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
    return speech;
  }

  return {
    ready: () => unlocked && voice() !== null && now() >= pausedUntil,
    prepare(text, lang) {
      const name = voice();
      if (name) void load(text, lang, name).catch(() => undefined);
    },
    read(text, lang, { rate, volume }, { started, ended, interrupted, failed }) {
      stopCurrent();
      let active = true;
      let url: string | null = null;
      const release = () => {
        active = false;
        audio.onended = null;
        audio.onerror = null;
        audio.onpause = null;
        audio.pause();
        if (url) URL.revokeObjectURL(url);
      };
      const fail = (err: unknown) => {
        if (!active) return;
        release();
        // Offline or over the quota, the next pieces would each wait for the same failure.
        if (refused(err)) unlocked = false;
        else pausedUntil = now() + PAUSE_MS;
        failed();
      };
      const start = async () => {
        const name = voice()!;
        if (!kept.has(keyOf(text, lang, name))) {
          await new Promise((done) => setTimeout(done, SETTLE_MS));
          if (!active) return;
        }
        const speech = await load(text, lang, name);
        if (!active) return;
        url = URL.createObjectURL(speech);
        audio.onended = () => {
          release();
          ended();
        };
        audio.onerror = fail;
        audio.src = url;
        // Loading a source puts playbackRate back to the default one.
        audio.defaultPlaybackRate = rate;
        audio.playbackRate = rate;
        audio.volume = volume;
        await audio.play();
        if (!active) return;
        audio.onpause = () => {
          // Also sent just before `ended`.
          if (audio.ended || !audio.paused) return;
          release();
          interrupted();
        };
        started();
      };
      start().catch(fail);
      stopCurrent = () => {
        if (active) release();
      };
      return stopCurrent;
    },
    /**
     * To call during a tap: browsers let an element play later, on its own, only once a tap has
     * played it (Safari) or the page has been tapped (Chrome).
     */
    unlock() {
      if (unlocked || !voice()) return;
      unlocked = true;
      audio.src = SILENCE;
      audio.play().catch((err: unknown) => {
        if (refused(err)) unlocked = false;
      });
    },
    /** Tries again at once, without waiting out the last failure. */
    resume() {
      pausedUntil = 0;
    },
  };
}
