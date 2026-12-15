import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { App } from './app';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import {
  apiErrorInterceptor,
  credentialsInterceptor,
  csrfInterceptor,
} from './core/http/api.interceptors';
import { environment } from '../environments/environment';

describe('App', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(
          withNoXsrfProtection(),
          withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    TestBed.inject(HttpTestingController).expectOne(`${environment.apiBaseUrl}/auth/me`).flush({
      id: 'user',
      email: 'user@example.com',
      emailConfirmed: true,
      activeTenantId: 'tenant-id',
      memberships: [
        {
          tenantId: 'tenant-id',
          tenantName: 'Mi negocio',
          tenantSlug: 'mi-negocio',
          category: 'OtherServices',
          role: 'Owner',
          status: 'Active',
        },
      ],
    });
    await initialized;
  });

  it('creates the application', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it('loads each prepared route and the not-found page', async () => {
    const harness = await RouterTestingHarness.create();
    const requests = TestBed.inject(HttpTestingController);
    const paths: [string, string][] = [
      ['/', 'Tu negocio merece una mejor forma de organizarse.'],
      ['/auth/login', 'Iniciar sesión'],
      ['/auth/register', 'Crear cuenta'],
      ['/auth/confirm-email', 'Confirmar correo'],
      ['/invitations/accept', 'Aceptar invitación'],
      ['/negocios', 'Tus negocios'],
      ['/app/tenant-id/dashboard', 'Mi negocio'],
      ['/app/tenant-id/services', 'Servicios'],
      ['/app/tenant-id/professionals', 'Profesionales'],
      ['/app/tenant-id/availability', 'Disponibilidad'],
      ['/app/tenant-id/bookings', 'Agenda y reservas'],
      ['/app/tenant-id/settings', 'Configuración'],
      ['/reservar/negocio', 'Negocio de prueba'],
      ['/bookings', 'Tu reserva'],
      ['/no-existe/ruta', 'Página no encontrada'],
    ];

    for (const [path, title] of paths) {
      await harness.navigateByUrl(path);
      if (path === '/reservar/negocio') {
        requests.expectOne(`${environment.apiBaseUrl}/public/tenants/negocio`).flush({
          slug: 'negocio', displayName: 'Negocio de prueba', description: null, logoUrl: null,
          coverImageUrl: null, contactEmail: null, contactPhone: null, address: null,
        });
        harness.detectChanges();
        requests.expectOne(`${environment.apiBaseUrl}/public/tenants/negocio/booking-options`)
          .flush({ slug: 'negocio', timeZone: 'UTC', bookingAdvanceLimitDays: 30, services: [] });
        harness.detectChanges();
      }
      if (path === '/negocios') {
        requests.expectOne(`${environment.apiBaseUrl}/tenants`).flush([]);
      }
      if (path === '/app/tenant-id/dashboard') {
        requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant-id/configuration`)
          .flush({ settings: { timeZone: 'UTC' } });
        for (const request of requests.match((req) => req.url.includes('/tenants/tenant-id/') && req.method === 'GET')) {
          request.flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
        }
        requests.expectOne((req) => req.url.endsWith('/tenants/tenant-id/bookings') && req.params.get('status') === 'Confirmed')
          .flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
        harness.detectChanges();
      }
      if (path === '/app/tenant-id/services') {
        requests.expectOne((req) => req.url === `${environment.apiBaseUrl}/tenants/tenant-id/services`)
          .flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
        harness.detectChanges();
      }
      if (path === '/app/tenant-id/professionals') {
        requests.expectOne((req) => req.url === `${environment.apiBaseUrl}/tenants/tenant-id/professionals`)
          .flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
        requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant-id/invitations`).flush([]);
        harness.detectChanges();
      }
      if (path === '/app/tenant-id/availability') {
        requests.expectOne((req) => req.url === `${environment.apiBaseUrl}/tenants/tenant-id/professionals`)
          .flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
        harness.detectChanges();
      }
      if (path === '/app/tenant-id/bookings') {
        requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant-id/configuration`)
          .flush({ settings: { timeZone: 'UTC' } });
        for (const request of requests.match((req) => req.url.includes('/tenants/tenant-id/') && req.method === 'GET')) {
          request.flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
        }
        harness.detectChanges();
      }
      expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(title);
    }
  });

  it('keeps the home public and connects its navigation to the existing routes', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');
    const home = harness.routeNativeElement as HTMLElement;
    const menuButton = home.querySelector<HTMLButtonElement>('.menu-toggle')!;
    const navigation = home.querySelector<HTMLElement>('#main-navigation')!;

    for (const id of ['caracteristicas', 'como-funciona', 'precios']) {
      expect(navigation.querySelector(`a[href="#${id}"]`)).toBeTruthy();
      expect(home.querySelector(`#${id}`)).toBeTruthy();
    }

    menuButton.click();
    harness.detectChanges();
    expect(menuButton.getAttribute('aria-expanded')).toBe('true');
    expect(navigation.classList.contains('is-open')).toBe(true);
    menuButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    harness.detectChanges();
    expect(menuButton.getAttribute('aria-expanded')).toBe('false');

    navigation.querySelector<HTMLAnchorElement>('a[href="/auth/register"]')!.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/auth/register');
    await harness.navigateByUrl('/');
    (harness.routeNativeElement as HTMLElement)
      .querySelector<HTMLAnchorElement>('a[href="/auth/login"]')!
      .click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/auth/login');
    await harness.navigateByUrl('/');
    (harness.routeNativeElement as HTMLElement)
      .querySelector<HTMLAnchorElement>('a[href="/negocios"]')!
      .click();
    await harness.fixture.whenStable();
    TestBed.inject(HttpTestingController)
      .expectOne(`${environment.apiBaseUrl}/tenants`)
      .flush([]);
    expect(TestBed.inject(Router).url).toBe('/negocios');
  });
});
