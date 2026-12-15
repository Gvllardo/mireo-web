import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { routes } from '../app.routes';
import { AuthService, Membership } from '../core/auth/auth.service';
import { apiErrorInterceptor, credentialsInterceptor, csrfInterceptor } from '../core/http/api.interceptors';
import { flushBranding } from '../testing/branding-testing';

describe('Navegación de profesionales', () => {
  let requests: HttpTestingController;

  async function open(role: Membership['role']) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withNoXsrfProtection(), withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    requests.expectOne(`${environment.apiBaseUrl}/auth/me`).flush({
      id: 'user', email: 'user@example.com', emailConfirmed: true, activeTenantId: 'tenant',
      memberships: [{ tenantId: 'tenant', tenantName: 'Negocio', tenantSlug: 'negocio', category: null, role, status: 'Active' }],
    });
    await initialized;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app/tenant/services');
    if (role !== 'Professional') {
      requests.expectOne((request) => request.url === `${environment.apiBaseUrl}/tenants/tenant/services`)
        .flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    }
    harness.detectChanges();
    return harness;
  }

  afterEach(() => { flushBranding(requests); requests.verify(); });

  it.each(['Owner', 'Administrator'] as const)('permite a %s abrir profesionales desde el menú', async (role) => {
    const harness = await open(role);
    const nav = (harness.routeNativeElement as HTMLElement).querySelector('nav')!;
    const link = nav.querySelector<HTMLAnchorElement>('a[href="/app/tenant/professionals"]');
    expect(link?.textContent?.trim()).toBe('Profesionales');
    link!.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/app/tenant/professionals');
    requests.expectOne((request) => request.url === `${environment.apiBaseUrl}/tenants/tenant/professionals`)
      .flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/invitations`).flush([]);
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Profesionales');
    expect(link!.getAttribute('aria-current')).toBe('page');
  });

  it('no muestra la gestión de profesionales a Professional', async () => {
    const harness = await open('Professional');
    const nav = (harness.routeNativeElement as HTMLElement).querySelector('nav')!;
    expect(nav.querySelector('a[href="/app/tenant/professionals"]')).toBeNull();
    expect(nav.textContent).not.toContain('Profesionales');
    expect(nav.querySelector('a[href="/app/tenant/availability"]')).toBeNull();
    expect(nav.querySelector('a[href="/app/tenant/availability/me"]')?.textContent?.trim()).toBe('Mi disponibilidad');
  });

  it.each(['Owner', 'Administrator'] as const)('permite a %s abrir disponibilidad desde el menú', async (role) => {
    const harness = await open(role);
    const nav = (harness.routeNativeElement as HTMLElement).querySelector('nav')!;
    const link = nav.querySelector<HTMLAnchorElement>('a[href="/app/tenant/availability"]')!;
    expect(link.textContent?.trim()).toBe('Disponibilidad');
    link.click();
    await harness.fixture.whenStable();
    requests.expectOne((request) => request.url === `${environment.apiBaseUrl}/tenants/tenant/professionals`)
      .flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Disponibilidad');
    expect(link.getAttribute('aria-current')).toBe('page');
  });
});
