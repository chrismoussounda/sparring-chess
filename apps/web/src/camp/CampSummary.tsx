import { CAMP_PRINCIPLE_TEXTS, CAMP_VERDICTS, pickLanguage } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { heading } from '../components/ui.js';
import type { CampSummary as Summary, PrincipleCount } from './game.js';

export function CampSummary({ summary }: { summary: Summary }) {
  const { t, i18n } = useTranslation();
  const lang = pickLanguage([i18n.language]);
  const list = (title: string, counts: PrincipleCount[]) =>
    counts.length > 0 && (
      <>
        <h3 className="text-sm font-medium">{title}</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {counts.map(({ principle, count }) => (
            <li key={principle}>
              {t('camp.summary.times', { what: CAMP_PRINCIPLE_TEXTS[principle][lang], count })}
            </li>
          ))}
        </ul>
      </>
    );
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line px-4 py-3">
      <h2 className={`${heading} text-sm`}>{t('camp.summary.title')}</h2>
      {summary.moves === 0 ? (
        <p className="text-sm text-muted">{t('camp.summary.none')}</p>
      ) : (
        <>
          <p className="text-sm">
            {t('camp.summary.moves', { count: summary.moves })}{' '}
            {CAMP_VERDICTS.filter((v) => summary.verdicts[v] > 0)
              .map((v) =>
                t('camp.summary.verdict', {
                  verdict: t(`camp.verdict.${v}`),
                  count: summary.verdicts[v],
                }),
              )
              .join(' · ')}
          </p>
          {list(t('camp.summary.followed'), summary.followed)}
          {list(t('camp.summary.broken'), summary.broken)}
        </>
      )}
    </section>
  );
}
