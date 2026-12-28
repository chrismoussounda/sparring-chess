import {
  campPlan,
  isPromotionMove,
  legalDests,
  replay,
  sideOf,
  START_FEN,
  type SavedCampView,
} from '@sparring/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { PromotionDialog } from '../components/board/PromotionDialog.js';
import { BoardLayout } from '../components/BoardLayout.js';
import { NeedsPlayer } from '../components/EmptyState.js';
import { PageHeader } from '../components/PageHeader.js';
import { button } from '../components/ui.js';
import { CampList } from '../camp/CampList.js';
import { NewProgram } from '../camp/NewProgram.js';
import { ProgramCard } from '../camp/ProgramCard.js';
import { CampPanel } from '../camp/CampPanel.js';
import { CampSetupForm } from '../camp/CampSetupForm.js';
import { CampSummary } from '../camp/CampSummary.js';
import { useCamp, type CampReview, type CampSetup } from '../camp/useCamp.js';
import { useCampCard } from '../camp/useCampCard.js';
import { usePrograms } from '../camp/usePrograms.js';
import { useDropCamp, useSavedCamps } from '../camp/useSavedCamps.js';
import { LoadError } from '../components/LoadError.js';
import { Spinner } from '../components/Spinner.js';
import { useDevice } from '../players/device.js';

export function CampPage() {
  const search = useSearch({ from: '/camp' });
  const { t } = useTranslation();
  const device = useDevice();
  if (!device) {
    return (
      <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        <PageHeader title={t('camp.title')} />
        <NeedsPlayer text={t('needsPlayer.camp')} />
      </main>
    );
  }
  if (search.review) return <CampReviewPage id={search.review} />;
  if (search.elo === undefined) return <CampSetupPage />;
  const setup: CampSetup = {
    color: search.color,
    opening: search.opening ?? null,
    elo: search.elo,
    personality: search.personality,
  };
  return <SavedCamp key={JSON.stringify(setup)} setup={setup} />;
}

function CampSetupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const camps = useSavedCamps();
  const programs = usePrograms();
  const drop = useDropCamp();
  const list = camps.data ?? [];
  const start = (setup: CampSetup) =>
    void navigate({ to: '/camp', search: { ...setup, opening: setup.opening ?? undefined } });
  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:h-dvh md:gap-3 md:overflow-hidden md:px-8">
      <PageHeader title={t('camp.title')} />
      <h1 className="sr-only">{t('camp.title')}</h1>
      <CampSetupForm
        onStart={start}
        saved={new Map(list.map((camp) => [campPlan(camp), camp]))}
        before={
          <>
            {programs.data?.map((view) => (
              <ProgramCard key={view.id} view={view} />
            ))}
            {programs.data && <NewProgram followed={programs.data} />}
            {list.length > 0 && (
              <CampList
                camps={list}
                onResume={({ color, opening, elo, personality }) =>
                  start({ color, opening, elo, personality })
                }
                onDrop={drop.mutate}
              />
            )}
          </>
        }
      />
    </main>
  );
}

/** The camp of these settings, from where the player left it when there is one. */
function SavedCamp({ setup }: { setup: CampSetup }) {
  const { t } = useTranslation();
  const camps = useSavedCamps();
  // Started without the list, the camp's first move would be saved over the one left in progress.
  if (!camps.data) {
    return (
      <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        <PageHeader title={t('camp.title')} />
        {camps.isError ? (
          <LoadError text={t('camp.saved.failed')} onRetry={() => void camps.refetch()} />
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> {t('camp.saved.loading')}
          </p>
        )}
      </main>
    );
  }
  const saved = camps.data.find((camp) => campPlan(camp) === campPlan(setup)) ?? null;
  return <Camp setup={setup} saved={saved} />;
}

function CampReviewPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const card = useCampCard(id);
  const review = useMemo(
    () => (card.data ? { id: card.data.id, moves: card.data.moves } : null),
    [card.data],
  );
  if (!card.data || !review) {
    return (
      <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        <PageHeader title={t('camp.title')} />
        {card.isError ? (
          <LoadError text={t('camp.review.missing')} onRetry={() => void card.refetch()} />
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> {t('camp.review.loading')}
          </p>
        )}
      </main>
    );
  }
  const { color, opening, elo } = card.data;
  return <Camp setup={{ color, opening, elo, personality: 'human' }} review={review} key={id} />;
}

function Camp({
  setup,
  review = null,
  saved = null,
}: {
  setup: CampSetup;
  review?: CampReview | null;
  saved?: SavedCampView | null;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const camp = useCamp(setup, review, saved);
  const { chess, moves } = useMemo(() => replay(START_FEN, camp.moves), [camp.moves]);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const turn = camp.current?.turn ?? null;
  const last = moves.at(-1);
  const myTurn =
    camp.current !== null &&
    sideOf(chess.turn()) === setup.color &&
    !camp.pending &&
    !camp.failed &&
    !turn?.over;
  const title = t('camp.title');

  if (camp.unauthorized) {
    return (
      <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        <PageHeader title={title} />
        <NeedsPlayer text={t('needsPlayer.camp')} />
      </main>
    );
  }

  return (
    <BoardLayout
      title={title}
      barLabel={title}
      bar={
        <>
          <BarButton
            icon={BAR_ICONS.back}
            label={t('camp.bar.setup')}
            onClick={() => void navigate({ to: '/camp', search: {} })}
          />
          <BarButton
            icon={BAR_ICONS.takeback}
            label={t('camp.bar.back')}
            onClick={camp.back}
            disabled={!camp.canGoBack}
          />
          <BarButton
            icon={BAR_ICONS.learn}
            label={t('camp.bar.summary')}
            onClick={() => setShowSummary((shown) => !shown)}
            pressed={showSummary}
          />
        </>
      }
      under={
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            className={button}
            onClick={() => void navigate({ to: '/camp', search: {} })}
          >
            {t('camp.bar.setup')}
          </button>
          <button type="button" className={button} onClick={camp.back} disabled={!camp.canGoBack}>
            {t('camp.bar.back')}
          </button>
          <button
            type="button"
            className={button}
            aria-pressed={showSummary}
            onClick={() => setShowSummary((shown) => !shown)}
          >
            {t('camp.bar.summary')}
          </button>
        </div>
      }
      board={
        <>
          <Board
            fen={chess.fen()}
            orientation={setup.color}
            turn={sideOf(chess.turn())}
            movable={myTurn ? setup.color : undefined}
            dests={legalDests(chess)}
            lastMove={last ? [last.from, last.to] : undefined}
            check={chess.inCheck()}
            onMove={(from, to, piece) => {
              if (!piece && isPromotionMove(chess, from as never, to as never))
                setPromotion({ from, to });
              else camp.play(`${from}${to}${piece ?? ''}`);
            }}
          />
          {promotion && (
            <PromotionDialog
              color={setup.color}
              onPick={(piece) => {
                camp.play(promotion.from + promotion.to + piece);
                setPromotion(null);
              }}
              onCancel={() => setPromotion(null)}
            />
          )}
        </>
      }
    >
      <CampPanel
        turn={turn}
        pending={camp.pending}
        failed={camp.failed}
        canGoBack={camp.canGoBack}
        onBack={camp.back}
        onBranch={camp.branch}
        onRetry={camp.resend}
        onRestart={review ? undefined : camp.restart}
        studied={camp.studied}
        reviewing={review !== null}
        nextReview={camp.nextReview}
        gradeFailed={camp.gradeFailed}
        onRegrade={camp.regrade}
        summary={(showSummary || turn?.over) && <CampSummary summary={camp.summary} />}
      />
    </BoardLayout>
  );
}
