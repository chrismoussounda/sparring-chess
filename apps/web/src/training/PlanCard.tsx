import type { DailyPlanView, PlanItemView, RepertoireDue } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { motifName } from '../i18n/motifs.js';

const row =
  'flex items-center gap-3 rounded-md border border-stone-300 px-3 py-2.5 hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-900';

function Tick({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid size-6 shrink-0 place-items-center rounded-full border-2 text-xs font-bold ${
        done
          ? 'border-emerald-600 bg-emerald-600 text-white'
          : 'border-stone-400 dark:border-stone-600'
      }`}
    >
      {done ? '✓' : ''}
    </span>
  );
}

function ItemText({ item }: { item: PlanItemView }) {
  const { t, i18n } = useTranslation();
  switch (item.kind) {
    case 'build-repertoire':
      return t('plan.items.build');
    case 'drill':
      return t('plan.items.drill', {
        color: t(`repertoire.colors.${item.color}`),
        count: item.target,
      });
    case 'puzzles':
      return t('plan.items.puzzles', { count: item.target });
    case 'endgames':
      return t('plan.items.endgames', { count: item.target });
    case 'game':
      return item.revenge
        ? t('plan.items.revenge')
        : item.theme
          ? t('plan.items.gameTheme', { theme: motifName(t, item.theme) })
          : t('plan.items.game');
    case 'review':
      return t('plan.items.review', {
        opponent: item.opponent,
        date: new Date(item.playedAt).toLocaleDateString(i18n.language, {
          day: 'numeric',
          month: 'short',
        }),
      });
  }
}

function target(item: PlanItemView) {
  return item.kind === 'drill' || item.kind === 'puzzles' || item.kind === 'endgames'
    ? item.target
    : 1;
}

function ItemLink({ item, due }: { item: PlanItemView; due: RepertoireDue | null }) {
  const { t } = useTranslation();
  const body = (
    <>
      <Tick done={item.done} />
      <span className={`min-w-0 flex-1 text-sm ${item.done ? 'text-stone-500 line-through' : ''}`}>
        <ItemText item={item} />
      </span>
      {target(item) > 1 && (
        <span className="shrink-0 text-xs text-stone-500 tabular-nums">
          {t('plan.progress', { done: item.progress, target: target(item) })}
        </span>
      )}
    </>
  );
  switch (item.kind) {
    case 'build-repertoire':
      return (
        <Link to="/openings" search={{ color: 'white' }} className={row}>
          {body}
        </Link>
      );
    case 'drill':
      return (
        <Link
          to="/openings/drill"
          search={{
            color: item.color,
            mode: due && due[item.color].due === 0 && due[item.color].new > 0 ? 'learn' : 'review',
          }}
          className={row}
        >
          {body}
        </Link>
      );
    case 'puzzles':
      return (
        <Link to="/puzzles" className={row}>
          {body}
        </Link>
      );
    case 'endgames':
      return (
        <Link to="/endgames" className={row}>
          {body}
        </Link>
      );
    case 'game':
      return (
        <Link
          to="/play"
          search={item.revenge ? { revenge: 'auto' } : { opportunity: 'on' }}
          className={row}
        >
          {body}
        </Link>
      );
    case 'review':
      return (
        <Link to="/games/$id" params={{ id: item.gameId }} className={row}>
          {body}
        </Link>
      );
  }
}

export function PlanCard({ plan, due }: { plan: DailyPlanView; due: RepertoireDue | null }) {
  const { t } = useTranslation();
  const left = plan.items.filter((item) => !item.done).length;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{t('plan.title')}</h2>
        <span className="text-xs text-stone-500">
          {plan.done ? t('plan.allDone') : t('plan.left', { count: left })}
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {plan.items.map((item) => (
          <li key={item.kind}>
            <ItemLink item={item} due={due} />
          </li>
        ))}
      </ul>
    </section>
  );
}
