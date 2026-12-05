import { chessUsernameSchema, type ChesscomCode } from '@sparring/shared';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, field, primaryButton } from '../components/ui.js';
import { useDevice } from '../players/device.js';
import { CLAIM_ERRORS, CODE_ERRORS, errorKey } from './account.js';
import { requestChesscomCode, verifyChesscom } from './api.js';
import { useAccount } from './useAccount.js';

const SETTINGS_URL = 'https://www.chess.com/settings';

/** Proves a chess.com username by a code the player puts in their profile's Location. */
export function ClaimChesscom({ owned }: { owned: string[] }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const device = useDevice();
  const { refresh } = useAccount();
  const suggested = device && !owned.includes(device.username) ? device.username : '';
  const [username, setUsername] = useState(suggested);
  const [code, setCode] = useState<{ username: string; view: ChesscomCode } | null>(null);
  const [copied, setCopied] = useState(false);
  const [claimed, setClaimed] = useState<string | null>(null);

  const ask = useMutation({
    mutationFn: (name: string) => requestChesscomCode(name),
    onSuccess: (view, name) => {
      setCode({ username: name, view });
      setClaimed(null);
      check.reset();
    },
  });
  const check = useMutation({
    mutationFn: (name: string) => verifyChesscom(name),
    onSuccess: (_, name) => {
      setClaimed(name);
      setCode(null);
      setUsername('');
      void refresh();
    },
  });
  const invalid = username.trim() !== '' && !chessUsernameSchema.safeParse(username.trim()).success;
  const askError = invalid
    ? 'account.errors.invalidUsername'
    : ask.error
      ? errorKey(ask.error, CODE_ERRORS)
      : null;
  const expires = code
    ? new Date(code.view.expiresAt).toLocaleTimeString(i18n.language, { timeStyle: 'short' })
    : '';

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const name = chessUsernameSchema.safeParse(username.trim());
          if (name.success) ask.mutate(name.data);
        }}
      >
        <label className="text-sm font-semibold" htmlFor={`${id}-username`}>
          {t('account.claim.label')}
        </label>
        <div className="flex gap-2">
          <input
            id={`${id}-username`}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="mchris105"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${id}-help`}
            className={`${field} flex-1`}
          />
          <button type="submit" className={button} disabled={ask.isPending || invalid}>
            {t('account.claim.ask')}
          </button>
        </div>
        <p
          id={`${id}-help`}
          className="text-sm text-stone-500"
          role={askError ? 'alert' : undefined}
        >
          {askError ? (
            <span className="text-red-600 dark:text-red-400">{t(askError)}</span>
          ) : (
            t('account.claim.help')
          )}
        </p>
      </form>
      {claimed && (
        <p className="text-sm text-emerald-700 dark:text-emerald-400" role="status">
          {t('account.claim.done', { username: claimed })}
        </p>
      )}
      {code && (
        <div className="flex flex-col gap-3 rounded-md bg-stone-100 p-3 dark:bg-stone-900">
          <div className="flex items-center gap-2">
            <code className="flex-1 tabular-nums text-lg font-bold" data-testid="chesscom-code">
              {code.view.code}
            </code>
            <button
              type="button"
              className={button}
              onClick={() =>
                void navigator.clipboard?.writeText(code.view.code).then(() => setCopied(true))
              }
            >
              {copied ? t('account.claim.copied') : t('account.claim.copy')}
            </button>
          </div>
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
            <li>
              <a
                href={SETTINGS_URL}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                {t('account.claim.step1', { username: code.username })}
              </a>
            </li>
            <li>{t('account.claim.step2')}</li>
            <li>{t('account.claim.step3')}</li>
          </ol>
          <p className="text-xs text-stone-500">{t('account.claim.expires', { time: expires })}</p>
          {check.error && (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {t(errorKey(check.error, CLAIM_ERRORS))}
            </p>
          )}
          <button
            type="button"
            className={primaryButton}
            disabled={check.isPending}
            onClick={() => check.mutate(code.username)}
          >
            {check.isPending ? t('account.claim.checking') : t('account.claim.check')}
          </button>
        </div>
      )}
    </div>
  );
}
