import {
  isPuzzleTheme,
  legalDests,
  PUZZLE_THEME_GROUPS,
  SESSION_SIZE,
  type PuzzleSessionItem,
  type PuzzleTheme,
  type PuzzleView,
  type Side,
  type WeaknessRef,
} from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { Square } from 'chess.js';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '../components/controls/Select.js';
import { Board } from '../components/board/Board.js';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { BoardPanes, BoardScreen } from '../components/BoardLayout.js';
import { ThinkingRoutine } from '../components/ThinkingRoutine.js';
import { PageHeader } from '../components/PageHeader.js';
import { SessionStrip, SessionSummary } from '../components/PuzzleSession.js';
import { button, chip, primaryButton } from '../components/ui.js';
import { useAnalysis } from '../engine/useAnalysis.js';
import { useMoveCheck } from '../engine/useMoveCheck.js';
import { explanationText } from '../games/explain.js';
import { sanOf } from '../games/review.js';
import { motifName } from '../i18n/motifs.js';
import { useSan } from '../i18n/useSan.js';
import { ApiError } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { focusIdeaText, weaknessTitle } from '../players/weakness.js';
import { moveIdeaText } from '../puzzles/moveIdea.js';
import { fetchNextPuzzle, fetchSession, recordAttempt } from '../puzzles/api.js';
import { puzzleIdeas } from '../puzzles/ideas.js';
import { sessionRounds } from '../puzzles/rounds.js';
import {
  boardUci,
  checkedMove,
  materialBalance,
  playerMove,
  uncheckedMove,
  playerTurn,
  replyMove,
  startPuzzle,
  walkLine,
  withExchange,
  type LineStep,
  type PuzzleState,
} from '../puzzles/session.js';
import { currentSession, focusOf, startSession, touchSession } from '../puzzles/sessionStore.js';
import { relativeTime } from '../puzzles/time.js';
import { playSound } from '../sound.js';
import { useMoveSound } from '../useMoveSound.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';

const REPLY_MS = 500;

const shortDate = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { dateStyle: 'medium' });
const HINT_LADDER = ['idea', 'piece', 'move'] as const;
const REPLY_PLIES = 5;

const arrow = (uci: string, brush: string): DrawShape => ({
  orig: uci.slice(0, 2) as Key,
  dest: uci.slice(2, 4) as Key,
  brush,
});

