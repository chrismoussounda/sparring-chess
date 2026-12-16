import type { DailyPlanView, PlanItemView, RepertoireDue } from '@sparring/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Bone } from '../components/Skeleton.js';
import { card, heading, primaryButton } from '../components/ui.js';
import { useIsNewPlayer } from '../players/usePlayer.js';
import { minutesLeft, nextStep, openStep, useTrainingSession } from './session.js';
import { stepLink, stepTarget, whyOf } from './step.js';
import { StepText } from './StepText.js';

const row = 'flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-soft';

function Tick({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid size-6 shrink-0 place-items-center rounded-full border-2 text-xs font-bold ${
        done ? 'border-accent bg-accent text-accent-ink' : 'border-line'
      }`}
    >
      {done ? '✓' : ''}
    </span>
  );
}

/** A new player reads the starter ideas first; the others build from the Openings page. */
function BuildItem({ body, onOpen }: { body: React.ReactNode; onOpen: () => void }) {
  const isNew = useIsNewPlayer();
  return isNew ? (
    <Link to="/learn/openings" className={row} onClick={onOpen}>
      {body}
    </Link>
  ) : (
    <Link to="/openings" search={{ color: 'white' }} className={row} onClick={onOpen}>
      {body}
    </Link>
  );
}

function ItemLink({
  item,
  day,
  due,
}: {
  item: PlanItemView;
  day: string;
  due: RepertoireDue | null;
}) {
  const { t } = useTranslation();
  const onOpen = () => openStep(day, item);
  const body = (
    <>
      <Tick done={item.done} />
      <span className={`min-w-0 flex-1 text-sm ${item.done ? 'text-muted line-through' : ''}`}>
        <StepText item={item} />
      </span>
      {stepTarget(item) > 1 && (
        <span className="shrink-0 tabular-nums text-xs text-muted">
          {t('plan.progress', { done: item.progress, target: stepTarget(item) })}
        </span>
      )}
    </>
  );
  if (item.kind === 'build-repertoire') return <BuildItem body={body} onOpen={onOpen} />;
  return (
    <Link {...stepLink(item, due)} className={row} onClick={onOpen}>
      {body}
    </Link>
  );
}

export function PlanCard({ plan, due }: { plan: DailyPlanView; due: RepertoireDue | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const session = useTrainingSession();
  const started = session.day === plan.day || plan.items.some((item) => item.progress > 0);
  const next = nextStep(plan.items, []);
  const start = () => {
    if (!next) return;
    session.start(plan.day, next.kind);
    void navigate(stepLink(next, due));
  };
  return (
    <section className={`${card} gap-3 p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className={`${heading} text-xl`}>{t('plan.title')}</h2>
        <span className="text-xs whitespace-nowrap text-muted">
          {plan.done ? t('plan.allDone') : t('plan.minutes', { count: minutesLeft(plan.items) })}
        </span>
      </div>
      {next && (
        <div className="flex flex-col gap-3 rounded-xl bg-soft p-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="font-semibold">
              <StepText item={next} />
            </p>
            <p className="text-sm text-muted">{t(`plan.why.${whyOf(next)}`)}</p>
          </div>
          <button type="button" className={`${primaryButton} shrink-0 py-2.5`} onClick={start}>
            {t(started ? 'plan.continue' : 'plan.start')}
          </button>
        </div>
      )}
      <ul className="-mx-2 flex flex-col divide-y divide-line">
        {plan.items.map((item) => (
          <li key={item.kind}>
            <ItemLink item={item} day={plan.day} due={due} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const shade = 'animate-pulse rounded-md bg-line';

export function PlanCardSkeleton() {
  const { t } = useTranslation();
  return (
    <section role="status" aria-label={t('plan.loading')} className={`${card} gap-3 p-5`}>
      <div className="flex items-baseline justify-between gap-x-2">
        <h2 className={`${heading} text-xl`}>{t('plan.title')}</h2>
        <Bone className="h-3 w-24" />
      </div>
      <div className="flex flex-col gap-3 rounded-xl bg-soft p-4 sm:flex-row sm:items-center">
        <div aria-hidden className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className={`${shade} h-5 w-full`} />
          <div className={`${shade} h-5 w-1/2 sm:hidden`} />
          <div className={`${shade} h-4 w-full`} />
          <div className={`${shade} h-4 w-full`} />
          <div className={`${shade} h-4 w-1/3 sm:hidden`} />
        </div>
        <div aria-hidden className={`${shade} h-10 shrink-0 rounded-xl sm:w-24`} />
      </div>
      <ul aria-hidden className="-mx-2 flex flex-col divide-y divide-line">
        {[true, false, false, true, true].map((long, i) => (
          <li key={i} className="flex items-center gap-3 px-2 py-2.5">
            <span className="size-6 shrink-0 rounded-full border-2 border-line" />
            <span className="flex flex-1 flex-col gap-1.5">
              <Bone className={`h-4 ${long ? 'w-full' : 'w-1/2'}`} />
              {long && <Bone className="h-4 w-1/3 md:hidden" />}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
