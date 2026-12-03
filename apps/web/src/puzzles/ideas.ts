import { isPuzzleTheme, PUZZLE_THEME_GROUPS, type PuzzleSource } from '@sparring/shared';
import { isIdeaMotif } from '@sparring/tactics';

const PHASES: ReadonlySet<string> = new Set(PUZZLE_THEME_GROUPS.phases);

// Lichess also tags a puzzle with its phase, length and origin (master, superGM…): not ideas.
export const puzzleIdeas = (motifs: readonly string[], source: PuzzleSource) =>
  motifs.filter(
    (motif) =>
      isIdeaMotif(motif) && (source !== 'lichess' || (isPuzzleTheme(motif) && !PHASES.has(motif))),
  );

/** The themes of a Lichess puzzle worth naming, mates included. */
export const lichessThemes = (motifs: readonly string[]) =>
  motifs.filter((motif) => isPuzzleTheme(motif) && !PHASES.has(motif));
