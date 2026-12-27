import {
  APP_VERSION,
  PLAN_DRILL_MAX,
  SUPPORTED_LANGUAGES,
  type RepertoireDue,
} from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from '../components/Logo.js';
import { useAccount } from '../account/useAccount.js';
import { Bone } from '../components/Skeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { LoadError } from '../components/LoadError.js';
import { NewPlayerForm } from '../components/NewPlayerForm.js';
import { UsernameForm } from '../components/UsernameForm.js';
import { changeLanguage } from '../i18n/index.js';
import { button, card, eyebrow, heading, primaryButton, tapArea } from '../components/ui.js';
import { Segmented } from '../components/controls/Segmented.js';
import { DrillLinks } from '../openings/DrillLinks.js';
import { useDue } from '../openings/useDue.js';
import { setDevice, useDevice } from '../players/device.js';
import { useAutoSync } from '../players/useAutoSync.js';
import { usePlayer } from '../players/usePlayer.js';
import { LevelUpCard } from '../players/LevelUpCard.js';
import { WeaknessCard } from '../players/WeaknessCard.js';
import { ReadyCard } from '../progress/ReadyCard.js';
import { TrendCard } from '../progress/TrendCard.js';
import { GoalsCard } from '../training/GoalsCard.js';
import { PlanCard, PlanCardSkeleton } from '../training/PlanCard.js';
import { StreakCard } from '../training/StreakCard.js';
import { forgetPlan, usePlan } from '../training/usePlan.js';
import { useConfirm } from '../account/useConfirm.js';
import { useServerState, type ServerState } from '../hooks/useServerState.js';
import { greetingKey } from '../home/greeting.js';
import { lazyNamed } from '../lazyNamed.js';
import { markSeen } from '../whatsNew/seen.js';

const WhatsNewSheet = lazyNamed(() => import('../whatsNew/WhatsNewSheet.js'), 'WhatsNewSheet');

const dotColor: Record<ServerState, string> = {
  checking: 'bg-muted',
  ok: 'bg-accent',
  degraded: 'bg-warn-ink',
  offline: 'bg-danger',
};

export function HomePage() {
  const device = useDevice();
  useAccount();
  return device ? <Dashboard username={device.username} /> : <Landing />;
}

function Landing() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-8 px-4 py-10 md:grid md:h-[calc(100dvh-var(--news-h,0px))] md:max-w-none md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-12 md:overflow-y-auto md:px-12 md:py-8">
      <div className="flex flex-col gap-6">
        <p className="flex items-center gap-2.5 text-2xl font-semibold md:hidden">
          <Logo />
          Sparring
        </p>
        <h1 className={`${heading} text-3xl md:text-5xl`}>{t('tagline')}</h1>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
          <section aria-labelledby="door-chesscom" className={`${card} gap-3 p-5`}>
            <h2 id="door-chesscom" className={eyebrow}>
              {t('home.doors.chesscom')}
            </h2>
            <UsernameForm />
          </section>
          <section aria-labelledby="door-new" className={`${card} gap-3 p-5`}>
            <h2 id="door-new" className={eyebrow}>
              {t('home.doors.new')}
            </h2>
            <NewPlayerForm />
          </section>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link to="/play" className={primaryButton}>
            {t('home.play')}
          </Link>
          <Link to="/board" className={button}>
            {t('home.board')}
          </Link>
          <Link to="/account" className="text-sm font-semibold text-accent hover:underline">
            {t('home.signIn')}
          </Link>
        </div>
        <HomeFooter className="hidden md:flex md:justify-start" />
      </div>
      <Features />
      <HomeFooter className="md:hidden" />
    </main>
  );
}

const SOURCE_URL = 'https://github.com/chrismoussounda/sparring-chess';
const FEATURES = ['plan', 'coach', 'train', 'play'] as const;

