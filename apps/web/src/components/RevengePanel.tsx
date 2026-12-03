import {
  parseUci,
  positionKey,
  type RevengeTarget,
  type RevengeView,
  type Side,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import { useShare } from '../i18n/useShare.js';
import { routineAt, type RoutineStart } from '../thinking/routine.js';
import { Board } from './board/Board.js';
import { primaryButton } from './ui.js';

const card = 'flex flex-col gap-2 rounded-md border px-3 py-2 text-sm';

export interface RevengePanelProps {
  revenge: RevengeView;
  over: boolean;
  startFen: string;
  moves: readonly string[];
  onJump: () => void;
  /** Opens the thinking routine; `help` when it is used during the pause, before answering. */
  onThink: (start: RoutineStart, help: boolean) => void;
}

export function RevengePanel({
  revenge,
  over,
  startFen,
  moves,
  onJump,
  onThink,
}: RevengePanelProps) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const share = useShare();
  const { target, pause, result, left } = revenge;
  if (!target) return null;
  // Texts that differ for a common mistake at the player's level live under `revenge.pitfall`.
  const own = target.kind === 'pitfall' ? 'revenge.pitfall' : 'revenge';
  const past =
    target.kind === 'mistake'
      ? {
          opponent: target.opponent,
          date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(
            new Date(target.playedAt),
          ),
          move: san(target.move),
        }
      : { move: san(target.move), share: share(target.share), rating: target.rating };

  if (result?.outcome === 'fixed')
    return (
      <div className={`${card} border-emerald-500 dark:border-emerald-700`} aria-live="polite">
        <p className="font-semibold">{t(`${own}.fixed.title`)}</p>
        <p>{t(`${own}.fixed.text`, { ...past, played: san(result.played) })}</p>
        {result.helped && <p className="text-stone-500">{t('revenge.helped')}</p>}
      </div>
    );

  if (result) {
    const now = positionBefore(startFen, moves, result.ply);
    const idea = ideaOf(t, target);
    return (
      <div className={`${card} border-red-400 dark:border-red-700`} aria-live="polite">
        <p className="font-semibold">
          {result.played === target.move
            ? t(`${own}.repeated.same`, past)
            : t('revenge.repeated.other', { played: san(result.played) })}
        </p>
        <p>
          {idea && t(`${own}.repeated.${idea.kind}`, { ...past, idea: idea.name })}{' '}
          {t('revenge.repeated.best', { best: san(target.best) })}
        </p>
        {now && positionKey(now) !== positionKey(target.fen) && (
          <div className="grid grid-cols-2 gap-2">
            <MiniBoard
              label={t(`${own}.then`, past)}
              fen={target.fen}
              move={target.move}
              color={target.color}
            />
            <MiniBoard
              label={t('revenge.now')}
              fen={now}
              move={result.played}
              color={target.color}
            />
          </div>
        )}
        <button
          type="button"
          className={primaryButton}
          onClick={() => onThink(routineAt(startFen, moves, result.ply - 1), false)}
        >
          {t('revenge.walk')}
        </button>
      </div>
    );
  }

  if (pause && !over)
    return (
      <div className={`${card} border-amber-400 dark:border-amber-600`} aria-live="polite">
        <p className="font-semibold">{t(`${own}.pause.title`)}</p>
        <p>{t(`${own}.pause.text`, past)}</p>
        <p className="text-stone-500">{t('revenge.pause.clock')}</p>
        <button
          type="button"
          className="self-start text-sm underline underline-offset-2"
          onClick={() => onThink(routineAt(startFen, moves, moves.length), true)}
        >
          {t('revenge.help')}
        </button>
      </div>
    );

  if (left !== null && !over)
    return (
      <div className={`${card} border-stone-300 dark:border-stone-700`}>
        <p>{t(`${own}.left`, past)}</p>
        <p className="text-stone-500">{t(`${own}.jumpHint`)}</p>
        <button type="button" className={primaryButton} onClick={onJump}>
          {t('revenge.jump')}
        </button>
      </div>
    );

  return (
    <p className="text-sm text-stone-500" aria-live="polite">
      {t(over ? `${own}.notReached` : `${own}.steering`, past)}
    </p>
  );
}

function MiniBoard({
  label,
  fen,
  move,
  color,
}: {
  label: string;
  fen: string;
  move: string;
  color: Side;
}) {
  const chess = new Chess(fen);
  const played = (() => {
    try {
      return chess.move(move);
    } catch {
      return null;
    }
  })();
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-xs text-stone-500">{label}</figcaption>
      <Board
        fen={fen}
        orientation={color}
        turn={color}
        dests={new Map()}
        check={false}
        shapes={played ? [{ orig: played.from, dest: played.to, brush: 'red' }] : []}
        onMove={() => {}}
      />
    </figure>
  );
}

/** The position before the player's move at `ply` (1-based). */
function positionBefore(startFen: string, moves: readonly string[], ply: number): string | null {
  try {
    const chess = new Chess(startFen);
    for (const uci of moves.slice(0, ply - 1)) chess.move(parseUci(uci));
    return chess.fen();
  } catch {
    return null;
  }
}

/** The first motif with a plain-words name: what the old move allowed, else what it missed. */
function ideaOf(t: TFunction, target: RevengeTarget) {
  for (const kind of ['allowed', 'missed'] as const)
    for (const motif of target[kind]) {
      const name = t(`ideas.${motif}`, { defaultValue: '' });
      if (name) return { kind, name };
    }
  return null;
}
