import type { CoachLevel, CoachMessage, PlayedMove } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import { useSpeak } from '../voice/useSpeech.js';
import { AskCoach } from './AskCoach.js';

type Draft = Omit<CoachMessage, 'source'>;

interface Props {
  level: CoachLevel;
  comments: CoachMessage[];
  drafts: Record<string, Draft>;
  moves: PlayedMove[];
  startFen: string;
  /** The ply shown on the board. */
  ply: number;
  onAsk: (question: string) => void;
  askDisabled?: boolean;
}

function moveLabel(moves: PlayedMove[], ply: number, startFen: string, san: (s: string) => string) {
  const move = moves[ply - 1];
  if (!move) return '';
  const [, turn, , , , fullmove = '1'] = startFen.split(' ');
  const index = ply - 1 + (turn === 'b' ? 1 : 0);
  const number = Number(fullmove) + Math.floor(index / 2);
  return index % 2 === 0 ? `${number}. ${san(move.san)}` : `${number}… ${san(move.san)}`;
}

export function CoachPanel({
  level,
  comments,
  drafts,
  moves,
  startFen,
  ply,
  onAsk,
  askDisabled,
}: Props) {
  const { t } = useTranslation();
  const san = useSan();
  const moveComments: Draft[] = [
    ...comments.filter((c) => c.ply !== null),
    ...Object.values(drafts).filter((d) => d.ply !== null),
  ];
  const shown = moveComments
    .filter((c) => (c.ply ?? 0) <= ply)
    .sort((a, b) => (a.ply ?? 0) - (b.ply ?? 0))
    .at(-1);
  const newest = comments
    .filter((c) => c.ply !== null)
    .reduce<CoachMessage | undefined>(
      (last, c) => (!last || c.ply! >= last.ply! ? c : last),
      undefined,
    );
  useSpeak(newest?.text, { channel: 'move', skipInitial: true });
  const answers = [
    ...comments
      .filter((c) => c.question !== null)
      .map((c) => ({ id: c.id, question: c.question!, text: c.text, pending: false })),
    ...Object.values(drafts)
      .filter((d) => d.question !== null)
      .map((d) => ({ id: d.id, question: d.question!, text: d.text, pending: true })),
  ];

  return (
    <section
      aria-label={t('coach.title')}
      className="flex flex-col gap-3 rounded-md border border-sky-300 bg-sky-50 px-3 py-2 dark:border-sky-800 dark:bg-sky-950"
    >
      <div aria-live="polite" className="flex flex-col gap-1 text-sm">
        <h2 className="text-sm font-semibold text-sky-800 dark:text-sky-300">
          {shown
            ? t('coach.on', { move: moveLabel(moves, shown.ply!, startFen, san) })
            : t('coach.title')}
        </h2>
        <p className="whitespace-pre-line">
          {shown ? shown.text || t('coach.thinking') : t(`coach.idle.${level}`)}
        </p>
      </div>
      <AskCoach answers={answers} onAsk={onAsk} disabled={askDisabled} />
    </section>
  );
}
