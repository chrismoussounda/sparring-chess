import {
  gamesIn,
  RATING_BUCKETS,
  type ExplorerPosition,
  type RepertoireColor,
} from '@sparring/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '../components/controls/Select.js';
import { Segmented } from '../components/controls/Segmented.js';
import { eyebrow } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';
import { fetchExplorer, type ExplorerSource } from './api.js';
import { ExplorerError } from './ExplorerError.js';
import { explorerFailure, type ExplorerFailure } from './explorerFailure.js';

const SOURCES: ExplorerSource[] = ['lichess', 'masters', 'player'];
const MIN_SHOWN = 0.005;
const MAX_SHOWN = 12;

interface Props {
  fen: string;
  color: RepertoireColor;
  player: string;
  rating: number;
  onRating: (rating: number) => void;
  prepared: Set<string>;
  onPlay: (uci: string) => void;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; position: ExplorerPosition }
  | { kind: 'error'; reason: ExplorerFailure };

export function ExplorerPanel({ fen, color, player, rating, onRating, prepared, onPlay }: Props) {
  const { t } = useTranslation();
  const san = useSan();
  const [source, setSource] = useState<ExplorerSource>('lichess');
  const request = [source, fen, rating, player, color].join('|');
  const [answer, setAnswer] = useState<{ request: string; state: State } | null>(null);
  const state: State = answer?.request === request ? answer.state : { kind: 'loading' };

  useEffect(() => {
    let live = true;
    const settle = (next: State) => live && setAnswer({ request, state: next });
    fetchExplorer(source, fen, { rating, player, color })
      .then((position) => settle({ kind: 'ready', position }))
      .catch((err: unknown) => settle({ kind: 'error', reason: explorerFailure(err) }));
    return () => {
      live = false;
    };
  }, [request, source, fen, rating, player, color]);

  const total = state.kind === 'ready' ? gamesIn(state.position) : 0;

  return (
    <section
      aria-label={t('repertoire.explorer.title')}
      className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className={eyebrow}>{t('repertoire.explorer.title')}</h2>
        {source === 'lichess' && (
          <div className="ml-auto flex items-center gap-1.5 text-xs text-muted">
            {t('repertoire.explorer.rating')}
            <Select
              size="sm"
              label={t('repertoire.explorer.rating')}
              value={rating}
              options={RATING_BUCKETS.map((bucket) => ({
                value: bucket,
                label: bucket === 0 ? '< 1000' : `${bucket}+`,
              }))}
              onChange={onRating}
            />
          </div>
        )}
      </div>
      <Segmented
        label={t('repertoire.explorer.title')}
        size="sm"
        value={source}
        options={SOURCES.map((value) => ({ value, label: t(`repertoire.explorer.${value}`) }))}
        onChange={setSource}
      />
      {state.kind === 'loading' && <p className="text-sm text-muted">…</p>}
      {state.kind === 'error' && (
        <ExplorerError reason={state.reason} failed={t('repertoire.explorer.unavailable')} />
      )}
      {state.kind === 'ready' && state.position.opening && (
        <p className="text-xs text-muted">
          {state.position.opening.eco} · {state.position.opening.name}
        </p>
      )}
      {state.kind === 'ready' && total === 0 && (
        <p className="text-sm text-muted">{t('repertoire.explorer.empty')}</p>
      )}
      {state.kind === 'ready' && total > 0 && (
        <ul className="flex flex-col">
          {state.position.moves
            .filter((move) => gamesIn(move) / total >= MIN_SHOWN)
            .slice(0, MAX_SHOWN)
            .map((move) => {
              const games = gamesIn(move);
              const pct = (n: number) => `${(100 * n) / games}%`;
              return (
                <li key={move.uci}>
                  <button
                    type="button"
                    onClick={() => onPlay(move.uci)}
                    className="grid w-full grid-cols-[3.5rem_3rem_1fr] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-soft"
                  >
                    <span className="tabular-nums">
                      {san(move.san)}
                      {prepared.has(move.uci) && (
                        <span
                          className="ml-1 text-accent"
                          title={t('repertoire.explorer.inRepertoire')}
                        >
                          ✓
                        </span>
                      )}
                    </span>
                    <span className="text-right text-xs text-muted">
                      {Math.round((100 * games) / total)} %
                    </span>
                    <span
                      className="flex h-3 overflow-hidden rounded-sm border border-line"
                      title={t('repertoire.explorer.games', { count: games })}
                    >
                      <span className="bg-white-side" style={{ width: pct(move.white) }} />
                      <span className="bg-draw-side" style={{ width: pct(move.draws) }} />
                      <span className="bg-black-side" style={{ width: pct(move.black) }} />
                    </span>
                  </button>
                </li>
              );
            })}
        </ul>
      )}
    </section>
  );
}
