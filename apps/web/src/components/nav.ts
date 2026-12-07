export type Section = 'home' | 'play' | 'train' | 'progress' | 'account';

const BOARD_ROUTES = [
  /^\/play$/,
  /^\/board$/,
  /^\/games\//,
  /^\/puzzles$/,
  /^\/openings\/(drill|traps)$/,
  /^\/endgames$/,
  /^\/learn\/(?!(vision|openings)$)./,
  /^\/review$/,
];

export function sectionOf(path: string): Section {
  if (/^\/(play|board|scout)(\/|$)/.test(path)) return 'play';
  if (/^\/(learn|review|puzzles|openings|endgames)(\/|$)/.test(path)) return 'train';
  if (/^\/(u|games)\//.test(path)) return 'progress';
  if (/^\/(account|privacy)(\/|$)/.test(path)) return 'account';
  return 'home';
}

export function isBoardRoute(path: string): boolean {
  return BOARD_ROUTES.some((re) => re.test(path));
}
