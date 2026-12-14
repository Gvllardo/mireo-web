import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withViewTransitions } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/auth/auth.service';
import { EmailLinkService } from '../../core/auth/email-link.service';
import { CsrfService } from '../../core/http/csrf.service';
import {
  apiErrorInterceptor,
  credentialsInterceptor,
  csrfInterceptor,
} from '../../core/http/api.interceptors';

const base = `${environment.apiBaseUrl}/auth`;
const user = {
  id: 'user',
  email: 'user@example.com',
  emailConfirmed: true,
  activeTenantId: null,
  memberships: [],
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Authentication routes', () => {
  let requests: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withViewTransitions({ skipInitialTransition: true })),
        provideHttpClient(
          withNoXsrfProtection(),
          withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });
  afterEach(() => requests.verify());

  it('shows the public home to an anonymous user without changing protected-route behavior', async () => {
    const init = firstValueFrom(auth.initialize());
    requests.expectOne(`${base}/me`).flush(null, { status: 401, statusText: 'Unauthorized' });
    await init;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Tu negocio merece una mejor forma de',
    );
    await harness.navigateByUrl('/negocios');
    expect(TestBed.inject(Router).url).toContain('/auth/login?returnTo=');
  });

  it('waits for initialization and allows an authenticated route', async () => {
    const harness = await RouterTestingHarness.create();
    const init = firstValueFrom(auth.initialize());
    const navigation = harness.navigateByUrl('/negocios');
    await tick();
    requests.expectOne(`${base}/me`).flush(user);
    await init;
    await navigation;
    requests.expectOne(`${environment.apiBaseUrl}/tenants`).flush([]);
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Tus negocios');
  });

  it('redirects an anonymous session to login with a safe return path', async () => {
    const init = firstValueFrom(auth.initialize());
    requests.expectOne(`${base}/me`).flush(null, { status: 401, statusText: 'Unauthorized' });
    await init;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app/tenant/dashboard?view=week');
    expect(TestBed.inject(Router).url).toContain('/auth/login?returnTo=');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Iniciar sesión',
    );
  });

  it('routes an unavailable session to recovery rather than login', async () => {
    const init = firstValueFrom(auth.initialize());
    requests.expectOne(`${base}/me`).error(new ProgressEvent('error'));
    await init;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/negocios');
    expect(TestBed.inject(Router).url).toContain('/auth/unavailable');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'No pudimos comprobar',
    );
  });

  it('removes the confirmation fragment before sending the real request', async () => {
    const location = TestBed.inject(Location);
    location.replaceState('/auth/confirm-email#userId=123&token=hello%2Bworld%26more');
    TestBed.inject(EmailLinkService).capture();
    expect(location.path(true)).not.toContain('#');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/auth/confirm-email');
    expect(TestBed.inject(Router).url).not.toContain('#');
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'csrf' });
    const confirmation = requests.expectOne(`${base}/confirm-email`);
    expect(confirmation.request.body).toEqual({ userId: '123', token: 'hello+world&more' });
    expect(confirmation.request.headers.get('X-CSRF-TOKEN')).toBe('csrf');
    confirmation.flush(null, { status: 204, statusText: 'No Content' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Tu correo está confirmado');
  });

  it('validates registration and displays a generic acknowledgement', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/auth/register');
    const element = harness.routeNativeElement as HTMLElement;
    const form = element.querySelector('form')!;
    form.dispatchEvent(new Event('submit'));
    harness.detectChanges();
    expect(element.textContent).toContain('Introduce un correo válido');
    requests.expectNone(`${base}/register`);
    const set = (id: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('email', 'user@example.com');
    set('password', 'Password123!');
    set('confirmation', 'Password123!');
    form.dispatchEvent(new Event('submit'));
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'token' });
    requests
      .expectOne(`${base}/register`)
      .flush(
        { message: 'If the address can be registered' },
        { status: 202, statusText: 'Accepted' },
      );
    harness.detectChanges();
    expect(element.textContent).toContain('Si la dirección puede registrarse');
  });

  it('lets the user retry confirmation after a CSRF failure without replaying it automatically', async () => {
    TestBed.inject(Location).replaceState('/auth/confirm-email#userId=123&token=token');
    TestBed.inject(EmailLinkService).capture();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/auth/confirm-email');
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'old' });
    requests
      .expectOne(`${base}/confirm-email`)
      .flush({ code: 'csrf_validation_failed' }, { status: 400, statusText: 'Bad Request' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('verificación de seguridad');
    requests.expectNone(`${base}/confirm-email`);
    harness.routeNativeElement?.querySelector('button')?.click();
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'new' });
    const retry = requests.expectOne(`${base}/confirm-email`);
    expect(retry.request.headers.get('X-CSRF-TOKEN')).toBe('new');
    retry.flush(null, { status: 204, statusText: 'No Content' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Tu correo está confirmado');
  });

  it('accepts an invitation with the token removed from the URL and refreshes the session', async () => {
    const location = TestBed.inject(Location);
    location.replaceState('/invitations/accept#token=hello%2Bworld');
    TestBed.inject(EmailLinkService).capture();
    expect(location.path(true)).not.toContain('#');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/invitations/accept');
    const element = harness.routeNativeElement as HTMLElement;
    for (const [id, value] of [['display-name', 'Profesional'], ['password', 'Password123!']]) {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'anonymous' });
    const acceptance = requests.expectOne(`${environment.apiBaseUrl}/invitations/accept`);
    expect(acceptance.request.body).toEqual({
      token: 'hello+world', displayName: 'Profesional', password: 'Password123!',
    });
    acceptance.flush({}, { status: 201, statusText: 'Created' });
    requests.expectOne(`${base}/me`).flush(user);
    harness.detectChanges();
    expect(element.textContent).toContain('Tu invitación ha sido aceptada');
    const csrf = firstValueFrom(TestBed.inject(CsrfService).getToken());
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'new-identity' });
    expect(await csrf).toBe('new-identity');
  });

  it('retains the invitation in memory while an existing user signs in', async () => {
    TestBed.inject(Location).replaceState('/invitations/accept#token=invitation-token');
    TestBed.inject(EmailLinkService).capture();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/invitations/accept');
    const element = harness.routeNativeElement as HTMLElement;
    const set = (id: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('display-name', 'Profesional');
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'anonymous' });
    requests.expectOne(`${environment.apiBaseUrl}/invitations/accept`)
      .flush({ code: 'sign_in_required' }, { status: 401, statusText: 'Unauthorized' });
    harness.detectChanges();
    set('email', user.email);
    set('login-password', 'Password123!');
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    requests.expectOne(`${base}/login`).flush(null, { status: 204, statusText: 'No Content' });
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'authenticated' });
    requests.expectOne(`${base}/me`).flush(user);
    harness.detectChanges();
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    const acceptance = requests.expectOne(`${environment.apiBaseUrl}/invitations/accept`);
    expect(acceptance.request.body.token).toBe('invitation-token');
    expect(acceptance.request.headers.get('X-CSRF-TOKEN')).toBe('authenticated');
    acceptance.flush({}, { status: 201, statusText: 'Created' });
    requests.expectOne(`${base}/me`).flush(user);
    harness.detectChanges();
    expect(element.textContent).toContain('Tu invitación ha sido aceptada');
    expect(TestBed.inject(Location).path(true)).not.toContain('invitation-token');
  });

  it('handles a new invitation link during navigation and reports expiration', async () => {
    TestBed.inject(EmailLinkService).initialize();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/invitations/accept#token=new-token');
    await tick();
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(TestBed.inject(Location).path(true)).not.toContain('new-token');
    const input = element.querySelector<HTMLInputElement>('#display-name')!;
    input.value = 'Profesional';
    input.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'csrf' });
    const acceptance = requests.expectOne(`${environment.apiBaseUrl}/invitations/accept`);
    expect(acceptance.request.body.token).toBe('new-token');
    acceptance.flush({ code: 'invitation_expired' }, { status: 410, statusText: 'Gone' });
    harness.detectChanges();
    expect(element.textContent).toContain('ha vencido');
  });

  it('distingue invitaciones aceptadas, revocadas e inválidas y permite cambiar de cuenta', async () => {
    const init = firstValueFrom(auth.initialize());
    requests.expectOne(`${base}/me`).flush(user);
    await init;
    TestBed.inject(Location).replaceState('/invitations/accept#token=invitation-token');
    TestBed.inject(EmailLinkService).capture();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/invitations/accept');
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector('#password')).toBeNull();
    const input = element.querySelector<HTMLInputElement>('#display-name')!;
    input.value = 'Profesional';
    input.dispatchEvent(new Event('input'));
    const form = element.querySelector('form')!;
    for (const [code, status, message] of [
      ['invitation_accepted', 409, 'ya fue aceptada'],
      ['invitation_revoked', 409, 'fue revocada'],
      ['invitation_token_invalid', 400, 'no es válido'],
      ['invitation_account_mismatch', 403, 'Cierra sesión'],
    ] as const) {
      form.dispatchEvent(new Event('submit'));
      if (code === 'invitation_accepted') requests.expectOne(`${base}/csrf`).flush({ requestToken: 'csrf' });
      const request = requests.expectOne(`${environment.apiBaseUrl}/invitations/accept`);
      expect(request.request.body.password).toBeUndefined();
      request.flush({ code }, { status, statusText: 'Error' });
      harness.detectChanges();
      expect(element.textContent).toContain(message);
    }
    expect(element.textContent).toContain('Cerrar sesión y usar otra cuenta');
  });

  it('submits the login form and routes a user without an active tenant to businesses', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/auth/login?returnTo=%2Fapp%2Ftenant%2Fdashboard');
    const element = harness.routeNativeElement as HTMLElement;
    for (const [id, value] of [
      ['email', user.email],
      ['password', 'Password123!'],
    ]) {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'anon' });
    requests.expectOne(`${base}/login`).flush(null, { status: 204, statusText: 'No Content' });
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'user' });
    requests.expectOne(`${base}/me`).flush(user);
    await harness.fixture.whenStable();
    requests.expectOne(`${environment.apiBaseUrl}/tenants`).flush([]);
    await tick();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/negocios');
  });

  it('disables login while pending and restores it after an error', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/auth/login');
    const element = harness.routeNativeElement as HTMLElement;
    for (const [id, value] of [['email', user.email], ['password', 'Password123!']]) {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    const form = element.querySelector('form')!;
    const button = form.querySelector<HTMLButtonElement>('button')!;
    form.dispatchEvent(new Event('submit'));
    harness.detectChanges();
    expect(button.disabled).toBe(true);
    expect(button.querySelector('app-spinner')).toBeTruthy();
    form.dispatchEvent(new Event('submit'));
    requests.expectOne(`${base}/csrf`).flush({ requestToken: 'token' });
    requests.expectOne(`${base}/login`).flush(null, { status: 401, statusText: 'Unauthorized' });
    harness.detectChanges();
    expect(button.disabled).toBe(false);
    expect(button.querySelector('app-spinner')).toBeNull();
    expect(element.querySelector('[role="alert"]')).toBeTruthy();
  });
});
