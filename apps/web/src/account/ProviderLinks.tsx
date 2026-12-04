import type { AccountView } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { button } from '../components/ui.js';
import { PROVIDER_NAMES } from './account.js';
import { fetchProviders, providerStartUrl, type Provider } from './api.js';

/** Signed out they sign in; signed in they link the provider to the account. */
export function ProviderLinks({ signedIn, account }: { signedIn: boolean; account?: AccountView }) {
  const { t } = useTranslation();
  const providers = useQuery({
    queryKey: ['accountProviders'],
    queryFn: fetchProviders,
    staleTime: Infinity,
  });
  if (!providers.data?.length) return null;
  const linked = (provider: Provider) =>
    provider === 'google' ? !!account?.google : !!account?.lichess;

  return (
    <div className="flex flex-col gap-2">
      {!signedIn && (
        <p className="text-center text-xs text-stone-500" aria-hidden>
          {t('account.or')}
        </p>
      )}
      {providers.data.map((provider) =>
        signedIn && linked(provider) ? (
          <p key={provider} className="text-sm">
            {provider === 'lichess'
              ? t('account.linkedLichess', { username: account?.lichess })
              : t('account.linked', { provider: PROVIDER_NAMES[provider] })}
          </p>
        ) : (
          <a key={provider} href={providerStartUrl(provider)} className={`${button} text-center`}>
            {t(signedIn ? 'account.link' : 'account.continueWith', {
              provider: PROVIDER_NAMES[provider],
            })}
          </a>
        ),
      )}
    </div>
  );
}
