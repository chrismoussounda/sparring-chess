import {
  ENDGAME_CHAPTERS,
  ENDGAME_LESSONS,
  endgameLesson,
  HOLD_MOVES,
  legalDests,
  pickLanguage,
  sideOf,
  type EndgameLesson,
  type EndgameLessonView,
  type EndgamesView,
  type OwnEndgameView,
} from '@sparring/shared';
import { Link, Navigate, useNavigate, useSearch } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { BoardLayout } from '../components/BoardLayout.js';
import { PromotionDialog } from '../components/board/PromotionDialog.js';
import { Bone, Skeleton, SkeletonCard } from '../components/Skeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { LoadError } from '../components/LoadError.js';
import { StatusChip } from '../components/StatusChip.js';
import { Disclosure } from '../components/controls/Disclosure.js';
import { CoachText } from '../components/CoachText.js';
import { EndgameVerdict } from '../components/EndgameVerdict.js';
import { AskCoach } from '../components/AskCoach.js';
import { useEndgameCoach } from '../endgames/useEndgameCoach.js';
import { button, card, eyebrow, heading, primaryButton } from '../components/ui.js';
import { recordEndgameAttempt } from '../endgames/api.js';
import { moveSan, ownTask, type EndgameTask } from '../endgames/trainer.js';
import { useSan } from '../i18n/useSan.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { shortDate } from '../i18n/dates.js';
import { nextEndgame, type EndgameSearch } from '../endgames/next.js';
import { useEndgames } from '../endgames/useEndgames.js';
import { useEndgameTrainer, type EndgameRecord } from '../endgames/useEndgameTrainer.js';

const OWN_SHOWN = 5;

export function EndgamesPage() {
  const { lesson, own, next } = useSearch({ from: '/endgames' });
  const found = lesson ? endgameLesson(lesson) : undefined;
  const data = useEndgames(found?.id ?? own ?? 'list');
  if (found)
    return (
      <LessonTrainer key={found.id} lesson={found} signedIn={data.signedIn} view={data.view} />
    );
  if (own) {
    const item = data.view?.own.find((o) => o.id === own);
    if (item) return <OwnTrainer key={item.id} own={item} view={data.view!} />;
    if (data.signedIn && !data.view && !data.failed) return <Loading />;
  }
  if (next && data.signedIn && !data.failed) {
    if (!data.view) return <Loading />;
    const pick = nextEndgame(data.view);
    if (pick) return <Navigate to="/endgames" search={pick} replace />;
  }
  return <EndgameList {...data} />;
}

function Loading() {
  const { t } = useTranslation();
  return (
    <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('endgames.title')} />
      <Skeleton label={t('endgames.loading')} />
    </main>
  );
}

