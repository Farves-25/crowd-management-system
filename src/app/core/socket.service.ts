import { Injectable, inject, signal } from '@angular/core';
import { Socket, io } from 'socket.io-client';
import { AuthService } from './auth.service';
import { API_BASE_URL } from './config';
import { AlertEvent, CrowdAlert, LiveOccupancyEvent } from './models';

const MAX_ALERTS = 100;

@Injectable({ providedIn: 'root' })
export class SocketService {
  private readonly auth = inject(AuthService);
  private socket: Socket | null = null;

  readonly connected = signal(false);
  readonly alerts = signal<CrowdAlert[]>([]);
  // latest live count per siteId
  readonly occupancy = signal<Record<string, number>>({});

  connect(): void {
    this.socket = io(API_BASE_URL, {
      transports: ['websocket'],
      auth: { token: this.auth.token() },
      reconnectionDelayMax: 10_000,
    });
    this.socket.on('connect', () => this.connected.set(true));
    this.socket.on('disconnect', () => this.connected.set(false));
    this.socket.on('alert', (event: AlertEvent) =>
      this.alerts.update((list) => [{ ...event, read: false }, ...list].slice(0, MAX_ALERTS)),
    );
    this.socket.on('live_occupancy', (event: LiveOccupancyEvent) =>
      this.occupancy.update((all) => ({ ...all, [event.siteId]: event.siteOccupancy })),
    );
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
    this.alerts.set([]);
    this.occupancy.set({});
  }

  markAllRead(): void {
    this.alerts.update((list) => list.map((a) => ({ ...a, read: true })));
  }
}
