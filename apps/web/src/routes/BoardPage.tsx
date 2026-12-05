import type { Side } from '@sparring/shared';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsk } from '../coach/useAsk.js';
import { AskCoach } from '../components/AskCoach.js';
import { Board } from '../components/board/Board.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { GameStatusLine } from '../components/GameStatusLine.js';
import { MoveList } from '../components/MoveList.js';
import { MoveNavigation } from '../components/MoveNavigation.js';
import { PageHeader } from '../components/PageHeader.js';
import { PgnButtons } from '../components/PgnButtons.js';
import { button } from '../components/ui.js';
import { pgnDate } from '../game/derive.js';
import { useGame } from '../game/useGame.js';
import { useMoveSound } from '../useMoveSound.js';

export function BoardPage() {
  const { t } = useTranslation();
  const game = useGame();
  const { answers, ask: askAbout } = useAsk();
  const { dispatch, moves } = game;
  const [orientation, setOrientation] = useState<Side>('white');
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);

  const play = (from: string, to: string, promotion?: string) => {
    if (game.isPromotion(from, to) && !promotion) setPromotion({ from, to });
    else dispatch({ type: 'move', uci: from + to + (promotion ?? '') });
  };

  const pickPromotion = (piece: PromotionPiece) => {
    if (promotion) dispatch({ type: 'move', uci: promotion.from + promotion.to + piece });
    setPromotion(null);
  };

  const navigate = useCallback(
    (target: number) => dispatch({ type: 'view', ply: target }),
    [dispatch],
  );

  const playing = game.isLive && game.status.kind === 'playing';
  useMoveSound(game.fen);
  const takeback = () => dispatch({ type: 'takeback' });
  const flip = () => setOrientation((o) => (o === 'white' ? 'black' : 'white'));

  const ask = (question: string) =>
    askAbout(
      question,
      game.fen,
      moves.slice(0, game.ply).map((m) => m.san),
    );

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl md:max-w-none md:px-8 flex-col gap-4 px-4 py-4 md:flex-row md:items-start">
      <div className="relative w-full md:max-w-[min(80vh,640px)]">
        <Board
          fen={game.fen}
          orientation={orientation}
          turn={game.turn}
          movable={playing ? 'both' : undefined}
          dests={game.dests}
          lastMove={game.lastMove}
          check={game.inCheck}
          onMove={play}
          voiceCommands={{ takeback: moves.length > 0 ? takeback : undefined, flip }}
        />
        {promotion && (
          <PromotionDialog
            color={game.turn}
            onPick={pickPromotion}
            onCancel={() => setPromotion(null)}
          />
        )}
      </div>

      <aside className="flex w-full flex-col gap-3 md:w-72">
        <PageHeader title={t('board.title')} />
        <GameStatusLine status={game.status} turn={game.turn} />
        <section
          aria-label={t('coach.title')}
          className="flex flex-col gap-2 rounded-md border border-sky-300 bg-sky-50 px-3 py-2 dark:border-sky-800 dark:bg-sky-950"
        >
          <h2 className="text-sm font-semibold text-sky-800 dark:text-sky-300">
            {t('coach.title')}
          </h2>
          <AskCoach answers={answers} onAsk={ask} />
        </section>
        <MoveList moves={moves} ply={game.ply} onSelect={navigate} />
        <MoveNavigation ply={game.ply} last={moves.length} onNavigate={navigate} />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={button} onClick={takeback} disabled={moves.length === 0}>
            {t('play.takeback')}
          </button>
          <button type="button" className={button} onClick={flip}>
            {t('play.flip')}
          </button>
          <PgnButtons
            pgn={() =>
              game.pgn({ Event: 'Sparring', Site: window.location.origin, Date: pgnDate() })
            }
            disabled={moves.length === 0}
          />
          <button
            type="button"
            className={`${button} col-span-2`}
            onClick={() => dispatch({ type: 'reset' })}
          >
            {t('play.newGame')}
          </button>
        </div>
      </aside>
    </main>
  );
}
