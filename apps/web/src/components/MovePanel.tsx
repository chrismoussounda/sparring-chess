import {
  isError,
  type CoachStage,
  type CoachStep,
  type GameDetail,
  type MoveExplanation,
  type PlayedMove,
  type Side,
} from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { coachSettings } from '../coach/settings.js';
import { CoachText } from './CoachText.js';
import { MoveButton } from './MoveButton.js';
import { Suggestions } from './Suggestions.js';
import { AskCoach } from './AskCoach.js';
import { useCoachStore } from '../coach/store.js';
import { useAsk } from '../coach/useAsk.js';
import { formatScore, whiteScore } from '../engine/evaluation.js';
import type { PositionAnalysis } from '../engine/useAnalysis.js';
import { MARKS } from '../games/marks.js';
import { commentMove } from '../games/api.js';
import { chanceAt, chanceText, moveLabel } from '../games/chances.js';
import { clocksOf, formatClock, spentMs, troubleBelowMs } from '../games/clock.js';
import { explanationParts, explanationText, lineStartsAfter, lineText } from '../games/explain.js';
import { lineOf, sanLine, type Exploration, type ExploreKind } from '../games/explore.js';
import { fenAt, moveNumber, sanOf, scoreAt, type Review } from '../games/review.js';
import { useSan } from '../i18n/useSan.js';
import { useIsNewPlayer } from '../players/usePlayer.js';
import { usePrefs } from '../prefs.js';
import { Say } from '../voice/Say.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { button } from './ui.js';

const LINE_PLIES = 8;
const KEPT_MS = 3_600_000;

interface Props {
  game: GameDetail;
  review: Review;
  ply: number;
  exploration: Exploration | null;
  analysis: PositionAnalysis | null;
  onExplore: (exploration: Exploration | null) => void;
  onStep: (step: CoachStep | null) => void;
}

function Line({
  moves,
  firstPly,
  active,
  describedBy,
  onPick,
}: {
  moves: PlayedMove[];
  firstPly: number;
  active: number | null;
  describedBy: string;
  onPick: (index: number) => void;
}) {
  const san = useSan();
  return (
    <ol className="flex flex-wrap gap-x-1 text-sm">
      {moves.map((move, i) => {
        const ply = firstPly + i;
        return (
          <li key={i}>
            <MoveButton
              move={move}
              label={lineText([move.san], ply, san, i === 0)}
              active={active === i + 1}
              describedBy={describedBy}
              onPlay={() => onPick(i + 1)}
            />
          </li>
        );
      })}
    </ol>
  );
}

/** Free questions about the move, asked from the position it leads to. */
function AskAboutMove({
  scope,
  fen,
  history,
  move,
}: {
  scope: string;
  fen: string;
  history: string[];
  move: string;
}) {
  const { t } = useTranslation();
  const { answers, ask } = useAsk(scope);
  return (
    <AskCoach
      answers={answers}
      onAsk={(question) => ask(question, fen, history)}
      placeholder={t('review.ask.placeholder', { move })}
    />
  );
}

