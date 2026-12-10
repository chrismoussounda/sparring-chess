import type { LearnView, LessonUnit } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { card, heading } from '../../components/ui.js';
import { unitPassedCount } from '../../learn/path.js';
import { LessonList } from './LessonList.js';

const markStyle = {
  passed: 'border-accent bg-accent text-accent-ink',
  open: 'border-accent text-ink',
  locked: 'border-line text-muted',
} as const;

export function UnitPath({
  view,
  selected,
  onSelect,
}: {
  view: LearnView;
  selected: LessonUnit | null;
  onSelect: (unit: LessonUnit) => void;
}) {
  const { t } = useTranslation();
  return (
    <ol className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
      {view.units.map((unit, i) => {
        const current = unit.unit === selected;
        const locked = unit.status === 'locked';
        return (
          <li
            key={unit.unit}
            className={`rounded-2xl border bg-surface ${current ? 'border-accent' : 'border-line'}`}
          >
            <button
              type="button"
              aria-expanded={current}
              onClick={() => onSelect(unit.unit)}
              className="flex w-full items-center gap-3 rounded-2xl p-3 text-left hover:bg-soft"
            >
              <span
                aria-hidden
                className={`flex size-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${markStyle[unit.status]}`}
              >
                {unit.status === 'passed' ? '✓' : i + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-xs text-muted">
                  {t('learn.unitNumber', { number: i + 1 })}
                </span>
                <span className={`${heading} ${locked ? 'text-muted' : 'text-ink'}`}>
                  {t(`placement.units.${unit.unit}`)}
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted">
                {locked
                  ? t('learn.status.locked')
                  : t('learn.unitProgress', {
                      passed: unitPassedCount(unit),
                      total: unit.lessons.length,
                    })}
              </span>
            </button>
            {current && (
              <div className="border-t border-line px-3 pb-2 lg:hidden">
                {locked && <p className="pt-3 text-sm text-muted">{t('learn.locked')}</p>}
                <LessonList unit={unit} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function UnitPanel({ view, unit }: { view: LearnView; unit: LessonUnit }) {
  const { t } = useTranslation();
  const index = view.units.findIndex((u) => u.unit === unit);
  const found = view.units[index];
  if (!found) return null;
  return (
    <section className={card} aria-labelledby="learn-unit">
      <div className="flex flex-col">
        <span className="text-xs text-muted">{t('learn.unitNumber', { number: index + 1 })}</span>
        <h2 id="learn-unit" className={`${heading} text-lg`}>
          {t(`placement.units.${unit}`)}
        </h2>
      </div>
      {found.status === 'locked' && <p className="text-sm text-muted">{t('learn.locked')}</p>}
      <LessonList unit={found} />
      <p className="text-xs text-muted">{t('learn.drillsNote')}</p>
    </section>
  );
}
