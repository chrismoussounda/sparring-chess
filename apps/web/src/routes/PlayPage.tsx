import {
  START_FEN,
  asksForReason,
  formatTimeControl,
  gameStatus,
  isValidFen,
  MIN_STORED_PLIES,
  playerResult,
  resultOf,
  type GuideQuestion,
  type Side,
  type ThinkingSource,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { coachSettings } from '../coach/settings.js';
import { Board } from '../components/board/Board.js';
import { ActionBar, BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { BlunderCheck } from '../components/BlunderCheck.js';
import { ChanceTracker } from '../components/ChanceTracker.js';
import { CoachPanel } from '../components/CoachPanel.js';
import { ReasonField } from '../components/ReasonField.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { EvalBar } from '../components/EvalBar.js';
import { EvalGraph } from '../components/EvalGraph.js';
import { ExplainPanel } from '../components/ExplainPanel.js';
import { GameOverLine } from '../components/GameOverLine.js';
import { GameSummary } from '../components/GameSummary.js';
import { OpenOnBoard } from '../components/OpenOnBoard.js';
import { GuidePanel } from '../components/GuidePanel.js';
import { HintPanel } from '../components/HintPanel.js';
import { MoveList } from '../components/MoveList.js';
import { MoveNavigation } from '../components/MoveNavigation.js';
import { MoveStrip } from '../components/MoveStrip.js';
import { NewGameDialog } from '../components/NewGameDialog.js';
import { PlanGameCard } from '../play/PlanGameCard.js';
import { PlanGameOver } from '../play/PlanGameOver.js';
import { PageHeader } from '../components/PageHeader.js';
import { PgnButtons } from '../components/PgnButtons.js';
import { PlayerBar } from '../components/PlayerBar.js';
import { RevengePanel } from '../components/RevengePanel.js';
import { MoveWarningPanel } from '../components/MoveWarningPanel.js';
import { Sheet } from '../components/Sheet.js';
import { Switch } from '../components/controls/Toggle.js';
import { ThreeThingsCard } from '../components/ThreeThingsCard.js';
import { button, primaryButton } from '../components/ui.js';
import { whiteScore } from '../engine/evaluation.js';
import { explainLine, useExplainReplay } from '../play/explain.js';
import { guideShapes, isRight, pointsAtSquares } from '../play/guide.js';
import { buildHint } from '../engine/hints.js';
import { useAnalysis } from '../engine/useAnalysis.js';
import { buildPgn, pgnDate } from '../game/derive.js';
import { materialDiff } from '../game/material.js';
import {
  clockTime,
  hasPlayerMove,
  playedSpan,
  playerMoveCount,
  type EngineGameState,
} from '../play/engineGame.js';
import { offlineGameBadges, offlineGameStatus, subscribeOutbox } from '../play/outbox.js';
import { gameOverText } from '../play/gameOver.js';
import { hintsAt, initialHints, nextHint } from '../play/hintCounter.js';
import {
  loadSettings,
  playFrom,
  revengeOn,
  revengePickOf,
  saveSettings,
  settingsToSave,
  toRevengeJump,
  type NewGameSettings,
} from '../play/settings.js';
import { useEngineGame } from '../play/useEngineGame.js';
import { useGameSummary } from '../play/useGameSummary.js';
import { useGameSounds } from '../play/useGameSounds.js';
import { setPrefs, usePrefs } from '../prefs.js';
import { playSound } from '../sound.js';
import { Suggestions } from '../components/Suggestions.js';
import { BoardScreen } from '../components/BoardLayout.js';
import { useHoldBoardScreen } from '../components/boardMode.js';
import { ThinkingRoutine } from '../components/ThinkingRoutine.js';
import { needsBlunderCheck, type RoutineStart } from '../thinking/routine.js';
import { useDevice } from '../players/device.js';
import { usePlayer } from '../players/usePlayer.js';
import { useBlindfold } from '../voice/blindfold.js';
import { setDesktopMicSlot } from '../voice/micSlot.js';
import type { VoiceCommands } from '../voice/voiceBoard.js';
import { opponentPgnName } from '../play/pgnName.js';
import { NewBadges } from '../progress/NewBadges.js';

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');
const localNote = 'rounded-xl bg-soft px-3 py-2 text-sm text-soft-ink';

function AdaptiveChange({ change }: { change: NonNullable<EngineGameState['adaptive']> }) {
  const { t } = useTranslation();
  const { rating, streak } = change.level;
  const move = rating > change.previous ? 'up' : rating < change.previous ? 'down' : 'same';
  return (
    <p className="text-sm text-muted">
      {t(`game.adaptive.${move}`, { rating })}
      {streak === 1 && ` ${t('game.adaptive.oneMoreWin')}`}
      {streak === -1 && ` ${t('game.adaptive.oneMoreLoss')}`}
    </p>
  );
}

const NO_DESTS = new Map<string, string[]>();
const ignoreMove = () => {};

function SetupSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex animate-pulse flex-col gap-6 rounded-2xl border border-line bg-surface p-5"
    >
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <div className="h-4 w-28 rounded bg-soft" />
          <div className="h-10 rounded-xl bg-soft" />
        </div>
      ))}
    </div>
  );
}

