import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { Site } from './models';
import { isoDateInZone } from './time';

const SITE_KEY = 'cms.siteId';

@Injectable({ providedIn: 'root' })
export class ContextService {
  private readonly api = inject(ApiService);

  readonly sites = signal<Site[]>([]);
  readonly sitesLoading = signal(false);
  readonly sitesError = signal<string | null>(null);

  private readonly selectedSiteId = signal<string | null>(this.readStoredSite());
  readonly site = computed<Site | null>(() => {
    const list = this.sites();
    return list.find((s) => s.siteId === this.selectedSiteId()) ?? list[0] ?? null;
  });
  readonly timezone = computed(
    () => this.site()?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  );

  // null = follow "today"
  private readonly pickedDate = signal<string | null>(null);
  // ticks every minute so "today" rolls over at midnight
  private readonly clock = signal(Date.now());
  readonly today = computed(() => isoDateInZone(this.clock(), this.timezone()));
  readonly date = computed(() => this.pickedDate() ?? this.today());
  readonly isToday = computed(() => this.date() === this.today());

  constructor() {
    setInterval(() => this.clock.set(Date.now()), 60_000);
  }

  async loadSites(): Promise<void> {
    if (this.sites().length || this.sitesLoading()) return;
    this.sitesLoading.set(true);
    this.sitesError.set(null);
    try {
      this.sites.set(await firstValueFrom(this.api.sites()));
      if (!this.sites().length) this.sitesError.set('No sites are available for this account.');
    } catch {
      this.sitesError.set('Could not load sites.');
    } finally {
      this.sitesLoading.set(false);
    }
  }

  selectSite(siteId: string): void {
    this.selectedSiteId.set(siteId);
    try {
      localStorage.setItem(SITE_KEY, siteId);
    } catch {
      /* ignore */
    }
  }

  selectDate(isoDate: string | null): void {
    this.pickedDate.set(!isoDate || isoDate >= this.today() ? null : isoDate);
  }

  reset(): void {
    this.sites.set([]);
    this.pickedDate.set(null);
    this.sitesError.set(null);
  }

  private readStoredSite(): string | null {
    try {
      return localStorage.getItem(SITE_KEY);
    } catch {
      return null;
    }
  }
}
