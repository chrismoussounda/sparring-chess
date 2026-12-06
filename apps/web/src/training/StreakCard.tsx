import type { StreakView } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

export function StreakCard({ streak }: { streak: StreakView }) {
  const { t } = useTranslation();
  return (
    <section className="flex items-center gap-4 rounded-2xl bg-soft px-5 py-3 text-soft-ink">
      <div className="flex flex-col items-center">
        <span className="tabular-nums text-3xl font-semibold">{streak.current}</span>
        <span className="text-xs opacity-75">{t('streak.days', { count: streak.current })}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <p className="font-semibold">
          {streak.today
            ? t('streak.todayDone')
            : streak.current > 0
              ? t('streak.keepIt')
              : t('streak.start')}
        </p>
        <p className="text-xs opacity-75">{t(`streak.rules.${streak.rule}`)}</p>
        <p className="text-xs opacity-75">
          {t('streak.best', { count: streak.best })}
          {' · '}
          {streak.freezeLeft ? t('streak.freezeLeft') : t('streak.freezeUsed')}
        </p>
      </div>
    </section>
  );
}
