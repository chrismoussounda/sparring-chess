import type { Language } from '@sparring/shared';
import type { NaturalReader } from './natural.js';
import { speakableText } from './spoken.js';

export interface SpeakerSettings {
  rate: number;
  volume: number;
  voiceUri: (lang: Language) => string;
}

export interface SpeakOptions {
  lang: Language;
  /** A new message replaces what is queued or playing on the same channel. */
  channel?: string;
}

interface Item {
  text: string;
  lang: Language;
  channel: string;
}

const LOCALES: Record<Language, string> = { en: 'en-US', fr: 'fr-FR' };

/**
 * Chrome stops reading a long utterance after about 15 seconds, so text is cut at sentence
 * ends into pieces short enough to finish. A dot between digits ("+0.4") is not a sentence end:
 * cut there, the pieces are rejoined as "+0. 4".
 */
export function chunks(text: string, max = 180): string[] {
  const sentences = text.match(/(?:[^.!?…\n]|(?<=\d)\.(?=\d))+(?:[.!?…]+|\n|$)/g) ?? [text];
  const out: string[] = [];
  let piece = '';
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (piece && piece.length + sentence.length + 1 > max) {
      out.push(piece);
      piece = sentence;
    } else {
      piece = piece ? `${piece} ${sentence}` : sentence;
    }
  }
  if (piece) out.push(piece);
  return out;
}

export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  lang: Language,
  uri: string,
): SpeechSynthesisVoice | undefined {
  const own = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
  return (
    own.find((v) => v.voiceURI === uri) ??
    own.find((v) => v.lang === LOCALES[lang] && v.default) ??
    own.find((v) => v.lang === LOCALES[lang]) ??
    own[0]
  );
}

export function voicesFor(voices: readonly SpeechSynthesisVoice[], lang: Language) {
  return voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
}

/**
 * Speaks one utterance at a time from its own queue, so a channel's stale messages can be
 * dropped without cutting off the others.
 */
export function createSpeaker(
  synth: SpeechSynthesis,
  Utterance: typeof SpeechSynthesisUtterance,
  settings: () => SpeakerSettings,
  natural?: NaturalReader,
) {
  let queue: Item[] = [];
  let last: Item | null = null;
  let current: { item: Item; stop: () => void } | null = null;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  function next() {
    const item = current ? undefined : queue.shift();
    if (item && natural?.ready()) readNaturally(item, natural);
    else if (item) readOnDevice(item);
    notify();
  }

  function readNaturally(item: Item, reader: NaturalReader) {
    const { rate, volume } = settings();
    const stop = reader.read(
      item.text,
      item.lang,
      { rate, volume },
      {
        started() {
          const following = queue[0];
          if (following) reader.prepare(following.text, following.lang);
        },
        ended() {
          current = null;
          next();
        },
        interrupted() {
          cancel(item.channel);
          next();
        },
        failed: () => readOnDevice(item),
      },
    );
    current = { item, stop };
  }

  function readOnDevice(item: Item) {
    const { rate, volume, voiceUri } = settings();
    const utterance = new Utterance(item.text);
    utterance.lang = LOCALES[item.lang];
    const voice = pickVoice(synth.getVoices(), item.lang, voiceUri(item.lang));
    if (voice) utterance.voice = voice;
    utterance.rate = rate;
    utterance.volume = volume;
    const reading = { item, stop: () => synth.cancel() };
    const done = () => {
      if (current !== reading) return;
      current = null;
      next();
    };
    utterance.onend = done;
    utterance.onerror = done;
    current = reading;
    synth.speak(utterance);
  }

  function cancel(channel?: string) {
    queue = channel === undefined ? [] : queue.filter((item) => item.channel !== channel);
    if (current && (channel === undefined || current.item.channel === channel)) {
      const { stop } = current;
      current = null;
      stop();
    }
  }

  function speak(text: string, { lang, channel = 'coach' }: SpeakOptions) {
    last = { text, lang, channel };
    cancel(channel);
    for (const piece of chunks(speakableText(text, lang))) {
      queue.push({ text: piece, lang, channel });
    }
    next();
  }

  return {
    speak,
    /** Says the last message again; false when nothing was said yet. */
    repeat(): boolean {
      if (last) speak(last.text, last);
      return !!last;
    },
    stop(channel?: string) {
      cancel(channel);
      next();
    },
    speaking: () => current !== null,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type Speaker = ReturnType<typeof createSpeaker>;
