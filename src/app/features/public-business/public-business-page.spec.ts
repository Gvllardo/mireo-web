import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { apiErrorInterceptor, credentialsInterceptor, csrfInterceptor } from '../../core/http/api.interceptors';

const profile = {
  slug: 'espacio-prueba',
  displayName: 'Espacio Prueba',
  description: 'Un lugar especial.',
  logoUrl: 'https://example.com/logo.png',
  coverImageUrl: 'https://example.com/cover.png',
  contactEmail: 'contacto@example.com',
  contactPhone: '123456',
  address: 'Calle principal',
};

describe('Página pública del negocio', () => {
  let requests: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(
          withNoXsrfProtection(),
          withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
  });

  afterEach(() => requests.verify());

  it('muestra fotos públicas y reemplaza imágenes rotas sin ofrecer selección de profesional', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/espacio-prueba');
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/espacio-prueba`).flush({
      ...profile, professionals: [{ id: 'one', displayName: 'Ana', photoUrl: '/api/v1/public/images/photo' }],
    });
    harness.detectChanges();
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/espacio-prueba/booking-options`)
      .flush({ slug: profile.slug, timeZone: 'UTC', bookingAdvanceLimitDays: 30, services: [] });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector('.team img')?.getAttribute('src')).toBe('/api/v1/public/images/photo');
    expect(element.querySelector('.team')?.textContent).toContain('Ana');
    element.querySelector<HTMLImageElement>('.logo')!.dispatchEvent(new Event('error'));
    element.querySelector<HTMLImageElement>('.cover img')!.dispatchEvent(new Event('error'));
    element.querySelector<HTMLImageElement>('.team img')!.dispatchEvent(new Event('error'));
    harness.detectChanges();
    expect(element.querySelector('.logo-placeholder [role=img]')).toBeTruthy();
    expect(element.querySelector('.cover img')).toBeNull();
    expect(element.querySelector('.team [aria-label="Sin foto de Ana"]')).toBeTruthy();
    expect(element.querySelector('.team select, .team input, .team button')).toBeNull();
  });

  it('carga el perfil público por slug sin sesión y muestra sus datos', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/espacio-prueba');
    expect(harness.routeNativeElement?.textContent).toContain('Preparando tu visita');
    const request = requests.expectOne(`${environment.apiBaseUrl}/public/tenants/espacio-prueba`);
    expect(request.request.method).toBe('GET');
    request.flush(profile);
    harness.detectChanges();
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/espacio-prueba/booking-options`)
      .flush({ slug: profile.slug, timeZone: 'America/Santiago', bookingAdvanceLimitDays: 30, services: [] });
    harness.detectChanges();
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toContain('Espacio Prueba');
    expect(page.textContent).toContain('Un lugar especial.');
    expect(page.textContent).toContain('Calle principal');
    expect(page.textContent).toContain('contacto@example.com');
    expect(page.textContent).toContain('123456');
    expect(page.textContent).toContain('No hay servicios disponibles para reservar');
    expect(page.querySelector<HTMLImageElement>('.cover img')?.getAttribute('src')).toBe(profile.coverImageUrl);
    expect(page.querySelector<HTMLImageElement>('.logo')?.getAttribute('src')).toBe(profile.logoUrl);
  });

  it('distingue un negocio no publicado de un fallo recuperable', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/desconocido');
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/desconocido`)
      .flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Este negocio no está disponible');

    await harness.navigateByUrl('/espacio-prueba');
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/espacio-prueba`)
      .flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No pudimos cargar esta página');
    harness.routeNativeElement?.querySelector('button')?.click();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Preparando tu visita');
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/espacio-prueba`).flush(profile);
    harness.detectChanges();
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/espacio-prueba/booking-options`)
      .flush({ slug: profile.slug, timeZone: 'UTC', bookingAdvanceLimitDays: 30, services: [] });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Espacio Prueba');
  });

  it('descarta la respuesta anterior al navegar entre slugs y admite campos opcionales vacíos', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/primero');
    const previous = requests.expectOne(`${environment.apiBaseUrl}/public/tenants/primero`);
    await harness.navigateByUrl('/segundo');
    expect(previous.cancelled).toBe(true);
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/segundo`).flush({
      ...profile, slug: 'segundo', displayName: 'Segundo', description: null, logoUrl: null,
      coverImageUrl: null, contactEmail: null, contactPhone: null, address: null,
    });
    harness.detectChanges();
    requests.expectOne(`${environment.apiBaseUrl}/public/tenants/segundo/booking-options`)
      .flush({ slug: 'segundo', timeZone: 'UTC', bookingAdvanceLimitDays: 30, services: [] });
    harness.detectChanges();
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toContain('Segundo');
    expect(page.querySelector('.logo')).toBeNull();
    expect(page.querySelector('.contact')).toBeNull();
  });
});
