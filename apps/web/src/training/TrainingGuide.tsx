import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { primaryButton } from '../components/ui.js';
import { useDue } from '../openings/useDue.js';
import { useDevice } from '../players/device.js';
import { nextStep, useTrainingSession } from './session.js';
import { stepLink, stepTarget, whyOf } from './step.js';
import { StepText } from './StepText.js';
import { reloadPlan, usePlan } from './usePlan.js';

const REFRESH_MS = 10_000;
/** Read by the screens that fill a phone's height: the room the bar takes above the navigation. */
const HEIGHT_VAR = '--guide-h';

/** Walks the player through the day's plan, step after step, on whatever page they are. */
export function TrainingGuide({ rail }: { rail: boolean }) {
  const device = useDevice();
  const day = useTrainingSession((s) => s.day);
  return device && day !== null ? <Guide rail={rail} /> : null;
}

function Guide({ rail }: { rail: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.search });
  const { day, current, skipped, goTo, skip, stop } = useTrainingSession();
  const { plan } = usePlan(true, REFRESH_MS);
  const due = useDue(`${path} ${plan?.items.map((item) => item.progress).join()}`);
  const on = plan?.day === day;

  useEffect(() => {
    void reloadPlan();
  }, [path]);
  useEffect(() => {
    if (plan && day !== null && plan.day !== day) stop();
  }, [plan, day, stop]);
  useEffect(() => {
    if (!on) return;
    document.documentElement.style.setProperty(HEIGHT_VAR, '3.5rem');
    return () => void document.documentElement.style.removeProperty(HEIGHT_VAR);
  }, [on]);

  if (!on || !plan) return null;

  const upcoming = nextStep(plan.items, skipped);
  const step = plan.items.find((item) => item.kind === current) ?? upcoming;
  const left = step && !step.done && !skipped.includes(step.kind) ? step : null;
  const finished = !left && !upcoming;
  const position = step ? plan.items.indexOf(step) + 1 : plan.items.length;
  const place = left && stepLink(left, due);
  const away =
    !!place &&
    (path !==
      Object.entries(('params' in place && place.params) || {}).reduce(
        (to, [name, value]) => to.replace(`$${name}`, String(value)),
        place.to as string,
      ) ||
      // Play drops its search once read, so only the drill's mode counts.
      (left.kind === 'drill' &&
        'search' in place &&
        (search as { mode?: unknown }).mode !== (place.search as { mode: unknown }).mode));

  const open = (item: NonNullable<typeof step>) => {
    goTo(item.kind);
    void navigate(stepLink(item, due));
  };
  const skipStep = () => {
    if (!left) return;
    skip(left.kind);
    const next = nextStep(plan.items, [...skipped, left.kind]);
    if (next) open(next);
    else end();
  };
  const end = () => {
    stop();
    void navigate({ to: '/' });
  };

  const quiet = 'text-xs text-muted underline underline-offset-4 hover:text-ink';
  const action = `${primaryButton} shrink-0 px-3 py-1.5`;
  return (
    <section
      aria-label={t('trainingGuide.title')}
      className={`order-first col-span-5 flex h-14 items-center gap-2 border-b border-line px-2 md:order-none md:mt-4 md:mb-20 md:h-auto md:flex-col md:items-stretch md:gap-2.5 md:rounded-2xl md:border md:border-accent md:bg-surface md:p-3.5 ${rail ? 'md:max-xl:w-full md:max-xl:p-1.5' : ''}`}
    >
      <div
        aria-live="polite"
        className={`flex min-w-0 flex-1 flex-col md:flex-none md:gap-1 ${rail ? 'md:max-xl:items-center' : ''}`}
      >
        <p className="text-[11px] font-semibold text-accent md:text-xs">
          <span className={rail ? 'md:max-xl:sr-only' : undefined}>
            {finished
              ? t('trainingGuide.title')
              : t('trainingGuide.step', { step: position, total: plan.items.length })}
            {step && left && stepTarget(step) > 1 && ` · ${step.progress}/${stepTarget(step)}`}
          </span>
          {rail && (
            <span aria-hidden className="hidden md:max-xl:inline">
              {position}/{plan.items.length}
            </span>
          )}
        </p>
        <p
          className={`truncate text-sm font-semibold md:whitespace-normal ${rail ? 'md:max-xl:sr-only' : ''}`}
        >
          {finished ? (
            t('trainingGuide.finished')
          ) : left ? (
            <StepText item={left} />
          ) : (
            t('trainingGuide.stepDone')
          )}
        </p>
        {left && (
          <p
            className={`hidden text-xs text-muted [@media(max-height:720px)]:hidden! ${rail ? 'xl:block' : 'md:block'}`}
          >
            {t(`plan.why.${whyOf(left)}`)}
          </p>
        )}
        {!left && upcoming && (
          <p
            className={`hidden text-xs text-muted [@media(max-height:720px)]:hidden! ${rail ? 'xl:block' : 'md:block'}`}
          >
            {t('trainingGuide.upNext')} <StepText item={upcoming} />
          </p>
        )}
      </div>
      {finished ? (
        <button type="button" className={action} onClick={end}>
          {t('trainingGuide.end')}
        </button>
      ) : !left && upcoming ? (
        <button type="button" className={action} onClick={() => open(upcoming)}>
          {t('trainingGuide.next')}
        </button>
      ) : left && place && away ? (
        <Link {...place} className={`${action} text-center`}>
          {t('trainingGuide.resume')}
        </Link>
      ) : null}
      {!finished && (
        <div
          className={`flex shrink-0 gap-3 md:justify-between ${rail ? 'md:max-xl:flex-col md:max-xl:items-center md:max-xl:gap-1' : ''}`}
        >
          {left && (
            <button type="button" className={quiet} onClick={skipStep}>
              {t('trainingGuide.skip')}
            </button>
          )}
          <button type="button" className={quiet} onClick={stop}>
            {t('trainingGuide.stop')}
          </button>
        </div>
      )}
    </section>
  );
}
