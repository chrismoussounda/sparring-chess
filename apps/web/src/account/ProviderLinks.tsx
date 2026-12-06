import type { AccountView } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../components/controls/useConfirm.js';
import { button } from '../components/ui.js';
import { canLinkProviders, canUnlink, errorKey, isLinked, PROVIDER_NAMES } from './account.js';
import { fetchProviders, providerStartUrl, unlinkProvider, type Provider } from './api.js';
import { ACCOUNT_KEY } from './useAccount.js';

/** Signed out they sign in; signed in they link the provider to the account, or unlink it. */
export function ProviderLinks({ signedIn, account }: { signedIn: boolean; account?: AccountView }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const providers = useQuery({
    queryKey: ['accountProviders'],
    queryFn: fetchProviders,
    staleTime: Infinity,
  });
  const unlink = useMutation({
    mutationFn: unlinkProvider,
    onSuccess: (_, provider) =>
      queryClient.setQueryData<AccountView | null>(
        ACCOUNT_KEY,
        (view) =>
          view && { ...view, ...(provider === 'google' ? { google: false } : { lichess: null }) },
      ),
  });
  const linked = (provider: Provider) => signedIn && !!account && isLinked(account, provider);
  // A provider this server no longer offers can still be unlinked.
  const shown = (['google', 'lichess'] as const).filter(
    (provider) => providers.data?.includes(provider) || linked(provider),
  );
  if (!shown.length) return null;
  const waiting =
    signedIn && account && !canLinkProviders(account)
      ? shown.filter((provider) => !linked(provider))
      : [];
  const names = new Intl.ListFormat(i18n.language, { type: 'disjunction' }).format(
    waiting.map((provider) => PROVIDER_NAMES[provider]),
  );

  return (
    <div className="flex flex-col gap-2">
      {!signedIn && (
        <p className="text-center text-xs text-muted" aria-hidden>
          {t('account.or')}
        </p>
      )}
      {waiting.length > 0 && (
        <p className="text-sm text-muted">{t('account.linkAfterVerify', { providers: names })}</p>
      )}
      {shown.map((provider) =>
        waiting.includes(provider) ? null : account && linked(provider) ? (
          <div key={provider} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm">
                {provider === 'lichess'
                  ? t('account.linkedLichess', { username: account.lichess })
                  : t('account.linked', { provider: PROVIDER_NAMES[provider] })}
              </p>
              {canUnlink(account, provider) && (
                <button
                  type="button"
                  className={`${button} shrink-0`}
                  disabled={unlink.isPending}
                  onClick={() =>
                    void confirm({
                      title: t('account.unlinkConfirm', { provider: PROVIDER_NAMES[provider] }),
                      confirmLabel: t('account.unlink'),
                      danger: true,
                    }).then((ok) => ok && unlink.mutate(provider))
                  }
                >
                  {t('account.unlink')}
                </button>
              )}
            </div>
            {!canUnlink(account, provider) && (
              <p className="text-xs text-muted">{t('account.onlySignIn')}</p>
            )}
          </div>
        ) : providers.data?.includes(provider) ? (
          <a key={provider} href={providerStartUrl(provider)} className={`${button} text-center`}>
            {t(signedIn ? 'account.link' : 'account.continueWith', {
              provider: PROVIDER_NAMES[provider],
            })}
          </a>
        ) : null,
      )}
      {unlink.error && (
        <p className="text-sm text-danger" role="alert">
          {t(errorKey(unlink.error, { 409: 'lastSignIn' }))}
        </p>
      )}
      {dialog}
    </div>
  );
}