export function PlayPage() {
  const { t, i18n } = useTranslation();
  const { state, derived, actions } = useEngineGame();
  const {
    fen: linkFen,
    revenge: revengeLink,
    jump: jumpLink,
    pitfall: pitfallLink,
    imitate: imitateLink,
    opportunity: opportunityLink,
    adaptive: adaptiveLink,
    plan: planLink,
  } = useSearch({ from: '/play' });
  const fromFen = linkFen && isValidFen(linkFen) ? linkFen : undefined;
  const fromLink = !!(
    fromFen ||
    revengeLink ||
    pitfallLink ||
    imitateLink ||
    opportunityLink ||
    adaptiveLink
  );
  const routerNavigate = useNavigate({ from: '/play' });
  const [settings, setSettings] = useState(() => {
    const saved = loadSettings();
    if (imitateLink) return { ...saved, imitate: { scoutId: imitateLink } };
    if (pitfallLink) return revengeOn(saved, { kind: 'pitfall', id: pitfallLink });
    if (revengeLink)
      return revengeOn(
        saved,
        revengeLink === 'auto'
          ? null
          : { kind: 'mistake', id: revengeLink, ...(jumpLink && { jump: true }) },
      );
    if (opportunityLink && saved.opportunity === 'off')
      return { ...saved, opportunity: 'on' as const };
    if (adaptiveLink) return { ...saved, adaptive: true };
    return fromFen ? playFrom(saved, fromFen) : saved;
  });
  const [dialogOpen, setDialogOpen] = useState(fromLink);
  const [playedFrom, setPlayedFrom] = useState<string | null>(fromFen ?? null);
  const [flipped, setFlipped] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [held, setHeld] = useState<{ fen: string; uci: string } | null>(null);
  const [guidePicks, setGuidePicks] = useState<{
    question: GuideQuestion | null;
    squares: string[];
  }>({ question: null, squares: [] });
  const [hintCounter, setHintCounter] = useState(initialHints);
  const [routine, setRoutine] = useState<(RoutineStart & { source: ThinkingSource }) | null>(null);
  const prefs = usePrefs();
  const device = useDevice();
  const player = usePlayer(device?.username).data;
  const coachSupport = player?.coachSupport ?? 0;
  const isNew = player?.level === 'new';
  const blindfold = useBlindfold();
  const navigate = useCallback((ply: number) => actions.view(ply), [actions]);
  const coach = useMemo(
    () => coachSettings(prefs, i18n.language, isNew),
    [prefs, i18n.language, isNew],
  );
  const gameId = state.game?.gameId;
  const sending = useSyncExternalStore(subscribeOutbox, () => gameId && offlineGameStatus(gameId));
  const offlineBadges = useSyncExternalStore(subscribeOutbox, () =>
    offlineGameBadges(gameId ?? ''),
  );
  useEffect(() => {
    if (gameId) actions.setCoach(coach);
  }, [gameId, coach, actions]);

  const { game, over } = state;
  useGameSounds(game?.gameId, derived?.moves ?? [], over, game?.color);
  const notice =
    (!state.local && state.connection !== 'open') || state.drawPending || state.drawDeclined;
  const inGame = !!game && !over;
  useHoldBoardScreen(!!game);
  useEffect(() => {
    if (!inGame) return;
    document.documentElement.dataset.inGame = '';
    return () => void delete document.documentElement.dataset.inGame;
  }, [inGame]);
  const livePly = state.moves.length;
  const hints = game ? hintsAt(hintCounter, game.gameId, livePly) : initialHints;
  // Saved at once so a takeback to this ply does not bring back (and say again) an old hint.
  if (game && hints !== hintCounter) setHintCounter(hints);
  const showEval = !!over || prefs.evalBar;
  const hinting = !over && hints.level > 0 && !!derived?.isLive && derived.turn === game?.color;
  const analysis = useAnalysis(derived && (showEval || hinting) ? derived.fen : null);
  const hint = useMemo(
    () =>
      hinting && analysis?.done && derived
        ? buildHint(derived.fen, { bestMove: null, lines: analysis.lines })
        : null,
    [hinting, analysis, derived],
  );
  const startFen = game?.startFen;
  const explained = useMemo(
    () => (state.explain && startFen ? explainLine(startFen, state.explain) : null),
    [state.explain, startFen],
  );
  const explainStep = useExplainReplay(
    state.explain,
    explained?.frames.length ?? 0,
    actions.endExplain,
  );
  const storedId =
    over && device && game && state.moves.length - game.setupPlies >= MIN_STORED_PLIES
      ? game.gameId
      : null;
  const summary = useGameSummary(
    storedId,
    Object.values(state.reviews),
    game ? playerMoveCount(game, state.moves) : 0,
    over && game ? playedSpan(game, state.moves) : null,
  );
  const start = (next: NewGameSettings) => {
    saveSettings(settingsToSave(next, loadSettings(), playedFrom));
    setSettings(next);
    if (actions.start(next, coach)) {
      setDialogOpen(false);
      if (fromLink) void routerNavigate({ search: {}, replace: true });
    }
  };
  const cancelDialog = () => {
    setDialogOpen(false);
    if (fromLink) void routerNavigate({ search: {}, replace: true });
  };

  const needsServer =
    state.unreachable &&
    (state.error === 'revenge-unavailable' ||
      state.error === 'imitate-unavailable' ||
      state.error === 'adaptive-unavailable');
  const errorText = needsServer
    ? t('game.local.needsServer')
    : state.error && !['invalid-move', 'not-your-turn', 'game-over'].includes(state.error)
      ? t(`game.errors.${state.error}`, { defaultValue: t('game.errors.generic') })
      : null;

  if (!game || !derived) {
    const restoring =
      state.connection !== 'open' && !state.unreachable && !state.error && !state.starting;
    return (
      <main className="flex grow flex-col gap-4 px-4 py-4 md:h-dvh md:gap-3 md:overflow-hidden md:px-8">
        <PageHeader title={t('play.title')} />
        <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row md:gap-6">
          <div className="hidden w-[min(calc(100dvh-6rem),max(55%,100%-24rem))] shrink-0 md:block tall:hidden">
            <Board
              fen={START_FEN}
              orientation="white"
              turn="white"
              dests={NO_DESTS}
              check={false}
              onMove={ignoreMove}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-3 md:min-h-0 md:max-w-xl md:flex-1 tall:mx-auto tall:w-full">
            {restoring ? (
              <SetupSkeleton label={t('game.connecting')} />
            ) : (
              <>
                {state.connection !== 'open' && state.unreachable && (
                  <p className={localNote}>{t('game.local.dialog')}</p>
                )}
                {planLink && (
                  <PlanGameCard
                    settings={settings}
                    revenge={!!revengeLink}
                    busy={state.starting}
                    onPlay={() => start(settings)}
                  />
                )}
                <NewGameDialog
                  inline
                  initial={settings}
                  onStart={start}
                  busy={state.starting}
                  error={errorText}
                />
              </>
            )}
          </div>
        </div>
      </main>
    );
  }

  const color = game.color;
  const orientation = flipped ? other(color) : color;
  const playerToMove = derived.turn === color;
  const canMove = !over && derived.isLive && playerToMove;
  const engineName = game.imitate
    ? t('engine.imitate', { name: game.imitate.displayName })
    : game.adaptive
      ? t('engine.adaptive', { rating: game.rating })
      : t(`engine.names.${game.personality}`, { rating: game.rating });
  const gamePlies = state.moves.length - game.setupPlies;
  const explains = canMove && !state.local && state.connection === 'open' && coach.level !== 'off';
  // On the player's turn, half the plies played are theirs.
  const reasonAsked =
    explains &&
    asksForReason({
      newcomer: coachSupport > 0,
      playerMoves: Math.floor(gamePlies / 2),
      clockMs: state.clocks?.[color] ?? null,
    });
  const lowTimeMs = game.timeControl ? Math.min(20_000, game.timeControl.initialMs / 10) : 0;
  const submit = (uci: string) => {
    // A revenge pause tests the player's own old mistake: no warning gives it away.
    if (settings.blunderCheck && !state.revenge?.pause && needsBlunderCheck(derived.fen, uci))
      setHeld({ fen: derived.fen, uci });
    else actions.move(uci, coachSupport > 0 && !state.local && !state.revenge?.pause);
  };
  const play = (from: string, to: string, promotion?: string) => {
    if (!derived.isPromotion(from, to)) submit(from + to);
    else if (promotion) submit(from + to + promotion);
    else setPromotion({ from, to });
  };
  const checking = held && canMove && held.fen === derived.fen ? held : null;
  const guide =
    state.guide && canMove && !checking && !state.warning && state.guide.ply === state.moves.length
      ? state.guide
      : null;
  const picking = !!guide && guide.answered === null && pointsAtSquares(guide.question);
  const picks = guide && guidePicks.question === guide.question ? guidePicks.squares : [];
  const tapSquare = (square: string) => {
    if (!guide) return;
    const squares = picks.includes(square) ? picks.filter((s) => s !== square) : [...picks, square];
    setGuidePicks({ question: guide.question, squares });
  };

  const frame = explained?.frames[explainStep] ?? null;
  const shapes: DrawShape[] = frame
    ? []
    : checking
      ? [
          {
            orig: checking.uci.slice(0, 2) as Key,
            dest: checking.uci.slice(2, 4) as Key,
            brush: 'blue',
          },
        ]
      : guide
        ? guideShapes(derived.fen, guide, picks)
        : !hint
          ? []
          : hints.level >= 3
            ? [{ orig: hint.from, dest: hint.to, brush: 'paleGreen' }]
            : hints.level >= 2
              ? [{ orig: hint.from, brush: 'yellow' }]
              : [];
  const topScore = analysis?.lines[0]?.score;
  const evalScore = topScore ? whiteScore(topScore, derived.shownTurn) : null;
  const shownResult = resultOf(gameStatus(new Chess(derived.fen)));

  const material = materialDiff(derived.fen);
  const pickPromotion = (piece: PromotionPiece) => {
    if (promotion) submit(promotion.from + promotion.to + piece);
    setPromotion(null);
  };

  const bar = (side: Side) => (
    <PlayerBar
      name={side === color ? t('game.you') : engineName}
      timeAt={state.clocks ? (now) => clockTime(state.clocks, state.clocksAt, side, now) : null}
      running={state.clocks?.running === side}
      active={!over && derived.turn === side}
      lowTimeMs={lowTimeMs}
      material={material[side]}
      onLowTime={side === color ? () => playSound('lowTime') : undefined}
    />
  );

  const resign = () => {
    if (!confirmResign) {
      setConfirmResign(true);
      setTimeout(() => setConfirmResign(false), 3000);
      return;
    }
    setConfirmResign(false);
    actions.resign();
  };
  const askHint = () => setHintCounter(nextHint(hints, game.gameId, livePly));
  const canHint = hints.level < 3 && playerToMove && derived.isLive;
  const canTakeback =
    settings.takebacks && !state.takebackPending && hasPlayerMove(game, state.moves);
  const flip = () => setFlipped((f) => !f);
  const voiceCommands: VoiceCommands = over
    ? {}
    : {
        hint: canHint ? askHint : undefined,
        takeback: canTakeback ? actions.takeback : undefined,
        flip,
        resign: actions.resign,
      };

  const pgn = () =>
    buildPgn(
      derived.chess,
      {
        Event: 'Sparring',
        Site: window.location.origin,
        Date: pgnDate(),
        White: color === 'white' ? 'Player' : opponentPgnName(game),
        Black: color === 'black' ? 'Player' : opponentPgnName(game),
        TimeControl: game.timeControl
          ? `${game.timeControl.initialMs / 1000}+${game.timeControl.incrementMs / 1000}`
          : '-',
        ...(over && { Termination: over.reason }),
      },
      over?.result ?? '*',
    );

  // After the engine answers, the player's own last move is still the one worth reviewing.
  const grades = Object.fromEntries(Object.values(state.reviews).map((r) => [r.ply, r.class]));
  const selectedReview = state.reviews[derived.ply] ?? state.reviews[derived.ply - 1];
  const openChance = state.opportunities.at(-1);
  const cue =
    game.opportunity === 'hint' &&
    !over &&
    playerToMove &&
    openChance?.taken === null &&
    openChance.ply === state.moves.length;
  if (routine)
    return (
      <BoardScreen title={t('thinking.title')}>
        <ThinkingRoutine
          source={routine.source}
          fen={routine.fen}
          last={routine.last}
          onClose={() => setRoutine(null)}
        />
      </BoardScreen>
    );
  const revengePanel = state.revenge?.target && (
    <RevengePanel
      revenge={state.revenge}
      over={!!over}
      outcome={over ? playerResult(over, color) : undefined}
      startFen={game.startFen}
      moves={state.moves}
      onJump={() =>
        actions.start(
          toRevengeJump(
            game,
            revengePickOf(state.revenge!.target!),
            settings.opportunityLevel,
            coach,
          ),
        )
      }
      onThink={(start, help) => {
        if (help) actions.revengeHelp();
        setRoutine({ ...start, source: help ? 'revenge' : 'repeat' });
      }}
    />
  );
  const revengePause = !over && !!state.revenge?.pause && !state.revenge.result;
  // What the game waits for an answer to, one thing at a time, always in view.
  const prompt = over ? null : checking ? (
    <BlunderCheck
      key={checking.fen + checking.uci}
      fen={checking.fen}
      uci={checking.uci}
      onPlay={() => {
        setHeld(null);
        actions.move(checking.uci);
      }}
      onCancel={() => setHeld(null)}
      onStopAsking={() => {
        saveSettings({ ...loadSettings(), blunderCheck: false });
        setSettings((now) => ({ ...now, blunderCheck: false }));
      }}
    />
  ) : state.warning && canMove ? (
    <MoveWarningPanel
      key={state.warning.uci}
      fen={derived.fen}
      warning={state.warning}
      onPlay={() => actions.move(state.warning!.uci)}
      onBack={actions.dismissWarning}
    />
  ) : explained && state.explain ? (
    <ExplainPanel
      fen={explained.fen}
      move={explained.move}
      reply={explained.reply}
      wins={state.explain.wins}
      onBack={actions.endExplain}
    />
  ) : guide ? (
    <GuidePanel
      key={guide.ply}
      guide={guide}
      picks={picks}
      onAnswer={(reply) => actions.answerGuide(isRight(guide.question, reply))}
      onSkip={actions.skipGuide}
    />
  ) : revengePause ? (
    revengePanel
  ) : null;
  const gameButtons = (
    <>
      <BarButton
        icon={BAR_ICONS.hint}
        label={hints.level === 0 ? t('hints.button') : t('hints.more')}
        onClick={askHint}
        disabled={!canHint}
      />
      {settings.takebacks && (
        <BarButton
          icon={BAR_ICONS.takeback}
          label={t('play.bar.takeback')}
          onClick={actions.takeback}
          disabled={!canTakeback}
        />
      )}
      <BarButton
        glyph
        icon="½"
        label={t('play.bar.draw')}
        onClick={actions.offerDraw}
        disabled={state.drawPending || gamePlies < 2}
      />
      <BarButton
        tone="danger"
        icon={BAR_ICONS.resign}
        label={confirmResign ? t('play.bar.confirm') : t('play.bar.resign')}
        pressed={confirmResign}
        onClick={resign}
      />
    </>
  );
  const moreButton = (
    <BarButton icon={BAR_ICONS.more} label={t('play.bar.more')} onClick={() => setMoreOpen(true)} />
  );
  return (
    <main
      className={`flex flex-col gap-2 px-4 pt-3 md:h-[calc(100dvh-var(--guide-h,0px))] md:overflow-hidden md:px-8 md:py-4 ${
        over
          ? ''
          : 'max-md:h-[calc(100dvh-var(--nav-h)-var(--guide-h,0px))] max-md:overflow-hidden max-md:pb-[env(safe-area-inset-bottom)]'
      }`}
    >
      <PageHeader title={`${engineName} · ${formatTimeControl(game.timeControl)}`} />
      <div className="flex min-h-0 flex-1 flex-col gap-2 md:flex-row md:gap-6 tall:flex-col tall:gap-3">
        {/* On phones the board takes what the panel leaves, as a square that fits both ways. */}
        <div className="flex min-h-0 shrink basis-[calc(100vw+2.5rem)] justify-center [container-type:size] md:block md:shrink-0 md:basis-auto md:w-[min(calc(100dvh-9.5rem),max(55%,100%-22rem))] md:[container-type:normal] tall:mx-auto tall:w-[min(100%,calc(100dvh-32rem))]">
          <div className="w-[min(100cqw,calc(100cqh-4.5rem))] md:w-full">
            {bar(other(orientation))}
            <div className="flex gap-1.5">
              {showEval && (
                <EvalBar
                  score={evalScore}
                  result={shownResult === '*' ? undefined : shownResult}
                  orientation={orientation}
                />
              )}
              <div className="relative min-w-0 flex-1">
                <Board
                  fen={frame?.fen ?? derived.fen}
                  orientation={orientation}
                  turn={derived.shownTurn}
                  movable={canMove && !checking && !picking && !frame ? color : undefined}
                  premove={
                    !over && derived.isLive && !playerToMove && !promotion ? color : undefined
                  }
                  dests={derived.dests}
                  lastMove={frame?.lastMove ?? derived.lastMove}
                  check={frame ? frame.check : derived.inCheck}
                  shapes={shapes}
                  onMove={play}
                  onSelect={picking ? tapSquare : undefined}
                  voiceCommands={voiceCommands}
                  handsFree={!over}
                  player={color}
                  blindfold={over ? 'off' : blindfold}
                />
                {promotion && (
                  <PromotionDialog
                    color={color}
                    onPick={pickPromotion}
                    onCancel={() => setPromotion(null)}
                  />
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <div
                ref={setDesktopMicSlot}
                className="mt-1 -mb-3 hidden shrink-0 md:not-empty:block"
              />
              <div className="min-w-0 flex-1">{bar(orientation)}</div>
            </div>
          </div>
        </div>

        <aside className="flex w-full flex-1 flex-col gap-2 md:min-h-0 md:min-w-0">
          <MoveStrip
            moves={derived.moves}
            ply={derived.ply}
            onSelect={navigate}
            grades={grades}
            className={prompt ? 'hidden' : 'md:hidden tall:flex'}
          />
          {prompt && <div className="shrink-0 overflow-y-auto md:max-h-[60%]">{prompt}</div>}
          <div
            className={`flex grow flex-col gap-3 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain ${over ? '' : 'max-md:h-20 max-md:overflow-y-auto max-md:overscroll-contain'} ${prompt ? 'max-md:hidden tall:hidden' : ''}`}
          >
            <p
              className={`text-lg font-semibold tracking-tight text-ink md:text-xl ${over ? '' : notice ? 'max-md:text-sm' : 'max-md:sr-only'}`}
              aria-live="polite"
            >
              {!state.local && state.connection !== 'open' ? (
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
            {over && state.adaptive && <AdaptiveChange change={state.adaptive} />}
            {over && <NewBadges badges={state.local ? offlineBadges : state.badges} />}
            {state.local && (!over || device) && (
              <p className={localNote}>
                {!over
                  ? t('game.local.banner')
                  : sending === 'queued'
                    ? t('game.local.sendLater')
                    : sending === 'refused'
                      ? t('game.local.refused')
                      : sending === 'recorded'
                        ? t('game.local.recorded')
                        : t('game.local.sent')}
              </p>
            )}
            {cue && (
              <p className="rounded-xl bg-warn px-3 py-2 text-sm text-warn-ink">
                {t('chances.cue')}
              </p>
            )}
            {!revengePause && revengePanel}
            {state.standIn && !over && (
              <p className="rounded-xl border border-line px-3 py-2 text-sm text-muted">
                {t('play.standIn')}
              </p>
            )}
            {errorText && (
              <p role="alert" className="text-sm text-danger">
                {errorText}
              </p>
            )}

            {!over && (
              <HintPanel
                level={hints.level}
                hint={hinting ? hint : null}
                fen={derived.fen}
                used={hints.used}
              />
            )}
            {storedId && <ThreeThingsCard gameId={storedId} />}
            {over && <GameSummary state={summary} result={gameOverText(t, over, color)} />}
            {over && summary.graph && summary.graph.curve.length > 1 && (
              <EvalGraph
                curve={summary.graph.curve}
                ply={Math.max(0, derived.ply - game.setupPlies)}
                grades={summary.graph.grades}
                onSelect={(ply) => navigate(ply + game.setupPlies)}
              />
            )}
            {over && (
              <PlanGameOver
                plan={!!device && !state.local}
                plies={state.moves.length - game.setupPlies}
              >
                <OpenOnBoard fen={derived.fen} side={color} />
              </PlanGameOver>
            )}
            {over && game.opportunity !== 'off' && (
              <ChanceTracker
                chances={state.opportunities}
                startFen={game.startFen}
                moves={state.moves}
                onPlayFrom={(fen) => {
                  setSettings(playFrom(settings, fen));
                  setPlayedFrom(fen);
                  setDialogOpen(true);
                }}
                onThink={(start) => setRoutine({ ...start, source: 'chance' })}
              />
            )}
            {over && hints.used > 0 && (
              <p className="text-sm text-muted">{t('hints.used', { count: hints.used })}</p>
            )}

            <CoachPanel
              level={coach.level}
              comments={state.comments}
              drafts={state.drafts}
              moves={derived.moves}
              startFen={game.startFen}
              ply={derived.ply}
              onAsk={actions.ask}
              askDisabled={state.local || state.connection !== 'open'}
              live={!over}
              reason={
                explains && (reasonAsked || reasonOpen) ? (
                  <ReasonField
                    reason={state.reason}
                    onChange={actions.setReason}
                    asked={reasonAsked}
                  />
                ) : null
              }
              onReason={explains && !reasonAsked ? setReasonOpen : undefined}
            >
              {selectedReview && (
                <Suggestions
                  key={selectedReview.ply}
                  suggestions={selectedReview.suggestions}
                  fen={derived.moves[selectedReview.ply - 2]?.fenAfter ?? game.startFen}
                  played={state.moves[selectedReview.ply - 1]!}
                  className="text-sm"
                />
              )}
            </CoachPanel>

            <section
              aria-label={t('play.moves')}
              className={`flex-col gap-2 rounded-2xl border border-line bg-surface p-3 ${over ? 'flex md:min-h-44 md:flex-1' : prompt ? 'hidden' : 'hidden md:flex md:h-48 md:shrink-0 tall:hidden'}`}
            >
              <MoveList
                moves={derived.moves}
                ply={derived.ply}
                onSelect={navigate}
                grades={grades}
                className="md:min-h-0 md:flex-1"
              />
              <div className="hidden md:block">
                <MoveNavigation
                  ply={derived.ply}
                  last={derived.moves.length}
                  onNavigate={navigate}
                />
              </div>
            </section>

            {over ? (
              <div className="hidden grid-cols-2 gap-2 md:grid">
                <button type="button" className={primaryButton} onClick={() => start(settings)}>
                  {t('game.rematch')}
                </button>
                <button type="button" className={button} onClick={() => setDialogOpen(true)}>
                  {t('play.newGame')}
                </button>
              </div>
            ) : null}

            {over && (
              <div className="hidden grid-cols-3 gap-2 md:grid [&>button]:px-2 [&>button]:text-xs">
                <button type="button" className={button} onClick={flip}>
                  {t('play.flip')}
                </button>
                <PgnButtons pgn={pgn} disabled={derived.moves.length === 0} />
              </div>
            )}
          </div>

          {!over && (
            <div
              role="toolbar"
              aria-label={t('play.options')}
              className="mt-auto hidden shrink-0 lg:gap-1 rounded-2xl border border-line bg-surface p-1 md:flex"
            >
              {gameButtons}
              <BarButton icon={BAR_ICONS.flip} label={t('play.bar.flip')} onClick={flip} />
              {moreButton}
            </div>
          )}
          <div
            className={
              over
                ? 'bg-page max-md:sticky max-md:bottom-[calc(var(--nav-h)+var(--guide-h,0px))] max-md:z-10'
                : ''
            }
          >
            <ActionBar label={t('play.options')} mic>
              {over ? (
                <>
                  <BarButton
                    tone="primary"
                    icon={BAR_ICONS.rematch}
                    label={t('game.rematch')}
                    onClick={() => start(settings)}
                  />
                  <BarButton
                    icon={BAR_ICONS.newGame}
                    label={t('play.newGame')}
                    onClick={() => setDialogOpen(true)}
                  />
                  <BarButton icon={BAR_ICONS.flip} label={t('play.bar.flip')} onClick={flip} />
                </>
              ) : (
                gameButtons
              )}
              {moreButton}
            </ActionBar>
          </div>
        </aside>
      </div>

      {moreOpen && (
        <Sheet title={t('play.options')} onClose={() => setMoreOpen(false)}>
          {!over && (
            <Switch
              label={t('play.evaluation')}
              checked={prefs.evalBar}
              onChange={(evalBar) => setPrefs({ evalBar })}
            />
          )}
          <div className="grid grid-cols-2 gap-2">
            {!over && (
              <button type="button" className={button} onClick={flip}>
                {t('play.flip')}
              </button>
            )}
            {!over && (
              <button
                type="button"
                className={button}
                onClick={() => {
                  setMoreOpen(false);
                  setDialogOpen(true);
                }}
              >
                {t('play.newGame')}
              </button>
            )}
            <PgnButtons pgn={pgn} disabled={derived.moves.length === 0} />
          </div>
        </Sheet>
      )}

      {dialogOpen && (
        <NewGameDialog
          initial={settings}
          onStart={start}
          onCancel={cancelDialog}
          busy={state.starting}
          error={errorText}
        />
      )}
    </main>
  );
}
