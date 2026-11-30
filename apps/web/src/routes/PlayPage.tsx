import type { Side } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from '../components/board/Board.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { MoveList } from '../components/MoveList.js';
import { GameControls } from '../components/GameControls.js';
import { GameStatusLine } from '../components/GameStatusLine.js';
import { useGame } from '../game/useGame.js';

export function PlayPage() {
  const { t } = useTranslation();
  const game = useGame();
  const { dispatch, ply, moves } = game;
  const [orientation, setOrientation] = useState<Side>('white');
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);

  const play = (from: string, to: string) => {
    if (game.isPromotion(from, to)) setPromotion({ from, to });
    else dispatch({ type: 'move', uci: from + to });
  };

  const pickPromotion = (piece: PromotionPiece) => {
    if (promotion) dispatch({ type: 'move', uci: promotion.from + promotion.to + piece });
    setPromotion(null);
  };

  const navigate = useCallback(
    (target: number) => dispatch({ type: 'view', ply: target }),
    [dispatch],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const targets: Record<string, number> = {
        ArrowLeft: ply - 1,
        ArrowRight: ply + 1,
        ArrowUp: 0,
        ArrowDown: moves.length,
      };
      const target = targets[e.key];
      if (target === undefined) return;
      e.preventDefault();
      navigate(target);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ply, moves.length, navigate]);

  const playing = game.isLive && game.status.kind === 'playing';

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-4 px-4 py-4 md:flex-row md:items-start">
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
        <div className="flex items-center justify-between">
          <Link to="/" className="text-lg font-bold">
            Sparring
          </Link>
          <span className="text-sm text-stone-500">{t('play.title')}</span>
        </div>
        <GameStatusLine status={game.status} turn={game.turn} />
        <MoveList moves={moves} ply={ply} onSelect={navigate} />
        <GameControls
          game={game}
          onFlip={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
          onNavigate={navigate}
        />
      </aside>
    </main>
  );
}
