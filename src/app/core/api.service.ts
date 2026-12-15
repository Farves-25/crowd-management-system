import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay, tap } from 'rxjs';
import { API_BASE_URL } from './config';
import {
  DemographicsResponse,
  DwellResponse,
  EntryExitRequest,
  EntryExitResponse,
  FootfallResponse,
  OccupancyResponse,
  RangeRequest,
  Site,
} from './models';

/** Windows ending at least this long ago are treated as immutable history and cached. */
const SETTLED_MS = 10 * 60_000;
const CACHE_LIMIT = 300;

/**
 * Thin typed client for the Crowd Management REST API.
 * Analytics over past windows never change, and the backend is comparatively slow
 * (seconds per aggregation), so settled windows are memoised in memory for the session.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_BASE_URL}/api`;
  private readonly cache = new Map<string, Observable<unknown>>();

  sites(): Observable<Site[]> {
    return this.http
      .get<Site[]>(`${this.base}/sites`)
      .pipe(map((s) => (Array.isArray(s) ? s : [])));
  }

  footfall(body: RangeRequest): Observable<FootfallResponse> {
    return this.post<FootfallResponse>('analytics/footfall', body);
  }

  dwell(body: RangeRequest): Observable<DwellResponse> {
    return this.post<DwellResponse>('analytics/dwell', body);
  }

  occupancy(body: RangeRequest): Observable<OccupancyResponse> {
    return this.post<OccupancyResponse>('analytics/occupancy', body).pipe(
      map((r) => ({ ...r, buckets: Array.isArray(r?.buckets) ? r.buckets : [] })),
    );
  }

  demographics(body: RangeRequest): Observable<DemographicsResponse> {
    return this.post<DemographicsResponse>('analytics/demographics', body).pipe(
      map((r) => ({ ...r, buckets: Array.isArray(r?.buckets) ? r.buckets : [] })),
    );
  }

  entryExit(body: EntryExitRequest): Observable<EntryExitResponse> {
    return this.post<EntryExitResponse>('analytics/entry-exit', body).pipe(
      map((r) => ({
        ...r,
        records: Array.isArray(r?.records) ? r.records : [],
        totalRecords: r?.totalRecords ?? 0,
        totalPages: Math.max(r?.totalPages ?? 1, 1),
      })),
    );
  }

  clearCache(): void {
    this.cache.clear();
  }

  private post<T>(path: string, body: RangeRequest): Observable<T> {
    const request$ = this.http.post<T>(`${this.base}/${path}`, body);
    if (body.toUtc > Date.now() - SETTLED_MS) return request$;

    const key = `${path}|${JSON.stringify(body)}`;
    const hit = this.cache.get(key) as Observable<T> | undefined;
    if (hit) return hit;

    const shared$ = request$.pipe(
      // Never keep failures: drop the entry so the next attempt retries.
      tap({ error: () => this.cache.delete(key) }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    if (this.cache.size >= CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, shared$);
    return shared$;
  }
}
