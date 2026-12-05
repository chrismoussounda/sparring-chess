import type { AccountView } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { button } from '../components/ui.js';
import { canLinkProviders, PROVIDER_NAMES } from './account.js';
import { fetchProviders, providerStartUrl, type Provider } from './api.js';

/** Signed out they sign in; signed in they link the provider to the account. */
export function ProviderLinks({ signedIn, account }: { signedIn: boolean; account?: AccountView }) {
  const { t, i18n } = useTranslation();
  const providers = useQuery({
    queryKey: ['accountProviders'],
    queryFn: fetchProviders,
    staleTime: Infinity,
  });
  if (!providers.data?.length) return null;
  const linked = (provider: Provider) =>
    provider === 'google' ? !!account?.google : !!account?.lichess;
  const waiting =
    signedIn && account && !canLinkProviders(account)
      ? providers.data.filter((provider) => !linked(provider))
      : [];
  const names = new Intl.ListFormat(i18n.language, { type: 'disjunction' }).format(
    waiting.map((provider) => PROVIDER_NAMES[provider]),
  );

  return (
    <div className="flex flex-col gap-2">
      {!signedIn && (
        <p className="text-center text-xs text-stone-500" aria-hidden>
          {t('account.or')}
        </p>
      )}
      {waiting.length > 0 && (
        <p className="text-sm text-stone-500">
          {t('account.linkAfterVerify', { providers: names })}
        </p>
      )}
      {providers.data.map((provider) =>
        waiting.includes(provider) ? null : signedIn && linked(provider) ? (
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
