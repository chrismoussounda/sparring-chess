import {
  legalDests,
  parseUci,
  routinePlan,
  scoreCandidates,
  scorePicks,
  sideOf,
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
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { browserEngine } from '../engine/worker.js';
import { sanOf } from '../games/review.js';
import { useSan } from '../i18n/useSan.js';
import { fetchThinkingProfile, saveThinkingRun, thinkingProfileKey } from '../thinking/api.js';
import { useDevice } from '../players/device.js';
import {
  forcingChips,
  passTurn,
  routineSteps,
  verdict,
  type Candidate,
  type Chip,
} from '../thinking/routine.js';
import { winAfter } from '../thinking/winAfter.js';
import { BarButton } from './ActionBar.js';
import { BAR_ICONS } from './barIcons.js';
import { BoardPanes } from './BoardLayout.js';
import { Board } from './board/Board.js';
import { Say } from '../voice/Say.js';
import { sentences } from '../voice/spoken.js';
import { CoachText } from './CoachText.js';
import { button, chip as chipButton, primaryButton } from './ui.js';
import { arrow, circle } from './board/shapes.js';

const DEPTH = 14;
const MAX_CANDIDATES = 3;
const NO_DESTS = new Map<string, string[]>();

export interface ThinkingRoutineProps {
  source: ThinkingSource;
  /** The position to think about, the player to move. */
  fen: string;
  /** The opponent's move that led to it, when known. */
  last?: { fen: string; uci: string } | null;
  onClose: () => void;
}

export function ThinkingRoutine({ source, fen, last = null, onClose }: ThinkingRoutineProps) {
  const { t } = useTranslation();
  const handle = useDevice()?.username;
  const profile = useQuery({
    queryKey: thinkingProfileKey(handle),
    queryFn: fetchThinkingProfile,
    retry: false,
    staleTime: 60_000,
  });
  const [full, setFull] = useState(false);
  const plan =
    full || profile.isError ? { kind: 'full' as const } : routinePlan(profile.data ?? null);

  if (profile.isPending)
    return (
      <StillPanes fen={fen} bar={null}>
        <p className="text-sm text-muted">{t('player.loading')}</p>
      </StillPanes>
    );
  if (plan.kind === 'reminder')
    return <Reminder fen={fen} onClose={onClose} onFull={() => setFull(true)} />;
  return (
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
  );
}

/** A routine screen whose board is only there to look at. */
function StillPanes({ fen, bar, children }: { fen: string; bar: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  const chess = useMemo(() => new Chess(fen), [fen]);
  const color = sideOf(chess.turn());
  return (
    <BoardPanes
      barLabel={t('thinking.title')}
      bar={bar}
      board={
        <Board
          fen={fen}
          orientation={color}
          turn={color}
          dests={NO_DESTS}
          onMove={() => undefined}
          check={chess.inCheck()}
        />
      }
    >
      {children}
    </BoardPanes>
  );
}

function Header({ step, onClose }: { step: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-2">
      <div>
        <h2 className="text-lg font-semibold">{t('thinking.title')}</h2>
        {step && <p className="text-sm text-muted">{step}</p>}
      </div>
      <button type="button" className={button} onClick={onClose}>
        {t('thinking.close')}
      </button>
    </div>
  );
}

function Reminder({
  fen,
  onClose,
  onFull,
}: {
  fen: string;
  onClose: () => void;
  onFull: () => void;
}) {
  const { t } = useTranslation();
  return (
    <StillPanes
      fen={fen}
      bar={
        <BarButton
          icon={BAR_ICONS.saved}
          tone="primary"
          label={t('thinking.reminder.ok')}
          onClick={onClose}
        />
      }
    >
      <Header step={null} onClose={onClose} />
      <section className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 text-sm">
        <p className="font-semibold">{t('thinking.reminder.title')}</p>
        <ol className="list-decimal pl-5">
          {(['change', 'forcing', 'loose', 'plan', 'candidates'] as const).map((step) => (
            <li key={step}>{t(`thinking.steps.${step}.title`)}</li>
          ))}
        </ol>
        <p className="text-muted">{t('thinking.reminder.text')}</p>
      </section>
      <button type="button" className={`${primaryButton} max-md:hidden`} onClick={onClose}>
        {t('thinking.reminder.ok')}
      </button>
      <button type="button" className={button} onClick={onFull}>
        {t('thinking.full')}
      </button>
    </StillPanes>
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
  const handle = useDevice()?.username;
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
        (next) =>
          next && queryClient.setQueryData<ThinkingProfile>(thinkingProfileKey(handle), next),
      )
      .catch(() => {});
  }, [done, source, fen, scores, guided, queryClient, handle]);

  const advance = (score: number | null) => {
    setScores((s) => ({ ...s, [step!]: score }));
    setIndex((i) => i + 1);
    setChecked(false);
    setPicks([]);
  };

  if (done) return <Summary fen={fen} steps={steps} scores={scores} onClose={onClose} />;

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
  const nextLabel = t(index + 1 < steps.length ? 'thinking.next' : 'thinking.finish');
  const canCheck = ready && !(step === 'plan' && picks.length === 0);
  return (
    <BoardPanes
      barLabel={t('thinking.title')}
      bar={
        checked ? (
          <BarButton
            icon={BAR_ICONS.next}
            tone="primary"
            label={nextLabel}
            onClick={() => advance(score())}
          />
        ) : (
          <>
            <BarButton
              icon={BAR_ICONS.next}
              label={t('thinking.skip')}
              onClick={() => advance(null)}
            />
            <BarButton
              icon={BAR_ICONS.saved}
              tone="primary"
              label={t('thinking.check')}
              disabled={!canCheck}
              onClick={() => setChecked(true)}
            />
          </>
        )
      }
      board={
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
      }
    >
      <Header
        step={t('thinking.stepOf', { n: index + 1, total: steps.length })}
        onClose={onClose}
      />
      <section
        aria-live="polite"
        className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 text-sm"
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
                <span className="text-muted">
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
        {checked && verdictText && (
          <p className="font-semibold">
            <CoachText text={verdictText} fens={[fen]} />
          </p>
        )}
        {checked && step === 'plan' && <p className="text-muted">{t('thinking.plan.next')}</p>}
      </section>
      {checked ? (
        <button
          type="button"
          className={`${primaryButton} max-md:hidden`}
          onClick={() => advance(score())}
        >
          {nextLabel}
        </button>
      ) : (
        <div className="hidden grid-cols-2 gap-2 md:grid">
          <button type="button" className={button} onClick={() => advance(null)}>
            {t('thinking.skip')}
          </button>
          <button
            type="button"
            className={primaryButton}
            disabled={!canCheck}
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
    </BoardPanes>
  );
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
      {label && <p className="text-muted">{label}</p>}
      <div className="flex flex-wrap gap-1">
        {chips.map((chip) => {
          const picked = picks.includes(chip.key);
          // Once checked the pressed colours would hide the marks, so the chip drops them.
          const style = !checked
            ? chipButton
            : `rounded-lg border text-sm ${
                chip.answer
                  ? picked
                    ? 'border-accent font-semibold text-accent'
                    : 'border-dashed border-warn-ink'
                  : picked
                    ? 'border-danger text-danger line-through'
                    : 'border-line opacity-50'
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
  fen,
  steps,
  scores,
  onClose,
}: {
  fen: string;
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
    <StillPanes
      fen={fen}
      bar={
        <BarButton
          icon={BAR_ICONS.back}
          tone="primary"
          label={t('thinking.back')}
          onClick={onClose}
        />
      }
    >
      <Header step={null} onClose={onClose} />
      <Say
        channel="summary"
        text={sentences([
          t('thinking.summary.title'),
          ...steps.flatMap((step) => [t(`thinking.steps.${step}.title`), scoreText(step)]),
          t('thinking.summary.text'),
        ])}
      />
      <section className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 text-sm">
        <p className="font-semibold">{t('thinking.summary.title')}</p>
        <ul className="flex flex-col gap-1">
          {steps.map((step) => (
            <li key={step} className="flex justify-between gap-2">
              <span>{t(`thinking.steps.${step}.title`)}</span>
              <span className="text-muted">{scoreText(step)}</span>
            </li>
          ))}
        </ul>
        <p className="text-muted">{t('thinking.summary.text')}</p>
      </section>
      <button type="button" className={`${primaryButton} max-md:hidden`} onClick={onClose}>
        {t('thinking.back')}
      </button>
    </StillPanes>
  );
}
