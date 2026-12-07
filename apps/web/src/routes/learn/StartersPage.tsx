import { REPERTOIRE_COLORS } from '@sparring/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../components/PageHeader.js';
import { button, card, heading, primaryButton } from '../../components/ui.js';
import { beginnerStarters, useStarters } from '../../openings/useStarters.js';
import { useDevice } from '../../players/device.js';

export function StartersPage() {
  const { t } = useTranslation();
  const device = useDevice();
  const navigate = useNavigate();
  const { due, loaded, load, busy, failed } = useStarters();

  return (
    <main className="flex flex-col gap-5 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('starters.title')} />
      <h1 className="sr-only">{t('starters.title')}</h1>
      <p className="max-w-prose text-sm text-muted">{t('starters.intro')}</p>
      {!device ? (
        <section className={`${card} max-w-xl`}>
          <p className="text-sm text-muted">{t('learn.noPlayer')}</p>
          <Link to="/" className={`${primaryButton} self-start`}>
            {t('learn.home')}
          </Link>
        </section>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {REPERTOIRE_COLORS.map((color) => (
            <section key={color} className={card} aria-labelledby={`starters-${color}`}>
              <h2 id={`starters-${color}`} className={`${heading} text-lg`}>
                {t(`repertoire.colors.${color}`)}
              </h2>
              <ul className="flex flex-col gap-3">
                {beginnerStarters(color).map((starter) => (
                  <li key={starter.id} className="flex flex-col gap-1">
                    <span className="text-sm font-semibold">
                      {t(`openings.${starter.id}`)}
                      <span className="font-normal text-muted">
                        {' · '}
                        {t(`repertoire.starters.against.${starter.against}`)}
                      </span>
                    </span>
                    <p className="text-sm">{t(`starters.ideas.${starter.id}`)}</p>
                  </li>
                ))}
              </ul>
              {loaded(color) && due && (
                <button
                  type="button"
                  className={`${button} self-start`}
                  onClick={() =>
                    void navigate({
                      to: '/openings/drill',
                      search: {
                        color,
                        mode: due[color].due === 0 && due[color].new > 0 ? 'learn' : 'review',
                      },
                    })
                  }
                >
                  {t(`starters.drill.${color}`)}
                </button>
              )}
            </section>
          ))}
        </div>
      )}
      {device && due && !(loaded('white') && loaded('black')) && (
        <button
          type="button"
          className={`${primaryButton} self-start`}
          disabled={busy}
          onClick={() => void load()}
        >
          {busy ? t('starters.loading') : t('starters.load')}
        </button>
      )}
      {failed && (
        <p role="alert" className="text-sm text-danger">
          {t('starters.failed')}
        </p>
      )}
    </main>
  );
}
