import { VISION_GAMES } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../components/PageHeader.js';
import { button, card, heading, primaryButton } from '../../components/ui.js';
import { visionTitle } from '../../vision/messages.js';
import { useVision } from '../../vision/useVision.js';

export function VisionPage() {
  const { t } = useTranslation();
  const { handle, view, failed } = useVision();
  const best = (game: string) => view?.games.find((g) => g.game === game)?.best ?? null;

  return (
    <main className="flex flex-col gap-5 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('vision.title')} />
      <h1 className="sr-only">{t('vision.title')}</h1>
      <p className="max-w-prose text-sm text-muted">{t('vision.intro')}</p>
      {!handle ? (
        <section className={card}>
          <p className="text-sm text-muted">{t('vision.noPlayer')}</p>
          <Link to="/" className={`${primaryButton} self-start`}>
            {t('learn.home')}
          </Link>
        </section>
      ) : (
        <>
          {failed && (
            <p role="alert" className="text-sm text-danger">
              {t('vision.loadFailed')}
            </p>
          )}
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {VISION_GAMES.map(({ id, seconds }) => {
              const score = best(id);
              return (
                <li key={id}>
                  <Link
                    to="/learn/vision/$game"
                    params={{ game: id }}
                    className={`${card} h-full gap-2 hover:bg-soft`}
                  >
                    <h2 className={heading}>{visionTitle(t, id)}</h2>
                    <p className="text-xs text-muted">{t(`vision.games.${id}.text`)}</p>
                    <p className="mt-auto flex flex-wrap gap-x-3 text-xs font-semibold">
                      <span>{t('vision.seconds', { seconds })}</span>
                      <span className={score === null ? 'text-muted' : 'text-accent'}>
                        {!view
                          ? !failed && t('vision.loading')
                          : score === null
                            ? t('vision.notPlayed')
                            : t('vision.best', { score })}
                      </span>
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Link to="/learn" className={`${button} self-start`}>
        {t('learn.back')}
      </Link>
    </main>
  );
}
