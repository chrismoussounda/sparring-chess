import {
  legalDests,
  sameMove,
  sideOf,
  START_FEN,
  type DrillMode,
  type DrillResult,
  type DrillSession,
  type RepertoireColor,
} from '@sparring/shared';
import { CoachText } from '../components/CoachText.js';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { BoardLayout, BoardScreen } from '../components/BoardLayout.js';
import { NeedsPlayer } from '../components/EmptyState.js';
import { BoardSkeleton } from '../components/BoardSkeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { button, card, heading, primaryButton } from '../components/ui.js';
import { ProgramNext } from '../camp/ProgramNext.js';
import { relativeTime } from '../puzzles/time.js';
import { stepTarget } from '../training/step.js';
import { reloadPlan, usePlan } from '../training/usePlan.js';
import { useSan } from '../i18n/useSan.js';
import { answerDrill, fetchDrill } from '../openings/api.js';
import { FixLines } from '../openings/FixLines.js';
import { SessionLines } from '../openings/SessionLines.js';
import { boardMoves, moveKey, stepAt } from '../openings/drill.js';
import { usePlayerRating } from '../openings/rating.js';
import { useStarterDrill } from '../openings/useStarters.js';
import { IdeaCard } from '../openings/IdeaCard.js';
import { ideaOnLine, lineText, walkLine } from '../openings/tree.js';
import { useDue } from '../openings/useDue.js';
import { useDevice } from '../players/device.js';
import { playSound } from '../sound.js';
import { useMoveSound } from '../hooks/useMoveSound.js';
import { Say } from '../voice/Say.js';
import { sentences } from '../voice/spoken.js';

const AUTO_MS = 450;
const NEXT_LINE_MS = 900;

type Phase = 'play' | 'hint' | 'retry' | 'wrong';
type Tally = Record<DrillResult, number>;
const WORSE: Record<DrillResult, number> = { clean: 0, hinted: 1, missed: 2 };

export function DrillPage() {
  const { t } = useTranslation();
  const device = useDevice();
  const { color, mode, program } = useSearch({ from: '/openings/drill' });
  if (!device) {
    return (
      <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        <PageHeader title={t('drill.title')} />
        <NeedsPlayer text={t('drill.needPlayer')} />
      </main>
    );
  }
  return (
    <DrillLoader
      key={`${color}|${mode}|${program}`}
      color={color}
      mode={mode}
      program={program}
      username={device.username}
    />
  );
}

/** Opened on request: each line's coach text counts against the player's daily questions. */
function FixEndLines({
  color,
  position,
  fix,
  username,
}: {
  color: RepertoireColor;
  position: string;
  fix: string;
  username: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return open ? (
    <FixLines color={color} position={position} username={username} />
  ) : (
    <button
      type="button"
      className="self-start rounded-lg px-2 py-1 text-sm font-semibold text-accent hover:bg-soft max-md:py-2"
      onClick={() => setOpen(true)}
    >
      {t('habits.lines.show', { fix })}
    </button>
  );
}

function DrillLoader(props: {
  color: RepertoireColor;
  mode: DrillMode;
  program?: string;
  username: string;
}) {
  const { t } = useTranslation();
  const [rating, , ratingReady] = usePlayerRating(props.username);
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ round: number; session: DrillSession | null } | null>(
    null,
  );

  useEffect(() => {
    if (!ratingReady) return;
    let live = true;
    fetchDrill(props.color, props.mode, rating, props.program)
      .then((session) => live && setLoaded({ round, session }))
      .catch(() => live && setLoaded({ round, session: null }));
    return () => {
      live = false;
    };
  }, [props.color, props.mode, props.program, rating, ratingReady, round]);

  const title = `${t(`repertoire.colors.${props.color}`)} · ${t(`drill.modes.${props.mode}`)}`;
  const header = <PageHeader title={title} />;
  if (loaded?.round !== round) {
    return (
      <BoardScreen title={title}>
        <BoardSkeleton label={t('drill.loading')} orientation={props.color} fit />
      </BoardScreen>
    );
  }
  if (!loaded.session) {
    return (
      <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        {header}
        <section className={`${card} md:max-w-lg`}>
          <p className="text-sm text-danger">{t('drill.failed')}</p>
          <BackLink color={props.color} program={props.program} />
        </section>
      </main>
    );
  }
  return (
    <Drill
      key={round}
      color={props.color}
      program={props.program}
      username={props.username}
      session={loaded.session}
      header={header}
      title={title}
      onAgain={() => setRound((r) => r + 1)}
    />
  );
}

