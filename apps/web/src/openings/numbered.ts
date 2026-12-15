/** Each move with its number from the position the line starts in: "3... Bc5", "4. c3", "Nf6". */
export function numberedTokens(fen: string, sans: readonly string[]): string[] {
  const [, turn = 'w', , , , full = '1'] = fen.split(' ');
  let number = Number(full);
  let white = turn === 'w';
  return sans.map((san, i) => {
    const text = white ? `${number}. ${san}` : i === 0 ? `${number}... ${san}` : san;
    if (!white) number += 1;
    white = !white;
    return text;
  });
}

export const numberedSans = (fen: string, sans: readonly string[]) =>
  numberedTokens(fen, sans).join(' ');
