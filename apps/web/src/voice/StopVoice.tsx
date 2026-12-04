import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { stopSpeaking, useSpeaking } from './useSpeech.js';

/** Shown on every screen while the coach is talking. */
export function StopVoice() {
  const { t } = useTranslation();
  const speaking = useSpeaking();
  const cameFrom = useRef<HTMLElement | null>(null);
  if (!speaking) return null;
  return (
    <button
      type="button"
      onFocus={(e) => {
        cameFrom.current = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null;
      }}
      onClick={() => {
        stopSpeaking();
        // The button disappears with the voice: keyboard focus goes back where it was.
        if (cameFrom.current?.isConnected) cameFrom.current.focus();
      }}
      className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-45 flex items-center gap-2 rounded-full bg-stone-900 px-4 py-2.5 text-sm font-semibold text-stone-50 shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:bg-stone-100 dark:text-stone-900"
    >
      <span aria-hidden className="size-2.5 rounded-[2px] bg-current" />
      {t('voice.stop')}
    </button>
  );
}
