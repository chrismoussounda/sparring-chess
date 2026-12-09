import { chessUsernameSchema } from '@sparring/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, field, primaryButton } from '../components/ui.js';
import { useDevice } from '../players/device.js';
import { CLAIM_ERRORS, CODE_ERRORS, errorKey } from './account.js';
import { forgetCode, saveCode, savedCode } from './chesscomCode.js';
import { requestChesscomCode, verifyChesscom } from './api.js';
import { ApiError } from '../players/api.js';
import { useAccount } from './useAccount.js';

const CHECK_EVERY_MS = 20_000;
const SETTINGS_URL = 'https://www.chess.com/settings';

/** Proves a chess.com username by a code the player puts in their profile's Location. */
export function ClaimChesscom({ owned }: { owned: string[] }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const device = useDevice();
  const { refresh } = useAccount();
  const suggested =
    device &&
    !owned.includes(device.username) &&
    chessUsernameSchema.safeParse(device.username).success
      ? device.username
      : '';
  const [username, setUsername] = useState(suggested);
  const [code, setCode] = useState(savedCode);
  const [copied, setCopied] = useState(false);
  const [claimed, setClaimed] = useState<string | null>(null);

  const done = (name: string) => {
    setClaimed(name);
    setCode(null);
    forgetCode();
    setUsername('');
    void refresh();
  };
  const ask = useMutation({
    mutationFn: (name: string) => requestChesscomCode(name),
    onSuccess: (view, name) => {
      const next = { username: name, view };
      setCode(next);
      saveCode(next);
      setClaimed(null);
      check.reset();
    },
    onError: (error, name) => {
      // It became this account's elsewhere, and this page did not know yet.
      if (error instanceof ApiError && error.status === 409) done(name);
    },
  });
  const check = useMutation({
    mutationFn: (name: string) => verifyChesscom(name),
    onSuccess: (_, name) => done(name),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 410) {
        setCode(null);
        forgetCode();
      }
    },
  });
  // chess.com can take minutes to show the code, so the page keeps asking for the player.
  const waitingFor = code?.username;
  const { mutate: checkNow } = check;
  useEffect(() => {
    if (!waitingFor) return;
    const timer = setInterval(() => checkNow(waitingFor), CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [waitingFor, checkNow]);
  const checkError = check.error ? errorKey(check.error, CLAIM_ERRORS) : null;
  const stillWaiting = ['account.errors.notYet', 'account.errors.chesscomBusy'].includes(
    checkError ?? '',
  );
  const invalid = username.trim() !== '' && !chessUsernameSchema.safeParse(username.trim()).success;
  const askError = invalid
    ? 'account.errors.invalidUsername'
    : ask.error && !claimed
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
            placeholder={t('onboarding.placeholder')}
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
        <p id={`${id}-help`} className="text-sm text-muted" role={askError ? 'alert' : undefined}>
          {askError ? <span className="text-danger">{t(askError)}</span> : t('account.claim.help')}
        </p>
      </form>
      {claimed && (
        <p className="text-sm text-accent" role="status">
          {t('account.claim.done', { username: claimed })}
        </p>
      )}
      {!code && checkError && (
        <p className="text-sm text-danger" role="alert">
          {t(checkError)}
        </p>
      )}
      {code && (
        <div className="flex flex-col gap-3 rounded-xl bg-soft p-3">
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
          <p className="text-xs text-muted">{t('account.claim.expires', { time: expires })}</p>
          {checkError && !stillWaiting ? (
            <p className="text-sm text-danger" role="alert">
              {t(checkError)}
            </p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted" role="status">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 animate-pulse rounded-full bg-accent"
              />
              {t('account.claim.waiting')}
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
