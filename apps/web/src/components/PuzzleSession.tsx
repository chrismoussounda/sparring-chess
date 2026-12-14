import {
  isPuzzleTheme,
  sessionTotals,
  SESSION_SIZE,
  type PuzzleSessionItem,
} from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { formatDuration } from '../games/clock.js';
import { motifName } from '../i18n/motifs.js';
import { lichessThemes, puzzleIdeas } from '../puzzles/ideas.js';
import { resultLabel, sessionRounds, type Result, type Round } from '../puzzles/rounds.js';
import { relativeTime } from '../puzzles/time.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { button, card, chip, eyebrow, primaryButton } from './ui.js';

const COLORS: Record<Result, string> = {
  firstTry: 'bg-accent',
  hints: 'bg-warn-ink',
  failed: 'bg-danger',
  thenSolved: 'bg-danger ring-2 ring-inset ring-accent',
};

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
    <div className="flex items-center gap-2 text-sm text-muted">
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
              className={`h-1.5 flex-1 rounded-full ${round ? COLORS[round.result] : i === index ? 'bg-muted' : 'bg-line'} ${round && i === index ? 'outline-2 outline-offset-2 outline-ink' : ''}`}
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
  const { t } = useTranslation();
  const totals = sessionTotals(attempts);
  const rounds = sessionRounds(attempts);
  const toWork = sessionIdeas(rounds).map(([motif, count]) =>
    count > 1 ? `${motifName(t, motif)} (${count})` : motifName(t, motif),
  );
  const counts = (['firstTry', 'withHints', 'failed', 'solvedLater', 'fixed'] as const).filter(
    (key) => totals[key] > 0,
  );
  const waits = waiting.review + waiting.unseen > 0;
  const more = waits || lichess;
  const headline = t('puzzles.session.headline', {
    // A puzzle missed first and solved when it came back is solved too.
    solved: totals.firstTry + totals.withHints + totals.solvedLater,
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
    <section
      className="grid w-full grid-cols-[minmax(0,1fr)] gap-4 md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,1fr)_minmax(320px,440px)] md:grid-rows-[minmax(0,1fr)] md:gap-6"
      aria-live="polite"
    >
      <div className="flex flex-col gap-4 md:min-h-0 md:overflow-y-auto">
        <h2 className="text-2xl font-semibold tracking-tight">{t('puzzles.session.title')}</h2>
        {totals.puzzles === 0 ? (
          <p className="text-muted">{t('puzzles.session.empty')}</p>
        ) : (
          <div className={card}>
            <p className="text-xl font-semibold">{headline}</p>
            <ul className="text-sm">
              {counts.map((key) => (
                <li key={key}>{t(`puzzles.session.${key}`, { count: totals[key] })}</li>
              ))}
            </ul>
            <p className="text-sm text-muted">
              {t('puzzles.session.time', {
                total: formatDuration(totals.timeMs),
                each: formatDuration(totals.timeMs / Math.max(totals.puzzles, 1)),
              })}
            </p>
            {ideasText && <p className="text-sm">{ideasText}</p>}
          </div>
        )}

        {waits && (
          <p className="text-sm text-muted">
            {t('puzzles.session.waiting', { review: waiting.review, unseen: waiting.unseen })}
          </p>
        )}
        {more && (
          <button type="button" className={primaryButton} onClick={onMore}>
            {t('puzzles.session.more', { count: SESSION_SIZE })}
          </button>
        )}
        <Link to="/u/$handle" params={{ handle: username }} className={`${button} text-center`}>
          {t('puzzles.backToGames')}
        </Link>
        <Link to="/" className={`${button} text-center`}>
          {t('common.home')}
        </Link>
      </div>
      {rounds.length > 0 && (
        <SessionRounds
          rounds={rounds}
          className="rounded-2xl border border-line bg-surface px-4 py-1 md:max-h-full md:self-start md:overflow-y-auto"
        />
      )}
    </section>
  );
}

function sessionIdeas(rounds: readonly Round[]) {
  const ideas = new Map<string, number>();
  for (const round of rounds) {
    if (round.result === 'firstTry') continue;
    for (const motif of puzzleIdeas(round.item.motifs, round.item.source)) {
      ideas.set(motif, (ideas.get(motif) ?? 0) + 1);
    }
  }
  return [...ideas].sort((a, b) => b[1] - a[1]).slice(0, 3);
}

function SessionRounds({ rounds, className }: { rounds: readonly Round[]; className: string }) {
  const { t, i18n } = useTranslation();
  const shortDate = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, { dateStyle: 'medium' });
  return (
    <ol className={`flex flex-col divide-y divide-line ${className}`}>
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
                className="truncate text-muted hover:underline"
              >
                {t('puzzles.session.lichess', {
                  themes: lichessThemes(round.item.motifs)
                    .map((motif) => motifName(t, motif))
                    .join(', '),
                })}
              </a>
            ) : round.item.gameId === null ? (
              <span className="truncate text-muted">
                {t('puzzles.session.chance', { date: shortDate(round.item.playedAt) })}
              </span>
            ) : (
              <Link
                to="/games/$id"
                params={{ id: round.item.gameId }}
                search={{ ply: round.item.ply }}
                className="truncate text-muted hover:underline"
              >
                {t('puzzles.session.vs', {
                  opponent: round.item.opponent,
                  date: shortDate(round.item.playedAt),
                })}
              </Link>
            )}
          </div>
          <span className="shrink-0 text-muted">
            {round.item.status === 'fixed'
              ? t('puzzles.session.row.fixed')
              : round.item.nextDueAt &&
                t('puzzles.next', { when: relativeTime(round.item.nextDueAt, i18n.language) })}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function SessionPanel({ attempts }: { attempts: readonly PuzzleSessionItem[] }) {
  const { t } = useTranslation();
  const rounds = sessionRounds(attempts);
  const ideas = sessionIdeas(rounds);
  return (
    <section className={`${card} hidden md:flex`} aria-labelledby="session-rounds">
      <h2 id="session-rounds" className={eyebrow}>
        {t('puzzles.session.panel.title')}
      </h2>
      {rounds.length === 0 ? (
        <p className="text-sm text-muted">{t('puzzles.session.panel.empty')}</p>
      ) : (
        <SessionRounds rounds={rounds} className="-my-2" />
      )}
      {ideas.length > 0 && (
        <>
          <h3 className={eyebrow}>{t('puzzles.session.panel.ideas')}</h3>
          <div className="flex flex-wrap gap-1">
            {ideas.map(([motif]) =>
              isPuzzleTheme(motif) ? (
                <Link key={motif} to="/puzzles" search={{ theme: motif }} className={chip}>
                  {motifName(t, motif)}
                </Link>
              ) : (
                <span
                  key={motif}
                  className="rounded-lg border border-line px-2 py-1 text-sm font-semibold text-muted"
                >
                  {motifName(t, motif)}
                </span>
              ),
            )}
          </div>
        </>
      )}
    </section>
  );
}
