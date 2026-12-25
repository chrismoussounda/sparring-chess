import {
  isPromotionMove,
  legalDests,
  sideOf,
  type RepertoireColor,
  type RepertoireMove,
} from '@sparring/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import type { Square } from 'chess.js';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CoachText } from '../components/CoachText.js';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { BoardLayout } from '../components/BoardLayout.js';
import { Board } from '../components/board/Board.js';
import { MoveStrip } from '../components/MoveStrip.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { NeedsPlayer } from '../components/EmptyState.js';
import { PageHeader } from '../components/PageHeader.js';
import { LoadError } from '../components/LoadError.js';
import { Segmented } from '../components/controls/Segmented.js';
import { button, eyebrow, primaryButton } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';
import { addLine, fetchCoverage, fetchRepertoire, removeMove } from '../openings/api.js';
import { BookPanel } from '../openings/BookPanel.js';
import { CoveragePanel, type CoverageState } from '../openings/CoveragePanel.js';
import { DrillLinks } from '../openings/DrillLinks.js';
import { useDue } from '../openings/useDue.js';
import { useConfirm } from '../account/useConfirm.js';
import { ExplorerPanel } from '../openings/ExplorerPanel.js';
import { HabitsPanel } from '../openings/HabitsPanel.js';
import { IdeaCard } from '../openings/IdeaCard.js';
import { ImportPanel } from '../openings/ImportPanel.js';
import {
  gapInSection,
  ideaOnLine,
  lineSaved,
  movesAt,
  SECTION_LINES,
  sectionOf,
  startLine,
  walkLine,
  type BlackSection,
} from '../openings/tree.js';
import { ApiError } from '../players/api.js';
import { usePlayerRating } from '../openings/rating.js';
import { useDevice } from '../players/device.js';

const SECTIONS: BlackSection[] = ['e4', 'd4', 'others'];

export function OpeningsPage() {
  const { t } = useTranslation();
  const device = useDevice();
  const { color, line } = useSearch({ from: '/openings' });

  if (!device) {
    return (
      <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        <PageHeader title={t('repertoire.title')} />
        <NeedsPlayer text={t('drill.needPlayer')} />
      </main>
    );
  }
  return (
    <Builder
      key={`${color}|${line ?? ''}`}
      color={color}
      start={line ? startLine(line) : null}
      username={device.username}
    />
  );
}

