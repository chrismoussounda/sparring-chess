import type { BookExit } from '@sparring/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CoachText } from '../components/CoachText.js';
import { button, primaryButton } from '../components/ui.js';
import { moveNumber } from '../games/review.js';
import { useSan } from '../i18n/useSan.js';
import { answerDrill, fetchGameBook } from './api.js';
import { walkLine } from './tree.js';
import { usePlayerRating } from './rating.js';

/** Below this share of explorer games, the played move counts as out of theory. */
const RARE_SHARE = 0.01;
const MAX_PREPARED = 3;

export function BookExitPanel({ gameId, username }: { gameId: string; username: string }) {
  const { t } = useTranslation();
  const san = useSan();
  const [rating, , ready] = usePlayerRating(username);
  const book = useQuery({
    queryKey: ['game-book', gameId, rating],
    queryFn: () => fetchGameBook(gameId, rating),
    enabled: ready,
  });
  const drill = useMutation({
    mutationFn: ({ exit, color }: { exit: BookExit; color: 'white' | 'black' }) =>
      answerDrill(color, {
        position: exit.position,
        uci: exit.prepared[0]!.uci,
        result: 'missed',
        timeMs: 0,
      }),
  });

  const exit = book.data?.exit;
  if (!book.data || !exit) return null;
  const { color, theory } = book.data;

  const label = (move: { san: string }) => `${moveNumber(exit.ply)}${san(move.san)}`;
  const prepared =
    exit.prepared.slice(0, MAX_PREPARED).map(label).join(', ') +
    (exit.prepared.length > MAX_PREPARED ? '…' : '');
  const mine = (exit.ply % 2 === 1) === (color === 'white');
  const fens = [walkLine(exit.line).chess.fen()];
  const replyLine = mine || !exit.played ? exit.line : [...exit.line, exit.played.uci];

  return (
    <section
      aria-labelledby="book-title"
      className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4"
    >
      <h2 id="book-title" className="text-sm font-semibold">
        {t('book.title')}
      </h2>
      <p className="text-sm">
        {exit.kind === 'stayed' || !exit.played ? (
          t('book.stayed')
        ) : (
          <CoachText
            text={t(`book.${exit.kind}`, { move: label(exit.played), prepared })}
            fens={fens}
          />
        )}
      </p>
      {exit.played && theory && (
        <p className="text-xs text-muted">
          <CoachText
            text={
              theory.games === 0 || theory.share < RARE_SHARE
                ? t('book.rare', { move: label(exit.played) })
                : t('book.theory', {
                    move: label(exit.played),
                    percent: Math.round(theory.share * 100),
                  })
            }
            fens={fens}
          />
        </p>
      )}
      {exit.kind === 'you' &&
        (drill.isSuccess ? (
          <p role="status" className="text-sm text-soft-ink">
            {t('book.drilled')}
          </p>
        ) : (
          <button
            type="button"
            className={primaryButton}
            disabled={drill.isPending}
            onClick={() => drill.mutate({ exit, color })}
          >
            {t('book.drill')}
          </button>
        ))}
      {drill.isError && (
        <p role="alert" className="text-sm text-danger">
          {t('book.drillFailed')}
        </p>
      )}
      {(exit.kind === 'opponent' || exit.kind === 'end') && (
        <Link
          to="/openings"
          search={{ color, line: replyLine.join(',') }}
          className={`${button} text-center`}
        >
          {t('book.prepare')}
        </Link>
      )}
    </section>
  );
}
