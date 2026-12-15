import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BidiModule } from '@angular/cdk/bidi';
import { MatSelectModule } from '@angular/material/select';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ContextService } from '../../core/context.service';
import { DirectionService } from '../../core/direction.service';
import { CrowdAlert } from '../../core/models';
import { SocketService } from '../../core/socket.service';
import { formatInZone } from '../../core/time';
import { Icon } from '../../shared/icon';
import { Logo } from '../../shared/logo';

const OFFLINE_GRACE_MS = 8_000;

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Logo, MatSelectModule, BidiModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: { '(document:keydown.escape)': 'closeOverlays()' },
})
export class Shell implements OnInit, OnDestroy {
  protected readonly auth = inject(AuthService);
  protected readonly ctx = inject(ContextService);
  protected readonly socket = inject(SocketService);
  protected readonly direction = inject(DirectionService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  // desktop: icon-only sidebar, mobile: drawer open
  protected readonly collapsed = signal(false);
  protected readonly navOpen = signal(false);
  protected readonly alertsOpen = signal(false);
  protected readonly offline = signal(false);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly siteAlerts = computed(() => {
    const siteId = this.ctx.site()?.siteId;
    return this.socket
      .alerts()
      .filter((a) => !a.siteId || !siteId || a.siteId === siteId)
      .sort((a, b) => b.ts - a.ts);
  });
  protected readonly unread = computed(() => this.siteAlerts().some((a) => !a.read));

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

  constructor() {
    effect(() => {
      this.url();
      this.navOpen.set(false);
    });

    // ignore quick reconnects
    let offlineTimer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const state = this.socket.state();
      clearTimeout(offlineTimer);
      if (state === 'connected') this.offline.set(false);
      else offlineTimer = setTimeout(() => this.offline.set(true), OFFLINE_GRACE_MS);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(offlineTimer));

    // lock page scroll while the alerts drawer is open, so only its list scrolls;
    // pad by the scrollbar width so the page behind the scrim doesn't shift
    effect((onCleanup) => {
      if (!this.alertsOpen()) return;
      const root = document.documentElement;
      const gap = window.innerWidth - root.clientWidth;
      root.style.overflow = 'hidden';
      if (gap > 0) document.body.style.paddingInlineEnd = `${gap}px`;
      onCleanup(() => {
        root.style.overflow = '';
        document.body.style.paddingInlineEnd = '';
      });
    });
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

  protected toggleMenu(): void {
    if (window.matchMedia('(max-width: 1080px)').matches) this.navOpen.update((v) => !v);
    else this.collapsed.update((v) => !v);
  }

  private lastFocus: HTMLElement | null = null;

  protected openAlerts(): void {
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.alertsOpen.set(true);
    setTimeout(() => document.getElementById('alerts-close')?.focus());
  }

  protected closeAlerts(): void {
    this.alertsOpen.set(false);
    this.socket.markAllRead();
    this.lastFocus?.focus();
    this.lastFocus = null;
  }

  protected closeOverlays(): void {
    if (this.alertsOpen()) this.closeAlerts();
    this.navOpen.set(false);
  }

  private tzFor(a: CrowdAlert): string {
    return this.ctx.sites().find((s) => s.siteId === a.siteId)?.timezone ?? this.ctx.timezone();
  }

  protected alertDate(a: CrowdAlert): string {
    return formatInZone(a.ts, this.tzFor(a), 'longDate', 'en-US');
  }

  protected alertTime(a: CrowdAlert): string {
    return formatInZone(a.ts, this.tzFor(a), 'hm', 'en-US');
  }

  protected alertTitle(a: CrowdAlert): string {
    const who = a.personName ?? 'Visitor';
    if (a.action === 'entry') return `${who} Entered`;
    if (a.action === 'exit') return `${who} Exited`;
    return `${who} - Activity`;
  }

  protected severityLabel(a: CrowdAlert): string {
    return a.severity === 'unknown' ? '' : a.severity[0].toUpperCase() + a.severity.slice(1);
  }

  protected logout(): void {
    this.auth.logout();
  }
}
