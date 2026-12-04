import { positionKey, type RevengeTarget, type RevengeView, type Side } from '@sparring/shared';
import { Chess } from 'chess.js';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import { useShare } from '../i18n/useShare.js';
import { routineAt, routineAtPosition, type RoutineStart } from '../thinking/routine.js';
import { Say } from '../voice/Say.js';
import { sentences } from '../voice/spoken.js';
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

  if (result?.outcome === 'fixed') {
    const title = t(`${own}.fixed.title`);
    const text = t(`${own}.fixed.text`, { ...past, played: san(result.played) });
    return (
      <div className={`${card} border-emerald-500 dark:border-emerald-700`} aria-live="polite">
        <Say
          channel="feedback"
          text={sentences([title, text, result.helped && t('revenge.helped')])}
        />
        <p className="font-semibold">{title}</p>
        <p>{text}</p>
        {result.helped && <p className="text-stone-500">{t('revenge.helped')}</p>}
      </div>
    );
  }

  if (result) {
    const now = result.fen;
    const idea = ideaOf(t, target);
    const title =
      result.played === target.move
        ? t(`${own}.repeated.same`, past)
        : t('revenge.repeated.other', { played: san(result.played) });
    const ideaText = idea && t(`${own}.repeated.${idea.kind}`, { ...past, idea: idea.name });
    const best = t('revenge.repeated.best', { best: san(target.best) });
    return (
      <div className={`${card} border-red-400 dark:border-red-700`} aria-live="polite">
        <Say channel="feedback" text={sentences([title, ideaText, best])} />
        <p className="font-semibold">{title}</p>
        <p>
          {ideaText} {best}
        </p>
        {positionKey(now) !== positionKey(target.fen) && (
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
          onClick={() => onThink(routineAtPosition(startFen, moves, result.ply - 1, now), false)}
        >
          {t('revenge.walk')}
        </button>
      </div>
    );
  }

  if (pause && !over)
    return (
      <div className={`${card} border-amber-400 dark:border-amber-600`} aria-live="polite">
        <Say
          channel="feedback"
          text={sentences([t(`${own}.pause.title`), t(`${own}.pause.text`, past)])}
        />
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

/** The first motif with a plain-words name: what the old move allowed, else what it missed. */
function ideaOf(t: TFunction, target: RevengeTarget) {
  for (const kind of ['allowed', 'missed'] as const)
    for (const motif of target[kind]) {
      const name = t(`ideas.${motif}`, { defaultValue: '' });
      if (name) return { kind, name };
    }
  return null;
}
