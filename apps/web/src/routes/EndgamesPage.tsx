import {
  ENDGAME_CHAPTERS,
  ENDGAME_LESSONS,
  endgameLesson,
  HOLD_MOVES,
  isPromotionMove,
  legalDests,
  pickLanguage,
  sideOf,
  tablebaseOutcome,
  type EndgameAttemptResult,
  type EndgameLesson,
  type EndgameLessonView,
  type EndgamesView,
  type OwnEndgameView,
} from '@sparring/shared';
import { Link, useSearch } from '@tanstack/react-router';
import { Chess, type Square } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from '../components/board/Board.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { PageHeader } from '../components/PageHeader.js';
import { StatusChip } from '../components/StatusChip.js';
import { button, primaryButton } from '../components/ui.js';
import { fetchEndgames, probeTablebase, recordEndgameAttempt } from '../endgames/api.js';
import {
  attemptTime,
  defenderMove,
  hintFor,
  judgeMove,
  MAX_HINTS,
  ownTask,
  playUci,
  retrySlot,
  taskDone,
  type EndgameTask,
} from '../endgames/trainer.js';
import { useSan } from '../i18n/useSan.js';
import { useDevice } from '../players/device.js';
import { playSound } from '../sound.js';
import { useMoveSound } from '../useMoveSound.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';

const REPLY_MS = 400;
const OWN_SHOWN = 5;
const clock = () => performance.now();

/** The trainers keep this page mounted, so the list fetches again whenever it comes back. */
function useEndgames(listShown: boolean) {
  const device = useDevice();
  const [view, setView] = useState<EndgamesView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!device) return;
    let active = true;
    fetchEndgames().then(
      (data) => active && setView(data),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [device, listShown]);
  return { view, failed, signedIn: !!device };
}

export function EndgamesPage() {
  const { lesson, own } = useSearch({ from: '/endgames' });
  const found = lesson ? endgameLesson(lesson) : undefined;
  const data = useEndgames(!found && !own);
  if (found) return <LessonTrainer key={found.id} lesson={found} signedIn={data.signedIn} />;
  if (own) {
    const item = data.view?.own.find((o) => o.id === own);
    if (item) return <OwnTrainer key={item.id} own={item} />;
    if (data.signedIn && !data.view && !data.failed) return <Loading />;
  }
  return <EndgameList {...data} />;
}

function Loading() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex max-w-md md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
      <PageHeader title={t('endgames.title')} />
      <p className="text-sm text-stone-500">{t('endgames.loading')}</p>
    </main>
  );
}

function shortDate(iso: string, language: string) {
  return new Date(iso).toLocaleDateString(language, { day: 'numeric', month: 'short' });
}

function EndgameList({
  view,
  failed,
  signedIn,
}: {
  view: EndgamesView | null;
  failed: boolean;
  signedIn: boolean;
}) {
  const { t } = useTranslation();
  const states = new Map(view?.lessons.map((l) => [l.id, l]));
  return (
    <main className="mx-auto flex max-w-md md:max-w-none md:px-8 flex-col gap-5 px-4 py-4">
      <PageHeader title={t('endgames.title')} />
      <p className="text-sm text-stone-600 dark:text-stone-400">{t('endgames.intro')}</p>
      {failed && <p className="text-sm text-red-600">{t('endgames.failed')}</p>}
      {signedIn && !view && !failed && (
        <p className="text-sm text-stone-500">{t('endgames.loading')}</p>
      )}
      {view && view.own.length > 0 && <OwnList own={view.own} />}
      {ENDGAME_CHAPTERS.map((chapter) => (
        <section key={chapter} className="flex flex-col gap-2">
          <h2 className="font-semibold">{t(`endgames.chapters.${chapter}`)}</h2>
          <ul className="flex flex-col gap-2">
            {ENDGAME_LESSONS.filter((lesson) => lesson.chapter === chapter).map((lesson) => (
              <LessonRow key={lesson.id} lesson={lesson} state={states.get(lesson.id)} />
            ))}
          </ul>
        </section>
      ))}
      <Link to="/" className={`${button} text-center`}>
        {t('endgames.home')}
      </Link>
    </main>
  );
}

const rowClass =
  'flex items-center gap-3 rounded-md border border-stone-300 px-3 py-2.5 hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-900';

