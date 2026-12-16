import { START_FEN, type Side } from '@sparring/shared';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsk } from '../coach/useAsk.js';
import { BarButton } from '../components/ActionBar.js';
import { AskCoach } from '../components/AskCoach.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { candidateArrows } from '../components/board/shapes.js';
import { Switch } from '../components/controls/Toggle.js';
import { BoardLayout } from '../components/BoardLayout.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { GameStatusLine } from '../components/GameStatusLine.js';
import { MoveList } from '../components/MoveList.js';
import { MoveNavigation } from '../components/MoveNavigation.js';
import { MoveStrip } from '../components/MoveStrip.js';
import { Sheet } from '../components/Sheet.js';
import { PgnButtons } from '../components/PgnButtons.js';
import { button, card, eyebrow } from '../components/ui.js';
import { boardStart, type BoardSearch } from '../game/boardLink.js';
import { pgnDate } from '../game/derive.js';
import { useGame } from '../game/useGame.js';
import { useMoveSound } from '../hooks/useMoveSound.js';
import { useAnalysis } from '../engine/useAnalysis.js';
import { setPrefs, usePrefs } from '../prefs.js';
import { parkedPuzzle } from '../puzzles/parked.js';

export function BoardPage() {
  const link = useSearch({ from: '/board' });
  // A new link remounts the board, so it starts afresh from its position.
  return <FreeBoard key={`${link.fen ?? START_FEN}|${link.side}|${link.back}`} link={link} />;
}

function FreeBoard({ link }: { link: BoardSearch }) {
  const { t } = useTranslation();
  const start = boardStart(link);
  const navigateTo = useNavigate();
  const game = useGame(start.fen);
  const { answers, ask: askAbout } = useAsk('board');
  const { dispatch, moves } = game;
  const [orientation, setOrientation] = useState<Side>(start.orientation);
  const [more, setMore] = useState(false);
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
  const { engineArrows } = usePrefs();
  const backTo = link.back === 'puzzle' ? parkedPuzzle()?.search : undefined;
  const [hintFen, setHintFen] = useState<string | null>(null);
  const showArrows = game.status.kind === 'playing' && (engineArrows || hintFen === game.fen);
  const analysis = useAnalysis(showArrows ? game.fen : null, undefined, 3);
  const arrows = useMemo(() => (analysis ? candidateArrows(analysis.lines) : []), [analysis]);
  const hint = () => setHintFen(hintFen === game.fen ? null : game.fen);
  useMoveSound(game.fen);
  const takeback = () => dispatch({ type: 'takeback' });
  const flip = () => setOrientation((o) => (o === 'white' ? 'black' : 'white'));

  const actions = (
    <>
      <button type="button" className={button} onClick={takeback} disabled={moves.length === 0}>
        {t('play.takeback')}
      </button>
      <button type="button" className={button} onClick={flip}>
        {t('play.flip')}
      </button>
      {!engineArrows && (
        <button
          type="button"
          className={button}
          aria-pressed={hintFen === game.fen}
          onClick={hint}
          disabled={game.status.kind !== 'playing'}
        >
          {t('board.hint')}
        </button>
      )}
      <PgnButtons
        pgn={() => game.pgn({ Event: 'Sparring', Site: window.location.origin, Date: pgnDate() })}
        disabled={moves.length === 0}
      />
      <button
        type="button"
        className={`${button} col-span-2`}
        onClick={() => {
          // From a linked position, a new game drops the link and starts from the opening.
          if (link.fen === undefined) dispatch({ type: 'reset' });
          else void navigateTo({ to: '/board', search: {} });
          setMore(false);
        }}
      >
        {t('play.newGame')}
      </button>
      <Switch
        className="col-span-2"
        label={t('board.arrows')}
        checked={engineArrows}
        onChange={(on) => setPrefs({ engineArrows: on })}
      />
    </>
  );

  const ask = (question: string) =>
    askAbout(
      question,
      game.fen,
      moves.slice(0, game.ply).map((m) => m.san),
    );

  return (
    <BoardLayout
      title={t('board.title')}
      fit
      barLabel={t('play.navigation')}
      board={
        <>
          <Board
            fen={game.fen}
            orientation={orientation}
            turn={game.turn}
            movable={playing ? 'both' : undefined}
            dests={game.dests}
            lastMove={game.lastMove}
            check={game.inCheck}
            shapes={arrows}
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
        </>
      }
      strip={<MoveStrip moves={moves} ply={game.ply} onSelect={navigate} />}
      bar={
        <>
          <BarButton
            icon={BAR_ICONS.takeback}
            label={t('play.bar.takeback')}
            onClick={takeback}
            disabled={moves.length === 0}
          />
          <BarButton icon={BAR_ICONS.flip} label={t('play.bar.flip')} onClick={flip} />
          {!engineArrows && (
            <BarButton
              icon={BAR_ICONS.hint}
              label={t('board.bar.hint')}
              onClick={hint}
              pressed={hintFen === game.fen}
              disabled={game.status.kind !== 'playing'}
            />
          )}
          <BarButton
            icon={BAR_ICONS.more}
            label={t('play.bar.more')}
            onClick={() => setMore(true)}
          />
        </>
      }
    >
      {backTo && (
        <Link to="/puzzles" search={backTo} className={`${button} text-center`}>
          {t('board.backToPuzzle')}
        </Link>
      )}
      {start.bad && (
        <p role="status" className="rounded-xl bg-warn px-3 py-2 text-sm text-warn-ink">
          {t('board.badPosition')}
        </p>
      )}
      <GameStatusLine status={game.status} turn={game.turn} />
      <section aria-labelledby="board-coach" className={`${card} max-md:gap-2 max-md:p-3`}>
        <h2 id="board-coach" className={eyebrow}>
          {t('coach.title')}
        </h2>
        <AskCoach answers={answers} onAsk={ask} />
      </section>
      <section aria-labelledby="board-moves" className={`${card} hidden md:flex`}>
        <h2 id="board-moves" className={eyebrow}>
          {t('board.moves.title')}
        </h2>
        {moves.length === 0 ? (
          <p className="text-sm text-muted">{t('board.moves.empty')}</p>
        ) : (
          <MoveList moves={moves} ply={game.ply} onSelect={navigate} />
        )}
        <MoveNavigation ply={game.ply} last={moves.length} onNavigate={navigate} />
      </section>
      <div className="hidden grid-cols-2 gap-2 md:grid">{actions}</div>
      {more && (
        <Sheet title={t('play.options')} onClose={() => setMore(false)}>
          <div className="grid grid-cols-2 gap-2">{actions}</div>
        </Sheet>
      )}
    </BoardLayout>
  );
}
