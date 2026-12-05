import {
  legalDests,
  OPENING_TRAPS,
  pickLanguage,
  sideOf,
  type OpeningTrap,
} from '@sparring/shared';
import { Link, useSearch } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AskCoach } from '../components/AskCoach.js';
import { Board } from '../components/board/Board.js';
import { PageHeader } from '../components/PageHeader.js';
import { button, choice, primaryButton } from '../components/ui.js';
import { browserEngine } from '../engine/worker.js';
import { useSan } from '../i18n/useSan.js';
import {
  advance,
  isCritical,
  isPlayerPly,
  playerColor,
  playerMove,
  START,
  trapLine,
  triedColor,
  type TrapSide,
  type TrapState,
} from '../openings/trap.js';
import { lineText, walkLine } from '../openings/tree.js';
import { useAsk } from '../coach/useAsk.js';
import { playSound } from '../sound.js';
import { useMoveSound } from '../useMoveSound.js';
import { useSpeak } from '../voice/useSpeech.js';

const AUTO_MS = 600;
const REPLY_DEPTH = 12;
const SIDES: TrapSide[] = ['set', 'avoid'];

export function TrapsPage() {
  const { id, side } = useSearch({ from: '/openings/traps' });
  const trap = OPENING_TRAPS.find((t) => t.id === id);
  return trap ? <Trainer key={`${trap.id}|${side}`} trap={trap} side={side} /> : <TrapList />;
}

function useTrapText(trap: OpeningTrap) {
  const { i18n } = useTranslation();
  return trap.text[pickLanguage([i18n.language])];
}

function TrapList() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex max-w-md md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
      <PageHeader title={t('traps.title')} />
      <p className="text-sm text-stone-600 dark:text-stone-400">{t('traps.intro')}</p>
      <ul className="flex flex-col gap-2">
        {OPENING_TRAPS.map((trap) => (
          <TrapRow key={trap.id} trap={trap} />
        ))}
      </ul>
      <Link to="/openings" search={{ color: 'white' }} className={`${button} text-center`}>
        {t('traps.repertoire')}
      </Link>
    </main>
  );
}

function TrapRow({ trap }: { trap: OpeningTrap }) {
  const { t } = useTranslation();
  const text = useTrapText(trap);
  return (
    <li className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 text-sm dark:border-stone-700">
      <div>
        <h2 className="font-semibold">{text.name}</h2>
        <p className="text-xs text-stone-500">{t(`traps.setBy.${trap.setter}`)}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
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
      </div>
    </li>
  );
}

function Trainer({ trap, side }: { trap: OpeningTrap; side: TrapSide }) {
  const { t } = useTranslation();
  const san = useSan();
  const text = useTrapText(trap);
  const [line] = useState(() => trapLine(trap));
  const [state, setState] = useState<TrapState>(START);
  const [refused, setRefused] = useState(0);
  const [showSafe, setShowSafe] = useState(false);
  const [tried, setTried] = useState<string[] | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const color = playerColor(trap, side);
  const { answers, ask } = useAsk({ kind: 'trap', id: trap.id, color });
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
  const safeSan = new Chess(walkLine(line.moves.slice(0, trap.errorPly)).chess.fen()).move(
    line.safe,
  ).san;
  const expected = line.moves[state.ply];
  useMoveSound(fen);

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

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl md:max-w-none md:px-8 flex-col gap-4 px-4 py-4 md:flex-row md:items-start">
      <div className="flex w-full flex-col gap-3 md:max-w-[min(80vh,640px)]">
        <div className="md:hidden">
          <PageHeader title={text.name} />
        </div>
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
      </div>
      <aside className="flex w-full flex-col gap-3 md:w-80">
        <div className="hidden md:block">
          <PageHeader title={text.name} />
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('traps.side')}>
          {SIDES.map((value) => (
            <Link
              key={value}
              to="/openings/traps"
              search={{ id: trap.id, side: value }}
              className={`${choice} text-center`}
              aria-pressed={side === value}
            >
              {t(`traps.sides.${value}`)}
            </Link>
          ))}
        </div>
        <p className="min-h-[1.5rem] tabular-nums text-sm">
          {lineText(steps.map((s) => san(s.san))) || t('repertoire.start')}
        </p>
        <p
          aria-live="polite"
          className={`rounded-md border px-3 py-2 text-sm ${
            tried
              ? 'border-stone-300 dark:border-stone-700'
              : state.outcome === 'fell'
                ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950'
                : state.outcome === 'avoided' || state.outcome === 'done'
                  ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950'
                  : 'border-stone-300 dark:border-stone-700'
          }`}
        >
          {message}
        </p>
        {critical && !showSafe && (
          <button type="button" className={button} onClick={() => setShowSafe(true)}>
            {t('traps.showSafe')}
          </button>
        )}
        {over && (
          <section className="flex flex-col gap-1 rounded-md border border-sky-300 bg-sky-50 p-3 text-sm dark:border-sky-800 dark:bg-sky-950">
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
            <h2 className="text-sm font-semibold">{t('traps.askTitle')}</h2>
            <AskCoach answers={answers} onAsk={(question) => ask(question, fen, history)} />
          </div>
        )}
        {over &&
          (tried ? (
            <button
              type="button"
              className={primaryButton}
              onClick={() => {
                setTried(null);
                setEngineFailed(false);
              }}
            >
              {t('traps.backToLine')}
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={button} onClick={() => setTried([])}>
                {t('traps.tryAnother')}
              </button>
              <button
                type="button"
                className={primaryButton}
                onClick={() => {
                  setState(START);
                  setRefused(0);
                  setShowSafe(false);
                }}
              >
                {t('traps.again')}
              </button>
            </div>
          ))}
        <Link to="/openings/traps" search={{ side: 'set' }} className={`${button} text-center`}>
          {t('traps.all')}
        </Link>
      </aside>
    </main>
  );
}

function sanAt(moves: readonly string[], ply: number) {
  const { chess } = walkLine(moves.slice(0, ply));
  const uci = moves[ply];
  return uci
    ? chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
    : '';
}
