import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BookingService } from './booking.service';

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
});
