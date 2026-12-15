import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { apiErrorInterceptor, credentialsInterceptor, csrfInterceptor } from '../../core/http/api.interceptors';
import { PublicBooking } from './public-booking';

const base = `${environment.apiBaseUrl}/public`;
const options = {
  slug: 'espacio-prueba',
  timeZone: 'America/Santiago',
  bookingAdvanceLimitDays: 3,
  services: [{ id: 'service-1', name: 'Masaje', description: 'Un descanso', durationMinutes: 45, price: 25000, currency: 'CLP' }],
};
const slot = { startAt: '2027-01-02T02:30:00Z', endAt: '2027-01-02T03:15:00Z', professionalIds: ['staff'] };
const nextSlot = { startAt: '2027-01-02T13:00:00Z', endAt: '2027-01-02T13:45:00Z', professionalIds: ['staff'] };

describe('Reserva pública', () => {
  let fixture: ComponentFixture<PublicBooking>;
  let requests: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2027-01-02T02:00:00Z'));
    TestBed.configureTestingModule({
      imports: [PublicBooking],
      providers: [
        provideHttpClient(withNoXsrfProtection(), withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PublicBooking);
    fixture.componentRef.setInput('slug', 'espacio-prueba');
    fixture.componentRef.setInput('businessName', 'Espacio Prueba');
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    requests.verify();
    vi.useRealTimers();
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const flushOptions = (services = options.services) => {
    requests.expectOne(`${base}/tenants/espacio-prueba/booking-options`).flush({ ...options, services });
    fixture.detectChanges();
  };
  const expectAvailability = (date: string) => {
    const request = requests.expectOne((req) => req.url === `${base}/tenants/espacio-prueba/availability`);
    expect(request.request.params.get('serviceId')).toBe('service-1');
    expect(request.request.params.get('fromDate')).toBe(date);
    expect(request.request.params.get('toDate')).toBe(date);
    return request;
  };
  const availability = (date: string, slots = [slot]) =>
    ({ slug: options.slug, serviceId: 'service-1', timeZone: options.timeZone, days: [{ localDate: date, slots }] });
  const chooseService = () => {
    page().querySelector<HTMLButtonElement>('.service')!.click();
    fixture.detectChanges();
  };
  const chooseSlot = () => {
    page().querySelector<HTMLButtonElement>('.slot')!.click();
    fixture.detectChanges();
  };
  const fillForm = () => {
    for (const [id, value] of [['customer-name', ' Ana '], ['customer-email', 'ana@example.com'], ['customer-phone', '']]) {
      const input = page().querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
  };
  const submit = () => {
    page().querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  const goToDetails = () => {
    flushOptions();
    chooseService();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    fixture.detectChanges();
    chooseSlot();
  };

  it('carga servicios y usa la fecha y el límite locales del negocio', () => {
    expect(page().textContent).toContain('Cargando servicios');
    flushOptions();
    expect(page().textContent).toContain('Masaje');
    expect(page().textContent).toContain('45 min');
    expect(page().textContent).toContain('25.000');
    chooseService();
    const date = page().querySelector<HTMLInputElement>('#booking-date')!;
    expect(date.value).toBe('2027-01-01');
    expect(date.min).toBe('2027-01-01');
    expect(date.max).toBe('2027-01-04');
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    fixture.detectChanges();
    expect(page().textContent).toContain('23:30');
    expect(page().textContent).toContain('America/Santiago');
    expect(page().textContent).toContain('hasta 3 días de anticipación');
  });

  it('muestra la lista vacía y permite recuperar errores de opciones', () => {
    requests.expectOne(`${base}/tenants/espacio-prueba/booking-options`)
      .flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(page().textContent).toContain('No pudimos completar la consulta');
    page().querySelector<HTMLButtonElement>('.secondary')!.click();
    flushOptions([]);
    expect(page().textContent).toContain('No hay servicios disponibles');
  });

  it('cambia de fecha sin perder el servicio y descarta consultas obsoletas', () => {
    flushOptions();
    chooseService();
    const previous = expectAvailability('2027-01-01');
    const date = page().querySelector<HTMLInputElement>('#booking-date')!;
    date.value = '2027-01-02';
    date.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(previous.cancelled).toBe(true);
    expectAvailability('2027-01-02').flush(availability('2027-01-02', [nextSlot]));
    fixture.detectChanges();
    expect(page().textContent).toContain('Masaje');
    expect(page().textContent).toContain('10:00');
    date.value = '2027-01-03';
    date.dispatchEvent(new Event('change'));
    expectAvailability('2027-01-03').flush(availability('2027-01-03', []));
    fixture.detectChanges();
    expect(page().textContent).toContain('No hay horarios disponibles');
  });

  it('actualiza los horarios mientras el visitante permanece en la selección', () => {
    flushOptions();
    chooseService();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    fixture.detectChanges();
    expect(page().querySelectorAll('.slot').length).toBe(1);
    vi.advanceTimersByTime(60_000);
    fixture.detectChanges();
    expect(page().querySelectorAll('.slot').length).toBe(0);
    expectAvailability('2027-01-01').flush(availability('2027-01-01', []));
    fixture.detectChanges();
    expect(page().textContent).toContain('No hay horarios disponibles');
  });

  it('permite reintentar una consulta de horarios fallida', () => {
    flushOptions();
    chooseService();
    expectAvailability('2027-01-01').flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(page().textContent).toContain('No pudimos completar la consulta');
    page().querySelector<HTMLButtonElement>('.secondary')!.click();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    fixture.detectChanges();
    expect(page().querySelectorAll('.slot').length).toBe(1);
  });

  it('valida datos, reconsulta el horario y crea una reserva con CSRF sin duplicados', () => {
    goToDetails();
    submit();
    expect(page().textContent).toContain('Introduce tu nombre');
    expect(page().textContent).toContain('Introduce un correo válido');
    requests.expectNone(`${base}/businesses/espacio-prueba/bookings`);
    fillForm();
    submit();
    submit();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    requests.expectOne(`${environment.apiBaseUrl}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    const creation = requests.expectOne(`${base}/businesses/espacio-prueba/bookings`);
    expect(creation.request.headers.get('X-CSRF-TOKEN')).toBe('csrf-token');
    expect(creation.request.withCredentials).toBe(true);
    expect(creation.request.body).toEqual({
      serviceId: 'service-1', startAt: slot.startAt, customerName: 'Ana',
      customerEmail: 'ana@example.com', customerPhone: null, customerNotes: null,
    });
    expect(page().textContent).not.toContain('Solicitud enviada');
    creation.flush({
      booking: { id: 'booking-123', serviceName: 'Masaje', startAt: slot.startAt,
        status: 'Pending', priceAtBooking: 25000, currencyAtBooking: 'CLP' },
      accessToken: 'secret-token', accessTokenExpiresAt: slot.endAt,
    }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();
    expect(page().textContent).toContain('Pendiente de aprobación');
    expect(page().textContent).toContain('Espacio Prueba');
    expect(page().textContent).toContain('booking-123');
    expect(page().textContent).not.toContain('secret-token');
    expect(JSON.stringify(fixture.componentInstance.booking())).not.toContain('secret-token');
  });

  it('recupera un conflicto de horario y ofrece otras horas', () => {
    goToDetails();
    fillForm();
    submit();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    requests.expectOne(`${environment.apiBaseUrl}/auth/csrf`).flush({ requestToken: 'token' });
    requests.expectOne(`${base}/businesses/espacio-prueba/bookings`)
      .flush({ code: 'booking_slot_unavailable' }, { status: 409, statusText: 'Conflict' });
    expectAvailability('2027-01-01').flush(availability('2027-01-01', [nextSlot]));
    fixture.detectChanges();
    expect(page().textContent).toContain('Ese horario ya no está disponible');
    expect(page().textContent).toContain('10:00');
  });

  it('no envía la reserva si el horario desaparece durante la revalidación', () => {
    goToDetails();
    fillForm();
    submit();
    expectAvailability('2027-01-01').flush(availability('2027-01-01', []));
    fixture.detectChanges();
    expect(page().textContent).toContain('Ese horario ya no está disponible');
    requests.expectNone(`${base}/businesses/espacio-prueba/bookings`);
  });

  it('muestra errores de validación devueltos por la API', () => {
    goToDetails();
    fillForm();
    submit();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    requests.expectOne(`${environment.apiBaseUrl}/auth/csrf`).flush({ requestToken: 'token' });
    requests.expectOne(`${base}/businesses/espacio-prueba/bookings`)
      .flush({ errors: { CustomerEmail: ['Correo no válido.'] } }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(page().textContent).toContain('Correo: Correo no válido.');
    expect(page().querySelector<HTMLButtonElement>('.submit')?.disabled).toBe(false);
  });

  it('renueva CSRF solo después de un reintento explícito', () => {
    goToDetails();
    fillForm();
    submit();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    requests.expectOne(`${environment.apiBaseUrl}/auth/csrf`).flush({ requestToken: 'old-token' });
    requests.expectOne(`${base}/businesses/espacio-prueba/bookings`)
      .flush({ code: 'csrf_validation_failed' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(page().textContent).toContain('verificación de seguridad ha caducado');
    requests.expectNone(`${base}/businesses/espacio-prueba/bookings`);
    submit();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    requests.expectOne(`${environment.apiBaseUrl}/auth/csrf`).flush({ requestToken: 'new-token' });
    const retry = requests.expectOne(`${base}/businesses/espacio-prueba/bookings`);
    expect(retry.request.headers.get('X-CSRF-TOKEN')).toBe('new-token');
    retry.flush({ code: 'booking_notification_unavailable' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(page().textContent).toContain('El negocio no puede aceptar reservas');
  });

  it('no reenvía automáticamente cuando el resultado de la creación es incierto', () => {
    goToDetails();
    fillForm();
    submit();
    expectAvailability('2027-01-01').flush(availability('2027-01-01'));
    requests.expectOne(`${environment.apiBaseUrl}/auth/csrf`).flush({ requestToken: 'token' });
    requests.expectOne(`${base}/businesses/espacio-prueba/bookings`).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(page().textContent).toContain('No pudimos confirmar el resultado');
    expect(page().querySelector<HTMLButtonElement>('.submit')?.disabled).toBe(true);
    submit();
    requests.expectNone(`${base}/businesses/espacio-prueba/bookings`);
  });
});
