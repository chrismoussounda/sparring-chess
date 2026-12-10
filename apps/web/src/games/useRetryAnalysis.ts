import { useMutation, useQueryClient } from '@tanstack/react-query';
import { retryAnalysis } from './api.js';

export function useRetryAnalysis(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => retryAnalysis(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['game', id] }),
  });
}
