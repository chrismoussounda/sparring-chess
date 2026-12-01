import type { Weakness, WeaknessKind, WeaknessPosition } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../components/PageHeader.js';
import { button, primaryButton } from '../components/ui.js';
import { sanOf } from '../games/review.js';
import { useSan } from '../i18n/useSan.js';
import { ApiError, fetchWeakness } from '../players/api.js';
import { useDevice } from '../players/device.js';
import {
  fixedText,
  isWeaknessKind,
  trendText,
  weaknessCounts,
  weaknessGloss,
  weaknessTitle,
} from '../players/weakness.js';

const STATUS_STYLE: Record<WeaknessPosition['status'], string> = {
  new: 'bg-stone-200 dark:bg-stone-800',
  repeated: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  improving: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  fixed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
};

const PAGE_SIZE = 20;

export function WeaknessPage() {
  const { t } = useTranslation();
  const { username, kind } = useParams({ from: '/u/$username/weaknesses/$kind' });
  const { key } = useSearch({ from: '/u/$username/weaknesses/$kind' });
  const valid = isWeaknessKind(kind);
  const data = useQuery({
    queryKey: ['weakness', username, kind, key],
    queryFn: () => fetchWeakness(username, kind as WeaknessKind, key),
    enabled: valid,
  });
  const missing =
    !valid || (data.error instanceof ApiError && [400, 404].includes(data.error.status));

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 px-4 py-4">
      <PageHeader title={username} />
      <Link to="/u/$username" params={{ username }} className="text-sm text-stone-500 underline">
        {t('weakness.back', { username })}
      </Link>
      {missing ? (
        <p>{t('weakness.unknown')}</p>
      ) : data.isError ? (
        <p role="alert">{t('weakness.loadFailed')}</p>
      ) : data.isPending ? (
        <p className="text-stone-500">{t('player.loading')}</p>
      ) : (
        <WeaknessContent
          key={`${username}|${kind}|${key}`}
          username={username}
          kind={kind as WeaknessKind}
          weaknessKey={key}
          weakness={data.data.weakness}
          positions={data.data.positions}
        />
      )}
    </main>
  );
}

function WeaknessContent({
  username,
  kind,
  weaknessKey,
  weakness,
  positions,
}: {
  username: string;
  kind: WeaknessKind;
  weaknessKey: string;
  weakness: Weakness | null;
  positions: WeaknessPosition[];
}) {
  const { t, i18n } = useTranslation();
  const device = useDevice();
  const gloss = weaknessGloss(t, kind, weaknessKey);
  const own = device?.username.toLowerCase() === username.toLowerCase();
  const [shown, setShown] = useState(PAGE_SIZE);
  const left = positions.length - shown;

  return (
    <>
      <section
        aria-labelledby="weakness-title"
        className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700"
      >
        <h1 id="weakness-title" className="text-xl font-bold first-letter:uppercase">
          {weaknessTitle(t, kind, weaknessKey)}
        </h1>
        {gloss && <p className="first-letter:uppercase">{gloss}</p>}
        {weakness ? (
          <>
            <p className="text-sm">
              {weaknessCounts(t, weakness)} ·{' '}
              <abbr
                title={t('profile.costHelp')}
                className="font-semibold text-red-600 no-underline dark:text-red-400"
              >
                {t('profile.cost', { cost: Math.round(weakness.cost) })}
              </abbr>
            </p>
            <p className="text-sm">{fixedText(t, weakness)}</p>
            <p className="text-sm text-stone-500">{trendText(t, weakness, i18n.language)}</p>
          </>
        ) : (
          <p className="text-sm text-stone-500">{t('weakness.gone')}</p>
        )}
        {own && positions.length > 0 && (
          <Link
            to="/puzzles"
            search={{ kind, key: weaknessKey }}
            className={`${primaryButton} mt-1 text-center`}
          >
            {t('weakness.train')}
          </Link>
        )}
      </section>

      <section aria-labelledby="positions-title" className="flex flex-col gap-2">
        <h2 id="positions-title" className="font-semibold">
          {t('weakness.positions', { count: positions.length })}
        </h2>
        <ul className="flex flex-col divide-y divide-stone-200 dark:divide-stone-800">
          {positions.slice(0, shown).map((position) => (
            <li key={position.mistakeId}>
              <PositionRow position={position} />
            </li>
          ))}
        </ul>
        {left > 0 && (
          <button
            type="button"
            className={`${button} self-center`}
            onClick={() => setShown((n) => n + PAGE_SIZE)}
          >
            {left > PAGE_SIZE
              ? t('weakness.more', { page: PAGE_SIZE, left })
              : t('weakness.rest', { count: left })}
          </button>
        )}
      </section>
    </>
  );
}

function PositionRow({ position }: { position: WeaknessPosition }) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  return (
    <Link
      to="/games/$id"
      params={{ id: position.gameId }}
      search={{ ply: position.ply }}
      className="flex items-center gap-3 py-2 hover:bg-stone-100 dark:hover:bg-stone-900"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {t('weakness.from', {
            opponent: position.opponent,
            date: new Date(position.playedAt).toLocaleDateString(i18n.language, {
              dateStyle: 'medium',
            }),
          })}
        </p>
        <p className="text-sm">
          {t('weakness.moves', {
            played: san(sanOf(position.fen, position.played)),
            best: san(sanOf(position.fen, position.best)),
          })}
        </p>
        <p className="text-xs text-stone-500">
          {t(`coach.grades.${position.classification}`)}
          {position.idea && ` · ${t(`weakness.idea.${position.idea}`)}`}
        </p>
      </div>
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[position.status]}`}
      >
        {t(`weakness.status.${position.status}`)}
      </span>
    </Link>
  );
}
