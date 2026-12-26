import {
  isError,
  isPromotionMove,
  legalDests,
  pickLanguage,
  replayGoal,
  threeLink,
  type CoachStep,
  type GameDetail,
  type MoveCommentView,
  type Side,
} from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { Chess, type Square } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { coachSettings } from '../coach/settings.js';
import { ActionBar, BarButton, NavigationButtons } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { PromotionDialog } from '../components/board/PromotionDialog.js';
import { EvalBar } from '../components/EvalBar.js';
import { EvalGraph } from '../components/EvalGraph.js';
import { LearnLink } from '../components/LearnLink.js';
import { LoadError } from '../components/LoadError.js';
import { MoveList } from '../components/MoveList.js';
import { MoveNavigation } from '../components/MoveNavigation.js';
import { MovePanel } from '../components/MovePanel.js';
import { OpenOnBoard } from '../components/OpenOnBoard.js';
import { PgnButtons } from '../components/PgnButtons.js';
import { BoardScreen } from '../components/BoardLayout.js';
import { BoardSkeleton } from '../components/BoardSkeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { button, card, eyebrow, primaryButton, tapArea } from '../components/ui.js';
import { whiteScore } from '../engine/evaluation.js';
import { useAnalysis } from '../engine/useAnalysis.js';
import { useRetryAnalysis } from '../games/useRetryAnalysis.js';
import { fetchGame, fetchMoveComments, summarizeGame } from '../games/api.js';
import { chanceAt, chanceText, moveLabel } from '../games/chances.js';
import { explanationText } from '../games/explain.js';
import { stepShapes } from '../games/steps.js';
import { exploredFen, tryMove, type Exploration } from '../games/explore.js';
import { clocksOf, troubleBelowMs } from '../games/clock.js';
import { whiteCurve } from '../games/graph.js';
import { MARKS } from '../games/marks.js';
import { firstMomentPly, keyMoments } from '../games/moments.js';
import { fenAt, moveNumber, reviewOf, sanOf, scoreAt, type Review } from '../games/review.js';
import { useSan } from '../i18n/useSan.js';
import { BookExitPanel } from '../openings/BookExitPanel.js';
import { ApiError } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { usePrefs } from '../prefs.js';
import { markReviewed } from '../training/api.js';
import { setDesktopMicSlot } from '../voice/micSlot.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { isAnalysing } from '../games/status.js';

const POLL_MS = 5000;
const NO_DESTS = new Map<string, string[]>();

export function GamePage() {
  const { t } = useTranslation();
  const { id } = useParams({ from: '/games/$id' });
  const game = useQuery({
    queryKey: ['game', id],
    queryFn: () => fetchGame(id),
    refetchInterval: (query) =>
      query.state.data && isAnalysing(query.state.data) ? POLL_MS : false,
  });
  const review = useMemo(() => (game.data ? reviewOf(game.data) : null), [game.data]);
  const unknown = game.error instanceof ApiError && game.error.status === 404;

  if (game.data && review) return <GameReview game={game.data} review={review} />;
  if (game.isPending)
    return (
      <BoardScreen title={t('review.title')}>
        <BoardSkeleton label={t('player.loading')} />
      </BoardScreen>
    );
  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8">
      <PageHeader title={t('review.title')} />
      {unknown || game.data ? (
        <p role="alert" className="text-muted">
          {unknown ? t('review.unknown') : t('review.unreadable')}
        </p>
      ) : (
        <LoadError text={t('review.loadFailed')} onRetry={game.refetch} />
      )}
    </main>
  );
}

