import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ChartData, ChartOptions } from 'chart.js';
import { Observable, catchError, concat, filter, finalize, map, merge, of, switchMap, tap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { ContextService } from '../../core/context.service';
import { DemographicsBucket, OccupancyBucket, Site } from '../../core/models';
import { SocketService } from '../../core/socket.service';
import { DAY, addDays, dayWindow, formatInZone, formatMinutes, zonedMidnight } from '../../core/time';
import { ChartView } from '../../shared/chart';
import { Icon } from '../../shared/icon';

const HOUR = 3_600_000;
const AUTO_REFRESH_MS = 5 * 60_000;
const SLOW_MS = 6_000;

/** `undefined` = still loading, `null` = failed / unavailable. */
type Loadable<T> = T | null | undefined;

interface Metrics {
  footfall: Loadable<number>;
  prevFootfall: Loadable<number>;
  dwell: Loadable<number>;
  prevDwell: Loadable<number>;
  occupancy: Loadable<OccupancyBucket[]>;
  prevOccupancy: Loadable<OccupancyBucket[]>;
  demographics: Loadable<DemographicsBucket[]>;
}

interface DashboardState extends Metrics {
  site: Site;
  date: string;
  isToday: boolean;
  fetchedAt: number;
  /** Hour slots of the selected day (UTC millis of each slot start). */
  slots: number[];
}

const EMPTY_METRICS: Metrics = {
  footfall: undefined,
  prevFootfall: undefined,
  dwell: undefined,
  prevDwell: undefined,
  occupancy: undefined,
  prevOccupancy: undefined,
  demographics: undefined,
};

const LABELS: Record<keyof Metrics, string> = {
  footfall: 'footfall',
  prevFootfall: 'footfall comparison',
  dwell: 'dwell time',
  prevDwell: 'dwell time comparison',
  occupancy: 'occupancy',
  prevOccupancy: 'occupancy comparison',
  demographics: 'demographics',
};

export interface Delta {
  pct: number;
  dir: 'up' | 'down' | 'flat';
}

function delta(cur: Loadable<number>, prev: Loadable<number>): Delta | null {
  if (cur == null || prev == null || prev === 0) return null;
  const pct = ((cur - prev) / prev) * 100;
  return { pct: Math.abs(pct), dir: Math.abs(pct) < 0.05 ? 'flat' : pct > 0 ? 'up' : 'down' };
}

/** Places hourly buckets into the day's hour slots (handles half-hour timezone offsets). */
function slotValues<T extends { utc: number }>(
  slots: number[],
  buckets: Loadable<T[]>,
  pick: (b: T) => number,
  shift = 0,
) {
  const out: (number | null)[] = slots.map(() => null);
  if (!buckets?.length || !slots.length) return out;
  const start = slots[0] - shift;
  for (const b of buckets) {
    const i = Math.round((b.utc - start) / HOUR);
    if (i >= 0 && i < out.length) out[i] = pick(b);
  }
  return out;
}

@Component({
  selector: 'app-dashboard',
  imports: [ChartView, Icon, DecimalPipe, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly api = inject(ApiService);
  protected readonly ctx = inject(ContextService);
  private readonly socket = inject(SocketService);

  private readonly refreshTick = signal(0);
  protected readonly data = signal<DashboardState | null>(null);
  protected readonly failed = signal<string[]>([]);
  protected readonly loading = signal(true);
  protected readonly slow = signal(false);

  protected readonly formatMinutes = formatMinutes;

  /** Real-time occupancy from Socket.IO for the selected site (null until an event arrives). */
  private readonly live = computed(() => {
    const site = this.ctx.site();
    return site ? this.socket.liveOccupancyFor(site.siteId) : null;
  });

  // ---------- Per-section loading flags ----------
  protected readonly footfallLoading = computed(() => this.data()?.footfall === undefined);
  protected readonly dwellLoading = computed(() => this.data()?.dwell === undefined);
  protected readonly occupancyLoading = computed(() => this.data()?.occupancy === undefined);
  protected readonly demographicsLoading = computed(() => this.data()?.demographics === undefined);

  // ---------- KPI: occupancy ----------
  protected readonly occupancyKpi = computed(() => {
    const d = this.data();
    if (!d) return null;
    const tz = d.site.timezone;
    const valid = (d.occupancy ?? []).filter((b) => b.utc < d.fetchedAt);
    const prevLoading = d.prevOccupancy === undefined;
    const prevAt = (utc: number) => d.prevOccupancy?.find((b) => b.utc === utc - DAY)?.avg ?? null;

    if (d.isToday) {
      const live = this.live();
      const latest = valid.at(-1) ?? null;
      const value = live ? live.count : latest ? latest.avg : d.occupancy === null ? null : 0;
      return {
        title: 'Live Occupancy',
        value,
        source: live ? 'live' : 'hourly',
        note: live
          ? `Live · updated ${formatInZone(live.ts, tz, 'time')}`
          : latest
            ? `Hourly average · ${formatInZone(latest.utc, tz, 'hour')}`
            : 'Waiting for live data',
        delta: latest ? delta(value, prevAt(latest.utc)) : null,
        compareLoading: prevLoading,
        compareLabel: 'vs same hour yesterday',
      };
    }

    const peak = valid.reduce<OccupancyBucket | null>((m, b) => (!m || b.avg > m.avg ? b : m), null);
    const prevPeak = (d.prevOccupancy ?? []).reduce((m, b) => Math.max(m, b.avg), 0);
    return {
      title: 'Peak Occupancy',
      value: peak?.avg ?? (d.occupancy === null ? null : 0),
      source: 'hourly',
      note: peak && peak.avg > 0 ? `Busiest hour · ${formatInZone(peak.utc, tz, 'hour')}` : 'No occupancy recorded',
      delta: delta(peak?.avg, prevPeak || null),
      compareLoading: prevLoading,
      compareLabel: 'vs previous day',
    };
  });

  protected readonly footfallDelta = computed(() => delta(this.data()?.footfall, this.data()?.prevFootfall));
  protected readonly dwellDelta = computed(() => delta(this.data()?.dwell, this.data()?.prevDwell));
  protected readonly footfallCompareLoading = computed(() => this.data()?.prevFootfall === undefined);
  protected readonly dwellCompareLoading = computed(() => this.data()?.prevDwell === undefined);
  protected readonly compareLabel = computed(() =>
    this.data()?.isToday ? 'vs same time yesterday' : 'vs previous day',
  );

  // ---------- Charts ----------
  protected readonly labels = computed(() => {
    const d = this.data();
    return d ? d.slots.map((s) => formatInZone(s, d.site.timezone, 'hour')) : [];
  });

  protected readonly occupancyChart = computed<ChartData<'line'>>(() => {
    const d = this.data();
    if (!d) return { labels: [], datasets: [] };
    return {
      labels: this.labels(),
      datasets: [
        {
          label: d.isToday ? 'Today' : 'Selected day',
          data: slotValues(d.slots, d.occupancy, (b) => b.avg),
          borderColor: '#0d6e6e',
          backgroundColor: 'rgba(13,110,110,0.10)',
          fill: true,
          tension: 0.35,
          borderWidth: 2.25,
          pointRadius: 0,
          pointHoverRadius: 4,
        },
        {
          label: d.isToday ? 'Yesterday' : 'Previous day',
          data: slotValues(d.slots, d.prevOccupancy, (b) => b.avg, DAY),
          borderColor: '#9aa8b4',
          borderDash: [5, 4],
          fill: false,
          tension: 0.35,
          borderWidth: 1.5,
          pointRadius: 0,
          pointHoverRadius: 3,
        },
      ],
    };
  });

  protected readonly occupancyHasData = computed(() => {
    const d = this.data();
    return [...(d?.occupancy ?? []), ...(d?.prevOccupancy ?? [])].some((b) => b.avg > 0);
  });

  protected readonly demographicsChart = computed<ChartData<'line'>>(() => {
    const d = this.data();
    if (!d) return { labels: [], datasets: [] };
    return {
      labels: this.labels(),
      datasets: [
        {
          label: 'Male',
          data: slotValues(d.slots, d.demographics, (b) => b.male),
          borderColor: '#2f6fd6',
          backgroundColor: 'rgba(47,111,214,0.08)',
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
        },
        {
          label: 'Female',
          data: slotValues(d.slots, d.demographics, (b) => b.female),
          borderColor: '#d6457a',
          backgroundColor: 'rgba(214,69,122,0.08)',
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
        },
      ],
    };
  });

  protected readonly genderSplit = computed(() => {
    const buckets = this.data()?.demographics ?? [];
    const male = buckets.reduce((s, b) => s + (b.male || 0), 0);
    const female = buckets.reduce((s, b) => s + (b.female || 0), 0);
    const total = male + female;
    if (!total) return null;
    return { male: (male / total) * 100, female: (female / total) * 100 };
  });

  protected readonly splitChart = computed<ChartData<'doughnut'>>(() => {
    const s = this.genderSplit();
    return {
      labels: ['Male', 'Female'],
      datasets: [
        {
          data: s ? [s.male, s.female] : [],
          backgroundColor: ['#2f6fd6', '#d6457a'],
          borderWidth: 0,
          hoverOffset: 4,
        },
      ],
    };
  });

  /** True when the selected day has finished loading and recorded no activity at all. */
  protected readonly noActivity = computed(() => {
    const d = this.data();
    if (!d || this.loading() || this.failed().length) return false;
    return !d.footfall && !(d.occupancy ?? []).some((b) => b.avg > 0) && !this.genderSplit() && !this.live();
  });

  protected readonly lineOptions: ChartOptions<'line'> = {
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 300 },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8 },
      },
      tooltip: {
        callbacks: {
          label: (c) =>
            `${c.dataset.label}: ${c.parsed.y == null ? '—' : c.parsed.y.toLocaleString(undefined, { maximumFractionDigits: 1 })}`,
        },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 14 } },
      y: { beginAtZero: true, grid: { color: '#eef1f4' }, border: { display: false }, ticks: { precision: 0 } },
    },
  };

  protected readonly doughnutOptions: ChartOptions<'doughnut'> = {
    cutout: '72%',
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: (c) => `${c.label}: ${(c.parsed as number).toFixed(1)}%` } },
    },
  };

  constructor() {
    const params = computed(() => {
      const site = this.ctx.site();
      return site ? { site, date: this.ctx.date(), tick: this.refreshTick() } : null;
    });

    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    toObservable(params)
      .pipe(
        filter((p): p is NonNullable<typeof p> => p !== null),
        switchMap((p) => {
          clearTimeout(slowTimer);
          this.slow.set(false);
          slowTimer = setTimeout(() => this.slow.set(true), SLOW_MS);
          return this.load(p.site, p.date).pipe(
            finalize(() => {
              clearTimeout(slowTimer);
              this.slow.set(false);
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    // Keep "today" fresh without hammering the API; live occupancy itself comes from the socket.
    const timer = setInterval(() => {
      if (this.ctx.isToday() && !this.loading() && document.visibilityState === 'visible') this.refresh();
    }, AUTO_REFRESH_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearTimeout(slowTimer);
    });
  }

  refresh(): void {
    this.refreshTick.update((n) => n + 1);
  }

  protected lastUpdated(): string {
    const d = this.data();
    return d ? formatInZone(d.fetchedAt, d.site.timezone, 'time') : '';
  }

  /**
   * Loads the day progressively: the selected day's metrics first, then the comparison
   * windows. Each response is applied as soon as it arrives so cards render independently.
   * On a plain refresh of the same site/day, current values stay visible until replaced.
   */
  private load(site: Site, date: string): Observable<unknown> {
    const now = Date.now();
    const w = dayWindow(date, site.timezone, now);
    const dayEnd = zonedMidnight(addDays(date, 1), site.timezone);
    const slots: number[] = [];
    for (let t = w.from; t < dayEnd; t += HOUR) slots.push(t);

    const prev = this.data();
    const sameView = prev?.site.siteId === site.siteId && prev.date === date;
    this.data.set({ ...(sameView ? prev : EMPTY_METRICS), site, date, isToday: w.isToday, fetchedAt: now, slots });
    this.failed.set([]);
    this.loading.set(true);

    const siteId = site.siteId;
    const cur = { siteId, fromUtc: w.from, toUtc: w.to };
    const cmp = { siteId, fromUtc: w.prevFrom, toUtc: w.prevTo };
    const prevDay = { siteId, fromUtc: w.prevFrom, toUtc: w.from };

    const apply = <K extends keyof Metrics>(key: K, source: Observable<Metrics[K]>) =>
      source.pipe(
        tap((value) => this.data.update((d) => (d ? { ...d, [key]: value } : d))),
        catchError(() => {
          this.data.update((d) => (d ? { ...d, [key]: null } : d));
          this.failed.update((f) => [...f, LABELS[key]]);
          return of(null);
        }),
      );

    return concat(
      merge(
        apply('footfall', this.api.footfall(cur).pipe(map((r) => r.footfall ?? null))),
        apply('dwell', this.api.dwell(cur).pipe(map((r) => r.avgDwellMinutes ?? null))),
        apply('occupancy', this.api.occupancy(cur).pipe(map((r) => r.buckets))),
        apply('demographics', this.api.demographics(cur).pipe(map((r) => r.buckets))),
      ),
      merge(
        apply('prevFootfall', this.api.footfall(cmp).pipe(map((r) => r.footfall ?? null))),
        apply('prevDwell', this.api.dwell(cmp).pipe(map((r) => r.avgDwellMinutes ?? null))),
        apply('prevOccupancy', this.api.occupancy(prevDay).pipe(map((r) => r.buckets))),
      ),
    ).pipe(finalize(() => this.loading.set(false)));
  }
}
