import { isPuzzleSource } from '@sparring/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useDevice } from '../players/device.js';
import { fetchPuzzle, fetchReviewCount, fetchReviewDue } from './api.js';

export function useReviewCount() {
  const handle = useDevice()?.username;
  const query = useQuery({
    queryKey: ['review', 'count', handle],
    queryFn: fetchReviewCount,
    enabled: !!handle,
  });
  return query.data?.count ?? 0;
}

/** Walks the due list in order; it is not refetched mid-way, so solved cards keep their place. */
export function useReview() {
  const handle = useDevice()?.username;
  const queryClient = useQueryClient();
  const due = useQuery({
    queryKey: ['review', 'due', handle],
    queryFn: fetchReviewDue,
    enabled: !!handle,
    refetchOnWindowFocus: false,
  });
  const [index, setIndex] = useState(0);
  const items = due.data?.items ?? [];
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
    loading: due.isPending,
    failed: due.isError,
    items,
    index,
    item,
    puzzle: solvable ? (puzzle.data ?? null) : null,
    puzzleLoading: solvable && puzzle.isPending,
    puzzleMissing: solvable && puzzle.isError,
    next: () => setIndex((i) => i + 1),
    onAttempt: () => void queryClient.invalidateQueries({ queryKey: ['review', 'count'] }),
    again: () => {
      setIndex(0);
      void due.refetch();
    },
  };
}
