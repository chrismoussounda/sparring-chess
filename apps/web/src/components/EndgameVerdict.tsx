import { useTranslation } from 'react-i18next';
import {
  verdictSentences,
  type EndgameTask,
  type MoveVerdict,
  type ReplyVerdict,
} from '../endgames/trainer.js';
import { useSan } from '../i18n/useSan.js';
import { numberedSans } from '../openings/numbered.js';
import { Disclosure } from './controls/Disclosure.js';

export function EndgameVerdict({
  goal,
  verdict,
  reply,
}: {
  goal: EndgameTask['goal'];
  verdict: MoveVerdict | null;
  reply: ReplyVerdict | null;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const said = verdictSentences(goal, verdict, reply);
  if (said.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>
        {said
          .map(({ key, move, count }) =>
            t(`endgames.verdict.${key}`, { move: move && san(move), count }),
          )
          .join(' ')}
      </p>
      {verdict?.line && (
        <Disclosure
          key={verdict.fen}
          summary={t('endgames.verdict.line')}
          className="rounded-2xl border border-line bg-surface px-4 py-3"
        >
          <p className="mt-2 font-medium text-ink tabular-nums">
            {numberedSans(verdict.fen, verdict.line.map(san))}
          </p>
        </Disclosure>
      )}
    </div>
  );
}
