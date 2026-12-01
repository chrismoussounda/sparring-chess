import { legalDests, type PuzzleView, type Side } from '@sparring/shared';
import { isIdeaMotif } from '@sparring/tactics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from '../components/board/Board.js';
import { PageHeader } from '../components/PageHeader.js';
import { primaryButton } from '../components/ui.js';
import { useMoveCheck } from '../engine/useMoveCheck.js';
import { sanOf } from '../games/review.js';
import { motifName } from '../i18n/motifs.js';
import { useSan } from '../i18n/useSan.js';
import { ApiError } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { fetchNextPuzzle, recordAttempt } from '../puzzles/api.js';
import {
  boardUci,
  checkedMove,
  playerMove,
  playerTurn,
  replyMove,
  startPuzzle,
  type PuzzleState,
} from '../puzzles/session.js';
import { playSound } from '../sound.js';

const REPLY_MS = 500;

const arrow = (uci: string, brush: string): DrawShape => ({
  orig: uci.slice(0, 2) as Key,
  dest: uci.slice(2, 4) as Key,
  brush,
});

export function PuzzlesPage() {
  const { t } = useTranslation();
  const device = useDevice();
  const puzzle = useQuery({
    queryKey: ['puzzle', 'next', device?.username],
    queryFn: fetchNextPuzzle,
    enabled: device !== null,
    staleTime: 0,
  });

  const unauthorized = puzzle.error instanceof ApiError && puzzle.error.status === 401;
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-4 px-4 py-4 md:flex-row md:items-start">
      {puzzle.data ? (
        <Trainer key={puzzle.data.id} puzzle={puzzle.data} />
      ) : (
        <div className="flex w-full flex-col gap-4">
          <PageHeader title={t('puzzles.title')} />
          {!device || unauthorized ? (
            <p>
              {t('puzzles.noDevice')}{' '}
              <Link to="/" className="underline">
                {t('puzzles.start')}
              </Link>
            </p>
          ) : puzzle.isPending ? (
            <p className="text-stone-500">{t('player.loading')}</p>
          ) : puzzle.isError ? (
            <p role="alert">{t('puzzles.loadFailed')}</p>
          ) : (
            <p>
              {t('puzzles.none')}{' '}
              <Link to="/u/$username" params={{ username: device.username }} className="underline">
                {t('puzzles.backToGames')}
              </Link>
            </p>
          )}
        </div>
      )}
    </main>
  );
}

