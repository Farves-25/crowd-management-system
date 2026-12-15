import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { DEFAULT_PAGE_SIZE } from '../../core/config';
import { ContextService } from '../../core/context.service';
import { EntryExitRecord, EntryExitResponse } from '../../core/models';
import { dayWindow, formatInZone, formatMinutes } from '../../core/time';
import { Icon } from '../../shared/icon';

const PAGE_SIZES = [10, 25, 50, 100];

@Component({
  selector: 'app-entries',
  imports: [Icon, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './entries.html',
  styleUrl: './entries.scss',
})
export class Entries {
  private readonly api = inject(ApiService);
  protected readonly ctx = inject(ContextService);

  protected readonly pageSizes = PAGE_SIZES;
  protected readonly page = signal(1);
  protected readonly pageSize = signal(DEFAULT_PAGE_SIZE);
  private readonly reloadTick = signal(0);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<EntryExitResponse | null>(null);

  protected readonly records = computed(() => this.result()?.records ?? []);
  protected readonly total = computed(() => this.result()?.totalRecords ?? 0);
  protected readonly totalPages = computed(() => Math.max(this.result()?.totalPages ?? 1, 1));
  protected readonly rangeStart = computed(() => (this.total() ? (this.page() - 1) * this.pageSize() + 1 : 0));
  protected readonly rangeEnd = computed(() => Math.min(this.page() * this.pageSize(), this.total()));

  /** Compact page list with ellipses, e.g. 1 … 4 5 6 … 20 */
  protected readonly pageList = computed<(number | '…')[]>(() => {
    const total = this.totalPages();
    const cur = this.page();
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages = new Set([1, total, cur - 1, cur, cur + 1]);
    if (cur <= 3) [2, 3, 4].forEach((p) => pages.add(p));
    if (cur >= total - 2) [total - 3, total - 2, total - 1].forEach((p) => pages.add(p));
    const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
    const out: (number | '…')[] = [];
    sorted.forEach((p, i) => {
      if (i > 0 && p - sorted[i - 1] > 1) out.push('…');
      out.push(p);
    });
    return out;
  });

  protected readonly skeletonRows = Array.from({ length: 8 });
  protected readonly formatMinutes = formatMinutes;

  constructor() {
    // Return to page 1 whenever the site, day or page size changes.
    effect(() => {
      this.ctx.site();
      this.ctx.date();
      this.pageSize();
      untracked(() => this.page.set(1));
    });

    const params = computed(() => {
      const site = this.ctx.site();
      if (!site) return null;
      return { site, date: this.ctx.date(), page: this.page(), size: this.pageSize(), tick: this.reloadTick() };
    });

    toObservable(params)
      .pipe(
        filter((p): p is NonNullable<typeof p> => p !== null),
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap((p) => {
          const w = dayWindow(p.date, p.site.timezone);
          return this.api
            .entryExit({ siteId: p.site.siteId, fromUtc: w.from, toUtc: w.to, pageNumber: p.page, pageSize: p.size })
            .pipe(
              map((r) => ({ ok: true as const, r })),
              catchError(() => of({ ok: false as const })),
            );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((res) => {
        this.loading.set(false);
        if (res.ok) this.result.set(res.r);
        else this.error.set('Could not load crowd entries.');
      });
  }

  protected goTo(p: number): void {
    const next = Math.min(Math.max(1, p), this.totalPages());
    if (next !== this.page()) this.page.set(next);
  }

  protected onPageSize(event: Event): void {
    this.pageSize.set(Number((event.target as HTMLSelectElement).value));
  }

  protected reload(): void {
    this.reloadTick.update((n) => n + 1);
  }

  protected time(ts: number | null): string {
    return ts == null ? '' : formatInZone(ts, this.ctx.timezone(), 'time');
  }

  protected date(ts: number): string {
    return formatInZone(ts, this.ctx.timezone(), 'date');
  }

  protected initials(name: string): string {
    return (
      (name ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]!.toUpperCase())
        .join('') || '?'
    );
  }

  protected gender(r: EntryExitRecord): 'male' | 'female' | null {
    const g = (r.gender ?? '').toLowerCase();
    return g === 'male' || g === 'female' ? g : null;
  }

  protected trackRecord(r: EntryExitRecord): string {
    return `${r.personId}-${r.entryUtc}`;
  }
}
