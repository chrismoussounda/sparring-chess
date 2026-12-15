import {
  isPromotionMove,
  lessonFinished,
  positionKey,
  sideOf,
  tablebaseOutcome,
  type EndgameAttemptResult,
} from '@sparring/shared';
import { Chess, type Square } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { useMoveSound } from '../hooks/useMoveSound.js';
import { useDevice } from '../players/device.js';
import { usePlayer } from '../players/usePlayer.js';
import { playSound } from '../sound.js';
import { probeTablebase } from './api.js';
import {
  attemptTime,
  clock,
  defenderMove,
  endKeepsGoal,
  gameEnd,
  guideFor,
  hintFor,
  judgeMove,
  MATE_LINE_PLIES,
  mateLine,
  MAX_HINTS,
  moveVerdict,
  newRun,
  playUci,
  replyVerdict,
  retrySlot,
  type EndgameTask,
  type GameEnd,
  type Guide,
  type MoveVerdict,
  type ReplyVerdict,
} from './trainer.js';

const REPLY_MS = 400;

export type EndgameRecord = (attempt: {
  success: boolean;
  timeMs: number;
  hints: number;
}) => Promise<EndgameAttemptResult>;

type Phase = 'player' | 'judging' | 'reply' | 'wrong' | 'done' | 'error';

export interface Wrong {
  before: string;
  move: string;
  result: 'draw' | 'loss';
  best: string | null;
}

