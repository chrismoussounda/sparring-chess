import { useTranslation } from 'react-i18next';
import { button, card, heading, primaryButton } from '../components/ui.js';
import { LichessOffer } from './LichessOffer.js';
import { useAccount } from './useAccount.js';
import { useLichessConnection } from './useLichessConnection.js';

/** On the desktop app: the Lichess account whose token the opening explorer uses. */
export function LichessConnection() {
  const { t } = useTranslation();
  const lichess = useLichessConnection();
  const { account } = useAccount();
  if (!lichess.available) return null;
  return (
    <section className={`${card} p-5`} aria-labelledby="lichess-connection">
      <h2 id="lichess-connection" className={`${heading} text-lg`}>
        {t('account.lichessConnection.title')}
      </h2>
      {lichess.username ? (
        <>
          <p className="text-sm">
            {t('account.lichessConnection.connected', { name: lichess.username })}
          </p>
          {!account?.lichess && <LichessOffer lichess={lichess.username} />}
          <button
            type="button"
            className={`${button} self-start`}
            onClick={lichess.disconnect}
            disabled={lichess.busy}
          >
            {t('account.lichessConnection.disconnect')}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">{t('account.lichessConnection.why')}</p>
          {lichess.waiting && (
            <p className="text-sm" role="status">
              {t('account.lichessConnection.waiting')}{' '}
              {lichess.signIn && (
                <a
                  href={lichess.signIn}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline"
                >
                  {t('account.lichessConnection.open')}
                </a>
              )}
            </p>
          )}
          <button
            type="button"
            className={`${primaryButton} self-start`}
            onClick={lichess.connect}
            disabled={lichess.busy}
          >
            {t('account.lichessConnection.connect')}
          </button>
        </>
      )}
      {lichess.failed && (
        <p className="text-sm text-danger" role="alert">
          {t('account.lichessConnection.failed')}
        </p>
      )}
    </section>
  );
}