function Explanation({
  explanation,
  ply,
  startFen,
  exploration,
  describedBy,
  onExplore,
}: {
  explanation: MoveExplanation;
  ply: number;
  startFen: string;
  exploration: Exploration | null;
  describedBy: string;
  onExplore: (exploration: Exploration) => void;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const parts = explanationParts(t, san, explanation, ply);
  // Punctuation right after a line stays on the line's last move instead of wrapping alone.
  const glue = (p: number) => {
    const next = parts[p + 1];
    return typeof next === 'string' ? (/^[^\s]+/.exec(next)?.[0] ?? '') : '';
  };
  return (
    <p>
      {parts.map((part, p) => {
        if (typeof part === 'string') {
          return <Fragment key={p}>{p > 0 ? part.slice(glue(p - 1).length) : part}</Fragment>;
        }
        const moves = sanLine(startFen, part.moves);
        const active = exploration?.kind === part.kind ? exploration.index : null;
        const shown = moves.slice(part.from, part.to);
        return (
          <Fragment key={p}>
            {shown.map((move, i) => {
              const index = part.from + i;
              const movePly = part.firstPly + index;
              const button = (
                <MoveButton
                  move={move}
                  label={lineText([move.san], movePly, san, i === 0)}
                  active={active === index + 1}
                  describedBy={describedBy}
                  onPlay={() => onExplore({ kind: part.kind, startFen, moves, index: index + 1 })}
                />
              );
              const tail = i === shown.length - 1 ? glue(p) : '';
              return (
                <Fragment key={index}>
                  {i > 0 && ' '}
                  {tail ? (
                    <span className="whitespace-nowrap">
                      {button}
                      {tail}
                    </span>
                  ) : (
                    button
                  )}
                </Fragment>
              );
            })}
          </Fragment>
        );
      })}
    </p>
  );
}

function Steps({
  steps,
  fens,
  restored,
  onStep,
}: {
  steps: CoachStep[];
  fens: readonly string[];
  /** The player asked for them on an earlier visit: the board waits for them to pick a step. */
  restored: boolean;
  onStep: (step: CoachStep | null) => void;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [followed, setFollowed] = useState(!restored);
  const step = steps[index]!;
  const goTo = (next: number) => {
    setIndex(next);
    setFollowed(true);
  };
  useEffect(() => {
    if (followed) onStep(step);
  }, [followed, step, onStep]);
  useSpeak(step.text, { channel: 'review', skipInitial: restored });
  useEffect(() => () => onStep(null), [onStep]);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">
        {t('review.comment.step', { n: index + 1, total: steps.length })}
      </p>
      <p aria-live="polite">
        <CoachText text={step.text} fens={fens} />
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className={button}
          disabled={index === 0}
          onClick={() => goTo(index - 1)}
        >
          {t('review.comment.back')}
        </button>
        <button
          type="button"
          className={button}
          disabled={index === steps.length - 1}
          onClick={() => goTo(index + 1)}
        >
          {t('review.comment.next')}
        </button>
      </div>
    </div>
  );
}

/** A step answer takes up to a minute: say what the coach is doing and for how long. */
function Progress({ stage }: { stage: CoachStage }) {
  const { t } = useTranslation();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-col gap-1 py-1">
      <p role="status" className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className="mt-2 size-2 shrink-0 animate-pulse rounded-full bg-accent"
        />
        {t(`review.comment.stage.${stage}`)}
      </p>
      <p className="text-xs text-muted tabular-nums">{t('review.comment.elapsed', { seconds })}</p>
    </div>
  );
}

