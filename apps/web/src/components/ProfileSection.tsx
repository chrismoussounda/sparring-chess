import { PHASES, type PlayerProfile } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, card, heading } from './ui.js';
import { fixedText, trendText, weaknessCounts, weaknessTitle } from '../players/weakness.js';

const OPENINGS_SHOWN = 6;
const WEAKNESSES_SHOWN = 6;

export function ProfileSection({
  username,
  profile,
  total,
}: {
  username: string;
  profile: PlayerProfile | null;
  /** All the player's games, analysed or not. */
  total: number;
}) {
  const { t, i18n } = useTranslation();
  const [all, setAll] = useState(false);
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
  const number = (value: number) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(value);
  const openings = [...profile.openings].sort((a, b) => b.games - a.games).slice(0, OPENINGS_SHOWN);
  const tiles = [
    {
      label: t('profile.tiles.results'),
      value: [results.wins, results.draws, results.losses].join('\u2009/\u2009'),
    },
    ...(profile.accuracy === null
      ? []
      : [{ label: t('profile.tiles.accuracy'), value: `${Math.round(profile.accuracy)}%` }]),
    { label: t('profile.tiles.mistakes'), value: number(perGame.mistakes) },
    { label: t('profile.tiles.blunders'), value: number(perGame.blunders) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-2xl border border-line bg-surface p-3 md:p-4">
            <dt className="text-xs text-muted">{tile.label}</dt>
            <dd className={`${heading} text-xl tabular-nums md:text-2xl`}>{tile.value}</dd>
          </div>
        ))}
      </dl>
      {results.games < total && (
        <p className="-mt-2 text-xs text-muted">
          {t('profile.analysedOnly', { count: results.games, total })}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        {profile.weaknesses.length > 0 && (
          <section aria-labelledby="profile-title" className={card}>
            <h2 id="profile-title" className={heading}>
              {t('profile.title')}
            </h2>
            {noTrend && (
              <p className="-mt-2 text-xs text-muted">
                {trendText(t, profile.weaknesses[0]!, i18n.language)}
              </p>
            )}
            <ol className="grid gap-2 sm:grid-cols-2 tall:grid-cols-1">
              {(all ? profile.weaknesses : profile.weaknesses.slice(0, WEAKNESSES_SHOWN)).map(
                (weakness) => (
                  <li key={`${weakness.kind}:${weakness.key}`}>
                    <Link
                      to="/u/$handle/weaknesses/$kind"
                      params={{ handle: username, kind: weakness.kind }}
                      search={{ key: weakness.key }}
                      className="flex h-full flex-col gap-0.5 rounded-xl border border-line px-3 py-2.5 hover:bg-soft"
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
                        <p className="text-xs text-muted">
                          {trendText(t, weakness, i18n.language)}
                        </p>
                      )}
                    </Link>
                  </li>
                ),
              )}
            </ol>
            {!all && profile.weaknesses.length > WEAKNESSES_SHOWN && (
              <button
                type="button"
                className={`${button} self-center`}
                onClick={() => setAll(true)}
              >
                {t('profile.allWeaknesses', { count: profile.weaknesses.length })}
              </button>
            )}
          </section>
        )}
        <div className="flex flex-col gap-4">
          {totalPhase > 0 && (
            <section className={card}>
              <h2 className={heading}>{t('profile.phases')}</h2>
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
            </section>
          )}
          {openings.length > 0 && (
            <section className={card}>
              <h2 className={heading}>{t('profile.openings')}</h2>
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
            </section>
          )}
          {profile.notes && profile.notes.won + profile.notes.lost > 0 && (
            <p className="px-1 text-sm text-muted">
              {t('profile.notes', {
                count: profile.notes.won + profile.notes.lost,
                won: profile.notes.won,
                lost: profile.notes.lost,
              })}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
