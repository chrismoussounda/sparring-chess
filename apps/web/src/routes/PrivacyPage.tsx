import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../account/account.js';
import { useLichessConnection } from '../account/useLichessConnection.js';
import { PageHeader } from '../components/PageHeader.js';
import { card, dangerButton, heading } from '../components/ui.js';
import { deletePlayerData } from '../players/deletePlayerData.js';
import { setDevice, useDevice } from '../players/device.js';
import { forgetPlan } from '../training/usePlan.js';
import { useConfirm } from '../account/useConfirm.js';

const ISSUES_URL = 'https://github.com/chrismoussounda/sparring-chess/issues';
const SECTIONS = ['stored', 'browser', 'others'] as const;

export function PrivacyPage() {
  const { t } = useTranslation();
  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('privacy.title')} shortTitle={t('account.title')} />
      <h1 className={`${heading} text-2xl md:sr-only`}>{t('privacy.title')}</h1>
      <p className="text-muted lg:text-lg">{t('privacy.intro')}</p>
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        {SECTIONS.map((section) => (
          <section key={section} className={card} aria-labelledby={`privacy-${section}`}>
            <h2 id={`privacy-${section}`} className={heading}>
              {t(`privacy.${section}.title`)}
            </h2>
            <p className="text-sm">{t(`privacy.${section}.body`)}</p>
          </section>
        ))}
        <DeleteData />
      </div>
      <p className="text-sm text-muted">
        {t('privacy.questions')}{' '}
        <a href={ISSUES_URL} target="_blank" rel="noreferrer" className="underline">
          {t('privacy.issues')}
        </a>
      </p>
    </main>
  );
}

function DeleteData() {
  const { t } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const device = useDevice();
  const lichess = useLichessConnection();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: (username: string) => deletePlayerData(queryClient, username),
    onSuccess: () => {
      forgetPlan();
      setDevice(null);
      queryClient.clear();
      void navigate({ to: '/' });
    },
  });
  const username = device?.username;

  return (
    <section className={card} aria-labelledby="privacy-delete">
      <h2 id="privacy-delete" className={heading}>
        {t('privacy.delete.title')}
      </h2>
      {username ? (
        <>
          <p className="text-sm">
            {t('privacy.delete.body')}
            {lichess.username && ` ${t('privacy.delete.lichess', { name: lichess.username })}`}
          </p>
          {remove.error && (
            <p className="text-sm text-danger" role="alert">
              {t(errorKey(remove.error, { 403: 'notYours' }))}
            </p>
          )}
          <button
            type="button"
            className={`${dangerButton} self-start`}
            disabled={remove.isPending}
            onClick={() =>
              void confirm({
                title: t('privacy.delete.confirm', { username }),
                confirmLabel: t('privacy.delete.button', { username }),
                danger: true,
              }).then((ok) => ok && remove.mutate(username))
            }
          >
            {t('privacy.delete.button', { username })}
          </button>
        </>
      ) : (
        <p className="text-sm">{t('privacy.delete.none')}</p>
      )}
      <p className="text-sm text-muted">
        {t('privacy.delete.account')}{' '}
        <Link to="/account" className="underline underline-offset-4">
          {t('privacy.delete.accountLink')}
        </Link>
      </p>
      {dialog}
    </section>
  );
}
