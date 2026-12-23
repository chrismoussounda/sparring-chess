import { isPromotionMove, legalDests, replay, sideOf, START_FEN } from '@sparring/shared';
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
import { CampPanel } from '../camp/CampPanel.js';
import { CampSetupForm } from '../camp/CampSetupForm.js';
import { useCamp, type CampSetup } from '../camp/useCamp.js';
import { useDevice } from '../players/device.js';

export function CampPage() {
  const search = useSearch({ from: '/camp' });
  const navigate = useNavigate();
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
  if (search.elo === undefined) {
    return (
      <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        <PageHeader title={t('camp.title')} />
        <h1 className="sr-only">{t('camp.title')}</h1>
        <p className="max-w-prose text-sm text-muted">{t('camp.intro')}</p>
        <CampSetupForm
          onStart={(setup) =>
            void navigate({
              to: '/camp',
              search: { ...setup, opening: setup.opening ?? undefined },
            })
          }
        />
      </main>
    );
  }
  const setup: CampSetup = {
    color: search.color,
    opening: search.opening ?? null,
    elo: search.elo,
    personality: search.personality,
  };
  return <Camp key={JSON.stringify(setup)} setup={setup} />;
}

function Camp({ setup }: { setup: CampSetup }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const camp = useCamp(setup);
  const { chess, moves } = useMemo(() => replay(START_FEN, camp.moves), [camp.moves]);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const turn = camp.current?.turn ?? null;
  const last = moves.at(-1);
  const myTurn = sideOf(chess.turn()) === setup.color && !camp.pending && !turn?.over;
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
        </>
      }
      under={
        <div className="grid grid-cols-2 gap-2">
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
      />
    </BoardLayout>
  );
}
