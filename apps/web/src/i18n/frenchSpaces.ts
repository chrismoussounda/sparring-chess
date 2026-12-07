// French puts a space before : ; ! ? » and after «; a normal space lets the line break there.
const fix = (text: string) => text.replace(/ ([:;!?»])/g, ' $1').replace(/« /g, '« ');

export function frenchSpaces<T>(value: T): T {
  if (typeof value === 'string') return fix(value) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, frenchSpaces(inner)]),
    ) as T;
  }
  return value;
}