export function PuzzlesPage() {
  const { t } = useTranslation();
  const device = useDevice();
  const search = useSearch({ from: '/puzzles' });
  const theme = search.theme ?? null;
  const focus: WeaknessRef | null =
    !theme && search.kind ? { kind: search.kind, key: search.key ?? '' } : null;
  const filter = { focus, theme };
  const puzzle = useQuery({
    queryKey: ['puzzle', 'next', device?.username, focus?.kind, focus?.key, theme],
    queryFn: () => fetchNextPuzzle(filter),
    enabled: device !== null,
    staleTime: 0,
  });

  const queryClient = useQueryClient();
  const focusKey = focusOf(focus, theme);
  const [ended, setEnded] = useState(false);
  const [stored, setStored] = useState(() =>
    device ? currentSession(device.username, focusKey) : null,
  );
  if (device && (stored?.username !== device.username || stored.focus !== focusKey)) {
    setStored(currentSession(device.username, focusKey));
    setEnded(false);
  }
  const session =
    device && stored?.username === device.username && stored.focus === focusKey ? stored : null;
  const sessionKey = [
    'puzzle',
    'session',
    device?.username,
    session?.startedAt,
    focus?.kind,
    focus?.key,
    theme,
  ];
  const attempts = useQuery({
    queryKey: sessionKey,
    queryFn: () => fetchSession(session!.startedAt, filter),
    enabled: session !== null,
  });
  const done = attempts.data?.attempts ?? [];
  const training = focus ? (
    <FocusLine focus={focus} />
  ) : theme || attempts.data?.lichess ? (
    <ThemePicker theme={theme} />
  ) : null;

  const unauthorized = puzzle.error instanceof ApiError && puzzle.error.status === 401;
  const nothingDue = puzzle.isSuccess && !puzzle.data;
  const onAttempt = () => {
    if (session) touchSession(session);
    void queryClient.invalidateQueries({ queryKey: sessionKey });
  };
  const more = () => {
    if (!device) return;
    setStored(startSession(device.username, focusKey));
    setEnded(false);
    void queryClient.resetQueries({ queryKey: ['puzzle', 'next'] });
  };
  const summary = !!device && !!attempts.data && (ended || (nothingDue && done.length > 0));
  if (!summary && puzzle.data)
    return (
      <BoardScreen title={t('puzzles.title')}>
        <Trainer
          key={puzzle.data.id}
          puzzle={puzzle.data}
          attempts={done}
          focus={focus}
          training={training}
          onAttempt={onAttempt}
          onEnd={() => setEnded(true)}
        />
      </BoardScreen>
    );
  return (
    <main className="flex grow flex-col gap-3 px-4 py-3 md:px-8 md:py-4">
      <PageHeader title={t('puzzles.title')} />
      {device && attempts.data && summary ? (
        <>
          {training}
          <SessionSummary
            attempts={done}
            waiting={attempts.data.waiting}
            lichess={attempts.data.lichess}
            username={device.username}
            onMore={more}
          />
        </>
      ) : (
        <div className="flex w-full flex-col gap-4">
          {training}
          {!device || unauthorized ? (
            <p>
              {t('puzzles.noDevice')}{' '}
              <Link to="/" className="underline">
                {t('puzzles.start')}
              </Link>
            </p>
          ) : puzzle.isPending ? (
            <p className="text-muted">{t('player.loading')}</p>
          ) : puzzle.isError ? (
            <p role="alert">{t('puzzles.loadFailed')}</p>
          ) : (
            <p>
              {t(focus || theme ? 'puzzles.noneFocus' : 'puzzles.none')}{' '}
              <Link to="/u/$username" params={{ username: device.username }} className="underline">
                {t('puzzles.backToGames')}
              </Link>
            </p>
          )}
        </div>
      )}
    </main>
  );
}

function FocusLine({ focus }: { focus: WeaknessRef }) {
  const { t } = useTranslation();
  return (
    <p className="text-sm">
      <span className="font-semibold">
        {t('puzzles.focus', { name: weaknessTitle(t, focus.kind, focus.key) })}
      </span>{' '}
      ·{' '}
      <Link to="/puzzles" className="text-muted underline">
        {t('puzzles.all')}
      </Link>
    </p>
  );
}

function ThemePicker({ theme }: { theme: PuzzleTheme | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate({ from: '/puzzles' });
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="shrink-0 font-semibold">{t('puzzles.theme.label')}</span>
      <Select
        label={t('puzzles.theme.label')}
        value={theme ?? ''}
        options={[
          { value: '', label: t('puzzles.theme.all') },
          ...Object.entries(PUZZLE_THEME_GROUPS).flatMap(([group, themes]) =>
            themes.map((name) => ({
              value: name,
              label: motifName(t, name),
              group: t(`puzzles.theme.groups.${group}`),
            })),
          ),
        ]}
        onChange={(value) =>
          void navigate({ search: isPuzzleTheme(value) ? { theme: value } : {} })
        }
        className="flex-1 md:max-w-sm"
      />
    </div>
  );
}

