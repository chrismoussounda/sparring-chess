import { campPlan, parseProgramId } from '@sparring/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { NeedsPlayer } from '../components/EmptyState.js';
import { PageHeader } from '../components/PageHeader.js';
import { Camp } from '../camp/Camp.js';
import { CampList } from '../camp/CampList.js';
import { DecideStage } from '../camp/DecideStage.js';
import { NewProgram } from '../camp/NewProgram.js';
import { ProgramCard } from '../camp/ProgramCard.js';
import { ProgramGame } from '../camp/ProgramGame.js';
import { CampSetupForm } from '../camp/CampSetupForm.js';
import type { CampSetup } from '../camp/useCamp.js';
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
  if (search.program && search.stage && parseProgramId(search.program)) {
    const { program, stage } = search;
    return stage === 'decide' ? (
      <DecideStage key={program} id={program} />
    ) : (
      <ProgramGame key={`${program}|${stage}`} id={program} stage={stage} />
    );
  }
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
