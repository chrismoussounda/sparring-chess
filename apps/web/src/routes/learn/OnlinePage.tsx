import { ONLINE_CORE_SKILLS, shownEstimate } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { LinkSites } from '../../components/LinkSites.js';
import { PageHeader } from '../../components/PageHeader.js';
import { card, heading } from '../../components/ui.js';
import { useDevice } from '../../players/device.js';
import { usePlayer } from '../../players/usePlayer.js';
import { fetchSkills } from '../../progress/api.js';
import { skillName } from '../../progress/badgeName.js';
import { useReadiness } from '../../progress/readiness.js';

const SITES = [
  { key: 'chesscom', href: 'https://www.chess.com/register' },
  { key: 'lichess', href: 'https://lichess.org/signup' },
] as const;
const TIPS = ['slow', 'near', 'check', 'nerves', 'lost', 'rude', 'rating'] as const;

function Standing({ username }: { username: string }) {
  const { t } = useTranslation();
  const readiness = useReadiness(username).data;
  const estimate = useQuery({
    queryKey: ['skills', username],
    queryFn: () => fetchSkills(username),
    enabled: !!readiness,
  }).data?.estimate;
  if (!readiness) return null;
  const missing = new Set<string>(readiness.missing);
  return (
    <section className={card} aria-labelledby="online-standing">
      <h2 id="online-standing" className={`${heading} text-lg`}>
        {t(readiness.ready ? 'online.standing.ready' : 'online.standing.title')}
      </h2>
      <ul className="flex flex-col gap-1.5">
        {ONLINE_CORE_SKILLS.map((key) => (
          <li key={key} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden
              className={`flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${missing.has(key) ? 'border-2 border-line' : 'bg-accent text-accent-ink'}`}
            >
              {missing.has(key) ? '' : '✓'}
            </span>
            <span className={missing.has(key) ? 'text-muted' : 'text-ink'}>
              {skillName(t, key)}
              <span className="sr-only">
                {' '}
                {t(missing.has(key) ? 'online.standing.notYet' : 'online.standing.solid')}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        {!estimate
          ? t('online.standing.noEstimate')
          : readiness.stable
            ? t('online.standing.settled', { rating: shownEstimate(estimate.rating) })
            : t('online.standing.settling', { count: readiness.games })}
      </p>
    </section>
  );
}

export function OnlinePage() {
  const { t } = useTranslation();
  const device = useDevice();
  const player = usePlayer(device?.username).data;
  const linking = !!player?.canEdit && (!player.chesscomUsername || !player.lichessUsername);
  return (
    <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('online.title')} />
      <h1 className="sr-only">{t('online.title')}</h1>
      <p className="max-w-prose text-sm text-muted">{t('online.intro')}</p>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {device && <Standing username={device.username} />}
          <section className={card} aria-labelledby="online-account">
            <h2 id="online-account" className={`${heading} text-lg`}>
              {t('online.account.title')}
            </h2>
            <p className="text-sm">{t('online.account.body')}</p>
            <ul className="flex flex-col gap-2 sm:flex-row">
              {SITES.map((site) => (
                <li key={site.key} className="flex-1">
                  <a
                    href={site.href}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-col gap-0.5 rounded-xl border border-line px-4 py-3 hover:border-accent"
                  >
                    <span className="text-sm font-semibold">
                      {t(`online.account.${site.key}`)} ↗
                    </span>
                    <span className="text-xs text-muted">
                      {t(`online.account.${site.key}Note`)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
          {linking ? (
            <section className="flex flex-col gap-2" aria-labelledby="online-link">
              <h2 id="online-link" className={`${heading} px-1 text-lg`}>
                {t('online.link.title')}
              </h2>
              <LinkSites player={player} />
            </section>
          ) : (
            <section className={card} aria-labelledby="online-link">
              <h2 id="online-link" className={`${heading} text-lg`}>
                {t('online.link.title')}
              </h2>
              <p className="text-sm">
                {t(player?.canEdit ? 'online.link.done' : 'online.link.body')}
              </p>
            </section>
          )}
        </div>
        <section className={card} aria-labelledby="online-first">
          <h2 id="online-first" className={`${heading} text-lg`}>
            {t('online.first.title')}
          </h2>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
            {TIPS.map((tip) => (
              <li key={tip}>{t(`online.first.${tip}`)}</li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
