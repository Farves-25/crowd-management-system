import { DecimalPipe, TitleCasePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, concat, map, of, switchMap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { ContextService } from '../../core/context.service';
import { EntryExitRecord, EntryExitResponse, Site } from '../../core/models';
import { HOUR, dayWindow, formatHhMm, formatInZone } from '../../core/time';
import { Icon } from '../../shared/icon';
import { initials } from '../../shared/initials';
import { PageHeader } from '../../shared/page-header';

const PAGE_SIZE = 10;
const AVATAR_COLORS = ['#7fb2b1', '#47b2b0', '#0a5a59', '#5fa8a4', '#1f3b3b', '#2f8f8a'];

const visitKey = (r: EntryExitRecord) => `${r.personId}-${r.entryUtc}`;

@Component({
  selector: 'app-entries',
  imports: [Icon, DecimalPipe, TitleCasePipe, PageHeader],
  templateUrl: './entries.html',
  host: { class: 'block' },
})
export class Entries {
  private readonly api = inject(ApiService);
  private readonly ctx = inject(ContextService);

  // back to page 1 when the site or date changes
  protected readonly page = linkedSignal({
    source: () => [this.ctx.site(), this.ctx.date()],
    computation: () => 1,
  });
  private readonly reloadTick = signal(0);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly result = signal<EntryExitResponse | null>(null);
  protected readonly records = computed(() => this.result()?.records ?? []);
  protected readonly totalPages = computed(() => this.result()?.totalPages || 1);

  // 1 2 3 ... 740  /  1 ... 9 10 11 ... 740
  protected readonly pageItems = computed(() => {
    const total = this.totalPages();
    const current = this.page();
    const pages = Array.from({ length: total }, (_, i) => i + 1).filter(
      (p) =>
        total <= 6 ||
        p === 1 ||
        p === total ||
        Math.abs(p - current) <= 1 ||
        (current <= 3 && p <= 3) ||
        (current >= total - 2 && p >= total - 2),
    );
    // gap = show "..." before this page
    return pages.map((page, i) => ({ page, gap: i > 0 && page - pages[i - 1] > 1 }));
  });

  // the "..." that is currently turned into a page input
  protected readonly jumpGap = signal<number | null>(null);
  private readonly jumpInput = viewChild<ElementRef<HTMLInputElement>>('jump');

  protected readonly skeletonRows = Array(PAGE_SIZE);
  protected readonly visitKey = visitKey;
  protected readonly initials = initials;
  protected readonly dwell = formatHhMm;

  constructor() {
    effect(() => this.jumpInput()?.nativeElement.focus());

    const params = computed(() => ({
      site: this.ctx.site(),
      date: this.ctx.date(),
      page: this.page(),
      tick: this.reloadTick(),
    }));
    toObservable(params)
      .pipe(
        switchMap(({ site, date, page }) => {
          if (!site) return EMPTY;
          this.loading.set(true);
          this.error.set(false);
          return this.load(site, date, page).pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        this.loading.set(false);
        if (result) this.result.set(result);
        else this.error.set(true);
      });
  }

  private load({ siteId, timezone }: Site, date: string, pageNumber: number) {
    const day = dayWindow(date, timezone);
    return this.api
      .entryExit({ siteId, fromUtc: day.from, toUtc: day.to, pageNumber, pageSize: PAGE_SIZE })
      .pipe(
        // show the page right away, then again once late exits are filled in
        switchMap((res) =>
          concat(of(res), day.isToday ? EMPTY : this.fillLateExits(res, siteId, day.to)),
        ),
      );
  }

  // The API only gives an exit if it's inside the requested range, so people who came in
  // just before midnight have no exit/dwell. Look a few hours into the next day and patch them.
  private fillLateExits(
    res: EntryExitResponse,
    siteId: string,
    dayEnd: number,
  ): Observable<EntryExitResponse> {
    const open = res.records.filter((r) => r.exitUtc == null);
    if (!open.length) return EMPTY;

    return this.api
      .entryExit({
        siteId,
        fromUtc: Math.min(...open.map((r) => r.entryUtc)),
        // longest visit in the sample data is ~110 min
        toUtc: Math.min(dayEnd + 3 * HOUR, Date.now()),
        pageNumber: 1,
        // enough to get the whole window in one request
        pageSize: 2000,
      })
      .pipe(
        map((later) => {
          const closed = new Map(
            later.records.filter((r) => r.exitUtc != null).map((r) => [visitKey(r), r]),
          );
          return { ...res, records: res.records.map((r) => closed.get(visitKey(r)) ?? r) };
        }),
        // not worth an error banner, the rows just keep showing "--"
        catchError(() => EMPTY),
      );
  }

  protected goTo(page: number): void {
    this.jumpGap.set(null);
    this.page.set(Math.min(Math.max(1, page), this.totalPages()));
  }

  protected jumpTo(value: string): void {
    this.goTo(Math.round(Number(value)) || this.page());
  }

  protected reload(): void {
    this.reloadTick.update((n) => n + 1);
  }

  protected time(ts: number | null): string {
    return ts == null ? '--' : formatInZone(ts, this.ctx.timezone(), 'time12');
  }

  protected date(ts: number | null): string {
    return ts == null ? '' : formatInZone(ts, this.ctx.timezone(), 'date');
  }

  protected avatarColor(name: string | null): string {
    return AVATAR_COLORS[(name?.length ?? 0) % AVATAR_COLORS.length];
  }
}
