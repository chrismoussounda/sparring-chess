import type { CoachLevel, CoachMessage, PlayedMove } from '@sparring/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import { useSpeak } from '../voice/useSpeech.js';
import { AskCoach } from './AskCoach.js';
import { CoachText } from './CoachText.js';
import { moveLabel } from '../games/moveNumber.js';

type Draft = Omit<CoachMessage, 'source'>;

interface Props {
  level: CoachLevel;
  comments: CoachMessage[];
  drafts: Record<string, Draft>;
  moves: PlayedMove[];
  startFen: string;
  ply: number;
  onAsk: (question: string) => void;
  askDisabled?: boolean;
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
  const positions = (last: number) =>
    [last, last - 1, last - 2]
      .filter((p) => p >= 0)
      .map((p) => (p === 0 ? startFen : (moves[p - 1]?.fenAfter ?? startFen)));
  const commentFens = (at: number) => [positions(at - 1)[0]!, ...positions(at)];
  // An answer does not say which position it is about: the one on the board when it was asked.
  const [askedAt, setAskedAt] = useState<Record<string, number>>({});
  const asked = (question: string) => {
    setAskedAt((all) => ({ ...all, [question]: ply }));
    onAsk(question);
  };
  const fensOf = (question: string) => positions(askedAt[question] ?? ply);
  const answers = [
    ...comments
      .filter((c) => c.ply === null && c.question !== null)
      .map((c) => ({
        id: c.id,
        question: c.question!,
        text: c.text,
        pending: false,
        fens: fensOf(c.question!),
      })),
    ...Object.values(drafts)
      .filter((d) => d.ply === null && d.question !== null)
      .map((d) => ({
        id: d.id,
        question: d.question!,
        text: d.text,
        pending: true,
        fens: fensOf(d.question!),
      })),
  ];

  return (
    <section
      aria-label={t('coach.title')}
      className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
    >
      <div aria-live="polite" className="flex flex-col gap-1 text-sm">
        <h2 className="text-xs font-semibold tracking-wider text-warn-ink uppercase">
          {shown
            ? t('coach.on', { move: moveLabel(moves, shown.ply!, startFen, san) })
            : t('coach.title')}
        </h2>
        {shown?.question && (
          <p className="text-muted italic">{t('reason.said', { reason: shown.question })}</p>
        )}
        <p className="whitespace-pre-line">
          {shown ? (
            shown.text ? (
              // A comment is mostly about what to play instead, so the position before comes first.
              <CoachText text={shown.text} fens={commentFens(shown.ply!)} />
            ) : (
              t('coach.thinking')
            )
          ) : (
            t(`coach.idle.${level}`)
          )}
        </p>
      </div>
      <AskCoach answers={answers} onAsk={asked} disabled={askDisabled} />
    </section>
  );
}
