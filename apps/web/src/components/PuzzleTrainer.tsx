import {
  legalDests,
  SESSION_SIZE,
  type MoveExplanation,
  type PuzzleSessionItem,
  type PuzzleView,
  type Side,
  type WeaknessRef,
} from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { Square } from 'chess.js';
import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from './board/Board.js';
import { BarButton } from './ActionBar.js';
import { BAR_ICONS } from './barIcons.js';
import { BoardPanes } from './BoardLayout.js';
import { ThinkingRoutine } from './ThinkingRoutine.js';
import { SessionStrip } from './PuzzleSession.js';
import { button, primaryButton } from './ui.js';
import { useAnalysis } from '../engine/useAnalysis.js';
import { useMoveCheck } from '../engine/useMoveCheck.js';
import { explanationParts, lineStartsAfter, lineText } from '../games/explain.js';
import { sanLine } from '../games/explore.js';
import { fenPly } from '../games/moveNumber.js';
import { sanOf } from '../games/review.js';
import { motifName } from '../i18n/motifs.js';
import { useSan } from '../i18n/useSan.js';
import { focusIdeaText } from '../players/weakness.js';
import { recordAttempt } from '../puzzles/api.js';
import { NewBadges } from '../progress/NewBadges.js';
import { puzzleIdeas } from '../puzzles/ideas.js';
import { sessionRounds } from '../puzzles/rounds.js';
import {
  boardUci,
  checkedMove,
  playerMove,
  uncheckedMove,
  playerTurn,
  replyMove,
  startPuzzle,
  walkLine,
  type PuzzleState,
} from '../puzzles/session.js';
import { moveIdea } from '../puzzles/moveIdea.js';
import { relativeTime } from '../puzzles/time.js';
import { useWalk } from '../puzzles/useWalk.js';
import { explainedLine, refutationOf, type Walk } from '../puzzles/walk.js';
import { playSound } from '../sound.js';
import { useMoveSound } from '../hooks/useMoveSound.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { OpenOnBoard } from './OpenOnBoard.js';
import type { PuzzleResume } from '../puzzles/parked.js';
import { arrow } from './board/shapes.js';
import { CoachText } from './CoachText.js';
import { MoveButton } from './MoveButton.js';
import { QuotedParts } from './QuotedParts.js';
import { PreferredMove } from './PreferredMove.js';
import { mediumDate } from '../i18n/dates.js';

const REPLY_MS = 500;

const HINT_LADDER = ['idea', 'piece', 'move'] as const;
const WHY_MARK = '\u0001';

