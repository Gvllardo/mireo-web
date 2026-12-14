import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { expand, Observable, reduce, EMPTY, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';

export type BookingStatus = 'Pending' | 'Confirmed' | 'Rejected' | 'Cancelled' | 'Expired' | 'Completed' | 'NoShow';

export interface Booking {
  id: string;
  serviceName: string;
  staffMemberId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  startAt: string;
  endAt: string;
  durationMinutesAtBooking: number;
  priceAtBooking: number;
  currencyAtBooking: string;
  customerNotes: string | null;
  cancellationReasonText: string | null;
  status: BookingStatus;
}

export interface BookingChangeRequest {
  id: string;
  requestedStartAt: string | null;
  requestedEndAt: string | null;
  requestedCustomerName: string | null;
  requestedCustomerEmail: string | null;
  requestedCustomerPhone: string | null;
  requestedByType: 'Customer' | 'Business' | 'System';
  status: 'Pending' | 'Accepted' | 'Applied' | 'Rejected' | 'Expired' | 'Failed';
  reason: string | null;
  expiresAt: string;
}

export type BookingAction = 'approve' | 'reject' | 'cancel' | 'complete' | 'no-show';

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

  professionalTimeZone(tenantId: string, staffMemberId: string): Observable<{ timeZone: string }> {
    return this.http.get<{ timeZone: string }>(
      `${this.base}/tenants/${encodeURIComponent(tenantId)}/professionals/${encodeURIComponent(staffMemberId)}/availability/weekly`,
    );
  }

  resolve(tenantId: string, bookingId: string, action: 'approve' | 'reject'): Observable<Booking> {
    return this.act(tenantId, bookingId, action);
  }

  act(tenantId: string, bookingId: string, action: BookingAction, reason?: string): Observable<Booking> {
    return this.http.post<Booking>(`${this.bookingUrl(tenantId, bookingId)}/${action}`,
      reason ? { reason } : {});
  }

  changes(tenantId: string, bookingId: string): Observable<BookingChangeRequest[]> {
    return this.allPages<BookingChangeRequest>(`${this.bookingUrl(tenantId, bookingId)}/change-requests`, {});
  }

  resolveChange(tenantId: string, bookingId: string, changeId: string, action: 'approve' | 'reject'):
    Observable<Booking | BookingChangeRequest> {
    return this.http.post<Booking | BookingChangeRequest>(
      `${this.bookingUrl(tenantId, bookingId)}/change-requests/${encodeURIComponent(changeId)}/${action}`, {},
    );
  }

  private bookingUrl(tenantId: string, bookingId: string): string {
    return `${this.base}/tenants/${encodeURIComponent(tenantId)}/bookings/${encodeURIComponent(bookingId)}`;
  }

  private allPages<T>(url: string, filters: Record<string, string>): Observable<T[]> {
    const getPage = (page: number) => this.http.get<Page<T>>(url, {
      params: { ...filters, page, pageSize: 100 },
    });
    return getPage(1).pipe(
      expand((result) =>
        result.page * result.pageSize < result.totalCount
          ? result.items.length > 0 && result.pageSize > 0
            ? getPage(result.page + 1)
            : throwError(() => new Error('La API devolvió una página incompleta.'))
          : EMPTY,
      ),
      reduce((items, result) => [...items, ...result.items], [] as T[]),
    );
  }
}
