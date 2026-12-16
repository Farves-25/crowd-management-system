// Backend is all UTC ms, but "today" has to be the site's day, not the browser's.

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

const pad = (n: number) => String(n).padStart(2, '0');

// Swedish locale gives ISO-like output: "2026-10-29 14:05:09"
const zonedIso = (ts: number, timeZone: string) =>
  new Date(ts).toLocaleString('sv-SE', { timeZone });

export function isoDateInZone(ts: number, timeZone: string): string {
  return zonedIso(ts, timeZone).slice(0, 10);
}

function tzOffset(ts: number, timeZone: string): number {
  const local = Date.parse(zonedIso(ts, timeZone).replace(' ', 'T') + 'Z');
  return local - Math.floor(ts / 1000) * 1000;
}

// local midnight of isoDate in timeZone, as UTC ms
function zonedMidnight(isoDate: string, timeZone: string, addDays = 0): number {
  const utcMidnight = Date.parse(isoDate) + addDays * DAY;
  const guess = utcMidnight - tzOffset(utcMidnight, timeZone);
  // second pass in case we crossed a DST change
  return utcMidnight - tzOffset(guess, timeZone);
}

export function dayWindow(isoDate: string, timeZone: string) {
  const now = Date.now();
  const from = zonedMidnight(isoDate, timeZone);
  const end = zonedMidnight(isoDate, timeZone, 1);
  const isToday = now >= from && now < end;
  const to = isToday ? now : end;
  // same length on the previous day, for the % comparisons
  const prevFrom = zonedMidnight(isoDate, timeZone, -1);
  const prevTo = prevFrom + (to - from);
  return { from, to, end, prevFrom, prevTo, isToday };
}

const FORMATS = {
  // 14:05
  time24: { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' },
  // 11:05 AM
  time12: { hour12: true, hour: '2-digit', minute: '2-digit' },
  // October 29, 2026
  date: { day: '2-digit', month: 'long', year: 'numeric' },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

export function formatInZone(ts: number, timeZone: string, format: keyof typeof FORMATS): string {
  return new Date(ts).toLocaleString('en-US', { timeZone, ...FORMATS[format] });
}

// 95 -> "01:35"
export function formatHhMm(minutes: number | null): string {
  if (minutes == null) return '--';
  const total = Math.round(minutes);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

// "08min 30sec", or "1h 05min" past an hour
export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h ? `${h}h ${pad(m)}min` : `${pad(m)}min ${pad(total % 60)}sec`;
}
