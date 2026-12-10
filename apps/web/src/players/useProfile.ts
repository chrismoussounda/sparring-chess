import { useQuery } from '@tanstack/react-query';
import { fetchProfile } from './api.js';

/** Keyed on the analysed count so a finished analysis brings a fresh profile. */
export const useProfile = (handle: string, analysed: number | undefined) =>
  useQuery({
    queryKey: ['profile', handle, analysed],
    queryFn: () => fetchProfile(handle),
    enabled: analysed !== undefined,
    placeholderData: (previous) => previous,
  });
