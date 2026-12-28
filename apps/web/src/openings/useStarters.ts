import {
  BEGINNER_STARTERS,
  REPERTOIRE_COLORS,
  nextStarterDepth,
  starterConflict,
  starterById,
  type RepertoireColor,
  type RepertoireImportResponse,
  type RepertoireMove,
  type StarterRepertoire,
} from '@sparring/shared';
import { useEffect, useState } from 'react';
import { useIsNewPlayer } from '../players/usePlayer.js';
import { fetchRepertoire, loadStarter } from './api.js';
import { useDue } from './useDue.js';

export const beginnerStarters = (color: RepertoireColor): StarterRepertoire[] =>
  BEGINNER_STARTERS[color].map((id) => starterById(id)!);

export type StarterResult = RepertoireImportResponse | 'failed';

/** The starters page: each starter's next step to add, and what the last add did. */
export function useStarters() {
  const [version, setVersion] = useState(0);
  const due = useDue(version);
  const [moves, setMoves] = useState<Record<RepertoireColor, RepertoireMove[]> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, StarterResult>>({});
  useEffect(() => {
    let live = true;
    Promise.all(REPERTOIRE_COLORS.map(fetchRepertoire))
      .then(([white, black]) => live && setMoves({ white: white!.moves, black: black!.moves }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [version]);

  const next = (starter: StarterRepertoire) =>
    moves ? nextStarterDepth(starter, moves[starter.color]) : undefined;
  const conflict = (starter: StarterRepertoire) => {
    const depth = next(starter);
    return moves && depth ? starterConflict(starter, depth, moves[starter.color]) : null;
  };
  const add = async (starter: StarterRepertoire) => {
    const depth = next(starter);
    if (!depth) return;
    setBusy(starter.id);
    const result = await loadStarter(starter.color, starter.id, depth).catch(
      () => 'failed' as const,
    );
    setResults((current) => ({ ...current, [starter.id]: result }));
    setBusy(null);
    setVersion((v) => v + 1);
  };
  const loaded = (color: RepertoireColor) => (due ? due[color].total > 0 : null);
  return { due, loaded, next, conflict, add, busy, results };
}

/** For a new player's drill: the starter ideas to read first. A programme has its own idea. */
export function useStarterDrill(color: RepertoireColor, inProgram: boolean) {
  const isNew = useIsNewPlayer();
  return { ideas: isNew && !inProgram ? beginnerStarters(color) : [] };
}
