import type { LinkSource } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { unlinkSite } from './api.js';

export function useUnlinkSite(handle: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (source: LinkSource) => unlinkSite(handle, source),
    onSuccess: (player) => client.setQueryData(['player', handle], player),
  });
}