function GameReview({ game, review }: { game: GameDetail; review: Review }) {
  const { t, i18n } = useTranslation();
  const search = useSearch({ from: '/games/$id' });
  const device = useDevice();
  const analysed = game.analysisStatus === 'done';
  useEffect(() => {
    // A game still being analysed is not reviewed yet: the daily plan should still offer it.
    if (device && analysed) markReviewed(game.id).catch(() => undefined);
  }, [device, analysed, game.id]);
  const [ply, setPly] = useState(() =>
    Math.min(
      search.ply ?? (search.moment === 'first' ? (firstMomentPly(game, review) ?? 0) : 0),
      review.moves.length,
    ),
  );
  const [exploration, setExploration] = useState<Exploration | null>(null);
  const [step, setStep] = useState<CoachStep | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [orientation, setOrientation] = useState<Side>(game.myColor);
  const boardRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const flip = () => setOrientation((o) => (o === 'white' ? 'black' : 'white'));
  const last = review.moves.length;
  const shown = exploration ? null : step;
  const fen = shown ? shown.fen : exploration ? exploredFen(exploration) : fenAt(review, ply);
  const move = exploration
    ? exploration.moves[exploration.index - 1]
    : ply > 0
      ? review.moves[ply - 1]
      : undefined;
  const turn: Side = fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const opponent = game[game.myColor === 'white' ? 'black' : 'white'];
  const trying = exploration?.kind === 'try';
  const chess = useMemo(() => new Chess(fen), [fen]);
  const analysis = useAnalysis(trying && exploration.index > 0 ? fen : null);
  const engineMove = analysis?.lines[0]?.pv[0];

  const explore = (next: Exploration | null) => {
    setExploration(next);
    if (next) boardRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const selectPly = (next: number) => {
    setExploration(null);
    setPly(next);
  };
  const selectMoment = (next: number) => {
    selectPly(next);
    // The moment's panel sits above the list: bring it back into view in the scrolling aside.
    requestAnimationFrame(() =>
      panelRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    );
  };
  const playTry = (uci: string) => setExploration(tryMove(exploration, fen, uci) ?? exploration);
  const onMove = (from: string, to: string, promotion?: string) => {
    if (isPromotionMove(chess, from as Square, to as Square) && !promotion)
      setPromotion({ from, to });
    else playTry(from + to + (promotion ?? ''));
  };

  const view = exploration ? undefined : game.moves.find((m) => m.ply === ply);
  const missed =
    view && (isError(view.classification) || view.note) && view.bestMove !== view.uci
      ? view.bestMove
      : null;
  const shapes: DrawShape[] = shown
    ? stepShapes(shown)
    : engineMove
      ? [
          {
            orig: engineMove.slice(0, 2) as Key,
            dest: engineMove.slice(2, 4) as Key,
            brush: 'paleGreen',
          },
        ]
      : missed
        ? [{ orig: missed.slice(0, 2) as Key, dest: missed.slice(2, 4) as Key, brush: 'green' }]
        : [];

  const stepper = exploration
    ? {
        ply: exploration.index,
        last: exploration.moves.length,
        go: (i: number) =>
          setExploration({
            ...exploration,
            index: Math.max(0, Math.min(exploration.moves.length, i)),
          }),
      }
    : { ply, last, go: (p: number) => selectPly(Math.max(0, Math.min(last, p))) };
  const navigation = exploration ? (
    <MoveNavigation
      ply={exploration.index}
      last={exploration.moves.length}
      onNavigate={(i) =>
        setExploration({
          ...exploration,
          index: Math.max(0, Math.min(exploration.moves.length, i)),
        })
      }
    />
  ) : (
    <MoveNavigation
      ply={ply}
      last={last}
      onNavigate={(p) => selectPly(Math.max(0, Math.min(last, p)))}
    />
  );

  return (
    <BoardScreen title={t('review.title')}>
      <div className="flex min-h-0 flex-1 flex-col gap-2 md:flex-row md:gap-6 tall:flex-col tall:gap-3">
        {/* On phones the board stays in view while the review scrolls beneath it. */}
        <div
          ref={boardRef}
          className="flex min-h-0 shrink basis-[calc(100vw-2rem)] justify-center [container-type:size] md:block md:w-[min(calc(100dvh-8rem),max(55%,100%-24rem))] md:shrink-0 md:basis-auto md:[container-type:normal] tall:mx-auto tall:w-[min(100%,calc(100dvh-30rem))]"
        >
          <div className="flex w-[min(100cqw,100cqh)] flex-col gap-2 md:w-full">
            <div className="flex gap-1.5">
              {game.analysisStatus === 'done' && (
                <EvalBar
                  score={
                    exploration
                      ? analysis?.lines[0]
                        ? whiteScore(analysis.lines[0].score, turn)
                        : null
                      : scoreAt(game, ply)
                  }
                  result={
                    !exploration && ply === last
                      ? (game.result as '1-0' | '0-1' | '1/2-1/2')
                      : undefined
                  }
                  orientation={orientation}
                />
              )}
              <div className="relative min-w-0 flex-1">
                <Board
                  fen={fen}
                  orientation={orientation}
                  player={game.myColor}
                  turn={turn}
                  movable={shown ? undefined : turn}
                  dests={shown ? NO_DESTS : legalDests(chess)}
                  lastMove={
                    shown
                      ? shown.lastMove
                        ? [shown.lastMove.slice(0, 2), shown.lastMove.slice(2, 4)]
                        : undefined
                      : move
                        ? [move.from, move.to]
                        : undefined
                  }
                  check={shown ? chess.inCheck() : move ? /[+#]/.test(move.san) : false}
                  shapes={shapes}
                  onMove={onMove}
                  voiceCommands={{ flip }}
                />
                {promotion && (
                  <PromotionDialog
                    color={turn}
                    onPick={(piece) => {
                      playTry(promotion.from + promotion.to + piece);
                      setPromotion(null);
                    }}
                    onCancel={() => setPromotion(null)}
                  />
                )}
              </div>
            </div>
            <div className="hidden items-center gap-2 md:flex">
              <div ref={setDesktopMicSlot} className="-my-0.5 shrink-0 empty:hidden" />
              <div className="min-w-0 flex-1">{navigation}</div>
              <button
                type="button"
                aria-label={t('play.flip')}
                title={t('play.flip')}
                className={`${button} flex h-10 w-12 shrink-0 items-center justify-center px-0`}
                onClick={flip}
              >
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="size-5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={BAR_ICONS.flip} />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <aside className="flex h-32 w-full grow flex-col gap-3 overflow-y-auto overscroll-contain md:h-auto md:min-h-0 md:min-w-0 md:flex-1 [&>*]:shrink-0">
          {exploration && (
            <div className="sticky top-0 z-10 hidden items-center justify-between gap-3 rounded-xl bg-soft py-1.5 pr-1.5 pl-3 text-sm text-soft-ink md:flex">
              <p>{t('review.panel.exploring')}</p>
              <button
                type="button"
                className={`${primaryButton} shrink-0 px-3 py-1.5`}
                onClick={() => setExploration(null)}
              >
                {t('review.panel.back')}
              </button>
            </div>
          )}
          <section aria-label={t('review.players')} className="flex flex-col gap-1">
            <Link
              to="/u/$handle"
              params={{ handle: game.player }}
              className={`${tapArea} self-start text-sm text-muted hover:underline`}
            >
              ← {t('review.back', { player: game.playerName })}
            </Link>
            {(['white', 'black'] as const).map((side) => (
              <p key={side} className="flex items-center gap-2">
                <span
                  aria-label={t(`colors.${side}`)}
                  className={`size-3 shrink-0 rounded-full border border-muted ${side === 'white' ? 'bg-white' : 'bg-black'}`}
                />
                <span
                  className={`min-w-0 flex-1 truncate ${side === game.myColor ? 'font-semibold' : ''}`}
                >
                  {game[side]}
                  {game[`${side}Rating`] !== null && (
                    <span className="font-normal text-muted"> ({game[`${side}Rating`]})</span>
                  )}
                </span>
                {game.accuracy[side] !== null && (
                  <span className="shrink-0 text-sm tabular-nums">
                    {t('profile.accuracy', { value: Math.round(game.accuracy[side]) })}
                  </span>
                )}
              </p>
            ))}
            <p className="text-xs text-muted">
              {game.result} ·{' '}
              {new Date(game.playedAt).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}
              {game.timeClass && ` · ${t(`timeClasses.${game.timeClass}`)}`}
              {game.openingName && ` · ${game.openingName}`}
            </p>
            {(game.source === 'chesscom' || game.source === 'lichess') && opponent && (
              <Link
                to="/scout"
                search={{ source: game.source, username: opponent }}
                className="text-sm text-soft-ink underline"
              >
                {t('review.scout', { name: opponent })}
              </Link>
            )}
          </section>

          {game.moves.length > 0 && (
            <EvalGraph
              curve={whiteCurve(game.moves, review)}
              ply={ply}
              grades={review.grades}
              onSelect={selectPly}
            />
          )}

          {game.analysisStatus !== 'done' && (
            <div
              aria-live="polite"
              className="flex flex-col items-start gap-2 rounded-xl bg-soft px-3 py-2 text-sm text-soft-ink"
            >
              <p>{game.analysisStatus === 'failed' ? t('review.failed') : t('review.analysing')}</p>
              {game.analysisStatus === 'failed' && game.canEdit && <RetryAnalysis id={game.id} />}
            </div>
          )}

          {game.analysisStatus === 'done' && (
            <div ref={panelRef}>
              <MovePanel
                game={game}
                review={review}
                ply={ply}
                exploration={exploration}
                analysis={analysis}
                onExplore={explore}
                onStep={setStep}
              />
            </div>
          )}

          {game.analysisStatus === 'done' && (
            <KeyMoments
              game={game}
              review={review}
              ply={exploration ? -1 : ply}
              onSelect={selectMoment}
            />
          )}

          <section
            aria-label={t('play.moves')}
            className="flex flex-col rounded-2xl border border-line bg-surface p-3"
          >
            <MoveList
              moves={review.moves}
              ply={exploration ? -1 : ply}
              onSelect={selectPly}
              grades={review.grades}
              notes={review.notes}
              clocks={clocksOf(game.moves, game.timeControl)}
              troubleBelowMs={troubleBelowMs(game.timeControl)}
              className="md:max-h-72"
            />
          </section>

          {game.canEdit && <BookExitPanel gameId={game.id} username={game.player} />}
          {game.analysisStatus === 'done' && game.canEdit && <Lessons gameId={game.id} />}

          <div className="flex flex-wrap gap-2 pb-2 [&>*]:px-3 [&>*]:text-xs">
            <OpenOnBoard fen={fen} side={orientation} />
            <PgnButtons pgn={() => game.pgn} disabled={!game.pgn} />
          </div>
        </aside>
        <ActionBar label={t('play.navigation')} mic>
          {exploration && (
            <BarButton
              icon={BAR_ICONS.back}
              label={t('play.bar.back')}
              onClick={() => setExploration(null)}
            />
          )}
          <NavigationButtons ply={stepper.ply} last={stepper.last} onNavigate={stepper.go} />
          <BarButton icon={BAR_ICONS.flip} iconOnly label={t('play.flip')} onClick={flip} />
        </ActionBar>
      </div>
    </BoardScreen>
  );
}

/** A new player's first online games get a coach comment on each mistake, written on first view. */
function useMoveComments(game: GameDetail, enabled: boolean) {
  const { i18n } = useTranslation();
  const prefs = usePrefs();
  const coach = coachSettings(prefs, i18n.language, true);
  return useQuery({
    queryKey: ['comments', game.id, coach.lang, coach.tone, coach.simple],
    queryFn: () =>
      fetchMoveComments(game.id, {
        lang: coach.lang,
        tone: coach.tone,
        ...(coach.simple && { simple: true }),
      }),
    enabled,
    staleTime: Infinity,
    retry: false,
  });
}

function MomentComment({
  comment,
  pending,
}: {
  comment: MoveCommentView | undefined;
  pending: boolean;
}) {
  const { t } = useTranslation();
  if (!comment && !pending) return null;
  return (
    <div className="mx-3 mb-2.5 flex flex-col gap-0.5 rounded-xl bg-soft px-3 py-2 text-sm">
      <p className={eyebrow}>{t('review.first.coach')}</p>
      {comment ? (
        <p>{comment.text}</p>
      ) : (
        <p role="status" className="text-muted">
          {t('review.first.writing')}
        </p>
      )}
    </div>
  );
}

function KeyMoments({
  game,
  review,
  ply,
  onSelect,
}: {
  game: GameDetail;
  review: Review;
  ply: number;
  onSelect: (ply: number) => void;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const device = useDevice();
  const detailed = game.firstOnline && game.canEdit;
  // /play starts as the device player, whose mistakes alone a revenge can target.
  const ownGame = game.canEdit && device?.username === game.player;
  const comments = useMoveComments(game, detailed);
  const byPly = new Map(comments.data?.comments.map((c) => [c.ply, c]));

  const moments = keyMoments(game, review);

  return (
    <section aria-labelledby="moments-title" className={card}>
      <h2 id="moments-title" className={eyebrow}>
        {t('review.moments')}
      </h2>
      {detailed && moments.length > 0 && (
        <p className="text-sm">
          <span className="font-semibold">{t('review.first.label')}</span> {t('review.first.note')}
        </p>
      )}
      {moments.length === 0 ? (
        <p className="text-sm text-muted">{t('review.noMoments')}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {moments.map((m) => {
            const mark = MARKS[m.classification];
            const chance = chanceAt(game.moves, m.ply - 1);
            const missed = chance?.outcome === 'missed' ? chance : null;
            const mistake = game.mistakes.find((x) => x.ply === m.ply);
            const link = mistake && threeLink(mistake);
            const replay = ownGame && mistake && replayGoal(m.winBefore) !== null;
            return (
              <li
                key={m.ply}
                className="overflow-hidden rounded-xl border border-line has-[[aria-current=step]]:border-accent has-[[aria-current=step]]:bg-soft"
              >
                <button
                  type="button"
                  aria-current={ply === m.ply ? 'step' : undefined}
                  onClick={() => onSelect(m.ply)}
                  className="flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm -outline-offset-2 hover:bg-soft"
                >
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums font-semibold">
                      {moveNumber(m.ply)} {san(review.moves[m.ply - 1]?.san ?? m.uci)}
                      {mark && <span className={`ml-0.5 ${mark.color}`}>{mark.mark}</span>}
                    </span>
                    {missed && (
                      <span className="text-xs text-warn-ink">{t('review.chance.label')}</span>
                    )}
                    {m.note ? (
                      <span className="text-xs text-soft-ink">{t('review.note.label')}</span>
                    ) : (
                      <>
                        <span className="text-xs text-muted">
                          {t(`coach.grades.${m.classification}`)}
                        </span>
                        <span className="ml-auto font-semibold text-danger tabular-nums">
                          {t('review.lost', { value: Math.round(m.winBefore - m.winAfter) })}
                        </span>
                      </>
                    )}
                  </span>
                  {missed && (
                    <span>
                      {chanceText(
                        t,
                        moveLabel(review, san, missed.error),
                        missed.error.explanation,
                      )}
                    </span>
                  )}
                  <span>
                    {m.explanation
                      ? explanationText(t, san, m.explanation, m.ply)
                      : m.bestMove && t('review.best', { move: san(sanOf(m.fen, m.bestMove)) })}
                  </span>
                </button>
                {detailed && isError(m.classification) && (
                  <MomentComment comment={byPly.get(m.ply)} pending={comments.isPending} />
                )}
                {((detailed && link && link.kind !== 'review') || replay) && (
                  <div className="flex flex-wrap gap-2 px-3 pb-2.5 [&>*]:px-3 [&>*]:py-1.5 [&>*]:text-xs">
                    {detailed && link && link.kind !== 'review' && (
                      <LearnLink link={link} gameId={game.id} />
                    )}
                    {replay && (
                      <Link
                        to="/play"
                        search={{ revenge: mistake.id, jump: 'on' }}
                        className={button}
                      >
                        {t('review.playFromMistake')}
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {comments.data?.limited && <p className="text-xs text-muted">{t('review.first.limited')}</p>}
      {comments.isError && (
        <p role="alert" className="text-sm text-danger">
          {t('review.first.failed')}
        </p>
      )}
    </section>
  );
}

function RetryAnalysis({ id }: { id: string }) {
  const { t } = useTranslation();
  const retry = useRetryAnalysis(id);
  return (
    <>
      <button
        type="button"
        className={button}
        disabled={retry.isPending}
        onClick={() => retry.mutate()}
      >
        {t('review.retry')}
      </button>
      {retry.isError && (
        <p role="alert" className="text-danger">
          {t('review.retryFailed')}
        </p>
      )}
    </>
  );
}

function Lessons({ gameId }: { gameId: string }) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const lang = pickLanguage([i18n.language]);
  const { tone } = coachSettings(prefs, i18n.language);
  const summary = useQuery({
    queryKey: ['game-summary', gameId, lang, tone],
    queryFn: () => summarizeGame(gameId, lang, tone),
    enabled: false,
    retry: false,
    gcTime: 3_600_000,
  });
  useSpeak(summary.data && sentences(summary.data.summary.lessons), {
    channel: 'summary',
    skipInitial: true,
  });

  return (
    <section aria-labelledby="lessons-title" className={card}>
      <h2 id="lessons-title" className={eyebrow}>
        {t('review.lessons')}
      </h2>
      {summary.data ? (
        <>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
            {summary.data.summary.lessons.map((lesson) => (
              <li key={lesson}>{lesson}</li>
            ))}
          </ol>
          {summary.data.limited && <p className="text-xs text-muted">{t('review.limited')}</p>}
        </>
      ) : (
        <>
          <p className="text-sm">{t('review.lessonsHelp')}</p>
          <button
            type="button"
            className={primaryButton}
            disabled={summary.isFetching}
            onClick={() => void summary.refetch()}
          >
            {summary.isFetching ? t('review.writing') : t('review.learn')}
          </button>
          {summary.isError && (
            <p role="alert" className="text-sm text-danger">
              {t('review.lessonsFailed')}
            </p>
          )}
        </>
      )}
    </section>
  );
}
