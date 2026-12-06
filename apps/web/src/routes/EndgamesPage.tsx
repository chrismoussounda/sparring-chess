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
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Chess, type Square } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { BoardLayout } from '../components/BoardLayout.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { PageHeader } from '../components/PageHeader.js';
import { StatusChip } from '../components/StatusChip.js';
import { Disclosure } from '../components/controls/Disclosure.js';
import { button, card, heading, primaryButton } from '../components/ui.js';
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
    <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('endgames.title')} />
      <p className="text-sm text-muted">{t('endgames.loading')}</p>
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
    <main className="flex flex-col gap-5 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('endgames.title')} />
      <h1 className="sr-only">{t('endgames.title')}</h1>
      <p className="max-w-prose text-sm text-muted">{t('endgames.intro')}</p>
      {failed && <p className="text-sm text-danger">{t('endgames.failed')}</p>}
      {signedIn && !view && !failed && (
        <p className="text-sm text-muted">{t('endgames.loading')}</p>
      )}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] lg:items-start lg:gap-6">
        {view && view.own.length > 0 && (
          <div className="lg:order-2">
            <OwnList own={view.own} />
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2 lg:order-1">
          {ENDGAME_CHAPTERS.map((chapter) => (
            <section key={chapter} className={card}>
              <h2 className={heading}>{t(`endgames.chapters.${chapter}`)}</h2>
              <ul className="-mx-2 flex flex-col">
                {ENDGAME_LESSONS.filter((lesson) => lesson.chapter === chapter).map((lesson) => (
                  <LessonRow key={lesson.id} lesson={lesson} state={states.get(lesson.id)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

const rowClass = 'flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-soft';

const dueChip = 'bg-warn text-warn-ink';

function LessonChip({ state }: { state: EndgameLessonView | undefined }) {
  const { t } = useTranslation();
  if (!state || state.timesSeen === 0) return null;
  const kind = state.due ? 'due' : state.completed ? 'done' : 'tried';
  const style = {
    due: dueChip,
    done: 'bg-accent text-accent-ink',
    tried: 'bg-soft text-soft-ink',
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
          <span className="text-xs text-muted">{text.goal}</span>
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
    <section className={card}>
      <h2 className={heading}>{t('endgames.own')}</h2>
      <p className="text-sm text-muted">{t('endgames.ownIntro')}</p>
      <ul ref={list} className="-mx-2 flex flex-col">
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
                <span className="text-xs text-muted">
                  {t(`endgames.threw.${item.before}-${item.after}`)}
                </span>
              </span>
              {item.due ? (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${dueChip}`}
                >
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
  const navigate = useNavigate();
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
      ? 'border-danger/40 bg-danger/10'
      : phase === 'done'
        ? 'border-accent/50 bg-accent/10'
        : 'border-line bg-surface';

  return (
    <BoardLayout
      title={t('endgames.title')}
      barLabel={title}
      bar={
        <>
          <BarButton
            icon={BAR_ICONS.back}
            label={t('endgames.bar.all')}
            onClick={() => void navigate({ to: '/endgames' })}
          />
          {phase === 'error' ? (
            <BarButton
              icon={BAR_ICONS.rematch}
              tone="primary"
              label={t('endgames.retry')}
              onClick={() => retry.run()}
            />
          ) : phase === 'wrong' ? (
            <>
              <BarButton
                icon={BAR_ICONS.rematch}
                label={t('endgames.bar.again')}
                onClick={restart}
              />
              <BarButton
                icon={BAR_ICONS.takeback}
                tone="primary"
                label={t('endgames.bar.takeBack')}
                onClick={takeBack}
              />
            </>
          ) : phase === 'done' ? (
            <>
              <BarButton
                icon={BAR_ICONS.rematch}
                tone={next ? 'plain' : 'primary'}
                label={t('endgames.bar.again')}
                onClick={restart}
              />
              {next && (
                <BarButton
                  icon={BAR_ICONS.next}
                  tone="primary"
                  label={t('endgames.bar.next')}
                  onClick={() => void navigate({ to: '/endgames', search: next })}
                />
              )}
            </>
          ) : (
            <BarButton
              icon={BAR_ICONS.hint}
              label={t('endgames.bar.hint')}
              onClick={hint}
              disabled={phase !== 'player' || hints >= MAX_HINTS || hintMove !== null}
            />
          )}
        </>
      }
      board={
        <>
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
        </>
      }
    >
      <div>
        <h1 className={`${heading} text-2xl`}>{title}</h1>
        <p className="text-sm text-muted">{t(`endgames.youPlay.${player}`)}</p>
      </div>
      <p aria-live="polite" className={`rounded-2xl border px-4 py-3 text-sm ${tone}`}>
        {message}
      </p>
      {phase === 'done' && inGame && <p className="text-sm">{inGame}</p>}
      {result && (
        <p className="text-sm text-muted">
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
      {recordFailed && <p className="text-sm text-danger">{t('endgames.saveFailed')}</p>}
      {method && (
        <Disclosure
          summary={t('endgames.method')}
          className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm"
        >
          <p className="mt-2 text-ink">{method}</p>
        </Disclosure>
      )}
      {phase === 'player' && (
        <button
          type="button"
          className={`${button} max-md:hidden`}
          disabled={hints >= MAX_HINTS || hintMove !== null}
          onClick={hint}
        >
          {t('endgames.hint')}
        </button>
      )}
      {phase === 'error' && (
        <button
          type="button"
          className={`${primaryButton} max-md:hidden`}
          onClick={() => retry.run()}
        >
          {t('endgames.retry')}
        </button>
      )}
      {phase === 'wrong' && (
        <button type="button" className={`${primaryButton} max-md:hidden`} onClick={takeBack}>
          {t('endgames.takeBack')}
        </button>
      )}
      {(phase === 'wrong' || phase === 'done') && (
        <button
          type="button"
          className={`${phase === 'done' && !next ? primaryButton : button} max-md:hidden`}
          onClick={restart}
        >
          {t('endgames.again')}
        </button>
      )}
      {phase === 'done' && next && (
        <Link to="/endgames" search={next} className={`${primaryButton} text-center max-md:hidden`}>
          {t('endgames.next')}
        </Link>
      )}
      <Link to="/endgames" className={`${button} text-center max-md:hidden`}>
        {t('endgames.all')}
      </Link>
    </BoardLayout>
  );
}

function hintSan(fen: string, uci: string): string {
  return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
}
