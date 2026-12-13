import { REPERTOIRE_COLORS, STARTER_DEPTHS, type StarterDepth } from '@sparring/shared';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { NeedsPlayer } from '../../components/EmptyState.js';
import { PageHeader } from '../../components/PageHeader.js';
import { button, card, heading, primaryButton } from '../../components/ui.js';
import { beginnerStarters, useStarters, type StarterResult } from '../../openings/useStarters.js';
import { useSan } from '../../i18n/useSan.js';
import { useDevice } from '../../players/device.js';

function StarterAdd({
  next,
  conflict,
  busy,
  disabled,
  result,
  onAdd,
}: {
  next: StarterDepth | null | undefined;
  conflict: { starter: string; repertoire: string } | null;
  busy: boolean;
  disabled: boolean;
  result: StarterResult | undefined;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  const san = useSan();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {next === null ? (
        <span className="text-sm text-muted">{t('starters.complete')}</span>
      ) : conflict ? (
        <span className="text-sm text-muted">
          {t('starters.conflict', {
            repertoire: san(conflict.repertoire),
            starter: san(conflict.starter),
          })}
        </span>
      ) : (
        next !== undefined && (
          <button
            type="button"
            className={`${primaryButton} py-1 text-sm`}
            disabled={disabled}
            onClick={onAdd}
          >
            {busy
              ? t('starters.adding')
              : t(next === STARTER_DEPTHS[0] ? 'starters.add' : 'starters.addMore')}
          </button>
        )
      )}
      <p className={`text-sm ${result === 'failed' ? 'text-danger' : ''}`} aria-live="polite">
        {result === 'failed'
          ? t('starters.failed')
          : result &&
            [
              t('repertoire.import.done', { count: result.added }),
              result.conflicts > 0 && t('repertoire.import.conflicts', { count: result.conflicts }),
            ]
              .filter(Boolean)
              .join(' ')}
      </p>
    </div>
  );
}

export function StartersPage() {
  const { t } = useTranslation();
  const device = useDevice();
  const navigate = useNavigate();
  const { due, loaded, next, conflict, add, busy, results } = useStarters();

  return (
    <main className="flex grow flex-col gap-5 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('starters.title')} />
      <h1 className="sr-only">{t('starters.title')}</h1>
      <p className="max-w-prose text-sm text-muted">{t('starters.intro')}</p>
      {!device ? (
        <NeedsPlayer text={t('needsPlayer.learn')} />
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
                    <StarterAdd
                      next={next(starter)}
                      conflict={conflict(starter)}
                      busy={busy === starter.id}
                      disabled={busy !== null}
                      result={results[starter.id]}
                      onAdd={() => void add(starter)}
                    />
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
    </main>
  );
}
