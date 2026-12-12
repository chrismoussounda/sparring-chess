import type { DailyPlanView, PlanItemView, RepertoireDue } from '@sparring/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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

/** A new player loads the beginner starters in one tap and reads their ideas first. */
function BuildItem({ body, onOpen }: { body: React.ReactNode; onOpen: () => void }) {
  const navigate = useNavigate();
  const isNew = useIsNewPlayer();
  const [busy, setBusy] = useState(false);
  // Imported on tap: the starter lines would otherwise weigh on Home's first load.
  // If loading fails, the starters page still offers its own load button.
  const load = () => {
    onOpen();
    setBusy(true);
    void import('../openings/useStarters.js')
      .then((starters) => starters.loadBeginnerStarters())
      .catch(() => undefined)
      .then(() => navigate({ to: '/learn/openings' }));
  };
  if (!isNew) {
    return (
      <Link to="/openings" search={{ color: 'white' }} className={row} onClick={onOpen}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className={`${row} w-full text-left`} disabled={busy} onClick={load}>
      {body}
    </button>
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
