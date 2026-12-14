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
const booking = {
  id: 'one', staffMemberId: 'staff', serviceName: 'Corte', customerName: 'María',
  customerEmail: 'maria@example.com', customerPhone: null, customerNotes: 'Nota',
  startAt: '2020-01-02T00:30:00Z', endAt: '2020-01-02T01:30:00Z',
  durationMinutesAtBooking: 60, priceAtBooking: 25, currencyAtBooking: 'CLP',
  cancellationReasonText: null, status: 'Confirmed',
};

describe('Agenda', () => {
  let requests: HttpTestingController;

  async function open(role: Membership['role'] = 'Owner') {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    requests = TestBed.inject(HttpTestingController);
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    requests.expectOne(`${api}/auth/me`).flush({
      id: 'user', email: 'user@example.com', emailConfirmed: true, activeTenantId: 'tenant',
      memberships: [{ tenantId: 'tenant', tenantName: 'Negocio', tenantSlug: 'negocio', category: null, role, status: 'Active' }],
    });
    await initialized;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app/tenant/bookings');
    harness.detectChanges();
    return harness;
  }

  function getBookings() {
    return requests.expectOne((req) => req.url === `${base}/bookings`);
  }

  function managerContext(zone = 'America/Santiago') {
    requests.expectOne(`${base}/configuration`).flush({ settings: { timeZone: zone } });
    requests.expectOne((req) => req.url === `${base}/professionals`).flush(page([{ id: 'staff', displayName: 'Ana' }]));
  }

  function setDate(harness: RouterTestingHarness, value = '2020-01-01') {
    const input = harness.routeNativeElement!.querySelector<HTMLInputElement>('input[type=date]')!;
    input.value = value;
    input.dispatchEvent(new Event('change'));
    harness.detectChanges();
  }

  function click(element: HTMLElement, label: string) {
    const button = [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((item) => item.textContent?.trim() === label);
    expect(button, `button ${label}`).toBeTruthy();
    button!.click();
  }

  afterEach(() => requests.verify());

  it('carga todas las páginas y agrupa por fecha local, con filtros y detalle', async () => {
    const harness = await open();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Cargando agenda');
    managerContext();
    getBookings().flush(page([booking], 101));
    getBookings().flush(page([{ ...booking, id: 'two', customerName: 'Pedro', status: 'Pending' }], 101, 2));
    setDate(harness);
    expect(element.querySelectorAll('.booking').length).toBe(2);
    expect(element.querySelector('.day h2')?.textContent).toContain('lunes');
    expect(element.textContent).toContain('María');
    const filter = element.querySelector<HTMLSelectElement>('select')!;
    filter.value = 'Pending';
    filter.dispatchEvent(new Event('change'));
    harness.detectChanges();
    expect(element.querySelectorAll('.booking').length).toBe(1);
    expect(element.querySelector('.booking')?.textContent).toContain('Pedro');
    click(element, 'Día');
    harness.detectChanges();
    expect(element.querySelectorAll('.day').length).toBe(1);
  });

  it('muestra errores, reintenta y permite resolver y cancelar con motivo', async () => {
    const harness = await open('Administrator');
    managerContext();
    getBookings().flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No pudimos cargar las reservas');
    click(element, 'Intentar de nuevo');
    getBookings().flush(page([{ ...booking, status: 'Pending' }]));
    setDate(harness);
    expect(element.querySelector('.booking')?.textContent).toContain('Ana');
    (element.querySelector('.booking') as HTMLButtonElement).click();
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
    harness.detectChanges();
    expect(element.textContent).toContain('maria@example.com');
    expect(element.textContent).toContain('25 CLP');
    click(element, 'Cancelar reserva');
    harness.detectChanges();
    click(element, 'Confirmar');
    harness.detectChanges();
    expect(element.textContent).toContain('Indica el motivo');
    const textarea = element.querySelector('textarea')!;
    textarea.value = 'Imprevisto';
    textarea.dispatchEvent(new Event('input'));
    click(element, 'Confirmar');
    const cancel = requests.expectOne(`${base}/bookings/one/cancel`);
    expect(cancel.request.body).toEqual({ reason: 'Imprevisto' });
    cancel.flush({ ...booking, status: 'Cancelled' });
    getBookings().flush(page([{ ...booking, status: 'Cancelled' }]));
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
    harness.detectChanges();
    expect(notices()).toContain('Los cambios se guardaron');
    expect(element.textContent).toContain('Cancelada');
  });

  it('permite al profesional finalizar sus reservas pero no ejecutar acciones de gestión', async () => {
    const harness = await open('Professional');
    getBookings().flush(page([booking]));
    requests.expectOne(`${base}/professionals/staff/availability/weekly`).flush({ staffMemberId: 'staff', timeZone: 'America/Santiago', blocks: [] });
    setDate(harness);
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('America/Santiago');
    expect(element.querySelector('.booking')?.textContent).toContain('21:30');
    (element.querySelector('.booking') as HTMLButtonElement).click();
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
    harness.detectChanges();
    expect(element.textContent).not.toContain('Cancelar reserva');
    expect(element.textContent).not.toContain('Aprobar');
    click(element, 'Completar');
    harness.detectChanges();
    click(element, 'Confirmar');
    requests.expectOne(`${base}/bookings/one/complete`).flush(null, { status: 409, statusText: 'Conflict' });
    getBookings().flush(page([booking]));
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
    harness.detectChanges();
    expect(notices()).toContain('No pudimos guardar');
    requests.expectNone(`${base}/configuration`);
  });

  it('explica el uso de UTC cuando no hay forma de obtener la zona horaria del profesional', async () => {
    const harness = await open('Professional');
    getBookings().flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('las fechas se muestran en UTC');
    expect(element.textContent).toContain('Tu agenda está despejada');
    requests.expectNone((req) => req.url.includes('/availability/weekly'));
  });

  it('registra la inasistencia de una reserva asignada y refresca el estado', async () => {
    const harness = await open('Professional');
    getBookings().flush(page([booking]));
    requests.expectOne(`${base}/professionals/staff/availability/weekly`)
      .flush({ staffMemberId: 'staff', timeZone: 'America/Santiago', blocks: [] });
    setDate(harness);
    const element = harness.routeNativeElement as HTMLElement;
    (element.querySelector('.booking') as HTMLButtonElement).click();
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
    harness.detectChanges();
    click(element, 'No asistió');
    harness.detectChanges();
    click(element, 'Confirmar');
    requests.expectOne(`${base}/bookings/one/no-show`).flush({ ...booking, status: 'NoShow' });
    getBookings().flush(page([{ ...booking, status: 'NoShow' }]));
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
    harness.detectChanges();
    expect(element.querySelector('aside')?.textContent).toContain('No asistió');
    expect(element.querySelector('aside')?.textContent).not.toContain('Completar');
  });

  it('permite aprobar solicitudes del cliente y no propuestas del negocio', async () => {
    const harness = await open();
    managerContext();
    getBookings().flush(page([booking]));
    setDate(harness);
    const element = harness.routeNativeElement as HTMLElement;
    (element.querySelector('.booking') as HTMLButtonElement).click();
    const change = { id: 'change', requestedByType: 'Customer', status: 'Pending', requestedStartAt: null,
      requestedEndAt: null, requestedCustomerName: 'Nuevo nombre', requestedCustomerEmail: null,
      requestedCustomerPhone: null, reason: null, expiresAt: '2030-01-01T00:00:00Z' };
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([change]));
    harness.detectChanges();
    expect(element.textContent).toContain('Nuevo nombre');
    click(element, 'Aprobar cambio');
    harness.detectChanges();
    click(element, 'Confirmar');
    requests.expectOne(`${base}/bookings/one/change-requests/change/approve`).flush(booking);
    getBookings().flush(page([booking]));
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([{ ...change, status: 'Applied' }]));
    harness.detectChanges();
    expect(notices()).toContain('Los cambios se guardaron');
    expect(element.querySelectorAll('.change button').length).toBe(0);
  });
});
