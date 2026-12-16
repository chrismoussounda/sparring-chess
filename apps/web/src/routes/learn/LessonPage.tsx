import { lessonById, pickLanguage, type Lesson } from '@sparring/shared';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../../components/ActionBar.js';
import { BAR_ICONS } from '../../components/barIcons.js';
import { Board } from '../../components/board/Board.js';
import { PromotionDialog } from '../../components/board/PromotionDialog.js';
import { BoardLayout, BoardScreen } from '../../components/BoardLayout.js';
import { BoardSkeleton } from '../../components/BoardSkeleton.js';
import { LoadError } from '../../components/LoadError.js';
import { button, card, eyebrow, heading, primaryButton } from '../../components/ui.js';
import { lessonBoard } from '../../learn/board.js';
import { stepMessage } from '../../learn/messages.js';
import { findLesson } from '../../learn/path.js';
import { canAdvance, canMove, currentStep } from '../../learn/run.js';
import { useLearn } from '../../learn/useLearn.js';
import { useLessonRun } from '../../learn/useLessonRun.js';
import { useMoveSound } from '../../hooks/useMoveSound.js';
import { LessonResult } from './LessonResult.js';
import { LessonSteps } from './LessonSteps.js';
import { StepDots } from './StepDots.js';

export function LessonPage() {
  const { t, i18n } = useTranslation();
  const { id } = useParams({ from: '/learn/$id' });
  const { handle, view, failed, retry } = useLearn();
  const lesson = lessonById(id);
  const status = view ? findLesson(view, id)?.lesson.status : undefined;

  const notice = !lesson
    ? t('learn.notFound')
    : !handle
      ? t('learn.noPlayer')
      : failed
        ? t('learn.loadFailed')
        : !view
          ? t('learn.loading')
          : status === 'locked'
            ? t('learn.lessonLocked')
            : null;
  if (lesson && handle && !failed && !view) {
    return (
      <BoardScreen title={t('learn.title')}>
        <BoardSkeleton label={t('learn.loading')} />
      </BoardScreen>
    );
  }
  if (notice || !lesson) {
    return (
      <BoardScreen title={lesson ? lesson.title[pickLanguage([i18n.language])] : t('learn.title')}>
        {notice && lesson && handle && failed ? (
          <LoadError text={notice} onRetry={retry} />
        ) : (
          <p className="text-sm text-muted">{notice}</p>
        )}
        <Link to={handle ? '/learn' : '/'} className={`${button} self-start`}>
          {handle ? t('learn.back') : t('learn.home')}
        </Link>
      </BoardScreen>
    );
  }
  return <LessonRunner key={lesson.id} lesson={lesson} next={view?.next ?? null} />;
}

