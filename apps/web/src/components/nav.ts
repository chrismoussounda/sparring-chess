export type Section = 'home' | 'play' | 'train' | 'progress' | 'account';

export function sectionOf(path: string): Section {
  if (/^\/(play|board|scout)(\/|$)/.test(path)) return 'play';
  if (/^\/(learn|review|puzzles|openings|endgames)(\/|$)/.test(path)) return 'train';
  if (/^\/(u|games)\//.test(path)) return 'progress';
  if (/^\/(account|privacy)(\/|$)/.test(path)) return 'account';
  return 'home';
}
