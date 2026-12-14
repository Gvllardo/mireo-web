import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { expand, Observable, reduce, EMPTY } from 'rxjs';
import { environment } from '../../../environments/environment';

export type BookingStatus = 'Pending' | 'Confirmed' | 'Rejected' | 'Cancelled' | 'Expired' | 'Completed' | 'NoShow';

export interface Booking {
  id: string;
  serviceName: string;
  staffMemberId: string;
  customerName: string;
  startAt: string;
  status: BookingStatus;
}

interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface Professional {
  id: string;
  displayName: string;
}

@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  bookings(tenantId: string, status?: BookingStatus): Observable<Booking[]> {
    const url = `${this.base}/tenants/${encodeURIComponent(tenantId)}/bookings`;
    return this.allPages<Booking>(url, status ? { status } : {});
  }

  professionals(tenantId: string): Observable<Professional[]> {
    return this.allPages<Professional>(`${this.base}/tenants/${encodeURIComponent(tenantId)}/professionals`, {});
  }

  resolve(tenantId: string, bookingId: string, action: 'approve' | 'reject'): Observable<Booking> {
    return this.http.post<Booking>(
      `${this.base}/tenants/${encodeURIComponent(tenantId)}/bookings/${encodeURIComponent(bookingId)}/${action}`,
      {},
    );
  }

  private allPages<T>(url: string, filters: Record<string, string>): Observable<T[]> {
    const getPage = (page: number) => this.http.get<Page<T>>(url, {
      params: { ...filters, page, pageSize: 100 },
    });
    return getPage(1).pipe(
      expand((result) =>
        result.items.length > 0 && result.page * result.pageSize < result.totalCount
          ? getPage(result.page + 1)
          : EMPTY,
      ),
      reduce((items, result) => [...items, ...result.items], [] as T[]),
    );
  }
}