function MoveComment({
  gameId,
  ply,
  fens,
  onStep,
}: {
  gameId: string;
  ply: number;
  fens: readonly string[];
  onStep: (step: CoachStep | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const isNew = useIsNewPlayer();
  const coach = coachSettings(prefs, i18n.language, isNew);
  const draftKey = `${gameId}:${ply}`;
  const draft = useCoachStore((s) => s.drafts[draftKey]);
  const { text = '', stage = 'thinking' } = draft ?? {};
  // Asked for by the player only, and still running or ready when they come back to the move.
  const comment = useQuery({
    queryKey: ['move-comment', gameId, ply, coach.lang, coach.tone, coach.simple],
    enabled: false,
    retry: false,
    gcTime: KEPT_MS,
    queryFn: () => {
      let written = '';
      const { setDraft } = useCoachStore.getState();
      setDraft(draftKey, { text: '', stage: 'thinking' });
      return commentMove(
        gameId,
        ply,
        { lang: coach.lang, tone: coach.tone, ...(coach.simple && { simple: true }) },
        (delta) => {
          written += delta;
          setDraft(draftKey, { text: written });
        },
        (next) => setDraft(draftKey, { stage: next }),
        new AbortController().signal,
      );
    },
  });
  const [restored] = useState(!!comment.data);
  const answer = comment.data?.text ?? (comment.isFetching ? text : '');
  const steps = comment.data?.steps;
  useSpeak(steps && steps.length > 0 ? null : comment.data?.text, {
    channel: 'review',
    skipInitial: true,
  });

  return (
    <div className="flex flex-col gap-1 rounded-xl bg-soft px-3 py-2">
      {steps && steps.length > 0 ? (
        <Steps steps={steps} fens={fens} restored={restored} onStep={onStep} />
      ) : answer ? (
        <p aria-live="polite">
          <CoachText text={answer} fens={fens} />
        </p>
      ) : comment.isFetching ? (
        <Progress stage={stage} />
      ) : (
        <button type="button" className={button} onClick={() => void comment.refetch()}>
          {t('review.comment.ask')}
        </button>
      )}
      {comment.data?.source === 'facts' && (
        <p className="text-xs text-muted">{t('review.comment.facts')}</p>
      )}
      {comment.isError && (
        <p role="alert" className="text-danger">
          {t('review.comment.failed')}
        </p>
      )}
    </div>
  );
}

export function MovePanel({ game, review, ply, exploration, analysis, onExplore, onStep }: Props) {
  const { t } = useTranslation();
  const san = useSan();
  const hint = useId();
  const view = game.moves.find((m) => m.ply === ply);
  const move = review.moves[ply - 1];
  if (!view || !move) return null;

  const before = fenAt(review, ply - 1);
  const mover: Side = before.split(' ')[1] === 'w' ? 'white' : 'black';
  const scoreBefore = scoreAt(game, ply - 1);
  const scoreAfter = scoreAt(game, ply);
  const after = scoreAfter
    ? formatScore(scoreAfter)
    : ply === review.moves.length
      ? game.result
      : null;
  const mark = MARKS[view.classification];
  const note = review.notes[ply];
  const reason = game.reasons.find((r) => r.ply === ply);
  const played = view.bestMove === null || view.bestMove === move.uci;
  const best = played ? [] : lineOf(before, view.pv.slice(0, LINE_PLIES));
  const next = game.moves.find((m) => m.ply === ply + 1);
  const follow = next ? lineOf(move.fenAfter, next.pv.slice(0, LINE_PLIES)) : [];
  const shown = (kind: ExploreKind) => (exploration?.kind === kind ? exploration.index : null);
  const explore = (kind: ExploreKind, startFen: string, moves: PlayedMove[]) => (index: number) =>
    onExplore({ kind, startFen, moves, index });

  const offered = chanceAt(game.moves, ply - 1);
  const chance = chanceAt(game.moves, ply);
  const clockMs = clocksOf(game.moves, game.timeControl)[ply];
  const spent = spentMs(clocksOf(game.moves, game.timeControl), ply, game.timeControl);
  const trouble = clockMs !== undefined && clockMs < (troubleBelowMs(game.timeControl) ?? 0);
  const engineLine = analysis?.lines[0];
  const trying = exploration?.kind === 'try';
  const noteText = note && t(`review.note.${note.position}`);
  const missedText =
    offered?.outcome === 'missed' &&
    mover === game.myColor &&
    chanceText(t, moveLabel(review, san, offered.error), offered.error.explanation);
  const chanceLine =
    chance &&
    t(`review.chance.${mover === game.myColor ? 'their' : 'your'}.${chance.outcome}`, {
      move: moveLabel(review, san, chance.reply, false),
    });

  return (
    <section
      aria-label={t('review.panel.label')}
      className={`flex flex-col gap-2 rounded-2xl border border-line p-4 text-sm ${isError(view.classification) ? 'bg-warn' : 'bg-surface'}`}
    >
      <p id={hint} hidden>
        {t('review.preview.hint')}
      </p>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="tabular-nums font-semibold">
          {moveNumber(ply)} {san(move.san)}
          {mark && <span className={`ml-0.5 ${mark.color}`}>{mark.mark}</span>}
        </span>
        {note ? (
          <span className="text-soft-ink">{t('review.note.label')}</span>
        ) : (
          <span className={mark?.color ?? 'text-muted'}>
            {t(`coach.grades.${view.classification}`)}
          </span>
        )}
        {scoreBefore && after && (
          <span className="ml-auto tabular-nums text-muted">
            {t('review.panel.eval', { before: formatScore(scoreBefore), after })}
          </span>
        )}
      </p>
      {clockMs !== undefined && (
        <p className={`text-xs ${trouble ? 'text-danger' : 'text-muted'}`}>
          {spent === null
            ? t('review.panel.clock', { left: formatClock(clockMs) })
            : t('review.panel.clockSpent', {
                left: formatClock(clockMs),
                spent: formatClock(spent),
              })}
          {trouble && ` · ${t('review.panel.trouble')}`}
        </p>
      )}
      {reason && (
        <div aria-label={t('reason.review')} role="group" className="flex flex-col gap-1">
          <p className="text-muted italic">{t('reason.said', { reason: reason.text })}</p>
          <p>
            <CoachText text={reason.comment} fens={[before, move.fenAfter]} />
          </p>
        </div>
      )}
      <Say
        channel="review"
        text={sentences([
          noteText,
          missedText,
          view.explanation && explanationText(t, san, view.explanation, ply),
          chanceLine,
        ])}
      />
      {noteText && <p className="text-soft-ink">{noteText}</p>}
      {missedText && (
        <p className="text-warn-ink">
          <CoachText text={missedText} fens={[before]} />
        </p>
      )}
      {view.explanation && (
        <Explanation
          explanation={view.explanation}
          ply={ply}
          startFen={lineStartsAfter(view.explanation) ? move.fenAfter : before}
          exploration={exploration}
          describedBy={hint}
          onExplore={onExplore}
        />
      )}
      {chance && (
        <p className={chance.outcome === 'punished' ? 'text-soft-ink' : ''}>{chanceLine}</p>
      )}
      {game.canEdit && (
        <MoveComment
          key={`comment-${ply}`}
          gameId={game.id}
          ply={ply}
          fens={[before, move.fenAfter]}
          onStep={onStep}
        />
      )}
      <AskAboutMove
        key={`ask-${ply}`}
        scope={`game:${game.id}:${ply}`}
        fen={move.fenAfter}
        history={review.moves.slice(0, ply).map((m) => m.san)}
        move={`${moveNumber(ply)} ${san(move.san)}`}
      />

      <Suggestions
        key={`suggestions-${ply}`}
        suggestions={view.suggestions}
        fen={before}
        played={move.uci}
      />
      {best.length > 0 && (
        <div className="flex flex-col gap-1">
          <p>{t('review.best', { move: san(best[0]!.san) })}</p>
          <Line
            describedBy={hint}
            moves={best}
            firstPly={ply}
            active={shown('best')}
            onPick={explore('best', before, best)}
          />
        </div>
      )}
      {follow.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-muted">{t('review.panel.after', { move: san(move.san) })}</p>
          <Line
            describedBy={hint}
            moves={follow}
            firstPly={ply + 1}
            active={shown('after')}
            onPick={explore('after', move.fenAfter, follow)}
          />
        </div>
      )}

      {trying ? (
        <p aria-live="polite" className="tabular-nums">
          {exploration.index === 0
            ? t('review.panel.trying', { side: t(`colors.${mover}`) })
            : engineLine && analysis
              ? t('review.panel.engine', {
                  score: formatScore(
                    whiteScore(
                      engineLine.score,
                      analysis.fen.split(' ')[1] === 'w' ? 'white' : 'black',
                    ),
                  ),
                  move: engineLine.pv[0] ? san(sanOf(analysis.fen, engineLine.pv[0])) : '—',
                })
              : t('review.panel.thinking')}
        </p>
      ) : (
        <button
          type="button"
          className={button}
          onClick={() => onExplore({ kind: 'try', startFen: before, moves: [], index: 0 })}
        >
          {t('review.panel.try')}
        </button>
      )}
    </section>
  );
}
