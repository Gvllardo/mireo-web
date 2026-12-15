import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { apiErrorInterceptor, credentialsInterceptor, csrfInterceptor } from '../../core/http/api.interceptors';
import { PublicBooking } from '../../core/public-business/public-business.service';
import { PublicBookingTracking } from './public-booking-tracking';

const api = environment.apiBaseUrl;
const booking: PublicBooking = {
  id: 'booking-123',
  serviceId: 'service-1',
  serviceName: 'Masaje',
  staffMemberId: 'private-staff-id',
  customerName: 'Ana',
  customerEmail: 'ana@example.com',
  customerPhone: null,
  startAt: '2027-01-05T15:00:00Z',
  endAt: '2027-01-05T15:45:00Z',
  durationMinutesAtBooking: 45,
  priceAtBooking: 25000,
  currencyAtBooking: 'CLP',
  customerNotes: null,
  cancellationReasonText: null,
  status: 'Pending',
  customerActions: {
    canCancel: true, cancelUnavailableReason: null,
    canRequestChange: true, changeUnavailableReason: null,
  },
};
const options = {
  slug: 'espacio-prueba',
  timeZone: 'UTC',
  bookingAdvanceLimitDays: 20,
  services: [{ id: 'service-1', name: 'Masaje', description: null, durationMinutes: 45, price: 25000, currency: 'CLP' }],
};
const slot = {
  startAt: '2027-01-03T15:00:00Z',
  endAt: '2027-01-03T15:45:00Z',
  professionalIds: ['private-staff-id'],
};

