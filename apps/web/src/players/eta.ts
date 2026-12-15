const unit = (value: number, name: 'hour' | 'minute' | 'second', language: string) =>
  new Intl.NumberFormat(language, { style: 'unit', unit: name, unitDisplay: 'short' }).format(
    value,
  );

/** A wait in seconds as people say it: to five minutes past an hour, to the minute below one. */
export function formatSpan(seconds: number, language: string): string {
  if (seconds < 60) return unit(Math.max(1, Math.round(seconds)), 'second', language);
  if (seconds < 3600) return unit(Math.round(seconds / 60), 'minute', language);
  const minutes = Math.round(seconds / 300) * 5;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest
    ? `${unit(hours, 'hour', language)} ${unit(rest, 'minute', language)}`
    : unit(hours, 'hour', language);
}
