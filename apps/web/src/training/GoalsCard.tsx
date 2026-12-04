import {
  MAX_ACTIVE_GOALS,
  type goalInputSchema,
  type GoalInput,
  type GoalsResponse,
  type GoalView,
} from '@sparring/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, primaryButton } from '../components/ui.js';
import { createGoal, fetchGoals, removeGoal } from './api.js';
import { goalShare, goalText } from './goals.js';

function GoalRow({ goal, onRemove }: { goal: GoalView; onRemove: () => void }) {
  const { t, i18n } = useTranslation();
  const share = goalShare(goal);
  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-stone-300 px-3 py-2.5 dark:border-stone-700">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-sm font-medium">
          {goal.achievedAt && <span aria-hidden>🏆 </span>}
          {goalText(t, goal)}
        </span>
        <button
          type="button"
          className="shrink-0 text-xs text-stone-500 underline underline-offset-4"
          onClick={onRemove}
        >
          {goal.achievedAt ? t('goals.hide') : t('goals.remove')}
        </button>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share * 100)}
        aria-label={goalText(t, goal)}
        className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
      >
        <div
          className={`h-full rounded-full ${goal.achievedAt ? 'bg-emerald-600' : 'bg-stone-800 dark:bg-stone-200'}`}
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <p className="text-xs text-stone-500">
        {goal.achievedAt
          ? t('goals.reached', {
              date: new Date(goal.achievedAt).toLocaleDateString(i18n.language, {
                day: 'numeric',
                month: 'short',
              }),
            })
          : goal.current === null
            ? t(`goals.waiting.${goal.kind}`)
            : t(`goals.now.${goal.kind}`, { current: goal.current, target: goal.target })}
      </p>
    </li>
  );
}

function Suggestion({ goal, onAdd }: { goal: GoalInput; onAdd: (goal: GoalInput) => void }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(goal.target));
  const [schema, setSchema] = useState<typeof goalInputSchema | null>(null);
  const edited = schema?.safeParse({ ...goal, target: Number(value) });
  const timeClass = goal.kind === 'rating' ? goal.timeClass : null;
  if (!editing) {
    return (
      <li>
        <button
          type="button"
          className={`${button} w-full text-left text-sm`}
          onClick={() => {
            setEditing(true);
            void import('../schemas.js').then((schemas) =>
              setSchema(() => schemas.goalInputSchema),
            );
          }}
        >
          <span aria-hidden>＋ </span>
          {goalText(t, { ...goal, timeClass })}
        </button>
      </li>
    );
  }
  return (
    <li className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700">
      <label className="flex items-center justify-between gap-3 text-sm">
        {t(`goals.targets.${goal.kind}`, {
          timeClass: timeClass ? t(`timeClasses.${timeClass}`) : '',
        })}
        <input
          type="number"
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-24 rounded-md border border-stone-300 bg-transparent px-2 py-1 text-right tabular-nums dark:border-stone-700"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={button} onClick={() => setEditing(false)}>
          {t('goals.cancel')}
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={!edited?.success}
          onClick={() => edited?.success && onAdd(edited.data)}
        >
          {t('goals.set')}
        </button>
      </div>
    </li>
  );
}

export function GoalsCard() {
  const { t } = useTranslation();
  const [data, setData] = useState<GoalsResponse | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    fetchGoals()
      .then((result) => {
        if (!live) return;
        setData(result);
        setError(false);
      })
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [version]);
  const refresh = () => setVersion((v) => v + 1);
  const act = (work: Promise<unknown>) =>
    void work.then(refresh, () => {
      setError(true);
      refresh();
    });

  if (!data) {
    return error ? <p className="text-sm text-red-600">{t('goals.failed')}</p> : null;
  }
  const active = data.goals.filter((g) => !g.achievedAt).length;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{t('goals.title')}</h2>
        <span className="text-xs text-stone-500">
          {t('goals.count', { count: active, max: MAX_ACTIVE_GOALS })}
        </span>
      </div>
      {data.goals.length === 0 && <p className="text-sm text-stone-500">{t('goals.none')}</p>}
      <ul className="flex flex-col gap-2">
        {data.goals.map((goal) => (
          <GoalRow key={goal.id} goal={goal} onRemove={() => act(removeGoal(goal.id))} />
        ))}
      </ul>
      {data.suggestions.length > 0 && (
        <>
          <p className="text-xs text-stone-500">{t('goals.suggested')}</p>
          <ul className="flex flex-col gap-2">
            {data.suggestions.map((goal) => (
              <Suggestion key={goal.kind} goal={goal} onAdd={(g) => act(createGoal(g))} />
            ))}
          </ul>
        </>
      )}
      {error && <p className="text-sm text-red-600">{t('goals.failed')}</p>}
    </section>
  );
}
