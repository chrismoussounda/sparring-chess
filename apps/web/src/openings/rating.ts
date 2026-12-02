import { ratingBucket } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { fetchGames } from '../players/api.js';

const DEFAULT_RATING = 1200;

/** The player's rating group in their latest game, for explorer frequencies. */
export function usePlayerRating(username: string) {
  const [rating, setRating] = useState(DEFAULT_RATING);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    fetchGames(username)
      .then((games) => {
        const last = games[0];
        const value = last && (last.myColor === 'white' ? last.whiteRating : last.blackRating);
        if (live && value) setRating(ratingBucket(value));
      })
      .catch(() => undefined)
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [username]);
  return [rating, setRating, ready] as const;
}
