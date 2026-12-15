import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useDesktop } from '../hooks/useMedia.js';
import { useMicSlot } from './micSlot.js';
import { stopSpeaking, useSpeaking } from './useSpeech.js';

export function StopVoice() {
  const { t } = useTranslation();
  const speaking = useSpeaking();
  const cameFrom = useRef<HTMLElement | null>(null);
  // A phone action bar sits above the navigation: the pill goes above it, like the mic's notes.
  const slot = useMicSlot();
  const desktop = useDesktop();
  const raised = !!slot && !desktop;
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
      className={`fixed right-4 z-45 md:bottom-[calc(1rem+var(--guide-h,0px))] ${raised ? 'bottom-[calc(max(var(--nav-h),env(safe-area-inset-bottom))+4.75rem+var(--guide-h,0px))]' : 'bottom-[calc(max(var(--nav-h),env(safe-area-inset-bottom))+0.75rem+var(--guide-h,0px))]'} flex items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-page shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
    >
      <span aria-hidden className="size-2.5 rounded-[2px] bg-current" />
      {t('voice.stop')}
    </button>
  );
}
