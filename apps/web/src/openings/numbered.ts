/** Move numbers from the position the line starts in, e.g. "3... Bc5 4. c3 Nf6". */
export function numberedSans(fen: string, sans: readonly string[]): string {
  const [, turn = 'w', , , , full = '1'] = fen.split(' ');
  let number = Number(full);
  let white = turn === 'w';
  return sans
    .map((san, i) => {
      const text = white ? `${number}. ${san}` : i === 0 ? `${number}... ${san}` : san;
      if (!white) number += 1;
      white = !white;
      return text;
    })
    .join(' ');
}
