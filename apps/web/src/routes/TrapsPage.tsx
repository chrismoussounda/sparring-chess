import { legalDests, OPENING_TRAPS, sideOf, START_FEN, type OpeningTrap } from '@sparring/shared';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AskCoach } from '../components/AskCoach.js';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { BoardLayout } from '../components/BoardLayout.js';
import { PageHeader } from '../components/PageHeader.js';
import { Segmented } from '../components/controls/Segmented.js';
import { button, card, heading, primaryButton } from '../components/ui.js';
import { browserEngine } from '../engine/worker.js';
import { useSan } from '../i18n/useSan.js';
import {
  advance,
  isCritical,
  isPlayerPly,
  playerColor,
  playerMove,
  sanAt,
  START,
  trapLine,
  triedColor,
  type TrapSide,
  type TrapState,
} from '../openings/trap.js';
import { CoachText } from '../components/CoachText.js';
import { lineText, walkLine } from '../openings/tree.js';
import { useAsk } from '../coach/useAsk.js';
import { playSound } from '../sound.js';
import { useMoveSound } from '../hooks/useMoveSound.js';
import { useSpeak } from '../voice/useSpeech.js';
import { useTrapText } from '../openings/useTrapText.js';
import { readTrapProgress, saveTrapResult, type TrapResult } from '../openings/trapProgress.js';

const AUTO_MS = 600;
const REPLY_DEPTH = 12;
const SIDES: TrapSide[] = ['set', 'avoid'];

export function TrapsPage() {
  const { id, side } = useSearch({ from: '/openings/traps' });
  const trap = OPENING_TRAPS.find((t) => t.id === id);
  return trap ? <Trainer key={`${trap.id}|${side}`} trap={trap} side={side} /> : <TrapList />;
}

function TrapList() {
  const { t } = useTranslation();
  const [progress] = useState(readTrapProgress);
  return (
    <main className="flex flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('traps.title')} />
      <h1 className="sr-only">{t('traps.title')}</h1>
      <p className="max-w-prose text-sm text-muted">{t('traps.intro')}</p>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {OPENING_TRAPS.map((trap) => (
          <TrapRow key={trap.id} trap={trap} results={progress[trap.id] ?? {}} />
        ))}
      </ul>
      <Link
        to="/openings"
        search={{ color: 'white' }}
        className={`${button} self-start text-center`}
      >
        {t('traps.repertoire')}
      </Link>
    </main>
  );
}