function BackLink({ color, program }: { color: RepertoireColor; program?: string }) {
  const { t } = useTranslation();
  if (program) {
    return (
      <Link to="/camp" search={{}} className={`${button} text-center`}>
        {t('drill.program.back')}
      </Link>
    );
  }
  return (
    <Link to="/openings" search={{ color }} className={`${button} text-center`}>
      {t('drill.back')}
    </Link>
  );
}

interface DrillProps {
  color: RepertoireColor;
  program?: string;
  username: string;
  session: DrillSession;
  header: React.ReactNode;
  title: string;
  onAgain: () => void;
}

function Drill({ color, program, username, session, header, title, onAgain }: DrillProps) {
  const { t } = useTranslation();
  const san = useSan();
  const { mode } = session;
  const navigate = useNavigate();
  const [lineIndex, setLineIndex] = useState(0);
  const [ply, setPly] = useState(0);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [phase, setPhase] = useState<Phase>('play');
  // A refused move re-renders the board so chessground puts the piece back.
  const [, setTries] = useState(0);
  const [tally, setTally] = useState<Tally>({ clean: 0, hinted: 0, missed: 0 });
  const [saveFailed, setSaveFailed] = useState(false);
  const [saved, setSaved] = useState(0);
  const [ends, setEnds] = useState<number[]>([]);
  const [results, setResults] = useState<(DrillResult | undefined)[]>([]);
  const [marks, setMarks] = useState<ReadonlyMap<string, DrillResult>>(new Map());
  const askedAt = useRef(0);
  const starter = useStarterDrill(color, !!program);
  const leave = () =>
    void (program
      ? navigate({ to: '/camp', search: {} })
      : navigate({ to: '/openings', search: { color } }));

  const line = session.lines[lineIndex];
  const step = line ? stepAt(line, ply, mode, done) : 'end';
  const graded = mode !== 'learn';
  const canHint = graded && step === 'ask' && (phase === 'play' || phase === 'retry');
  const expected = line?.moves[ply];
  const [missed, setMissed] = useState<'habit' | 'other' | 'better' | null>(null);
  const [note, setNote] = useState<{ habit: string; fix: string } | null>(null);
  const played = line ? boardMoves(line, ply) : [];
  const { chess, steps } = walkLine(played);
  const idea = mode === 'learn' ? ideaOnLine(played) : undefined;
  const fixDone = mode === 'fixes' && step === 'end' ? line?.moves[ply - 1] : undefined;
  const fixEnded = fixDone?.habit ? fixDone : undefined;
  useMoveSound(chess.fen());

  useEffect(() => {
    if (!line) return;
    if (step === 'ask') {
      askedAt.current = Date.now();
      return;
    }
    if (fixEnded) return;
    const timer = setTimeout(
      () => {
        if (step === 'auto') setPly((p) => p + 1);
        else {
          setEnds((e) => [...e, ply]);
          setLineIndex((i) => i + 1);
          setPly(0);
          setNote(null);
        }
      },
      step === 'auto' ? AUTO_MS : NEXT_LINE_MS,
    );
    return () => clearTimeout(timer);
  }, [line, step, ply, fixEnded]);

  const record = (result: DrillResult) => {
    if (!expected) return;
    setTally((current) => ({ ...current, [result]: current[result] + 1 }));
    setResults((current) => {
      const next = [...current];
      const before = next[lineIndex];
      next[lineIndex] = before && WORSE[before] >= WORSE[result] ? before : result;
      return next;
    });
    setMarks((current) => {
      const key = moveKey(expected);
      const before = current.get(key);
      return before && WORSE[before] >= WORSE[result] ? current : new Map(current).set(key, result);
    });
    answerDrill(color, {
      position: expected.position,
      uci: expected.uci,
      result,
      timeMs: Math.min(Date.now() - askedAt.current, 3_600_000),
      program,
    })
      .then(() => setSaved((n) => n + 1))
      .catch(() => setSaveFailed(true));
  };

  const onMove = (from: string, to: string, promotion?: string) => {
    if (!expected || step !== 'ask') return;
    if (sameMove(expected.uci, from, to, promotion)) {
      if (!missed || missed === 'better') {
        record(mode === 'learn' ? 'clean' : phase === 'hint' ? 'hinted' : 'clean');
      }
      const followed = line?.moves[ply + 1]?.followUp;
      setNote(
        expected.fix && !followed ? { habit: san(expected.san), fix: san(expected.fix.san) } : null,
      );
      setDone((current) => new Set(current).add(moveKey(expected)));
      setPhase('play');
      setMissed(null);
      setPly((p) => p + 1);
      return;
    }
    if (expected.fix && sameMove(expected.fix.uci, from, to, promotion)) {
      setMissed('better');
      setPhase('retry');
      setTries((n) => n + 1);
      return;
    }
    if (graded) {
      if (!missed || missed === 'better') record('missed');
      const habit = expected.habit && sameMove(expected.habit.uci, from, to, promotion);
      setMissed(habit ? 'habit' : 'other');
      setPhase(expected.habit && phase === 'play' ? 'retry' : 'wrong');
    }
    playSound('wrong');
    setTries((n) => n + 1);
  };

  if (session.lines.length === 0) {
    return (
      <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        {header}
        <section className={`${card} md:max-w-lg`}>
          <p className="text-sm">{t(program ? 'drill.program.empty' : `drill.empty.${mode}`)}</p>
          <BackLink color={color} program={program} />
        </section>
      </main>
    );
  }

  if (!line) {
    const lastLine = session.lines.at(-1)!;
    const { chess: final, steps: finalSteps } = walkLine(boardMoves(lastLine, ends.at(-1) ?? 0));
    const finalMove = finalSteps.at(-1);
    const stats = [
      t('drill.summary.clean', { count: tally.clean }),
      graded && tally.hinted > 0 && t('drill.summary.hinted', { count: tally.hinted }),
      graded && tally.missed > 0 && t('drill.summary.missed', { count: tally.missed }),
    ];
    return (
      <BoardLayout
        title={title}
        fit
        mic={false}
        barLabel={title}
        bar={
          <BarButton
            icon={BAR_ICONS.back}
            label={t(program ? 'drill.program.bar' : 'drill.bar.back')}
            onClick={leave}
          />
        }
        board={
          <Board
            fen={final.fen()}
            orientation={color}
            turn={sideOf(final.turn())}
            dests={new Map()}
            lastMove={
              finalMove ? [finalMove.uci.slice(0, 2), finalMove.uci.slice(2, 4)] : undefined
            }
            check={final.inCheck()}
            onMove={() => undefined}
          />
        }
      >
        <h2 className={`${heading} text-xl`}>{t('drill.summary.title')}</h2>
        <Say channel="summary" text={sentences([t('drill.summary.title'), ...stats])} />
        <p className="text-sm text-muted">{stats.filter(Boolean).join(' · ')}</p>
        {saveFailed && (
          <p role="alert" className="text-sm text-danger">
            {t('drill.saveFailed')}
          </p>
        )}
        {program ? (
          <ProgramNext id={program} mode={mode} saved={saved} onAgain={onAgain} />
        ) : (
          <DrillNext color={color} mode={mode} saved={saved} onAgain={onAgain} />
        )}
        <SessionLines
          lines={session.lines}
          mode={mode}
          current={lineIndex}
          ply={0}
          ends={ends}
          results={results}
          done={done}
          marks={marks}
          phones
        />
      </BoardLayout>
    );
  }

  const showArrow = step === 'ask' && (mode === 'learn' || phase === 'hint' || phase === 'wrong');
  const fix = expected?.habit
    ? { habit: san(expected.habit.san), fix: san(expected.san) }
    : expected?.fix && { habit: san(expected.san), fix: san(expected.fix.san) };
  const last = steps.at(-1);
  const message = (() => {
    if (step !== 'ask') return t(step === 'end' ? 'drill.lineDone' : 'drill.watch');
    if (phase === 'retry' && missed === 'better') return t('drill.betterFirst', fix ?? {});
    if (mode === 'learn' || phase === 'hint') {
      return expected?.habit && fix
        ? t('drill.fixLearn', fix)
        : t(program ? 'drill.program.learn' : 'drill.learn', { move: san(expected!.san) });
    }
    if (phase === 'wrong') {
      return t(program ? 'drill.program.wrong' : 'drill.wrong', { move: san(expected!.san) });
    }
    if (phase === 'retry') {
      return t(missed === 'habit' ? 'drill.habitPlayed' : 'drill.retry', fix ?? {});
    }
    if (expected?.followUp) return t('drill.askBetter', fix ?? {});
    return expected?.habit
      ? t('drill.askFix', fix ?? {})
      : t(program ? 'drill.program.ask' : 'drill.ask');
  })();

  return (
    <BoardLayout
      title={title}
      fit
      barLabel={title}
      bar={
        <>
          <BarButton
            icon={BAR_ICONS.back}
            label={t(program ? 'drill.program.bar' : 'drill.bar.back')}
            onClick={leave}
          />
          <BarButton
            icon={BAR_ICONS.hint}
            label={t('hints.button')}
            onClick={() => setPhase('hint')}
            disabled={!canHint}
          />
        </>
      }
      board={
        <Board
          fen={chess.fen()}
          orientation={color}
          turn={sideOf(chess.turn())}
          movable={step === 'ask' ? color : undefined}
          voiceCommands={{ hint: canHint ? () => setPhase('hint') : undefined }}
          dests={legalDests(chess)}
          lastMove={last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined}
          check={chess.inCheck()}
          shapes={
            showArrow && expected
              ? [
                  {
                    orig: expected.uci.slice(0, 2) as never,
                    dest: expected.uci.slice(2, 4) as never,
                    brush: phase === 'wrong' ? 'red' : 'green',
                  },
                ]
              : []
          }
          onMove={onMove}
        />
      }
    >
      <p className="text-xs font-semibold tracking-wider text-warn-ink uppercase">
        {t('drill.progress', { current: lineIndex + 1, total: session.lines.length })}
      </p>
      <p className="min-h-[1.5rem] text-sm tabular-nums">
        {steps.length > 0 ? (
          <CoachText text={lineText(steps.map((s) => san(s.san)))} fens={[START_FEN]} />
        ) : (
          t('repertoire.start')
        )}
      </p>
      <Say
        channel="feedback"
        text={step === 'end' || (step === 'ask' && phase !== 'play') ? message : null}
      />
      <p
        aria-live="polite"
        className={`rounded-2xl border px-4 py-3 text-sm ${
          (phase === 'wrong' || (phase === 'retry' && missed !== 'better')) && step === 'ask'
            ? 'border-danger/40 bg-danger/10'
            : 'border-line bg-surface'
        }`}
      >
        <CoachText text={message} fens={[chess.fen()]} />
      </p>
      {note && (
        <p
          role="status"
          className="rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm"
        >
          {t('drill.ownHasFix', note)}
        </p>
      )}
      {canHint && (
        <button
          type="button"
          className={`${button} max-md:hidden`}
          onClick={() => setPhase('hint')}
        >
          {t('drill.hint')}
        </button>
      )}
      {lineIndex === 0 && ply === (color === 'white' ? 0 : 1) && starter.ideas.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm">
          {starter.ideas.map((s) => (
            <li key={s.id}>
              <span className="font-semibold">{t(`openings.${s.id}`)}</span>
              {': '}
              {t(`starters.ideas.${s.id}`)}
            </li>
          ))}
        </ul>
      )}
      {idea && (
        <IdeaCard
          key={idea.id}
          idea={idea}
          fen={chess.fen()}
          history={steps.map((s) => s.san)}
          color={color}
        />
      )}
      {fixEnded && (
        <>
          <FixEndLines
            key={lineIndex}
            color={color}
            position={fixEnded.position}
            fix={san(fixEnded.san)}
            username={username}
          />
          <button
            type="button"
            className={primaryButton}
            onClick={() => {
              setEnds((e) => [...e, ply]);
              setLineIndex((i) => i + 1);
              setPly(0);
            }}
          >
            {t('drill.nextLine')}
          </button>
        </>
      )}
      {saveFailed && <p className="text-sm text-danger">{t('drill.saveFailed')}</p>}
      <SessionLines
        lines={session.lines}
        mode={mode}
        current={lineIndex}
        ply={ply}
        ends={ends}
        results={results}
        done={done}
        marks={marks}
      />
      <div className="hidden flex-col md:flex">
        <BackLink color={color} program={program} />
      </div>
    </BoardLayout>
  );
}

