import type { Language } from '@sparring/shared';

// The Web Speech recognition API is not in TypeScript's DOM types, and its on-device part
// (available, install, processLocally, phrases) is new in Chrome: everything here is optional.
interface RecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  phrases?: unknown[];
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface OnDeviceOptions {
  langs: string[];
  processLocally: boolean;
}

export interface RecognitionCtor {
  new (): Recognition;
  available?: (options: OnDeviceOptions) => Promise<string>;
  install?: (options: OnDeviceOptions) => Promise<boolean>;
}

type PhraseCtor = new (phrase: string, boost: number) => unknown;

interface SpeechWindow {
  SpeechRecognition?: RecognitionCtor;
  webkitSpeechRecognition?: RecognitionCtor;
  SpeechRecognitionPhrase?: PhraseCtor;
}

export function recognitionCtor(win: object = globalThis): RecognitionCtor | null {
  const w = win as SpeechWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const RECOGNITION_LANG: Record<Language, string> = { en: 'en-US', fr: 'fr-FR' };

export type OnDevice = 'available' | 'downloadable' | 'downloading' | 'unavailable';

/** Whether this browser can recognise `lang` without sending the audio anywhere. */
export async function onDeviceStatus(ctor: RecognitionCtor, lang: Language): Promise<OnDevice> {
  if (!ctor.available) return 'unavailable';
  try {
    const status = await ctor.available({ langs: [RECOGNITION_LANG[lang]], processLocally: true });
    return status === 'available' || status === 'downloadable' || status === 'downloading'
      ? status
      : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/** Downloads the language pack; browsers only allow it from a click. */
export async function installOnDevice(ctor: RecognitionCtor, lang: Language): Promise<boolean> {
  if (!ctor.install) return false;
  try {
    return await ctor.install({ langs: [RECOGNITION_LANG[lang]], processLocally: true });
  } catch {
    return false;
  }
}

export type Heard =
  | { kind: 'heard'; alternatives: string[] }
  /** `ms`: how long the microphone listened before giving up. */
  | { kind: 'silence'; ms: number }
  | { kind: 'error'; error: string };

export interface Listening {
  result: Promise<Heard>;
  /** Stops listening and keeps what was said so far. */
  stop(): void;
  /** Stops listening and drops it. */
  abort(): void;
}

/**
 * Listens for one phrase. `phrases` bias recognition towards the moves that can be played; only
 * on-device recognition takes them (online recognition fails with `phrases-not-supported`).
 */
export function listen(
  ctor: RecognitionCtor,
  { lang, local, phrases = [] }: { lang: Language; local: boolean; phrases?: string[] },
  win: object = globalThis,
): Listening {
  const recognition = new ctor();
  recognition.lang = RECOGNITION_LANG[lang];
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 5;
  if (local) {
    recognition.processLocally = true;
    const Phrase = (win as SpeechWindow).SpeechRecognitionPhrase;
    if (Phrase && phrases.length) recognition.phrases = phrases.map((p) => new Phrase(p, 5));
  }

  const result = new Promise<Heard>((resolve) => {
    const started = Date.now();
    let heard: Heard | null = null;
    recognition.onresult = (event) => {
      const first = event.results[0];
      const alternatives = first
        ? Array.from(first, (a) => a.transcript.trim()).filter(Boolean)
        : [];
      if (alternatives.length) heard = { kind: 'heard', alternatives };
    };
    recognition.onerror = (event) => {
      // "no-speech" and "aborted" are a silence, not a failure to report.
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        heard = { kind: 'error', error: event.error };
      }
    };
    recognition.onend = () => resolve(heard ?? { kind: 'silence', ms: Date.now() - started });
  });

  try {
    recognition.start();
  } catch {
    return { result: Promise.resolve({ kind: 'error', error: 'start' }), stop() {}, abort() {} };
  }
  return { result, stop: () => recognition.stop(), abort: () => recognition.abort() };
}