function TrapRow({
  trap,
  results,
}: {
  trap: OpeningTrap;
  results: Partial<Record<TrapSide, TrapResult>>;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const text = useTrapText(trap);
  const moves = trap.line.split(' ').map(san);
  const before = lineText(moves.slice(0, trap.errorPly));
  const throughError = lineText(moves.slice(0, trap.errorPly + 1));
  const full = lineText(moves);
  return (
    <li className={`${card} justify-between`}>
      <div className="flex flex-col gap-1">
        <h2 className={heading}>{text.name}</h2>
        <p className="text-xs text-muted">{t(`traps.setBy.${trap.setter}`)}</p>
        <p className="text-sm tabular-nums">
          {before}
          <span className="font-semibold text-danger">{throughError.slice(before.length)}</span>
          {full.slice(throughError.length)}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {SIDES.map((side) => (
          <Link
            key={side}
            to="/openings/traps"
            search={{ id: trap.id, side }}
            className={`${side === 'set' ? primaryButton : button} text-center`}
          >
            {t(`traps.sides.${side}`)}
          </Link>
        ))}
        {SIDES.map((side) => (
          <p
            key={side}
            className={`text-center text-xs ${
              results[side] === 'fell'
                ? 'text-danger'
                : results[side]
                  ? 'text-accent'
                  : 'text-muted'
            }`}
          >
            {t(`traps.state.${results[side] ?? 'none'}`)}
          </p>
        ))}
      </div>
    </li>
  );
}

function Trainer({ trap, side }: { trap: OpeningTrap; side: TrapSide }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const san = useSan();
  const text = useTrapText(trap);
  const [line] = useState(() => trapLine(trap));
  const [state, setState] = useState<TrapState>(START);
  const [refused, setRefused] = useState(0);
  const [showSafe, setShowSafe] = useState(false);
  const [tried, setTried] = useState<string[] | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const color = playerColor(trap, side);
  const next = OPENING_TRAPS[(OPENING_TRAPS.indexOf(trap) + 1) % OPENING_TRAPS.length]!;
  const toNext = () => void navigate({ to: '/openings/traps', search: { id: next.id, side } });
  const { answers, ask } = useAsk(`trap:${trap.id}`, { kind: 'trap', id: trap.id, color });
  const over =
    state.outcome !== 'playing' && !(state.outcome === 'fell' && state.ply < line.moves.length);
  const auto = !over && (state.outcome === 'fell' || !isPlayerPly(trap, side, state.ply));
  const critical = isCritical(trap, side, state);
  const shown = line.moves.slice(0, state.ply);
  const decided = line.moves.slice(0, trap.errorPly);
  const { chess, steps } = walkLine(
    tried ? [...decided, ...tried] : state.outcome === 'avoided' ? [...shown, line.safe] : shown,
  );
  const triedSide = triedColor(trap);
  const engineTurn = tried !== null && !chess.isGameOver() && sideOf(chess.turn()) !== triedSide;
  const fen = chess.fen();
  const decidedFen = walkLine(decided).chess.fen();
  const safeSan = new Chess(decidedFen).move(line.safe).san;
  const expected = line.moves[state.ply];
  useMoveSound(fen);

  useEffect(() => {
    if (state.outcome !== 'playing') saveTrapResult(trap.id, side, state.outcome);
  }, [state.outcome, trap.id, side]);

  useEffect(() => {
    if (state.outcome === 'fell' && side === 'avoid') playSound('wrong');
    else if (state.outcome === 'avoided' || state.outcome === 'done') playSound('right');
  }, [state.outcome, side]);

  useEffect(() => {
    if (!auto) return;
    const timer = setTimeout(() => setState((s) => advance(trap, line.moves, s)), AUTO_MS);
    return () => clearTimeout(timer);
  }, [auto, state, trap, line]);

  useEffect(() => {
    if (!engineTurn) return;
    let active = true;
    const engine = browserEngine();
    void engine.analyse(fen, { limit: { depth: REPLY_DEPTH } }).then((analysis) => {
      if (!active) return;
      if (analysis?.bestMove) setTried((list) => list && [...list, analysis.bestMove!]);
      else setEngineFailed(true);
    });
    return () => {
      active = false;
      engine.stop();
    };
  }, [engineTurn, fen]);

  const history = steps.map((s) => s.san);

  const tryMove = (from: string, to: string, promotion = 'q') => {
    if (!tried || engineTurn) return;
    const move = new Chess(fen).move({ from, to, promotion });
    if (tried.length === 0) {
      ask(t('traps.triedQuestion', { move: san(move.san) }), fen, history);
    }
    setTried([...tried, move.from + move.to + (move.promotion ?? '')]);
  };

  const onMove = (from: string, to: string, promotion?: string) => {
    if (tried) return tryMove(from, to, promotion);
    if (over || auto) return;
    const next = playerMove(trap, side, line, state, from + to + (promotion ?? ''));
    if (next) {
      setState(next);
      setShowSafe(false);
    } else {
      playSound('wrong');
      setRefused((n) => n + 1);
    }
  };

  const arrow = over || auto ? undefined : critical ? (showSafe ? line.safe : undefined) : expected;
  const last = steps.at(-1);
  const message = (() => {
    if (tried) {
      if (chess.isGameOver()) return t('traps.triedOver');
      if (engineFailed) return t('traps.engineFailed');
      if (engineTurn) return t('traps.engineThinking');
      return t(tried.length === 0 ? 'traps.tryPrompt' : 'traps.tryNext');
    }
    if (state.outcome === 'avoided') return t('traps.avoided', { move: san(safeSan) });
    if (state.outcome === 'fell')
      return t('traps.fell', { move: san(trap.line.split(' ')[trap.errorPly]!) });
    if (state.outcome === 'done') return t('traps.done');
    if (auto) return t('drill.watch');
    if (critical) return t(refused > 0 ? 'traps.notThis' : 'traps.critical');
    return t('traps.play', { move: san(sanAt(line.moves, state.ply)) });
  })();
  const feedback = !tried && (state.outcome !== 'playing' || (critical && !auto)) ? message : null;
  useSpeak(feedback, { channel: 'feedback' });
  const backToLine = () => {
    setTried(null);
    setEngineFailed(false);
  };
  const again = () => {
    setState(START);
    setRefused(0);
    setShowSafe(false);
  };

  return (
    <BoardLayout
      title={t('traps.title')}
      barLabel={text.name}
      bar={
        <>
          <BarButton
            icon={BAR_ICONS.back}
            label={t('traps.bar.all')}
            onClick={() => void navigate({ to: '/openings/traps', search: { side: 'set' } })}
          />
          {!over ? (
            <BarButton
              icon={BAR_ICONS.hint}
              label={t('traps.bar.safe')}
              onClick={() => setShowSafe(true)}
              disabled={!critical || showSafe}
            />
          ) : tried ? (
            <BarButton
              icon={BAR_ICONS.takeback}
              tone="primary"
              label={t('traps.bar.line')}
              onClick={backToLine}
            />
          ) : (
            <>
              <BarButton
                icon={BAR_ICONS.think}
                label={t('traps.bar.another')}
                onClick={() => setTried([])}
              />
              <BarButton icon={BAR_ICONS.rematch} label={t('traps.bar.again')} onClick={again} />
              <BarButton
                icon={BAR_ICONS.next}
                tone="primary"
                label={t('traps.bar.next')}
                onClick={toNext}
              />
            </>
          )}
        </>
      }
      board={
        <Board
          fen={fen}
          orientation={color}
          turn={sideOf(chess.turn())}
          movable={tried ? (engineTurn ? undefined : triedSide) : over || auto ? undefined : color}
          dests={legalDests(chess)}
          lastMove={last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined}
          check={chess.inCheck()}
          shapes={
            arrow && !tried
              ? [
                  {
                    orig: arrow.slice(0, 2) as never,
                    dest: arrow.slice(2, 4) as never,
                    brush: 'green',
                  },
                ]
              : []
          }
          onMove={onMove}
        />
      }
    >
      <h1 className={`${heading} text-2xl`}>{text.name}</h1>
      <Segmented
        label={t('traps.side')}
        value={side}
        options={SIDES.map((value) => ({ value, label: t(`traps.sides.${value}`) }))}
        onChange={(value) =>
          void navigate({ to: '/openings/traps', search: { id: trap.id, side: value } })
        }
      />
      <p className="min-h-[1.5rem] text-sm tabular-nums">
        {steps.length > 0 ? (
          <CoachText text={lineText(steps.map((s) => san(s.san)))} fens={[START_FEN]} />
        ) : (
          t('repertoire.start')
        )}
      </p>
      <p
        aria-live="polite"
        className={`rounded-2xl border px-4 py-3 text-sm ${
          tried
            ? 'border-line bg-surface'
            : state.outcome === 'fell'
              ? 'border-danger/40 bg-danger/10'
              : state.outcome === 'avoided' || state.outcome === 'done'
                ? 'border-accent/50 bg-accent/10'
                : 'border-line bg-surface'
        }`}
      >
        <CoachText text={message} fens={[fen, decidedFen]} />
      </p>
      {critical && !showSafe && (
        <button
          type="button"
          className={`${button} max-md:hidden`}
          onClick={() => setShowSafe(true)}
        >
          {t('traps.showSafe')}
        </button>
      )}
      {over && (
        <section className={`${card} gap-1 text-sm`}>
          <p>
            <span className="font-medium">{t('traps.idea')}</span> {text.idea}
          </p>
          <p>
            <span className="font-medium">{t('traps.lesson')}</span> {text.lesson}
          </p>
        </section>
      )}
      {over && (
        <div className="flex flex-col gap-2">
          <h2 className={`${heading} text-sm`}>{t('traps.askTitle')}</h2>
          <AskCoach answers={answers} onAsk={(question) => ask(question, fen, history)} />
        </div>
      )}
      {over &&
        (tried ? (
          <button type="button" className={`${primaryButton} max-md:hidden`} onClick={backToLine}>
            {t('traps.backToLine')}
          </button>
        ) : (
          <div className="hidden grid-cols-2 gap-2 md:grid">
            <button type="button" className={button} onClick={() => setTried([])}>
              {t('traps.tryAnother')}
            </button>
            <button type="button" className={button} onClick={again}>
              {t('traps.again')}
            </button>
            <button type="button" className={`${primaryButton} col-span-2`} onClick={toNext}>
              {t('traps.next')}
            </button>
          </div>
        ))}
      <Link
        to="/openings/traps"
        search={{ side: 'set' }}
        className={`${button} text-center max-md:hidden`}
      >
        {t('traps.all')}
      </Link>
    </BoardLayout>
  );
}
