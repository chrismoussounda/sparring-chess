import { formatTimeControl } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { card, eyebrow, heading, primaryButton } from '../components/ui.js';
import { timeControlOf, type NewGameSettings } from './settings.js';

/** The plan's game, ready to start in one tap; the full setup stays below for changes. */
export function PlanGameCard({
  settings,
  revenge,
  busy,
  onPlay,
}: {
  settings: NewGameSettings;
  revenge: boolean;
  busy: boolean;
  onPlay: () => void;
}) {
  const { t } = useTranslation();
  const opponent =
    settings.adaptive && settings.personality !== 'full'
      ? t('play.planGame.adaptive')
      : t(`engine.names.${settings.personality}`, { rating: settings.rating });
  return (
    <section aria-labelledby="plan-game" className={`${card} gap-3 p-5`}>
      <div className="flex flex-col gap-1">
        <span className={eyebrow}>{t('plan.title')}</span>
        <h2 id="plan-game" className={`${heading} text-xl`}>
          {t('play.planGame.title')}
        </h2>
        <p className="text-sm text-muted">{t(`plan.why.${revenge ? 'revenge' : 'game'}`)}</p>
        <p className="text-sm font-medium">
          {opponent} · {formatTimeControl(timeControlOf(settings))}
        </p>
      </div>
      <button type="button" className={primaryButton} disabled={busy} onClick={onPlay}>
        {t('play.planGame.playNow')}
      </button>
      <p className="text-xs text-muted">{t('play.planGame.or')}</p>
    </section>
  );
}
