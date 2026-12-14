import type { AccountView, CoachKeyInput, SavedCoachKey } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, card, dangerButton, field, heading, primaryButton } from '../components/ui.js';
import { fetchPlayer, linkPlayer } from '../players/api.js';
import { setDevice, useDevice } from '../players/device.js';
import { forgetPlan } from '../training/usePlan.js';
import {
  canSetPassword,
  coachKeyError,
  errorKey,
  lichessLinkError,
  linkedProviders,
} from './account.js';
import { deleteAccount, removeCoachKey, resendVerification, saveCoachKey, signOut } from './api.js';
import { AccountPlayers } from './AccountPlayers.js';
import { ClaimDevicePlayer } from './ClaimDevicePlayer.js';
import { ClaimChesscom } from './ClaimChesscom.js';
import { EmailChange } from './EmailChange.js';
import { PasswordChange } from './PasswordChange.js';
import { ProviderLinks } from './ProviderLinks.js';
import { ACCOUNT_KEY, useAccount } from './useAccount.js';
import { useConfirm } from './useConfirm.js';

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
              providers={linkedProviders(account)}
              lead={<p className="text-sm">{t('account.noEmail')}</p>}
            />
          )}
          {canSetPassword(account) && (
            <PasswordChange
              hasPassword={account.hasPassword}
              providers={linkedProviders(account)}
            />
          )}
          <ProviderLinks signedIn account={account} />
        </section>
        {account.coachKey.available && <CoachKey saved={account.coachKey.saved} />}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <section className={`${card} p-5`} aria-labelledby="account-players">
          <h2 id="account-players" className={`${heading} text-lg`}>
            {t('account.players')}
          </h2>
          <AccountPlayers players={account.players} />
          <ClaimDevicePlayer owned={account.players} />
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
        providers={linkedProviders(account)}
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
    mutationFn: () => linkPlayer(username!, 'lichess', lichess!),
    onSuccess: async ({ player: into, merged }) => {
      if (!merged) return queryClient.setQueryData(['player', username], into);
      setDevice({ username: into.handle, token: device!.token }, { merged: true });
      await queryClient.invalidateQueries();
    },
  });
  if (!lichess || !username || !player.data || player.data.lichessUsername) return null;
  const error = save.error && lichessLinkError(save.error);
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-soft p-3 text-sm text-soft-ink">
      <p>{t('account.lichessOffer', { lichess, username })}</p>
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
        disabled={save.isPending}
        onClick={() => save.mutate()}
      >
        {t('account.lichessUse')}
      </button>
    </div>
  );
}

const EMPTY_COACH_KEY: CoachKeyInput = { baseUrl: '', key: '', modelFast: '', modelDeep: '' };

function CoachKey({ saved }: { saved: SavedCoachKey | null }) {
  const { t } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const id = useId();
  const queryClient = useQueryClient();
  const [input, setInput] = useState<CoachKeyInput>(EMPTY_COACH_KEY);
  const update = (coachKey: AccountView['coachKey']) =>
    queryClient.setQueryData<AccountView | null>(ACCOUNT_KEY, (account) =>
      account ? { ...account, coachKey } : account,
    );
  const save = useMutation({
    mutationFn: () => saveCoachKey(input),
    onSuccess: (view) => {
      setInput(EMPTY_COACH_KEY);
      update(view);
    },
  });
  const remove = useMutation({
    mutationFn: removeCoachKey,
    onSuccess: () => update({ available: true, saved: null }),
  });
  const error = save.error ? coachKeyError(save.error) : remove.error && errorKey(remove.error, {});
  const describedBy = error ? `${id}-error` : undefined;
  const fieldFor = (name: keyof CoachKeyInput, label: string, help?: string) => (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-semibold" htmlFor={`${id}-${name}`}>
        {label}
      </label>
      {help && (
        <p id={`${id}-${name}-help`} className="text-xs text-muted break-words">
          {help}
        </p>
      )}
      <input
        id={`${id}-${name}`}
        type={name === 'key' ? 'password' : name === 'baseUrl' ? 'url' : 'text'}
        required={name !== 'modelDeep'}
        value={input[name] ?? ''}
        onChange={(event) => setInput({ ...input, [name]: event.target.value })}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-describedby={
          [help && `${id}-${name}-help`, describedBy].filter(Boolean).join(' ') || undefined
        }
        className={`${field} w-full`}
      />
    </div>
  );

  return (
    <section className={`${card} p-5`} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={`${heading} text-lg`}>
        {t('account.coachKey.title')}
      </h2>
      <p className="text-sm text-muted">{t('account.coachKey.help')}</p>
      {saved ? (
        <>
          <div className="text-sm break-words" role="status">
            <p>
              {t('account.coachKey.saved', {
                hint: saved.hint,
                host: new URL(saved.baseUrl).host,
                model: saved.modelFast,
              })}
            </p>
            {saved.modelDeep && (
              <p>{t('account.coachKey.savedDeep', { model: saved.modelDeep })}</p>
            )}
          </div>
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
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          {fieldFor('baseUrl', t('account.coachKey.baseUrl'), t('account.coachKey.baseUrlHelp'))}
          {fieldFor('key', t('account.coachKey.label'))}
          {fieldFor('modelFast', t('account.coachKey.modelFast'))}
          {fieldFor(
            'modelDeep',
            t('account.coachKey.modelDeep'),
            t('account.coachKey.modelDeepHelp'),
          )}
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
