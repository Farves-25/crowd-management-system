import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { Site } from './models';
import { isoDateInZone } from './time';

const SITE_KEY = 'cms.siteId';

// the site and day selected in the top bar, shared by all pages
@Injectable({ providedIn: 'root' })
export class ContextService {
  private readonly api = inject(ApiService);

  readonly sites = signal<Site[]>([]);
  readonly sitesLoading = signal(false);
  readonly sitesError = signal<string | null>(null);

  private readonly siteId = signal(localStorage.getItem(SITE_KEY));
  readonly site = computed(
    () => this.sites().find((s) => s.siteId === this.siteId()) ?? this.sites()[0] ?? null,
  );
  readonly timezone = computed(() => this.site()?.timezone ?? 'UTC');

  // ticks every minute so "today" rolls over at midnight
  readonly now = signal(Date.now());
  // null = follow "today"
  private readonly pickedDate = signal<string | null>(null);
  readonly today = computed(() => isoDateInZone(this.now(), this.timezone()));
  readonly date = computed(() => this.pickedDate() ?? this.today());
  readonly isToday = computed(() => this.date() === this.today());

  constructor() {
    setInterval(() => this.now.set(Date.now()), 60_000);
  }

  async loadSites(): Promise<void> {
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
    this.siteId.set(siteId);
    localStorage.setItem(SITE_KEY, siteId);
  }

  selectDate(isoDate: string | null): void {
    this.pickedDate.set(!isoDate || isoDate >= this.today() ? null : isoDate);
  }

  reset(): void {
    this.sites.set([]);
    this.pickedDate.set(null);
  }
}
