import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiError } from './api-error';
import { CsrfService } from './csrf.service';

export function isApiRequest(url: string, baseUri: string): boolean {
  const api = new URL(environment.apiBaseUrl, baseUri);
  const request = new URL(url, baseUri);
  const apiPath = api.pathname.replace(/\/+$/, '');
  return (
    request.origin === api.origin &&
    (request.pathname === apiPath || request.pathname.startsWith(`${apiPath}/`))
  );
}

export const credentialsInterceptor: HttpInterceptorFn = (request, next) => {
  const baseUri = inject(DOCUMENT).baseURI;
  return next(
    isApiRequest(request.url, baseUri) ? request.clone({ withCredentials: true }) : request,
  );
};

export const csrfInterceptor: HttpInterceptorFn = (request, next) => {
  const baseUri = inject(DOCUMENT).baseURI;
  if (
    !isApiRequest(request.url, baseUri) ||
    ['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(request.method.toUpperCase())
  ) {
    return next(request);
  }

  const csrf = inject(CsrfService);
  return csrf.getToken().pipe(
    switchMap((token) =>
      next(request.clone({ setHeaders: { 'X-CSRF-TOKEN': token } })).pipe(
        catchError((error: unknown) => {
          if (
            error instanceof HttpErrorResponse &&
            error.error?.code === 'csrf_validation_failed'
          ) {
            csrf.invalidate();
          }
          return throwError(() => error);
        }),
      ),
    ),
  );
};

export const apiErrorInterceptor: HttpInterceptorFn = (request, next) => {
  const baseUri = inject(DOCUMENT).baseURI;
  if (!isApiRequest(request.url, baseUri)) {
    return next(request);
  }

  return next(request).pipe(
    catchError((error: unknown) =>
      throwError(() => (error instanceof HttpErrorResponse ? new ApiError(error) : error)),
    ),
  );
};
