import {
  isPromotionMove,
  legalDests,
  replay,
  sideOf,
  START_FEN,
  type CampHelp,
  type SavedCampView,
} from '@sparring/shared';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { PromotionDialog } from '../components/board/PromotionDialog.js';
import { BoardLayout } from '../components/BoardLayout.js';
import { NeedsPlayer } from '../components/EmptyState.js';
import { PageHeader } from '../components/PageHeader.js';
import { button } from '../components/ui.js';
import { CampPanel } from './CampPanel.js';
import { CampSummary } from './CampSummary.js';
import { helpedTurn, type CampPlace } from './game.js';
import { useCamp, type CampReview, type CampSetup } from './useCamp.js';

/** A game of a camp programme: it has its own start, less and less help, and an end that counts. */
export interface ProgramGameRules {
  start: CampPlace;
  help: CampHelp;
  ended: boolean;
  onTurn: (place: CampPlace, over: boolean) => void;
}

export function Camp({
  setup,
  review = null,
  saved = null,
  game = null,
  title: ownTitle,
  children,
}: {
  setup: CampSetup;
  review?: CampReview | null;
  saved?: SavedCampView | null;
  game?: ProgramGameRules | null;
  title?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const camp = useCamp(setup, review, saved, game?.start ?? null);
  const { chess, moves } = useMemo(() => replay(START_FEN, camp.moves), [camp.moves]);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const seen = camp.current?.turn ?? null;
  const turn = seen && game ? helpedTurn(seen, game.help) : seen;
  const canGoBack =
    camp.canGoBack && (!game || (game.help === 'full' && !game.ended && !turn?.over));
  const canSum = game?.help !== 'none' || !!turn?.over || !!game?.ended;
  const onTurn = game?.onTurn;
  const { current, judged } = camp;
  useEffect(() => {
    if (current) onTurn?.({ moves: current.moves, judged }, current.turn.over);
  }, [current, judged, onTurn]);
  const last = moves.at(-1);
  const myTurn =
    camp.current !== null &&
    sideOf(chess.turn()) === setup.color &&
    !camp.pending &&
    !camp.failed &&
    !game?.ended &&
    !turn?.over;
  const title = ownTitle ?? t('camp.title');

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
            label={t(game ? 'drill.program.bar' : 'camp.bar.setup')}
            onClick={() => void navigate({ to: '/camp', search: {} })}
          />
          <BarButton
            icon={BAR_ICONS.takeback}
            label={t('camp.bar.back')}
            onClick={camp.back}
            disabled={!canGoBack}
          />
          <BarButton
            icon={BAR_ICONS.learn}
            label={t('camp.bar.summary')}
            onClick={() => setShowSummary((shown) => !shown)}
            pressed={showSummary}
            disabled={!canSum}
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
            {t(game ? 'drill.program.bar' : 'camp.bar.setup')}
          </button>
          <button type="button" className={button} onClick={camp.back} disabled={!canGoBack}>
            {t('camp.bar.back')}
          </button>
          <button
            type="button"
            className={button}
            aria-pressed={showSummary}
            disabled={!canSum}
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
      {children}
      <CampPanel
        turn={turn}
        pending={camp.pending}
        failed={camp.failed}
        canGoBack={canGoBack}
        onBack={camp.back}
        onBranch={camp.branch}
        onRetry={camp.resend}
        onRestart={review || game ? undefined : camp.restart}
        studied={camp.studied}
        reviewing={review !== null}
        nextReview={camp.nextReview}
        gradeFailed={camp.gradeFailed}
        onRegrade={camp.regrade}
        summary={
          (showSummary || turn?.over || game?.ended) && <CampSummary summary={camp.summary} />
        }
      />
    </BoardLayout>
  );
}
