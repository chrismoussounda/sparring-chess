import { sessionTotals, SESSION_SIZE, type PuzzleSessionItem } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDuration } from '../games/clock.js';
import { motifName } from '../i18n/motifs.js';
import { lichessThemes, puzzleIdeas } from '../puzzles/ideas.js';
import { sessionRounds, type Result, type Round } from '../puzzles/rounds.js';
import { relativeTime } from '../puzzles/time.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { button, primaryButton } from './ui.js';

const COLORS: Record<Result, string> = {
  firstTry: 'bg-emerald-600 dark:bg-emerald-500',
  hints: 'bg-amber-500 dark:bg-amber-400',
  failed: 'bg-red-600 dark:bg-red-500',
  thenSolved: 'bg-red-600 dark:bg-red-500 ring-2 ring-inset ring-emerald-300',
};

function resultLabel(t: TFunction, round: Round) {
  return round.result === 'hints'
    ? t('puzzles.session.row.hints', { count: round.item.hints })
    : t(`puzzles.session.row.${round.result}`);
}

export function SessionStrip({
  attempts,
  current,
  onEnd,
}: {
  attempts: readonly PuzzleSessionItem[];
  current: string;
  onEnd: () => void;
}) {
  const { t } = useTranslation();
  const rounds = sessionRounds(attempts);
  const slots = Math.max(SESSION_SIZE, rounds.length);
  // A puzzle failed earlier in the session comes back in its own slot.
  const seen = rounds.findIndex((round) => round.item.puzzleId === current);
  const index = seen === -1 ? rounds.length : seen;
  return (
    <div className="flex items-center gap-2 text-sm text-stone-500">
      <span className="shrink-0">
        {t('puzzles.session.progress', {
          current: Math.min(index + 1, slots),
          total: slots,
        })}
      </span>
      <ol className="flex min-w-0 flex-1 gap-0.5" aria-hidden>
        {Array.from({ length: slots }, (_, i) => {
          const round = rounds[i];
          return (
            <li
              key={i}
              title={round && resultLabel(t, round)}
              className={`h-2 flex-1 rounded-sm ${round ? COLORS[round.result] : 'bg-stone-200 dark:bg-stone-800'} ${i === index ? 'outline outline-2 outline-offset-1 outline-sky-500' : ''}`}
            />
          );
        })}
      </ol>
      {rounds.length > 0 && (
        <button type="button" className="shrink-0 underline" onClick={onEnd}>
          {t('puzzles.session.end')}
        </button>
      )}
    </div>
  );
}

export function SessionSummary({
  attempts,
  waiting,
  lichess,
  username,
  onMore,
}: {
  attempts: readonly PuzzleSessionItem[];
  waiting: { review: number; unseen: number };
  /** Lichess puzzles can always fill another session. */
  lichess: boolean;
  username: string;
  onMore: () => void;
}) {
  const { t, i18n } = useTranslation();
  const shortDate = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, { dateStyle: 'medium' });
  const totals = sessionTotals(attempts);
  const rounds = sessionRounds(attempts);
  const ideas = new Map<string, number>();
  for (const round of rounds) {
    if (round.result === 'firstTry') continue;
    for (const motif of puzzleIdeas(round.item.motifs, round.item.source)) {
      ideas.set(motif, (ideas.get(motif) ?? 0) + 1);
    }
  }
  const toWork = [...ideas]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([motif, count]) =>
      count > 1 ? `${motifName(t, motif)} (${count})` : motifName(t, motif),
    );
  const counts = (['firstTry', 'withHints', 'failed', 'solvedLater', 'fixed'] as const).filter(
    (key) => totals[key] > 0,
  );
  const waits = waiting.review + waiting.unseen > 0;
  const more = waits || lichess;
  const headline = t('puzzles.session.headline', {
    solved: totals.firstTry + totals.withHints,
    total: totals.puzzles,
  });
  const ideasText = toWork.length > 0 && t('puzzles.session.ideas', { ideas: toWork.join(', ') });
  useSpeak(
    totals.puzzles === 0
      ? null
      : sentences([
          headline,
          ...counts.map((key) => t(`puzzles.session.${key}`, { count: totals[key] })),
          ideasText,
        ]),
    { channel: 'summary' },
  );

  return (
    <section className="flex w-full flex-col gap-4" aria-live="polite">
      <h2 className="text-lg font-semibold">{t('puzzles.session.title')}</h2>
      {totals.puzzles === 0 ? (
        <p className="text-stone-500">{t('puzzles.session.empty')}</p>
      ) : (
        <div className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700">
          <p className="text-xl font-semibold">{headline}</p>
          <ul className="text-sm">
            {counts.map((key) => (
              <li key={key}>{t(`puzzles.session.${key}`, { count: totals[key] })}</li>
            ))}
          </ul>
          <p className="text-sm text-stone-500">
            {t('puzzles.session.time', {
              total: formatDuration(totals.timeMs),
              each: formatDuration(totals.timeMs / Math.max(attempts.length, 1)),
            })}
          </p>
          {ideasText && <p className="text-sm">{ideasText}</p>}
        </div>
      )}

      {rounds.length > 0 && (
        <ol className="flex flex-col divide-y divide-stone-200 dark:divide-stone-800">
          {rounds.map((round) => (
            <li key={round.item.puzzleId} className="flex items-start gap-3 py-2 text-sm">
              <span className={`mt-1.5 size-2.5 shrink-0 rounded-sm ${COLORS[round.result]}`} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{resultLabel(t, round)}</span>
                {round.item.source === 'lichess' ? (
                  <a
                    href={`https://lichess.org/training/${round.item.puzzleId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-stone-500 hover:underline"
                  >
                    {t('puzzles.session.lichess', {
                      themes: lichessThemes(round.item.motifs)
                        .map((motif) => motifName(t, motif))
                        .join(', '),
                    })}
                  </a>
                ) : round.item.gameId === null ? (
                  <span className="truncate text-stone-500">
                    {t('puzzles.session.chance', { date: shortDate(round.item.playedAt) })}
                  </span>
                ) : (
                  <Link
                    to="/games/$id"
                    params={{ id: round.item.gameId }}
                    search={{ ply: round.item.ply }}
                    className="truncate text-stone-500 hover:underline"
                  >
                    {t('puzzles.session.vs', {
                      opponent: round.item.opponent,
                      date: shortDate(round.item.playedAt),
                    })}
                  </Link>
                )}
              </div>
              <span className="shrink-0 text-stone-500">
                {round.item.status === 'fixed'
                  ? t('puzzles.session.row.fixed')
                  : round.item.nextDueAt &&
                    t('puzzles.next', { when: relativeTime(round.item.nextDueAt, i18n.language) })}
              </span>
            </li>
          ))}
        </ol>
      )}

      {waits && (
        <p className="text-sm text-stone-500">
          {t('puzzles.session.waiting', { review: waiting.review, unseen: waiting.unseen })}
        </p>
      )}
      {more && (
        <button type="button" className={primaryButton} onClick={onMore}>
          {t('puzzles.session.more', { count: SESSION_SIZE })}
        </button>
      )}
      <Link to="/u/$username" params={{ username }} className={`${button} text-center`}>
        {t('puzzles.backToGames')}
      </Link>
    </section>
  );
}
