import { Injectable, computed, inject, signal } from '@angular/core';
import { Socket, io } from 'socket.io-client';
import { AuthService } from './auth.service';
import { API_BASE_URL, MAX_ALERTS } from './config';
import { ConnectionState, CrowdAlert, LiveOccupancyEvent } from './models';

type Raw = Record<string, unknown>;

const str = (o: Raw, ...keys: string[]): string | null => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v;
    if (typeof v === 'number') return String(v);
  }
  return null;
};

const num = (o: Raw, ...keys: string[]): number | null => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
};

const toTs = (o: Raw): number => {
  const n = num(o, 'ts', 'timestamp', 'eventUtc', 'utc', 'time', 'createdAt');
  if (n !== null) return n < 1e12 ? n * 1000 : n; // accept seconds or millis
  const s = str(o, 'ts', 'timestamp', 'time', 'createdAt');
  const parsed = s ? Date.parse(s) : NaN;
  return Number.isFinite(parsed) ? parsed : Date.now();
};

/** Socket payloads may arrive as an object or a JSON string; accept both. */
const asObject = (data: unknown): Raw | null => {
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Raw) : null;
};

let alertSeq = 0;

/**
 * Real-time channel (Socket.IO). Listens to:
 *  - `alert`: entry/exit movement in a zone, with severity
 *  - `live_occupancy`: current occupancy for a zone/floor
 * Payloads are normalised defensively because the contract only describes them in prose.
 */
@Injectable({ providedIn: 'root' })
export class SocketService {
  private readonly auth = inject(AuthService);
  private socket: Socket | null = null;

  readonly state = signal<ConnectionState>('disconnected');
  readonly alerts = signal<CrowdAlert[]>([]);
  readonly unreadCount = computed(() => this.alerts().filter((a) => !a.read).length);

  /** Latest count per (siteId, scope). */
  private readonly occupancy = signal<Map<string, LiveOccupancyEvent>>(new Map());

  connect(): void {
    if (this.socket) return;
    const token = this.auth.token();
    if (!token) return;

    this.state.set('connecting');
    const socket = io(API_BASE_URL, {
      transports: ['websocket'],
      auth: { token },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });
    this.socket = socket;

    socket.on('connect', () => this.state.set('connected'));
    socket.on('disconnect', () => this.state.set('disconnected'));
    socket.on('connect_error', () => this.state.set('disconnected'));
    socket.io.on('reconnect_attempt', () => this.state.set('connecting'));

    socket.on('alert', (data: unknown) => this.onAlert(data));
    socket.on('live_occupancy', (data: unknown) => this.onLiveOccupancy(data));
  }

  disconnect(): void {
    this.socket?.removeAllListeners();
    this.socket?.io.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.state.set('disconnected');
    this.alerts.set([]);
    this.occupancy.set(new Map());
  }

  /**
   * Live occupancy for a site: sums the latest per-zone/floor counts, or uses a site-wide
   * count when the event carries no zone. Returns null when nothing has been received.
   * Reads a signal, so calling it inside `computed()` tracks updates.
   */
  liveOccupancyFor(siteId: string): { count: number; ts: number } | null {
    let siteWide: LiveOccupancyEvent | null = null;
    let sum = 0;
    let zones = 0;
    let lastTs = 0;
    for (const e of this.occupancy().values()) {
      if (e.siteId !== null && e.siteId !== siteId) continue;
      if (e.scopeId === null) {
        if (!siteWide || e.ts >= siteWide.ts) siteWide = e;
      } else {
        sum += e.count;
        zones++;
        lastTs = Math.max(lastTs, e.ts);
      }
    }
    if (zones > 0) return { count: sum, ts: lastTs };
    if (siteWide) return { count: siteWide.count, ts: siteWide.ts };
    return null;
  }

  markAllRead(): void {
    this.alerts.update((list) => list.map((a) => (a.read ? a : { ...a, read: true })));
  }

  clearAlerts(): void {
    this.alerts.set([]);
  }

  private onAlert(data: unknown): void {
    const o = asObject(data);
    if (!o) return;
    const actionRaw = (
      str(o, 'action', 'type', 'event', 'direction', 'eventType') ?? ''
    ).toLowerCase();
    const sevRaw = (str(o, 'severity', 'level', 'securityLevel', 'priority') ?? '').toLowerCase();
    const alert: CrowdAlert = {
      id: `${Date.now()}-${++alertSeq}`,
      action: actionRaw.includes('exit')
        ? 'exit'
        : actionRaw.includes('entr')
          ? 'entry'
          : 'unknown',
      severity: sevRaw === 'high' || sevRaw === 'medium' || sevRaw === 'low' ? sevRaw : 'unknown',
      siteId: str(o, 'siteId', 'site_id'),
      siteName: str(o, 'siteName', 'site'),
      zoneId: str(o, 'zoneId', 'zone_id'),
      zoneName: str(o, 'zoneName', 'zone'),
      personName: str(o, 'personName', 'name'),
      ts: toTs(o),
      read: false,
    };
    this.alerts.update((list) => [alert, ...list].slice(0, MAX_ALERTS));
  }

  private onLiveOccupancy(data: unknown): void {
    const items = Array.isArray(data) ? data : [data];
    const next = new Map(this.occupancy());
    let changed = false;
    for (const item of items) {
      const o = asObject(item);
      if (!o) continue;
      const count = num(
        o,
        'occupancy',
        'liveOccupancy',
        'count',
        'current',
        'currentOccupancy',
        'total',
        'value',
        'people',
      );
      if (count === null) continue;
      const siteId = str(o, 'siteId', 'site_id');
      const scopeId = str(o, 'zoneId', 'zone_id', 'floorId', 'floor');
      const event: LiveOccupancyEvent = {
        siteId,
        scopeId,
        scopeName: str(o, 'zoneName', 'floorName', 'zone', 'floor'),
        count,
        ts: toTs(o),
      };
      next.set(`${siteId ?? '*'}|${scopeId ?? '*'}`, event);
      changed = true;
    }
    if (changed) this.occupancy.set(next);
  }
}
