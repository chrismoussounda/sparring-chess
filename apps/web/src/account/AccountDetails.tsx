import type { AccountView } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, card, dangerButton, field, heading, primaryButton } from '../components/ui.js';
import { fetchPlayer } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { forgetPlan } from '../training/usePlan.js';
import { canSetPassword, COACH_KEY_ERRORS, errorKey } from './account.js';
import {
  deleteAccount,
  removeCoachKey,
  resendVerification,
  saveCoachKey,
  setLichessUsername,
  signOut,
} from './api.js';
import { ClaimChesscom } from './ClaimChesscom.js';
import { EmailChange } from './EmailChange.js';
import { PasswordChange } from './PasswordChange.js';
import { ProviderLinks } from './ProviderLinks.js';
import { ACCOUNT_KEY, useAccount } from './useAccount.js';
import { useConfirm } from '../components/controls/useConfirm.js';

export function AccountDetails({ account }: { account: AccountView }) {
  const { t } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const { signedOut } = useAccount();
  const leave = useMutation({
    mutationFn: (remove: boolean) => (remove ? deleteAccount() : signOut()),
    onSuccess: (_, remove) => {
      forgetPlan();
      signedOut(remove);
    },
  });

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] lg:items-start lg:gap-6">
      <div className="flex min-w-0 flex-col gap-4">
        <section className={`${card} p-5`} aria-labelledby="account-email">
          <h2 id="account-email" className={`${heading} text-lg`}>
            {t('account.signInMethods')}
          </h2>
          {account.email ? (
            <EmailLine account={account} />
          ) : (
            <EmailChange
              hasEmail={false}
              hasPassword={account.hasPassword}
              lead={<p className="text-sm">{t('account.noEmail')}</p>}
            />
          )}
          {canSetPassword(account) && <PasswordChange hasPassword={account.hasPassword} />}
          <ProviderLinks signedIn account={account} />
        </section>
        {account.coachKey.available && <CoachKey hint={account.coachKey.hint} />}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <section className={`${card} p-5`} aria-labelledby="account-players">
          <h2 id="account-players" className={`${heading} text-lg`}>
            {t('account.players')}
          </h2>
          {account.players.length ? (
            <ul className="flex flex-col">
              {account.players.map((username) => (
                <li key={username} className="border-t border-line first:border-t-0">
                  <Link
                    to="/u/$username"
                    params={{ username }}
                    className="flex items-center gap-3 rounded-lg py-2 font-semibold hover:text-accent"
                  >
                    <span className="min-w-0 flex-1 truncate">{username}</span>
                    <span aria-hidden="true" className="text-muted">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t('account.noPlayers')}</p>
          )}
          <LichessOffer lichess={account.lichess} players={account.players} />
          <ClaimChesscom owned={account.players} />
        </section>

        {leave.error && (
          <p className="text-sm text-danger" role="alert">
            {t(errorKey(leave.error, {}))}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className={button}
            disabled={leave.isPending}
            onClick={() => leave.mutate(false)}
          >
            {t('account.signOut')}
          </button>
          <button
            type="button"
            className={dangerButton}
            disabled={leave.isPending}
            onClick={() =>
              void confirm({
                title: t('account.deleteConfirm'),
                confirmLabel: t('account.delete'),
                danger: true,
              }).then((ok) => ok && leave.mutate(true))
            }
          >
            {t('account.delete')}
          </button>
        </div>
      </div>
      {dialog}
    </div>
  );
}

function EmailLine({ account }: { account: AccountView }) {
  const { t, i18n } = useTranslation();
  const resend = useMutation({ mutationFn: () => resendVerification(i18n.language) });
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="font-medium break-all">{account.email}</p>
      <EmailChange
        hasEmail
        hasPassword={account.hasPassword}
        lead={
          <span
            className={
              account.emailVerified
                ? 'rounded-full bg-soft px-2 py-0.5 text-xs font-semibold text-soft-ink'
                : 'rounded-full bg-warn px-2 py-0.5 text-xs font-semibold text-warn-ink'
            }
          >
            {t(account.emailVerified ? 'account.verified' : 'account.notVerified')}
          </span>
        }
      />
      {!account.emailVerified &&
        (resend.isSuccess ? (
          <p role="status">{t('account.resent')}</p>
        ) : (
          <button
            type="button"
            className="self-start text-muted underline underline-offset-4 hover:text-ink"
            disabled={resend.isPending}
            onClick={() => resend.mutate()}
          >
            {t('account.resend')}
          </button>
        ))}
    </div>
  );
}

/** Lichess sign-in proves the Lichess username: offer it to the player on this device. */
function LichessOffer({ lichess, players }: { lichess: string | null; players: string[] }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const device = useDevice();
  const username = device && players.includes(device.username) ? device.username : null;
  const player = useQuery({
    queryKey: ['player', username],
    queryFn: () => fetchPlayer(username!),
    enabled: !!lichess && !!username,
  });
  const save = useMutation({
    mutationFn: () => setLichessUsername(username!, lichess!),
    onSuccess: (view) => queryClient.setQueryData(['player', username], view),
  });
  if (!lichess || !username || !player.data || player.data.lichessUsername) return null;
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-soft p-3 text-sm text-soft-ink">
      <p>{t('account.lichessOffer', { lichess, username })}</p>
      {save.error && (
        <p className="text-danger" role="alert">
          {t(errorKey(save.error, {}))}
        </p>
      )}
      <button
        type="button"
        className={`${button} self-start`}
        disabled={save.isPending}
        onClick={() => save.mutate()}
      >
        {t('account.lichessUse')}
      </button>
    </div>
  );
}

