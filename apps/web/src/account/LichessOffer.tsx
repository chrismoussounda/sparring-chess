import { useTranslation } from 'react-i18next';
import { button } from '../components/ui.js';
import { lichessLinkError } from './account.js';
import { useLichessLink } from './useLichessLink.js';

/** Signing in to Lichess proves the username: offers its games to the player on this device. */
export function LichessOffer({ lichess }: { lichess: string | null }) {
  const { t } = useTranslation();
  const link = useLichessLink(lichess);
  if (link.done) {
    return (
      <p className="text-sm text-muted" role="status">
        {t(link.done, { source: t('sources.lichess') })}
      </p>
    );
  }
  if (!link.player) return null;
  const error = link.error && lichessLinkError(link.error);
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-soft p-3 text-sm text-soft-ink">
      <p>{t('account.lichessOffer', { lichess, username: link.player })}</p>
      {error && (
        <p className="text-danger" role="alert">
          {t(error.key, {
            source: t('sources.lichess'),
            other: t('sources.chesscom'),
            handle: error.handle,
          })}
        </p>
      )}
      <button
        type="button"
        className={`${button} self-start`}
        disabled={link.busy}
        onClick={link.start}
      >
        {t('account.lichessUse')}
      </button>
    </div>
  );
}
