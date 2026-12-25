/** Whole local calendar days from `now` until 1 January 2030. */
export function daysTo2030(now: Date) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((Date.UTC(2030, 0, 1) - today) / 86_400_000));
}
