import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, map, throwError } from 'rxjs';
import { API_BASE_URL } from './config';
import { LoginResponse } from './models';

const STORAGE_KEY = 'cms.session';

interface Session {
  token: string;
  /** Expiry in epoch millis, taken from the JWT `exp` claim. */
  exp: number;
  name: string;
  email: string;
}

/** Reads the JWT payload. The signature is verified by the server; this is only for UI info + expiry. */
function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    const json = atob(
      part
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .padEnd(Math.ceil(part.length / 4) * 4, '='),
    );
    return JSON.parse(decodeURIComponent(escape(json)));
  } catch {
    return null;
  }
}

/**
 * Owns the authenticated session. The token is kept in sessionStorage (scoped to the tab,
 * cleared when it closes) and is never logged. The session ends automatically at JWT expiry.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly session = signal<Session | null>(this.restore());
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  readonly isAuthenticated = computed(() => this.session() !== null);
  readonly user = computed(() => {
    const s = this.session();
    return s ? { name: s.name, email: s.email } : null;
  });

  constructor() {
    this.scheduleExpiry();
  }

  /** Current bearer token, or null when signed out / expired. */
  token(): string | null {
    const s = this.session();
    if (!s) return null;
    if (Date.now() >= s.exp) {
      this.logout('expired');
      return null;
    }
    return s.token;
  }

  login(email: string, password: string): Observable<void> {
    return this.http
      .post<LoginResponse>(`${API_BASE_URL}/api/auth/login`, { email, password })
      .pipe(
        map((res) => {
          if (!res?.token) throw new Error('The server did not return a token.');
          const claims = decodeJwt(res.token) ?? {};
          const exp =
            typeof claims['exp'] === 'number' ? claims['exp'] * 1000 : Date.now() + 3_600_000;
          const session: Session = {
            token: res.token,
            exp,
            name: typeof claims['name'] === 'string' ? claims['name'] : email,
            email: typeof claims['email'] === 'string' ? claims['email'] : email,
          };
          this.persist(session);
          this.session.set(session);
          this.scheduleExpiry();
        }),
        catchError((err: unknown) => throwError(() => new Error(this.loginErrorMessage(err)))),
      );
  }

  logout(reason?: 'expired' | 'unauthorized'): void {
    this.session.set(null);
    this.persist(null);
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    this.expiryTimer = null;
    const queryParams = reason ? { reason } : undefined;
    this.router.navigate(['/login'], { queryParams });
  }

  private loginErrorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0)
        return 'Unable to reach the server. Check your connection and try again.';
      if (err.status === 401 || err.status === 400) {
        return err.error?.errorMessage || err.error?.message || 'Invalid email or password.';
      }
      if (err.status === 429) return 'Too many attempts. Please wait a moment and try again.';
      return 'Sign-in failed due to a server error. Please try again.';
    }
    return err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
  }

  private scheduleExpiry(): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    const s = this.session();
    if (!s) return;
    // setTimeout overflows past ~24.8 days; JWTs here last an hour, but clamp anyway.
    const delay = Math.min(Math.max(s.exp - Date.now(), 0), 2_147_000_000);
    this.expiryTimer = setTimeout(() => this.logout('expired'), delay);
  }

  private restore(): Session | null {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Session;
      if (!s?.token || typeof s.exp !== 'number' || Date.now() >= s.exp) {
        sessionStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return s;
    } catch {
      return null;
    }
  }

  private persist(s: Session | null): void {
    try {
      if (s) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* storage unavailable (private mode) — session stays in memory only */
    }
  }
}
