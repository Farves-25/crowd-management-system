import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { API_BASE_URL } from './config';

/** Attaches the bearer token to backend calls and ends the session on 401. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const isBackend = req.url.startsWith(API_BASE_URL);
  const isLogin = req.url.endsWith('/api/auth/login');

  let request = req;
  if (isBackend && !isLogin) {
    const token = auth.token();
    if (token) request = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(request).pipe(
    catchError((err: unknown) => {
      if (isBackend && !isLogin && err instanceof HttpErrorResponse && err.status === 401) {
        auth.logout('unauthorized');
      }
      return throwError(() => err);
    }),
  );
};
