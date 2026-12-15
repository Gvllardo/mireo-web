import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { map, Observable, tap } from 'rxjs';
import { Booking, BookingChangeRequest } from '../bookings/booking.service';
import { environment } from '../../../environments/environment';

export interface PublicBusinessProfile {
  slug: string;
  displayName: string;
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  professionals?: { id: string; displayName: string; photoUrl: string | null }[] | null;
}

export interface PublicService {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  price: number;
  currency: string;
}

export interface PublicBookingOptions {
  slug: string;
  timeZone: string;
  bookingAdvanceLimitDays: number;
  services: PublicService[];
}

export interface CustomerBookingActions {
  canCancel: boolean;
  cancelUnavailableReason: string | null;
  canRequestChange: boolean;
  changeUnavailableReason: string | null;
}

export interface PublicBooking extends Booking {
  customerActions: CustomerBookingActions;
}

export interface PublicSlot {
  startAt: string;
  endAt: string;
  professionalIds: string[];
}

export interface PublicAvailability {
  slug: string;
  serviceId: string;
  timeZone: string;
  days: { localDate: string; slots: PublicSlot[] }[];
}

export interface CreatePublicBooking {
  serviceId: string;
  startAt: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  customerNotes: string | null;
}

interface CreatedPublicBooking {
  booking: Booking;
  accessToken: string;
  accessTokenExpiresAt: string;
}

export interface CreatePublicChange {
  startAt: string;
  reason: string | null;
}

@Injectable({ providedIn: 'root' })
export class PublicBusinessService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly accessTokens = new Map<string, string>();

  profile(slug: string): Observable<PublicBusinessProfile> {
    return this.http.get<PublicBusinessProfile>(
      `${environment.apiBaseUrl}/public/tenants/${encodeURIComponent(slug)}`,
    );
  }

  bookingOptions(slug: string): Observable<PublicBookingOptions> {
    return this.http.get<PublicBookingOptions>(
      `${environment.apiBaseUrl}/public/tenants/${encodeURIComponent(slug)}/booking-options`,
    );
  }

  availability(slug: string, serviceId: string, date: string): Observable<PublicAvailability> {
    return this.http.get<PublicAvailability>(
      `${environment.apiBaseUrl}/public/tenants/${encodeURIComponent(slug)}/availability`,
      { params: { serviceId, fromDate: date, toDate: date } },
    );
  }

  createBooking(slug: string, request: CreatePublicBooking): Observable<Booking> {
    return this.http.post<CreatedPublicBooking>(
      `${environment.apiBaseUrl}/public/businesses/${encodeURIComponent(slug)}/bookings`,
      request,
    ).pipe(
      tap(({ booking, accessToken }) => this.accessTokens.set(booking.id, accessToken)),
      map(({ booking }) => booking),
    );
  }

  captureAccessToken(bookingId: string, fragment: string | null): void {
    if (!fragment) return;
    const params = new URLSearchParams(fragment);
    const tokens = params.getAll('accessToken');
    const token = tokens.length === 1 ? tokens[0] : null;
    if (token && token.length <= 512) this.accessTokens.set(bookingId, token);
  }

  hasAccessToken(bookingId: string): boolean {
    return this.accessTokens.has(bookingId);
  }

  openTracking(bookingId: string, slug: string): Promise<boolean> {
    if (!this.accessTokens.has(bookingId)) return Promise.resolve(false);
    return this.router.navigateByUrl(
      `/seguimiento/${encodeURIComponent(bookingId)}/${encodeURIComponent(slug)}`,
    );
  }

  async copyTrackingLink(bookingId: string, slug: string): Promise<void> {
    const token = this.accessTokens.get(bookingId);
    const clipboard = this.document.defaultView?.navigator.clipboard;
    if (!token || !clipboard) throw new Error('Secure booking link cannot be copied.');
    const fragment = new URLSearchParams({ accessToken: token }).toString();
    const url = new URL(
      this.router.serializeUrl(this.router.createUrlTree([
        '/seguimiento', bookingId, slug,
      ], { fragment })),
      this.document.baseURI,
    );
    await clipboard.writeText(url.toString());
  }

  booking(bookingId: string): Observable<PublicBooking> {
    return this.withAccessToken<PublicBooking>(
      `${environment.apiBaseUrl}/public/bookings/${encodeURIComponent(bookingId)}`,
      bookingId,
    );
  }

  changeRequests(bookingId: string): Observable<BookingChangeRequest[]> {
    return this.withAccessToken<BookingChangeRequest[]>(
      `${environment.apiBaseUrl}/public/bookings/${encodeURIComponent(bookingId)}/change-requests`,
      bookingId,
    );
  }

  cancelBooking(bookingId: string, reason: string): Observable<Booking> {
    return this.withAccessToken<Booking>(
      `${environment.apiBaseUrl}/public/bookings/${encodeURIComponent(bookingId)}/cancel`,
      bookingId,
      'POST',
      { reason: reason.trim() || null },
    );
  }

  requestChange(bookingId: string, request: CreatePublicChange): Observable<BookingChangeRequest> {
    return this.withAccessToken<BookingChangeRequest>(
      `${environment.apiBaseUrl}/public/bookings/${encodeURIComponent(bookingId)}/change-requests`,
      bookingId,
      'POST',
      request,
    );
  }

  resolveBusinessProposal(
    bookingId: string,
    changeId: string,
    action: 'accept' | 'reject',
  ): Observable<Booking | BookingChangeRequest> {
    return this.withAccessToken<Booking | BookingChangeRequest>(
      `${environment.apiBaseUrl}/public/bookings/${encodeURIComponent(bookingId)}/change-proposals/${encodeURIComponent(changeId)}/${action}`,
      bookingId,
      'POST',
      {},
    );
  }

  clearAccessToken(bookingId: string): void {
    this.accessTokens.delete(bookingId);
  }

  private withAccessToken<T>(
    url: string,
    bookingId: string,
    method = 'GET',
    body?: unknown,
  ): Observable<T> {
    const accessToken = this.accessTokens.get(bookingId);
    if (!accessToken) throw new Error('Booking access is unavailable.');
    const headers = new HttpHeaders({ 'X-Booking-Access-Token': accessToken });
    return method === 'GET'
      ? this.http.get<T>(url, { headers })
      : this.http.post<T>(url, body, { headers });
  }
}
