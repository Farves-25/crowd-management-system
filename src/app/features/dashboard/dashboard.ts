import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, WritableSignal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ChartData, ChartOptions } from 'chart.js';
import {
  EMPTY,
  Observable,
  catchError,
  concat,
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
import { DAY, HOUR, dayWindow, formatInZone, formatMinutes } from '../../core/time';
import { ChartView } from '../../shared/chart';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { lineDataset, lineOptions } from './charts';

const AUTO_REFRESH_MS = 5 * 60_000;
const MALE = '#7fb2b1';
const FEMALE = '#b5e0df';

// undefined = loading, null = failed
type Loadable<T> = T | null | undefined;

const WHOLE = { maximumFractionDigits: 0 };
const round1 = (n: number) => Math.round(n * 10) / 10;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

@Component({
  selector: 'app-dashboard',
  imports: [ChartView, Icon, NgTemplateOutlet, PageHeader],
  templateUrl: './dashboard.html',
  host: { class: 'block' },
})
export class Dashboard {
  private readonly api = inject(ApiService);
  private readonly ctx = inject(ContextService);
  private readonly socket = inject(SocketService);

  private readonly footfall = signal<Loadable<number>>(undefined);
  private readonly prevFootfall = signal<Loadable<number>>(undefined);
  private readonly dwell = signal<Loadable<number>>(undefined);
  private readonly prevDwell = signal<Loadable<number>>(undefined);
  protected readonly occupancy = signal<Loadable<OccupancyBucket[]>>(undefined);
  private readonly prevOccupancy = signal<Loadable<OccupancyBucket[]>>(undefined);
  protected readonly demographics = signal<Loadable<DemographicsBucket[]>>(undefined);

  protected readonly failed = signal<string[]>([]);
  private readonly loading = signal(true);
  private readonly refreshTick = signal(0);
  // start of every hour in the loaded day
  private readonly hours = signal<number[]>([]);
  private loadedView = '';

  private readonly live = computed(
    () => this.socket.occupancy()[this.ctx.site()?.siteId ?? ''] ?? null,
  );

  protected readonly occupancyKpi = computed(() => {
    const occupancy = this.occupancy();
    const prev = this.prevOccupancy();
    const kpi = { loading: occupancy === undefined, comparing: prev === undefined };

    if (this.ctx.isToday()) {
      const live = this.live();
      const latest = occupancy?.filter((b) => b.utc < this.ctx.now()).at(-1);
      const value = live ?? latest?.avg ?? (occupancy ? 0 : null);
      const yesterday = latest && prev?.find((b) => b.utc === latest.utc - DAY)?.avg;
      return {
        ...kpi,
        title: 'Live Occupancy',
        isLive: live !== null,
        value: value?.toLocaleString('en-US', WHOLE),
        trend: this.trend(value, yesterday),
      };
    }

    const peak = occupancy && Math.max(0, ...occupancy.map((b) => b.avg));
    const prevPeak = prev && Math.max(0, ...prev.map((b) => b.avg));
    return {
      ...kpi,
      title: 'Peak Occupancy',
      value: peak?.toLocaleString('en-US', WHOLE),
      trend: this.trend(peak, prevPeak),
    };
  });

  protected readonly footfallKpi = computed(() => ({
    title: this.ctx.isToday() ? "Today's Footfall" : 'Footfall',
    value: this.footfall()?.toLocaleString('en-US'),
    trend: this.trend(this.footfall(), this.prevFootfall()),
    loading: this.footfall() === undefined,
    comparing: this.prevFootfall() === undefined,
  }));

  protected readonly dwellKpi = computed(() => {
    const dwell = this.dwell();
    return {
      title: 'Avg Dwell Time',
      value: dwell ? formatMinutes(dwell) : null,
      trend: this.trend(dwell, this.prevDwell()),
      loading: dwell === undefined,
      comparing: this.prevDwell() === undefined,
    };
  });

  private readonly labels = computed(() =>
    this.hours().map((h) => formatInZone(h, this.ctx.timezone(), 'time24').replace(/^0/, '')),
  );

  protected readonly occupancyChart = computed<ChartData<'line'>>(() => ({
    labels: this.labels(),
    datasets: [
      lineDataset(
        'Occupancy',
        '#5fa8a4',
        this.perHour(this.occupancy(), (b) => b.avg),
      ),
    ],
  }));

  protected readonly occupancyOptions = computed(() =>
    lineOptions(this.ctx.isToday() ? (this.ctx.now() - this.hours()[0]) / HOUR : null),
  );

  protected readonly hasOccupancy = computed(() => this.occupancy()?.some((b) => b.avg > 0));

  protected readonly demographicsChart = computed<ChartData<'line'>>(() => ({
    labels: this.labels(),
    datasets: [
      lineDataset(
        'Male',
        MALE,
        this.perHour(this.demographics(), (b) => b.male),
      ),
      lineDataset(
        'Female',
        FEMALE,
        this.perHour(this.demographics(), (b) => b.female),
      ),
    ],
  }));

  protected readonly demographicsOptions = lineOptions();

  protected readonly genderSplit = computed(() => {
    const buckets = this.demographics() ?? [];
    const male = sum(buckets.map((b) => b.male));
    const total = male + sum(buckets.map((b) => b.female));
    if (!total) return null;
    const malePct = Math.round((male / total) * 100);
    return { male: malePct, female: 100 - malePct };
  });

  protected readonly splitChart = computed<ChartData<'doughnut'>>(() => {
    const split = this.genderSplit();
    if (!split) return { datasets: [{ data: [1], backgroundColor: '#eef1f3', borderWidth: 0 }] };
    return {
      // female first so the male arc ends up on the left
      labels: ['Females', 'Males'],
      datasets: [
        {
          data: [split.female, split.male],
          backgroundColor: [FEMALE, MALE],
          borderWidth: 0,
          borderRadius: 8,
          spacing: 6,
          hoverOffset: 3,
        },
      ],
    };
  });

  protected readonly splitOptions = computed<ChartOptions<'doughnut'>>(() => ({
    cutout: '80%',
    rotation: 8,
    animation: { duration: 400 },
    plugins: {
      tooltip: {
        enabled: !!this.genderSplit(),
        backgroundColor: '#1f3b3b',
        callbacks: { title: () => '', label: (c) => ` ${c.label}: ${c.parsed}%` },
      },
    },
  }));

  protected readonly noActivity = computed(
    () =>
      !this.loading() &&
      !this.failed().length &&
      !this.footfall() &&
      !this.hasOccupancy() &&
      !this.genderSplit() &&
      !this.live(),
  );

  constructor() {
    const params = computed(() => ({
      site: this.ctx.site(),
      date: this.ctx.date(),
      tick: this.refreshTick(),
    }));
    toObservable(params)
      .pipe(
        switchMap(({ site, date }) => (site ? this.load(site, date) : EMPTY)),
        takeUntilDestroyed(),
      )
      .subscribe();

    // live occupancy comes from the socket, this just refreshes the rest of today
    const timer = setInterval(() => {
      if (this.ctx.isToday() && !this.loading() && !document.hidden) this.refresh();
    }, AUTO_REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected refresh(): void {
    this.refreshTick.update((n) => n + 1);
  }

  // selected day first, then the comparisons. each card fills in as its own data arrives
  private load({ siteId, timezone }: Site, date: string): Observable<unknown> {
    const day = dayWindow(date, timezone);
    const hours: number[] = [];
    for (let t = day.from; t < day.end; t += HOUR) hours.push(t);
    this.hours.set(hours);

    // keep showing the old numbers when it's only a refresh
    const view = siteId + date;
    if (view !== this.loadedView) this.clear();
    this.loadedView = view;
    this.failed.set([]);
    this.loading.set(true);

    const current = { siteId, fromUtc: day.from, toUtc: day.to };
    const previous = { siteId, fromUtc: day.prevFrom, toUtc: day.prevTo };
    const previousDay = { siteId, fromUtc: day.prevFrom, toUtc: day.from };
    const { api } = this;

    return concat(
      merge(
        this.fetch('Footfall', this.footfall, api.footfall(current), (r) => r.footfall),
        this.fetch('Avg Dwell Time', this.dwell, api.dwell(current), (r) => r.avgDwellMinutes),
        this.fetch('Occupancy', this.occupancy, api.occupancy(current), (r) => r.buckets),
        this.fetch('Demographics', this.demographics, api.demographics(current), (r) => r.buckets),
      ),
      merge(
        this.fetch('Footfall', this.prevFootfall, api.footfall(previous), (r) => r.footfall),
        this.fetch('Avg Dwell Time', this.prevDwell, api.dwell(previous), (r) => r.avgDwellMinutes),
        this.fetch('Occupancy', this.prevOccupancy, api.occupancy(previousDay), (r) => r.buckets),
      ),
    ).pipe(finalize(() => this.loading.set(false)));
  }

  private fetch<R, T>(
    name: string,
    target: WritableSignal<Loadable<T>>,
    request: Observable<R>,
    pick: (response: R) => T,
  ): Observable<T | null> {
    return request.pipe(
      map(pick),
      catchError(() => {
        this.failed.update((names) => [...new Set([...names, name])]);
        return of(null);
      }),
      tap((value) => target.set(value)),
    );
  }

  private clear(): void {
    this.footfall.set(undefined);
    this.prevFootfall.set(undefined);
    this.dwell.set(undefined);
    this.prevDwell.set(undefined);
    this.occupancy.set(undefined);
    this.prevOccupancy.set(undefined);
    this.demographics.set(undefined);
  }

  // matches by time, not index, so hours without data stay empty
  private perHour<T extends { utc: number }>(buckets: Loadable<T[]>, pick: (b: T) => number) {
    return this.hours().map((hour) => {
      const bucket = buckets?.find((b) => Math.round((b.utc - hour) / HOUR) === 0);
      return bucket ? round1(pick(bucket)) : null;
    });
  }

  private trend(current: Loadable<number>, previous: Loadable<number>) {
    if (current == null || !previous) return null;
    const pct = ((current - previous) / previous) * 100;
    const other = this.ctx.isToday() ? 'yesterday' : 'previous day';
    if (Math.abs(pct) < 0.5) return { pct: 0, text: `Same as ${other}` };
    return { pct, text: `${Math.abs(pct).toFixed(0)}% ${pct > 0 ? 'More' : 'Less'} than ${other}` };
  }
}
