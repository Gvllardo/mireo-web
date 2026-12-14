import { HttpErrorResponse } from '@angular/common/http';

export type ApiErrorKind =
  | 'network'
  | 'bad-request'
  | 'unprocessable'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'conflict'
  | 'gone'
  | 'rate-limited'
  | 'server'
  | 'other';

function classifyStatus(status: number): ApiErrorKind {
  switch (status) {
    case 0:
      return 'network';
    case 400:
      return 'bad-request';
    case 422:
      return 'unprocessable';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 404:
      return 'not-found';
    case 409:
      return 'conflict';
    case 410:
      return 'gone';
    case 429:
      return 'rate-limited';
    default:
      return status >= 500 && status < 600 ? 'server' : 'other';
  }
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;

  constructor(readonly response: HttpErrorResponse) {
    super(response.message, { cause: response });
    this.name = 'ApiError';
    this.kind = classifyStatus(response.status);
  }
}