/** What is still waiting after a session: this repertoire's other mode, the other colour, home. */
function DrillNext(props: {
  color: RepertoireColor;
  mode: DrillMode;
  saved: number;
  onAgain: () => void;
}) {
  const { t, i18n } = useTranslation();
  // Fetched again as late answers land, so the counts include the whole session.
  const due = useDue(props.saved);
  const { plan } = usePlan(true);
  useEffect(() => {
    void reloadPlan();
  }, [props.saved]);
  const step = plan?.items.find((item) => item.kind === 'drill' && item.color === props.color);
  const stepLeft = step && !step.done ? stepTarget(step) - step.progress : 0;
  const mine = props.mode === 'fixes' ? undefined : due?.[props.color];
  const waiting = (mode: DrillMode) => (mode === 'review' ? mine?.due : mine?.new) ?? 0;
  const otherMode: DrillMode = props.mode === 'review' ? 'learn' : 'review';
  const otherColor: RepertoireColor = props.color === 'white' ? 'black' : 'white';
  const theirs = due?.[otherColor];
  const countLabel = (mode: DrillMode) =>
    t(mode === 'review' ? 'drill.reviewCount' : 'drill.learnCount', { count: waiting(mode) });
  const link = `${button} text-center`;
  return (
    <>
      {mine && waiting('review') + waiting('learn') === 0 && (
        <p className="text-sm">{t('drill.summary.allDone')}</p>
      )}
      {stepLeft > 0 && waiting(props.mode) + waiting(otherMode) > 0 && (
        <p className="text-sm">
          {t(
            waiting(props.mode) > 0
              ? 'drill.summary.stepLeft'
              : `drill.summary.stepLeftTo.${otherMode}`,
            { count: stepLeft },
          )}
        </p>
      )}
      {mine?.next && mine.due === 0 && (
        <p className="text-sm text-muted">
          {t('drill.summary.next', {
            count: mine.next.count,
            when: relativeTime(mine.next.at, i18n.language),
          })}
        </p>
      )}
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        {!mine ? (
          <button type="button" className={primaryButton} onClick={props.onAgain}>
            {t('drill.again')}
          </button>
        ) : (
          waiting(props.mode) > 0 && (
            <button type="button" className={primaryButton} onClick={props.onAgain}>
              {countLabel(props.mode)}
            </button>
          )
        )}
        {waiting(otherMode) > 0 && (
          <Link
            to="/openings/drill"
            search={{ color: props.color, mode: otherMode }}
            className={waiting(props.mode) > 0 ? link : `${primaryButton} text-center`}
          >
            {countLabel(otherMode)}
          </Link>
        )}
        {theirs && theirs.due + theirs.new > 0 && (
          <Link
            to="/openings/drill"
            search={{ color: otherColor, mode: theirs.due > 0 ? 'review' : 'learn' }}
            className={link}
          >
            {t('drill.summary.other', { color: t(`repertoire.colors.${otherColor}`) })}
          </Link>
        )}
        <BackLink color={props.color} />
        <Link to="/" className={link}>
          {t('common.home')}
        </Link>
      </div>
    </>
  );
}
