import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { AuthService, Membership } from '../../core/auth/auth.service';
import { apiErrorInterceptor, credentialsInterceptor, csrfInterceptor } from '../../core/http/api.interceptors';
import { NotificationService } from '../../core/notifications/notification.service';

const api = environment.apiBaseUrl;
const base = `${api}/tenants/tenant/services`;
const page = <T>(items: T[], totalCount = items.length, pageNumber = 1) =>
  ({ items, page: pageNumber, pageSize: 100, totalCount });
const service = {
  id: 'one', name: 'Corte', description: 'Un buen corte', durationMinutes: 45,
  price: 25000.50, currency: 'CLP', bufferBeforeMinutes: 5, bufferAfterMinutes: 10,
  isActive: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const notices = () => TestBed.inject(NotificationService).notifications().map((item) => item.message).join(' ');

describe('Gestión de servicios', () => {
  let requests: HttpTestingController;

  async function open(path = '/app/tenant/services', role: Membership['role'] = 'Owner') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withNoXsrfProtection(), withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    requests.expectOne(`${api}/auth/me`).flush({
      id: 'user', email: 'user@example.com', emailConfirmed: true, activeTenantId: 'tenant',
      memberships: [{ tenantId: 'tenant', tenantName: 'Negocio', tenantSlug: 'negocio', category: null, role, status: 'Active' }],
    });
    await initialized;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(path);
    harness.detectChanges();
    return harness;
  }

  function list() {
    return requests.expectOne((req) => req.url === base && req.method === 'GET');
  }

  function click(element: HTMLElement, label: string) {
    const button = [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((item) => (item.querySelector('.label')?.textContent ?? item.textContent)?.trim() === label);
    expect(button, `button ${label}`).toBeTruthy();
    button!.click();
  }

  function input(element: HTMLElement, id: string, value: string) {
    const control = element.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
    control.value = value;
    control.dispatchEvent(new Event('input'));
    control.dispatchEvent(new Event('blur'));
  }

  function submit(element: HTMLElement) {
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
  }

  function csrf() {
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
  }

  afterEach(() => requests.verify());

  it('carga todas las páginas, busca por nombre y distingue estados', async () => {
    const harness = await open();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Cargando servicios');
    const first = list();
    expect(first.request.params.get('pageSize')).toBe('100');
    first.flush(page([service], 101));
    const second = list();
    expect(second.request.params.get('page')).toBe('2');
    second.flush(page([{ ...service, id: 'two', name: 'Masaje', isActive: false }], 101, 2));
    harness.detectChanges();
    expect(element.querySelectorAll('.service-card').length).toBe(2);
    expect(element.textContent).toContain('Un buen corte');
    expect(element.textContent).toContain('45 min');
    expect(element.textContent).toContain('CLP');
    expect(element.textContent).toContain('Inactivo');
    input(element, 'service-search', 'MASA');
    harness.detectChanges();
    expect(element.querySelectorAll('.service-card').length).toBe(1);
    expect(element.querySelector('.service-card')?.textContent).toContain('Masaje');
    input(element, 'service-search', 'inexistente');
    harness.detectChanges();
    expect(element.textContent).toContain('No encontramos servicios');
  });

  it('muestra errores, permite reintentar y presenta catálogo vacío', async () => {
    const harness = await open();
    list().flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No pudimos cargar los servicios');
    click(element, 'Intentar de nuevo');
    list().flush(page([]));
    harness.detectChanges();
    expect(element.textContent).toContain('Tu catálogo comienza aquí');
    expect(element.querySelector('a[href="/app/tenant/services/new"]')).toBeTruthy();
  });

  it('no presenta resultados parciales si la paginación devuelve una página vacía inesperada', async () => {
    const harness = await open();
    list().flush(page([], 101));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No pudimos cargar los servicios');
    expect(harness.routeNativeElement?.textContent).not.toContain('Tu catálogo comienza aquí');
  });

  it('confirma cambios de estado y conserva el historial sin eliminar', async () => {
    const harness = await open();
    list().flush(page([service]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Desactivar');
    harness.detectChanges();
    expect(element.textContent).toContain('¿Desactivar este servicio?');
    requests.expectNone(`${base}/one/status`);
    click(element, 'Confirmar');
    csrf();
    const deactivate = requests.expectOne(`${base}/one/status`);
    expect(deactivate.request.method).toBe('PATCH');
    expect(deactivate.request.body).toEqual({ isActive: false });
    expect(deactivate.request.headers.get('X-CSRF-TOKEN')).toBe('token');
    deactivate.flush(null, { status: 204, statusText: 'No Content' });
    list().flush(page([{ ...service, isActive: false }]));
    harness.detectChanges();
    expect(notices()).toContain('Servicio desactivado');
    click(element, 'Activar');
    harness.detectChanges();
    click(element, 'Confirmar');
    const activate = requests.expectOne(`${base}/one/status`);
    expect(activate.request.body).toEqual({ isActive: true });
    activate.flush(null, { status: 204, statusText: 'No Content' });
    list().flush(page([service]));
    harness.detectChanges();
    expect(notices()).toContain('Servicio activado');
  });

  it('informa errores al cambiar estado y vuelve a consultar el catálogo', async () => {
    const harness = await open();
    list().flush(page([service]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Desactivar');
    harness.detectChanges();
    click(element, 'Confirmar');
    csrf();
    requests.expectOne(`${base}/one/status`).flush({ detail: 'No se pudo cambiar el estado.' }, { status: 400, statusText: 'Bad Request' });
    list().flush(page([service]));
    harness.detectChanges();
    expect(notices()).toContain('No se pudo cambiar el estado.');
    expect(element.textContent).toContain('Activo');
  });

  it('valida campos, evita envíos duplicados y crea con el contrato real', async () => {
    const harness = await open('/app/tenant/services/new');
    const element = harness.routeNativeElement as HTMLElement;
    submit(element);
    harness.detectChanges();
    expect(element.textContent).toContain('Ingresa un nombre');
    expect(element.textContent).toContain('Ingresa minutos enteros');
    expect(element.textContent).toContain('Ingresa un precio');
    input(element, 'service-name', '   ');
    input(element, 'service-duration', '1.5');
    input(element, 'service-price', '1.001');
    input(element, 'buffer-before', '-1');
    input(element, 'buffer-after', '2147483648');
    submit(element);
    harness.detectChanges();
    expect(element.querySelectorAll('[aria-invalid="true"]').length).toBe(5);
    requests.expectNone(`${api}/auth/csrf`);
    input(element, 'service-name', '  Masaje  ');
    input(element, 'service-description', '  Relajante  ');
    input(element, 'service-duration', '60');
    input(element, 'service-price', '0.29');
    input(element, 'buffer-before', '0');
    input(element, 'buffer-after', '15');
    submit(element);
    submit(element);
    csrf();
    const create = requests.expectOne(base);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({ name: 'Masaje', description: 'Relajante', durationMinutes: 60, price: 0.29, bufferBeforeMinutes: 0, bufferAfterMinutes: 15 });
    create.flush({ ...service, name: 'Masaje' }, { status: 201, statusText: 'Created' });
    await tick();
    list().flush(page([service]));
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/app/tenant/services');
  });

  it('edita con los valores obtenidos y muestra errores de validación de la API', async () => {
    const harness = await open('/app/tenant/services/one/edit', 'Administrator');
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Cargando servicio');
    requests.expectOne(`${base}/one`).flush(service);
    harness.detectChanges();
    expect(element.querySelector<HTMLInputElement>('#service-name')?.value).toBe('Corte');
    input(element, 'service-name', 'Corte nuevo');
    input(element, 'service-description', '');
    submit(element);
    csrf();
    const update = requests.expectOne(`${base}/one`);
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual({ name: 'Corte nuevo', description: null, durationMinutes: 45, price: 25000.5, bufferBeforeMinutes: 5, bufferAfterMinutes: 10 });
    update.flush({ errors: { Name: ['El nombre no es válido.'] } }, { status: 400, statusText: 'Bad Request' });
    harness.detectChanges();
    expect(element.textContent).toContain('El nombre no es válido.');
    expect(element.querySelector<HTMLInputElement>('#service-name')?.value).toBe('Corte nuevo');
    submit(element);
    requests.expectOne(`${base}/one`).flush({ ...service, name: 'Corte nuevo' });
    await tick();
    list().flush(page([service]));
    expect(TestBed.inject(Router).url).toBe('/app/tenant/services');
  });

  it('permite recuperar una edición cuyo servicio no se pudo cargar', async () => {
    const harness = await open('/app/tenant/services/one/edit');
    requests.expectOne(`${base}/one`).flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('ya no está disponible');
    expect(element.querySelector('form')).toBeFalsy();
    click(element, 'Intentar de nuevo');
    requests.expectOne(`${base}/one`).flush(service);
    harness.detectChanges();
    expect(element.querySelector<HTMLInputElement>('#service-name')?.value).toBe('Corte');
  });

  it('rechaza valores fuera de los límites y comunica errores de creación sin perder datos', async () => {
    const harness = await open('/app/tenant/services/new');
    const element = harness.routeNativeElement as HTMLElement;
    input(element, 'service-name', 'a'.repeat(201));
    input(element, 'service-description', 'b'.repeat(2001));
    input(element, 'service-duration', '2147483648');
    input(element, 'service-price', '10000000000');
    input(element, 'buffer-before', '0');
    input(element, 'buffer-after', '0');
    submit(element);
    harness.detectChanges();
    expect(element.querySelectorAll('[aria-invalid="true"]').length).toBe(4);
    requests.expectNone(`${api}/auth/csrf`);
    input(element, 'service-name', 'a'.repeat(200));
    input(element, 'service-description', 'b'.repeat(2000));
    input(element, 'service-duration', '2147483647');
    input(element, 'service-price', '9999999999.99');
    input(element, 'buffer-after', '2147483647');
    submit(element);
    csrf();
    const create = requests.expectOne(base);
    expect(create.request.body).toMatchObject({ durationMinutes: 2147483647, price: 9999999999.99, bufferAfterMinutes: 2147483647 });
    create.flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    expect(notices()).toContain('comprueba el catálogo antes de volver a intentarlo');
    expect(element.querySelector<HTMLInputElement>('#service-name')?.value.length).toBe(200);
  });

  it('restringe la navegación profesional y no consulta ni modifica el catálogo', async () => {
    const harness = await open('/app/tenant/services', 'Professional');
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Solo propietarios y administradores');
    expect(harness.routeNativeElement?.querySelector('nav a[href="/app/tenant/services"]')).toBeFalsy();
    requests.expectNone((req) => req.url.startsWith(base));
    await harness.navigateByUrl('/app/tenant/services/one/edit');
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Solo propietarios y administradores');
    expect(harness.routeNativeElement?.querySelector('form')).toBeFalsy();
    requests.expectNone((req) => req.url.startsWith(base));
  });

  it('no permite acceder a servicios de otro negocio', async () => {
    const harness = await open('/app/other/services');
    requests.expectOne(`${api}/tenants`).flush([]);
    expect(TestBed.inject(Router).url).toBe('/negocios');
    expect(harness.routeNativeElement?.textContent).toContain('Tus negocios');
    requests.expectNone((req) => req.url.includes('/services'));
  });

  it('requiere sesión para acceder al catálogo', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([apiErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    requests.expectOne(`${api}/auth/me`).flush(null, { status: 401, statusText: 'Unauthorized' });
    await initialized;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app/tenant/services');
    expect(TestBed.inject(Router).url).toContain('/auth/login?returnTo=');
    requests.expectNone((req) => req.url.includes('/services'));
  });
});
