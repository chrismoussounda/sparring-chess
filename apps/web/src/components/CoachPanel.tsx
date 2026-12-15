import type { CoachLevel, CoachMessage, PlayedMove } from '@sparring/shared';
import { useState, type ReactNode } from 'react';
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
  /** During a game: fills the room left, and on phones shows a few lines until opened. */
  live?: boolean;
  /** The field for why the player is about to move, in place of the one for questions. */
  reason?: ReactNode;
  /** Swaps the two fields. */
  onReason?: (open: boolean) => void;
  children?: ReactNode;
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
  live = false,
  reason,
  onReason,
  children,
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

  const [open, setOpen] = useState(false);
  const opened = live && open;
  const folded = live && !open ? 'max-md:hidden' : '';

  if (level === 'off' && moveComments.length === 0 && answers.length === 0) {
    return reason || children ? (
      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-sm">
        {reason}
        {children}
      </section>
    ) : null;
  }

  return (
    <>
      {opened && (
        <div
          aria-hidden
          className="fixed inset-0 z-50 bg-black/50 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      <section
        aria-label={t('coach.title')}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        className={`flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 ${
          live ? 'md:min-h-44 md:flex-1 md:overflow-y-auto max-md:p-3' : ''
        } ${
          opened
            ? 'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:max-h-[80dvh] max-md:overflow-y-auto max-md:rounded-b-none max-md:pb-6'
            : ''
        }`}
      >
        <div aria-live="polite" className="flex flex-col gap-1 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-xs font-semibold tracking-wider text-warn-ink uppercase">
              {shown
                ? t('coach.on', { move: moveLabel(moves, shown.ply!, startFen, san) })
                : t('coach.title')}
            </h2>
            {live && (
              <button
                type="button"
                aria-expanded={open}
                className="shrink-0 text-xs font-semibold text-accent md:hidden"
                onClick={() => setOpen(!open)}
              >
                {t(open ? 'thinking.close' : 'coach.open')}
              </button>
            )}
          </div>
          {shown?.question && (
            <p className="text-muted italic">{t('reason.said', { reason: shown.question })}</p>
          )}
          <p className={`whitespace-pre-line ${live && !open ? 'max-md:line-clamp-3' : ''}`}>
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
        {children && <div className={folded}>{children}</div>}
        <div className={`mt-auto flex flex-col gap-2 ${reason ? '' : folded}`}>
          {reason}
          <div className={reason ? 'hidden' : ''}>
            <AskCoach answers={answers} onAsk={asked} disabled={askDisabled} />
          </div>
          {onReason && (
            <button
              type="button"
              className="self-start text-xs text-muted underline underline-offset-4"
              onClick={() => onReason(!reason)}
            >
              {t(reason ? 'coach.open' : 'reason.open')}
            </button>
          )}
        </div>
      </section>
    </>
  );
}
