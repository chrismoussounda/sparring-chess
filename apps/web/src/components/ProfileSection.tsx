import { PHASES, type PlayerProfile } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { card, heading } from './ui.js';
import { fixedText, trendText, weaknessCounts, weaknessTitle } from '../players/weakness.js';

const OPENINGS_SHOWN = 5;

export function ProfileSection({
  username,
  profile,
}: {
  username: string;
  profile: PlayerProfile | null;
}) {
  const { t, i18n } = useTranslation();
  if (!profile || profile.results.games === 0) {
    return (
      <section className={card}>
        <h2 className={heading}>{t('profile.title')}</h2>
        <p className="text-sm text-muted">{t('profile.empty')}</p>
      </section>
    );
  }
  const { results, perGame, mistakesByPhase } = profile;
  const totalPhase = PHASES.reduce((sum, phase) => sum + mistakesByPhase[phase], 0);
  const noTrend = profile.weaknesses.every((weakness) => !weakness.trend);
  const oneDecimal = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const perGameText = (key: string, value: number) => {
    const count = Math.round(value * 10) / 10;
    return t(key, { count, value: oneDecimal.format(count) });
  };
  const openings = [...profile.openings].sort((a, b) => b.games - a.games).slice(0, OPENINGS_SHOWN);

  return (
    <section aria-labelledby="profile-title" className={card}>
      <h2 id="profile-title" className={heading}>
        {t('profile.title')}
      </h2>
      <p className="text-sm">
        {t('profile.results', { ...results })}
        {profile.accuracy !== null &&
          ` · ${t('profile.accuracy', { value: Math.round(profile.accuracy) })}`}
      </p>
      <p className="text-sm text-muted">
        {t('profile.perGame', {
          mistakes: perGameText('profile.perGameMistakes', perGame.mistakes),
          blunders: perGameText('profile.perGameBlunders', perGame.blunders),
        })}
      </p>
      {profile.notes && profile.notes.won + profile.notes.lost > 0 && (
        <p className="text-sm text-muted">
          {t('profile.notes', {
            count: profile.notes.won + profile.notes.lost,
            won: profile.notes.won,
            lost: profile.notes.lost,
          })}
        </p>
      )}

      {profile.weaknesses.length > 0 && (
        <>
          <h3 className="mt-2 text-sm font-semibold">{t('profile.weaknesses')}</h3>
          {noTrend && (
            <p className="text-xs text-muted">
              {trendText(t, profile.weaknesses[0]!, i18n.language)}
            </p>
          )}
          <ol className="flex flex-col gap-2">
            {profile.weaknesses.map((weakness) => (
              <li key={`${weakness.kind}:${weakness.key}`}>
                <Link
                  to="/u/$handle/weaknesses/$kind"
                  params={{ handle: username, kind: weakness.kind }}
                  search={{ key: weakness.key }}
                  className="flex flex-col gap-0.5 rounded-xl border border-line px-3 py-2.5 hover:bg-soft"
                >
                  <div className="flex items-center gap-3">
                    <p className="min-w-0 flex-1 font-medium break-words first-letter:uppercase">
                      {weaknessTitle(t, weakness.kind, weakness.key)}
                    </p>
                    <abbr
                      title={t('profile.costHelp')}
                      className="shrink-0 text-sm font-semibold text-danger no-underline"
                    >
                      {t('profile.cost', { cost: Math.round(weakness.cost) })}
                    </abbr>
                    <span aria-hidden className="shrink-0 text-muted">
                      ›
                    </span>
                  </div>
                  <p className="text-xs text-muted">
                    {weaknessCounts(t, weakness)} · {fixedText(t, weakness)}
                  </p>
                  {!noTrend && (
                    <p className="text-xs text-muted">{trendText(t, weakness, i18n.language)}</p>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}

      {totalPhase > 0 && (
        <>
          <h3 className="mt-2 text-sm font-semibold">{t('profile.phases')}</h3>
          <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
            {PHASES.map((phase) => (
              <div key={phase} className="contents">
                <dt className="first-letter:uppercase">{t(`phases.${phase}`)}</dt>
                <dd className="h-2 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-warn-ink"
                    style={{ width: `${(mistakesByPhase[phase] / totalPhase) * 100}%` }}
                  />
                </dd>
                <dd className="text-right tabular-nums">{mistakesByPhase[phase]}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      {openings.length > 0 && (
        <>
          <h3 className="mt-2 text-sm font-semibold">{t('profile.openings')}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {openings.map((opening) => (
              <li key={`${opening.color}|${opening.name}`} className="flex items-start gap-2">
                <span
                  aria-label={t(`colors.${opening.color}`)}
                  className={`mt-1 size-3 shrink-0 rounded-full border border-muted ${opening.color === 'white' ? 'bg-white' : 'bg-black'}`}
                />
                <span className="min-w-0 flex-1">{opening.name}</span>
                <span className="shrink-0 pt-0.5 text-xs text-muted">
                  {t('profile.openingScore', {
                    count: opening.games,
                    score: Math.round(opening.score * 100),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
