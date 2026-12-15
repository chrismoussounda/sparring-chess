import {
  START_FEN,
  type HabitFixView,
  type RebuildResult,
  type RepertoireColor,
} from '@sparring/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CoachText } from '../components/CoachText.js';
import { StatusChip } from '../components/StatusChip.js';
import { button, eyebrow, primaryButton } from '../components/ui.js';
import { useConfirm } from '../account/useConfirm.js';
import { useSan } from '../i18n/useSan.js';
import { dismissFix, fetchFixes, fetchFromGames, rebuildFromGames } from './api.js';
import { FixLines } from './FixLines.js';
import { walkLine } from './tree.js';

function useLineText() {
  const san = useSan();
  return (line: readonly string[]) =>
    walkLine(line)
      .steps.map((step, i) => `${i % 2 === 0 ? `${i / 2 + 1}.` : ''}${san(step.san)}`)
      .join(' ');
}

function FixItem({
  color,
  fix,
  username,
  onOpen,
  onDismissed,
}: {
  color: RepertoireColor;
  fix: HabitFixView;
  username: string;
  onOpen: (line: string[]) => void;
  onDismissed: () => void;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const lineText = useLineText();
  const [showLines, setShowLines] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const { confirm, dialog } = useConfirm();
  const { progress } = fix;

  const dismiss = async () => {
    const ok = await confirm({
      title: t('habits.dismissConfirm', { fix: san(fix.fix.san) }),
      body: t('habits.dismissConfirmBody'),
      confirmLabel: t('habits.dismiss'),
      danger: true,
    });
    if (!ok) return;
    setDismissing(true);
    setFailed(false);
    dismissFix(color, fix.position)
      .then(onDismissed)
      .catch(() => {
        setFailed(true);
        setDismissing(false);
      });
  };
  return (
    <li className="flex flex-col gap-1">
      <button
        type="button"
        className="flex w-full flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-soft"
        onClick={() => onOpen(fix.line)}
      >
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-xs text-muted tabular-nums">
            {fix.line.length === 0 ? t('habits.start') : lineText(fix.line)}
          </span>
          <StatusChip status={progress.status} />
        </span>
        <span>{t('habits.swap', { habit: san(fix.habit.san), fix: san(fix.fix.san) })}</span>
        <span className="text-xs text-muted">
          {progress.reached === 0
            ? t('habits.notMet')
            : t('habits.played', {
                fix: san(fix.fix.san),
                count: progress.reached,
                played: progress.fixPlayed,
              })}
        </span>
      </button>
      <span className="flex flex-wrap items-center justify-between gap-1">
        <button
          type="button"
          aria-expanded={showLines}
          className="rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:bg-soft max-md:py-2"
          onClick={() => setShowLines((open) => !open)}
        >
          {showLines ? t('habits.lines.hide') : t('habits.lines.show', { fix: san(fix.fix.san) })}
        </button>
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-soft disabled:opacity-60 max-md:py-2"
          disabled={dismissing}
          aria-label={t('habits.dismissLabel', { fix: san(fix.fix.san) })}
          onClick={() => void dismiss()}
        >
          {t(dismissing ? 'habits.dismissing' : 'habits.dismiss')}
        </button>
      </span>
      {failed && <p className="px-2 text-xs text-danger">{t('habits.dismissFailed')}</p>}
      {showLines && <FixLines color={color} position={fix.position} username={username} />}
      {dialog}
    </li>
  );
}

export function HabitsPanel({
  color,
  username,
  onOpen,
  onRebuilt,
  onDismissed,
}: {
  color: RepertoireColor;
  username: string;
  onOpen: (line: string[]) => void;
  onRebuilt: () => void;
  /** The habit's own move comes back into the drill, so the due counts change. */
  onDismissed: () => void;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const lineText = useLineText();
  const queryClient = useQueryClient();
  const fixesKey = ['fixes', username, color];
  const fixes = useQuery({ queryKey: fixesKey, queryFn: () => fetchFixes(color) });
  const preview = useQuery({
    queryKey: ['from-games', username, color],
    queryFn: () => fetchFromGames(color),
    enabled: false,
    retry: false,
  });
  const [rebuilding, setRebuilding] = useState(false);
  const [result, setResult] = useState<RebuildResult | null>(null);
  const [failed, setFailed] = useState(false);

  const rebuild = () => {
    setRebuilding(true);
    setFailed(false);
    rebuildFromGames(color)
      .then((done) => {
        setResult(done);
        queryClient.removeQueries({ queryKey: ['from-games', username, color] });
        void queryClient.invalidateQueries({ queryKey: fixesKey });
        onRebuilt();
      })
      .catch(() => setFailed(true))
      .finally(() => setRebuilding(false));
  };

  const view = preview.data;
  const problems = view?.own.filter((move) => move.verdict === 'problem').length ?? 0;
  const list = fixes.data?.fixes ?? [];
  const toDrill = list.filter((fix) => fix.drill !== 'later').length;

  return (
    <section
      aria-labelledby="habits-title"
      className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4"
    >
      <h2 id="habits-title" className={eyebrow}>
        {t('habits.title')}
      </h2>
      {fixes.isError && <p className="text-sm text-danger">{t('habits.failed')}</p>}
      {fixes.data &&
        (list.length === 0 ? (
          <p className="text-sm text-muted">{t('habits.none')}</p>
        ) : (
          <ul className="flex flex-col">
            {list.map((fix) => (
              <FixItem
                key={fix.position}
                color={color}
                fix={fix}
                username={username}
                onOpen={onOpen}
                onDismissed={() => {
                  void queryClient.invalidateQueries({ queryKey: fixesKey });
                  onDismissed();
                }}
              />
            ))}
          </ul>
        ))}
      {toDrill > 0 && (
        <Link
          to="/openings/drill"
          search={{ color, mode: 'fixes' }}
          className={`${primaryButton} text-center`}
        >
          {t('habits.practise', { count: toDrill })}
        </Link>
      )}

      {result ? (
        <p role="status" className="text-sm">
          {t('habits.rebuilt', {
            added: result.added,
            replaced: result.replaced,
            fixes: result.fixes,
          })}
        </p>
      ) : view ? (
        view.games === 0 ? (
          <p className="text-sm text-muted">{t('habits.noGames')}</p>
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            <p>
              {t('habits.preview', {
                count: view.games,
                problems,
                added: view.preview.added,
              })}
            </p>
            {view.preview.conflicts.length > 0 && (
              <ul className="flex flex-col gap-1">
                {view.preview.conflicts.map((conflict) => (
                  <li
                    key={conflict.position}
                    className="rounded-lg bg-warn px-2 py-1.5 text-warn-ink"
                  >
                    <span className="block text-xs tabular-nums">
                      {conflict.line.length === 0 ? (
                        t('habits.start')
                      ) : (
                        <CoachText text={lineText(conflict.line)} fens={[START_FEN]} />
                      )}
                    </span>
                    <CoachText
                      text={t('habits.conflict', {
                        saved: san(conflict.saved.san),
                        played: san(conflict.played.san),
                      })}
                      fens={[walkLine(conflict.line).chess.fen()]}
                    />
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className={primaryButton} disabled={rebuilding} onClick={rebuild}>
              {t(rebuilding ? 'habits.rebuilding' : 'habits.rebuild')}
            </button>
          </div>
        )
      ) : (
        <button
          type="button"
          className={button}
          disabled={preview.isFetching}
          onClick={() => void preview.refetch()}
        >
          {t(preview.isFetching ? 'habits.checking' : 'habits.check')}
        </button>
      )}
      {(failed || preview.isError) && <p className="text-sm text-danger">{t('habits.failed')}</p>}
    </section>
  );
}
