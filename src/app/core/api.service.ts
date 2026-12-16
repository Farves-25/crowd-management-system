import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay, tap } from 'rxjs';
import { API_BASE_URL } from './config';
import {
  DemographicsBucket,
  EntryExitRequest,
  EntryExitResponse,
  OccupancyBucket,
  RangeRequest,
  Site,
} from './models';

const TEN_MINUTES = 10 * 60_000;

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Observable<unknown>>();

  sites() {
    return this.http.get<Site[]>(`${API_BASE_URL}/api/sites`);
  }

  footfall(body: RangeRequest) {
    return this.analytics<{ footfall: number }>('footfall', body);
  }

  dwell(body: RangeRequest) {
    return this.analytics<{ avgDwellMinutes: number }>('dwell', body);
  }

  occupancy(body: RangeRequest) {
    return this.analytics<{ buckets: OccupancyBucket[] }>('occupancy', body);
  }

  demographics(body: RangeRequest) {
    return this.analytics<{ buckets: DemographicsBucket[] }>('demographics', body);
  }

  entryExit(body: EntryExitRequest) {
    return this.analytics<EntryExitResponse>('entry-exit', body);
  }

  clearCache(): void {
    this.cache.clear();
  }

  // the analytics API is slow, so past windows (which don't change) are cached
  private analytics<T>(path: string, body: RangeRequest): Observable<T> {
    const request$ = this.http.post<T>(`${API_BASE_URL}/api/analytics/${path}`, body);
    if (body.toUtc > Date.now() - TEN_MINUTES) return request$;

    const key = path + JSON.stringify(body);
    const cached = this.cache.get(key) as Observable<T> | undefined;
    if (cached) return cached;

    const shared$ = request$.pipe(tap({ error: () => this.cache.delete(key) }), shareReplay(1));
    this.cache.set(key, shared$);
    return shared$;
  }
}
