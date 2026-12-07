import {
  BEGINNER_STARTERS,
  REPERTOIRE_COLORS,
  STARTER_DEPTHS,
  starterById,
  type DrillAnswerResponse,
  type RepertoireColor,
  type StarterRepertoire,
} from '@sparring/shared';
import { useState } from 'react';
import { useIsNewPlayer } from '../players/usePlayer.js';
import { loadStarter } from './api.js';
import { useDue } from './useDue.js';

export const beginnerStarters = (color: RepertoireColor): StarterRepertoire[] =>
  BEGINNER_STARTERS[color].map((id) => starterById(id)!);

export async function loadBeginnerStarters() {
  for (const color of REPERTOIRE_COLORS) {
    for (const starter of beginnerStarters(color)) {
      await loadStarter(color, starter.id, STARTER_DEPTHS[0]);
    }
  }
}

function useLoadStarters(onLoaded: () => void) {
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const load = async () => {
    setState('loading');
    try {
      await loadBeginnerStarters();
      setState('idle');
      onLoaded();
      return true;
    } catch {
      setState('failed');
      return false;
    }
  };
  return { load, busy: state === 'loading', failed: state === 'failed' };
}

/** The starters page: a colour counts as loaded once its repertoire has moves. */
export function useStarters() {
  const [version, setVersion] = useState(0);
  const due = useDue(version);
  const loading = useLoadStarters(() => setVersion((v) => v + 1));
  const loaded = (color: RepertoireColor) => (due ? due[color].total > 0 : null);
  return { due, loaded, ...loading };
}

/** For a new player's drill: the starter ideas to read first, and whether an answer grew them. */
export function useStarterDrill(color: RepertoireColor) {
  const isNew = useIsNewPlayer();
  const [grown, setGrown] = useState(false);
  return {
    ideas: isNew ? beginnerStarters(color) : [],
    grown,
    onAnswer: (answer: DrillAnswerResponse) => {
      if (answer.grown) setGrown(true);
    },
  };
}