function LessonRunner({ lesson, next }: { lesson: Lesson; next: string | null }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const language = pickLanguage([i18n.language]);
  const lessonRun = useLessonRun(lesson);
  const { run, over } = lessonRun;
  const board = lessonBoard(lesson, run);
  useMoveSound(board.fen);
  const step = currentStep(lesson, run);
  const message = stepMessage(t, language, lesson, run);
  const title = lesson.title[language];
  const isTry = step?.kind === 'try';
  const live = canMove(lesson, run);
  const advance = canAdvance(lesson, run);
  const last = run.step === lesson.steps.length - 1;
  const nextLesson = next && next !== lesson.id ? next : null;
  const failed = lessonRun.result?.passed === false;
  const toneStyle =
    message?.tone === 'right' ? 'text-accent' : message?.tone === 'wrong' ? 'text-danger' : '';
  const toPath = () => void navigate({ to: '/learn' });
  const toNext = () =>
    nextLesson && void navigate({ to: '/learn/$id', params: { id: nextLesson } });

  return (
    <BoardLayout
      title={t('learn.title')}
      barLabel={title}
      board={
        <>
          <Board
            fen={board.fen}
            orientation={board.orientation}
            turn={board.turn}
            movable={board.movable}
            dests={board.dests}
            lastMove={board.lastMove}
            check={board.check}
            shapes={board.shapes}
            onMove={(from, to, piece) => lessonRun.move(from, to, piece)}
          />
          {lessonRun.promotion && (
            <PromotionDialog
              color={board.turn}
              onPick={(piece) =>
                lessonRun.move(lessonRun.promotion!.from, lessonRun.promotion!.to, piece)
              }
              onCancel={lessonRun.cancelPromotion}
            />
          )}
        </>
      }
      strip={
        message && (
          <p
            className={`text-sm ${isTry || message.feedback ? 'font-semibold' : ''} ${toneStyle}`}
            aria-live="polite"
          >
            {message.feedback ?? message.prompt}
          </p>
        )
      }
      bar={
        <>
          <BarButton icon={BAR_ICONS.back} label={t('learn.bar.back')} onClick={toPath} />
          {over ? (
            <>
              <BarButton
                icon={BAR_ICONS.rematch}
                tone={failed ? 'primary' : undefined}
                label={t('learn.again')}
                onClick={lessonRun.restart}
              />
              {nextLesson && (
                <BarButton
                  icon={BAR_ICONS.next}
                  tone={failed ? undefined : 'primary'}
                  label={t('learn.nextLesson')}
                  onClick={toNext}
                />
              )}
            </>
          ) : (
            <>
              {isTry && (
                <>
                  <BarButton
                    icon={BAR_ICONS.hint}
                    label={t('learn.hint')}
                    disabled={!live || run.hints > 0}
                    onClick={lessonRun.hint}
                  />
                  <BarButton
                    icon={BAR_ICONS.learn}
                    label={t('learn.bar.answer')}
                    disabled={!live}
                    onClick={lessonRun.reveal}
                  />
                </>
              )}
              <BarButton
                icon={BAR_ICONS.next}
                tone="primary"
                label={last ? t('learn.finish') : t('learn.next')}
                disabled={!advance}
                onClick={lessonRun.next}
              />
            </>
          )}
        </>
      }
    >
      <section className={card} aria-labelledby="lesson-title">
        <div className="flex flex-col">
          <span className={eyebrow}>{t(`placement.units.${lesson.unit}`)}</span>
          <h2 id="lesson-title" className={`${heading} text-lg`}>
            {title}
          </h2>
        </div>
        <StepDots lesson={lesson} run={run} />
        {over ? (
          <LessonResult
            lesson={lesson}
            result={lessonRun.result}
            saving={lessonRun.saving}
            saveFailed={lessonRun.saveFailed}
            onRetrySave={lessonRun.retrySave}
          />
        ) : (
          message && (
            <>
              {isTry && (
                <p className="text-xs font-semibold text-muted">
                  {t(`learn.toMove.${board.turn}`)}
                </p>
              )}
              <p
                className={`${message.feedback ? '' : 'hidden md:block'} ${isTry ? 'font-semibold' : 'text-sm'}`}
              >
                {message.prompt}
              </p>
              {message.hint && <p className="text-sm text-muted">{message.hint}</p>}
              {message.feedback && (
                <p
                  className={`hidden text-sm font-semibold md:block ${toneStyle}`}
                  aria-live="polite"
                >
                  {message.feedback}
                </p>
              )}
              {step?.kind === 'try' && step.puzzle && (
                <a
                  href={`https://lichess.org/training/${step.puzzle}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-muted underline"
                >
                  {t('learn.lichess', { id: step.puzzle })}
                </a>
              )}
            </>
          )
        )}
        <div className="hidden flex-wrap gap-2 md:flex">
          {over ? (
            <>
              {nextLesson && (
                <button type="button" className={failed ? button : primaryButton} onClick={toNext}>
                  {t('learn.nextLesson')}
                </button>
              )}
              <button
                type="button"
                className={failed ? primaryButton : button}
                onClick={lessonRun.restart}
              >
                {t('learn.again')}
              </button>
              <button type="button" className={button} onClick={toPath}>
                {t('learn.back')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={primaryButton}
                disabled={!advance}
                onClick={lessonRun.next}
              >
                {last ? t('learn.finish') : t('learn.next')}
              </button>
              {isTry && (
                <>
                  <button
                    type="button"
                    className={button}
                    disabled={!live || run.hints > 0}
                    onClick={lessonRun.hint}
                  >
                    {t('learn.hint')}
                  </button>
                  <button
                    type="button"
                    className={button}
                    disabled={!live}
                    onClick={lessonRun.reveal}
                  >
                    {t('learn.showAnswer')}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </section>
      <LessonSteps lesson={lesson} run={run} />
    </BoardLayout>
  );
}
