import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { DEFAULT_PAGE_SIZE } from '../../core/config';
import { ContextService } from '../../core/context.service';
import { I18nService } from '../../core/i18n.service';
import { EntryExitRecord, EntryExitResponse } from '../../core/models';
import { dayWindow, formatHhMm, formatInZone } from '../../core/time';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';

type PageItem = { kind: 'page'; n: number } | { kind: 'gap'; id: number };

@Component({
  selector: 'app-entries',
  imports: [Icon, DecimalPipe, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './entries.html',
  styleUrl: './entries.scss',
})
export class Entries {
  private readonly api = inject(ApiService);
  protected readonly ctx = inject(ContextService);
  protected readonly i18n = inject(I18nService);

  protected readonly page = signal(1);
  protected readonly pageSize = DEFAULT_PAGE_SIZE;
  private readonly reloadTick = signal(0);
  /** Which "…" gap is currently showing the jump-to-page input. */
  protected readonly jumpGap = signal<number | null>(null);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<EntryExitResponse | null>(null);

  protected readonly records = computed(() => this.result()?.records ?? []);
  protected readonly total = computed(() => this.result()?.totalRecords ?? 0);
  protected readonly totalPages = computed(() => Math.max(this.result()?.totalPages ?? 1, 1));

  /** Compact page list, e.g. 1 2 3 … 740  or  1 … 9 10 11 … 740 */
  protected readonly pageItems = computed<PageItem[]>(() => {
    const total = this.totalPages();
    const cur = this.page();
    if (total <= 6)
      return Array.from({ length: total }, (_, i) => ({ kind: 'page' as const, n: i + 1 }));
    const pages = new Set([1, total, cur - 1, cur, cur + 1]);
    if (cur <= 3) [2, 3].forEach((p) => pages.add(p));
    if (cur >= total - 2) [total - 2, total - 1].forEach((p) => pages.add(p));
    const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
    const out: PageItem[] = [];
    sorted.forEach((p, i) => {
      if (i > 0 && p - sorted[i - 1] > 1) out.push({ kind: 'gap', id: i });
      out.push({ kind: 'page', n: p });
    });
    return out;
  });

  protected readonly skeletonRows = Array.from({ length: DEFAULT_PAGE_SIZE });

  constructor() {
    // Return to page 1 whenever the site or day changes.
    effect(() => {
      this.ctx.site();
      this.ctx.date();
      untracked(() => this.page.set(1));
    });

    const params = computed(() => {
      const site = this.ctx.site();
      if (!site) return null;
      return { site, date: this.ctx.date(), page: this.page(), tick: this.reloadTick() };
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
            .entryExit({
              siteId: p.site.siteId,
              fromUtc: w.from,
              toUtc: w.to,
              pageNumber: p.page,
              pageSize: this.pageSize,
            })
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
        else this.error.set(this.i18n.t('entriesFailed'));
      });
  }

  protected goTo(p: number): void {
    if (!Number.isFinite(p)) return;
    const next = Math.min(Math.max(1, Math.round(p)), this.totalPages());
    this.jumpGap.set(null);
    if (next !== this.page()) this.page.set(next);
  }

  protected openJump(id: number): void {
    this.jumpGap.set(id);
    setTimeout(() => (document.querySelector('.jump input') as HTMLInputElement | null)?.focus());
  }

  protected submitJump(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (value) this.goTo(value);
    else this.jumpGap.set(null);
  }

  protected reload(): void {
    this.reloadTick.update((n) => n + 1);
  }

  protected time(ts: number | null): string {
    return ts == null ? '--' : formatInZone(ts, this.ctx.timezone(), 'time12', this.i18n.locale());
  }

  protected fullDate(ts: number | null): string {
    return ts == null ? '' : formatInZone(ts, this.ctx.timezone(), 'date', this.i18n.locale());
  }

  protected dwell(r: EntryExitRecord): string {
    return formatHhMm(r.dwellMinutes);
  }

  protected initials(name: string): string {
    return (
      (name ?? '')
        .replace(/^(mr|mrs|ms|miss|dr)\.?\s+/i, '')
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

  /** Stable avatar tint per person, drawn from the design's teal palette. */
  protected tint(r: EntryExitRecord): string {
    const tints = ['#7fb2b1', '#47b2b0', '#0a5a59', '#5fa8a4', '#1f3b3b', '#2f8f8a'];
    let h = 0;
    for (const c of r.personId ?? r.personName ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return tints[h % tints.length];
  }

  protected trackRecord(r: EntryExitRecord): string {
    return `${r.personId}-${r.entryUtc}`;
  }
}
