import {
  gradeAnswer,
  legalDests,
  PLACEMENT_SKILLS,
  sideOf,
  type PlacementQuestion,
  type PlacementResult,
} from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BoardLayout, BoardScreen } from '../components/BoardLayout.js';
import { LoadError } from '../components/LoadError.js';
import { Board } from '../components/board/Board.js';
import { Spinner } from '../components/Spinner.js';
import { button, card, eyebrow, heading, primaryButton, tapArea } from '../components/ui.js';
import { placementQuery, savePlacement } from '../placement/api.js';
import { applyPlacement } from '../placement/apply.js';
import {
  answer,
  currentQuestion,
  sessionOver,
  shownAnswer,
  startSession,
  toInput,
  type PlacementSession,
} from '../placement/session.js';
import { useNextLesson } from '../learn/useLearn.js';
import { useDevice } from '../players/device.js';
import { useMoveSound } from '../hooks/useMoveSound.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const NEXT_DELAY_MS = 700;
// Long enough to see the right move drawn after a miss.
const RESULT_AFTER_MISS_MS = 1800;

interface Played {
  fen: string;
  move: readonly [string, string];
  right: boolean;
}

export function StartPage() {
  const { t } = useTranslation();
  const handle = useDevice()?.username;
  const view = useQuery(placementQuery(handle));
  const [session, setSession] = useState<PlacementSession | null>(null);

  if (!handle) {
    return (
      <BoardScreen title={t('placement.title')}>
        <p className="text-muted">{t('placement.noPlayer')}</p>
        <Link to="/" className={`${primaryButton} self-start`}>
          {t('placement.home')}
        </Link>
      </BoardScreen>
    );
  }
  if (!session) {
    return (
      <Intro
        handle={handle}
        retake={!!view.data?.last}
        ready={!!view.data}
        failed={view.isError}
        onRetry={view.refetch}
        onStart={(knowsMoves) => setSession(startSession(view.data!.questions, knowsMoves))}
      />
    );
  }
  return <Check handle={handle} session={session} onAnswer={setSession} />;
}

function SkipLink({ handle }: { handle: string }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/u/$handle"
      params={{ handle }}
      className={`${tapArea} text-sm font-semibold text-muted underline`}
    >
      {t('placement.skip')}
    </Link>
  );
}

function Intro({
  handle,
  retake,
  ready,
  failed,
  onRetry,
  onStart,
}: {
  handle: string;
  retake: boolean;
  ready: boolean;
  failed: boolean;
  onRetry: () => unknown;
  onStart: (knowsMoves: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <BoardLayout
      title={t('placement.title')}
      fit
      mic={false}
      barLabel={t('placement.title')}
      board={
        <Board
          fen={START_FEN}
          orientation="white"
          turn="white"
          dests={new Map()}
          check={false}
          onMove={() => {}}
        />
      }
    >
      <section className={`${card} max-md:gap-2 max-md:p-3`} aria-labelledby="placement-intro">
        <div className="flex items-start justify-between gap-3">
          <h2 id="placement-intro" className={`${heading} text-lg`}>
            {t(retake ? 'placement.retakeTitle' : 'placement.introTitle')}
          </h2>
          <SkipLink handle={handle} />
        </div>
        <p className="text-sm text-muted">{t('placement.intro')}</p>
        {failed && <LoadError text={t('placement.loadFailed')} onRetry={onRetry} />}
        <button
          type="button"
          className={`${primaryButton} inline-flex items-center justify-center gap-2`}
          disabled={!ready}
          aria-busy={!ready && !failed}
          onClick={() => onStart(false)}
        >
          {!ready && !failed && <Spinner />}
          {t('placement.start')}
        </button>
        <button type="button" className={button} disabled={!ready} onClick={() => onStart(true)}>
          {t('placement.knowsMoves')}
        </button>
      </section>
    </BoardLayout>
  );
}

function Progress({ session }: { session: PlacementSession }) {
  const { t } = useTranslation();
  const index = session.answers.length;
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <span className="shrink-0">
        {t('placement.progress', {
          current: Math.min(index + 1, session.asked.length),
          total: session.asked.length,
        })}
      </span>
      <ol className="flex min-w-0 flex-1 gap-1" aria-hidden>
        {session.asked.map((q, i) => (
          <li
            key={q.id}
            className={`h-1.5 flex-1 rounded-full ${
              i < index
                ? session.right[i]
                  ? 'bg-accent'
                  : 'bg-danger'
                : i === index
                  ? 'bg-muted'
                  : 'bg-line'
            }`}
          />
        ))}
      </ol>
    </div>
  );
}