function CoachKey({ hint }: { hint: string | null }) {
  const { t } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const id = useId();
  const queryClient = useQueryClient();
  const [key, setKey] = useState('');
  const update = (coachKey: AccountView['coachKey']) =>
    queryClient.setQueryData<AccountView | null>(ACCOUNT_KEY, (account) =>
      account ? { ...account, coachKey } : account,
    );
  const save = useMutation({
    mutationFn: () => saveCoachKey(key),
    onSuccess: (view) => {
      setKey('');
      update(view);
    },
  });
  const remove = useMutation({
    mutationFn: removeCoachKey,
    onSuccess: () => update({ available: true, hint: null }),
  });
  const error = save.error
    ? errorKey(save.error, COACH_KEY_ERRORS)
    : remove.error && errorKey(remove.error, {});

  return (
    <section className={`${card} p-5`} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={`${heading} text-lg`}>
        {t('account.coachKey.title')}
      </h2>
      <p className="text-sm text-muted">{t('account.coachKey.help')}</p>
      {hint ? (
        <>
          <p className="text-sm" role="status">
            {t('account.coachKey.saved', { hint })}
          </p>
          <button
            type="button"
            className={`${button} self-start`}
            disabled={remove.isPending}
            onClick={() =>
              void confirm({
                title: t('account.coachKey.removeConfirm'),
                confirmLabel: t('account.coachKey.remove'),
                danger: true,
              }).then((ok) => ok && remove.mutate())
            }
          >
            {t('account.coachKey.remove')}
          </button>
        </>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <label className="text-sm font-semibold" htmlFor={`${id}-key`}>
            {t('account.coachKey.label')}
          </label>
          <input
            id={`${id}-key`}
            type="password"
            required
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder="sk-ant-…"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={error ? `${id}-error` : undefined}
            className={`${field} w-full`}
          />
          <a
            href="https://console.anthropic.com/settings/keys"
            target="_blank"
            rel="noreferrer"
            className="self-start text-sm text-muted underline underline-offset-4 hover:text-ink"
          >
            {t('account.coachKey.get')}
          </a>
          <button type="submit" className={`${primaryButton} self-start`} disabled={save.isPending}>
            {t(save.isPending ? 'account.coachKey.saving' : 'account.coachKey.save')}
          </button>
        </form>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-danger" role="alert">
          {t(error)}
        </p>
      )}
      {dialog}
    </section>
  );
}
