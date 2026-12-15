import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withViewTransitions } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { AuthService, CurrentUser } from '../../core/auth/auth.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { flushBranding } from '../../testing/branding-testing';
import {
  apiErrorInterceptor,
  credentialsInterceptor,
  csrfInterceptor,
} from '../../core/http/api.interceptors';

const api = environment.apiBaseUrl;
const business = {
  tenantId: 'tenant-1',
  tenantName: 'Salón Café',
  tenantSlug: 'salon-cafe',
  category: 'BeautyAndAesthetics',
  role: 'Owner',
  status: 'Active',
} as const;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function currentUser(
  memberships: CurrentUser['memberships'] = [],
  activeTenantId: string | null = null,
): CurrentUser {
  return {
    id: 'user-id',
    email: 'user@example.com',
    emailConfirmed: true,
    activeTenantId,
    memberships,
  };
}

describe('Business selection and onboarding', () => {
  let requests: HttpTestingController;

  beforeEach(async () => {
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
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    requests.expectOne(`${api}/auth/me`).flush(currentUser([business]));
    await initialized;
  });

  afterEach(() => {
    flushBranding(requests);
    for (const request of requests.match((req) =>
      req.method === 'GET' && /\/tenants\/[^/]+\/configuration$/.test(req.url),
    )) {
      request.flush({ settings: { timeZone: 'UTC' } });
    }
    for (const request of requests.match((req) =>
      req.method === 'GET' && /\/tenants\/[^/]+\/(professionals|bookings)$/.test(req.url),
    )) {
      request.flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    }
    for (const request of requests.match((req) =>
      req.method === 'GET' && /\/tenants\/[^/]+\/bookings$/.test(req.url) && req.params.get('status') === 'Confirmed',
    )) {
      request.flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    }
    requests.verify();
  });

  it('shows the empty state when the user has no businesses', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/negocios');
    requests.expectOne(`${api}/tenants`).flush([]);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Todavía no tienes un negocio.');
    expect(harness.routeNativeElement?.textContent).toContain(
      'Crea tu espacio de trabajo en Mireo',
    );
  });

  it('shows a retry action when loading the business list fails', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/negocios');
    const failed = requests.expectOne(`${api}/tenants`);
    failed.flush({ title: 'Unavailable' }, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(
      'No pudimos conectar',
    );
    harness.routeNativeElement?.querySelector<HTMLButtonElement>('.business-empty button')?.click();
    requests.expectOne(`${api}/tenants`).flush([business]);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Salón Café');
  });

  it('shows a skeleton during loading and restores selection after an error', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/negocios');
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector('app-skeleton')).toBeTruthy();
    expect(element.querySelector('.business-status[role="status"]')?.textContent).toContain('Cargando');
    requests.expectOne(`${api}/tenants`).flush([business]);
    harness.detectChanges();
    expect(element.querySelector('app-skeleton')).toBeNull();
    const button = element.querySelector<HTMLButtonElement>('.business-card__action')!;
    button.click();
    harness.detectChanges();
    expect(button.disabled).toBe(true);
    expect(button.querySelector('app-spinner')).toBeTruthy();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    requests.expectOne(`${api}/tenants/${business.tenantId}/select`)
      .flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    expect(button.disabled).toBe(false);
    expect(button.querySelector('app-spinner')).toBeNull();
    expect(TestBed.inject(NotificationService).notifications().some((item) => item.type === 'error')).toBe(true);
  });

  it('lists businesses, selects one through the API and opens its workspace', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/negocios');
    const secondBusiness = {
      ...business,
      tenantId: 'tenant-2',
      tenantName: 'Clínica Norte',
      tenantSlug: 'clinica-norte',
      category: 'HealthAndWellness',
      role: 'Administrator',
    } as const;
    requests.expectOne(`${api}/tenants`).flush([business, secondBusiness]);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Belleza y estética');
    expect(element.textContent).toContain('Clínica Norte');
    expect(element.querySelectorAll('.business-card')).toHaveLength(2);
    expect(element.textContent).toContain('Propietaria/o');

    element.querySelectorAll<HTMLButtonElement>('.business-card__action')[1].click();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    const select = requests.expectOne(`${api}/tenants/${secondBusiness.tenantId}/select`);
    expect(select.request.method).toBe('POST');
    select.flush({ tenantId: secondBusiness.tenantId, role: 'Administrator' });
    await tick();
    harness.detectChanges();
    expect(element.querySelectorAll<HTMLButtonElement>('.business-card__action')[1].disabled).toBe(true);
    requests
      .expectOne(`${api}/auth/me`)
      .flush(currentUser([business, secondBusiness], secondBusiness.tenantId));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`/app/${secondBusiness.tenantId}/dashboard`);
  });

  it('restores the create button after a failed request', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/negocios/crear');
    const element = harness.routeNativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.category-card')!.click();
    harness.detectChanges();
    element.querySelector<HTMLButtonElement>('.wizard-actions .button')!.click();
    harness.detectChanges();
    const name = element.querySelector<HTMLInputElement>('#business-name')!;
    name.value = 'Mi negocio';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();
    element.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    harness.detectChanges();
    const button = element.querySelector<HTMLButtonElement>('.wizard-actions .button:not(.button--quiet)')!;
    button.click();
    harness.detectChanges();
    expect(button.disabled).toBe(true);
    expect(button.querySelector('app-spinner')).toBeTruthy();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    requests.expectOne(`${api}/tenants`).flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    expect(button.disabled).toBe(false);
    expect(button.querySelector('app-spinner')).toBeNull();
    expect(element.querySelector('[role="alert"]')).toBeTruthy();
  });

  it('requires a category and retains business details between wizard steps', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/negocios/crear');
    const element = harness.routeNativeElement as HTMLElement;
    const continueButton = element.querySelector<HTMLButtonElement>('.wizard-actions .button')!;
    expect(continueButton.disabled).toBe(true);

    const category = [...element.querySelectorAll<HTMLButtonElement>('.category-card')].find(
      (button) => button.textContent?.includes('Belleza y estética'),
    )!;
    category.click();
    harness.detectChanges();
    expect(category.getAttribute('aria-pressed')).toBe('true');
    element.querySelector<HTMLButtonElement>('.wizard-actions .button')!.click();
    harness.detectChanges();

    const name = element.querySelector<HTMLInputElement>('#business-name')!;
    name.value = 'Café de Santiago';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    const zone = element.querySelector<HTMLSelectElement>('#business-time-zone')!;
    zone.value = 'America/Bogota';
    zone.dispatchEvent(new Event('change', { bubbles: true }));
    harness.detectChanges();
    element
      .querySelector<HTMLFormElement>('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    harness.detectChanges();

    expect(element.textContent).toContain('Café de Santiago');
    expect(element.textContent).toContain('cafe-de-santiago');
    expect(element.textContent).toContain('America/Bogota');
    element.querySelector<HTMLButtonElement>('.button--quiet')!.click();
    harness.detectChanges();
    expect(element.querySelector<HTMLInputElement>('#business-name')?.value).toBe(
      'Café de Santiago',
    );
    expect(element.querySelector<HTMLSelectElement>('#business-time-zone')?.value).toBe(
      'America/Bogota',
    );
  });

  it('creates, selects and activates the new business with the persisted category', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/negocios/crear');
    const element = harness.routeNativeElement as HTMLElement;
    [...element.querySelectorAll<HTMLButtonElement>('.category-card')]
      .find((button) => button.textContent?.includes('Belleza y estética'))!
      .click();
    harness.detectChanges();
    element.querySelector<HTMLButtonElement>('.wizard-actions .button')!.click();
    harness.detectChanges();

    const name = element.querySelector<HTMLInputElement>('#business-name')!;
    name.value = 'Café de Santiago';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    element
      .querySelector<HTMLFormElement>('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    harness.detectChanges();
    element
      .querySelector<HTMLButtonElement>('.wizard-actions .button:not(.button--quiet)')!
      .click();

    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    const firstCreate = requests.expectOne(`${api}/tenants`);
    expect(firstCreate.request.body).toEqual({
      name: 'Café de Santiago',
      slug: 'cafe-de-santiago',
      category: 'BeautyAndAesthetics',
      timeZone: 'America/Santiago',
    });
    firstCreate.flush({ code: 'business_slug_conflict' }, { status: 409, statusText: 'Conflict' });
    await tick();
    harness.detectChanges();
    expect(element.textContent).toContain('Ese identificador público ya está en uso');
    expect(element.querySelector<HTMLInputElement>('#business-name')?.value).toBe(
      'Café de Santiago',
    );
    const slug = element.querySelector<HTMLInputElement>('#business-slug')!;
    slug.value = 'cafe-de-santiago-2';
    slug.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    element
      .querySelector<HTMLFormElement>('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    harness.detectChanges();
    element
      .querySelector<HTMLButtonElement>('.wizard-actions .button:not(.button--quiet)')!
      .click();

    const create = requests.expectOne(`${api}/tenants`);
    create.flush({
      tenantId: business.tenantId,
      name: 'Café de Santiago',
      slug: 'cafe-de-santiago-2',
      category: 'BeautyAndAesthetics',
      settings: { timeZone: 'America/Santiago' },
    });
    await tick();
    const select = requests.expectOne(`${api}/tenants/${business.tenantId}/select`);
    select.flush({ tenantId: business.tenantId, role: 'Owner' });
    await tick();
    requests.expectOne(`${api}/auth/me`).flush(currentUser([business], business.tenantId));
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe(`/app/${business.tenantId}/dashboard`);
  });

  it('rejects a tenant that is not in the authenticated membership list', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app/other-tenant/dashboard');
    requests.expectOne(`${api}/tenants`).flush([]);
    expect(TestBed.inject(Router).url).toBe('/negocios');
  });

  it('validates and selects a member business when its workspace URL is opened directly', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl(`/app/${business.tenantId}/dashboard`);
    await tick();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    const select = requests.expectOne(`${api}/tenants/${business.tenantId}/select`);
    select.flush({ tenantId: business.tenantId, role: 'Owner' });
    await tick();
    requests.expectOne(`${api}/auth/me`).flush(currentUser([business], business.tenantId));
    await navigation;
    expect(TestBed.inject(Router).url).toBe(`/app/${business.tenantId}/dashboard`);
  });
});

describe('Direct workspace startup', () => {
  it('waits for session recovery before checking the tenant membership', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    const requests = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl(`/app/${business.tenantId}/dashboard`);
    await tick();
    requests.expectOne(`${api}/auth/me`).flush(currentUser([business], business.tenantId));
    await navigation;
    expect(TestBed.inject(Router).url).toBe(`/app/${business.tenantId}/dashboard`);
    requests.expectOne(`${api}/tenants/${business.tenantId}/configuration`)
      .flush({ settings: { timeZone: 'UTC' } });
    for (const request of requests.match((req) =>
      req.url.includes(`/tenants/${business.tenantId}/`) && req.method === 'GET',
    )) {
      request.flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    }
    requests.expectOne((req) => req.url.endsWith(`/tenants/${business.tenantId}/bookings`) && req.params.get('status') === 'Confirmed')
      .flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    requests.verify();
  });
});
