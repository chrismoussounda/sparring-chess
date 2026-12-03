import { MISTAKE_STATUSES, type RevengeOverview } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PitfallOptionText, RevengeOptionText } from './RevengeOptionText.js';
import { StatusChip } from './StatusChip.js';
import { button, primaryButton } from './ui.js';

const NEXT = 3;

export function RevengeSection({
  overview,
  canEdit,
}: {
  overview: RevengeOverview;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const total = MISTAKE_STATUSES.reduce((sum, status) => sum + overview.counts[status], 0);
  const { pitfalls } = overview;
  if (total === 0 && pitfalls.options.length === 0 && !pitfalls.scanning) return null;
  const next = overview.options.slice(0, NEXT);
  const nextPitfalls = pitfalls.options.filter((p) => p.status !== 'fixed').slice(0, NEXT);

  return (
    <section
      aria-labelledby="revenge-title"
      className="flex flex-col gap-3 rounded-md border border-stone-300 p-3 dark:border-stone-700"
    >
      <h2 id="revenge-title" className="font-semibold">
        {t('revenge.section.title')}
      </h2>
      <p className="text-sm text-stone-500">{t('revenge.section.text')}</p>
      {total > 0 && (
        <div className="flex flex-wrap gap-2">
          {MISTAKE_STATUSES.map((status) => (
            <StatusChip key={status} status={status} count={overview.counts[status]} />
          ))}
        </div>
      )}
      {next.length > 0 && (
        <>
          <h3 className="text-sm font-semibold">{t('revenge.section.next')}</h3>
          <ul className="flex flex-col divide-y divide-stone-200 dark:divide-stone-800">
            {next.map((option) => (
              <li key={option.mistakeId} className="flex items-center gap-3 py-2">
                <RevengeOptionText option={option} />
                {canEdit && (
                  <Link
                    to="/play"
                    search={{ revenge: option.mistakeId }}
                    className={`${button} shrink-0`}
                  >
                    {t('revenge.section.rematch')}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="mt-1 text-sm font-semibold">{t('revenge.pitfall.group')}</h3>
      <p className="text-sm text-stone-500">
        {pitfalls.options.length > 0
          ? t('revenge.pitfall.groupText')
          : pitfalls.scanning
            ? t('revenge.pitfall.scanning')
            : t('revenge.pitfall.none')}
      </p>
      {pitfalls.options.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {MISTAKE_STATUSES.map((status) => (
            <StatusChip key={status} status={status} count={pitfalls.counts[status]} />
          ))}
        </div>
      )}
      {nextPitfalls.length > 0 && (
        <ul className="flex flex-col divide-y divide-stone-200 dark:divide-stone-800">
          {nextPitfalls.map((option) => (
            <li key={option.pitfallId} className="flex items-center gap-3 py-2">
              <PitfallOptionText option={option} />
              {canEdit && (
                <Link
                  to="/play"
                  search={{ pitfall: option.pitfallId }}
                  className={`${button} shrink-0`}
                >
                  {t('revenge.pitfall.practise')}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {pitfalls.options.length > 0 && pitfalls.scanning && (
        <p className="text-sm text-stone-500">{t('revenge.pitfall.scanning')}</p>
      )}
      {canEdit && (next.length > 0 || nextPitfalls.length > 0) && (
        <Link to="/play" search={{ revenge: 'auto' }} className={`${primaryButton} text-center`}>
          {t('revenge.section.play')}
        </Link>
      )}
    </section>
  );
}
