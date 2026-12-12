import { useMutation, useQueryClient } from '@tanstack/react-query';
import { retryFailedAnalyses } from './api.js';

export function useRetryFailed(handle: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => retryFailedAnalyses(handle),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['player', handle] }),
  });
}
