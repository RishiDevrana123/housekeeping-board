/** Date helpers. Room dates are calendar dates (YYYY-MM-DD), not instants. */

export function parseDateOnly(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatHeaderDate(iso) {
  const date = parseDateOnly(iso) ?? new Date();
  return date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatStay(arrival, departure) {
  const a = parseDateOnly(arrival);
  if (!a) return '';
  const d = parseDateOnly(departure);
  const month = (date) => date.toLocaleDateString('en-GB', { month: 'short' });
  if (!d) return `${a.getDate()} ${month(a)}`;
  if (a.getMonth() === d.getMonth()) {
    return `${a.getDate()}–${d.getDate()} ${month(d)}`;
  }
  return `${a.getDate()} ${month(a)} – ${d.getDate()} ${month(d)}`;
}

export function formatTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(iso) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function nightsLabel(n) {
  if (n === null || n === undefined) return '';
  return `${n} night${n === 1 ? '' : 's'}`;
}

export function initials(name) {
  if (!name) return '';
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function firstName(name) {
  return name?.split(/\s+/)[0] ?? '';
}

export function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}
