import { MISTAKE_STATUSES, type RevengeOverview } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { RevengeOptionText } from './RevengeOptionText.js';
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
  if (total === 0) return null;
  const next = overview.options.slice(0, NEXT);

  return (
    <section
      aria-labelledby="revenge-title"
      className="flex flex-col gap-3 rounded-md border border-stone-300 p-3 dark:border-stone-700"
    >
      <h2 id="revenge-title" className="font-semibold">
        {t('revenge.section.title')}
      </h2>
      <p className="text-sm text-stone-500">{t('revenge.section.text')}</p>
      <div className="flex flex-wrap gap-2">
        {MISTAKE_STATUSES.map((status) => (
          <StatusChip key={status} status={status} count={overview.counts[status]} />
        ))}
      </div>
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
      {canEdit && next.length > 0 && (
        <Link to="/play" search={{ revenge: 'auto' }} className={`${primaryButton} text-center`}>
          {t('revenge.section.play')}
        </Link>
      )}
    </section>
  );
}