export function PuzzleTrainer({
  puzzle,
  attempts,
  focus,
  training,
  panel,
  onAttempt,
  onEnd,
  onNext,
  resume,
  onOpenBoard,
  onLeave,
}: {
  puzzle: PuzzleView;
  /** Null outside a puzzles session: no session strip, and Next calls `onNext`. */
  attempts: readonly PuzzleSessionItem[] | null;
  focus: WeaknessRef | null;
  training: ReactNode;
  panel?: ReactNode;
  onAttempt: (result: { success: boolean; hints: number }) => void;
  onEnd: () => void;
  onNext?: () => void;
  /** Where a puzzle left for the free board was: it is not played or recorded again. */
  resume?: PuzzleResume;
  onOpenBoard?: (resume: PuzzleResume) => void;
  onLeave?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const queryClient = useQueryClient();
  const [stored, setState] = useState<PuzzleState>(
    () => resume?.state ?? startPuzzle(puzzle.fen, puzzle.lastMove),
  );
  const onUnchecked = useCallback(() => setState(uncheckedMove), []);
  const check = useMoveCheck(
    playerTurn(stored) ? stored.fen : (stored.before?.fen ?? null),
    stored.outcome === 'checking' ? stored.fen : null,
    onUnchecked,
  );
  const state = useMemo(
    () => (check ? checkedMove(stored, puzzle, check.best, check.played) : stored),
    [stored, check, puzzle],
  );
  const [started] = useState(() => Date.now());
  // Only the first try is scheduled; a retry right after is practice, like Chessable's.
  const [tries, setTries] = useState(resume?.tries ?? 0);
  const [hint, setHint] = useState({ index: 0, level: 0, used: 0 });
  const afterWrong =
    state.outcome === 'failed' && state.wrong
      ? (walkLine(state.fen, [state.wrong])[0]?.fen ?? null)
      : null;
  const refutation = useAnalysis(afterWrong);
  const refuted = refutation?.done ? refutation.lines[0] : undefined;
  const replyLine = refuted?.pv ?? [];
  const color: Side = puzzle.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const side = color === 'white' ? 'w' : 'b';
  const {
    walk,
    step: walkStep,
    stepText,
    endText,
    start: startWalk,
    grow,
    show,
    close,
  } = useWalk(side);
  const [compare, setCompare] = useState(false);
  const [thinking, setThinking] = useState(false);
  const { preferred } = state;
  const boardFen = walk ? (walkStep?.fen ?? walk.base) : state.fen;
  const chess = useMemo(() => new Chess(boardFen), [boardFen]);
  const attempt = useMutation({
    mutationFn: ({ success, hints }: { success: boolean; hints: number }) =>
      recordAttempt(puzzle.id, success, Date.now() - started, hints),
    onSuccess: (_, result) => onAttempt(result),
  });
  const { mutate } = attempt;

  useMoveSound(boardFen);

  useEffect(() => {
    if (state === resume?.state || state.outcome === 'checking') return;
    if (state.outcome !== 'playing') {
      playSound(state.outcome === 'solved' ? 'right' : 'wrong');
      if (tries === 0) mutate({ success: state.outcome === 'solved', hints: hint.used });
      return;
    }
    if (playerTurn(state)) return;
    const timer = setTimeout(() => setState((s) => replyMove(s, puzzle.line)), REPLY_MS);
    return () => clearTimeout(timer);
  }, [state, resume, puzzle.line, mutate, tries, hint.used]);

  const onMove = (from: string, to: string, promotion?: string) => {
    const uci = boardUci(state.fen, from, to, puzzle.line[state.index], promotion);
    setState((s) => playerMove(s, puzzle, uci));
  };

  const expected = puzzle.line[state.index];
  const finished = state.outcome === 'solved' || state.outcome === 'failed';
  const solutionEnd = useMemo(() => {
    const fen = walkLine(puzzle.fen, puzzle.line).at(-1)?.fen;
    return fen && !new Chess(fen).isGameOver() ? fen : null;
  }, [puzzle.fen, puzzle.line]);
  // One browser engine: the solution's continuation waits for the refutation.
  const continuation = useAnalysis(
    finished && (!afterWrong || refutation?.done) ? solutionEnd : null,
  );
  const continued = continuation?.done ? continuation.lines[0]?.pv : undefined;
  const compared = useAnalysis(
    compare && preferred && (!solutionEnd || continuation?.done) ? preferred.fen : null,
    preferred && [preferred.uci, preferred.played],
  );
  const solutionLine = useMemo(
    () => [...puzzle.line, ...(continued ?? [])],
    [puzzle.line, continued],
  );
  useEffect(() => grow(puzzle.fen, solutionLine), [grow, puzzle.fen, solutionLine]);
  const ideas = puzzleIdeas(puzzle.motifs, puzzle.source).map((m) => motifName(t, m));
  const why = focusIdeaText(t, focus, puzzle);
  // The ladder of Lichess and chess.com hints (piece, then move), with the idea first.
  const ladder = state.index === 0 && ideas.length > 0 ? HINT_LADDER : HINT_LADDER.slice(1);
  const level = hint.index === state.index ? hint.level : 0;
  const shown = ladder.slice(0, level);
  const piece = expected && chess.get(expected.slice(0, 2) as Square);
  const shapes: DrawShape[] =
    state.outcome === 'failed' && state.wrong && expected
      ? [arrow(state.wrong, 'red'), arrow(expected, 'green')]
      : playerTurn(state) && expected && shown.includes('move')
        ? [arrow(expected, 'paleGreen')]
        : playerTurn(state) && expected && shown.includes('piece')
          ? [{ orig: expected.slice(0, 2) as Key, brush: 'yellow' }]
          : [];
  const askHint = () =>
    setHint((h) => ({ index: state.index, level: level + 1, used: h.used + 1 }));
  const retry = () => {
    setState(startPuzzle(puzzle.fen, puzzle.lastMove));
    setHint({ index: 0, level: 0, used: 0 });
    setTries((n) => n + 1);
    close();
    setCompare(false);
  };
  // A one-move solution that does none of the named ideas still has the game's explanation.
  const solutionExplained =
    !!puzzle.explanation && puzzle.line.length === 1 && !moveIdea(puzzle.fen, puzzle.line[0]!);
  const repeated = state.index === 0 && state.wrong === puzzle.played;
  const gameLine = repeated ? explainedLine(puzzle.fen, puzzle.played, puzzle.explanation) : null;
  const wrongLine = gameLine ?? (state.wrong ? [state.wrong, ...replyLine] : []);
  const result = attempt.data ?? (state === resume?.state ? resume.result : undefined);
  const nextIn = result?.nextDueAt && relativeTime(result.nextDueAt, i18n.language);
  const rating = result?.rating;
  const toPlay = puzzle.goal ? t(`puzzles.toPlay.${color}`) : null;
  const full = !!attempts && sessionRounds(attempts).length >= SESSION_SIZE;
  const canHint = state.outcome === 'playing' && playerTurn(state) && level < ladder.length;
  const hintText = (step: (typeof ladder)[number]) =>
    step === 'idea'
      ? t('puzzles.hintIdea', { ideas: ideas.join(', ') })
      : step === 'piece' && piece
        ? t('hints.piece', { piece: t(`hints.pieces.${piece.type}`) })
        : t('hints.best', { san: san(sanOf(state.fen, expected!)) });
  const task = puzzle.goal
    ? t(`puzzles.goal.${puzzle.goal}`, { count: puzzle.mateIn ?? 0 })
    : t(`puzzles.find.${color}`);
  const played =
    puzzle.source !== 'lichess' &&
    `${t('puzzles.played', { move: san(sanOf(puzzle.fen, puzzle.played)) })}${why ? ` ${why}` : ''}`;
  const lastHint = playerTurn(state) && expected && shown.at(-1);
  const ideasText = finished && ideas.length > 0 && t('puzzles.idea', { ideas: ideas.join(', ') });
  const spoken =
    state.outcome === 'solved'
      ? sentences([
          t(preferred ? 'puzzles.goodToo' : 'puzzles.solved'),
          preferred && t('puzzles.preferred', { move: san(sanOf(preferred.fen, preferred.uci)) }),
          ideasText,
        ])
      : state.outcome === 'failed'
        ? sentences([
            t('puzzles.failed'),
            t(repeated ? 'puzzles.sameMove' : 'puzzles.otherMove'),
            expected && t('puzzles.solution', { move: san(sanOf(state.fen, expected)) }),
            ideasText,
          ])
        : state.outcome === 'playing'
          ? lastHint
            ? hintText(lastHint)
            : state.index === 0 && tries === 0
              ? sentences([task, toPlay, played])
              : null
          : null;
  useSpeak(spoken, { channel: 'feedback' });

  const next = () => {
    onLeave?.();
    if (onNext) onNext();
    else if (full) onEnd();
    else void queryClient.invalidateQueries({ queryKey: ['puzzle', 'next'] });
  };

  if (thinking)
    return (
      <ThinkingRoutine
        source={puzzle.source === 'chance' ? 'chance' : 'puzzle'}
        fen={puzzle.fen}
        onClose={() => setThinking(false)}
      />
    );
  return (
    <BoardPanes
      fit
      barLabel={t('puzzles.title')}
      bar={
        finished ? (
          <>
            <BarButton icon={BAR_ICONS.rematch} label={t('puzzles.retry')} onClick={retry} />
            <BarButton
              icon={BAR_ICONS.next}
              tone="primary"
              label={t(full ? 'puzzles.bar.summary' : 'puzzles.bar.next')}
              onClick={next}
              disabled={attempt.isPending}
            />
          </>
        ) : (
          <>
            <BarButton
              icon={BAR_ICONS.think}
              label={t('puzzles.bar.think')}
              onClick={() => setThinking(true)}
              disabled={!(state.outcome === 'playing' && state.index === 0 && tries === 0)}
            />
            <BarButton
              icon={BAR_ICONS.hint}
              label={t(level === 0 ? 'hints.button' : 'hints.more')}
              onClick={askHint}
              disabled={!canHint}
            />
          </>
        )
      }
      board={
        <Board
          fen={boardFen}
          orientation={color}
          turn={chess.turn() === 'w' ? 'white' : 'black'}
          movable={!walk && playerTurn(state) ? color : undefined}
          dests={legalDests(chess)}
          lastMove={walk ? walkStep?.lastMove : state.lastMove}
          check={chess.inCheck()}
          shapes={walk ? [] : shapes}
          onMove={onMove}
          voiceCommands={{ hint: canHint ? askHint : undefined }}
        />
      }
    >
      {training}
      {attempts && <SessionStrip attempts={attempts} current={puzzle.id} onEnd={onEnd} />}

      <section
        aria-live="polite"
        className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-3 max-md:-order-1 md:gap-2 md:p-4"
      >
        {state.outcome === 'playing' ? (
          <>
            <p className="text-lg font-semibold tracking-tight md:text-xl">{task}</p>
            {state.unchecked && <p className="text-sm text-warn-ink">{t('puzzles.unchecked')}</p>}
            {puzzle.lost && <p className="text-sm text-warn-ink">{t('puzzles.lost')}</p>}
            {puzzle.source === 'lichess' ? (
              toPlay && <p className="text-sm text-muted">{toPlay}</p>
            ) : (
              <p className="text-sm text-muted">
                {toPlay && `${toPlay} `}
                <CoachText
                  text={`${t('puzzles.played', { move: san(sanOf(puzzle.fen, puzzle.played)) })}${why ? ` ${why}` : ''}`}
                  fens={[puzzle.fen]}
                />
              </p>
            )}
            {playerTurn(state) &&
              expected &&
              shown.map((step) => (
                <p key={step} className="text-sm">
                  <CoachText text={hintText(step)} fens={[state.fen]} />
                </p>
              ))}
            <div className="hidden flex-wrap gap-2 md:flex">
              {state.index === 0 && tries === 0 && (
                <button type="button" className={button} onClick={() => setThinking(true)}>
                  {t('puzzles.think')}
                </button>
              )}
              {canHint && (
                <button type="button" className={button} onClick={askHint}>
                  {t(level === 0 ? 'hints.button' : 'hints.more')}
                </button>
              )}
            </div>
          </>
        ) : state.outcome === 'checking' ? (
          <p className="text-muted">{t('puzzles.checking')}</p>
        ) : state.outcome === 'solved' ? (
          <>
            <p className="text-lg font-semibold tracking-tight text-accent md:text-xl">
              {t(state.preferred ? 'puzzles.goodToo' : 'puzzles.solved')}
            </p>
            {preferred && !walk && (
              <PreferredMove
                preferred={preferred}
                lines={compared?.lines ?? null}
                open={compare}
                onToggle={() => setCompare((on) => !on)}
              />
            )}
          </>
        ) : (
          <>
            <p className="text-lg font-semibold tracking-tight text-danger md:text-xl">
              {t('puzzles.failed')}
            </p>
            <p className="text-sm">{t(repeated ? 'puzzles.sameMove' : 'puzzles.otherMove')}</p>
            {expected && (
              <p className="text-sm">
                <CoachText
                  text={t('puzzles.solution', { move: san(sanOf(state.fen, expected)) })}
                  fens={[state.fen]}
                />
              </p>
            )}
          </>
        )}
        {ideasText && <p className="text-sm text-muted">{ideasText}</p>}
        {finished && hint.used > 0 && (
          <p className="text-sm text-muted">{t('hints.used', { count: hint.used })}</p>
        )}
        {finished && tries > 0 && <p className="text-sm text-muted">{t('puzzles.practice')}</p>}
        {finished && result && (
          <p className="text-sm text-muted">
            {result.status === 'fixed'
              ? t('puzzles.fixed')
              : nextIn
                ? t('puzzles.next', { when: nextIn })
                : t('puzzles.notBack')}
          </p>
        )}
        {finished && rating && (
          <p className="text-sm">
            {t('puzzles.rating', {
              before: rating.before,
              after: rating.after,
              change: new Intl.NumberFormat(i18n.language, { signDisplay: 'exceptZero' }).format(
                rating.after - rating.before,
              ),
            })}
          </p>
        )}
        {finished && attempt.data?.badges && <NewBadges badges={attempt.data.badges} />}
        {attempt.isError && (
          <p role="alert" className="text-sm text-danger">
            {t('puzzles.saveFailed')}
          </p>
        )}
        <p className="text-xs text-muted md:text-sm">
          {puzzle.lichess ? (
            <>
              <a
                href={`https://lichess.org/training/${puzzle.id}`}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                {t('puzzles.lichess', { id: puzzle.id, rating: puzzle.lichess.rating })}
              </a>
              {' · '}
              {t('puzzles.yourRating', { rating: puzzle.lichess.playerRating })}
            </>
          ) : puzzle.gameId === null ? (
            t('puzzles.fromChance', { date: mediumDate(puzzle.playedAt, i18n.language) })
          ) : (
            <Link
              to="/games/$id"
              params={{ id: puzzle.gameId }}
              search={{ ply: puzzle.ply }}
              className="hover:underline"
            >
              {t('puzzles.from', {
                opponent: puzzle.opponent,
                date: mediumDate(puzzle.playedAt, i18n.language),
              })}
            </Link>
          )}
          {puzzle.timesSeen > 1 && ` · ${t('puzzles.seen', { count: puzzle.timesSeen })}`}
        </p>
      </section>

      {finished && walk && (
        <section className="flex flex-col gap-2">
          <p className="text-sm">
            {sanLine(
              walk.base,
              walk.steps.map((step) => step.uci),
            ).map((move, i) => (
              <Fragment key={i}>
                {i > 0 && ' '}
                <MoveButton
                  move={move}
                  label={lineText([move.san], fenPly(walk.base) + i, san, i === 0)}
                  active={walk.at === i + 1}
                  onPlay={() => show(i + 1)}
                  plain
                />
              </Fragment>
            ))}
          </p>
          {walk.explained && puzzle.explanation && (
            <GameMoveText
              puzzle={puzzle}
              explanation={puzzle.explanation}
              walk={walk}
              onShow={show}
            />
          )}
          {stepText && (
            <p className="text-sm">
              <CoachText
                text={stepText}
                fens={[walk.at > 1 ? walk.steps[walk.at - 2]!.fen : walk.base]}
              />
            </p>
          )}
          <p className="text-sm">{endText}</p>
          <button type="button" className={`${button} self-start`} onClick={close}>
            {t('puzzles.backToPuzzle')}
          </button>
        </section>
      )}
      {finished && !walk && state.wrong && refuted && wrongLine.length > 1 && (
        <button
          type="button"
          className={button}
          onClick={() =>
            startWalk(
              state.fen,
              wrongLine,
              repeated && !!puzzle.explanation,
              refutationOf(refuted.score, puzzle.steps[state.index / 2]?.[0]?.win ?? null),
            )
          }
        >
          {t('puzzles.whyFails', { move: san(sanOf(state.fen, state.wrong)) })}
        </button>
      )}
      {finished && !walk && (
        <button
          type="button"
          className={button}
          onClick={() => startWalk(puzzle.fen, solutionLine, solutionExplained, null)}
        >
          {t('puzzles.whyWorks', { move: san(sanOf(puzzle.fen, puzzle.line[0]!)) })}
        </button>
      )}
      {finished && (
        <button type="button" className={`${button} max-md:hidden`} onClick={retry}>
          {t('puzzles.retry')}
        </button>
      )}
      {finished && puzzle.source === 'chance' && (
        <Link to="/play" search={{ fen: puzzle.fen }} className={`${button} text-center`}>
          {t('play.fromHere')}
        </Link>
      )}
      {finished && (
        <OpenOnBoard
          fen={puzzle.fen}
          back={onOpenBoard && 'puzzle'}
          onOpen={onOpenBoard && (() => onOpenBoard({ state, tries, result }))}
        />
      )}
      {finished && (
        <button
          type="button"
          className={`${primaryButton} max-md:hidden`}
          disabled={attempt.isPending}
          onClick={next}
        >
          {t(full ? 'puzzles.session.show' : 'puzzles.nextPuzzle')}
        </button>
      )}
      {panel}
    </BoardPanes>
  );
}

/** Why the game move was a mistake; its quoted moves preview, and show the step of the walk. */
function GameMoveText({
  puzzle,
  explanation,
  walk,
  onShow,
}: {
  puzzle: PuzzleView;
  explanation: MoveExplanation;
  walk: Walk;
  onShow: (at: number) => void;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const stepOf = (fen: string) => walk.steps.findIndex((step) => step.fen === fen) + 1;
  const [before, after] = t('puzzles.inGame', {
    move: san(sanOf(puzzle.fen, puzzle.played)),
    why: WHY_MARK,
  }).split(WHY_MARK);
  return (
    <p className="text-sm">
      {before}
      <QuotedParts
        parts={explanationParts(t, san, explanation, puzzle.ply)}
        startFen={
          lineStartsAfter(explanation)
            ? (walkLine(puzzle.fen, [puzzle.played])[0]?.fen ?? puzzle.fen)
            : puzzle.fen
        }
        shown={(_, moves) => {
          const shownFen = walk.steps[walk.at - 1]?.fen;
          const index = moves.findIndex((move) => move.fenAfter === shownFen);
          return index < 0 ? null : index + 1;
        }}
        onPlay={(_, moves, index) => {
          const at = stepOf(moves[index - 1]!.fenAfter);
          return at > 0 ? () => onShow(at) : undefined;
        }}
      />
      {after}
    </p>
  );
}