function Features() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="features" className="flex flex-col">
      <h2 id="features" className={`${eyebrow} pb-3`}>
        {t('home.features.title')}
      </h2>
      <ul className="flex flex-col">
        {FEATURES.map((feature) => (
          <li key={feature} className="flex flex-col gap-1 border-t border-line py-4">
            <h3 className={`${heading} text-lg`}>{t(`home.features.${feature}.title`)}</h3>
            <p className="text-sm text-muted">{t(`home.features.${feature}.body`)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Dashboard({ username }: { username: string }) {
  const { t, i18n } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const { account } = useAccount();
  const { plan, failed, retry } = usePlan(true);
  const name = usePlayer(username).data?.displayName ?? username;
  const due = useDue();
  const now = new Date();
  const greeting = t(`home.greeting.${greetingKey(now.getHours())}`, { username: name });
  const dateIn = (length: 'long' | 'short') => {
    const day = now.toLocaleDateString(i18n.language, {
      weekday: length,
      day: 'numeric',
      month: length,
    });
    return day.charAt(0).toUpperCase() + day.slice(1);
  };
  const forget = () =>
    void confirm({
      title: t('home.forgetConfirm', { username: name }),
      confirmLabel: t('home.forget'),
    }).then((ok) => {
      if (!ok) return;
      forgetPlan();
      setDevice(null);
    });
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-4 md:grid md:h-[calc(100dvh-var(--news-h,0px))] md:max-w-none md:grid-cols-[minmax(0,1fr)_minmax(300px,380px)] md:gap-6 md:overflow-hidden md:px-8 md:py-6 tall:h-auto tall:grid-cols-[minmax(0,1fr)] tall:overflow-visible">
      <div className="contents min-h-0 flex-col gap-4 md:flex md:overflow-y-auto">
        <div className="order-1 flex flex-col gap-1 md:order-none">
          <PageHeader
            title={
              <>
                <span className="md:hidden">{dateIn('short')}</span>
                <span className="hidden md:inline">{greeting}</span>
              </>
            }
          />
          <h1 className={`${heading} text-2xl md:hidden`}>{greeting}</h1>
          <p className="hidden text-sm text-muted md:block">{dateIn('long')}</p>
          <SyncLine username={username} />
        </div>
        <div className="order-2 flex flex-col gap-4 md:order-none">
          <LevelUpCard username={username} />
          <ReadyCard username={username} />
          {plan ? (
            <>
              <StreakCard streak={plan.streak} />
              <PlanCard plan={plan} due={due} />
            </>
          ) : failed ? (
            <LoadError text={t('plan.failed')} onRetry={retry} />
          ) : (
            <>
              <Bone className="h-20 w-full rounded-2xl" />
              <PlanCardSkeleton />
            </>
          )}
        </div>
        <GoalsCard className="order-7 md:order-none md:shrink-0" />
      </div>
      <div className="contents min-h-0 flex-col gap-4 md:flex md:overflow-y-auto">
        <div className="order-6 md:order-none">
          <TrendCard username={username} />
        </div>
        <div className="order-3 md:order-none">
          <WeaknessCard username={username} />
        </div>
        <div className="order-3 md:order-none">
          <HomeDrills due={due} />
        </div>
        <section className={`${card} order-5 p-5 md:order-none`}>
          <div className="flex flex-col gap-1.5">
            <span className={eyebrow}>{t('home.playEyebrow')}</span>
            <h2 className={`${heading} text-xl`}>{t('home.playTitle')}</h2>
            <p className="text-sm text-muted md:hidden">{t('home.playBody')}</p>
          </div>
          <div className="flex gap-2">
            <Link to="/play" className={`${primaryButton} flex-1 text-center`}>
              {t('home.play')}
            </Link>
            <Link to="/board" className={`${button} flex-1 text-center`}>
              {t('home.board')}
            </Link>
          </div>
        </section>

        <nav aria-label={t('home.shortcuts')} className="order-8 grid grid-cols-2 gap-2 md:hidden">
          <Link to="/learn" className={`${button} col-span-2 text-center`}>
            {t('home.learn')}
          </Link>
          <Link to="/u/$handle" params={{ handle: username }} className={`${button} text-center`}>
            {t('home.myGames')}
          </Link>
          <Link to="/openings" search={{ color: 'white' }} className={`${button} text-center`}>
            {t('home.openings')}
          </Link>
          <Link to="/camp" className={`${button} col-span-2 text-center`}>
            {t('home.camp')}
          </Link>
          <Link to="/puzzles" className={`${button} text-center`}>
            {t('home.puzzles')}
          </Link>
          <Link to="/endgames" className={`${button} text-center`}>
            {t('home.endgames')}
          </Link>
        </nav>
        <div className="order-9 mt-auto flex flex-col gap-3 pt-2 md:order-none">
          {account !== undefined && (
            <Link to="/account" className={`${button} text-center`}>
              {account ? t('home.account') : t('home.saveData')}
            </Link>
          )}
          <button
            type="button"
            className={`${tapArea} self-center text-xs text-muted underline underline-offset-4 hover:text-ink`}
            onClick={forget}
          >
            {t('home.forget')}
          </button>
          <HomeFooter />
        </div>
      </div>
      {dialog}
    </main>
  );
}

function SyncLine({ username }: { username: string }) {
  const { t, i18n } = useTranslation();
  const { checking, lastSyncAt } = useAutoSync(username);
  return (
    <p aria-live="polite" className="min-h-4 text-xs text-muted">
      {!checking && !lastSyncAt
        ? null
        : checking
          ? t('home.sync.checking')
          : t('home.sync.checked', {
              when: new Date(lastSyncAt!).toLocaleString(i18n.language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
    </p>
  );
}

function HomeFooter({ className = '' }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const server = useServerState();
  const [news, setNews] = useState(false);
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-3 ${className}`}>
      <Segmented
        label={t('language')}
        size="sm"
        className="w-24"
        value={SUPPORTED_LANGUAGES.find((lng) => lng === i18n.language) ?? null}
        options={SUPPORTED_LANGUAGES.map((lng) => ({ value: lng, label: lng.toUpperCase() }))}
        onChange={(lng) => void changeLanguage(lng)}
      />
      <p className="flex items-center gap-2 text-xs text-muted" aria-live="polite">
        <span className={`size-2 rounded-full ${dotColor[server]}`} aria-hidden="true" />
        {t('server.status', { status: t(`server.${server}`) })}
      </p>
      <p className="flex gap-4 text-xs text-muted">
        <Link to="/privacy" className={`${tapArea} underline underline-offset-4 hover:text-ink`}>
          {t('privacy.link')}
        </Link>
        <a
          href={SOURCE_URL}
          target="_blank"
          rel="noreferrer"
          className={`${tapArea} underline underline-offset-4 hover:text-ink`}
        >
          {t('home.features.source')}
        </a>
        <button
          type="button"
          className={`${tapArea} underline underline-offset-4 hover:text-ink`}
          onClick={() => setNews(true)}
        >
          {t('home.version', { version: APP_VERSION })}
        </button>
      </p>
      {news && (
        <Suspense fallback={null}>
          <WhatsNewSheet
            onClose={() => {
              setNews(false);
              markSeen();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

function HomeDrills({ due }: { due: RepertoireDue | null }) {
  const { t } = useTranslation();
  if (!due) return null;
  const colors = (['white', 'black'] as const).filter((color) => due[color].total > 0);
  if (colors.length === 0) return null;
  // The plan drills one colour, up to its cap a day: a bigger backlog needs drilling here.
  const backlog = due.white.due + due.black.due;
  return (
    <section className={`${card} p-5`}>
      <span className={eyebrow}>{t('home.openings')}</span>
      {colors.map((color) => (
        <div key={color} className="flex flex-col gap-1.5">
          <p className="text-xs text-muted">{t(`repertoire.colors.${color}`)}</p>
          <DrillLinks color={color} counts={due[color]} size="sm" />
        </div>
      ))}
      {backlog > PLAN_DRILL_MAX && (
        <p className="text-xs text-muted">
          {t('home.drillBacklog', { count: backlog, max: PLAN_DRILL_MAX })}
        </p>
      )}
    </section>
  );
}
