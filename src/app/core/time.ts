/**
 * Timezone helpers. The backend stores everything in UTC epoch millis while each site has its
 * own IANA timezone, so "today" must be computed in the site's timezone, not the browser's.
 */

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

function zonedParts(ts: number, timeZone: string) {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(timeZone).formatToParts(ts)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Offset (ms) of `timeZone` from UTC at instant `ts`. */
function tzOffset(ts: number, timeZone: string): number {
  const p = zonedParts(ts, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ts / 1000) * 1000;
}

/** `YYYY-MM-DD` of instant `ts` in `timeZone`. */
export function isoDateInZone(ts: number, timeZone: string): string {
  const p = zonedParts(ts, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** UTC millis of local midnight of `isoDate` (YYYY-MM-DD) in `timeZone`. DST-safe. */
export function zonedMidnight(isoDate: string, timeZone: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let ts = guess - tzOffset(guess, timeZone);
  // Re-evaluate once in case the offset differs at the corrected instant (DST transitions).
  ts = guess - tzOffset(ts, timeZone);
  return ts;
}

/** Adds `days` to an ISO date string. */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export interface DayWindow {
  /** Window for the selected day: local midnight → now (if today) or end of day. */
  from: number;
  to: number;
  /** Same-length window on the previous day, for like-for-like comparisons. */
  prevFrom: number;
  prevTo: number;
  isToday: boolean;
}

/** Builds the analytics window for `isoDate` in `timeZone`. */
export function dayWindow(isoDate: string, timeZone: string, now = Date.now()): DayWindow {
  const from = zonedMidnight(isoDate, timeZone);
  const end = zonedMidnight(addDays(isoDate, 1), timeZone);
  const prevFrom = zonedMidnight(addDays(isoDate, -1), timeZone);
  const isToday = now >= from && now < end;
  const to = isToday ? now : end;
  return { from, to, prevFrom, prevTo: prevFrom + (to - from), isToday };
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

/** Formats an instant in the site's timezone, e.g. "14:05" or "29 Oct 2026, 14:05:09". */
export function formatInZone(ts: number, timeZone: string, style: 'time' | 'hour' | 'datetime' | 'date'): string {
  const key = `${timeZone}|${style}`;
  let f = timeFormatters.get(key);
  if (!f) {
    const opts: Intl.DateTimeFormatOptions = { timeZone, hourCycle: 'h23' };
    if (style === 'time') Object.assign(opts, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    if (style === 'hour') Object.assign(opts, { hour: '2-digit', minute: '2-digit' });
    if (style === 'date') Object.assign(opts, { day: '2-digit', month: 'short', year: 'numeric' });
    if (style === 'datetime')
      Object.assign(opts, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    f = new Intl.DateTimeFormat('en-GB', opts);
    timeFormatters.set(key, f);
  }
  return f.format(ts);
}

/** Human readable duration from minutes: 22.34 → "22m 20s", 95 → "1h 35m". */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes)) return '—';
  const totalSec = Math.round(minutes * 60);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}
