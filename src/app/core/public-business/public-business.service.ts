import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { Booking } from '../bookings/booking.service';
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
}

interface CreatedPublicBooking {
  booking: Booking;
  accessToken: string;
  accessTokenExpiresAt: string;
}

@Injectable({ providedIn: 'root' })
export class PublicBusinessService {
  private readonly http = inject(HttpClient);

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
    ).pipe(map(({ booking }) => booking));
  }
}
