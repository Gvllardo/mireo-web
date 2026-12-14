import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Booking, BookingService } from './booking.service';

describe('BookingService', () => {
  it('recupera todas las páginas y conserva el filtro de estado', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const requests = TestBed.inject(HttpTestingController);
    const result = firstValueFrom(TestBed.inject(BookingService).bookings('tenant', 'Pending'));
    const first = requests.expectOne((req) => req.url === `${environment.apiBaseUrl}/tenants/tenant/bookings`);
    expect(first.request.params.get('status')).toBe('Pending');
    expect(first.request.params.get('pageSize')).toBe('100');
    first.flush({ items: [{ id: 'one' }], page: 1, pageSize: 100, totalCount: 101 });
    const second = requests.expectOne((req) => req.url === first.request.url);
    expect(second.request.params.get('page')).toBe('2');
    expect(second.request.params.get('status')).toBe('Pending');
    second.flush({ items: [{ id: 'two' }], page: 2, pageSize: 100, totalCount: 101 });
    expect((await result).map((item) => item.id)).toEqual(['one', 'two']);
    requests.verify();
  });

  it('notifica una página vacía inesperada en lugar de devolver resultados parciales', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const requests = TestBed.inject(HttpTestingController);
    const result = firstValueFrom(TestBed.inject(BookingService).bookings('tenant'));
    requests.expectOne((req) => req.url.endsWith('/tenants/tenant/bookings'))
      .flush({ items: [], page: 1, pageSize: 100, totalCount: 101 });
    await expect(result).rejects.toThrow('página incompleta');
    requests.verify();
  });

  it('recupera cambios de reservas pendientes y confirmadas, filtrando solicitudes del cliente', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const requests = TestBed.inject(HttpTestingController);
    const url = `${environment.apiBaseUrl}/tenants/tenant/bookings`;
    const pending: Booking = {
      id: 'pending', serviceId: 'service', serviceName: 'Corte', staffMemberId: 'staff',
      customerName: 'Cliente', customerEmail: 'cliente@example.com', customerPhone: null,
      startAt: '2030-01-01T10:00:00Z', endAt: '2030-01-01T10:30:00Z', status: 'Pending',
      durationMinutesAtBooking: 30, priceAtBooking: 10000, currencyAtBooking: 'CLP',
      customerNotes: null, cancellationReasonText: null,
    };
    const confirmed = { id: 'confirmed', status: 'Confirmed' };
    const result = firstValueFrom(TestBed.inject(BookingService).pendingCustomerChanges('tenant', [pending]));
    const bookingsRequest = requests.expectOne((request) => request.url === url);
    expect(bookingsRequest.request.params.get('status')).toBe('Confirmed');
    bookingsRequest.flush({ items: [confirmed], page: 1, pageSize: 100, totalCount: 1 });
    requests.expectOne((request) => request.url === `${url}/pending/change-requests`).flush({
      items: [
        { id: 'customer', status: 'Pending', requestedByType: 'Customer', expiresAt: '2030-01-01T00:00:00Z' },
        { id: 'business', status: 'Pending', requestedByType: 'Business' },
      ], page: 1, pageSize: 100, totalCount: 2,
    });
    requests.expectOne((request) => request.url === `${url}/confirmed/change-requests`).flush({
      items: [{ id: 'applied', status: 'Applied', requestedByType: 'Customer' }],
      page: 1, pageSize: 100, totalCount: 1,
    });
    expect((await result).map((entry) => entry.change.id)).toEqual(['customer']);
    requests.verify();
  });
});
