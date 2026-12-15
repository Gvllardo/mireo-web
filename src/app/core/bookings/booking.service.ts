import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { from, map, mergeMap, Observable, switchMap, toArray } from 'rxjs';
import { environment } from '../../../environments/environment';
import { allPages } from '../http/all-pages';

export type BookingStatus = 'Pending' | 'Confirmed' | 'Rejected' | 'Cancelled' | 'Expired' | 'Completed' | 'NoShow';

export interface Booking {
  id: string;
  serviceId: string;
  serviceName: string;
  staffMemberId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  startAt: string;
  endAt: string;
  status: BookingStatus;
  durationMinutesAtBooking: number;
  priceAtBooking: number;
  currencyAtBooking: string;
  customerNotes: string | null;
  cancellationReasonText: string | null;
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

export interface PendingBookingChange {
  booking: Booking;
  change: BookingChangeRequest;
}

export type BookingAction = 'approve' | 'reject' | 'cancel' | 'complete' | 'no-show';

export interface Professional {
  id: string;
  displayName: string;
  photoUrl?: string | null;
}

@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  bookings(tenantId: string, status?: BookingStatus, localDate?: string): Observable<Booking[]> {
    const url = `${this.base}/tenants/${encodeURIComponent(tenantId)}/bookings`;
    return allPages<Booking>(this.http, url, {
      ...(status ? { status } : {}),
      ...(localDate ? { localDate } : {}),
    });
  }

  booking(tenantId: string, bookingId: string): Observable<Booking> {
    return this.http.get<Booking>(this.bookingUrl(tenantId, bookingId));
  }

  professionals(tenantId: string): Observable<Professional[]> {
    return allPages<Professional>(this.http, `${this.base}/tenants/${encodeURIComponent(tenantId)}/professionals`);
  }

  ownProfessional(tenantId: string): Observable<Professional> {
    return this.http.get<Professional>(`${this.base}/tenants/${encodeURIComponent(tenantId)}/professionals/me`);
  }

  resolve(tenantId: string, bookingId: string, action: 'approve' | 'reject'): Observable<Booking> {
    return this.act(tenantId, bookingId, action);
  }

  act(tenantId: string, bookingId: string, action: BookingAction, reason?: string): Observable<Booking> {
    return this.http.post<Booking>(`${this.bookingUrl(tenantId, bookingId)}/${action}`,
      reason ? { reason } : {});
  }

  changes(tenantId: string, bookingId: string): Observable<BookingChangeRequest[]> {
    return allPages<BookingChangeRequest>(this.http, `${this.bookingUrl(tenantId, bookingId)}/change-requests`);
  }

  pendingCustomerChanges(tenantId: string, pendingBookings: Booking[]): Observable<PendingBookingChange[]> {
    return this.bookings(tenantId, 'Confirmed').pipe(
      switchMap((confirmed) => from([...new Map(
        [...pendingBookings, ...confirmed].map((booking) => [booking.id, booking]),
      ).values()]).pipe(
        mergeMap((booking) => this.changes(tenantId, booking.id).pipe(
          map((changes) => changes
            .filter((change) => change.status === 'Pending' && change.requestedByType === 'Customer')
            .map((change) => ({ booking, change }))),
        ), 5),
        toArray(),
        map((results) => results.flat().sort((a, b) =>
          Date.parse(a.change.expiresAt) - Date.parse(b.change.expiresAt))),
      )),
    );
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

}
