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
import { flushBranding } from '../../testing/branding-testing';

const api = environment.apiBaseUrl;
const base = `${api}/tenants/tenant`;
const notices = () => TestBed.inject(NotificationService).notifications().map((item) => item.message).join(' ');
const page = <T>(items: T[], totalCount = items.length, pageNumber = 1) =>
  ({ items, page: pageNumber, pageSize: 100, totalCount });
const booking = {
  id: 'one', staffMemberId: 'staff', serviceName: 'Corte', customerName: 'María',
  customerEmail: 'maria@example.com', customerPhone: null, customerNotes: 'Nota',
  startAt: '2020-01-02T00:30:00Z', endAt: '2020-01-02T01:30:00Z',
  durationMinutesAtBooking: 60, priceAtBooking: 16000.5, currencyAtBooking: 'CLP',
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
    if (role === 'Professional') {
      requests.expectOne(`${base}/professionals/me`).flush({ id: 'staff', displayName: 'Ana' });
    }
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

  afterEach(() => {
    flushBranding(requests);
    requests.verify();
    vi.useRealTimers();
  });

  it('navega por días, vuelve a hoy desde ambas direcciones y conserva los filtros', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'));
    const harness = await open();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector<HTMLButtonElement>('[aria-label="Período anterior"]')!.disabled).toBe(true);
    managerContext('UTC');
    getBookings().flush(page([
      { ...booking, id: 'previous', customerName: 'Anterior', startAt: '2026-12-30T12:00:00Z' },
      { ...booking, id: 'today', customerName: 'Actual', startAt: '2026-12-31T12:00:00Z' },
      { ...booking, id: 'next', customerName: 'Siguiente', startAt: '2027-01-01T12:00:00Z' },
      { ...booking, id: 'other', customerName: 'Otro', status: 'Pending', startAt: '2026-12-30T12:00:00Z' },
    ]));
    harness.detectChanges();
    click(element, 'Día');
    const selects = element.querySelectorAll<HTMLSelectElement>('select');
    selects[0].value = 'Confirmed';
    selects[0].dispatchEvent(new Event('change'));
    selects[1].value = 'staff';
    selects[1].dispatchEvent(new Event('change'));
    harness.detectChanges();
    const todayButton = [...element.querySelectorAll('button')].find((item) => item.textContent?.trim() === 'Hoy')!;
    const move = (label: string) => {
      element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click();
      harness.detectChanges();
    };
    const date = () => element.querySelector<HTMLInputElement>('input[type=date]')!.value;
    expect(todayButton.disabled).toBe(true);
    const period = element.querySelector<HTMLElement>('.period')!;
    expect(period.tagName).toBe('H2');
    expect(element.querySelector('.toolbar')?.nextElementSibling).toBe(period);
    const mainControls = element.querySelector('.navigation-date')!;
    const navigation = element.querySelector('[aria-label="Navegación de fechas"]')!;
    expect(navigation.parentElement).toBe(mainControls);
    expect(navigation.nextElementSibling?.querySelector('input[type=date]')).toBeTruthy();
    expect(mainControls.nextElementSibling?.getAttribute('aria-label')).toBe('Vista de agenda');
    expect(navigation.querySelectorAll('button')).toHaveLength(3);
    expect(period.textContent).toContain('jueves, 31 de diciembre de 2026');
    expect(element.querySelector('.current-day .today-badge')?.textContent).toContain('Hoy');
    move('Período anterior');
    expect(date()).toBe('2026-12-30');
    expect(element.querySelector('.booking')?.textContent).toContain('Anterior');
    expect(element.querySelectorAll('.booking').length).toBe(1);
    expect(element.querySelector('.today-badge')).toBeNull();
    expect(todayButton.disabled).toBe(false);
    todayButton.click();
    harness.detectChanges();
    expect(date()).toBe('2026-12-31');
    move('Período siguiente');
    expect(date()).toBe('2027-01-01');
    expect(element.querySelector('.booking')?.textContent).toContain('Siguiente');
    todayButton.click();
    harness.detectChanges();
    expect(date()).toBe('2026-12-31');
    expect(todayButton.disabled).toBe(true);
    expect(selects[0].value).toBe('Confirmed');
    expect(selects[1].value).toBe('staff');
    requests.expectNone((req) => req.url === `${base}/bookings`);
  });

  it('navega por semanas completas y mantiene la fecha al cambiar de vista', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'));
    const harness = await open();
    managerContext('UTC');
    getBookings().flush(page([
      { ...booking, id: 'previous', customerName: 'Semana anterior', startAt: '2026-12-22T12:00:00Z' },
      { ...booking, id: 'next', customerName: 'Semana siguiente', startAt: '2027-01-05T12:00:00Z' },
      { ...booking, id: 'hidden', customerName: 'Filtrada', status: 'Pending', startAt: '2027-01-05T12:00:00Z' },
    ]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    const selects = element.querySelectorAll<HTMLSelectElement>('select');
    selects[0].value = 'Confirmed';
    selects[0].dispatchEvent(new Event('change'));
    selects[1].value = 'staff';
    selects[1].dispatchEvent(new Event('change'));
    harness.detectChanges();
    const date = () => element.querySelector<HTMLInputElement>('input[type=date]')!.value;
    const period = () => element.querySelector('.period')!.textContent!;
    const todayButton = [...element.querySelectorAll('button')].find((item) => item.textContent?.trim() === 'Hoy')!;
    const move = (label: string) => {
      element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click();
      harness.detectChanges();
    };
    expect(period()).toContain('28 de diciembre de 2026');
    expect(period()).toContain('3 de enero de 2027');
    expect(todayButton.disabled).toBe(true);
    expect(element.querySelectorAll('.day').length).toBe(7);
    expect(element.querySelector('.current-day')?.textContent).toContain('31 de diciembre');
    move('Período anterior');
    expect(date()).toBe('2026-12-24');
    expect(period()).toContain('21–27 de diciembre de 2026');
    expect(element.querySelector('.booking')?.textContent).toContain('Semana anterior');
    todayButton.click();
    harness.detectChanges();
    expect(date()).toBe('2026-12-31');
    move('Período siguiente');
    expect(date()).toBe('2027-01-07');
    expect(period()).toContain('4–10 de enero de 2027');
    expect(element.querySelector('.booking')?.textContent).toContain('Semana siguiente');
    expect(element.querySelectorAll('.booking').length).toBe(1);
    todayButton.click();
    harness.detectChanges();
    expect(date()).toBe('2026-12-31');
    setDate(harness, '2027-01-03');
    expect(todayButton.disabled).toBe(true);
    click(element, 'Día');
    harness.detectChanges();
    expect(date()).toBe('2027-01-03');
    expect(todayButton.disabled).toBe(false);
    expect(period()).toContain('3 de enero de 2027');
    click(element, 'Semana');
    harness.detectChanges();
    expect(todayButton.disabled).toBe(true);
    expect(period()).toContain('28 de diciembre de 2026');
    expect(selects[0].value).toBe('Confirmed');
    expect(selects[1].value).toBe('staff');
    setDate(harness, '2026-12-14');
    expect(period()).toContain('14–20 de diciembre de 2026');
    requests.expectNone((req) => req.url === `${base}/bookings`);
  });

  it('determina hoy y agrupa las reservas según la zona del negocio', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T01:00:00Z'));
    const harness = await open();
    managerContext('America/Santiago');
    getBookings().flush(page([{ ...booking, startAt: '2027-01-01T01:00:00Z', endAt: '2027-01-01T02:00:00Z' }]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    const date = () => element.querySelector<HTMLInputElement>('input[type=date]')!.value;
    expect(date()).toBe('2026-12-31');
    click(element, 'Día');
    harness.detectChanges();
    expect(element.querySelector('.current-day')?.textContent).toContain('31 de diciembre');
    expect(element.querySelector('.booking')?.textContent).toContain('María');
    setDate(harness, '2027-01-01');
    expect(element.querySelector('.booking')).toBeNull();
    click(element, 'Hoy');
    harness.detectChanges();
    expect(date()).toBe('2026-12-31');
  });

  it('no reemplaza una fecha elegida durante un error de zona al reintentar', async () => {
    const harness = await open();
    requests.expectOne(`${base}/configuration`).flush(null, { status: 503, statusText: 'Unavailable' });
    requests.expectOne((req) => req.url === `${base}/professionals`).flush(page([]));
    getBookings().flush(page([]));
    setDate(harness, '2026-12-10');
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Reintentar');
    requests.expectOne(`${base}/configuration`).flush({ settings: { timeZone: 'America/Santiago' } });
    harness.detectChanges();
    expect(element.querySelector<HTMLInputElement>('input[type=date]')!.value).toBe('2026-12-10');
  });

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
    harness.detectChanges();
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
    harness.detectChanges();
    expect(element.textContent).toContain('maria@example.com');
    expect(element.textContent).toContain('$16.000,5 CLP');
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
    requests.expectOne(`${base}/time-zone`).flush({ timeZone: 'America/Santiago' });
    setDate(harness);
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('America/Santiago');
    expect(element.querySelector('.booking')?.textContent).toContain('21:30');
    (element.querySelector('.booking') as HTMLButtonElement).click();
    harness.detectChanges();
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
    expect(element.querySelector('[role=dialog] [role=alert]')?.textContent).toContain('No pudimos guardar');
    expect(element.querySelector<HTMLButtonElement>('[role=dialog] .confirmation .button')?.disabled).toBe(false);
    requests.expectNone(`${base}/configuration`);
  });

  it('obtiene la zona horaria aunque el profesional no tenga reservas', async () => {
    const harness = await open('Professional');
    getBookings().flush(page([]));
    requests.expectOne(`${base}/time-zone`).flush({ timeZone: 'America/Santiago' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('America/Santiago');
    expect(element.textContent).not.toContain('las fechas se muestran en UTC');
    expect(element.textContent).toContain('Tu agenda está despejada');
    requests.expectNone((req) => req.url.includes('/availability/weekly'));
  });

  it('registra la inasistencia de una reserva asignada y refresca el estado', async () => {
    const harness = await open('Professional');
    getBookings().flush(page([booking]));
    requests.expectOne(`${base}/time-zone`).flush({ timeZone: 'America/Santiago' });
    setDate(harness);
    const element = harness.routeNativeElement as HTMLElement;
    (element.querySelector('.booking') as HTMLButtonElement).click();
    harness.detectChanges();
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
    harness.detectChanges();
    const change = { id: 'change', requestedByType: 'Customer', status: 'Pending', requestedStartAt: null,
      requestedEndAt: null, requestedCustomerName: 'Nuevo nombre', requestedCustomerEmail: null,
      requestedCustomerPhone: null, reason: null, expiresAt: '2030-01-01T00:00:00Z' };
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([change]));
    harness.detectChanges();
    expect(element.textContent).toContain('Nuevo nombre');
    click(element, 'Aprobar cambio');
    harness.detectChanges();
    click(element, 'Sí, aprobar cambio');
    requests.expectOne(`${base}/bookings/one/change-requests/change/approve`).flush(booking);
    getBookings().flush(page([booking]));
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([{ ...change, status: 'Applied' }]));
    harness.detectChanges();
    expect(notices()).toContain('Los cambios se guardaron');
    expect(element.querySelectorAll('.change button').length).toBe(0);
  });

  it('confirma el horario solicitado y conserva el diálogo ante errores de aprobación o rechazo', async () => {
    const harness = await open();
    managerContext('UTC');
    getBookings().flush(page([booking]));
    setDate(harness, '2020-01-02');
    const element = harness.routeNativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.booking')!.click();
    harness.detectChanges();
    const change = {
      id: 'change', requestedByType: 'Customer', status: 'Pending',
      requestedStartAt: '2027-01-03T18:16:00Z', requestedEndAt: '2027-01-03T19:16:00Z',
      requestedCustomerName: null, requestedCustomerEmail: null, requestedCustomerPhone: null,
      reason: null, expiresAt: '2030-01-01T00:00:00Z',
    };
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([change]));
    harness.detectChanges();
    click(element, 'Aprobar cambio');
    harness.detectChanges();
    let dialog = element.querySelector<HTMLElement>('[role=alertdialog]')!;
    expect(dialog.textContent).toContain('18:16');
    expect(dialog.textContent).toContain('horario anterior dejará de estar vigente');
    expect(element.querySelector('[inert]')).toBeTruthy();
    const buttons = dialog.querySelectorAll<HTMLButtonElement>('button');
    buttons[0].focus();
    buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    expect(document.activeElement).toBe(buttons[1]);
    buttons[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(buttons[0]);
    requests.expectNone(`${base}/bookings/one/change-requests/change/approve`);
    click(dialog, 'Sí, aprobar cambio');
    harness.detectChanges();
    expect(dialog.querySelector<HTMLButtonElement>('.button')!.disabled).toBe(true);
    expect(dialog.textContent).toContain('Guardando');
    requests.expectOne(`${base}/bookings/one/change-requests/change/approve`)
      .flush(null, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(dialog.textContent).toContain('No pudimos guardar los cambios');
    requests.expectNone(`${base}/bookings/one/change-requests`);
    click(dialog, 'Cancelar');
    harness.detectChanges();
    click(element, 'Rechazar cambio');
    harness.detectChanges();
    dialog = element.querySelector<HTMLElement>('[role=alertdialog]')!;
    expect(dialog.textContent).toContain('conservará su horario actual');
    click(dialog, 'Sí, rechazar cambio');
    requests.expectOne(`${base}/bookings/one/change-requests/change/reject`)
      .flush({ ...change, status: 'Rejected' });
    getBookings().flush(page([booking]));
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`)
      .flush(page([{ ...change, status: 'Rejected' }]));
    harness.detectChanges();
    expect(element.querySelector('[role=alertdialog]')).toBeNull();
    expect(element.querySelector('.status--Rejected')?.textContent).toContain('Rechazada');
  });

  it('presenta vencimientos relativos en la zona del negocio y diferencia estados', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-02T12:00:00Z'));
    const harness = await open();
    managerContext('America/Santiago');
    getBookings().flush(page([booking]));
    setDate(harness);
    const element = harness.routeNativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.booking')!.click();
    harness.detectChanges();
    const change = {
      requestedByType: 'Customer', requestedStartAt: null, requestedEndAt: null,
      requestedCustomerName: null, requestedCustomerEmail: null, requestedCustomerPhone: null, reason: null,
    };
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([
      { ...change, id: 'today', status: 'Pending', expiresAt: '2027-01-02T21:16:00Z' },
      { ...change, id: 'tomorrow', status: 'Pending', expiresAt: '2027-01-03T21:16:00Z' },
      { ...change, id: 'later', status: 'Rejected', expiresAt: '2027-01-05T21:16:00Z' },
      { ...change, id: 'expired', status: 'Expired', expiresAt: '2026-12-30T21:16:00Z' },
      { ...change, id: 'applied', status: 'Applied', expiresAt: '2027-01-03T21:16:00Z' },
    ]));
    harness.detectChanges();
    const changes = element.querySelectorAll('.change');
    expect(changes[0].textContent).toContain('Vence hoy a las 18:16');
    expect(changes[1].textContent).toContain('Vence mañana a las 18:16');
    expect(changes[2].textContent).toContain('5 de enero de 2027');
    expect(changes[0].querySelector('.status--Pending')).toBeTruthy();
    expect(changes[4].querySelector('.status--Applied')).toBeTruthy();
    expect(changes[2].querySelector('.status--Rejected')).toBeTruthy();
    expect(changes[3].querySelector('.status--Expired')).toBeTruthy();
  });

  it('abre un diálogo accesible y cierra con botón, Escape o fondo, restaurando foco y scroll', async () => {
    const harness = await open();
    managerContext();
    getBookings().flush(page([booking]));
    setDate(harness);
    const element = harness.routeNativeElement as HTMLElement;
    const opener = element.querySelector<HTMLButtonElement>('.booking')!;
    const originalOverflow = document.body.style.overflow;

    for (const method of ['button', 'escape', 'backdrop']) {
      opener.focus();
      opener.click();
      harness.detectChanges();
      requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
      harness.detectChanges();
      const dialog = element.querySelector<HTMLElement>('[role=dialog]')!;
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(dialog.getAttribute('aria-labelledby')).toBe('detail-title');
      expect(document.activeElement).toBe(dialog);
      expect(document.body.style.overflow).toBe('hidden');
      const focusable = dialog.querySelectorAll<HTMLButtonElement>('button:not([disabled])');
      focusable[0].focus();
      focusable[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
      expect(document.activeElement).toBe(focusable[focusable.length - 1]);
      focusable[focusable.length - 1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      expect(document.activeElement).toBe(focusable[0]);
      opener.focus();
      expect(document.activeElement).toBe(dialog);
      dialog.click();
      expect(element.querySelector('[role=dialog]')).toBeTruthy();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      if (method === 'button') dialog.querySelector<HTMLButtonElement>('[aria-label="Cerrar detalle"]')!.click();
      else if (method === 'escape') dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      else element.querySelector<HTMLElement>('.backdrop')!.click();
      vi.advanceTimersByTime(160);
      harness.detectChanges();
      vi.useRealTimers();
      expect(element.querySelector('[role=dialog]')).toBeNull();
      expect(document.activeElement).toBe(opener);
      expect(document.body.style.overflow).toBe(originalOverflow);
    }
  });

  it.each([
    ['Pending', 'Pendiente', true],
    ['Confirmed', 'Confirmada', true],
    ['Rejected', 'Rechazada', false],
    ['Cancelled', 'Cancelada', false],
    ['Expired', 'Vencida', false],
    ['Completed', 'Completada', false],
    ['NoShow', 'No asistió', false],
  ])('muestra el estado %s y sus acciones permitidas', async (status, label, actionable) => {
    const harness = await open();
    managerContext();
    getBookings().flush(page([{ ...booking, status }]));
    setDate(harness);
    const element = harness.routeNativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.booking')!.click();
    harness.detectChanges();
    requests.expectOne((req) => req.url === `${base}/bookings/one/change-requests`).flush(page([]));
    harness.detectChanges();
    const dialog = element.querySelector<HTMLElement>('[role=dialog]')!;
    expect(dialog.querySelector('.status')?.textContent).toContain(label);
    expect(!!dialog.querySelector('.actions button')).toBe(actionable);
  });
});
