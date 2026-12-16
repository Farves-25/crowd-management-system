import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { BidiModule } from '@angular/cdk/bidi';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ContextService } from '../../core/context.service';
import { DirectionService } from '../../core/direction.service';
import { CrowdAlert } from '../../core/models';
import { SocketService } from '../../core/socket.service';
import { formatInZone } from '../../core/time';
import { Icon } from '../../shared/icon';
import { initials } from '../../shared/initials';
import { LangToggle } from '../../shared/lang-toggle';
import { Logo } from '../../shared/logo';

const OFFLINE_GRACE_MS = 8_000;

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    Icon,
    LangToggle,
    Logo,
    MatSelectModule,
    BidiModule,
  ],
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
  protected readonly initials = initials;
  protected readonly formatInZone = formatInZone;
  private lastFocus: HTMLElement | null = null;

  // desktop: icon-only sidebar, mobile: drawer open
  protected readonly collapsed = signal(false);
  protected readonly navOpen = signal(false);
  protected readonly alertsOpen = signal(false);
  protected readonly offline = signal(false);

  protected readonly siteAlerts = computed(() => {
    const siteId = this.ctx.site()?.siteId;
    return this.socket
      .alerts()
      .filter((a) => !a.siteId || !siteId || a.siteId === siteId)
      .sort((a, b) => b.ts - a.ts);
  });
  protected readonly unread = computed(() => this.siteAlerts().some((a) => !a.read));

  constructor() {
    // ignore quick reconnects
    effect((onCleanup) => {
      this.offline.set(false);
      if (this.socket.connected()) return;
      const timer = setTimeout(() => this.offline.set(true), OFFLINE_GRACE_MS);
      onCleanup(() => clearTimeout(timer));
    });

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

  protected timezone(a: CrowdAlert): string {
    return this.ctx.sites().find((s) => s.siteId === a.siteId)?.timezone ?? this.ctx.timezone();
  }
}