function LessonChip({ state }: { state: EndgameLessonView | undefined }) {
  const { t } = useTranslation();
  if (!state || state.timesSeen === 0) return null;
  const kind = state.due ? 'due' : state.completed ? 'done' : 'tried';
  const style = {
    due: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    done: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    tried: 'bg-stone-200 dark:bg-stone-800',
  }[kind];
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${style}`}>
      {t(`endgames.lessonState.${kind}`)}
    </span>
  );
}

function LessonRow({
  lesson,
  state,
}: {
  lesson: EndgameLesson;
  state: EndgameLessonView | undefined;
}) {
  const { i18n } = useTranslation();
  const text = lesson.text[pickLanguage([i18n.language])];
  return (
    <li>
      <Link to="/endgames" search={{ lesson: lesson.id }} className={rowClass}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">{text.title}</span>
          <span className="text-xs text-stone-500">{text.goal}</span>
        </span>
        <LessonChip state={state} />
      </Link>
    </li>
  );
}

function OwnList({ own }: { own: OwnEndgameView[] }) {
  const { t, i18n } = useTranslation();
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // The button disappears once pressed: keep keyboard focus on the first endgame it revealed.
    if (all) list.current?.querySelectorAll('a')[OWN_SHOWN]?.focus();
  }, [all]);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{t('endgames.own')}</h2>
      <p className="text-sm text-stone-600 dark:text-stone-400">{t('endgames.ownIntro')}</p>
      <ul ref={list} className="flex flex-col gap-2">
        {(all ? own : own.slice(0, OWN_SHOWN)).map((item) => (
          <li key={item.id}>
            <Link to="/endgames" search={{ own: item.id }} className={rowClass}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">
                  {t('endgames.ownItem', {
                    opponent: item.opponent,
                    date: shortDate(item.playedAt, i18n.language),
                  })}
                </span>
                <span className="text-xs text-stone-500">
                  {t(`endgames.threw.${item.before}-${item.after}`)}
                </span>
              </span>
              {item.due ? (
                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs whitespace-nowrap text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  {t('endgames.lessonState.due')}
                </span>
              ) : (
                <StatusChip status={item.status} />
              )}
            </Link>
          </li>
        ))}
      </ul>
      {!all && own.length > OWN_SHOWN && (
        <button type="button" className={button} onClick={() => setAll(true)}>
          {t('endgames.showAll', { count: own.length })}
        </button>
      )}
    </section>
  );
}

function LessonTrainer({ lesson, signedIn }: { lesson: EndgameLesson; signedIn: boolean }) {
  const { i18n } = useTranslation();
  const text = lesson.text[pickLanguage([i18n.language])];
  const index = ENDGAME_LESSONS.indexOf(lesson);
  const next = ENDGAME_LESSONS[index + 1];
  return (
    <Trainer
      task={lesson}
      title={text.title}
      goal={text.goal}
      method={text.method}
      record={signedIn ? (attempt) => recordEndgameAttempt({ lesson: lesson.id }, attempt) : null}
      next={next && { lesson: next.id }}
    />
  );
}

function OwnTrainer({ own }: { own: OwnEndgameView }) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const played = new Chess(own.fen).move({
    from: own.played.slice(0, 2),
    to: own.played.slice(2, 4),
    promotion: own.played[4],
  }).san;
  return (
    <Trainer
      task={ownTask(own)}
      title={t('endgames.ownTitle', {
        opponent: own.opponent,
        date: shortDate(own.playedAt, i18n.language),
      })}
      goal={t(`endgames.holdGoal.${own.before}`, { count: HOLD_MOVES })}
      inGame={t('endgames.inGame', { move: san(played) })}
      record={(attempt) => recordEndgameAttempt({ own: own.id }, attempt)}
    />
  );
}

const newRun = (id: number) => ({
  id,
  startedAt: clock(),
  playerMoves: 0,
  recorded: false,
});

type Phase = 'player' | 'judging' | 'reply' | 'wrong' | 'done' | 'error';

interface Wrong {
  before: string;
  move: string;
  result: 'draw' | 'loss';
  best: string | null;
}

function Trainer({
  task,
  title,
  goal,
  method,
  inGame,
  record,
  next,
}: {
  task: EndgameTask;
  title: string;
  goal: string;
  method?: string;
  inGame?: string;
  record:
    | ((attempt: {
        success: boolean;
        timeMs: number;
        hints: number;
      }) => Promise<EndgameAttemptResult>)
    | null;
  next?: { lesson: string };
}) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const player = sideOf(new Chess(task.fen).turn());
  const [fen, setShownFen] = useState(task.fen);
  const shown = useRef(task.fen);
  const setFen = (next: string) => {
    shown.current = next;
    setShownFen(next);
  };
  const [lastMove, setLastMove] = useState<[string, string] | undefined>();
  const [phase, setPhase] = useState<Phase>('player');
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [hintMove, setHintMove] = useState<string | null>(null);
  const [hints, setHints] = useState(0);
  const [showMethod, setShowMethod] = useState(false);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [result, setResult] = useState<EndgameAttemptResult | null>(null);
  const [recordFailed, setRecordFailed] = useState(false);
  const [moved, setMoved] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useRef(newRun(0));
  const [retry] = useState(retrySlot);
  const chess = new Chess(fen);
  useMoveSound(fen);

  useEffect(() => {
    if (phase === 'wrong') playSound('wrong');
    if (phase === 'done') playSound(failed ? 'notify' : 'right');
  }, [phase, failed]);

  useEffect(() => {
    if (phase === 'player') void probeTablebase(fen).catch(() => undefined);
  }, [phase, fen]);

  const save = (success: boolean, hintCount: number) => {
    const current = run.current;
    if (current.recorded) return;
    current.recorded = true;
    if (!record) return;
    const id = current.id;
    record({
      success,
      timeMs: attemptTime(current.startedAt, clock()),
      hints: Math.min(hintCount, MAX_HINTS),
    }).then(
      (answer) => run.current.id === id && setResult(answer),
      () => run.current.id === id && setRecordFailed(true),
    );
  };

  const reply = (after: string) => {
    const id = run.current.id;
    setPhase('reply');
    const started = clock();
    defenderMove(after, probeTablebase).then(
      (best) => {
        const wait = Math.max(0, REPLY_MS - (clock() - started));
        setTimeout(() => {
          if (run.current.id !== id) return;
          const answered = best && playUci(after, best.uci);
          if (!best || !answered) {
            setPhase('done');
            save(true, hints);
            return;
          }
          setFen(answered);
          setLastMove([best.uci.slice(0, 2), best.uci.slice(2, 4)]);
          if (taskDone(task, answered, run.current.playerMoves)) {
            setPhase('done');
            save(true, hints);
          } else setPhase('player');
        }, wait);
      },
      () => {
        if (run.current.id !== id) return;
        retry.set(() => reply(after));
        setPhase('error');
      },
    );
  };

  const play = (uci: string) => {
    const before = fen;
    const after = playUci(before, uci);
    if (!after) return;
    const id = run.current.id;
    const moveSan = new Chess(before).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    }).san;
    setFen(after);
    setLastMove([uci.slice(0, 2), uci.slice(2, 4)]);
    setHintMove(null);
    setMoved(true);
    setPhase('judging');
    probeTablebase(before).then(
      (position) => {
        if (run.current.id !== id) return;
        const judged = judgeMove(task, position, uci);
        if (!judged.keeps) {
          setFailed(true);
          setWrong({
            before,
            move: moveSan,
            result: tablebaseOutcome(judged.category) === 'loss' ? 'loss' : 'draw',
            best: judged.best?.san ?? null,
          });
          setPhase('wrong');
          save(false, hints);
          return;
        }
        run.current.playerMoves += 1;
        if (taskDone(task, after, run.current.playerMoves)) {
          setPhase('done');
          save(true, hints);
        } else reply(after);
      },
      () => {
        if (run.current.id !== id) return;
        setFen(before);
        setLastMove(undefined);
        retry.set(() => setPhase('player'));
        setPhase('error');
      },
    );
  };

  const onMove = (from: string, to: string, promotion?: string) => {
    if (phase !== 'player') return;
    if (isPromotionMove(chess, from as Square, to as Square) && !promotion)
      setPromotion({ from, to });
    else play(from + to + (promotion ?? ''));
  };

  const takeBack = () => {
    if (wrong) setFen(wrong.before);
    setLastMove(undefined);
    setWrong(null);
    setPhase('player');
  };

  const restart = () => {
    run.current = newRun(run.current.id + 1);
    setFen(task.fen);
    setLastMove(undefined);
    setPhase('player');
    setWrong(null);
    setHintMove(null);
    setHints(0);
    setResult(null);
    setRecordFailed(false);
    setMoved(false);
    setFailed(false);
  };

  const hint = () => {
    const id = run.current.id;
    const asked = fen;
    const stillHere = () => run.current.id === id && shown.current === asked;
    hintFor(asked, probeTablebase, stillHere).then(
      (uci) => {
        if (!uci) return;
        setHintMove(uci);
        setHints((n) => n + 1);
      },
      () => {
        if (!stillHere()) return;
        retry.set(() => setPhase('player'));
        setPhase('error');
      },
    );
  };

  const message = (() => {
    switch (phase) {
      case 'player':
        if (hintMove) return t('endgames.hinted', { move: san(hintSan(fen, hintMove)) });
        return !moved ? goal : t('endgames.yourMove');
      case 'judging':
        return t('endgames.judging');
      case 'reply':
        return t('endgames.defending');
      case 'error':
        return t('endgames.error');
      case 'wrong':
        return wrong
          ? t('endgames.wrong', {
              move: san(wrong.move),
              result: t(`endgames.result.${wrong.result}`),
            }) + (wrong.best ? ` ${t('endgames.best', { move: san(wrong.best) })}` : '')
          : '';
      case 'done':
        return failed ? t('endgames.doneAfterWrong') : t(`endgames.done.${task.finish}`);
    }
  })();

  const spoken =
    phase === 'player'
      ? hintMove
        ? message
        : moved
          ? null
          : goal
      : phase === 'done'
        ? sentences([message, inGame])
        : phase === 'wrong' || phase === 'error'
          ? message
          : null;
  useSpeak(spoken, { channel: 'feedback' });

  const tone =
    phase === 'wrong' || phase === 'error'
      ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950'
      : phase === 'done'
        ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950'
        : 'border-stone-300 dark:border-stone-700';

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl md:max-w-none md:px-8 flex-col gap-4 px-4 py-4 md:flex-row md:items-start">
      <div className="flex w-full flex-col gap-3 md:max-w-[min(80vh,640px)]">
        <div className="md:hidden">
          <PageHeader title={t('endgames.title')} />
        </div>
        <div className="relative">
          <Board
            fen={fen}
            orientation={player}
            turn={sideOf(chess.turn())}
            movable={phase === 'player' ? player : undefined}
            voiceCommands={{
              hint: phase === 'player' && hints < MAX_HINTS && hintMove === null ? hint : undefined,
              takeback: phase === 'wrong' ? takeBack : undefined,
            }}
            dests={legalDests(chess)}
            lastMove={lastMove}
            check={chess.inCheck()}
            shapes={
              hintMove
                ? [
                    {
                      orig: hintMove.slice(0, 2) as never,
                      dest: hintMove.slice(2, 4) as never,
                      brush: 'green',
                    },
                  ]
                : []
            }
            onMove={onMove}
          />
          {promotion && (
            <PromotionDialog
              color={player}
              onPick={(piece: PromotionPiece) => {
                play(promotion.from + promotion.to + piece);
                setPromotion(null);
              }}
              onCancel={() => setPromotion(null)}
            />
          )}
        </div>
      </div>
      <aside className="flex w-full flex-col gap-3 md:w-80">
        <div className="hidden md:block">
          <PageHeader title={t('endgames.title')} />
        </div>
        <div>
          <h1 className="font-semibold">{title}</h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {t(`endgames.youPlay.${player}`)}
          </p>
        </div>
        <p aria-live="polite" className={`rounded-md border px-3 py-2 text-sm ${tone}`}>
          {message}
        </p>
        {phase === 'done' && inGame && <p className="text-sm">{inGame}</p>}
        {result && (
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {new Date(result.nextDueAt).toDateString() === new Date().toDateString()
              ? t('endgames.nextReviewToday')
              : t('endgames.nextReview', {
                  date: new Date(result.nextDueAt).toLocaleDateString(i18n.language, {
                    day: 'numeric',
                    month: 'long',
                  }),
                })}
          </p>
        )}
        {recordFailed && <p className="text-sm text-red-600">{t('endgames.saveFailed')}</p>}
        {method && (
          <details
            open={showMethod}
            onToggle={(event) => setShowMethod(event.currentTarget.open)}
            className="rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sm dark:border-sky-800 dark:bg-sky-950"
          >
            <summary className="cursor-pointer font-medium">{t('endgames.method')}</summary>
            <p className="mt-1">{method}</p>
          </details>
        )}
        {phase === 'player' && (
          <button
            type="button"
            className={button}
            disabled={hints >= MAX_HINTS || hintMove !== null}
            onClick={hint}
          >
            {t('endgames.hint')}
          </button>
        )}
        {phase === 'error' && (
          <button type="button" className={primaryButton} onClick={() => retry.run()}>
            {t('endgames.retry')}
          </button>
        )}
        {phase === 'wrong' && (
          <button type="button" className={primaryButton} onClick={takeBack}>
            {t('endgames.takeBack')}
          </button>
        )}
        {(phase === 'wrong' || phase === 'done') && (
          <button
            type="button"
            className={phase === 'done' && !next ? primaryButton : button}
            onClick={restart}
          >
            {t('endgames.again')}
          </button>
        )}
        {phase === 'done' && next && (
          <Link to="/endgames" search={next} className={`${primaryButton} text-center`}>
            {t('endgames.next')}
          </Link>
        )}
        <Link to="/endgames" className={`${button} text-center`}>
          {t('endgames.all')}
        </Link>
      </aside>
    </main>
  );
}

function hintSan(fen: string, uci: string): string {
  return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
}
