import {
  OPENING_IDEAS,
  STRUCTURE_TEXTS,
  pickLanguage,
  type CampProgramView,
  type StageProgress,
} from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Spinner } from '../components/Spinner.js';
import { button, card, heading, primaryButton } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';
import { relativeTime } from '../puzzles/time.js';
import { PROGRAM_STAGES } from './search.js';
import { useProgramActions, useStartProgram } from './usePrograms.js';

/** An opening learned over several days: where the player stands and what to do next. */
export function ProgramCard({ view }: { view: CampProgramView }) {
  const { t } = useTranslation();
  const { stop, pending } = useProgramActions(view.id);
  const start = useStartProgram();
  const { opening, color } = view;

  return (
    <section className={`${card} p-5`} aria-labelledby={`program-${view.id}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`program-${view.id}`} className={heading}>
          {t(`camp.program.${color}`, { opening: t(`openings.${opening}`) })}
        </h2>
        <button
          type="button"
          className="shrink-0 text-xs text-muted underline"
          disabled={pending}
          onClick={stop}
        >
          {t('camp.program.stop')}
        </button>
      </div>
      <p className="text-sm text-muted">{t('camp.program.intro', { rating: view.rating })}</p>
      {view.state === 'building' && (
        <p role="status" className="flex items-center gap-3 text-sm">
          <Spinner />
          {t('camp.program.building')}
        </p>
      )}
      {view.state === 'failed' && (
        <>
          <p role="alert" className="text-sm text-danger">
            {t('camp.program.buildFailed')}
          </p>
          <button
            type="button"
            className={primaryButton}
            disabled={start.isPending}
            onClick={() => start.mutate({ opening, color })}
          >
            {t('camp.program.retry')}
          </button>
        </>
      )}
      {view.state === 'ready' && <ReadyProgram view={view} />}
    </section>
  );
}

function ReadyProgram({ view }: { view: CampProgramView }) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const { adopt, understood, pending, failed } = useProgramActions(view.id);
  const [reading, setReading] = useState(false);
  const { color, drill } = view;
  const { conflict, missing, trained } = view.adoption;
  const finished = view.stages.every((stage) => stage.state === 'done');
  const open = view.stages.find((stage) => stage.state === 'open')?.stage;
  const exercise = PROGRAM_STAGES.find((stage) => stage === open);

  return (
    <>
      <ol className="flex flex-col gap-2">
        {view.stages.map((stage, i) => (
          <Stage key={stage.stage} number={i + 1} stage={stage} current={stage.stage === open} />
        ))}
      </ol>
      {finished && missing + trained > 0 && (
        <>
          <p className="text-sm">
            {conflict
              ? t('camp.program.conflict', {
                  program: san(conflict.program),
                  repertoire: san(conflict.repertoire),
                  count: conflict.removed,
                })
              : t('camp.program.keep')}
          </p>
          <button
            type="button"
            className={primaryButton}
            disabled={pending}
            onClick={() => adopt(conflict !== null)}
          >
            {conflict
              ? t('camp.program.replace')
              : missing > 0
                ? t('camp.program.add', { count: missing })
                : t('camp.program.keepTraining')}
          </button>
        </>
      )}
      {(open === 'understand' || reading) && <Plan view={view} />}
      {open === 'understand' ? (
        <button type="button" className={primaryButton} disabled={pending} onClick={understood}>
          {t('camp.program.understood')}
        </button>
      ) : (
        <div className="flex flex-wrap gap-2">
          {exercise && (
            <Link
              to="/camp"
              search={{ program: view.id, stage: exercise }}
              className={primaryButton}
            >
              {t(`camp.program.go.${exercise}`)}
            </Link>
          )}
          {drill.due > 0 && (
            <Link
              to="/openings/drill"
              search={{ color, mode: 'review', program: view.id }}
              className={exercise ? button : primaryButton}
            >
              {t('camp.program.review', { count: drill.due })}
            </Link>
          )}
          {drill.new > 0 && (
            <Link
              to="/openings/drill"
              search={{ color, mode: 'learn', program: view.id }}
              className={exercise || drill.due > 0 ? button : primaryButton}
            >
              {t('camp.program.learn', { count: drill.new })}
            </Link>
          )}
          <button
            type="button"
            className={button}
            aria-expanded={reading}
            onClick={() => setReading((shown) => !shown)}
          >
            {t('camp.program.idea')}
          </button>
        </div>
      )}
      {drill.due + drill.new === 0 && drill.next && (
        <p className="text-sm text-muted">
          {t('camp.program.next', { when: relativeTime(drill.next.at, i18n.language) })}
        </p>
      )}
      {failed && (
        <p role="alert" className="text-sm text-danger">
          {t('camp.program.failed')}
        </p>
      )}
    </>
  );
}

function Plan({ view }: { view: CampProgramView }) {
  const { t, i18n } = useTranslation();
  const language = pickLanguage([i18n.language]);
  const idea = OPENING_IDEAS.find((i) => i.id === view.idea)?.text[language];
  if (!idea && view.structures.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-soft p-4 text-sm">
      {idea &&
        (['plan', 'structure', 'watch'] as const).map((part) => (
          <p key={part}>
            <span className="font-medium">{t(`openingIdea.${part}`)}</span> {idea[part]}
          </p>
        ))}
      {view.structures.map(({ id, mine }) => {
        const text = STRUCTURE_TEXTS[id][language];
        return (
          <div key={`${id}-${mine}`}>
            <p className="font-medium">{text.name}</p>
            <p>
              {t(mine ? 'camp.program.mine' : 'camp.program.theirs')}{' '}
              {mine ? text.owner : text.other}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function Stage({
  number,
  stage: { stage, done, total, state },
  current,
}: {
  number: number;
  stage: StageProgress;
  current: boolean;
}) {
  const { t } = useTranslation();
  return (
    <li
      aria-current={current ? 'step' : undefined}
      className={`flex items-baseline gap-3 text-sm ${state === 'locked' ? 'text-muted' : ''}`}
    >
      <span aria-hidden="true" className="w-4 shrink-0 text-center font-semibold">
        {state === 'done' ? '✓' : number}
      </span>
      <span className="min-w-0 flex-1">
        <span className={current ? 'font-semibold' : ''}>{t(`camp.program.stages.${stage}`)}</span>
        <span className="block text-xs text-muted">{t(`camp.program.about.${stage}`)}</span>
      </span>
      <span className="shrink-0 text-xs text-muted">
        {state === 'done' ? (
          <span className="sr-only">{t('camp.program.done')}</span>
        ) : (
          `${done}/${total}`
        )}
      </span>
    </li>
  );
}
