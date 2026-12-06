import { useTranslation } from 'react-i18next';
import { button } from '../components/ui.js';
import { PROVIDER_NAMES } from './account.js';
import { providerStartUrl, type Provider } from './api.js';

/** An account without a password proves itself by signing in again with one of its providers. */
export function SignInAgain({ providers }: { providers: Provider[] }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-2">
      {providers.map((provider) => (
        <a key={provider} href={providerStartUrl(provider)} className={button}>
          {t('account.confirmWith', { provider: PROVIDER_NAMES[provider] })}
        </a>
      ))}
    </div>
  );
}
