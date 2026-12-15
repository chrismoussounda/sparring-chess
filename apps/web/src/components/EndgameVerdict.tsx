import { useTranslation } from 'react-i18next';
import {
  verdictSentences,
  type EndgameTask,
  type MoveVerdict,
  type ReplyVerdict,
} from '../endgames/trainer.js';
import type { ExplainKind } from '../endgames/useEndgameCoach.js';
import { useSan } from '../i18n/useSan.js';
import { CoachText } from './CoachText.js';
import { Disclosure } from './controls/Disclosure.js';
import { PreviewLine } from './PreviewLine.js';
import { button } from './ui.js';

export function EndgameVerdict({
  goal,
  verdict,
  reply,
  busy,
  onExplain,
}: {
  goal: EndgameTask['goal'];
  verdict: MoveVerdict | null;
  reply: ReplyVerdict | null;
  busy: boolean;
  onExplain: (kind: ExplainKind, fen: string, move: string) => void;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const parts = [
    { fen: verdict?.fen, said: verdictSentences(goal, verdict, null) },
    { fen: reply?.fen, said: verdictSentences(goal, null, reply) },
  ].filter((part) => part.fen !== undefined && part.said.length > 0);
  if (parts.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>
        {parts.map(({ fen, said }, i) => (
          <span key={i}>
            {i > 0 && ' '}
            <CoachText
              text={said
                .map(({ key, move, count }) =>
                  t(`endgames.verdict.${key}`, { move: move && san(move), count }),
                )
                .join(' ')}
              fens={[fen!]}
            />
          </span>
        ))}
      </p>
      <div className="flex flex-wrap gap-2">
        {verdict && (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => onExplain('mine', verdict.fen, verdict.san)}
          >
            {t('endgames.coach.explain', { move: san(verdict.san) })}
          </button>
        )}
        {reply && (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => onExplain('theirs', reply.fen, reply.san)}
          >
            {t('endgames.coach.explain', { move: san(reply.san) })}
          </button>
        )}
      </div>
      {verdict?.line && (
        <Disclosure
          key={verdict.fen}
          summary={t('endgames.verdict.line')}
          className="rounded-2xl border border-line bg-surface px-4 py-3"
        >
          <p className="mt-2 font-medium text-ink tabular-nums">
            <PreviewLine fen={verdict.fen} sans={verdict.line} />
          </p>
        </Disclosure>
      )}
    </div>
  );
}