function Trainer({ puzzle }: { puzzle: PuzzleView }) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const queryClient = useQueryClient();
  const [stored, setState] = useState<PuzzleState>(() => startPuzzle(puzzle.fen));
  const check = useMoveCheck(
    playerTurn(stored) ? stored.fen : (stored.before?.fen ?? null),
    stored.outcome === 'checking' ? stored.fen : null,
  );
  const state = useMemo(
    () => (check ? checkedMove(stored, puzzle, check.best, check.played) : stored),
    [stored, check, puzzle],
  );
  const [started] = useState(() => Date.now());
  const color: Side = puzzle.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const chess = useMemo(() => new Chess(state.fen), [state.fen]);
  const attempt = useMutation({
    mutationFn: (success: boolean) => recordAttempt(puzzle.id, success, Date.now() - started),
  });
  const { mutate } = attempt;

  useEffect(() => {
    if (state.lastMove) playSound('move');
  }, [state.lastMove]);

  useEffect(() => {
    if (state.outcome === 'checking') return;
    if (state.outcome !== 'playing') {
      playSound('notify');
      mutate(state.outcome === 'solved');
      return;
    }
    if (playerTurn(state)) return;
    const timer = setTimeout(() => setState((s) => replyMove(s, puzzle.line)), REPLY_MS);
    return () => clearTimeout(timer);
  }, [state, puzzle.line, mutate]);

  const onMove = (from: string, to: string) => {
    const uci = boardUci(state.fen, from, to, puzzle.line[state.index]);
    setState((s) => playerMove(s, puzzle, uci));
  };

  const expected = puzzle.line[state.index];
  const finished = state.outcome === 'solved' || state.outcome === 'failed';
  const shapes =
    state.outcome === 'failed' && state.wrong && expected
      ? [arrow(state.wrong, 'red'), arrow(expected, 'green')]
      : [];
  const ideas = puzzle.motifs.filter(isIdeaMotif).map((m) => motifName(t, m));
  const nextIn = attempt.data && relativeTime(attempt.data.nextDueAt, i18n.language);

  return (
    <>
      <div className="w-full md:max-w-[min(80vh,640px)]">
        <Board
          fen={state.fen}
          orientation={color}
          turn={chess.turn() === 'w' ? 'white' : 'black'}
          movable={playerTurn(state) ? color : undefined}
          dests={legalDests(chess)}
          lastMove={state.lastMove}
          check={chess.inCheck()}
          shapes={shapes}
          onMove={onMove}
        />
      </div>

      <aside className="flex w-full flex-col gap-3 md:w-80">
        <PageHeader title={t('puzzles.title')} />
        <p className="text-sm text-stone-500">
          <Link to="/games/$id" params={{ id: puzzle.gameId }} className="hover:underline">
            {t('puzzles.from', {
              opponent: puzzle.opponent,
              date: new Date(puzzle.playedAt).toLocaleDateString(i18n.language, {
                dateStyle: 'medium',
              }),
            })}
          </Link>
          {puzzle.timesSeen > 1 && ` · ${t('puzzles.seen', { count: puzzle.timesSeen })}`}
        </p>

        <section
          aria-live="polite"
          className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700"
        >
          {state.outcome === 'playing' ? (
            <>
              <p className="font-semibold">
                {puzzle.goal
                  ? t(`puzzles.goal.${puzzle.goal}`, { count: puzzle.mateIn ?? 0 })
                  : t(`puzzles.find.${color}`)}
              </p>
              {puzzle.lost && (
                <p className="text-sm text-amber-700 dark:text-amber-400">{t('puzzles.lost')}</p>
              )}
              <p className="text-sm text-stone-500">
                {puzzle.goal && `${t(`puzzles.toPlay.${color}`)} `}
                {t('puzzles.played', { move: san(sanOf(puzzle.fen, puzzle.played)) })}
              </p>
            </>
          ) : state.outcome === 'checking' ? (
            <p className="text-stone-500">{t('puzzles.checking')}</p>
          ) : state.outcome === 'solved' ? (
            <>
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                {t(state.preferred ? 'puzzles.goodToo' : 'puzzles.solved')}
              </p>
              {state.preferred && (
                <p className="text-sm">
                  {t('puzzles.preferred', {
                    move: san(sanOf(state.preferred.fen, state.preferred.uci)),
                  })}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="font-semibold text-red-600 dark:text-red-400">{t('puzzles.failed')}</p>
              {expected && (
                <p className="text-sm">
                  {t('puzzles.solution', { move: san(sanOf(state.fen, expected)) })}
                </p>
              )}
            </>
          )}
          {finished && ideas.length > 0 && (
            <p className="text-sm text-stone-500">
              {t('puzzles.idea', { ideas: ideas.join(', ') })}
            </p>
          )}
          {attempt.data && (
            <p className="text-sm text-stone-500">
              {attempt.data.status === 'fixed'
                ? t('puzzles.fixed')
                : t('puzzles.next', { when: nextIn })}
            </p>
          )}
          {attempt.isError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {t('puzzles.saveFailed')}
            </p>
          )}
        </section>

        {finished && (
          <button
            type="button"
            className={primaryButton}
            disabled={attempt.isPending}
            onClick={() => void queryClient.invalidateQueries({ queryKey: ['puzzle', 'next'] })}
          >
            {t('puzzles.nextPuzzle')}
          </button>
        )}
      </aside>
    </>
  );
}

function relativeTime(iso: string, language: string) {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  if (Math.abs(minutes) < 60) return format.format(minutes, 'minute');
  if (Math.abs(minutes) < 20 * 60) return format.format(Math.round(minutes / 60), 'hour');
  return format.format(Math.round(minutes / 1440), 'day');
}
