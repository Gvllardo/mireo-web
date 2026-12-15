import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
  withNoXsrfProtection,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  apiErrorInterceptor,
  credentialsInterceptor,
  csrfInterceptor,
} from '../http/api.interceptors';
import { ApiError } from '../http/api-error';
import { CsrfService } from '../http/csrf.service';
import { AuthService, SessionRecoveryError } from './auth.service';
import { safeReturnTo, sessionDestination } from './navigation';

const base = `${environment.apiBaseUrl}/auth`;
const user = {
  id: 'user-id',
  email: 'user@example.com',
  emailConfirmed: true,
  activeTenantId: null,
  memberships: [],
};

describe('Session and CSRF integration', () => {
  let http: HttpClient;
  let auth: AuthService;
  let csrf: CsrfService;
  let requests: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withNoXsrfProtection(),
          withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    auth = TestBed.inject(AuthService);
    csrf = TestBed.inject(CsrfService);
    requests = TestBed.inject(HttpTestingController);
  });
  afterEach(() => requests.verify());

  it('deduplicates initialization and restores the current user', async () => {
    const first = firstValueFrom(auth.initialize());
    const second = firstValueFrom(auth.initialize());
    expect(auth.state()).toBe('loading');
    const request = requests.expectOne(`${base}/me`);
    expect(request.request.withCredentials).toBe(true);
    request.flush(user);
    expect(await first).toBe('authenticated');
    expect(await second).toBe('authenticated');
    expect(auth.user()).toEqual(user);
  });

  it('keeps a forced refresh newer than an earlier in-flight session request', async () => {
    const previous = firstValueFrom(auth.syncSession());
    const oldRequest = requests.expectOne(`${base}/me`);
    const fresh = firstValueFrom(auth.refreshSession());
    const newRequest = requests.expectOne(`${base}/me`);
    newRequest.flush({ ...user, activeTenantId: 'new-tenant' });
    expect(await fresh).toBe('authenticated');
    oldRequest.flush({ ...user, activeTenantId: 'old-tenant' });
    await previous;
    expect(auth.activeTenantId()).toBe('new-tenant');
  });

  it('distinguishes anonymous sessions from network failures', async () => {
    const anonymous = firstValueFrom(auth.initialize());
    requests.expectOne(`${base}/me`).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(await anonymous).toBe('anonymous');
    const unavailable = firstValueFrom(auth.syncSession());
    requests.expectOne(`${base}/me`).error(new ProgressEvent('error'));
    expect(await unavailable).toBe('unavailable');
    expect(auth.user()).toBeNull();
  });

  it('logs in, refreshes the CSRF token for the new identity and recovers the user', async () => {
    const login = firstValueFrom(auth.login(user.email, 'A-password-123'));
    const initial = requests.expectOne(`${base}/csrf`);
    expect(initial.request.withCredentials).toBe(true);
    initial.flush({ requestToken: 'anonymous-token' });
    const request = requests.expectOne(`${base}/login`);
    expect(request.request.headers.get('X-CSRF-TOKEN')).toBe('anonymous-token');
    expect(request.request.body).toEqual({ email: user.email, password: 'A-password-123' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'authenticated-token' });
    requests.expectOne(`${base}/me`).flush(user);
    expect(await login).toBe('authenticated');
    expect(auth.user()).toEqual(user);
    expect(await firstValueFrom(csrf.getToken())).toBe('authenticated-token');
  });

  it('does not simulate a session when login fails', async () => {
    const login = firstValueFrom(auth.login(user.email, 'wrong')).catch((error: unknown) => error);
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'token' });
    requests.expectOne(`${base}/login`).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(await login).toBeInstanceOf(ApiError);
    expect(auth.user()).toBeNull();
    requests.expectNone(`${base}/me`);
  });

  it('reports an unavailable session if CSRF renewal after login fails', async () => {
    const login = firstValueFrom(auth.login(user.email, 'Password123!')).catch(
      (error: unknown) => error,
    );
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'anonymous' });
    requests.expectOne(`${base}/login`).flush(null, { status: 204, statusText: 'No Content' });
    requests.expectOne(`${base}/csrf`).error(new ProgressEvent('error'));
    expect(await login).toBeInstanceOf(SessionRecoveryError);
    expect(auth.state()).toBe('unavailable');
    expect(auth.user()).toBeNull();
  });

  it('sends registration and logout with CSRF and invalidates the previous token on logout', async () => {
    const register = firstValueFrom(auth.register(user.email, 'Password-1234'));
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'first' });
    const registration = requests.expectOne(`${base}/register`);
    expect(registration.request.headers.get('X-CSRF-TOKEN')).toBe('first');
    expect(registration.request.body).toEqual({ email: user.email, password: 'Password-1234' });
    registration.flush({ message: 'accepted' }, { status: 202, statusText: 'Accepted' });
    expect((await register).message).toBe('accepted');
    const logout = firstValueFrom(auth.logout());
    const logoutRequest = requests.expectOne(`${base}/logout`);
    expect(logoutRequest.request.headers.get('X-CSRF-TOKEN')).toBe('first');
    logoutRequest.flush(null, { status: 204, statusText: 'No Content' });
    await logout;
    expect(auth.state()).toBe('anonymous');
    const next = firstValueFrom(csrf.getToken());
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'second' });
    expect(await next).toBe('second');
  });

  it('deduplicates token requests and adds CSRF only to configured API mutations', async () => {
    const a = firstValueFrom(http.post(`${base}/register`, {}));
    const b = firstValueFrom(http.post(`${base}/confirm-email`, {}));
    const external = firstValueFrom(http.post('https://outside.example/api/v1/test', {}));
    const externalRequest = requests.expectOne('https://outside.example/api/v1/test');
    expect(externalRequest.request.headers.has('X-CSRF-TOKEN')).toBe(false);
    expect(externalRequest.request.withCredentials).toBe(false);
    externalRequest.flush({});
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'shared' });
    for (const url of [`${base}/register`, `${base}/confirm-email`]) {
      const request = requests.expectOne(url);
      expect(request.request.headers.get('X-CSRF-TOKEN')).toBe('shared');
      request.flush({});
    }
    await Promise.all([a, b, external]);
  });

  it('invalidates a rejected CSRF token without replaying the mutation', async () => {
    const mutation = firstValueFrom(auth.register(user.email, 'Password-1234')).catch(
      (error: unknown) => error,
    );
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'old' });
    requests
      .expectOne(`${base}/register`)
      .flush({ code: 'csrf_validation_failed' }, { status: 400, statusText: 'Bad Request' });
    expect(await mutation).toBeInstanceOf(ApiError);
    requests.expectNone(`${base}/register`);
    const retry = firstValueFrom(auth.register(user.email, 'Password-1234'));
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'new' });
    const request = requests.expectOne(`${base}/register`);
    expect(request.request.headers.get('X-CSRF-TOKEN')).toBe('new');
    request.flush({ message: 'accepted' }, { status: 202, statusText: 'Accepted' });
    await retry;
  });

  it('does not use a pending token from a previous identity', async () => {
    const token = firstValueFrom(csrf.getToken());
    const oldRequest = requests.expectOne(`${base}/csrf`);
    csrf.invalidate();
    oldRequest.flush({ requestToken: 'old' });
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'new' });
    expect(await token).toBe('new');
  });
});

describe('Safe session navigation', () => {
  it('rejects external, malformed and non-private return paths', () => {
    for (const value of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      '/auth/login',
      '/app/../auth/login',
    ]) {
      expect(safeReturnTo(value)).toBeNull();
    }
    expect(safeReturnTo('/app/tenant/dashboard?tab=day')).toBe('/app/tenant/dashboard?tab=day');
    expect(safeReturnTo('/negocios/crear')).toBe('/negocios/crear');
    expect(sessionDestination(user, '/negocios/crear')).toBe('/negocios/crear');
    expect(sessionDestination(user, '/app/tenant/dashboard')).toBe('/negocios');
  });
});
