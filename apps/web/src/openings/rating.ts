import { ratingBucket, type ImportView, type TimeClass } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { fetchGames } from '../players/api.js';
import { usePlayer } from '../players/usePlayer.js';

const DEFAULT_RATING = 1200;
const PREFERRED: TimeClass[] = ['rapid', 'blitz', 'classical', 'bullet', 'daily'];

/** The player's rating on chess.com or Lichess, from their profile there, rapid first. */
export function siteRating(imports: readonly ImportView[]): number | null {
  for (const timeClass of PREFERRED) {
    for (const source of imports) {
      const rating = source.ratings?.[timeClass];
      if (rating !== undefined) return rating;
    }
  }
  return null;
}

/** The player's rating group for explorer frequencies: their site rating, else their latest online game. */
export function usePlayerRating(username: string) {
  const player = usePlayer(username);
  const [chosen, setRating] = useState<number | null>(null);
  const [fromGames, setFromGames] = useState<{ rating: number | null } | null>(null);
  const fromSite = player.data ? siteRating(player.data.imports) : null;
  const needGames = player.isFetched && !fromSite;
  useEffect(() => {
    if (!needGames) return;
    let live = true;
    fetchGames(username)
      .then((games) => {
        // A game against Sparring carries no rating of the player's own.
        const last = games.find((g) => g.source === 'chesscom' || g.source === 'lichess');
        const value = last && (last.myColor === 'white' ? last.whiteRating : last.blackRating);
        if (live) setFromGames({ rating: value ? ratingBucket(value) : null });
      })
      .catch(() => live && setFromGames({ rating: null }));
    return () => {
      live = false;
    };
  }, [username, needGames]);
  const rating =
    chosen ?? (fromSite ? ratingBucket(fromSite) : (fromGames?.rating ?? DEFAULT_RATING));
  const ready = Boolean(fromSite) || fromGames !== null;
  return [rating, setRating, ready] as const;
}