function Check({
  handle,
  session,
  onAnswer,
}: {
  handle: string;
  session: PlacementSession;
  onAnswer: (session: PlacementSession) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const question = currentQuestion(session);
  const [shown, setShown] = useState<PlacementQuestion>(question ?? session.asked[0]!);
  const [played, setPlayed] = useState<Played | null>(null);
  const [showResult, setShowResult] = useState(false);
  const askedAt = useRef(0);
  const over = sessionOver(session);
  const { prepare, open, opening } = useNextLesson(handle);
  const save = useMutation({
    mutationFn: savePlacement,
    onSuccess: (last) => {
      applyPlacement(last.result);
      void prepare();
      queryClient.setQueryData(placementQuery(handle).queryKey, (old) =>
        old ? { ...old, last } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ['puzzle'] });
    },
  });
  const { mutate } = save;

  useEffect(() => {
    askedAt.current = performance.now();
  }, []);

  useEffect(() => {
    if (over) mutate(toInput(session));
  }, [over, session, mutate]);

  useEffect(() => {
    if (!question || question.id === shown.id) return;
    const timer = setTimeout(() => {
      setShown(question);
      setPlayed(null);
      askedAt.current = performance.now();
    }, NEXT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [question, shown.id]);

  const result = save.data?.result ?? null;
  const missed = over && session.right.at(-1) === false;
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(
      () => setShowResult(true),
      missed ? RESULT_AFTER_MISS_MS : NEXT_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [result, missed]);

  const fen = played?.fen ?? shown.fen;
  useMoveSound(fen);
  const chess = new Chess(shown.fen);
  const turn = sideOf(chess.turn());
  const waiting = played !== null || over;

  const respond = (uci: string | null) => {
    if (waiting) return;
    const ms = performance.now() - askedAt.current;
    if (uci) {
      const after = new Chess(shown.fen);
      after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: 'q' });
      setPlayed({
        fen: after.fen(),
        move: [uci.slice(0, 2), uci.slice(2, 4)],
        right: gradeAnswer(shown, uci),
      });
    }
    onAnswer(answer(session, uci, ms));
  };

  const solution = missed ? shownAnswer(shown) : null;
  const shapes: DrawShape[] = [];
  if (shown.target && !played) shapes.push({ orig: shown.target as Key, brush: 'green' });
  if (played && !played.right)
    shapes.push({ orig: played.move[0] as Key, dest: played.move[1] as Key, brush: 'red' });
  if (solution)
    shapes.push({
      orig: solution.slice(0, 2) as Key,
      dest: solution.slice(2, 4) as Key,
      brush: 'green',
    });

  if (showResult && result) {
    return (
      <BoardScreen title={t('placement.title')}>
        <div className="mx-auto flex w-full max-w-md flex-col overflow-y-auto">
          <ResultCard result={result} open={open} opening={opening} />
        </div>
      </BoardScreen>
    );
  }
  const prompt = t(`placement.questions.${shown.id}`);
  const feedback = played?.right ? t('placement.right') : missed ? t('placement.missed') : null;

  return (
    <BoardLayout
      title={t('placement.title')}
      fit
      barLabel={t('placement.title')}
      board={
        <Board
          fen={played && !played.right ? shown.fen : fen}
          orientation={turn}
          turn={turn}
          movable={waiting ? undefined : turn}
          dests={waiting ? new Map() : legalDests(chess)}
          lastMove={played?.right ? played.move : undefined}
          check={false}
          shapes={shapes}
          onMove={(from, to) => respond(from + to)}
        />
      }
      strip={
        <p className="text-sm font-semibold" aria-live="polite">
          {feedback ?? prompt}
        </p>
      }
    >
      <section className={card} aria-labelledby="placement-question">
        <div className="flex items-start justify-between gap-3">
          <h2 id="placement-question" className={eyebrow}>
            {t(`placement.skills.${shown.skill}`)}
          </h2>
          <SkipLink handle={handle} />
        </div>
        <p className="hidden text-lg font-semibold md:block">{prompt}</p>
        <Progress session={session} />
        {feedback && (
          <p
            className={`hidden text-sm font-semibold md:block ${played?.right ? 'text-accent' : 'text-danger'}`}
            aria-live="polite"
          >
            {feedback}
          </p>
        )}
        {save.isError ? (
          <>
            <p role="alert" className="text-sm text-danger">
              {t('placement.saveFailed')}
            </p>
            <button
              type="button"
              className={primaryButton}
              onClick={() => mutate(toInput(session))}
            >
              {t('placement.retry')}
            </button>
          </>
        ) : over ? (
          <p className="text-sm text-muted">{t('placement.saving')}</p>
        ) : (
          <button type="button" className={button} disabled={waiting} onClick={() => respond(null)}>
            {t('placement.dontKnow')}
          </button>
        )}
      </section>
    </BoardLayout>
  );
}

