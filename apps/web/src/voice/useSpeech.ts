import { NATURAL_VOICES, pickLanguage, type Language } from '@sparring/shared';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../players/api.js';
import { getPrefs, setPrefs, usePrefs } from '../prefs.js';
import { fetchSpeech } from './api.js';
import { createNaturalReader } from './natural.js';
import { createSpeaker, voicesFor, type Speaker } from './speaker.js';

export const speechSupported =
  typeof window !== 'undefined' &&
  'speechSynthesis' in window &&
  typeof SpeechSynthesisUtterance !== 'undefined';

let speaker: Speaker | null = null;
let natural: ReturnType<typeof createNaturalReader> | null = null;

function getSpeaker(): Speaker | null {
  if (!speechSupported) return null;
  if (!speaker) {
    natural = createNaturalReader({
      fetchSpeech: (request, signal) =>
        fetchSpeech(request, signal).catch((err: unknown) => {
          // Signed out, or a server without this voice: Settings no longer offers to turn it off.
          if (err instanceof ApiError && [401, 404].includes(err.status)) {
            setPrefs({ voiceNatural: '' });
          }
          throw err;
        }),
      voice: () => NATURAL_VOICES.find((name) => name === getPrefs().voiceNatural) ?? null,
      audio: new Audio(),
    });
    speaker = createSpeaker(
      window.speechSynthesis,
      SpeechSynthesisUtterance,
      () => {
        const prefs = getPrefs();
        return {
          rate: prefs.voiceRate,
          volume: prefs.voiceVolume,
          voiceUri: (lang) => (lang === 'fr' ? prefs.voiceFr : prefs.voiceEn),
        };
      },
      natural,
    );
    for (const tap of ['pointerup', 'click', 'keydown']) {
      window.addEventListener(tap, () => natural?.unlock(), { capture: true, passive: true });
    }
    // Some browsers keep reading the old page's queue after a reload.
    window.speechSynthesis.cancel();
    window.addEventListener('pagehide', () => speaker?.stop());
  }
  return speaker;
}

/** Says `text` aloud when the coach voice is on. `force` is for the settings' sample. */
export function speak(text: string, options: { lang: Language; channel?: string }, force = false) {
  if (!force && !getPrefs().voice) return;
  const current = getSpeaker();
  if (force) natural?.resume();
  current?.speak(text, options);
}

/** Says the last message again; false when the voice has said nothing yet. */
export function repeatSpeech(): boolean {
  return getSpeaker()?.repeat() ?? false;
}

export function stopSpeaking(channel?: string) {
  speaker?.stop(channel);
}

const noSubscription = () => () => undefined;

export function useSpeaking(): boolean {
  const current = getSpeaker();
  return useSyncExternalStore(
    current?.subscribe ?? noSubscription,
    () => current?.speaking() ?? false,
  );
}

let voiceList: SpeechSynthesisVoice[] = [];

function subscribeVoices(listener: () => void) {
  if (!speechSupported) return () => undefined;
  const update = () => {
    voiceList = window.speechSynthesis.getVoices();
    listener();
  };
  window.speechSynthesis.addEventListener('voiceschanged', update);
  update();
  return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
}

/** The installed voices for a language; browsers load the list after the page starts. */
export function useVoices(lang: Language): SpeechSynthesisVoice[] {
  const all = useSyncExternalStore(subscribeVoices, () => voiceList);
  return voicesFor(all, lang);
}

/**
 * Speaks each new value of `text` once. Pass the text only when it is complete (not while it
 * streams). When it turns empty, what it said is stale and stops. With `skipInitial`, the value
 * present on mount (e.g. restored after a reload) stays silent.
 */
export function useSpeak(
  text: string | null | undefined,
  { channel = 'coach', skipInitial = false }: { channel?: string; skipInitial?: boolean } = {},
) {
  const { i18n } = useTranslation();
  const { voice } = usePrefs();
  const spoken = useRef(skipInitial ? text : null);
  useEffect(() => {
    if (text === spoken.current) return;
    if (!text) {
      if (spoken.current) stopSpeaking(channel);
      spoken.current = null;
      return;
    }
    spoken.current = text;
    if (voice) speak(text, { lang: pickLanguage([i18n.language]), channel });
  }, [text, voice, channel, i18n.language]);
}
