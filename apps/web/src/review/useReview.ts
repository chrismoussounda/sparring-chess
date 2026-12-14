import { isPuzzleSource } from '@sparring/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useDevice } from '../players/device.js';
import { fetchPuzzle, fetchReviewCount, fetchReviewDue } from './api.js';
import { startWalk, type Walk } from './walk.js';

export type ReviewResult = 'clean' | 'hinted' | 'missed' | 'skipped';

export function useReviewCount() {
  const handle = useDevice()?.username;
  const query = useQuery({
    queryKey: ['review', 'count', handle],
    queryFn: fetchReviewCount,
    enabled: !!handle,
  });
  return query.data?.count ?? 0;
}

export function useReview() {
  const handle = useDevice()?.username;
  const queryClient = useQueryClient();
  const due = useQuery({
    queryKey: ['review', 'due', handle],
    queryFn: fetchReviewDue,
    enabled: !!handle,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
  const [from, setFrom] = useState(() => Date.now());
  const [walk, setWalk] = useState<Walk | null>(null);
  const [results, setResults] = useState<readonly (ReviewResult | undefined)[]>([]);
  const started = startWalk(walk, due.data, due.dataUpdatedAt, from);
  if (started !== walk) setWalk(started);
  const items = started?.items ?? [];
  const index = started?.index ?? 0;
  const item = items[index] ?? null;
  const solvable = !!item && isPuzzleSource(item.source);
  const puzzle = useQuery({
    queryKey: ['review', 'puzzle', item?.id],
    queryFn: () => fetchPuzzle(item!.id),
    enabled: solvable,
    staleTime: Infinity,
    retry: false,
  });
  return {
    handle,
    loading: !started && !due.isError,
    failed: !started && due.isError,
    retry: () => void due.refetch(),
    items,
    index,
    item,
    puzzle: solvable ? (puzzle.data ?? null) : null,
    puzzleLoading: solvable && puzzle.isPending,
    puzzleMissing: solvable && puzzle.isError,
    results,
    next: () => {
      setResults((done) => (done[index] ? done : setAt(done, index, 'skipped')));
      setWalk((w) => w && { ...w, index: w.index + 1 });
    },
    onAttempt: ({ success, hints }: { success: boolean; hints: number }) => {
      const result = !success ? 'missed' : hints > 0 ? 'hinted' : 'clean';
      setResults((done) => (done[index] ? done : setAt(done, index, result)));
      void queryClient.invalidateQueries({ queryKey: ['review', 'count'] });
    },
    again: () => {
      setWalk(null);
      setResults([]);
      setFrom(Date.now());
      void due.refetch();
    },
  };
}

function setAt<T>(list: readonly (T | undefined)[], index: number, value: T) {
  const copy = [...list];
  copy[index] = value;
  return copy;
}
