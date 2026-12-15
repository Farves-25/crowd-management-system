import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ContextService } from '../../core/context.service';
import { CrowdAlert } from '../../core/models';
import { SocketService } from '../../core/socket.service';
import { formatInZone } from '../../core/time';
import { Icon } from '../../shared/icon';

interface Toast {
  alert: CrowdAlert;
  timer: ReturnType<typeof setTimeout>;
}

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: {
    '(document:keydown.escape)': 'closeOverlays()',
    '(document:click)': 'onDocumentClick($event)',
  },
})
export class Shell implements OnInit, OnDestroy {
  protected readonly auth = inject(AuthService);
  protected readonly ctx = inject(ContextService);
  protected readonly socket = inject(SocketService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);

  protected readonly navOpen = signal(false);
  protected readonly alertsOpen = signal(false);
  protected readonly alertScope = signal<'site' | 'all'>('site');
  protected readonly toasts = signal<Toast[]>([]);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly pageTitle = computed(() => (this.url().startsWith('/entries') ? 'Crowd Entries' : 'Overview'));

  protected readonly visibleAlerts = computed(() => {
    const list = this.socket.alerts();
    const siteId = this.ctx.site()?.siteId;
    if (this.alertScope() === 'all' || !siteId) return list;
    return list.filter((a) => !a.siteId || a.siteId === siteId);
  });

  protected readonly initials = computed(() => {
    const n = this.auth.user()?.name ?? '';
    return (
      n
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]!.toUpperCase())
        .join('') || 'U'
    );
  });

  private lastSeenAlertId: string | null = null;

  constructor() {
    // Toast new high-severity alerts so operators notice them even with the panel closed.
    // Several alerts can arrive in one tick, so scan everything newer than the last one seen.
    effect(() => {
      const list = this.socket.alerts();
      if (!list.length || list[0].id === this.lastSeenAlertId) return;
      const seenIdx = list.findIndex((a) => a.id === this.lastSeenAlertId);
      const fresh = seenIdx === -1 ? list : list.slice(0, seenIdx);
      this.lastSeenAlertId = list[0].id;
      if (untracked(this.alertsOpen)) return;
      const siteId = untracked(this.ctx.site)?.siteId;
      untracked(() =>
        fresh
          .filter((a) => a.severity === 'high' && (!a.siteId || a.siteId === siteId))
          .reverse()
          .forEach((a) => this.pushToast(a)),
      );
    });

    // Close the mobile drawer after navigating.
    effect(() => {
      this.url();
      untracked(() => this.navOpen.set(false));
    });

    inject(DestroyRef).onDestroy(() => this.toasts().forEach((t) => clearTimeout(t.timer)));
  }

  ngOnInit(): void {
    this.ctx.loadSites();
    this.socket.connect();
  }

  ngOnDestroy(): void {
    this.socket.disconnect();
    this.ctx.reset();
    this.api.clearCache();
  }

  protected onSiteChange(event: Event): void {
    this.ctx.selectSite((event.target as HTMLSelectElement).value);
  }

  protected onDateChange(event: Event): void {
    this.ctx.selectDate((event.target as HTMLInputElement).value || null);
  }

  protected toggleAlerts(): void {
    const open = !this.alertsOpen();
    this.alertsOpen.set(open);
    if (open) this.dismissAllToasts();
    else this.socket.markAllRead();
  }

  protected closeOverlays(): void {
    if (this.alertsOpen()) this.toggleAlerts();
    this.navOpen.set(false);
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.alertsOpen()) return;
    const root: HTMLElement = this.host.nativeElement;
    const target = event.target as Node;
    const inside = root.querySelector('.alerts-wrap')?.contains(target);
    // Ignore clicks on nodes that were removed from the DOM during the same click (e.g. re-rendered buttons).
    if (!inside && target.isConnected) this.toggleAlerts();
  }

  protected alertTime(a: CrowdAlert): string {
    const site = this.ctx.sites().find((s) => s.siteId === a.siteId);
    const tz = site?.timezone ?? this.ctx.timezone();
    return formatInZone(a.ts, tz, 'time');
  }

  protected alertSite(a: CrowdAlert): string | null {
    return this.ctx.sites().find((s) => s.siteId === a.siteId)?.name ?? a.siteName;
  }

  protected alertTitle(a: CrowdAlert): string {
    const who = a.personName ? `${a.personName} ` : '';
    if (a.action === 'entry') return `${who || 'Visitor '}entered`;
    if (a.action === 'exit') return `${who || 'Visitor '}exited`;
    return 'Zone activity';
  }

  protected dismissToast(id: string): void {
    this.toasts.update((list) => {
      const t = list.find((x) => x.alert.id === id);
      if (t) clearTimeout(t.timer);
      return list.filter((x) => x.alert.id !== id);
    });
  }

  protected logout(): void {
    this.auth.logout();
  }

  private pushToast(alert: CrowdAlert): void {
    const timer = setTimeout(() => this.dismissToast(alert.id), 6000);
    this.toasts.update((list) => {
      const next = [{ alert, timer }, ...list];
      next.slice(3).forEach((t) => clearTimeout(t.timer));
      return next.slice(0, 3);
    });
  }

  private dismissAllToasts(): void {
    this.toasts().forEach((t) => clearTimeout(t.timer));
    this.toasts.set([]);
  }
}
