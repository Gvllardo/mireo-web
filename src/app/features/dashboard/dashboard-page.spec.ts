import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom, Observable, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { AuthService, Membership } from '../../core/auth/auth.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { BookingService, PendingBookingChange } from '../../core/bookings/booking.service';
import { flushBranding } from '../../testing/branding-testing';

const api = environment.apiBaseUrl;
const base = `${api}/tenants/tenant`;
const notices = () => TestBed.inject(NotificationService).notifications().map((item) => item.message).join(' ');
const page = <T>(items: T[], totalCount = items.length, pageNumber = 1) =>
  ({ items, page: pageNumber, pageSize: 100, totalCount });
const today = new Date().toISOString().slice(0, 10);
const booking = (id: string, hour: string, status: 'Pending' | 'Confirmed') => ({
  id, serviceId: 'service', customerName: `Cliente ${id}`, serviceName: 'Corte', staffMemberId: 'staff',
  startAt: `${today}T${hour}:00:00Z`, endAt: `${today}T${hour}:30:00Z`, status,
  customerEmail: 'cliente@example.com', customerPhone: '123', customerNotes: null,
  cancellationReasonText: null, durationMinutesAtBooking: 30, priceAtBooking: 16000, currencyAtBooking: 'CLP',
});

describe('Dashboard', () => {
  let requests: HttpTestingController;

  async function open(role: Membership['role'] = 'Owner', changeRequests: Observable<PendingBookingChange[]> = of([])) {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    requests = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(BookingService), 'pendingCustomerChanges').mockReturnValue(changeRequests);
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
    if (role === 'Professional') {
      requests.expectOne(`${base}/professionals/me`).flush({ id: 'staff', displayName: 'Ana' });
    }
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
    flushBranding(requests);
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
    expect(element.querySelectorAll('.metric')[2].textContent).toContain('0');
    const rows = element.querySelectorAll('.booking');
    expect(rows[0].textContent).toContain('Cliente mañana');
    expect(rows[1].textContent).toContain('Cliente tarde');
    expect(rows[0].textContent?.replace(/\s+/g, ' ')).toContain('Corte · Ana');
    expect(element.querySelector('[aria-labelledby="pending-title"]')?.textContent).toContain('Cliente mañana');
    expect(element.querySelector('[aria-labelledby="pending-changes-title"]')?.textContent).toContain('No hay solicitudes de cambio pendientes');
    expect(element.textContent).not.toContain('Próximamente en tu espacio');
    expect(element.textContent).not.toContain('Confirmadas hoy');
    expect(element.querySelector('nav[aria-label="Espacio de trabajo"] a[aria-current="page"]')?.textContent).toContain('Inicio');
    expect(element.querySelector('a[href="/negocios"]')).toBeTruthy();
  });

  it('distingue cambios pendientes de reservas nuevas y abre el detalle para resolverlos', async () => {
    const current = booking('confirmed', '16', 'Confirmed');
    const change: PendingBookingChange['change'] = {
      id: 'change', requestedByType: 'Customer', status: 'Pending',
      requestedStartAt: `${today}T18:00:00Z`, requestedEndAt: null,
      requestedCustomerName: null, requestedCustomerEmail: null, requestedCustomerPhone: null,
      reason: null, expiresAt: '2030-01-01T00:00:00Z',
    };
    const harness = await open('Owner', of([{ booking: current, change }]));
    managersContext();
    getBookings().flush(page([current]));
    getBookings('Pending').flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelectorAll('.metric')[1].textContent).toContain('0');
    expect(element.querySelectorAll('.metric')[2].textContent).toContain('1');
    expect(element.querySelector('[aria-labelledby="pending-title"]')?.textContent).toContain('No tienes solicitudes pendientes');
    const section = element.querySelector<HTMLElement>('[aria-labelledby="pending-changes-title"]')!;
    expect(section.querySelector('.count')?.getAttribute('aria-label')).toBe('1 solicitud de cambio pendiente');
    expect(section.textContent).toContain('Cliente confirmed');
    expect(section.textContent).toContain('Corte');
    expect(section.textContent).toContain('Horario actual:');
    expect(section.textContent).toContain('Horario solicitado:');
    section.querySelector<HTMLButtonElement>('button')!.click();
    harness.detectChanges();
    requests.expectOne((req) => req.url === `${base}/bookings/confirmed/change-requests`).flush(page([change]));
    harness.detectChanges();
    expect(element.querySelector('[role=dialog]')?.textContent).toContain('Aprobar cambio');
  });

  it('agrupa solicitudes de reserva y cambios bajo Por revisar sin mezclarlos', async () => {
    const pending = booking('nueva', '12', 'Pending');
    const current = booking('cambio', '16', 'Confirmed');
    const change: PendingBookingChange['change'] = {
      id: 'change', requestedByType: 'Customer', status: 'Pending', requestedStartAt: null, requestedEndAt: null,
      requestedCustomerName: 'Otro nombre', requestedCustomerEmail: null, requestedCustomerPhone: null,
      reason: null, expiresAt: '2030-01-01T00:00:00Z',
    };
    const harness = await open('Administrator', of([{ booking: current, change }]));
    managersContext();
    getBookings().flush(page([pending, current]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    const review = element.querySelector<HTMLElement>('[aria-labelledby="review-title"]')!;
    const reservations = review.querySelector<HTMLElement>('[aria-labelledby="pending-title"]')!;
    const changes = review.querySelector<HTMLElement>('[aria-labelledby="pending-changes-title"]')!;
    expect(review.querySelectorAll('.review-group')).toHaveLength(2);
    expect(reservations.textContent).toContain('Cliente nueva');
    expect(reservations.textContent).not.toContain('Cliente cambio');
    expect(changes.textContent).toContain('Cliente cambio');
    expect(changes.textContent).toContain('sin cambio de horario');
    expect(changes.textContent).not.toContain('Cliente nueva');
    expect(element.querySelectorAll('.metric')[1].textContent).toContain('1');
    expect(element.querySelectorAll('.metric')[2].textContent).toContain('1');
  });

  it('muestra errores independientes al cargar cambios sin alterar las métricas', async () => {
    const harness = await open('Owner', throwError(() => new Error('network')));
    managersContext();
    getBookings().flush(page([]));
    getBookings('Pending').flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelectorAll('.metric')[1].textContent).toContain('0');
    expect(element.querySelectorAll('.metric')[2].textContent).toContain('No disponible');
    expect(element.querySelector('[aria-labelledby="pending-changes-title"]')?.textContent)
      .toContain('No pudimos cargar todas las solicitudes de cambio');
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
    expect(element.textContent).toContain('No hay solicitudes de cambio pendientes');
    expect(element.querySelectorAll('.review-group .empty')).toHaveLength(0);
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
    expect(element.querySelector('[aria-labelledby="pending-changes-title"]')).toBeNull();
    expect(element.querySelectorAll('.metric')).toHaveLength(2);
    expect(TestBed.inject(BookingService).pendingCustomerChanges).not.toHaveBeenCalled();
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
    expect(element.querySelector('.booking')?.textContent).toContain('16:30');
    expect(element.querySelector('.booking .status')?.textContent).toContain('Confirmada');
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
    expect(element.querySelector('.booking')?.textContent).toContain('16:30');
    expect(element.querySelector('.booking .next-label')?.textContent).toContain('Próxima reserva');
    vi.setSystemTime(new Date('2026-12-15T03:00:00Z'));
    vi.advanceTimersByTime(60_000);
    const next = getBookings();
    expect(next.request.params.get('localDate')).toBe('2026-12-15');
    next.flush(page([]));
    harness.detectChanges();
    expect(element.querySelectorAll('.metric')[0].textContent).toContain('0');
    expect(element.querySelector('.next-label')).toBeNull();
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

  it('abre el mismo detalle desde la agenda y desde solicitudes pendientes', async () => {
    const harness = await open();
    managersContext();
    const pending = booking('1', '12', 'Pending');
    getBookings().flush(page([pending]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    for (const selector of ['.booking', '.request-detail']) {
      const opener = element.querySelector<HTMLButtonElement>(selector)!;
      opener.focus();
      opener.click();
      harness.detectChanges();
      requests.expectOne((req) => req.url === `${base}/bookings/1/change-requests`).flush(page([]));
      harness.detectChanges();
      const dialog = element.querySelector<HTMLElement>('[role=dialog]')!;
      expect(dialog.textContent).toContain('cliente@example.com');
      expect(dialog.textContent).toContain('123');
      expect(dialog.textContent).toContain('Ana');
      expect(dialog.textContent).toContain('$16.000 CLP');
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      dialog.querySelector<HTMLButtonElement>('[aria-label="Cerrar detalle"]')!.click();
      vi.advanceTimersByTime(160);
      harness.detectChanges();
      vi.useRealTimers();
      expect(document.activeElement).toBe(opener);
    }
  });

  it('actualiza el diálogo y ambas listas tras aprobar, impidiendo envíos duplicados', async () => {
    const harness = await open();
    managersContext();
    const pending = booking('1', '12', 'Pending');
    getBookings().flush(page([pending]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    const opener = element.querySelector<HTMLButtonElement>('.request-detail')!;
    opener.focus();
    opener.click();
    harness.detectChanges();
    requests.expectOne((req) => req.url === `${base}/bookings/1/change-requests`).flush(page([]));
    harness.detectChanges();
    const dialog = element.querySelector<HTMLElement>('[role=dialog]')!;
    const click = (label: string) => [...dialog.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === label)!.click();
    click('Aprobar');
    harness.detectChanges();
    click('Confirmar');
    harness.detectChanges();
    expect(dialog.textContent).toContain('Guardando');
    expect([...dialog.querySelectorAll('button')].every((button) => button.disabled)).toBe(true);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(element.querySelector('[role=dialog]')).toBeTruthy();
    const action = requests.expectOne(`${base}/bookings/1/approve`);
    requests.expectNone(`${base}/bookings/1/approve`);
    action.flush({ ...pending, status: 'Confirmed' });
    harness.detectChanges();
    expect(dialog.querySelector('.status')?.textContent).toContain('Confirmada');
    requests.expectNone(`${base}/bookings/1`);
    getBookings().flush(page([{ ...pending, status: 'Confirmed' }]));
    getBookings('Pending').flush(page([]));
    requests.expectOne((req) => req.url === `${base}/bookings/1/change-requests`).flush(page([]));
    harness.detectChanges();
    expect(dialog.querySelector('.status')?.textContent).toContain('Confirmada');
    expect(dialog.textContent).not.toContain('Aprobar reserva');
    expect(element.querySelector('.booking .status')?.textContent).toContain('Confirmada');
    expect(element.textContent).toContain('No tienes solicitudes pendientes');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    dialog.querySelector<HTMLButtonElement>('[aria-label="Cerrar detalle"]')!.click();
    vi.advanceTimersByTime(160);
    harness.detectChanges();
    vi.useRealTimers();
    expect(document.activeElement).toBe(element.querySelector('[aria-labelledby="pending-title"]'));
  });

  it('actualiza el detalle cuando una solicitud de cambio devuelve solo la solicitud', async () => {
    const harness = await open();
    managersContext();
    const pending = booking('1', '12', 'Pending');
    getBookings().flush(page([]));
    getBookings('Pending').flush(page([pending]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.request-detail')!.click();
    harness.detectChanges();
    const change = { id: 'change', requestedByType: 'Customer', status: 'Pending', requestedStartAt: null,
      requestedEndAt: null, requestedCustomerName: 'Cliente actualizado', requestedCustomerEmail: null,
      requestedCustomerPhone: null, reason: null, expiresAt: '2030-01-01T00:00:00Z' };
    requests.expectOne((req) => req.url === `${base}/bookings/1/change-requests`).flush(page([change]));
    harness.detectChanges();
    const dialog = element.querySelector<HTMLElement>('[role=dialog]')!;
    const click = (label: string) => [...dialog.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === label)!.click();
    click('Aprobar cambio');
    harness.detectChanges();
    click('Sí, aprobar cambio');
    requests.expectOne(`${base}/bookings/1/change-requests/change/approve`).flush({ ...change, status: 'Applied' });
    const updated = { ...pending, customerName: 'Cliente actualizado' };
    getBookings().flush(page([]));
    getBookings('Pending').flush(page([updated]));
    requests.expectOne(`${base}/bookings/1`).flush(updated);
    requests.expectOne((req) => req.url === `${base}/bookings/1/change-requests`).flush(page([{ ...change, status: 'Applied' }]));
    harness.detectChanges();
    expect(dialog.querySelector('h2')?.textContent).toContain('Cliente actualizado');
    expect(element.querySelector('.request-detail')?.textContent).toContain('Cliente actualizado');
    expect(dialog.textContent).toContain('Aplicada');
  });
});
