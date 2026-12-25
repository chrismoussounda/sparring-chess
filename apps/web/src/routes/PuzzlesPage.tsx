import {
  isPuzzleTheme,
  PUZZLE_THEME_GROUPS,
  type PuzzleTheme,
  type WeaknessRef,
} from '@sparring/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '../components/controls/Select.js';
import { BoardScreen } from '../components/BoardLayout.js';
import { EmptyState, NeedsPlayer } from '../components/EmptyState.js';
import { LoadError } from '../components/LoadError.js';
import { Skeleton } from '../components/Skeleton.js';
import { button } from '../components/ui.js';
import { PageHeader } from '../components/PageHeader.js';
import { SessionPanel, SessionSummary } from '../components/PuzzleSession.js';
import { motifName } from '../i18n/motifs.js';
import { ApiError } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { weaknessTitle } from '../players/weakness.js';
import { fetchNextPuzzle, fetchSession } from '../puzzles/api.js';
import { parkPuzzle, parkedPuzzle, unparkPuzzle } from '../puzzles/parked.js';
import { currentSession, focusOf, startSession, touchSession } from '../puzzles/sessionStore.js';

import { PuzzleTrainer } from '../components/PuzzleTrainer.js';

export function PuzzlesPage() {
  const { t } = useTranslation();
  const device = useDevice();
  const search = useSearch({ from: '/puzzles' });
  const theme = search.theme ?? null;
  const focus: WeaknessRef | null =
    !theme && search.kind ? { kind: search.kind, key: search.key ?? '' } : null;
  const filter = { focus, theme };
  const puzzle = useQuery({
    queryKey: ['puzzle', 'next', device?.username, focus?.kind, focus?.key, theme],
    queryFn: () => fetchNextPuzzle(filter),
    enabled: device !== null,
    staleTime: 0,
  });

  const queryClient = useQueryClient();
  const focusKey = focusOf(focus, theme);
  const [ended, setEnded] = useState(false);
  const [stored, setStored] = useState(() =>
    device ? currentSession(device.username, focusKey) : null,
  );
  if (device && (stored?.username !== device.username || stored.focus !== focusKey)) {
    setStored(currentSession(device.username, focusKey));
    setEnded(false);
  }
  const session =
    device && stored?.username === device.username && stored.focus === focusKey ? stored : null;
  const sessionKey = [
    'puzzle',
    'session',
    device?.username,
    session?.startedAt,
    focus?.kind,
    focus?.key,
    theme,
  ];
  const attempts = useQuery({
    queryKey: sessionKey,
    queryFn: () => fetchSession(session!.startedAt, filter),
    enabled: session !== null,
  });
  const done = attempts.data?.attempts ?? [];
  const training = focus ? (
    <FocusLine focus={focus} />
  ) : theme || attempts.data?.lichess ? (
    <ThemePicker theme={theme} />
  ) : null;

  const unauthorized = puzzle.error instanceof ApiError && puzzle.error.status === 401;
  const nothingDue = puzzle.isSuccess && !puzzle.data;
  const onAttempt = () => {
    if (session) touchSession(session);
    void queryClient.invalidateQueries({ queryKey: sessionKey });
  };
  const more = () => {
    if (!device) return;
    setStored(startSession(device.username, focusKey));
    setEnded(false);
    void queryClient.resetQueries({ queryKey: ['puzzle', 'next'] });
  };
  const parked = device ? parkedPuzzle({ username: device.username, focus: focusKey }) : null;
  const [, unparked] = useReducer((n: number) => n + 1, 0);
  const leaveParked = () => {
    unparkPuzzle();
    unparked();
  };
  const shown = parked?.puzzle ?? puzzle.data;
  const summary = !!device && !!attempts.data && (ended || (nothingDue && done.length > 0));
  useEffect(() => {
    if (summary) unparkPuzzle();
  }, [summary]);
  if (!summary && shown)
    return (
      <BoardScreen title={t('puzzles.title')}>
        <PuzzleTrainer
          key={parked ? `${shown.id}|parked` : shown.id}
          puzzle={shown}
          resume={parked?.resume}
          onLeave={parked ? leaveParked : undefined}
          onOpenBoard={
            device
              ? (resume) =>
                  parkPuzzle({
                    username: device.username,
                    focus: focusKey,
                    search,
                    puzzle: shown,
                    resume,
                  })
              : undefined
          }
          attempts={done}
          focus={focus}
          training={training}
          panel={<SessionPanel attempts={done} />}
          onAttempt={onAttempt}
          onEnd={() => {
            unparkPuzzle();
            setEnded(true);
          }}
        />
      </BoardScreen>
    );
  // Not a board yet: with no puzzle to show, the navigation would leave and come back.
  if (!summary && device && puzzle.isPending)
    return (
      <main className="flex grow flex-col gap-3 px-4 py-3 md:px-8 md:py-4">
        <PageHeader title={t('puzzles.title')} />
        {training}
        <Skeleton label={t('player.loading')} cards={1} />
      </main>
    );
  return (
    <main className="flex grow flex-col gap-3 px-4 py-3 md:px-8 md:py-4">
      <PageHeader title={t('puzzles.title')} />
      {device && attempts.data && summary ? (
        <>
          {training}
          <SessionSummary
            attempts={done}
            waiting={attempts.data.waiting}
            lichess={attempts.data.lichess}
            username={device.username}
            onMore={more}
          />
        </>
      ) : (
        <div className="flex w-full grow flex-col gap-4">
          {device && training}
          {!device || unauthorized ? (
            <NeedsPlayer text={t('needsPlayer.puzzles')} />
          ) : puzzle.isError ? (
            <LoadError text={t('puzzles.loadFailed')} onRetry={puzzle.refetch} />
          ) : (
            <EmptyState text={t(focus || theme ? 'puzzles.noneFocus' : 'puzzles.none')}>
              <Link to="/u/$handle" params={{ handle: device.username }} className={button}>
                {t('puzzles.backToGames')}
              </Link>
            </EmptyState>
          )}
        </div>
      )}
    </main>
  );
}

function FocusLine({ focus }: { focus: WeaknessRef }) {
  const { t } = useTranslation();
  return (
    <p className="text-sm">
      <span className="font-semibold">
        {t('puzzles.focus', { name: weaknessTitle(t, focus.kind, focus.key) })}
      </span>{' '}
      ·{' '}
      <Link to="/puzzles" className="text-muted underline">
        {t('puzzles.all')}
      </Link>
    </p>
  );
}

function ThemePicker({ theme }: { theme: PuzzleTheme | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate({ from: '/puzzles' });
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="shrink-0 font-semibold">{t('puzzles.theme.label')}</span>
      <Select
        label={t('puzzles.theme.label')}
        value={theme ?? ''}
        options={[
          { value: '', label: t('puzzles.theme.all') },
          ...Object.entries(PUZZLE_THEME_GROUPS).flatMap(([group, themes]) =>
            themes.map((name) => ({
              value: name,
              label: motifName(t, name),
              group: t(`puzzles.theme.groups.${group}`),
            })),
          ),
        ]}
        onChange={(value) =>
          void navigate({ search: isPuzzleTheme(value) ? { theme: value } : {} })
        }
        size="sm"
        className="flex-1 md:max-w-sm"
      />
    </div>
  );
}
