import { formatTimeControl, type Side } from '@sparring/shared';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from '../components/board/Board.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { GameOverLine } from '../components/GameOverLine.js';
import { MoveList } from '../components/MoveList.js';
import { MoveNavigation } from '../components/MoveNavigation.js';
import { NewGameDialog } from '../components/NewGameDialog.js';
import { PageHeader } from '../components/PageHeader.js';
import { PgnButtons } from '../components/PgnButtons.js';
import { PlayerBar } from '../components/PlayerBar.js';
import { button, primaryButton } from '../components/ui.js';
import { buildPgn, pgnDate } from '../game/derive.js';
import { clockTime, hasPlayerMove } from '../play/engineGame.js';
import { loadSettings, saveSettings, type NewGameSettings } from '../play/settings.js';
import { useEngineGame } from '../play/useEngineGame.js';

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');

export function PlayPage() {
  const { t } = useTranslation();
  const { state, derived, actions } = useEngineGame();
  const [settings, setSettings] = useState(loadSettings);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const navigate = useCallback((ply: number) => actions.view(ply), [actions]);

  const { game, over } = state;
  const start = (next: NewGameSettings) => {
    saveSettings(next);
    setSettings(next);
    if (actions.start(next)) setDialogOpen(false);
  };

  const errorText =
    state.error && !['invalid-move', 'not-your-turn', 'game-over'].includes(state.error)
      ? t(`game.errors.${state.error}`, { defaultValue: t('game.errors.generic') })
      : null;

  if (!game || !derived) {
    const restoring = state.connection !== 'open' && !state.error && !state.starting;
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 py-4">
        <PageHeader title={t('play.title')} />
        {restoring ? (
          <p className="text-sm text-stone-500">{t('game.connecting')}</p>
        ) : (
          <NewGameDialog
            initial={settings}
            onStart={start}
            busy={state.starting}
            error={errorText}
          />
        )}
      </main>
    );
  }

  const color = game.color;
  const orientation = flipped ? other(color) : color;
  const playerToMove = derived.turn === color;
  const canMove = !over && derived.isLive && playerToMove;
  const engineName = t('engine.name', { rating: game.rating });
  const gamePlies = state.moves.length - game.setupPlies;
  const lowTimeMs = game.timeControl ? Math.min(20_000, game.timeControl.initialMs / 10) : 0;
  const play = (from: string, to: string) => {
    if (derived.isPromotion(from, to)) setPromotion({ from, to });
    else actions.move(from + to);
  };

  const pickPromotion = (piece: PromotionPiece) => {
    if (promotion) actions.move(promotion.from + promotion.to + piece);
    setPromotion(null);
  };

  const bar = (side: Side) => (
    <PlayerBar
      name={side === color ? t('game.you') : engineName}
      timeAt={state.clocks ? (now) => clockTime(state.clocks, state.clocksAt, side, now) : null}
      running={state.clocks?.running === side}
      active={!over && derived.turn === side}
      lowTimeMs={lowTimeMs}
    />
  );

  const pgn = () =>
    buildPgn(
      derived.chess,
      {
        Event: 'Sparring',
        Site: window.location.origin,
        Date: pgnDate(),
        White: color === 'white' ? 'Player' : `Stockfish ${game.rating}`,
        Black: color === 'black' ? 'Player' : `Stockfish ${game.rating}`,
        TimeControl: game.timeControl
          ? `${game.timeControl.initialMs / 1000}+${game.timeControl.incrementMs / 1000}`
          : '-',
        ...(over && { Termination: over.reason }),
      },
      over?.result ?? '*',
    );

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-2 px-4 py-3">
      <PageHeader title={`${engineName} · ${formatTimeControl(game.timeControl)}`} />
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-4">
        <div className="w-full md:max-w-[min(80vh,640px)]">
          {bar(other(orientation))}
          <div className="relative">
            <Board
              fen={derived.fen}
              orientation={orientation}
              turn={derived.shownTurn}
              movable={canMove ? color : undefined}
              dests={derived.dests}
              lastMove={derived.lastMove}
              check={derived.inCheck}
              onMove={play}
            />
            {promotion && (
              <PromotionDialog
                color={color}
                onPick={pickPromotion}
                onCancel={() => setPromotion(null)}
              />
            )}
          </div>
          {bar(orientation)}
        </div>

        <aside className="flex w-full flex-col gap-3 md:w-72">
          <p
            className="rounded-md bg-stone-200 px-3 py-2 text-sm dark:bg-stone-800"
            aria-live="polite"
          >
            {state.connection !== 'open' ? (
              t('game.offline')
            ) : over ? (
              <GameOverLine over={over} color={color} />
            ) : state.drawPending ? (
              t('game.drawOffered')
            ) : state.drawDeclined ? (
              t('game.drawDeclined')
            ) : playerToMove ? (
              t('game.yourMove')
            ) : (
              t('engine.thinking')
            )}
          </p>
          {errorText && (
            <p role="alert" className="text-sm text-red-600">
              {errorText}
            </p>
          )}

          <MoveList moves={derived.moves} ply={derived.ply} onSelect={navigate} />
          <MoveNavigation ply={derived.ply} last={derived.moves.length} onNavigate={navigate} />

          {over ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={primaryButton} onClick={() => start(settings)}>
                {t('game.rematch')}
              </button>
              <button type="button" className={button} onClick={() => setDialogOpen(true)}>
                {t('play.newGame')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {settings.takebacks && (
                <button
                  type="button"
                  className={button}
                  onClick={actions.takeback}
                  disabled={state.takebackPending || !hasPlayerMove(game, state.moves)}
                >
                  {t('play.takeback')}
                </button>
              )}
              <button
                type="button"
                className={button}
                onClick={actions.offerDraw}
                disabled={state.drawPending || gamePlies < 2}
              >
                {t('game.offerDraw')}
              </button>
              <button
                type="button"
                className={`${button} ${confirmResign ? 'border-red-600 text-red-600' : ''}`}
                onClick={() => {
                  if (!confirmResign) {
                    setConfirmResign(true);
                    setTimeout(() => setConfirmResign(false), 3000);
                    return;
                  }
                  setConfirmResign(false);
                  actions.resign();
                }}
              >
                {confirmResign ? t('game.confirmResign') : t('game.resign')}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={button} onClick={() => setFlipped((f) => !f)}>
              {t('play.flip')}
            </button>
            {!over && (
              <button type="button" className={button} onClick={() => setDialogOpen(true)}>
                {t('play.newGame')}
              </button>
            )}
            <PgnButtons pgn={pgn} disabled={derived.moves.length === 0} />
          </div>
        </aside>
      </div>

      {dialogOpen && (
        <NewGameDialog
          initial={settings}
          onStart={start}
          onCancel={() => setDialogOpen(false)}
          busy={state.starting}
          error={errorText}
        />
      )}
    </main>
  );
}
