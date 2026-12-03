import type { EndgameAttemptResult, EndgamesView, TablebasePosition } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export const fetchEndgames = async () => (await apiFetch<EndgamesView>('/endgames'))!;

const probes = new Map<string, Promise<TablebasePosition>>();

/** Each position is asked once per page load; a failed probe is forgotten so it can be retried. */
export function probeTablebase(fen: string): Promise<TablebasePosition> {
  let probe = probes.get(fen);
  if (!probe) {
    probe = apiFetch<TablebasePosition>(`/tablebase?fen=${encodeURIComponent(fen)}`).then(
      (p) => p!,
    );
    probes.set(fen, probe);
    probe.catch(() => probes.delete(fen));
  }
  return probe;
}

export interface EndgameAttemptInput {
  success: boolean;
  timeMs: number;
  hints: number;
}

export const recordEndgameAttempt = async (
  target: { lesson: string } | { own: string },
  attempt: EndgameAttemptInput,
) =>
  (await apiFetch<EndgameAttemptResult>(
    'lesson' in target
      ? `/endgames/lessons/${encodeURIComponent(target.lesson)}/attempt`
      : `/endgames/mistakes/${encodeURIComponent(target.own)}/attempt`,
    { method: 'POST', body: JSON.stringify(attempt) },
  ))!;
