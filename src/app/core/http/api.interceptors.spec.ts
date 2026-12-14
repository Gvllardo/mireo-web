import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
  withNoXsrfProtection,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiError, ApiErrorKind } from './api-error';
import { apiErrorInterceptor, credentialsInterceptor } from './api.interceptors';

describe('API interceptors', () => {
  let http: HttpClient;
  let requests: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withNoXsrfProtection(),
          withInterceptors([credentialsInterceptor, apiErrorInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    requests = TestBed.inject(HttpTestingController);
  });

  afterEach(() => requests.verify());

  it('sends credentials to the configured API only', async () => {
    const apiUrl = `${environment.apiBaseUrl}/auth/me`;
    const apiResult = firstValueFrom(http.get(apiUrl));
    const apiRequest = requests.expectOne(apiUrl);
    expect(apiRequest.request.withCredentials).toBe(true);
    apiRequest.flush({});
    await apiResult;

    const externalUrl = 'https://other.example/api/v1/auth/me';
    const externalResult = firstValueFrom(http.get(externalUrl));
    const externalRequest = requests.expectOne(externalUrl);
    expect(externalRequest.request.withCredentials).toBe(false);
    externalRequest.flush({});
    await externalResult;

    const similarUrl = `${environment.apiBaseUrl}-other`;
    const similarResult = firstValueFrom(http.get(similarUrl));
    const similarRequest = requests.expectOne(similarUrl);
    expect(similarRequest.request.withCredentials).toBe(false);
    similarRequest.flush({});
    await similarResult;
  });

  it('classifies API errors while preserving their original response', async () => {
    const cases: [number, ApiErrorKind][] = [
      [400, 'bad-request'],
      [401, 'unauthorized'],
      [403, 'forbidden'],
      [404, 'not-found'],
      [409, 'conflict'],
      [410, 'gone'],
      [429, 'rate-limited'],
      [500, 'server'],
      [418, 'other'],
    ];

    for (const [status, kind] of cases) {
      const url = `${environment.apiBaseUrl}/test`;
      const result = firstValueFrom(http.get(url)).catch((error: unknown) => error);
      requests.expectOne(url).flush({ code: 'example' }, { status, statusText: 'Error' });
      const error: unknown = await result;
      expect(error).toBeInstanceOf(ApiError);
      if (!(error instanceof ApiError)) throw new Error('Expected ApiError');
      expect(error.kind).toBe(kind);
      expect(error.response.error).toEqual({ code: 'example' });
    }
  });

  it('distinguishes network errors', async () => {
    const url = `${environment.apiBaseUrl}/test`;
    const result = firstValueFrom(http.get(url)).catch((error: unknown) => error);
    requests.expectOne(url).error(new ProgressEvent('error'));
    const error: unknown = await result;
    expect(error).toBeInstanceOf(ApiError);
    if (!(error instanceof ApiError)) throw new Error('Expected ApiError');
    expect(error.kind).toBe('network');
  });

  it('leaves errors from other origins unchanged', async () => {
    const url = 'https://other.example/api/v1/test';
    const result = firstValueFrom(http.get(url)).catch((error: unknown) => error);
    requests.expectOne(url).flush(null, { status: 403, statusText: 'Forbidden' });
    const error: unknown = await result;
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect(error).not.toBeInstanceOf(ApiError);
  });
});