export function useEndgameTrainer(task: EndgameTask, record: EndgameRecord | null) {
  const guided = usePlayer(useDevice()?.username).data?.level === 'new';
  const player = sideOf(new Chess(task.fen).turn());
  const [fen, setShownFen] = useState(task.fen);
  const shown = useRef(task.fen);
  const setFen = (next: string) => {
    shown.current = next;
    setShownFen(next);
  };
  const [lastMove, setLastMove] = useState<[string, string] | undefined>();
  const [phase, setPhase] = useState<Phase>('player');
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [hintMove, setHintMove] = useState<string | null>(null);
  const [guide, setGuide] = useState<(Guide & { move: string }) | null>(null);
  const [hints, setHints] = useState(0);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [result, setResult] = useState<EndgameAttemptResult | null>(null);
  const [recordFailed, setRecordFailed] = useState(false);
  const [moved, setMoved] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reached, setReached] = useState(false);
  const [end, setEnd] = useState<{ reason: GameEnd; kept: boolean } | null>(null);
  const [verdict, setVerdict] = useState<MoveVerdict | null>(null);
  const [replyNote, setReplyNote] = useState<ReplyVerdict | null>(null);
  const run = useRef(newRun(0, task.fen));
  const [retry] = useState(retrySlot);
  const chess = new Chess(fen);
  useMoveSound(fen);

  useEffect(() => {
    if (phase === 'wrong') playSound('wrong');
    if (phase === 'done') playSound(failed || end?.kept === false ? 'notify' : 'right');
  }, [phase, failed, end]);

  useEffect(() => {
    if (phase === 'player') void probeTablebase(fen).catch(() => undefined);
  }, [phase, fen]);

  const save = (success: boolean, hintCount: number) => {
    const current = run.current;
    if (current.recorded) return;
    current.recorded = true;
    if (!record) return;
    const id = current.id;
    record({
      success,
      timeMs: attemptTime(current.startedAt, clock()),
      // A guided takeback helped as much as a hint, so the review is not scheduled as clean.
      hints: Math.min(hintCount + current.guides, MAX_HINTS),
    }).then(
      (answer) => run.current.id === id && setResult(answer),
      () => run.current.id === id && setRecordFailed(true),
    );
  };

  /** Counts the position the game reached; true when the game ended there. */
  const advance = (next: string): boolean => {
    const current = run.current;
    current.seen.push(positionKey(next));
    const ended = gameEnd(next, current.seen);
    const keeps = !ended || endKeepsGoal(task, ended, next);
    if (!current.reached && keeps && lessonFinished(task, next, current.playerMoves)) {
      current.reached = true;
      setReached(true);
      save(true, hints);
    }
    if (!ended) return false;
    if (!current.reached) save(keeps, hints);
    setEnd({ reason: ended, kept: keeps });
    setPhase('done');
    return true;
  };

  const reply = (after: string) => {
    const id = run.current.id;
    setPhase('reply');
    const started = clock();
    defenderMove(after, probeTablebase).then(
      (best) => {
        const wait = Math.max(0, REPLY_MS - (clock() - started));
        setTimeout(() => {
          if (run.current.id !== id) return;
          const answered = best && playUci(after, best.uci);
          if (!best || !answered) {
            setPhase('done');
            save(true, hints);
            return;
          }
          setFen(answered);
          setLastMove([best.uci.slice(0, 2), best.uci.slice(2, 4)]);
          if (advance(answered)) return;
          setPhase('player');
          probeTablebase(answered).then(
            (position) =>
              shown.current === answered &&
              run.current.id === id &&
              setReplyNote(replyVerdict(task, after, best.san, position)),
            () => undefined,
          );
        }, wait);
      },
      () => {
        if (run.current.id !== id) return;
        retry.set(() => reply(after));
        setPhase('error');
      },
    );
  };

  const play = (uci: string) => {
    const before = fen;
    const lastBefore = lastMove;
    const after = playUci(before, uci);
    if (!after) return;
    const id = run.current.id;
    const moveSan = new Chess(before).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    }).san;
    setFen(after);
    setLastMove([uci.slice(0, 2), uci.slice(2, 4)]);
    setHintMove(null);
    setGuide(null);
    setVerdict(null);
    setReplyNote(null);
    setMoved(true);
    setPhase('judging');
    probeTablebase(before).then(
      (position) => {
        if (run.current.id !== id) return;
        const guide = guided ? guideFor(task, position, uci, after) : null;
        if (guide) {
          run.current.guides += 1;
          setFen(before);
          setLastMove(lastBefore);
          setGuide({ ...guide, move: moveSan });
          setPhase('player');
          return;
        }
        const judged = judgeMove(task, position, uci);
        if (!judged.keeps) {
          setFailed(true);
          setWrong({
            before,
            move: moveSan,
            result: tablebaseOutcome(judged.category) === 'loss' ? 'loss' : 'draw',
            best: judged.best?.san ?? null,
          });
          setPhase('wrong');
          save(false, hints);
          return;
        }
        run.current.playerMoves += 1;
        if (advance(after)) return;
        const said = moveVerdict(task, before, position, uci);
        setVerdict(said);
        const plies = position.moves.find((m) => m.uci === uci)?.dtm;
        if (said && task.goal === 'win' && plies && Math.abs(plies) <= MATE_LINE_PLIES + 1) {
          mateLine(after, probeTablebase).then(
            (line) =>
              line &&
              run.current.id === id &&
              setVerdict((v) => (v === said ? { ...said, line: [said.san, ...line] } : v)),
            () => undefined,
          );
        }
        reply(after);
      },
      () => {
        if (run.current.id !== id) return;
        setFen(before);
        setLastMove(undefined);
        retry.set(() => setPhase('player'));
        setPhase('error');
      },
    );
  };

  const onMove = (from: string, to: string, promotion?: string) => {
    if (phase !== 'player') return;
    if (isPromotionMove(chess, from as Square, to as Square) && !promotion)
      setPromotion({ from, to });
    else play(from + to + (promotion ?? ''));
  };

  const takeBack = () => {
    if (wrong) setFen(wrong.before);
    setLastMove(undefined);
    setWrong(null);
    setVerdict(null);
    setReplyNote(null);
    setPhase('player');
  };

  const restart = () => {
    run.current = newRun(run.current.id + 1, task.fen);
    setReached(false);
    setEnd(null);
    setFen(task.fen);
    setLastMove(undefined);
    setPhase('player');
    setWrong(null);
    setHintMove(null);
    setGuide(null);
    setVerdict(null);
    setReplyNote(null);
    setHints(0);
    setResult(null);
    setRecordFailed(false);
    setMoved(false);
    setFailed(false);
  };

  const hint = () => {
    const id = run.current.id;
    const asked = fen;
    const stillHere = () => run.current.id === id && shown.current === asked;
    hintFor(asked, probeTablebase, stillHere).then(
      (uci) => {
        if (!uci) return;
        setGuide(null);
        setHintMove(uci);
        setHints((n) => n + 1);
      },
      () => {
        if (!stillHere()) return;
        retry.set(() => setPhase('player'));
        setPhase('error');
      },
    );
  };

  return {
    fen,
    chess,
    player,
    lastMove,
    phase,
    wrong,
    hintMove,
    guide,
    hints,
    canHint: hints < MAX_HINTS && hintMove === null && guide === null,
    promotion,
    cancelPromotion: () => setPromotion(null),
    promote: (piece: string) => {
      if (promotion) play(promotion.from + promotion.to + piece);
      setPromotion(null);
    },
    result,
    recordFailed,
    moved,
    failed,
    reached,
    end,
    verdict,
    replyNote,
    stop: () => {
      if (run.current.reached && phase === 'player') setPhase('done');
    },
    retry: () => retry.run(),
    onMove,
    takeBack,
    restart,
    hint,
  };
}
