export type Section = 'home' | 'play' | 'train' | 'progress' | 'account';

export function sectionOf(path: string): Section {
  if (/^\/(play|board|scout)(\/|$)/.test(path)) return 'play';
  if (/^\/(learn|review|puzzles|openings|camp|endgames)(\/|$)/.test(path)) return 'train';
  if (/^\/(u|games)\//.test(path)) return 'progress';
  if (/^\/(account|privacy|connect-app)(\/|$)/.test(path)) return 'account';
  return 'home';
}

const BOARD_PATH =
  /^\/(board|openings\/(drill|traps)|games\/[^/]+|learn\/vision\/[^/]+|learn\/(?!(openings|online|vision)$)[^/]+)$/;

/**
 * Screens that open on a board for a player, so the shell can make room on the first paint. Not
 * the ones that may have nothing to show (puzzles, review) nor the menu's own pages: guessing a
 * board there hid the navigation, then brought it back.
 */
export const isBoardPath = (path: string) => BOARD_PATH.test(path);