describe('Seguimiento público de reserva', () => {
  let requests: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-02T12:00:00Z'));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'seguimiento/:bookingId/:slug', component: PublicBookingTracking }]),
        provideHttpClient(withNoXsrfProtection(), withInterceptors([
          credentialsInterceptor, apiErrorInterceptor, csrfInterceptor,
        ])),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    requests.verify();
    vi.useRealTimers();
  });

  const loadValidBooking = async (value = booking, changes: object[] = []) => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/seguimiento/booking-123/espacio-prueba#accessToken=secret-token');
    const access = requests.expectOne(`${api}/public/bookings/booking-123`);
    expect(access.request.headers.get('X-Booking-Access-Token')).toBe('secret-token');
    expect(TestBed.inject(Location).path(true)).not.toContain('secret-token');
    access.flush(value);
    harness.detectChanges();
    requests.expectOne(`${api}/public/tenants/espacio-prueba/booking-options`).flush(options);
    requests.expectOne(`${api}/public/bookings/booking-123/change-requests`).flush(changes);
    harness.detectChanges();
    return harness;
  };

  it('captura el token del fragmento, lo elimina de la dirección y consulta la reserva', async () => {
    const harness = await loadValidBooking();
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.textContent).toContain('Pendiente de aprobación');
    expect(page.textContent).toContain('Masaje');
    expect(page.textContent).toContain('Aún no está confirmada');
    expect(page.textContent).not.toContain('private-staff-id');
  });

  it.each([
    [true, true], [true, false], [false, true], [false, false],
  ])('muestra independientemente cancelación=%s y cambios=%s', async (canCancel, canRequestChange) => {
    const harness = await loadValidBooking({
      ...booking,
      customerActions: {
        canCancel, cancelUnavailableReason: canCancel ? null : 'customer_cancellation_disabled',
        canRequestChange, changeUnavailableReason: canRequestChange ? null : 'customer_rescheduling_disabled',
      },
    });
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.textContent?.includes('Cancelar reserva')).toBe(canCancel);
    expect(page.textContent?.includes('Solicitar otro horario')).toBe(canRequestChange);
    expect(page.textContent?.includes('Estas acciones no están disponibles')).toBe(!canCancel && !canRequestChange);
    expect(page.querySelector('#cancel-reason')).toBeNull();
    expect(page.querySelector('#change-date')).toBeNull();
  });

  it('cierra formularios al actualizar capacidades y mantiene propuestas pendientes', async () => {
    const pending = {
      id: 'proposal', requestedStartAt: slot.startAt, requestedEndAt: slot.endAt,
      requestedCustomerName: null, requestedCustomerEmail: null, requestedCustomerPhone: null,
      requestedByType: 'Business', status: 'Pending', reason: null, expiresAt: slot.startAt,
    };
    const harness = await loadValidBooking();
    const page = harness.routeNativeElement as HTMLElement;
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Cancelar reserva'))!.click();
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Solicitar otro horario'))!.click();
    harness.detectChanges();
    expect(page.querySelector('#cancel-reason')).toBeTruthy();
    expect(page.querySelector('#change-date')).toBeTruthy();
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Actualizar estado'))!.click();
    requests.expectOne(`${api}/public/bookings/booking-123`).flush({
      ...booking, customerActions: {
        canCancel: false, cancelUnavailableReason: 'cancellation_notice_too_short',
        canRequestChange: false, changeUnavailableReason: 'booking_change_pending',
      },
    });
    requests.expectOne(`${api}/public/tenants/espacio-prueba/booking-options`).flush(options);
    requests.expectOne(`${api}/public/bookings/booking-123/change-requests`).flush([pending]);
    harness.detectChanges();
    expect(page.querySelector('#cancel-reason')).toBeNull();
    expect(page.querySelector('#change-date')).toBeNull();
    expect(page.textContent).toContain('Aceptar propuesta');
    expect(page.textContent).toContain('Rechazar propuesta');
  });

  it('reconsulta las acciones después de resolver una propuesta', async () => {
    const pending = {
      id: 'proposal', requestedStartAt: slot.startAt, requestedEndAt: slot.endAt,
      requestedCustomerName: null, requestedCustomerEmail: null, requestedCustomerPhone: null,
      requestedByType: 'Business', status: 'Pending', reason: null, expiresAt: slot.startAt,
    };
    const harness = await loadValidBooking({
      ...booking,
      customerActions: { ...booking.customerActions, canRequestChange: false, changeUnavailableReason: 'booking_change_pending' },
    }, [pending]);
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.textContent).not.toContain('Solicitar otro horario');
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Rechazar propuesta'))!.click();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    requests.expectOne(`${api}/public/bookings/booking-123/change-proposals/proposal/reject`).flush({ ...pending, status: 'Rejected' });
    requests.expectOne(`${api}/public/bookings/booking-123`).flush(booking);
    requests.expectOne(`${api}/public/tenants/espacio-prueba/booking-options`).flush(options);
    requests.expectOne(`${api}/public/bookings/booking-123/change-requests`).flush([{ ...pending, status: 'Rejected' }]);
    harness.detectChanges();
    expect(page.textContent).toContain('La propuesta fue rechazada');
    expect(page.textContent).toContain('Solicitar otro horario');
  });

  it('informa si la API no devuelve las capacidades en vez de asumir permisos', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/seguimiento/booking-123/espacio-prueba#accessToken=secret-token');
    const { customerActions: _actions, ...oldResponse } = booking;
    requests.expectOne(`${api}/public/bookings/booking-123`).flush(oldResponse);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No pudimos consultar las acciones disponibles');
    requests.expectNone(`${api}/public/tenants/espacio-prueba/booking-options`);
  });

  it('muestra acceso no disponible y no consulta la API cuando no hay token', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/seguimiento/booking-123/espacio-prueba');
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Este enlace ya no está disponible');
    requests.expectNone(`${api}/public/bookings/booking-123`);
  });

  it('cancela con token en header y limpia el acceso al recibir el estado terminal', async () => {
    const harness = await loadValidBooking();
    const page = harness.routeNativeElement as HTMLElement;
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Cancelar reserva'))!.click();
    harness.detectChanges();
    const reason = page.querySelector<HTMLTextAreaElement>('#cancel-reason')!;
    reason.value = 'Cambio de planes';
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Sí, cancelar reserva'))!.click();
    harness.detectChanges();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    const cancel = requests.expectOne(`${api}/public/bookings/booking-123/cancel`);
    expect(cancel.request.headers.get('X-Booking-Access-Token')).toBe('secret-token');
    expect(cancel.request.headers.get('X-CSRF-TOKEN')).toBe('csrf-token');
    expect(cancel.request.body).toEqual({ reason: 'Cambio de planes' });
    cancel.flush({ ...booking, status: 'Cancelled' });
    harness.detectChanges();
    expect(page.textContent).toContain('Cancelada');
    expect(page.textContent).toContain('La reserva fue cancelada.');
    expect(page.textContent).not.toContain('Cancelar reserva');
  });

  it.each([
    ['customer_cancellation_disabled', 'Este negocio no permite cancelar'],
    ['cancellation_notice_too_short', 'Ya pasó el plazo mínimo para cancelar'],
  ])('informa el rechazo de cancelación %s devuelto por la API', async (code, message) => {
    const harness = await loadValidBooking();
    const page = harness.routeNativeElement as HTMLElement;
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Cancelar reserva'))!.click();
    harness.detectChanges();
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Sí, cancelar reserva'))!.click();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    requests.expectOne(`${api}/public/bookings/booking-123/cancel`)
      .flush({ code }, { status: 409, statusText: 'Conflict' });
    requests.expectOne(`${api}/public/bookings/booking-123`).flush({
      ...booking,
      customerActions: { ...booking.customerActions, canCancel: false, cancelUnavailableReason: code },
    });
    requests.expectOne(`${api}/public/tenants/espacio-prueba/booking-options`).flush(options);
    requests.expectOne(`${api}/public/bookings/booking-123/change-requests`).flush([]);
    harness.detectChanges();
    expect(page.textContent).toContain(message);
    expect(page.textContent).toContain('Pendiente de aprobación');
    expect(page.textContent).not.toContain('Cancelar reserva');
  });

  it('solicita un horario devuelto por la API sin alterar el servicio ni bloquearlo', async () => {
    const harness = await loadValidBooking();
    const page = harness.routeNativeElement as HTMLElement;
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Solicitar otro horario'))!.click();
    harness.detectChanges();
    const date = page.querySelector<HTMLInputElement>('#change-date')!;
    expect(date.min).toBe('2027-01-02');
    date.value = '2027-01-03';
    date.dispatchEvent(new Event('change'));
    harness.detectChanges();
    const available = requests.expectOne((request) => request.url === `${api}/public/tenants/espacio-prueba/availability`);
    expect(available.request.params.get('serviceId')).toBe('service-1');
    expect(available.request.params.get('fromDate')).toBe('2027-01-03');
    available.flush({
      slug: 'espacio-prueba', serviceId: 'service-1', timeZone: 'UTC',
      days: [{ localDate: '2027-01-03', slots: [slot] }],
    });
    harness.detectChanges();
    page.querySelector<HTMLButtonElement>('.slot')!.click();
    harness.detectChanges();
    page.querySelector<HTMLTextAreaElement>('#change-reason')!.value = 'Me acomoda más tarde';
    page.querySelector<HTMLTextAreaElement>('#change-reason')!.dispatchEvent(new Event('input'));
    page.querySelector<HTMLButtonElement>('.button')!.click();
    harness.detectChanges();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    const change = requests.expectOne(`${api}/public/bookings/booking-123/change-requests`);
    expect(change.request.headers.get('X-Booking-Access-Token')).toBe('secret-token');
    expect(change.request.body).toEqual({ startAt: slot.startAt, reason: 'Me acomoda más tarde' });
    expect(change.request.body).not.toHaveProperty('serviceId');
    change.flush({
      id: 'change-1', bookingId: booking.id, requestedStartAt: slot.startAt,
      requestedEndAt: slot.endAt, requestedCustomerName: null, requestedCustomerEmail: null,
      requestedCustomerPhone: null, requestedByType: 'Customer', status: 'Pending',
      reason: 'Me acomoda más tarde', expiresAt: '2027-01-03T12:00:00Z',
    }, { status: 201, statusText: 'Created' });
    requests.expectOne(`${api}/public/bookings/booking-123`).flush({
      ...booking,
      customerActions: { ...booking.customerActions, canRequestChange: false, changeUnavailableReason: 'booking_change_pending' },
    });
    requests.expectOne(`${api}/public/tenants/espacio-prueba/booking-options`).flush(options);
    requests.expectOne(`${api}/public/bookings/booking-123/change-requests`).flush([{
      id: 'change-1', bookingId: booking.id, requestedStartAt: slot.startAt,
      requestedEndAt: slot.endAt, requestedCustomerName: null, requestedCustomerEmail: null,
      requestedCustomerPhone: null, requestedByType: 'Customer', status: 'Pending',
      reason: 'Me acomoda más tarde', expiresAt: '2027-01-03T12:00:00Z',
    }]);
    harness.detectChanges();
    expect(page.textContent).toContain('El horario actual se mantiene');
    expect(page.textContent).toContain('Pendiente');
    expect(page.textContent).toContain('5 de enero de 2027');
    expect(page.textContent).not.toContain('Solicitar otro horario');
  });

  it('informa cuando el servidor no permite solicitudes de cambio', async () => {
    const harness = await loadValidBooking();
    const page = harness.routeNativeElement as HTMLElement;
    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Solicitar otro horario'))!.click();
    harness.detectChanges();
    const date = page.querySelector<HTMLInputElement>('#change-date')!;
    date.value = '2027-01-03';
    date.dispatchEvent(new Event('change'));
    requests.expectOne((request) => request.url === `${api}/public/tenants/espacio-prueba/availability`).flush({
      slug: 'espacio-prueba', serviceId: 'service-1', timeZone: 'UTC',
      days: [{ localDate: '2027-01-03', slots: [slot] }],
    });
    harness.detectChanges();
    page.querySelector<HTMLButtonElement>('.slot')!.click();
    harness.detectChanges();
    page.querySelector<HTMLButtonElement>('.action-card .button')!.click();
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    requests.expectOne(`${api}/public/bookings/booking-123/change-requests`)
      .flush({ code: 'customer_rescheduling_disabled' }, { status: 409, statusText: 'Conflict' });
    requests.expectOne(`${api}/public/bookings/booking-123`).flush({
      ...booking,
      customerActions: { ...booking.customerActions, canRequestChange: false, changeUnavailableReason: 'customer_rescheduling_disabled' },
    });
    requests.expectOne(`${api}/public/tenants/espacio-prueba/booking-options`).flush(options);
    requests.expectOne(`${api}/public/bookings/booking-123/change-requests`).flush([]);
    harness.detectChanges();
    expect(page.textContent).toContain('Este negocio no permite solicitar cambios de horario');
    expect(page.textContent).toContain('Pendiente de aprobación');
    expect(page.textContent).not.toContain('Solicitar otro horario');
  });

  it('trata tokens inválidos o revocados como acceso no disponible', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/seguimiento/booking-123/espacio-prueba#accessToken=invalid');
    const access = requests.expectOne(`${api}/public/bookings/booking-123`);
    expect(access.request.headers.get('X-Booking-Access-Token')).toBe('invalid');
    access.flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Este enlace ya no está disponible');
  });
});
