import {
  legalDests,
  parseUci,
  routinePlan,
  scoreCandidates,
  scorePicks,
  winPercent,
  type Side,
  type ThinkingProfile,
  type ThinkingSource,
  type ThinkingStep,
} from '@sparring/shared';
import { routineAnswers } from '@sparring/tactics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { browserEngine } from '../engine/worker.js';
import { sanOf } from '../games/review.js';
import { useSan } from '../i18n/useSan.js';
import { fetchThinkingProfile, saveThinkingRun } from '../thinking/api.js';
import { forcingChips, passTurn, routineSteps, type Chip } from '../thinking/routine.js';
import { Board } from './board/Board.js';
import { Say } from '../voice/Say.js';
import { sentences } from '../voice/spoken.js';
import { button, choice, primaryButton } from './ui.js';

const DEPTH = 14;
const MAX_CANDIDATES = 3;

export interface ThinkingRoutineProps {
  source: ThinkingSource;
  /** The position to think about, the player to move. */
  fen: string;
  /** The opponent's move that led to it, when known. */
  last?: { fen: string; uci: string } | null;
  onClose: () => void;
}

interface Candidate {
  uci: string;
  /** The player's win chances after it; undefined while the engine checks it. */
  win?: number | null;
}

const circle = (square: string, brush: string): DrawShape => ({ orig: square as Key, brush });
const arrow = (uci: string, brush: string): DrawShape => ({
  orig: uci.slice(0, 2) as Key,
  dest: uci.slice(2, 4) as Key,
  brush,
});

/** Win chances of the side that just moved, from the reply's best line. */
async function winAfter(fen: string): Promise<number | null> {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 100;
  if (chess.isGameOver()) return 50;
  const analysis = await browserEngine().analyse(fen, { limit: { depth: DEPTH }, multiPv: 1 });
  const top = analysis?.lines[0];
  return top ? 100 - winPercent(top.score) : null;
}

