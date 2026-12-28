import {
  pickLanguage,
  type CampVerdict,
  type Personality,
  type SavedCampView,
  type Side,
} from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../players/api.js';
import { campApi } from './api.js';
import {
  answersCard,
  branchMoves,
  campSummary,
  judgedSoFar,
  movesAfter,
  retry,
  type CampPlace,
  type CampStep,
} from './game.js';
import { SAVED_CAMPS_KEY } from './useSavedCamps.js';

export interface CampSetup {
  color: Side;
  opening: string | null;
  elo: number;
  personality: Extract<Personality, 'human' | 'limited'>;
}

/** A camp card under review: the camp starts from its position and grades the first answer. */
export interface CampReview {
  id: string;
  moves: string[];
}

/**
 * `saved` is the camp of these settings as the player left it: the camp starts from its line.
 * A review is a single position, not a camp, and is never saved. Nor is a programme's game, which
 * begins at `start` and keeps its own place.
 */
export function useCamp(
  setup: CampSetup,
  review: CampReview | null = null,
  saved: SavedCampView | null = null,
  start: CampPlace | null = null,
) {
  const { i18n } = useTranslation();
  const language = pickLanguage([i18n.language]);
  const [steps, setSteps] = useState<CampStep[]>([]);
  const [resumed, setResumed] = useState<CampPlace | null>(saved ?? start);
  const campId = useRef(saved?.id ?? null);
  /** The line last sent to be saved, so a turn that changes nothing is not sent again. */
  const stored = useRef(saved?.moves.join(' ') ?? null);
  const [sent, setSent] = useState<string[] | null>(null);
  const { mutate, isPending, error, reset } = useMutation({ mutationFn: campApi.turn });
  const { color, opening, elo, personality } = setup;
  const queryClient = useQueryClient();
  const refreshSaved = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: SAVED_CAMPS_KEY }),
    [queryClient],
  );
  const refreshReview = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: ['review'] }),
    [queryClient],
  );
  const save = useMutation({ mutationFn: campApi.saveCard, onSuccess: refreshReview });
  const grade = useMutation({
    mutationFn: (verdict: CampVerdict) => campApi.grade(review!.id, verdict),
    onSuccess: refreshReview,
  });
  const [studied, setStudied] = useState<ReadonlySet<string>>(new Set());
  const keep = save.mutate;
  const remember = useCallback(
    (moves: string[], missed: boolean) => {
      if (moves.length > 0) keep({ color, opening, elo, moves, missed });
    },
    [keep, color, opening, elo],
  );
  const gradeFirst = grade.mutate;
  /** The answer that grades the reviewed card: only the first move played from its position. */
  const answer = useRef<CampVerdict | null>(null);

  const send = useCallback(
    (moves: string[]) => {
      setSent(moves);
      mutate(
        { color, opening, elo, personality, moves, language },
        {
          onSuccess: (turn) => {
            setSteps((current) => [...current, { moves: movesAfter(turn, moves), turn }]);
            setSent(null);
            // Reopened on its last move, a finished camp has it judged again: that is not a new answer.
            if (!turn.judged || moves.join(' ') === resumed?.moves.join(' ')) return;
            if (review && answersCard(review.moves, moves) && answer.current === null) {
              answer.current = turn.judged.verdict;
              gradeFirst(turn.judged.verdict);
            } else if (turn.judged.verdict === 'inaccurate' || turn.judged.verdict === 'mistake') {
              remember(moves.slice(0, -1), true);
            }
          },
        },
      );
    },
    [mutate, color, opening, elo, personality, language, review, resumed, gradeFirst, remember],
  );

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    send(review?.moves ?? resumed?.moves ?? []);
  }, [send, review, resumed]);

  const current = steps.at(-1) ?? null;
  const judged = useMemo(() => judgedSoFar(resumed, steps), [resumed, steps]);
  const summary = useMemo(() => campSummary(judged), [judged]);

  const { mutate: store } = useMutation({
    mutationFn: campApi.save,
    onSuccess: ({ id }) => {
      campId.current = id;
      refreshSaved();
    },
  });
  const { mutate: drop } = useMutation({ mutationFn: campApi.drop, onSettled: refreshSaved });
  useEffect(() => {
    if (review || start || !current) return;
    // A camp taken back to before its first move is not kept. Forgetting the stored line lets the
    // same first move save it again.
    if (judged.length === 0) {
      if (campId.current) drop(campId.current);
      campId.current = null;
      stored.current = null;
      return;
    }
    const line = current.moves.join(' ');
    if (line === stored.current) return;
    stored.current = line;
    store({ color, opening, elo, personality, moves: current.moves, judged });
  }, [review, start, current, judged, color, opening, elo, personality, store, drop]);
  return {
    current,
    judged,
    summary,
    /** The moves on the board, the one being judged included. */
    moves: sent ?? current?.moves ?? [],
    pending: isPending,
    failed: error !== null,
    unauthorized: error instanceof ApiError && error.status === 401,
    // Before the first turn has answered there is nothing to go back to: Retry stays.
    canGoBack: (steps.length > 1 || (sent !== null && steps.length > 0)) && !isPending,
    // A failed turn shows its own moves: one played on top would be sent on the line before it.
    play: (uci: string) => current && sent === null && send([...current.moves, uci]),
    branch: (uci: string) => {
      if (!current) return;
      const moves = branchMoves(current, uci);
      setStudied((seen) => new Set(seen).add(moves.join(' ')));
      remember(moves, false);
      send(moves);
    },
    /** The replies at this position already studied in this camp. */
    studied: current
      ? current.turn.branches
          .map((b) => b.uci)
          .filter((uci) => studied.has(branchMoves(current, uci).join(' ')))
      : [],
    /** When the reviewed card comes back, once its first answer is graded. */
    nextReview: grade.data?.dueAt ?? null,
    gradeFailed: grade.isError,
    regrade: () => answer.current && gradeFirst(answer.current),
    back: () => {
      // A turn that failed leaves its move on the board: going back drops it too.
      if (sent) {
        setSent(null);
        reset();
        return;
      }
      setSteps(retry);
    },
    resend: () => sent && send(sent),
    /** The same settings from the first move; the finished camp is dropped. */
    restart: () => {
      if (campId.current) drop(campId.current);
      campId.current = null;
      stored.current = null;
      setResumed(null);
      setSteps([]);
      setStudied(new Set());
      send([]);
    },
  };
}
