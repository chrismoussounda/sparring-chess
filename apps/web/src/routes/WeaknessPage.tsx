import type { Weakness, WeaknessKind, WeaknessPosition } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { usePlayer } from '../players/usePlayer.js';
import { Board } from '../components/board/Board.js';
import { arrow } from '../components/board/shapes.js';
import { CoachText } from '../components/CoachText.js';
import { EmptyState } from '../components/EmptyState.js';
import { LoadError } from '../components/LoadError.js';
import { Skeleton } from '../components/Skeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { StatusChip } from '../components/StatusChip.js';
import { button, card, heading, primaryButton } from '../components/ui.js';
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

const PAGE_SIZE = 20;

export function WeaknessPage() {
  const { t } = useTranslation();
  const { handle: username, kind } = useParams({ from: '/u/$handle/weaknesses/$kind' });
  const { key } = useSearch({ from: '/u/$handle/weaknesses/$kind' });
  const valid = isWeaknessKind(kind) && (kind === 'time-trouble' || key !== '');
  const name = usePlayer(username).data?.displayName ?? username;
  const data = useQuery({
    queryKey: ['weakness', username, kind, key],
    queryFn: () => fetchWeakness(username, kind as WeaknessKind, key),
    enabled: valid,
  });
  const missing =
    !valid || (data.error instanceof ApiError && [400, 404].includes(data.error.status));

  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 lg:h-dvh lg:gap-3 lg:overflow-hidden">
      <PageHeader title={name} />
      <Link
        to="/u/$handle"
        params={{ handle: username }}
        className="self-start text-sm text-muted hover:underline"
      >
        ← {t('weakness.back', { username })}
      </Link>
      {missing ? (
        <EmptyState text={t('weakness.unknown')} />
      ) : data.isError ? (
        <LoadError text={t('weakness.loadFailed')} onRetry={data.refetch} />
      ) : data.isPending ? (
        <Skeleton label={t('player.loading')} />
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

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = positions.find((p) => p.mistakeId === selectedId) ?? positions[0];
  const boardRef = useRef<HTMLDivElement>(null);

  return (
    <>
      <section
        aria-labelledby="weakness-title"
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 lg:flex-row lg:items-center lg:gap-6"
      >
        <div className="min-w-0 lg:flex-1">
          <h1 id="weakness-title" className={`${heading} text-2xl first-letter:uppercase`}>
            {weaknessTitle(t, kind, weaknessKey)}
          </h1>
          {gloss && <p className="text-sm text-muted first-letter:uppercase">{gloss}</p>}
        </div>
        {weakness ? (
          <div className="text-sm">
            <p>
              {weaknessCounts(t, weakness)} ·{' '}
              <abbr
                title={t('profile.costHelp')}
                className="font-semibold text-danger no-underline"
              >
                {t('profile.cost', { cost: Math.round(weakness.cost) })}
              </abbr>
            </p>
            <p>{fixedText(t, weakness)}</p>
            <p className="text-muted">{trendText(t, weakness, i18n.language)}</p>
          </div>
        ) : (
          <p className="text-sm text-muted">{t('weakness.gone')}</p>
        )}
        {own && positions.length > 0 && (
          <Link
            to="/puzzles"
            search={{ kind, key: weaknessKey }}
            className={`${primaryButton} shrink-0 text-center`}
          >
            {t('weakness.train')}
          </Link>
        )}
      </section>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row lg:gap-6">
        {selected && (
          <div
            ref={boardRef}
            className="mx-auto w-full max-w-md shrink-0 scroll-mt-4 lg:mx-0 lg:w-[min(calc(100dvh-14rem),calc(100%-22rem))] lg:max-w-none"
          >
            <PositionBoard key={selected.mistakeId} position={selected} />
          </div>
        )}
        <section
          aria-labelledby="positions-title"
          className={`${card} min-w-0 lg:min-h-0 lg:flex-1`}
        >
          {selected && <PositionDetail position={selected} />}
          <h2 id="positions-title" className={`${heading} text-lg`}>
            {t('weakness.positions', { count: positions.length })}
          </h2>
          {positions.length > 1 && (
            <p className="-mt-2 text-sm text-muted">{t('weakness.order')}</p>
          )}
          <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            <ul className="flex flex-col gap-1">
              {positions.slice(0, shown).map((position) => (
                <li key={position.mistakeId}>
                  <PositionRow
                    position={position}
                    selected={position === selected}
                    onSelect={() => {
                      setSelectedId(position.mistakeId);
                      boardRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                    }}
                  />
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
          </div>
        </section>
      </div>
    </>
  );
}

const NO_DESTS = new Map<string, string[]>();
const ignoreMove = () => {};

function PositionBoard({ position }: { position: WeaknessPosition }) {
  const turn = position.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const shapes = useMemo(
    () => [arrow(position.played, 'red'), arrow(position.best, 'green')],
    [position.played, position.best],
  );
  return (
    <Board
      fen={position.fen}
      orientation={turn}
      turn={turn}
      dests={NO_DESTS}
      check={false}
      shapes={shapes}
      onMove={ignoreMove}
    />
  );
}

/** The moves of the position on the board, each showing where it leads. */
function PositionDetail({ position }: { position: WeaknessPosition }) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-sm font-medium break-words">
          {t('weakness.from', {
            opponent: position.opponent,
            date: new Date(position.playedAt).toLocaleDateString(i18n.language, {
              dateStyle: 'medium',
            }),
          })}
        </p>
        <p className="text-sm">
          <CoachText
            text={t('weakness.moves', {
              played: san(sanOf(position.fen, position.played)),
              best: san(sanOf(position.fen, position.best)),
            })}
            fens={[position.fen]}
          />
        </p>
      </div>
      <Link
        to="/games/$id"
        params={{ id: position.gameId }}
        search={{ ply: position.ply }}
        className={button}
      >
        {t('weakness.open')}
      </Link>
    </div>
  );
}

function PositionRow({
  position,
  selected,
  onSelect,
}: {
  position: WeaknessPosition;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-soft aria-pressed:bg-soft"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm break-words font-medium">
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
        <p className="text-xs text-muted">
          {t(`coach.grades.${position.classification}`)}
          {position.idea && ` · ${t(`weakness.idea.${position.idea}`)}`}
        </p>
      </div>
      <StatusChip status={position.status} />
    </button>
  );
}