export function ThinkingRoutine({ source, fen, last = null, onClose }: ThinkingRoutineProps) {
  const { t } = useTranslation();
  const profile = useQuery({
    queryKey: ['thinking', 'profile'],
    queryFn: fetchThinkingProfile,
    retry: false,
    staleTime: 60_000,
  });
  const [full, setFull] = useState(false);
  const plan =
    full || profile.isError ? { kind: 'full' as const } : routinePlan(profile.data ?? null);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('thinking.title')}
      className="fixed inset-0 z-40 overflow-y-auto bg-stone-100 dark:bg-stone-950"
    >
      {/* Room under the last buttons for the floating microphone and stop button. */}
      <div className="mx-auto flex max-w-md md:max-w-none md:px-8 flex-col gap-3 px-4 pt-3 pb-24 md:pb-3">
        {profile.isPending ? (
          <p className="text-sm text-stone-500">{t('player.loading')}</p>
        ) : plan.kind === 'reminder' ? (
          <Reminder onClose={onClose} onFull={() => setFull(true)} />
        ) : (
          <Walk
            key={plan.kind}
            source={source}
            fen={fen}
            last={last}
            steps={routineSteps(plan, routineAnswers(fen, last), !!last)}
            guided={plan.kind === 'full'}
            onFull={plan.kind === 'focus' ? () => setFull(true) : null}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
}

function Header({ step, onClose }: { step: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-2">
      <div>
        <h2 className="text-lg font-semibold">{t('thinking.title')}</h2>
        {step && <p className="text-sm text-stone-500">{step}</p>}
      </div>
      <button type="button" className={button} onClick={onClose}>
        {t('thinking.close')}
      </button>
    </div>
  );
}

function Reminder({ onClose, onFull }: { onClose: () => void; onFull: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Header step={null} onClose={onClose} />
      <section className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 text-sm dark:border-stone-700">
        <p className="font-semibold">{t('thinking.reminder.title')}</p>
        <ol className="list-decimal pl-5">
          {(['change', 'forcing', 'loose', 'plan', 'candidates'] as const).map((step) => (
            <li key={step}>{t(`thinking.steps.${step}.title`)}</li>
          ))}
        </ol>
        <p className="text-stone-500">{t('thinking.reminder.text')}</p>
      </section>
      <button type="button" className={primaryButton} onClick={onClose}>
        {t('thinking.reminder.ok')}
      </button>
      <button type="button" className={button} onClick={onFull}>
        {t('thinking.full')}
      </button>
    </>
  );
}

interface WalkProps {
  source: ThinkingSource;
  fen: string;
  last: { fen: string; uci: string } | null;
  steps: ThinkingStep[];
  guided: boolean;
  onFull: (() => void) | null;
  onClose: () => void;
}

function Walk({ source, fen, last, steps: planned, guided, onFull, onClose }: WalkProps) {
  const { t } = useTranslation();
  const san = useSan();
  const queryClient = useQueryClient();
  const chess = useMemo(() => new Chess(fen), [fen]);
  const color: Side = chess.turn() === 'w' ? 'white' : 'black';
  const answers = useMemo(() => routineAnswers(fen, last), [fen, last]);
  const [chips] = useState(() => {
    const flipped = passTurn(fen);
    return {
      mine: forcingChips(fen, answers.forcing.mine, 'm:'),
      theirs: flipped ? forcingChips(flipped, answers.forcing.theirs, 't:') : [],
    };
  });

  // Saving the run updates the profile; the walk keeps the steps it started with.
  const [steps] = useState(planned);
  const [index, setIndex] = useState(0);
  const [checked, setChecked] = useState(false);
  const [picks, setPicks] = useState<string[]>([]);
  const [scores, setScores] = useState<Partial<Record<ThinkingStep, number | null>>>({});
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [best, setBest] = useState<{ win: number; uci: string } | null | undefined>(undefined);
  const step = steps[index];
  const done = index >= steps.length;

  const engineQueue = useRef<Promise<unknown>>(Promise.resolve());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      browserEngine().stop();
    };
  }, []);
  const enqueue = (job: () => Promise<void>) => {
    engineQueue.current = engineQueue.current.then(job, job);
  };

  useEffect(() => {
    if (step !== 'candidates' || best !== undefined) return;
    enqueue(async () => {
      const analysis = await browserEngine().analyse(fen, {
        limit: { depth: DEPTH },
        multiPv: 1,
      });
      const top = analysis?.lines[0];
      if (alive.current)
        setBest(top?.pv[0] ? { win: winPercent(top.score), uci: top.pv[0] } : null);
    });
  }, [step, best, fen]);

  const saved = useRef(false);
  useEffect(() => {
    if (!done || saved.current) return;
    saved.current = true;
    saveThinkingRun({ source, fen, scores, guided })
      .then(
        (next) => next && queryClient.setQueryData<ThinkingProfile>(['thinking', 'profile'], next),
      )
      .catch(() => {});
  }, [done, source, fen, scores, guided, queryClient]);

  const advance = (score: number | null) => {
    setScores((s) => ({ ...s, [step!]: score }));
    setIndex((i) => i + 1);
    setChecked(false);
    setPicks([]);
  };

  if (done) return <Summary steps={steps} scores={scores} onClose={onClose} />;

  const expected: string[] =
    step === 'change'
      ? answers.change
      : step === 'loose'
        ? answers.loose
        : step === 'plan'
          ? answers.worst
          : step === 'forcing'
            ? [...chips.mine, ...chips.theirs].filter((c) => c.answer).map((c) => c.key)
            : [];
  const ready =
    step !== 'candidates' ||
    (candidates.length > 0 && best !== undefined && candidates.every((c) => c.win !== undefined));
  const score = (): number => {
    if (step === 'plan') return picks.some((p) => answers.worst.includes(p)) ? 1 : 0;
    if (step === 'candidates') {
      const wins = candidates.flatMap((c) => (c.win == null ? [] : [c.win]));
      return best ? scoreCandidates(wins, best.win) : wins.length > 0 ? 0.5 : 0;
    }
    return scorePicks(picks, expected);
  };

  const toggle = (key: string) => {
    if (checked) return;
    setPicks((p) =>
      step === 'plan' ? [key] : p.includes(key) ? p.filter((k) => k !== key) : [...p, key],
    );
  };
  const tapSquare = (square: string) => {
    if (step === 'change' || step === 'loose') toggle(square);
    else if (step === 'plan' && answers.pieces.includes(square)) toggle(square);
  };
  const tryCandidate = (from: string, to: string, promotion?: string) => {
    if (checked) return;
    const move = chess.moves({ verbose: true }).find((m) => m.from === from && m.to === to);
    if (!move) return;
    const uci = from + to + (move.promotion ? (promotion ?? 'q') : '');
    if (candidates.some((c) => c.uci === uci) || candidates.length >= MAX_CANDIDATES) return;
    setCandidates((c) => [...c, { uci }]);
    const after = new Chess(fen);
    after.move(parseUci(uci));
    enqueue(async () => {
      const win = await winAfter(after.fen());
      if (alive.current)
        setCandidates((list) => list.map((c) => (c.uci === uci ? { ...c, win } : c)));
    });
  };

  const squareStep = step === 'change' || step === 'loose' || step === 'plan';
  const shapes: DrawShape[] = squareStep
    ? checked
      ? [
          ...expected.map((s) => circle(s, 'green')),
          ...picks.filter((s) => !expected.includes(s)).map((s) => circle(s, 'red')),
        ]
      : picks.map((s) => circle(s, 'blue'))
    : step === 'candidates'
      ? [
          ...candidates.map((c) =>
            arrow(c.uci, !checked ? 'blue' : verdict(c, best) === 'good' ? 'green' : 'red'),
          ),
          ...(checked && best && !candidates.some((c) => c.uci === best.uci)
            ? [arrow(best.uci, 'paleGreen')]
            : []),
        ]
      : [];

  const pickedRight = picks.filter((p) => expected.includes(p)).length;
  const verdictText =
    step === 'plan'
      ? t(
          picks.some((p) => answers.worst.includes(p))
            ? 'thinking.plan.right'
            : 'thinking.plan.wrong',
        )
      : step === 'candidates'
        ? best && t('thinking.candidates.best', { move: san(sanOf(fen, best.uci)) })
        : expected.length === 0
          ? t(picks.length === 0 ? 'thinking.none' : 'thinking.noneHere')
          : t('thinking.found', { count: expected.length, found: pickedRight });
  return (
    <>
      <Header
        step={t('thinking.stepOf', { n: index + 1, total: steps.length })}
        onClose={onClose}
      />
      <Board
        fen={fen}
        orientation={color}
        turn={color}
        movable={step === 'candidates' && !checked ? color : undefined}
        dests={legalDests(chess)}
        lastMove={
          step === 'change' && last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined
        }
        check={chess.inCheck()}
        shapes={shapes}
        onMove={tryCandidate}
        onSelect={tapSquare}
      />
      <section
        aria-live="polite"
        className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 text-sm dark:border-stone-700"
      >
        <Say
          channel="feedback"
          text={
            checked
              ? sentences([
                  ...(step === 'candidates'
                    ? candidates.map(
                        (c) =>
                          `${san(sanOf(fen, c.uci))}, ${t(`thinking.candidates.${verdict(c, best)}`)}`,
                      )
                    : []),
                  verdictText,
                  step === 'plan' && t('thinking.plan.next'),
                ])
              : sentences([t(`thinking.steps.${step!}.title`), t(`thinking.steps.${step!}.text`)])
          }
        />
        <p className="font-semibold">{t(`thinking.steps.${step!}.title`)}</p>
        <p>{t(`thinking.steps.${step!}.text`)}</p>
        {step === 'forcing' && (
          <>
            <ChipGroup
              label={t('thinking.steps.forcing.mine')}
              chips={chips.mine}
              picks={picks}
              checked={checked}
              onToggle={toggle}
            />
            {chips.theirs.length > 0 && (
              <ChipGroup
                label={t('thinking.steps.forcing.theirs')}
                chips={chips.theirs}
                picks={picks}
                checked={checked}
                onToggle={toggle}
              />
            )}
          </>
        )}
        {step === 'candidates' && candidates.length > 0 && (
          <ul className="flex flex-col gap-1">
            {candidates.map((c) => (
              <li key={c.uci}>
                {san(sanOf(fen, c.uci))}
                {' · '}
                <span className="text-stone-500">
                  {c.win === undefined
                    ? t('thinking.candidates.checking')
                    : checked
                      ? t(`thinking.candidates.${verdict(c, best)}`)
                      : t('thinking.candidates.ready')}
                </span>
              </li>
            ))}
          </ul>
        )}
        {checked && <p className="font-semibold">{verdictText}</p>}
        {checked && step === 'plan' && <p className="text-stone-500">{t('thinking.plan.next')}</p>}
      </section>
      {checked ? (
        <button type="button" className={primaryButton} onClick={() => advance(score())}>
          {t(index + 1 < steps.length ? 'thinking.next' : 'thinking.finish')}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={button} onClick={() => advance(null)}>
            {t('thinking.skip')}
          </button>
          <button
            type="button"
            className={primaryButton}
            disabled={!ready || (step === 'plan' && picks.length === 0)}
            onClick={() => setChecked(true)}
          >
            {t('thinking.check')}
          </button>
        </div>
      )}
      {onFull && index === 0 && !checked && (
        <button type="button" className={`${button} text-sm`} onClick={onFull}>
          {t('thinking.full')}
        </button>
      )}
    </>
  );
}

