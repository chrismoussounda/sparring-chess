import type { GameListItem } from '@sparring/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { outcomeOf, type Outcome } from '../games/outcome.js';
import { fetchGames, GAMES_PAGE } from '../players/api.js';
import { button, card, heading } from './ui.js';

const OUTCOME_STYLE: Record<Outcome, string> = {
  win: 'bg-accent text-accent-ink',
  loss: 'bg-danger text-surface',
  draw: 'bg-muted text-surface',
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
    <section aria-labelledby="games-title" className={card}>
      <h2 id="games-title" className={heading}>
        {t('games.title')}
      </h2>
      {games.isSuccess && list.length === 0 && (
        <p className="text-sm text-muted">{t('games.empty')}</p>
      )}
      <ul className="-mx-2 grid grid-cols-1 gap-x-6 gap-y-1 lg:grid-cols-2">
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
      className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-soft"
    >
      <abbr
        title={t(`games.${outcome}`)}
        className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold no-underline ${OUTCOME_STYLE[outcome]}`}
      >
        {t(`games.${outcome}`).charAt(0)}
      </abbr>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {t('games.vs', { opponent: game[opponentColor] })}
          {opponentRating !== null && (
            <span className="font-normal text-muted"> ({opponentRating})</span>
          )}
        </p>
        <p className="truncate text-xs text-muted">
          {new Date(game.playedAt).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}
          {game.timeClass && ` · ${t(`timeClasses.${game.timeClass}`)}`}
          {game.openingName && ` · ${game.openingName}`}
        </p>
        {game.firstOnline && (
          <p className="truncate text-xs font-medium text-soft-ink">{t('games.firstOnline')}</p>
        )}
      </div>
      <div className="shrink-0 text-right text-xs">
        {done ? (
          <>
            {accuracy !== null && (
              <p className="font-semibold">
                {t('games.accuracy', { value: Math.round(accuracy) })}
              </p>
            )}
            <p className="text-muted">{t('games.mistakes', { count: game.mistakes })}</p>
          </>
        ) : (
          <p className="text-muted">{t(`games.status.${game.analysisStatus}`)}</p>
        )}
      </div>
    </Link>
  );
}
