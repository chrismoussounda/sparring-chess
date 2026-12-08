import type { DailyPlanView, PlanItemView, RepertoireDue } from '@sparring/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { card, heading } from '../components/ui.js';
import { motifName } from '../i18n/motifs.js';
import { useIsNewPlayer } from '../players/usePlayer.js';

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

function BuildText() {
  const { t } = useTranslation();
  return useIsNewPlayer() ? t('plan.items.firstOpenings') : t('plan.items.build');
}

/** A new player loads the beginner starters in one tap and reads their ideas first. */
function BuildItem({ body }: { body: React.ReactNode }) {
  const navigate = useNavigate();
  const isNew = useIsNewPlayer();
  const [busy, setBusy] = useState(false);
  // Imported on tap: the starter lines would otherwise weigh on Home's first load.
  // If loading fails, the starters page still offers its own load button.
  const load = () => {
    setBusy(true);
    void import('../openings/useStarters.js')
      .then((starters) => starters.loadBeginnerStarters())
      .catch(() => undefined)
      .then(() => navigate({ to: '/learn/openings' }));
  };
  if (!isNew) {
    return (
      <Link to="/openings" search={{ color: 'white' }} className={row}>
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

function ItemText({ item }: { item: PlanItemView }) {
  const { t, i18n } = useTranslation();
  switch (item.kind) {
    case 'build-repertoire':
      return <BuildText />;
    case 'drill':
      return t('plan.items.drill', {
        color: t(`repertoire.colors.${item.color}`),
        count: item.target,
      });
    case 'puzzles':
      return t('plan.items.puzzles', { count: item.target });
    case 'endgames':
      return t('plan.items.endgames', { count: item.target });
    case 'lesson':
      return t('plan.items.lesson', {
        title: item.title[i18n.language.startsWith('fr') ? 'fr' : 'en'],
      });
    case 'vision':
      return t('plan.items.vision', { game: t(`vision.games.${item.game}.title`) });
    case 'game':
      return item.revenge
        ? t('plan.items.revenge')
        : item.adaptive
          ? t('plan.items.gameAdaptive')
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
      <span className={`min-w-0 flex-1 text-sm ${item.done ? 'text-muted line-through' : ''}`}>
        <ItemText item={item} />
      </span>
      {target(item) > 1 && (
        <span className="shrink-0 tabular-nums text-xs text-muted">
          {t('plan.progress', { done: item.progress, target: target(item) })}
        </span>
      )}
    </>
  );
  switch (item.kind) {
    case 'build-repertoire':
      return <BuildItem body={body} />;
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
    case 'lesson':
      return (
        <Link to="/learn/$id" params={{ id: item.lessonId }} className={row}>
          {body}
        </Link>
      );
    case 'vision':
      return (
        <Link to="/learn/vision/$game" params={{ game: item.game }} className={row}>
          {body}
        </Link>
      );
    case 'game':
      return (
        <Link
          to="/play"
          search={
            item.revenge
              ? { revenge: 'auto' }
              : item.adaptive
                ? { adaptive: 'on' }
                : { opportunity: 'on' }
          }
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
    <section className={`${card} gap-2 p-5`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={`${heading} text-xl`}>{t('plan.title')}</h2>
        <span className="text-xs text-muted">
          {plan.done ? t('plan.allDone') : t('plan.left', { count: left })}
        </span>
      </div>
      {plan.items.some((item) => item.kind === 'vision') && (
        <p className="text-sm text-muted">{t('plan.short')}</p>
      )}
      <ul className="-mx-2 flex flex-col divide-y divide-line">
        {plan.items.map((item) => (
          <li key={item.kind}>
            <ItemLink item={item} due={due} />
          </li>
        ))}
      </ul>
    </section>
  );
}