function ResultCard({
  result,
  open,
  opening,
}: {
  result: PlacementResult;
  open: () => Promise<void>;
  opening: boolean;
}) {
  const { t } = useTranslation();
  return (
    <section className={card} aria-labelledby="placement-result">
      <h2 id="placement-result" className={`${heading} text-lg`}>
        {t('placement.done')}
      </h2>
      <ul className="flex flex-col gap-1 text-sm">
        {PLACEMENT_SKILLS.map((skill, i) => {
          // The test stops at the first miss: the skills after it were never asked.
          const state = i < result.passed ? 'known' : i === result.passed ? 'toLearn' : 'notTested';
          return (
            <li key={skill} className="flex items-center gap-2">
              <span aria-hidden className={state === 'known' ? 'text-accent' : 'text-muted'}>
                {state === 'known' ? '✓' : state === 'toLearn' ? '○' : '–'}
              </span>
              <span className={state === 'known' ? 'text-ink' : 'text-muted'}>
                {t(`placement.skills.${skill}`)}
                <span className={state === 'notTested' ? 'text-xs' : 'sr-only'}>
                  {' · '}
                  {t(`placement.${state}`)}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">{t('placement.engine')}</dt>
        <dd className="font-semibold">{t('placement.rating', { rating: result.engineRating })}</dd>
        <dt className="text-muted">{t('placement.puzzles')}</dt>
        <dd className="font-semibold">{t('placement.rating', { rating: result.puzzleRating })}</dd>
        <dt className="text-muted">{t('placement.coach')}</dt>
        <dd className="font-semibold">{t(`placement.coachLevels.${result.coachLevel}`)}</dd>
        <dt className="text-muted">{t('placement.path')}</dt>
        <dd className="font-semibold">{t(`placement.units.${result.startUnit}`)}</dd>
      </dl>
      <p className="text-xs text-muted">{t('placement.changeLater')}</p>
      <button
        type="button"
        className={`${primaryButton} inline-flex items-center justify-center gap-2`}
        disabled={opening}
        aria-busy={opening}
        onClick={() => void open()}
      >
        {opening && <Spinner />}
        {t('placement.toPath')}
      </button>
      <Link to="/" className={`${button} text-center`}>
        {t('common.home')}
      </Link>
    </section>
  );
}
