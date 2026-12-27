import { APP_VERSION } from '@sparring/shared';
import { useEffect } from 'react';
import { isDesktopApp } from './desktopUpdate.js';
import { notesBetween } from './notes.js';
import notes from './notes.json';
import { markSeen, useSeenVersion } from './seen.js';

/** The news of this version, until the player has seen them. */
export function useWhatsNew() {
  const seen = useSeenVersion();
  const news = notesBetween(notes, seen, APP_VERSION);
  const nothing = seen !== APP_VERSION && news.length === 0;
  useEffect(() => {
    if (nothing) markSeen();
  }, [nothing]);
  return {
    news,
    /** On the desktop the player has just installed the version: its news open by themselves. */
    opensAlone: isDesktopApp(),
    markSeen,
  };
}
