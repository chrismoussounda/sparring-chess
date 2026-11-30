import type { Side } from '@sparring/shared';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { askCoach } from '../coach/api.js';
import { coachSettings } from '../coach/settings.js';
import { AskCoach, type Answer } from '../components/AskCoach.js';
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
import { usePrefs } from '../prefs.js';

export function BoardPage() {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const game = useGame();
  const [answers, setAnswers] = useState<Answer[]>([]);
  const { dispatch, moves } = game;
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

  const playing = game.isLive && game.status.kind === 'playing';

  const ask = (question: string) => {
    const id = `q-${Date.now().toString(36)}`;
    const update = (patch: Partial<Answer>) =>
      setAnswers((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setAnswers((list) => [...list, { id, question, text: '', pending: true }]);
    const { lang, tone } = coachSettings(prefs, i18n.language);
    let streamed = '';
    askCoach(
      {
        fen: game.fen,
        question,
        history: moves.slice(0, game.ply).map((m) => m.san),
        lang,
        tone,
      },
      (delta) => {
        streamed += delta;
        update({ text: streamed });
      },
    )
      .then((text) => update({ text, pending: false }))
      .catch(() => update({ text: t('coach.unavailable'), pending: false }));
  };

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
        <PageHeader title={t('board.title')} />
        <GameStatusLine status={game.status} turn={game.turn} />
        <section
          aria-label={t('coach.title')}
          className="flex flex-col gap-2 rounded-md border border-sky-300 bg-sky-50 px-3 py-2 dark:border-sky-800 dark:bg-sky-950"
        >
          <h2 className="text-xs font-semibold tracking-wide text-sky-800 uppercase dark:text-sky-300">
            {t('coach.title')}
          </h2>
          <AskCoach answers={answers} onAsk={ask} />
        </section>
        <MoveList moves={moves} ply={game.ply} onSelect={navigate} />
        <MoveNavigation ply={game.ply} last={moves.length} onNavigate={navigate} />
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className={button}
            onClick={() => dispatch({ type: 'takeback' })}
            disabled={moves.length === 0}
          >
            {t('play.takeback')}
          </button>
          <button
            type="button"
            className={button}
            onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
          >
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
