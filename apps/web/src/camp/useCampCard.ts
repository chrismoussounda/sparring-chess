import { useQuery } from '@tanstack/react-query';
import { campApi } from './api.js';

export function useCampCard(id: string | undefined) {
  return useQuery({
    queryKey: ['camp-card', id],
    queryFn: () => campApi.card(id!),
    enabled: !!id,
    staleTime: Infinity,
  });
}
