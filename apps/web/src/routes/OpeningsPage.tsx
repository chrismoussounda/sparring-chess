import {
  isPromotionMove,
  legalDests,
  sideOf,
  type RepertoireColor,
  type RepertoireMove,
} from '@sparring/shared';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import type { Square } from 'chess.js';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from '../components/board/Board.js';
import { PromotionDialog, type PromotionPiece } from '../components/board/PromotionDialog.js';
import { PageHeader } from '../components/PageHeader.js';
import { button, choice, primaryButton } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';
import { addLine, fetchCoverage, fetchRepertoire, removeMove } from '../openings/api.js';
import { BookPanel } from '../openings/BookPanel.js';
import { CoveragePanel, type CoverageState } from '../openings/CoveragePanel.js';
import { DrillLinks } from '../openings/DrillLinks.js';
import { useDue } from '../openings/useDue.js';
import { ExplorerPanel } from '../openings/ExplorerPanel.js';
import { IdeaCard } from '../openings/IdeaCard.js';
import { ImportPanel } from '../openings/ImportPanel.js';
import {
  gapInSection,
  ideaOnLine,
  lineSaved,
  movesAt,
  SECTION_LINES,
  sectionOf,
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
      <main className="mx-auto flex max-w-md md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
        <PageHeader title={t('repertoire.title')} />
        <p className="text-sm">{t('repertoire.needPlayer')}</p>
        <Link to="/" className={`${primaryButton} text-center`}>
          {t('repertoire.home')}
        </Link>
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

/** The `line` search param, kept up to its last legal move. */
function startLine(param: string): string[] {
  const moves = param.split(',');
  const { steps } = walkLine(moves);
  return moves.slice(0, steps.length);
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
  const [moves, setMoves] = useState<RepertoireMove[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [line, setLine] = useState<string[]>(start ?? (color === 'black' ? SECTION_LINES.e4 : []));
  const [ply, setPly] = useState(start ? start.length : color === 'black' ? 1 : 0);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<RepertoireMove[] | null>(null);
  const [coverage, setCoverage] = useState<CoverageState>({ kind: 'idle' });
  const [rating, setRating] = usePlayerRating(username);
  const due = useDue(moves);

  const reload = useCallback(() => {
    fetchRepertoire(color)
      .then((view) => {
        setMoves(view.moves);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true));
  }, [color]);

  useEffect(() => reload(), [reload]);

  const current = line.slice(0, ply);
  const { chess, steps } = walkLine(current);
  const fen = chess.fen();
  const here = moves ? movesAt(moves, fen) : [];
  const prepared = new Set(here.map((move) => move.uci));
  const saved = moves !== null && lineSaved(moves, current);
  const section = sectionOf(current);
  const last = steps.at(-1);
  const idea = ideaOnLine(current);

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
          setMoves(result.view.moves);
          setConflict(null);
        } else setConflict(result.replaced);
      })
      .catch(() => setLoadFailed(true))
      .finally(() => setSaving(false));
  };

  const remove = (move: RepertoireMove) => {
    removeMove(color, move)
      .then((view) => setMoves(view.moves))
      .catch(() => setLoadFailed(true));
  };

  const checkCoverage = () => {
    setCoverage({ kind: 'loading' });
    fetchCoverage(color, rating)
      .then((result) => setCoverage({ kind: 'ready', coverage: result }))
      .catch((err: unknown) =>
        setCoverage({ kind: 'error', busy: err instanceof ApiError && err.status === 503 }),
      );
  };

  const gaps =
    coverage.kind === 'ready'
      ? coverage.coverage.gaps.filter((gap) => gapInSection(gap, color, section)).slice(0, 12)
      : [];

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl md:max-w-none md:px-8 flex-col gap-4 px-4 py-4 md:flex-row md:items-start">
      <div className="flex w-full flex-col gap-3 md:sticky md:top-4 md:max-w-[min(80vh,640px)]">
        <div className="md:hidden">
          <PageHeader title={t('repertoire.title')} />
        </div>
        <div className="relative">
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
        </div>
        <nav
          aria-label={t('repertoire.line')}
          className="flex flex-wrap items-center gap-1 text-sm"
        >
          <button
            type="button"
            className="rounded px-1.5 py-0.5 hover:bg-stone-200 aria-[current=step]:bg-stone-800 aria-[current=step]:text-stone-50 dark:hover:bg-stone-800"
            aria-current={ply === 0 ? 'step' : undefined}
            onClick={() => setPly(0)}
          >
            {t('repertoire.start')}
          </button>
          {walkLine(line).steps.map((step, i) => (
            <button
              key={i}
              type="button"
              className={`rounded px-1.5 py-0.5 tabular-nums hover:bg-stone-200 aria-[current=step]:bg-stone-800 aria-[current=step]:text-stone-50 dark:hover:bg-stone-800 dark:aria-[current=step]:bg-stone-200 dark:aria-[current=step]:text-stone-900 ${i >= ply ? 'text-stone-400' : ''}`}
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
            <p className="self-center text-center text-sm text-emerald-700 dark:text-emerald-400">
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
        {conflict && (
          <div
            role="alertdialog"
            aria-label={t('repertoire.replace')}
            className="flex flex-col gap-2 rounded-md border border-amber-400 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950"
          >
            <p>
              {t('repertoire.replaceQuestion', {
                moves: conflict.map((move) => san(move.san)).join(', '),
              })}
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
        )}
      </div>

      <aside className="flex w-full flex-col gap-3 md:w-80">
        <div className="hidden md:block">
          <PageHeader title={t('repertoire.title')} />
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('repertoire.color')}>
          {(['white', 'black'] as RepertoireColor[]).map((value) => (
            <button
              key={value}
              type="button"
              className={choice}
              aria-pressed={color === value}
              onClick={() => void navigate({ search: { color: value } })}
            >
              {t(`repertoire.colors.${value}`)}
            </button>
          ))}
        </div>
        {due && <DrillLinks color={color} counts={due[color]} />}
        {color === 'black' && (
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('repertoire.section')}>
            {SECTIONS.map((value) => (
              <button
                key={value}
                type="button"
                className={`${choice} px-1`}
                aria-pressed={section === value}
                onClick={() => goTo(SECTION_LINES[value])}
              >
                {t(`repertoire.sections.${value}`)}
              </button>
            ))}
          </div>
        )}
        {loadFailed && <p className="text-sm text-red-600">{t('repertoire.failed')}</p>}

        <section
          aria-label={t('repertoire.here')}
          className="flex flex-col gap-1 rounded-md border border-stone-300 p-3 dark:border-stone-700"
        >
          <h2 className="text-sm font-semibold">{t('repertoire.here')}</h2>
          {moves !== null && here.length === 0 && (
            <p className="text-sm text-stone-500">{t('repertoire.none')}</p>
          )}
          <ul className="flex flex-col">
            {here.map((move) => (
              <li key={move.uci} className="flex items-center gap-2 text-sm">
                <button
                  type="button"
                  className="flex-1 rounded px-1 py-1 text-left hover:bg-stone-200 dark:hover:bg-stone-800"
                  onClick={() => play(move.uci)}
                >
                  <span className="tabular-nums">{san(move.san)}</span>{' '}
                  <span className="text-xs text-stone-500">
                    {t(move.own ? 'repertoire.yours' : 'repertoire.theirs')}
                  </span>
                </button>
                <button
                  type="button"
                  className="rounded px-2 py-1 text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800"
                  aria-label={t('repertoire.remove', { move: san(move.san) })}
                  title={t('repertoire.remove', { move: san(move.san) })}
                  onClick={() => remove(move)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>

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
      </aside>
    </main>
  );
}
