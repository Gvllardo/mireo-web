import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { AuthService, Membership } from '../../core/auth/auth.service';
import { NotificationService } from '../../core/notifications/notification.service';

const api = environment.apiBaseUrl;
const base = `${api}/tenants/tenant`;
const notices = () => TestBed.inject(NotificationService).notifications().map((item) => item.message).join(' ');
const page = <T>(items: T[], totalCount = items.length, pageNumber = 1) =>
  ({ items, page: pageNumber, pageSize: 100, totalCount });
const today = new Date().toISOString().slice(0, 10);
const booking = (id: string, hour: string, status: 'Pending' | 'Confirmed') => ({
  id, customerName: `Cliente ${id}`, serviceName: 'Corte', staffMemberId: 'staff',
  startAt: `${today}T${hour}:00:00Z`, status,
});

describe('Dashboard', () => {
  let requests: HttpTestingController;

  async function open(role: Membership['role'] = 'Owner') {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    requests = TestBed.inject(HttpTestingController);
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    requests.expectOne(`${api}/auth/me`).flush({
      id: 'user', email: 'user@example.com', emailConfirmed: true, activeTenantId: 'tenant',
      memberships: [{ tenantId: 'tenant', tenantName: 'Mi negocio', tenantSlug: 'mi-negocio',
        category: null, role, status: 'Active' }],
    });
    await initialized;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app/tenant/dashboard');
    harness.detectChanges();
    return harness;
  }

  function getBookings(status?: string) {
    return requests.expectOne((req) => req.url === `${base}/bookings` && req.params.get('status') === (status ?? null));
  }

  function managersContext() {
    requests.expectOne(`${base}/configuration`).flush({ settings: { timeZone: 'UTC' } });
    requests.expectOne((req) => req.url === `${base}/professionals`).flush(page([{ id: 'staff', displayName: 'Ana' }]));
  }

  afterEach(() => {
    requests.verify();
    vi.useRealTimers();
  });

  it('carga métricas y agenda cronológica incluyendo páginas posteriores y contexto', async () => {
    const harness = await open();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector('app-skeleton')).toBeTruthy();
    expect(element.textContent).toContain('Cargando agenda');
    managersContext();
    const first = getBookings();
    first.flush(page([booking('tarde', '16', 'Confirmed')], 101));
    const second = getBookings();
    expect(second.request.params.get('page')).toBe('2');
    second.flush(page([booking('mañana', '09', 'Pending')], 101, 2));
    getBookings('Pending').flush(page([booking('mañana', '09', 'Pending')]));
    harness.detectChanges();
    expect(element.textContent).toContain('Mi negocio');
    expect(element.querySelectorAll('.metric')[0].textContent).toContain('2');
    expect(element.querySelectorAll('.metric')[1].textContent).toContain('1');
    expect(element.querySelectorAll('.metric')[2].textContent).toContain('1');
    const rows = element.querySelectorAll('.booking');
    expect(rows[0].textContent).toContain('Cliente mañana');
    expect(rows[1].textContent).toContain('Cliente tarde');
    expect(rows[0].textContent?.replace(/\s+/g, ' ')).toContain('Corte · Ana');
    expect(element.querySelector('nav[aria-label="Espacio de trabajo"] a[aria-current="page"]')?.textContent).toContain('Inicio');
    expect(element.querySelector('a[href="/negocios"]')).toBeTruthy();
  });

  it('muestra estados vacíos y permite recuperar fallos de secciones independientes', async () => {
    const harness = await open();
    managersContext();
    getBookings().flush(null, { status: 503, statusText: 'Unavailable' });
    getBookings('Pending').flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No pudimos cargar la agenda');
    expect(element.textContent).toContain('No tienes solicitudes pendientes');
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Intentar de nuevo'))!.click();
    getBookings().flush(page([]));
    harness.detectChanges();
    expect(element.textContent).toContain('No hay reservas para hoy');
  });

  it('aprueba y rechaza con confirmación, evita duplicados y actualiza datos', async () => {
    const harness = await open('Administrator');
    managersContext();
    const pending = booking('1', '12', 'Pending');
    getBookings().flush(page([pending]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    const click = (label: string) => [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes(label))!.click();
    click('Rechazar');
    harness.detectChanges();
    expect(element.textContent).toContain('¿Rechazar esta solicitud?');
    click('Volver');
    harness.detectChanges();
    click('Aprobar');
    harness.detectChanges();
    expect(element.textContent).toContain('Guardando');
    expect(element.querySelector<HTMLButtonElement>('.button-small')!.disabled).toBe(true);
    requests.expectOne(`${base}/bookings/1/approve`).flush({ ...pending, status: 'Confirmed' });
    getBookings().flush(page([{ ...pending, status: 'Confirmed' }]));
    getBookings('Pending').flush(page([]));
    harness.detectChanges();
    expect(notices()).toContain('Reserva aprobada');
    expect(element.textContent).toContain('No tienes solicitudes pendientes');
  });

  it('maneja errores de acción y permite reintentar tras actualizar', async () => {
    const harness = await open();
    managersContext();
    const pending = booking('1', '12', 'Pending');
    getBookings().flush(page([pending]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.button-small')!.click();
    requests.expectOne(`${base}/bookings/1/approve`).flush(null, { status: 409, statusText: 'Conflict' });
    getBookings().flush(page([pending]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    expect(notices()).toContain('No pudimos completar');
    expect(element.querySelector<HTMLButtonElement>('.button-small')!.disabled).toBe(false);
  });

  it('confirma el rechazo antes de enviar y actualiza las solicitudes', async () => {
    const harness = await open();
    managersContext();
    const pending = booking('1', '12', 'Pending');
    getBookings().flush(page([pending]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === 'Rechazar')!.click();
    requests.expectNone(`${base}/bookings/1/reject`);
    harness.detectChanges();
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Confirmar rechazo'))!.click();
    harness.detectChanges();
    expect(element.textContent).toContain('Guardando');
    requests.expectOne(`${base}/bookings/1/reject`).flush({ ...pending, status: 'Rejected' });
    getBookings().flush(page([{ ...pending, status: 'Rejected' }]));
    getBookings('Pending').flush(page([]));
    harness.detectChanges();
    expect(notices()).toContain('Solicitud rechazada');
    expect(element.textContent).toContain('No tienes solicitudes pendientes');
  });

  it('recupera la zona horaria sin bloquear solicitudes', async () => {
    const harness = await open();
    requests.expectOne(`${base}/configuration`).flush(null, { status: 503, statusText: 'Unavailable' });
    requests.expectOne((req) => req.url === `${base}/professionals`).flush(page([]));
    getBookings('Pending').flush(page([booking('1', '12', 'Pending')]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('(UTC)');
    expect(element.textContent).toContain('Necesitamos la zona horaria');
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === 'Reintentar')!.click();
    requests.expectOne(`${base}/configuration`).flush({ settings: { timeZone: 'UTC' } });
    getBookings().flush(page([]));
    harness.detectChanges();
    expect(element.textContent).toContain('No hay reservas para hoy');
    expect(element.textContent).not.toContain('(UTC)');
  });

  it('obtiene la zona operativa sin solicitar configuración privada ni mostrar acciones', async () => {
    const harness = await open('Professional');
    const pending = booking('1', '12', 'Pending');
    requests.expectOne(`${base}/time-zone`).flush({ timeZone: 'UTC' });
    getBookings().flush(page([pending]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('únicamente las reservas que tienes asignadas');
    expect(element.textContent).not.toContain('(UTC)');
    expect(element.textContent).not.toContain('Necesitamos la zona horaria');
    expect(element.querySelector('.request-actions')).toBeNull();
    requests.expectNone(`${base}/configuration`);
    requests.expectNone((req) => req.url === `${base}/professionals`);
  });

  it('muestra la reserva confirmada en la fecha local, no en la fecha UTC del navegador', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-15T01:00:00Z'));
    const harness = await open('Professional');
    requests.expectOne(`${base}/time-zone`).flush({ timeZone: 'America/Santiago' });
    const todayRequest = getBookings();
    expect(todayRequest.request.params.get('localDate')).toBe('2026-12-14');
    todayRequest.flush(page([
      { ...booking('actual', '19', 'Confirmed'), startAt: '2026-12-14T19:30:00Z' },
      { ...booking('otro', '19', 'Confirmed'), startAt: '2026-12-15T04:00:00Z' },
    ]));
    getBookings('Pending').flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelectorAll('.metric')[0].textContent).toContain('1');
    expect(element.querySelectorAll('.metric')[2].textContent).toContain('1');
    expect(element.querySelector('.booking')?.textContent).toContain('16:30');
    expect(element.querySelector('.booking')?.textContent).toContain('Cliente actual');
    expect(element.textContent).not.toContain('Cliente otro');
    expect(element.textContent).not.toContain('Necesitamos la zona horaria');
    expect(element.textContent).toContain('No tienes solicitudes pendientes');
  });

  it('actualiza la consulta al cambiar el día del negocio y muestra la próxima reserva', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-14T19:00:00Z'));
    const harness = await open('Professional');
    requests.expectOne(`${base}/time-zone`).flush({ timeZone: 'America/Santiago' });
    const first = getBookings();
    expect(first.request.params.get('localDate')).toBe('2026-12-14');
    first.flush(page([{ ...booking('actual', '19', 'Confirmed'), startAt: '2026-12-14T19:30:00Z' }]));
    getBookings('Pending').flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelectorAll('.metric')[3].textContent).toContain('16:30');
    vi.setSystemTime(new Date('2026-12-15T03:00:00Z'));
    vi.advanceTimersByTime(60_000);
    const next = getBookings();
    expect(next.request.params.get('localDate')).toBe('2026-12-15');
    next.flush(page([]));
    harness.detectChanges();
    expect(element.querySelectorAll('.metric')[0].textContent).toContain('0');
    expect(element.querySelectorAll('.metric')[2].textContent).toContain('0');
    expect(element.textContent).toContain('No hay reservas para hoy');
  });

  it('permite reintentar la zona del profesional sin bloquear las solicitudes', async () => {
    const harness = await open('Professional');
    requests.expectOne(`${base}/time-zone`).flush(null, { status: 503, statusText: 'Unavailable' });
    getBookings('Pending').flush(page([booking('1', '12', 'Pending')]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Necesitamos la zona horaria');
    expect(element.textContent).toContain('(UTC)');
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === 'Reintentar')!.click();
    requests.expectOne(`${base}/time-zone`).flush({ timeZone: 'America/Santiago' });
    getBookings().flush(page([]));
    harness.detectChanges();
    expect(element.textContent).toContain('No hay reservas para hoy');
  });
});
