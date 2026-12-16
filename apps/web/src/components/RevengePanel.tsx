import { goalReached, positionKey, type RevengeView, type Side } from '@sparring/shared';
import { Chess } from 'chess.js';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import { useShare } from '../i18n/useShare.js';
import { routineAt, routineAtPosition, type RoutineStart } from '../thinking/routine.js';
import { CoachText } from './CoachText.js';
import { Say } from '../voice/Say.js';
import { sentences } from '../voice/spoken.js';
import { Board } from './board/Board.js';
import { primaryButton } from './ui.js';
import { ideaOf } from '../play/revengeIdea.js';
import { verdictShown } from '../play/revengeVerdict.js';

const card = 'flex flex-col gap-2 rounded-md border px-3 py-2 text-sm';

export interface RevengePanelProps {
  revenge: RevengeView;
  over: boolean;
  startFen: string;
  moves: readonly string[];
  outcome?: 'win' | 'draw' | 'loss';
  onJump: () => void;
  /** Opens the thinking routine; `help` when it is used during the pause, before answering. */
  onThink: (start: RoutineStart, help: boolean) => void;
}

export function RevengePanel(props: RevengePanelProps) {
  const { t } = useTranslation();
  const { target, pause, result } = props.revenge;
  const goal = target?.kind === 'mistake' ? target.goal : null;
  const reached = !!(pause || result);
  return (
    <>
      <RevengeCard {...props} />
      {goal && reached && (
        <p className="rounded-xl border border-line px-3 py-2 text-sm" aria-live="polite">
          {props.outcome
            ? t(
                goalReached(goal, props.outcome)
                  ? `revenge.goal.reached.${goal}`
                  : `revenge.goal.missed.${goal}`,
              )
            : t(`revenge.goal.${goal}`)}
        </p>
      )}
    </>
  );
}

function RevengeCard({ revenge, over, startFen, moves, onJump, onThink }: RevengePanelProps) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const share = useShare();
  const { target, pause, result, left } = revenge;
  if (!target || (result && !verdictShown(result, moves.length, over))) return null;
  const fens = result ? [target.fen, result.fen] : [target.fen];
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
      <div className={`${card} border-accent`} aria-live="polite">
        <Say
          channel="feedback"
          text={sentences([title, text, result.helped && t('revenge.helped')])}
        />
        <p className="font-semibold">{title}</p>
        <p>
          <CoachText text={text} fens={fens} />
        </p>
        {result.helped && <p className="text-muted">{t('revenge.helped')}</p>}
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
      <div className={`${card} border-danger`} aria-live="polite">
        <Say channel="feedback" text={sentences([title, ideaText, best])} />
        <p className="font-semibold">
          <CoachText text={title} fens={fens} />
        </p>
        <p>
          <CoachText text={`${ideaText ? `${ideaText} ` : ''}${best}`} fens={fens} />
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
      <div className={`${card} border-warn-ink`} aria-live="polite">
        <Say
          channel="feedback"
          text={sentences([t(`${own}.pause.title`), t(`${own}.pause.text`, past)])}
        />
        <p className="font-semibold">{t(`${own}.pause.title`)}</p>
        <p>
          <CoachText text={t(`${own}.pause.text`, past)} fens={fens} />
        </p>
        <p className="text-muted">{t('revenge.pause.clock')}</p>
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
      <div className={card}>
        <p>
          <CoachText text={t(`${own}.left`, past)} fens={fens} />
        </p>
        <p className="text-muted">{t(`${own}.jumpHint`)}</p>
        <button type="button" className={primaryButton} onClick={onJump}>
          {t('revenge.jump')}
        </button>
      </div>
    );

  if (pause) return null;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted" aria-live="polite">
        <CoachText text={t(over ? `${own}.notReached` : `${own}.steering`, past)} fens={fens} />
      </p>
      {!over && (
        <button
          type="button"
          className="self-start text-sm underline underline-offset-2"
          onClick={onJump}
        >
          {t('revenge.jump')}
        </button>
      )}
    </div>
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
      <figcaption className="text-xs text-muted">{label}</figcaption>
      <Board
        still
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
