import type { GameListItem } from '@sparring/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { outcomeOf, type Outcome } from '../games/outcome.js';
import { fetchGames, GAMES_PAGE } from '../players/api.js';
import { button } from './ui.js';

const OUTCOME_STYLE: Record<Outcome, string> = {
  win: 'bg-emerald-600 text-white',
  loss: 'bg-red-600 text-white',
  draw: 'bg-stone-400 text-white dark:bg-stone-600',
};

export function GameList({ username, refreshKey }: { username: string; refreshKey: number }) {
  const { t } = useTranslation();
  const games = useInfiniteQuery({
    queryKey: ['games', username, refreshKey],
    queryFn: ({ pageParam }) => fetchGames(username, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => (page.length < GAMES_PAGE ? undefined : page.at(-1)?.playedAt),
  });
  const list = games.data?.pages.flat() ?? [];

  return (
    <section aria-labelledby="games-title" className="flex flex-col gap-2">
      <h2 id="games-title" className="font-semibold">
        {t('games.title')}
      </h2>
      {games.isSuccess && list.length === 0 && (
        <p className="text-sm text-stone-500">{t('games.empty')}</p>
      )}
      <ul className="flex flex-col divide-y divide-stone-200 dark:divide-stone-800">
        {list.map((game) => (
          <li key={game.id}>
            <GameRow game={game} />
          </li>
        ))}
      </ul>
      {games.hasNextPage && (
        <button
          type="button"
          className={button}
          disabled={games.isFetchingNextPage}
          onClick={() => void games.fetchNextPage()}
        >
          {t('games.more')}
        </button>
      )}
    </section>
  );
}

function GameRow({ game }: { game: GameListItem }) {
  const { t, i18n } = useTranslation();
  const outcome = outcomeOf(game);
  const opponentColor = game.myColor === 'white' ? 'black' : 'white';
  const opponentRating = game.myColor === 'white' ? game.blackRating : game.whiteRating;
  const accuracy = game.accuracy[game.myColor];
  const done = game.analysisStatus === 'done';

  return (
    <Link
      to="/games/$id"
      params={{ id: game.id }}
      className="flex items-center gap-3 py-2 hover:bg-stone-100 dark:hover:bg-stone-900"
    >
      <abbr
        title={t(`games.${outcome}`)}
        className={`flex size-7 shrink-0 items-center justify-center rounded text-xs font-bold no-underline ${OUTCOME_STYLE[outcome]}`}
      >
        {t(`games.${outcome}`).charAt(0)}
      </abbr>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {t('games.vs', { opponent: game[opponentColor] })}
          {opponentRating !== null && (
            <span className="font-normal text-stone-500"> ({opponentRating})</span>
          )}
        </p>
        <p className="truncate text-xs text-stone-500">
          {new Date(game.playedAt).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}
          {game.timeClass && ` · ${t(`timeClasses.${game.timeClass}`)}`}
          {game.openingName && ` · ${game.openingName}`}
        </p>
      </div>
      <div className="shrink-0 text-right text-xs">
        {done ? (
          <>
            {accuracy !== null && (
              <p className="font-semibold">
                {t('games.accuracy', { value: Math.round(accuracy) })}
              </p>
            )}
            <p className="text-stone-500">{t('games.mistakes', { count: game.mistakes })}</p>
          </>
        ) : (
          <p className="text-stone-500">{t(`games.status.${game.analysisStatus}`)}</p>
        )}
      </div>
    </Link>
  );
}
