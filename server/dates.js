/** Local calendar date as YYYY-MM-DD (what a hotel means by "today"). */
export function isoDate(date = new Date()) {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 10);
}

export function addDays(dateString, days) {
  const d = new Date(`${dateString}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "2 nights", "1 night" */
export function nightsBetween(arrival, departure) {
  if (!arrival || !departure) return null;
  const ms = Date.parse(`${departure}T12:00:00Z`) - Date.parse(`${arrival}T12:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}