function Builder({
  color,
  start,
  username,
}: {
  color: RepertoireColor;
  start: string[] | null;
  username: string;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const navigate = useNavigate({ from: '/openings' });
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const repertoireKey = ['repertoire', username, color];
  const repertoire = useQuery({
    queryKey: repertoireKey,
    queryFn: () => fetchRepertoire(color),
    staleTime: 0,
  });
  const moves = repertoire.data?.moves ?? null;
  const keep = (view: Awaited<ReturnType<typeof fetchRepertoire>>) =>
    queryClient.setQueryData(repertoireKey, view);
  const [saveFailed, setSaveFailed] = useState(false);
  const [line, setLine] = useState<string[]>(start ?? (color === 'black' ? SECTION_LINES.e4 : []));
  const [ply, setPly] = useState(start ? start.length : color === 'black' ? 1 : 0);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<RepertoireMove[] | null>(null);
  const [rating, setRating] = usePlayerRating(username);
  // Asked for by the player only; it goes on, and stays, while they are on another page.
  const check = useQuery({
    queryKey: ['coverage', username, color, rating],
    queryFn: () => fetchCoverage(color, rating),
    enabled: false,
    retry: false,
    gcTime: 3_600_000,
  });
  const coverage: CoverageState = check.isFetching
    ? { kind: 'loading' }
    : check.error
      ? { kind: 'error', busy: check.error instanceof ApiError && check.error.status === 503 }
      : check.data
        ? { kind: 'ready', coverage: check.data }
        : { kind: 'idle' };
  const [dismissed, setDismissed] = useState(0);
  const due = useDue(useMemo(() => ({ moves, dismissed }), [moves, dismissed]));

  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: repertoireKey });
    // Which habits still have a fix to drill depends on the moves the repertoire plays.
    void queryClient.invalidateQueries({ queryKey: ['fixes'] });
  };

  const current = line.slice(0, ply);
  const { chess, steps } = walkLine(current);
  const fen = chess.fen();
  const here = moves ? movesAt(moves, fen) : [];
  const prepared = new Set(here.map((move) => move.uci));
  const saved = moves !== null && lineSaved(moves, current);
  const section = sectionOf(current);
  const last = steps.at(-1);
  const idea = ideaOnLine(current);
  const lineSteps = walkLine(line).steps;

  const goTo = (next: string[], at = next.length) => {
    setLine(next);
    setPly(at);
    setConflict(null);
  };

  const play = (uci: string) => {
    if (line[ply] === uci) setPly(ply + 1);
    else goTo([...current, uci]);
  };

  const onBoardMove = (from: string, to: string, promotion?: string) => {
    if (isPromotionMove(chess, from as Square, to as Square) && !promotion)
      setPromotion({ from, to });
    else play(from + to + (promotion ?? ''));
  };

  const save = (replace: boolean) => {
    setSaving(true);
    addLine(color, current, replace)
      .then((result) => {
        if (result.ok) {
          keep(result.view);
          setSaveFailed(false);
          setConflict(null);
        } else setConflict(result.replaced);
      })
      .catch(() => setSaveFailed(true))
      .finally(() => setSaving(false));
  };

  const remove = async (move: RepertoireMove) => {
    const ok = await confirm({
      title: t('repertoire.removeConfirm', { move: san(move.san) }),
      body: t('repertoire.removeConfirmBody'),
      confirmLabel: t('repertoire.removeAction'),
      danger: true,
    });
    if (!ok) return;
    removeMove(color, move)
      .then(keep)
      .catch(() => setSaveFailed(true));
  };

  const checkCoverage = () => {
    void check.refetch();
  };

  const gaps =
    coverage.kind === 'ready'
      ? coverage.coverage.gaps.filter((gap) => gapInSection(gap, color, section)).slice(0, 12)
      : [];

  const counts = due?.[color];
  const drill = (mode: 'review' | 'learn') =>
    void navigate({ to: '/openings/drill', search: { color, mode } });

  const conflictCard = conflict && (
    <div
      role="alertdialog"
      aria-label={t('repertoire.replace')}
      className="flex flex-col gap-2 rounded-2xl bg-warn p-4 text-sm"
    >
      <p>
        <CoachText
          text={t('repertoire.replaceQuestion', {
            moves: conflict.map((move) => san(move.san)).join(', '),
          })}
          fens={[fen]}
        />
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={button} onClick={() => setConflict(null)}>
          {t('repertoire.cancel')}
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={saving}
          onClick={() => save(true)}
        >
          {t('repertoire.replace')}
        </button>
      </div>
    </div>
  );

  return (
    <BoardLayout
      keepNav
      title={t('repertoire.title')}
      barLabel={t('repertoire.title')}
      board={
        <>
          <Board
            fen={fen}
            orientation={color}
            turn={sideOf(chess.turn())}
            movable="both"
            dests={legalDests(chess)}
            lastMove={last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined}
            check={chess.inCheck()}
            onMove={onBoardMove}
          />
          {promotion && (
            <PromotionDialog
              color={sideOf(chess.turn())}
              onPick={(piece: PromotionPiece) => {
                play(promotion.from + promotion.to + piece);
                setPromotion(null);
              }}
              onCancel={() => setPromotion(null)}
            />
          )}
        </>
      }
      under={
        lineSteps.length === 0 ? (
          <p className="text-sm text-muted">{t('repertoire.startHint')}</p>
        ) : (
          <>
            <nav
              aria-label={t('repertoire.line')}
              className="flex flex-wrap items-center gap-1 text-sm"
            >
              <button
                type="button"
                className="rounded-md px-1.5 py-0.5 hover:bg-soft aria-[current=step]:bg-accent aria-[current=step]:text-accent-ink"
                aria-current={ply === 0 ? 'step' : undefined}
                onClick={() => setPly(0)}
              >
                {t('repertoire.start')}
              </button>
              {lineSteps.map((step, i) => (
                <button
                  key={i}
                  type="button"
                  className={`rounded-md px-1.5 py-0.5 tabular-nums hover:bg-soft aria-[current=step]:bg-accent aria-[current=step]:text-accent-ink ${i >= ply ? 'text-muted' : ''}`}
                  aria-current={i + 1 === ply ? 'step' : undefined}
                  onClick={() => setPly(i + 1)}
                >
                  {i % 2 === 0 ? `${i / 2 + 1}.` : ''}
                  {san(step.san)}
                </button>
              ))}
            </nav>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={button}
                disabled={ply === 0}
                onClick={() => setPly(ply - 1)}
              >
                {t('repertoire.back')}
              </button>
              {saved ? (
                <p className="self-center text-center text-sm text-soft-ink">
                  {ply === 0 ? '' : t('repertoire.saved')}
                </p>
              ) : (
                <button
                  type="button"
                  className={primaryButton}
                  disabled={saving || moves === null}
                  onClick={() => save(false)}
                >
                  {t(saving ? 'repertoire.saving' : 'repertoire.add')}
                </button>
              )}
            </div>
            {conflictCard}
          </>
        )
      }
      strip={conflictCard || <MoveStrip moves={lineSteps} ply={ply} onSelect={setPly} />}
      bar={
        <>
          <BarButton
            icon={BAR_ICONS.rematch}
            label={t('repertoire.bar.review')}
            tone={saved && counts && counts.due > 0 ? 'primary' : 'plain'}
            disabled={!counts || counts.due === 0}
            onClick={() => drill('review')}
          />
          <BarButton
            icon={BAR_ICONS.learn}
            label={t('repertoire.bar.learn')}
            disabled={!counts || counts.new === 0}
            onClick={() => drill('learn')}
          />
          <BarButton
            icon={saved && ply > 0 ? BAR_ICONS.saved : BAR_ICONS.newGame}
            label={t(
              saved && ply > 0
                ? 'repertoire.bar.saved'
                : saving
                  ? 'repertoire.saving'
                  : 'repertoire.bar.add',
            )}
            tone={saved ? 'plain' : 'primary'}
            disabled={saved || saving || moves === null}
            onClick={() => save(false)}
          />
        </>
      }
    >
      <Segmented
        label={t('repertoire.color')}
        value={color}
        options={(['white', 'black'] as RepertoireColor[]).map((value) => ({
          value,
          label: t(`repertoire.colors.${value}`),
        }))}
        onChange={(value) => void navigate({ search: { color: value } })}
      />
      {due && (
        <div className="max-md:hidden">
          <DrillLinks color={color} counts={due[color]} />
        </div>
      )}
      {color === 'black' && (
        <Segmented
          label={t('repertoire.section')}
          size="sm"
          value={section}
          options={SECTIONS.map((value) => ({
            value,
            label: t(`repertoire.sections.${value}`),
          }))}
          onChange={(value) => goTo(SECTION_LINES[value])}
        />
      )}
      {repertoire.isError ? (
        <LoadError text={t('repertoire.failed')} onRetry={repertoire.refetch} />
      ) : (
        saveFailed && <p className="text-sm text-danger">{t('repertoire.failed')}</p>
      )}

      <section
        aria-label={t('repertoire.here')}
        className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4"
      >
        <h2 className={eyebrow}>{t('repertoire.here')}</h2>
        {moves !== null && here.length === 0 && (
          <p className="text-sm text-muted">{t('repertoire.none')}</p>
        )}
        <ul className="flex flex-col">
          {here.map((move) => (
            <li key={move.uci} className="flex items-center gap-2 text-sm">
              <button
                type="button"
                className="flex-1 rounded-lg px-2 py-1.5 text-left hover:bg-soft"
                onClick={() => play(move.uci)}
              >
                <span className="tabular-nums">{san(move.san)}</span>{' '}
                <span className="text-xs text-muted">
                  {t(move.own ? 'repertoire.yours' : 'repertoire.theirs')}
                </span>
              </button>
              <button
                type="button"
                className="rounded-lg px-2 py-1.5 text-muted hover:bg-soft"
                aria-label={t('repertoire.remove', { move: san(move.san) })}
                title={t('repertoire.remove', { move: san(move.san) })}
                onClick={() => void remove(move)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      </section>

      {dialog}
      <HabitsPanel
        color={color}
        username={username}
        onOpen={(next) => goTo(next)}
        onRebuilt={reload}
        onDismissed={() => setDismissed((n) => n + 1)}
      />
      {idea && (
        <IdeaCard
          key={idea.id}
          idea={idea}
          fen={fen}
          history={steps.map((s) => s.san)}
          color={color}
        />
      )}
      <ExplorerPanel
        fen={fen}
        color={color}
        player={username}
        rating={rating}
        onRating={setRating}
        prepared={prepared}
        onPlay={play}
      />
      <CoveragePanel
        state={coverage}
        gaps={gaps}
        onCheck={checkCoverage}
        onPrepare={(next) => goTo(next)}
      />
      <BookPanel color={color} size={moves?.length ?? 0} />
      <ImportPanel color={color} onImported={reload} />
      <Link to="/openings/traps" search={{ side: 'set' }} className={`${button} text-center`}>
        {t('traps.link')}
      </Link>
    </BoardLayout>
  );
}
