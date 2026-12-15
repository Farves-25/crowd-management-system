import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ChartData, ChartOptions } from 'chart.js';
import {
  Observable,
  catchError,
  concat,
  filter,
  finalize,
  map,
  merge,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { ApiService } from '../../core/api.service';
import { ContextService } from '../../core/context.service';
import { DemographicsBucket, OccupancyBucket, Site } from '../../core/models';
import { SocketService } from '../../core/socket.service';
import {
  DAY,
  addDays,
  dayWindow,
  formatInZone,
  formatMinutes,
  zonedMidnight,
} from '../../core/time';
import { ChartView, verticalGradient } from '../../shared/chart';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';

const HOUR = 3_600_000;
const AUTO_REFRESH_MS = 5 * 60_000;
const SLOW_MS = 6_000;

const TEAL_LINE = '#5fa8a4';
const MALE = '#7fb2b1';
const FEMALE = '#b5e0df';

// undefined = loading, null = failed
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

const FAILED_LABEL: Record<keyof Metrics, string> = {
  footfall: 'Footfall',
  prevFootfall: 'Footfall',
  dwell: 'Avg Dwell Time',
  prevDwell: 'Avg Dwell Time',
  occupancy: 'Occupancy',
  prevOccupancy: 'Occupancy',
  demographics: 'Demographics',
};

export interface Trend {
  pct: number;
  dir: 'up' | 'down' | 'flat';
  text: string;
}

// matches by time, not index, so half-hour offsets (India) still line up
function slotValues<T extends { utc: number }>(
  slots: number[],
  buckets: Loadable<T[]>,
  pick: (b: T) => number,
) {
  const out: (number | null)[] = slots.map(() => null);
  if (!buckets?.length || !slots.length) return out;
  for (const b of buckets) {
    const i = Math.round((b.utc - slots[0]) / HOUR);
    if (i >= 0 && i < out.length) out[i] = pick(b);
  }
  return out;
}

@Component({
  selector: 'app-dashboard',
  imports: [ChartView, Icon, DecimalPipe, NgTemplateOutlet, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  host: { class: 'block' },
})
export class Dashboard {
  private readonly api = inject(ApiService);
  protected readonly ctx = inject(ContextService);
  private readonly socket = inject(SocketService);

  private readonly refreshTick = signal(0);
  protected readonly data = signal<DashboardState | null>(null);
  private readonly failedKeys = signal<(keyof Metrics)[]>([]);
  protected readonly loading = signal(true);
  protected readonly slow = signal(false);
  private readonly now = signal(Date.now());

  protected readonly formatMinutes = formatMinutes;

  protected readonly failed = computed(() => [
    ...new Set(this.failedKeys().map((k) => FAILED_LABEL[k])),
  ]);

  private readonly live = computed(() => {
    const site = this.ctx.site();
    return site ? this.socket.liveOccupancyFor(site.siteId) : null;
  });

  protected readonly footfallLoading = computed(() => this.data()?.footfall === undefined);
  protected readonly dwellLoading = computed(() => this.data()?.dwell === undefined);
  protected readonly occupancyLoading = computed(() => this.data()?.occupancy === undefined);
  protected readonly demographicsLoading = computed(() => this.data()?.demographics === undefined);

  private trend(cur: Loadable<number>, prev: Loadable<number>): Trend | null {
    if (cur == null || prev == null || prev === 0) return null;
    const raw = ((cur - prev) / prev) * 100;
    const pct = Math.abs(raw);
    const today = this.data()?.isToday ?? true;
    if (pct < 0.5)
      return {
        pct: 0,
        dir: 'flat',
        text: today ? 'Same as yesterday' : 'Same as previous day',
      };
    const up = raw > 0;
    const text = `${up ? 'More' : 'Less'} than ${today ? 'yesterday' : 'previous day'}`;
    return { pct, dir: up ? 'up' : 'down', text };
  }

  protected readonly occupancyKpi = computed(() => {
    const d = this.data();
    if (!d) return null;
    const valid = (d.occupancy ?? []).filter((b) => b.utc < d.fetchedAt);
    const compareLoading = d.prevOccupancy === undefined;
    const prevAt = (utc: number) => d.prevOccupancy?.find((b) => b.utc === utc - DAY)?.avg ?? null;

    if (d.isToday) {
      const live = this.live();
      const latest = valid.at(-1) ?? null;
      const value = live ? live.count : latest ? latest.avg : d.occupancy === null ? null : 0;
      return {
        title: 'Live Occupancy',
        value,
        isLive: !!live,
        trend: latest ? this.trend(value, prevAt(latest.utc)) : null,
        compareLoading,
      };
    }

    const peak = valid.reduce<OccupancyBucket | null>(
      (m, b) => (!m || b.avg > m.avg ? b : m),
      null,
    );
    const prevPeak = (d.prevOccupancy ?? []).reduce((m, b) => Math.max(m, b.avg), 0);
    return {
      title: 'Peak Occupancy',
      value: peak?.avg ?? (d.occupancy === null ? null : 0),
      isLive: false,
      trend: this.trend(peak?.avg, prevPeak || null),
      compareLoading,
    };
  });

  protected readonly footfallTrend = computed(() =>
    this.trend(this.data()?.footfall, this.data()?.prevFootfall),
  );
  protected readonly dwellTrend = computed(() =>
    this.trend(this.data()?.dwell, this.data()?.prevDwell),
  );
  protected readonly footfallCompareLoading = computed(
    () => this.data()?.prevFootfall === undefined,
  );
  protected readonly dwellCompareLoading = computed(() => this.data()?.prevDwell === undefined);

  // Narrow slices of data(), so a chart only redraws (and re-animates) when its own data changes,
  // not every time one of the other API responses lands.
  private readonly slots = computed(() => this.data()?.slots ?? []);
  private readonly chartTz = computed(() => this.data()?.site.timezone ?? null);
  private readonly dayIsToday = computed(() => this.data()?.isToday ?? false);
  private readonly occupancyBuckets = computed(() => this.data()?.occupancy);
  private readonly demographicsBuckets = computed(() => this.data()?.demographics);

  protected readonly labels = computed(() => {
    const tz = this.chartTz();
    return tz ? this.slots().map((s) => formatInZone(s, tz, 'axis')) : [];
  });

  protected readonly occupancyChart = computed<ChartData<'line'>>(() => {
    const slots = this.slots();
    const occupancy = this.occupancyBuckets();
    return {
      labels: this.labels(),
      datasets: [
        {
          label: 'Occupancy',
          data: slotValues(slots, occupancy, (b) => Math.round(b.avg * 10) / 10),
          borderColor: TEAL_LINE,
          backgroundColor: verticalGradient('95,168,164', 0.22),
          fill: 'origin',
          tension: 0.3,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointHoverBackgroundColor: TEAL_LINE,
        },
      ],
    };
  });

  protected readonly occupancyHasData = computed(() =>
    (this.data()?.occupancy ?? []).some((b) => b.avg > 0),
  );

  private readonly liveIndex = computed(() => {
    const slots = this.slots();
    if (!this.dayIsToday() || !slots.length) return null;
    return (this.now() - slots[0]) / HOUR;
  });

  protected readonly demographicsChart = computed<ChartData<'line'>>(() => {
    const slots = this.slots();
    const demographics = this.demographicsBuckets();
    const series = (
      label: string,
      color: string,
      rgb: string,
      pick: (b: DemographicsBucket) => number,
    ) => ({
      label,
      data: slotValues(slots, demographics, pick),
      borderColor: color,
      backgroundColor: verticalGradient(rgb, 0.18),
      fill: 'origin' as const,
      tension: 0.3,
      borderWidth: 2,
      pointRadius: 0,
      pointHoverRadius: 4,
      pointHoverBackgroundColor: color,
    });
    return {
      labels: this.labels(),
      datasets: [
        series('Male', MALE, '127,178,177', (b) => Math.round(b.male * 10) / 10),
        series('Female', FEMALE, '181,224,223', (b) => Math.round(b.female * 10) / 10),
      ],
    };
  });

  protected readonly genderSplit = computed(
    () => {
      const buckets = this.demographicsBuckets() ?? [];
      const male = buckets.reduce((s, b) => s + (b.male || 0), 0);
      const female = buckets.reduce((s, b) => s + (b.female || 0), 0);
      const total = male + female;
      if (!total) return null;
      const malePct = Math.round((male / total) * 100);
      return { male: malePct, female: 100 - malePct };
    },
    { equal: (a, b) => a?.male === b?.male && a?.female === b?.female },
  );

  protected readonly splitChart = computed<ChartData<'doughnut'>>(() => {
    const s = this.genderSplit();
    return {
      // female first so the male arc ends up on the left
      labels: ['Females', 'Males'],
      datasets: [
        {
          data: s ? [s.female, s.male] : [1],
          backgroundColor: s ? [FEMALE, MALE] : ['#eef1f3'],
          borderWidth: 0,
          borderRadius: s ? 8 : 0,
          spacing: s ? 6 : 0,
          hoverOffset: s ? 3 : 0,
        },
      ],
    };
  });

  protected readonly noActivity = computed(() => {
    const d = this.data();
    if (!d || this.loading() || this.failedKeys().length) return false;
    return !d.footfall && !this.occupancyHasData() && !this.genderSplit() && !this.live();
  });

  private lineOptions(withLive: boolean): ChartOptions<'line'> {
    const grid = { color: '#e3e6e9', tickBorderDash: [4, 4] };
    return {
      interaction: { mode: 'index', intersect: false },
      animation: { duration: 300 },
      layout: { padding: { top: withLive ? 10 : 4 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1f3b3b',
          padding: 10,
          boxPadding: 4,
          callbacks: {
            label: (c) =>
              ` ${c.dataset.label}: ${c.parsed.y == null ? '--' : c.parsed.y.toLocaleString('en-US', { maximumFractionDigits: 1 })}`,
          },
        },
        liveMarker: { index: withLive ? this.liveIndex() : null, label: 'LIVE' },
      },
      scales: {
        x: {
          grid: { ...grid, drawTicks: false, display: true },
          border: { display: false, dash: [4, 4] },
          ticks: { maxRotation: 0, autoSkipPadding: 18, padding: 10 },
          title: {
            display: true,
            text: 'Time',
            padding: { top: 8 },
            font: { size: 14 },
          },
        },
        y: {
          beginAtZero: true,
          grace: '10%',
          grid: { ...grid, drawTicks: false },
          border: { display: true, color: '#c9ccd0', dash: [4, 4] },
          ticks: { precision: 0, padding: 10 },
          title: { display: true, text: 'Count', font: { size: 14 } },
        },
      },
    };
  }

  protected readonly occupancyOptions = computed(() => this.lineOptions(true));
  protected readonly demographicsOptions = computed(() => this.lineOptions(false));

  protected readonly doughnutOptions = computed<ChartOptions<'doughnut'>>(() => ({
    cutout: '80%',
    rotation: 8,
    animation: { duration: 400 },
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: !!this.genderSplit(),
        backgroundColor: '#1f3b3b',
        callbacks: { title: () => '', label: (c) => ` ${c.label}: ${c.parsed}%` },
      },
    },
  }));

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

    // live occupancy comes from the socket, this just refreshes the rest of today
    const refreshTimer = setInterval(() => {
      if (this.ctx.isToday() && !this.loading() && document.visibilityState === 'visible')
        this.refresh();
    }, AUTO_REFRESH_MS);
    const clockTimer = setInterval(() => this.now.set(Date.now()), 60_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(refreshTimer);
      clearInterval(clockTimer);
      clearTimeout(slowTimer);
    });
  }

  refresh(): void {
    this.refreshTick.update((n) => n + 1);
  }

  // selected day first, then the comparison windows. each card fills in as its own data arrives
  private load(site: Site, date: string): Observable<unknown> {
    const now = Date.now();
    this.now.set(now);
    const w = dayWindow(date, site.timezone, now);
    const dayEnd = zonedMidnight(addDays(date, 1), site.timezone);
    const slots: number[] = [];
    for (let t = w.from; t < dayEnd; t += HOUR) slots.push(t);

    const prev = this.data();
    const sameView = prev?.site.siteId === site.siteId && prev.date === date;
    this.data.set({
      ...(sameView ? prev : EMPTY_METRICS),
      site,
      date,
      isToday: w.isToday,
      fetchedAt: now,
      slots,
    });
    this.failedKeys.set([]);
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
          this.failedKeys.update((f) => [...f, key]);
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
