// Backend is all UTC ms, but "today" has to be the site's day, not the browser's.

export const HOUR = 3_600_000;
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
  return out as {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
  };
}

function tzOffset(ts: number, timeZone: string): number {
  const p = zonedParts(ts, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ts / 1000) * 1000;
}

export function isoDateInZone(ts: number, timeZone: string): string {
  const p = zonedParts(ts, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

// local midnight of isoDate in timeZone, as UTC ms
export function zonedMidnight(isoDate: string, timeZone: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let ts = guess - tzOffset(guess, timeZone);
  // second pass in case we crossed a DST change
  ts = guess - tzOffset(ts, timeZone);
  return ts;
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export interface DayWindow {
  from: number;
  to: number;
  // same length on the previous day, for the % comparisons
  prevFrom: number;
  prevTo: number;
  isToday: boolean;
}

export function dayWindow(isoDate: string, timeZone: string, now = Date.now()): DayWindow {
  const from = zonedMidnight(isoDate, timeZone);
  const end = zonedMidnight(addDays(isoDate, 1), timeZone);
  const prevFrom = zonedMidnight(addDays(isoDate, -1), timeZone);
  const isToday = now >= from && now < end;
  const to = isToday ? now : end;
  return { from, to, prevFrom, prevTo: prevFrom + (to - from), isToday };
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

export type ZoneFormat =
  // 14:05:09
  | 'time'
  // 14:05
  | 'hm'
  // 8:00 (chart axis)
  | 'axis'
  // 11:05 AM
  | 'time12'
  // 29 Oct 2026
  | 'date'
  // October 29 2026
  | 'longDate';

export function formatInZone(
  ts: number,
  timeZone: string,
  style: ZoneFormat,
  locale = 'en-US',
): string {
  const key = `${timeZone}|${style}|${locale}`;
  let f = timeFormatters.get(key);
  if (!f) {
    const opts: Intl.DateTimeFormatOptions = { timeZone };
    switch (style) {
      case 'time':
        Object.assign(opts, {
          hourCycle: 'h23',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        break;
      case 'hm':
        Object.assign(opts, { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
        break;
      case 'axis':
        Object.assign(opts, { hourCycle: 'h23', hour: 'numeric', minute: '2-digit' });
        break;
      case 'time12':
        Object.assign(opts, { hour12: true, hour: '2-digit', minute: '2-digit' });
        break;
      case 'date':
        Object.assign(opts, { day: '2-digit', month: 'short', year: 'numeric' });
        break;
      case 'longDate':
        Object.assign(opts, { day: '2-digit', month: 'long', year: 'numeric' });
        break;
    }
    f = new Intl.DateTimeFormat(locale, opts);
    timeFormatters.set(key, f);
  }
  const out = f.format(ts);
  // no comma in the design
  if (style === 'longDate') return out.replace(/,/g, '');
  if (style === 'axis') return out.replace(/^0(\d)/, '$1');
  return out;
}

// 22.34 -> "00:22", 95 -> "01:35"
export function formatHhMm(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes)) return '--';
  const total = Math.round(minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// "08min 30sec", or "1h 05min" past an hour
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes)) return '--';
  const totalSec = Math.round(minutes * 60);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}min`;
  return `${String(m).padStart(2, '0')}min ${String(s).padStart(2, '0')}sec`;
}
