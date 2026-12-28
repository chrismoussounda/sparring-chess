import type { CampProgramRequest, CampStage } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDevice } from '../players/device.js';
import { campApi } from './api.js';

export const PROGRAMS_KEY = ['camp', 'programs'] as const;
const BUILD_POLL_MS = 3000;

export function usePrograms() {
  const handle = useDevice()?.username;
  return useQuery({
    queryKey: [...PROGRAMS_KEY, handle],
    queryFn: campApi.programs,
    // The drill changes the lines' cards on its own page.
    refetchOnMount: 'always',
    refetchInterval: ({ state }) =>
      state.data?.some((view) => view.state === 'building') ? BUILD_POLL_MS : false,
  });
}

export function useCampOpenings() {
  const handle = useDevice()?.username;
  return useQuery({ queryKey: ['camp', 'openings', handle], queryFn: campApi.openings });
}

function useProgramMutation<T>(mutationFn: (input: T) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRAMS_KEY }),
  });
}

export const useStartProgram = () =>
  useProgramMutation((request: CampProgramRequest) => campApi.startProgram(request));

export function useProgramActions(id: string) {
  const adopt = useProgramMutation((replace: boolean) => campApi.adopt(id, replace));
  const understood = useProgramMutation(() => campApi.understood(id));
  const stop = useProgramMutation(() => campApi.stopProgram(id));
  const all = [adopt, understood, stop];
  return {
    adopt: adopt.mutate,
    understood: () => understood.mutate(undefined),
    stop: () => stop.mutate(undefined),
    pending: all.some((mutation) => mutation.isPending),
    failed: all.some((mutation) => mutation.isError),
  };
}

export function useStageProgress(id: string, stage: CampStage) {
  const view = usePrograms().data?.find((program) => program.id === id);
  return view?.stages.find((s) => s.stage === stage) ?? null;
}
