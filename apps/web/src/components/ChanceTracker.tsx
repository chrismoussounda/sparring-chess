import type { OpportunityView } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { deriveGame } from '../game/derive.js';
import { motifName } from '../i18n/motifs.js';
import { useSan } from '../i18n/useSan.js';
import { routineAt, type RoutineStart } from '../thinking/routine.js';
import { CoachText } from './CoachText.js';
import { button } from './ui.js';

interface Props {
  chances: OpportunityView[];
  startFen: string;
  moves: readonly string[];
  onPlayFrom: (fen: string) => void;
  onThink: (start: RoutineStart) => void;
}

/** How many of the opponent's gifts the player took, by theme, and the ones they let go. */
export function ChanceTracker({ chances, startFen, moves, onPlayFrom, onThink }: Props) {
  const { t } = useTranslation();
  const san = useSan();
  if (chances.length === 0) {
    return <p className="text-sm text-muted">{t('chances.none')}</p>;
  }
  const taken = chances.filter((c) => c.taken).length;
  const themes = new Map<string, { offered: number; taken: number }>();
  for (const c of chances) {
    const theme = themes.get(c.theme) ?? { offered: 0, taken: 0 };
    theme.offered++;
    if (c.taken) theme.taken++;
    themes.set(c.theme, theme);
  }
  const missed = chances.filter((c) => c.taken === false);
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-soft px-3 py-2 text-sm text-soft-ink">
      <p className="font-semibold">{t('chances.total', { count: chances.length, taken })}</p>
      <p>
        {[...themes]
          .map(([theme, n]) => `${motifName(t, theme)} ${n.taken}/${n.offered}`)
          .join(' · ')}
      </p>
      {missed.map((c) => (
        <div key={c.ply} className="flex flex-col gap-1">
          <p className="text-muted">
            <CoachText
              text={t('chances.missed', { move: san(c.move), reply: san(c.reply) })}
              fens={[deriveGame(startFen, moves.slice(0, c.ply - 1), null).fen]}
            />
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={button}
              onClick={() => onThink(routineAt(startFen, moves, c.ply))}
            >
              {t('chances.think')}
            </button>
            <button
              type="button"
              className={button}
              onClick={() => onPlayFrom(deriveGame(startFen, moves.slice(0, c.ply), null).fen)}
            >
              {t('play.fromHere')}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
