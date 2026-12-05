import type { AccountView } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, card, field } from '../components/ui.js';
import { fetchPlayer } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { forgetPlan } from '../training/usePlan.js';
import { COACH_KEY_ERRORS, errorKey } from './account.js';
import {
  deleteAccount,
  removeCoachKey,
  resendVerification,
  saveCoachKey,
  setLichessUsername,
  signOut,
} from './api.js';
import { ClaimChesscom } from './ClaimChesscom.js';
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
    <div className="flex flex-col gap-4">
      <section className={card} aria-labelledby="account-email">
        <h2 id="account-email" className="font-semibold">
          {t('account.signInMethods')}
        </h2>
        {account.email && <EmailLine account={account} />}
        <ProviderLinks signedIn account={account} />
      </section>

      <section className={card} aria-labelledby="account-players">
        <h2 id="account-players" className="font-semibold">
          {t('account.players')}
        </h2>
        {account.players.length ? (
          <ul className="flex flex-col gap-1">
            {account.players.map((username) => (
              <li key={username}>
                <Link
                  to="/u/$username"
                  params={{ username }}
                  className="underline underline-offset-4"
                >
                  {username}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600 dark:text-stone-400">{t('account.noPlayers')}</p>
        )}
        <LichessOffer lichess={account.lichess} players={account.players} />
        <ClaimChesscom owned={account.players} />
      </section>

      {account.coachKey.available && <CoachKey hint={account.coachKey.hint} />}

      {leave.error && (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {t(errorKey(leave.error, {}))}
        </p>
      )}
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
        className="self-center text-xs text-red-600 underline underline-offset-4 dark:text-red-400"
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
      {dialog}
    </div>
  );
}

function EmailLine({ account }: { account: AccountView }) {
  const { t, i18n } = useTranslation();
  const resend = useMutation({ mutationFn: () => resendVerification(i18n.language) });
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium break-all">{account.email}</span>
        <span
          className={
            account.emailVerified
              ? 'rounded bg-emerald-100 px-1.5 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              : 'rounded bg-amber-100 px-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300'
          }
        >
          {t(account.emailVerified ? 'account.verified' : 'account.notVerified')}
        </span>
      </p>
      {!account.emailVerified &&
        (resend.isSuccess ? (
          <p role="status">{t('account.resent')}</p>
        ) : (
          <button
            type="button"
            className="self-start text-stone-500 underline underline-offset-4"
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
    <div className="flex flex-col gap-2 rounded-md bg-stone-100 p-3 text-sm dark:bg-stone-900">
      <p>{t('account.lichessOffer', { lichess, username })}</p>
      {save.error && (
        <p className="text-red-600 dark:text-red-400" role="alert">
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
    <section className={card} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="font-semibold">
        {t('account.coachKey.title')}
      </h2>
      <p className="text-sm text-stone-600 dark:text-stone-400">{t('account.coachKey.help')}</p>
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
            className={field}
          />
          <a
            href="https://console.anthropic.com/settings/keys"
            target="_blank"
            rel="noreferrer"
            className="self-start text-sm text-stone-500 underline underline-offset-4"
          >
            {t('account.coachKey.get')}
          </a>
          <button type="submit" className={`${button} self-start`} disabled={save.isPending}>
            {t(save.isPending ? 'account.coachKey.saving' : 'account.coachKey.save')}
          </button>
        </form>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-red-600 dark:text-red-400" role="alert">
          {t(error)}
        </p>
      )}
      {dialog}
    </section>
  );
}