function verdict(c: Candidate, best: { win: number } | null | undefined) {
  if (c.win == null || !best) return 'unknown';
  const loss = best.win - c.win;
  return loss <= 5 ? 'good' : loss <= 15 ? 'playable' : 'bad';
}

export function ChipGroup({
  label,
  chips,
  picks,
  checked,
  onToggle,
}: {
  label: string | null;
  chips: Chip[];
  picks: string[];
  checked: boolean;
  onToggle: (key: string) => void;
}) {
  const san = useSan();
  return (
    <div className="flex flex-col gap-1">
      {label && <p className="text-stone-500">{label}</p>}
      <div className="flex flex-wrap gap-1">
        {chips.map((chip) => {
          const picked = picks.includes(chip.key);
          // Once checked the pressed colours would hide the marks, so the chip drops them.
          const style = !checked
            ? choice
            : `rounded-md border text-sm ${
                chip.answer
                  ? picked
                    ? 'border-emerald-600 font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'border-dashed border-amber-500'
                  : picked
                    ? 'border-red-500 text-red-600 line-through dark:text-red-400'
                    : 'border-stone-300 opacity-50 dark:border-stone-700'
              }`;
          return (
            <button
              key={chip.key}
              type="button"
              aria-pressed={picked}
              className={`${style} px-2 py-1`}
              onClick={() => onToggle(chip.key)}
            >
              {san(chip.san)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Summary({
  steps,
  scores,
  onClose,
}: {
  steps: ThinkingStep[];
  scores: Partial<Record<ThinkingStep, number | null>>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const scoreText = (step: ThinkingStep) => {
    const score = scores[step];
    return score == null
      ? t('thinking.summary.skipped')
      : t('thinking.summary.score', { percent: Math.round(score * 100) });
  };
  return (
    <>
      <Header step={null} onClose={onClose} />
      <Say
        channel="summary"
        text={sentences([
          t('thinking.summary.title'),
          ...steps.flatMap((step) => [t(`thinking.steps.${step}.title`), scoreText(step)]),
          t('thinking.summary.text'),
        ])}
      />
      <section className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 text-sm dark:border-stone-700">
        <p className="font-semibold">{t('thinking.summary.title')}</p>
        <ul className="flex flex-col gap-1">
          {steps.map((step) => (
            <li key={step} className="flex justify-between gap-2">
              <span>{t(`thinking.steps.${step}.title`)}</span>
              <span className="text-stone-500">{scoreText(step)}</span>
            </li>
          ))}
        </ul>
        <p className="text-stone-500">{t('thinking.summary.text')}</p>
      </section>
      <button type="button" className={primaryButton} onClick={onClose}>
        {t('thinking.back')}
      </button>
    </>
  );
}
