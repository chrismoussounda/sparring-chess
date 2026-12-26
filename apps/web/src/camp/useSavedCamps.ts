import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDevice } from '../players/device.js';
import { campApi } from './api.js';

export const SAVED_CAMPS_KEY = ['camp', 'saved'] as const;

export function useSavedCamps() {
  const handle = useDevice()?.username;
  return useQuery({ queryKey: [...SAVED_CAMPS_KEY, handle], queryFn: campApi.saved });
}

export function useDropCamp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: campApi.drop,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: SAVED_CAMPS_KEY }),
  });
}
