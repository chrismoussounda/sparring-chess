import { REVIEW_PAGE, type ReviewItem } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { BoardPanes, BoardScreen } from '../components/BoardLayout.js';
import { NeedsPlayer } from '../components/EmptyState.js';
import { BoardSkeleton } from '../components/BoardSkeleton.js';
import { Skeleton } from '../components/Skeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { LoadError } from '../components/LoadError.js';
import { PuzzleTrainer } from '../components/PuzzleTrainer.js';
import { button, card, eyebrow, primaryButton } from '../components/ui.js';
import { reviewSide, reviewTarget, type ReviewTarget } from '../review/target.js';
import { useReview, useReviewCount, type ReviewResult } from '../review/useReview.js';

const NO_DESTS = new Map<string, string[]>();
const ignoreMove = () => {};

export function ReviewPage() {
  const { t } = useTranslation();
  const review = useReview();
  const { item, items, index } = review;
  const title = t('reviewQueue.title');
  const panel = <RoundPanel items={items} index={index} results={review.results} />;

  if (item && review.puzzle)
    return (
      <BoardScreen title={title}>
        <PuzzleTrainer
          key={item.id}
          puzzle={review.puzzle}
          attempts={null}
          focus={null}
          training={<Progress item={item} index={index} total={items.length} />}
          panel={panel}
          onAttempt={review.onAttempt}
          onEnd={review.next}
          onNext={review.next}
        />
      </BoardScreen>
    );

  if (item && !review.puzzleLoading) {
    const target = reviewTarget(item);
    const side = reviewSide(item);
    return (
      <BoardScreen title={title}>
        <BoardPanes
          fit
          barLabel={title}
          bar={
            <BarButton icon={BAR_ICONS.next} label={t('reviewQueue.skip')} onClick={review.next} />
          }
          board={
            <Board
              key={item.id}
              fen={item.fen}
              orientation={side}
              turn={side}
              dests={NO_DESTS}
              check={false}
              onMove={ignoreMove}
            />
          }
        >
          <Progress item={item} index={index} total={items.length} />
          <section className={card}>
            <p className="text-sm">
              {t(target ? `reviewQueue.elsewhere.${target.kind}` : 'reviewQueue.missing')}
            </p>
            <div className="flex flex-wrap gap-2">
              {target && <OpenLink target={target} />}
              <button type="button" className={`${button} max-md:hidden`} onClick={review.next}>
                {t('reviewQueue.skip')}
              </button>
            </div>
          </section>
          {panel}
        </BoardPanes>
      </BoardScreen>
    );
  }

  if (review.handle && item)
    return (
      <BoardScreen title={title}>
        <BoardSkeleton label={t('reviewQueue.loading')} fit panel={panel} />
      </BoardScreen>
    );
  // Not a board yet: with nothing due, the navigation would leave and come back.
  if (review.handle && review.loading)
    return (
      <main className="flex grow flex-col gap-5 px-4 py-4 md:px-8 md:py-6">
        <PageHeader title={title} />
        <Skeleton label={t('reviewQueue.loading')} cards={1} />
      </main>
    );
  return (
    <main className="flex grow flex-col gap-5 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={title} />
      <h1 className="sr-only">{title}</h1>
      {!review.handle ? (
        <NeedsPlayer text={t('needsPlayer.review')} />
      ) : (
        <div className="flex grow flex-col items-center justify-center pb-[10vh]">
          <section className={`${card} w-full max-w-md p-6`} aria-live="polite">
            {review.failed ? (
              <LoadError text={t('reviewQueue.loadFailed')} onRetry={review.retry} />
            ) : (
              <QueueEnd walked={items.length > 0} onAgain={review.again} />
            )}
          </section>
        </div>
      )}
    </main>
  );
}

/** The walk takes one page of the queue: positions past it, or skipped, are still due. */
function QueueEnd({ walked, onAgain }: { walked: boolean; onAgain: () => void }) {
  const { t } = useTranslation();
  const left = useReviewCount();
  return (
    <>
      <p className="text-sm">
        {!walked
          ? t('reviewQueue.empty')
          : left > 0
            ? t('reviewQueue.doneMore', { count: left })
            : t('reviewQueue.done')}
      </p>
      <div className="flex flex-wrap gap-2">
        {walked && (
          <button type="button" className={left > 0 ? primaryButton : button} onClick={onAgain}>
            {t(left > 0 ? 'reviewQueue.nextRound' : 'reviewQueue.again')}
          </button>
        )}
        <Link to="/learn" className={walked && left > 0 ? button : primaryButton}>
          {t('reviewQueue.learn')}
        </Link>
        <Link to="/" className={button}>
          {t('common.home')}
        </Link>
      </div>
    </>
  );
}

function Progress({ item, index, total }: { item: ReviewItem; index: number; total: number }) {
  const { t } = useTranslation();
  return (
    <p className="flex items-center gap-2 text-sm">
      <span className="rounded-lg border border-line px-2 py-0.5 font-semibold">
        {t(`reviewQueue.source.${item.source}`)}
      </span>
      <span className="text-muted">
        {t(total >= REVIEW_PAGE ? 'reviewQueue.progressRound' : 'reviewQueue.progress', {
          current: index + 1,
          total,
        })}
      </span>
    </p>
  );
}

const RESULT_STYLE: Record<ReviewResult, string> = {
  clean: 'text-accent',
  hinted: 'text-warn-ink',
  missed: 'text-danger',
  skipped: 'text-muted',
};

function RoundPanel(props: {
  items: readonly ReviewItem[];
  index: number;
  results: readonly (ReviewResult | undefined)[];
}) {
  const { t } = useTranslation();
  return (
    <section className={`${card} hidden md:flex`} aria-labelledby="review-round">
      <h2 id="review-round" className={eyebrow}>
        {t('reviewQueue.round.title')}
      </h2>
      <ol className="flex flex-col text-sm">
        {props.items.map((item, i) => {
          const result = props.results[i];
          const now = i === props.index;
          return (
            <li
              key={item.id}
              aria-current={now ? 'step' : undefined}
              className={`flex items-baseline justify-between gap-3 rounded-xl px-3 py-1.5 ${now ? 'bg-soft font-semibold' : ''}`}
            >
              <span>
                <span className="text-muted tabular-nums">{i + 1}.</span>{' '}
                {t(`reviewQueue.source.${item.source}`)}
              </span>
              {result ? (
                <span className={`text-xs font-semibold ${RESULT_STYLE[result]}`}>
                  {t(`reviewQueue.round.result.${result}`)}
                </span>
              ) : (
                now && <span className="text-xs text-muted">{t('reviewQueue.round.now')}</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function OpenLink({ target }: { target: ReviewTarget }) {
  const { t } = useTranslation();
  const className = primaryButton;
  const label = t('reviewQueue.open');
  switch (target.kind) {
    case 'lesson':
      return (
        <Link to="/learn/$id" params={{ id: target.id }} className={className}>
          {label}
        </Link>
      );
    case 'endgameLesson':
      return (
        <Link to="/endgames" search={{ lesson: target.lesson }} className={className}>
          {label}
        </Link>
      );
    case 'ownEndgame':
      return (
        <Link to="/endgames" search={{ own: target.own }} className={className}>
          {label}
        </Link>
      );
    case 'camp':
      return (
        <Link to="/camp" search={{ review: target.id }} className={className}>
          {label}
        </Link>
      );
    case 'opening':
      return (
        <Link
          to="/openings/drill"
          search={{ color: target.color, mode: 'review' }}
          className={className}
        >
          {label}
        </Link>
      );
  }
}