function EndgameList({
  view,
  failed,
  signedIn,
  retry,
}: {
  view: EndgamesView | null;
  failed: boolean;
  signedIn: boolean;
  retry: () => void;
}) {
  const { t } = useTranslation();
  const next = view && nextEndgame(view);
  const hasOwn = !!view && view.own.length > 0;
  const loading = signedIn && !view && !failed;
  const side = hasOwn || loading;
  const states = new Map(view?.lessons.map((l) => [l.id, l]));
  return (
    <main className="flex flex-col gap-5 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('endgames.title')} />
      <h1 className="sr-only">{t('endgames.title')}</h1>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="max-w-prose text-sm text-muted">{t('endgames.intro')}</p>
        {next && (
          <Link
            to="/endgames"
            search={next}
            className={`${primaryButton} shrink-0 py-2.5 text-center`}
          >
            {t('endgames.trainNext')}
          </Link>
        )}
        {loading && <Bone className="h-10 shrink-0 rounded-xl md:w-40" />}
      </div>
      {failed && <LoadError text={t('endgames.failed')} onRetry={retry} />}
      <div
        className={`flex flex-col gap-5 ${side ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] lg:items-start lg:gap-6' : ''}`}
      >
        {side && (
          <div className="lg:order-2">
            {hasOwn ? (
              <OwnList own={view.own} />
            ) : (
              <SkeletonCard label={t('endgames.loading')} title={t('endgames.own')} rows={5} />
            )}
          </div>
        )}
        <div className={`grid gap-4 md:grid-cols-2 lg:order-1 ${side ? '' : 'xl:grid-cols-3'}`}>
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

function LessonTrainer({
  lesson,
  signedIn,
  view,
}: {
  lesson: EndgameLesson;
  signedIn: boolean;
  view: EndgamesView | null;
}) {
  const { i18n } = useTranslation();
  const text = lesson.text[pickLanguage([i18n.language])];
  const index = ENDGAME_LESSONS.indexOf(lesson);
  const following = ENDGAME_LESSONS[index + 1];
  const next = view ? nextEndgame(view, lesson.id) : following && { lesson: following.id };
  return (
    <Trainer
      task={lesson}
      title={text.title}
      goal={text.goal}
      method={text.method}
      record={signedIn ? (attempt) => recordEndgameAttempt({ lesson: lesson.id }, attempt) : null}
      next={next}
    />
  );
}

function OwnTrainer({ own, view }: { own: OwnEndgameView; view: EndgamesView }) {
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
      next={nextEndgame(view, own.id)}
    />
  );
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
  record: EndgameRecord | null;
  next?: EndgameSearch | null;
}) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const san = useSan();
  const {
    fen,
    chess,
    player,
    lastMove,
    phase,
    wrong,
    hintMove,
    guide,
    canHint,
    promotion,
    cancelPromotion,
    promote,
    result,
    recordFailed,
    moved,
    failed,
    reached,
    end,
    verdict,
    replyNote,
    stop,
    retry,
    onMove,
    takeBack,
    restart,
    hint,
  } = useEndgameTrainer(task, record);
  const coach = useEndgameCoach(`endgame:${task.fen}`, wrong);

  const message = (() => {
    switch (phase) {
      case 'player':
        if (guide) {
          const drift = t(
            guide.drift === 'slip'
              ? `endgames.guide.slip.${task.goal}`
              : `endgames.guide.${guide.drift}`,
            { move: san(guide.move) },
          );
          return guide.best
            ? `${drift} ${t('endgames.guide.best', { move: san(guide.best.san) })}`
            : drift;
        }
        if (hintMove) return t('endgames.hinted', { move: san(moveSan(fen, hintMove)) });
        if (reached) return t(`endgames.reached.${task.finish}`);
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
      case 'done': {
        if (!end) return failed ? t('endgames.doneAfterWrong') : t(`endgames.done.${task.finish}`);
        const outcome = failed
          ? 'endgames.doneAfterWrong'
          : end.kept
            ? `endgames.endResult.${task.goal === 'win' ? 'won' : 'held'}`
            : `endgames.endResult.${reached ? 'afterGoal' : 'lost'}`;
        return `${t(`endgames.end.${end.reason}`)} ${t(outcome)}`;
      }
    }
  })();

  const spoken =
    phase === 'player'
      ? hintMove || guide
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
        : guide
          ? 'border-warn-ink/40 bg-warn'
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
              onClick={retry}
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
            <>
              <BarButton
                icon={BAR_ICONS.hint}
                label={t('endgames.bar.hint')}
                onClick={hint}
                disabled={phase !== 'player' || !canHint}
              />
              {reached && (
                <BarButton
                  icon={BAR_ICONS.next}
                  tone="primary"
                  label={t('endgames.bar.stop')}
                  onClick={stop}
                  disabled={phase !== 'player'}
                />
              )}
            </>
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
              hint: phase === 'player' && canHint ? hint : undefined,
              takeback: phase === 'wrong' ? takeBack : undefined,
            }}
            dests={legalDests(chess)}
            lastMove={lastMove}
            check={chess.inCheck()}
            shapes={
              guide?.best
                ? [
                    {
                      orig: guide.best.uci.slice(0, 2) as never,
                      dest: guide.best.uci.slice(2, 4) as never,
                      brush: 'blue',
                    },
                  ]
                : hintMove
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
            <PromotionDialog color={player} onPick={promote} onCancel={cancelPromotion} />
          )}
        </>
      }
    >
      <div>
        <h1 className={`${heading} text-2xl`}>{title}</h1>
        <p className="text-sm text-muted">{t(`endgames.youPlay.${player}`)}</p>
      </div>
      <p aria-live="polite" className={`rounded-2xl border px-4 py-3 text-sm ${tone}`}>
        <CoachText text={message} fens={wrong ? [wrong.before, fen] : [fen]} />
      </p>
      {(phase === 'player' || phase === 'reply') && (
        <EndgameVerdict
          goal={task.goal}
          verdict={verdict}
          reply={replyNote}
          busy={coach.busy}
          onExplain={coach.explain}
        />
      )}
      {!coach.hidden && (
        <section aria-labelledby="endgame-coach" className={card}>
          <h2 id="endgame-coach" className={eyebrow}>
            {t('coach.title')}
          </h2>
          {!method && (
            <button
              type="button"
              className={`${button} self-start`}
              disabled={coach.busy}
              onClick={() => coach.plan(task.goal, task.fen)}
            >
              {t('endgames.coach.planButton')}
            </button>
          )}
          <AskCoach answers={coach.answers} onAsk={(question) => coach.askAbout(question, fen)} />
        </section>
      )}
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
      {phase === 'done' && !next && <p className="text-sm">{t('endgames.allDone')}</p>}
      {method && (
        <Disclosure
          summary={t('endgames.method')}
          className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm md:hidden"
        >
          <p className="mt-2 text-ink">{method}</p>
        </Disclosure>
      )}
      {method && (
        <section aria-labelledby="endgame-method" className={`${card} hidden md:flex`}>
          <h2 id="endgame-method" className={eyebrow}>
            {t('endgames.method')}
          </h2>
          <p className="text-sm">{method}</p>
        </section>
      )}
      {phase === 'player' && (
        <button
          type="button"
          className={`${button} max-md:hidden`}
          disabled={!canHint}
          onClick={hint}
        >
          {t('endgames.hint')}
        </button>
      )}
      {phase === 'player' && reached && (
        <button type="button" className={`${primaryButton} max-md:hidden`} onClick={stop}>
          {t('endgames.stop')}
        </button>
      )}
      {phase === 'error' && (
        <button type="button" className={`${primaryButton} max-md:hidden`} onClick={retry}>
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
          {t('own' in next ? 'endgames.nextOwn' : 'endgames.next')}
        </Link>
      )}
      {phase === 'done' && !next && (
        <Link to="/" className={`${button} text-center`}>
          {t('common.home')}
        </Link>
      )}
      <Link to="/endgames" className={`${button} text-center max-md:hidden`}>
        {t('endgames.all')}
      </Link>
    </BoardLayout>
  );
}
