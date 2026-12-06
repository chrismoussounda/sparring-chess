export interface Range {
  min: number;
  max: number;
  step: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rounds to the step grid counted from min; toFixed drops float noise such as 0.30000000000000004. */
export function snap(value: number, { min, max, step }: Range): number {
  const snapped = Math.round((value - min) / step) * step + min;
  return clamp(Number(snapped.toFixed(10)), min, max);
}

export function valueAt(fraction: number, range: Range): number {
  return snap(range.min + clamp(fraction, 0, 1) * (range.max - range.min), range);
}

export function fractionOf(value: number, { min, max }: Range): number {
  return max === min ? 0 : clamp((value - min) / (max - min), 0, 1);
}

/** The slider value a key moves to, or null when the key is not the slider's. */
export function sliderKey(key: string, value: number, range: Range): number | null {
  const page = Math.max(range.step, (range.max - range.min) / 10);
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return snap(value + range.step, range);
    case 'ArrowLeft':
    case 'ArrowDown':
      return snap(value - range.step, range);
    case 'PageUp':
      return snap(value + page, range);
    case 'PageDown':
      return snap(value - page, range);
    case 'Home':
      return range.min;
    case 'End':
      return range.max;
    default:
      return null;
  }
}

/** Where a list's highlight goes on a key, or null when the key is not a move. */
export function listKey(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case 'ArrowDown':
      return Math.min(count - 1, current + 1);
    case 'ArrowUp':
      return Math.max(0, current - 1);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'PageDown':
      return Math.min(count - 1, current + 10);
    case 'PageUp':
      return Math.max(0, current - 10);
    default:
      return null;
  }
}

/** Arrow keys in a radio group wrap around, as in native radio groups. */
export function radioKey(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** The next label after `from` that starts with the typed text, searching round the list. */
export function typeahead(labels: string[], query: string, from: number): number | null {
  const q = query.toLocaleLowerCase();
  if (!q) return null;
  // A repeated letter steps through the matches instead of staying on the first.
  const start = q.length === 1 || from < 0 ? from + 1 : from;
  for (let i = 0; i < labels.length; i++) {
    const index = (start + i) % labels.length;
    if (labels[index]!.toLocaleLowerCase().startsWith(q)) return index;
  }
  return null;
}

/** Parses typed digits for a number field: null while the text is not a number yet. */
export function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}
