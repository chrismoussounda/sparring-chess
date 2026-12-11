import { pickLanguage } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { coachSettings } from '../coach/settings.js';
import { fetchThreeThings } from '../games/api.js';
import { usePrefs } from '../prefs.js';
import { THREE_MAX_WAIT_MS, threePolling } from './three.js';

/**
 * The just-played game's three things, asked again until the server has stored and analysed it.
 * `gameId` is the play session's id; null while there is nothing stored to wait for.
 */
export function useThreeThings(gameId: string | null) {
  const { i18n } = useTranslation();
  const prefs = usePrefs();
  const lang = pickLanguage([i18n.language]);
  const tone = coachSettings(prefs, i18n.language).tone;
  // Keyed on the game: the page stays mounted across games, so one long wait must not stop the next.
  const [gaveUpOn, setGaveUpOn] = useState<string | null>(null);
  const gaveUp = !!gameId && gaveUpOn === gameId;
  useEffect(() => {
    if (!gameId) return;
    const timer = setTimeout(() => setGaveUpOn(gameId), THREE_MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, [gameId]);
  const query = useQuery({
    // The server keeps one text per language whatever the tone, so the tone is not part of the key.
    queryKey: ['three', gameId, lang],
    queryFn: () => fetchThreeThings(gameId!, lang, tone),
    enabled: !!gameId,
    retry: false,
    refetchInterval: (q) => threePolling(q.state.data, q.state.error, gaveUp),
  });
  const ready = query.data?.status === 'ready' ? query.data : null;
  const waiting = !!gameId && !!threePolling(query.data, query.error, gaveUp);
  return { ready, waiting };
}
