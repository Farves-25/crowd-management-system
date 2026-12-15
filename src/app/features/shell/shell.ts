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
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ContextService } from '../../core/context.service';
import { I18nKey, I18nService } from '../../core/i18n.service';
import { CrowdAlert } from '../../core/models';
import { SocketService } from '../../core/socket.service';
import { formatInZone } from '../../core/time';
import { Icon } from '../../shared/icon';
import { Logo } from '../../shared/logo';

/** How long the socket must stay down before the "disconnected" banner appears. */
const OFFLINE_GRACE_MS = 8_000;

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: { '(document:keydown.escape)': 'closeOverlays()' },
})
export class Shell implements OnInit, OnDestroy {
  protected readonly auth = inject(AuthService);
  protected readonly ctx = inject(ContextService);
  protected readonly socket = inject(SocketService);
  protected readonly i18n = inject(I18nService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  /** Desktop: sidebar collapsed to an icon rail. Mobile: drawer open. */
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

  /** Alerts for the selected site (plus any without a site id). */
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
    // Close the mobile drawer after navigating.
    effect(() => {
      this.url();
      this.navOpen.set(false);
    });

    // Only surface a disconnection that lasts, not a brief reconnect.
    let offlineTimer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const state = this.socket.state();
      clearTimeout(offlineTimer);
      if (state === 'connected') this.offline.set(false);
      else offlineTimer = setTimeout(() => this.offline.set(true), OFFLINE_GRACE_MS);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(offlineTimer));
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

  protected onSiteChange(event: Event): void {
    this.ctx.selectSite((event.target as HTMLSelectElement).value);
  }

  private lastFocus: HTMLElement | null = null;

  protected openAlerts(): void {
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.alertsOpen.set(true);
    // Move focus into the dialog once it has rendered.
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
    return formatInZone(a.ts, this.tzFor(a), 'longDate', this.i18n.locale());
  }

  protected alertTime(a: CrowdAlert): string {
    return formatInZone(a.ts, this.tzFor(a), 'hm', this.i18n.locale());
  }

  protected alertTitle(a: CrowdAlert): string {
    const who = a.personName ?? this.i18n.t('visitor');
    if (a.action === 'entry') return `${who} ${this.i18n.t('entered')}`;
    if (a.action === 'exit') return `${who} ${this.i18n.t('exited')}`;
    return `${who} · ${this.i18n.t('activity')}`;
  }

  protected severityLabel(a: CrowdAlert): string {
    return a.severity === 'unknown' ? '' : this.i18n.t(a.severity as I18nKey);
  }

  protected logout(): void {
    this.auth.logout();
  }
}
