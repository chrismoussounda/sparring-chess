import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { ExplorerFailure } from './explorerFailure.js';

/** Why the explorer gave nothing; `failed` is the caller's own wording. */
export function ExplorerError({ reason, failed }: { reason: ExplorerFailure; failed: string }) {
  const { t } = useTranslation();
  return (
    <p className="text-sm text-muted">
      {reason === 'notConnected' ? (
        <>
          {t('repertoire.explorer.notConnected')}{' '}
          <Link to="/account" className="font-medium text-ink underline">
            {t('repertoire.explorer.allow')}
          </Link>
        </>
      ) : reason === 'busy' ? (
        t('repertoire.explorer.busy')
      ) : (
        failed
      )}
    </p>
  );
}
