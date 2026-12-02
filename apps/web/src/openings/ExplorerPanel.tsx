import {
  gamesIn,
  RATING_BUCKETS,
  type ExplorerPosition,
  type RepertoireColor,
} from '@sparring/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { choice } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';
import { ApiError } from '../players/api.js';
import { fetchExplorer, type ExplorerSource } from './api.js';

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
  | { kind: 'error'; busy: boolean };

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
      .catch((err: unknown) =>
        settle({ kind: 'error', busy: err instanceof ApiError && err.status === 503 }),
      );
    return () => {
      live = false;
    };
  }, [request, source, fen, rating, player, color]);

  const total = state.kind === 'ready' ? gamesIn(state.position) : 0;

  return (
    <section
      aria-label={t('repertoire.explorer.title')}
      className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">{t('repertoire.explorer.title')}</h2>
        {source === 'lichess' && (
          <label className="ml-auto flex items-center gap-1 text-xs text-stone-500">
            {t('repertoire.explorer.rating')}
            <select
              value={rating}
              onChange={(event) => onRating(Number(event.target.value))}
              className="rounded border border-stone-300 bg-transparent px-1 py-0.5 dark:border-stone-700"
            >
              {RATING_BUCKETS.map((bucket) => (
                <option key={bucket} value={bucket}>
                  {bucket === 0 ? '< 1000' : `${bucket}+`}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1" role="group">
        {SOURCES.map((value) => (
          <button
            key={value}
            type="button"
            className={`${choice} px-1 py-1 text-xs`}
            aria-pressed={source === value}
            onClick={() => setSource(value)}
          >
            {t(`repertoire.explorer.${value}`)}
          </button>
        ))}
      </div>
      {state.kind === 'loading' && <p className="text-sm text-stone-500">…</p>}
      {state.kind === 'error' && (
        <p className="text-sm text-stone-500">
          {t(state.busy ? 'repertoire.explorer.busy' : 'repertoire.explorer.unavailable')}
        </p>
      )}
      {state.kind === 'ready' && state.position.opening && (
        <p className="text-xs text-stone-500">
          {state.position.opening.eco} · {state.position.opening.name}
        </p>
      )}
      {state.kind === 'ready' && total === 0 && (
        <p className="text-sm text-stone-500">{t('repertoire.explorer.empty')}</p>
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
                    className="grid w-full grid-cols-[3.5rem_3rem_1fr] items-center gap-2 rounded px-1 py-1 text-left text-sm hover:bg-stone-200 dark:hover:bg-stone-800"
                  >
                    <span className="font-mono">
                      {san(move.san)}
                      {prepared.has(move.uci) && (
                        <span
                          className="ml-1 text-emerald-600"
                          title={t('repertoire.explorer.inRepertoire')}
                        >
                          ✓
                        </span>
                      )}
                    </span>
                    <span className="text-right text-xs text-stone-500">
                      {Math.round((100 * games) / total)} %
                    </span>
                    <span
                      className="flex h-3 overflow-hidden rounded-sm border border-stone-300 dark:border-stone-600"
                      title={t('repertoire.explorer.games', { count: games })}
                    >
                      <span className="bg-white" style={{ width: pct(move.white) }} />
                      <span className="bg-stone-400" style={{ width: pct(move.draws) }} />
                      <span className="bg-stone-800" style={{ width: pct(move.black) }} />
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
