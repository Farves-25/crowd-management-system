import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, map, throwError } from 'rxjs';
import { API_BASE_URL } from './config';

const STORAGE_KEY = 'cms.token';
// setTimeout breaks for delays over ~24.8 days
const MAX_TIMEOUT = 2_147_000_000;

interface Session {
  token: string;
  name: string;
  email: string;
  exp: number;
}

// only used for the name and expiry in the UI, the server checks the signature
function readSession(token: string | null): Session | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const { name, email, exp } = JSON.parse(new TextDecoder().decode(bytes));
    return exp * 1000 > Date.now() ? { token, name, email, exp: exp * 1000 } : null;
  } catch {
    return null;
  }
}

function loginError(err: HttpErrorResponse): string {
  if (err.status === 0) return 'Unable to reach the server. Check your connection and try again.';
  if (err.status === 400 || err.status === 401)
    return err.error?.errorMessage || err.error?.message || 'Invalid email or password.';
  return 'Sign-in failed. Please try again.';
}

// token goes in localStorage so the login is shared between tabs and survives a browser restart
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  readonly user = signal(readSession(localStorage.getItem(STORAGE_KEY)));

  constructor() {
    effect((onCleanup) => {
      const user = this.user();
      if (!user) return;
      const delay = Math.min(user.exp - Date.now(), MAX_TIMEOUT);
      const timer = setTimeout(() => this.logout('expired'), delay);
      onCleanup(() => clearTimeout(timer));
    });
  }

  token(): string | null {
    return this.user()?.token ?? null;
  }

  login(email: string, password: string): Observable<void> {
    return this.http
      .post<{ token: string }>(`${API_BASE_URL}/api/auth/login`, { email, password })
      .pipe(
        map(({ token }) => {
          const session = readSession(token);
          if (!session) throw new Error('Invalid token');
          localStorage.setItem(STORAGE_KEY, token);
          this.user.set(session);
        }),
        catchError((err) => throwError(() => new Error(loginError(err)))),
      );
  }

  logout(reason?: 'expired' | 'unauthorized'): void {
    localStorage.removeItem(STORAGE_KEY);
    this.user.set(null);
    this.router.navigate(['/login'], { queryParams: { reason } });
  }
}
