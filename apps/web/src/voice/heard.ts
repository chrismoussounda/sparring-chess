import { localSan, type Language } from '@sparring/shared';
import { Chess } from 'chess.js';
import { parseVoiceCommand, parseVoiceMove, type ParsedCommand, type VoiceMove } from './parse.js';
import { spokenMove } from './spoken.js';

export type Reading =
  | { kind: 'command'; command: ParsedCommand }
  | { kind: 'move'; move: VoiceMove }
  | { kind: 'choices'; moves: VoiceMove[] }
  | { kind: 'none'; heard: string };

const allowed = (dests: ReadonlyMap<string, readonly string[]>) => (move: VoiceMove) =>
  dests.get(move.from)?.includes(move.to) ?? false;

/**
 * What the recognizer's alternatives (best first) mean on a board whose pieces can go to `dests`.
 * The first alternative that reads as a command or as moves allowed here wins; several moves are
 * for the player to choose from.
 */
export function readHeard(
  alternatives: readonly string[],
  lang: Language,
  fen: string,
  dests: ReadonlyMap<string, readonly string[]>,
): Reading {
  for (const transcript of alternatives) {
    const command = parseVoiceCommand(transcript, lang);
    if (command) return { kind: 'command', command };
    const moves = parseVoiceMove(transcript, lang, fen).filter(allowed(dests));
    if (moves.length === 1) return { kind: 'move', move: moves[0]! };
    if (moves.length > 1) return { kind: 'choices', moves };
  }
  return { kind: 'none', heard: alternatives[0] ?? '' };
}

/** The moves allowed here, as the player would say them, to bias on-device recognition. */
export function movePhrases(
  fen: string,
  lang: Language,
  dests: ReadonlyMap<string, readonly string[]>,
): string[] {
  let moves;
  try {
    moves = new Chess(fen).moves({ verbose: true });
  } catch {
    return [];
  }
  const said = moves
    .filter((m) => dests.get(m.from)?.includes(m.to))
    // chess.js writes English letters, and a French "R" is the king, not the rook.
    .map((m) =>
      spokenMove(localSan(m.san.replace(/[+#]/g, ''), lang), lang).replace(
        /\b([a-h]) ([1-8])\b/g,
        '$1$2',
      ),
    );
  return [...new Set(said)];
}
