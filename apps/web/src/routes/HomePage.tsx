import { SUPPORTED_LANGUAGES, type RepertoireDue } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useAccount } from '../account/useAccount.js';
import { fetchHealth } from '../api.js';
import { PageHeader } from '../components/PageHeader.js';
import { UsernameForm } from '../components/UsernameForm.js';
import { changeLanguage } from '../i18n/index.js';
import { button, card, primaryButton } from '../components/ui.js';
import { DrillLinks } from '../openings/DrillLinks.js';
import { useDue } from '../openings/useDue.js';
import { setDevice, useDevice } from '../players/device.js';
import { TrendCard } from '../progress/TrendCard.js';
import { GoalsCard } from '../training/GoalsCard.js';
import { PlanCard } from '../training/PlanCard.js';
import { StreakCard } from '../training/StreakCard.js';
import { forgetPlan, usePlan } from '../training/usePlan.js';
import { useConfirm } from '../components/controls/useConfirm.js';

type ServerState = 'checking' | 'ok' | 'degraded' | 'offline';

const dotColor: Record<ServerState, string> = {
  checking: 'bg-stone-400',
  ok: 'bg-emerald-500',
  degraded: 'bg-amber-500',
  offline: 'bg-red-500',
};

function useServerState(): ServerState {
  const [state, setState] = useState<ServerState>('checking');
  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((health) => setState(health.status))
      .catch(() => {
        if (!controller.signal.aborted) setState('offline');
      });
    return () => controller.abort();
  }, []);
  return state;
}

export function HomePage() {
  const device = useDevice();
  useAccount();
  return device ? <Dashboard username={device.username} /> : <Landing />;
}

function Landing() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md md:max-w-none md:px-8 flex-col items-center gap-6 px-4 py-16">
      <h1 className="text-4xl font-bold tracking-tight">Sparring</h1>
      <p className="text-center text-lg text-stone-600 dark:text-stone-400">{t('tagline')}</p>
      <UsernameForm />
      <Link
        to="/play"
        className="rounded-lg bg-stone-900 px-6 py-3 font-semibold text-stone-50 hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
      >
        {t('home.play')}
      </Link>
      <Link to="/board" className="text-sm underline underline-offset-4">
        {t('home.board')}
      </Link>
      <Link to="/account" className="text-sm underline underline-offset-4">
        {t('home.signIn')}
      </Link>
      <Features />
      <HomeFooter />
    </main>
  );
}

const SOURCE_URL = 'https://github.com/chrismoussounda/sparring-chess';
const FEATURES = ['plan', 'coach', 'train', 'play'] as const;

function Features() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="features" className="mt-6 flex w-full flex-col gap-3">
      <h2 id="features" className="text-center text-lg font-semibold">
        {t('home.features.title')}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {FEATURES.map((feature) => (
          <li key={feature} className={card}>
            <h3 className="font-semibold">{t(`home.features.${feature}.title`)}</h3>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              {t(`home.features.${feature}.body`)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Dashboard({ username }: { username: string }) {
  const { t } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const { account } = useAccount();
  const { plan, failed } = usePlan(true);
  const due = useDue();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md md:max-w-none md:px-8 flex-col gap-5 px-4 py-4">
      <PageHeader title={t('home.signedAs', { username })} />
      {plan ? (
        <>
          <StreakCard streak={plan.streak} />
          <PlanCard plan={plan} due={due} />
        </>
      ) : failed ? (
        <p className="text-sm text-red-600">{t('plan.failed')}</p>
      ) : (
        <p className="text-sm text-stone-500">{t('plan.loading')}</p>
      )}
      <GoalsCard />
      <TrendCard username={username} />
      <nav className="grid grid-cols-2 gap-2">
        <Link to="/u/$username" params={{ username }} className={`${button} text-center`}>
          {t('home.myGames')}
        </Link>
        <Link to="/openings" search={{ color: 'white' }} className={`${button} text-center`}>
          {t('home.openings')}
        </Link>
        <Link to="/puzzles" className={`${button} text-center`}>
          {t('home.puzzles')}
        </Link>
        <Link to="/endgames" className={`${button} text-center`}>
          {t('home.endgames')}
        </Link>
        <Link to="/board" className={`${button} text-center`}>
          {t('home.board')}
        </Link>
      </nav>
      <HomeDrills due={due} />
      {account !== undefined && (
        <Link to="/account" className={`${button} text-center`}>
          {account ? t('home.account') : t('home.saveData')}
        </Link>
      )}
      <Link to="/play" className={`${primaryButton} text-center`}>
        {t('home.play')}
      </Link>
      <button
        type="button"
        className="self-center text-xs text-stone-500 underline underline-offset-4"
        onClick={() =>
          void confirm({
            title: t('home.forgetConfirm', { username }),
            confirmLabel: t('home.forget'),
          }).then((ok) => {
            if (!ok) return;
            forgetPlan();
            setDevice(null);
          })
        }
      >
        {t('home.forget')}
      </button>
      <HomeFooter />
      {dialog}
    </main>
  );
}

function HomeFooter() {
  const { t, i18n } = useTranslation();
  const server = useServerState();
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-2" role="group" aria-label={t('language')}>
        {SUPPORTED_LANGUAGES.map((lng) => (
          <button
            key={lng}
            type="button"
            onClick={() => void changeLanguage(lng)}
            aria-pressed={i18n.language === lng}
            className="rounded-md border border-stone-300 px-3 py-1 text-sm uppercase aria-pressed:bg-stone-900 aria-pressed:text-stone-50 dark:border-stone-700 dark:aria-pressed:bg-stone-100 dark:aria-pressed:text-stone-900"
          >
            {lng}
          </button>
        ))}
      </div>
      <p className="flex items-center gap-2 text-sm text-stone-500" aria-live="polite">
        <span className={`size-2 rounded-full ${dotColor[server]}`} aria-hidden="true" />
        {t('server.status', { status: t(`server.${server}`) })}
      </p>
      <p className="flex gap-4 text-sm text-stone-500">
        <Link to="/privacy" className="underline underline-offset-4">
          {t('privacy.link')}
        </Link>
        <a
          href={SOURCE_URL}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4"
        >
          {t('home.features.source')}
        </a>
      </p>
    </div>
  );
}

function HomeDrills({ due }: { due: RepertoireDue | null }) {
  const { t } = useTranslation();
  if (!due) return null;
  return (['white', 'black'] as const)
    .filter((color) => due[color].total > 0)
    .map((color) => (
      <div key={color} className="flex w-full flex-col gap-1">
        <p className="text-xs text-stone-500">{t(`repertoire.colors.${color}`)}</p>
        <DrillLinks color={color} counts={due[color]} />
      </div>
    ));
}