function Trainer({
  puzzle,
  attempts,
  focus,
  training,
  onAttempt,
  onEnd,
}: {
  puzzle: PuzzleView;
  attempts: readonly PuzzleSessionItem[];
  focus: WeaknessRef | null;
  training: ReactNode;
  onAttempt: () => void;
  onEnd: () => void;
}) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const queryClient = useQueryClient();
  const [stored, setState] = useState<PuzzleState>(() => startPuzzle(puzzle.fen, puzzle.lastMove));
  const onUnchecked = useCallback(() => setState(uncheckedMove), []);
  const check = useMoveCheck(
    playerTurn(stored) ? stored.fen : (stored.before?.fen ?? null),
    stored.outcome === 'checking' ? stored.fen : null,
    onUnchecked,
  );
  const state = useMemo(
    () => (check ? checkedMove(stored, puzzle, check.best, check.played) : stored),
    [stored, check, puzzle],
  );
  const [started] = useState(() => Date.now());
  // Only the first try is scheduled; a retry right after is practice, like Chessable's.
  const [tries, setTries] = useState(0);
  const [hint, setHint] = useState({ index: 0, level: 0, used: 0 });
  const [walk, setWalk] = useState<{
    base: string;
    steps: LineStep[];
    at: number;
    text: string | null;
  } | null>(null);
  const afterWrong =
    state.outcome === 'failed' && state.wrong
      ? (walkLine(state.fen, [state.wrong])[0]?.fen ?? null)
      : null;
  const refutation = useAnalysis(afterWrong);
  const replyLine = refutation?.done ? (refutation.lines[0]?.pv.slice(0, REPLY_PLIES) ?? []) : [];
  const color: Side = puzzle.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const [engineMove, setEngineMove] = useState(false);
  const [thinking, setThinking] = useState(false);
  const shownPreferred = !walk && engineMove ? state.preferred : undefined;
  const walkStep = walk && walk.at > 0 ? walk.steps[walk.at - 1] : undefined;
  const boardFen = walk ? (walkStep?.fen ?? walk.base) : (shownPreferred?.fen ?? state.fen);
  const chess = useMemo(() => new Chess(boardFen), [boardFen]);
  const attempt = useMutation({
    mutationFn: ({ success, hints }: { success: boolean; hints: number }) =>
      recordAttempt(puzzle.id, success, Date.now() - started, hints),
    onSuccess: onAttempt,
  });
  const { mutate } = attempt;

  useMoveSound(boardFen);

  useEffect(() => {
    if (state.outcome === 'checking') return;
    if (state.outcome !== 'playing') {
      playSound(state.outcome === 'solved' ? 'right' : 'wrong');
      if (tries === 0) mutate({ success: state.outcome === 'solved', hints: hint.used });
      return;
    }
    if (playerTurn(state)) return;
    const timer = setTimeout(() => setState((s) => replyMove(s, puzzle.line)), REPLY_MS);
    return () => clearTimeout(timer);
  }, [state, puzzle.line, mutate, tries, hint.used]);

  const onMove = (from: string, to: string, promotion?: string) => {
    const uci = boardUci(state.fen, from, to, puzzle.line[state.index], promotion);
    setState((s) => playerMove(s, puzzle, uci));
  };

  const expected = puzzle.line[state.index];
  const finished = state.outcome === 'solved' || state.outcome === 'failed';
  const ideas = puzzleIdeas(puzzle.motifs, puzzle.source).map((m) => motifName(t, m));
  const why = focusIdeaText(t, focus, puzzle);
  // The ladder of Lichess and chess.com hints (piece, then move), with the idea first.
  const ladder = state.index === 0 && ideas.length > 0 ? HINT_LADDER : HINT_LADDER.slice(1);
  const level = hint.index === state.index ? hint.level : 0;
  const shown = ladder.slice(0, level);
  const piece = expected && chess.get(expected.slice(0, 2) as Square);
  const shapes: DrawShape[] =
    state.outcome === 'failed' && state.wrong && expected
      ? [arrow(state.wrong, 'red'), arrow(expected, 'green')]
      : playerTurn(state) && expected && shown.includes('move')
        ? [arrow(expected, 'paleGreen')]
        : playerTurn(state) && expected && shown.includes('piece')
          ? [{ orig: expected.slice(0, 2) as Key, brush: 'yellow' }]
          : [];
  const askHint = () =>
    setHint((h) => ({ index: state.index, level: level + 1, used: h.used + 1 }));
  const retry = () => {
    setState(startPuzzle(puzzle.fen, puzzle.lastMove));
    setHint({ index: 0, level: 0, used: 0 });
    setTries((n) => n + 1);
    setWalk(null);
    setEngineMove(false);
  };
  const side = color === 'white' ? 'w' : 'b';
  const startWalk = (base: string, line: readonly string[], text: string | null) =>
    setWalk({ base, steps: walkLine(base, withExchange(base, line)), at: 1, text });
  const gameMoveText =
    puzzle.explanation &&
    t('puzzles.inGame', {
      move: san(sanOf(puzzle.fen, puzzle.played)),
      why: explanationText(t, san, puzzle.explanation, puzzle.ply),
    });
  // A one-move solution has no line to show, so say what the move does.
  const solutionText =
    puzzle.line.length === 1
      ? (moveIdeaText(t, san, puzzle.fen, puzzle.line[0]!) ?? gameMoveText)
      : null;
  const walkEnd = walk?.steps[walk.steps.length - 1];
  const gain = walkEnd ? materialBalance(walkEnd.fen, side) - materialBalance(walk.base, side) : 0;
  const repeated = state.index === 0 && state.wrong === puzzle.played;
  const nextIn = attempt.data?.nextDueAt && relativeTime(attempt.data.nextDueAt, i18n.language);
  const rating = attempt.data?.rating;
  const toPlay = puzzle.goal ? t(`puzzles.toPlay.${color}`) : null;
  const full = sessionRounds(attempts).length >= SESSION_SIZE;
  const canHint = state.outcome === 'playing' && playerTurn(state) && level < ladder.length;
  const hintText = (step: (typeof ladder)[number]) =>
    step === 'idea'
      ? t('puzzles.hintIdea', { ideas: ideas.join(', ') })
      : step === 'piece' && piece
        ? t('hints.piece', { piece: t(`hints.pieces.${piece.type}`) })
        : t('hints.best', { san: san(sanOf(state.fen, expected!)) });
  const task = puzzle.goal
    ? t(`puzzles.goal.${puzzle.goal}`, { count: puzzle.mateIn ?? 0 })
    : t(`puzzles.find.${color}`);
  const played =
    puzzle.source !== 'lichess' &&
    `${t('puzzles.played', { move: san(sanOf(puzzle.fen, puzzle.played)) })}${why ? ` ${why}` : ''}`;
  const lastHint = playerTurn(state) && expected && shown.at(-1);
  const ideasText = finished && ideas.length > 0 && t('puzzles.idea', { ideas: ideas.join(', ') });
  const spoken =
    state.outcome === 'solved'
      ? sentences([
          t(state.preferred ? 'puzzles.goodToo' : 'puzzles.solved'),
          state.preferred &&
            t('puzzles.preferred', { move: san(sanOf(state.preferred.fen, state.preferred.uci)) }),
          ideasText,
        ])
      : state.outcome === 'failed'
        ? sentences([
            t('puzzles.failed'),
            t(repeated ? 'puzzles.sameMove' : 'puzzles.otherMove'),
            expected && t('puzzles.solution', { move: san(sanOf(state.fen, expected)) }),
            ideasText,
          ])
        : state.outcome === 'playing'
          ? lastHint
            ? hintText(lastHint)
            : state.index === 0 && tries === 0
              ? sentences([task, toPlay, played])
              : null
          : null;
  useSpeak(spoken, { channel: 'feedback' });

  const next = full
    ? onEnd
    : () => void queryClient.invalidateQueries({ queryKey: ['puzzle', 'next'] });

  return (
    <BoardPanes
      barLabel={t('puzzles.title')}
      bar={
        finished ? (
          <>
            <BarButton icon={BAR_ICONS.rematch} label={t('puzzles.retry')} onClick={retry} />
            <BarButton
              icon={BAR_ICONS.next}
              tone="primary"
              label={t(full ? 'puzzles.bar.summary' : 'puzzles.bar.next')}
              onClick={next}
              disabled={attempt.isPending}
            />
          </>
        ) : (
          <>
            <BarButton
              icon={BAR_ICONS.think}
              label={t('puzzles.bar.think')}
              onClick={() => setThinking(true)}
              disabled={!(state.outcome === 'playing' && state.index === 0 && tries === 0)}
            />
            <BarButton
              icon={BAR_ICONS.hint}
              label={t(level === 0 ? 'hints.button' : 'hints.more')}
              onClick={askHint}
              disabled={!canHint}
            />
          </>
        )
      }
      board={
        <Board
          fen={boardFen}
          orientation={color}
          turn={chess.turn() === 'w' ? 'white' : 'black'}
          movable={!walk && playerTurn(state) ? color : undefined}
          dests={legalDests(chess)}
          lastMove={walk ? walkStep?.lastMove : shownPreferred ? undefined : state.lastMove}
          check={chess.inCheck()}
          shapes={walk ? [] : shownPreferred ? [arrow(shownPreferred.uci, 'green')] : shapes}
          onMove={onMove}
          voiceCommands={{ hint: canHint ? askHint : undefined }}
        />
      }
    >
      {training}
      <SessionStrip attempts={attempts} current={puzzle.id} onEnd={onEnd} />
      <p className="text-sm text-muted">
        {puzzle.lichess ? (
          <>
            <a
              href={`https://lichess.org/training/${puzzle.id}`}
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
            >
              {t('puzzles.lichess', { id: puzzle.id, rating: puzzle.lichess.rating })}
            </a>
            {' · '}
            {t('puzzles.yourRating', { rating: puzzle.lichess.playerRating })}
          </>
        ) : puzzle.gameId === null ? (
          t('puzzles.fromChance', { date: shortDate(puzzle.playedAt, i18n.language) })
        ) : (
          <Link
            to="/games/$id"
            params={{ id: puzzle.gameId }}
            search={{ ply: puzzle.ply }}
            className="hover:underline"
          >
            {t('puzzles.from', {
              opponent: puzzle.opponent,
              date: shortDate(puzzle.playedAt, i18n.language),
            })}
          </Link>
        )}
        {puzzle.timesSeen > 1 && ` · ${t('puzzles.seen', { count: puzzle.timesSeen })}`}
      </p>

      <section
        aria-live="polite"
        className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 max-md:-order-1"
      >
        {state.outcome === 'playing' ? (
          <>
            <p className="text-xl font-semibold tracking-tight">{task}</p>
            {state.unchecked && <p className="text-sm text-warn-ink">{t('puzzles.unchecked')}</p>}
            {puzzle.lost && <p className="text-sm text-warn-ink">{t('puzzles.lost')}</p>}
            {puzzle.source === 'lichess' ? (
              toPlay && <p className="text-sm text-muted">{toPlay}</p>
            ) : (
              <p className="text-sm text-muted">
                {toPlay && `${toPlay} `}
                {t('puzzles.played', { move: san(sanOf(puzzle.fen, puzzle.played)) })}
                {why && ` ${why}`}
              </p>
            )}
            {playerTurn(state) &&
              expected &&
              shown.map((step) => (
                <p key={step} className="text-sm">
                  {hintText(step)}
                </p>
              ))}
            <div className="hidden flex-wrap gap-2 md:flex">
              {state.index === 0 && tries === 0 && (
                <button type="button" className={button} onClick={() => setThinking(true)}>
                  {t('puzzles.think')}
                </button>
              )}
              {canHint && (
                <button type="button" className={button} onClick={askHint}>
                  {t(level === 0 ? 'hints.button' : 'hints.more')}
                </button>
              )}
            </div>
          </>
        ) : state.outcome === 'checking' ? (
          <p className="text-muted">{t('puzzles.checking')}</p>
        ) : state.outcome === 'solved' ? (
          <>
            <p className="text-xl font-semibold tracking-tight text-accent">
              {t(state.preferred ? 'puzzles.goodToo' : 'puzzles.solved')}
            </p>
            {state.preferred && (
              <>
                <p className="text-sm">
                  {t('puzzles.preferred', {
                    move: san(sanOf(state.preferred.fen, state.preferred.uci)),
                  })}
                </p>
                {!walk && (
                  <button
                    type="button"
                    aria-pressed={engineMove}
                    className={`${button} self-start`}
                    onClick={() => setEngineMove((on) => !on)}
                  >
                    {t(engineMove ? 'puzzles.hideEngineMove' : 'puzzles.showEngineMove')}
                  </button>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <p className="text-xl font-semibold tracking-tight text-danger">
              {t('puzzles.failed')}
            </p>
            <p className="text-sm">{t(repeated ? 'puzzles.sameMove' : 'puzzles.otherMove')}</p>
            {expected && (
              <p className="text-sm">
                {t('puzzles.solution', { move: san(sanOf(state.fen, expected)) })}
              </p>
            )}
          </>
        )}
        {ideasText && <p className="text-sm text-muted">{ideasText}</p>}
        {finished && hint.used > 0 && (
          <p className="text-sm text-muted">{t('hints.used', { count: hint.used })}</p>
        )}
        {finished && tries > 0 && <p className="text-sm text-muted">{t('puzzles.practice')}</p>}
        {finished && attempt.data && (
          <p className="text-sm text-muted">
            {attempt.data.status === 'fixed'
              ? t('puzzles.fixed')
              : nextIn
                ? t('puzzles.next', { when: nextIn })
                : t('puzzles.notBack')}
          </p>
        )}
        {finished && rating && (
          <p className="text-sm">
            {t('puzzles.rating', {
              before: rating.before,
              after: rating.after,
              change: new Intl.NumberFormat(i18n.language, { signDisplay: 'exceptZero' }).format(
                rating.after - rating.before,
              ),
            })}
          </p>
        )}
        {attempt.isError && (
          <p role="alert" className="text-sm text-danger">
            {t('puzzles.saveFailed')}
          </p>
        )}
      </section>

      {finished && walk && (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1">
            {walk.steps.map((step, i) => (
              <button
                key={i}
                type="button"
                aria-current={walk.at === i + 1 ? 'step' : undefined}
                className={chip}
                onClick={() => setWalk({ ...walk, at: i + 1 })}
              >
                {san(sanOf(i === 0 ? walk.base : walk.steps[i - 1]!.fen, step.uci))}
              </button>
            ))}
          </div>
          {walk.text && <p className="text-sm">{walk.text}</p>}
          {(gain !== 0 || !walk.text) && (
            <p className="text-sm">
              {gain === 0
                ? t('puzzles.material.even')
                : t(gain > 0 ? 'puzzles.material.up' : 'puzzles.material.down', {
                    count: Math.abs(gain),
                  })}
            </p>
          )}
          <button type="button" className={`${button} self-start`} onClick={() => setWalk(null)}>
            {t('puzzles.backToPuzzle')}
          </button>
        </section>
      )}
      {finished && !walk && state.wrong && replyLine.length > 0 && (
        <button
          type="button"
          className={button}
          onClick={() =>
            startWalk(
              state.fen,
              [state.wrong!, ...replyLine],
              state.wrong === puzzle.played && state.index === 0 ? gameMoveText : null,
            )
          }
        >
          {t('puzzles.whyFails', { move: san(sanOf(state.fen, state.wrong)) })}
        </button>
      )}
      {finished && !walk && (
        <button
          type="button"
          className={button}
          onClick={() => startWalk(puzzle.fen, puzzle.line, solutionText)}
        >
          {t('puzzles.whyWorks', { move: san(sanOf(puzzle.fen, puzzle.line[0]!)) })}
        </button>
      )}
      {finished && (
        <button type="button" className={`${button} max-md:hidden`} onClick={retry}>
          {t('puzzles.retry')}
        </button>
      )}
      {finished && puzzle.source === 'chance' && (
        <Link to="/play" search={{ fen: puzzle.fen }} className={`${button} text-center`}>
          {t('play.fromHere')}
        </Link>
      )}
      {finished && (
        <button
          type="button"
          className={`${primaryButton} max-md:hidden`}
          disabled={attempt.isPending}
          onClick={next}
        >
          {t(full ? 'puzzles.session.show' : 'puzzles.nextPuzzle')}
        </button>
      )}
      {thinking && (
        <ThinkingRoutine
          source={puzzle.source === 'chance' ? 'chance' : 'puzzle'}
          fen={puzzle.fen}
          onClose={() => setThinking(false)}
        />
      )}
    </BoardPanes>
  );
}
