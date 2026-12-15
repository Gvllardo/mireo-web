import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Membership } from '../auth/auth.service';
import { allPages } from '../http/all-pages';

export interface BusinessMembership {
  id: string;
  userId: string;
  email: string;
  role: Membership['role'];
  status: Membership['status'];
  staffMemberId: string | null;
}

export interface Professional {
  id: string;
  membershipId: string;
  displayName: string;
  description: string | null;
  isActive: boolean;
  membershipStatus: 'Active' | 'Inactive';
  createdAt: string;
  updatedAt: string;
  photoUrl?: string | null;
}

export interface ProfessionalServiceAssociation {
  staffServiceId: string;
  serviceId: string;
  serviceName: string;
  durationMinutes: number;
  price: number;
  currency: string;
  serviceIsActive: boolean;
  associationIsActive: boolean;
}

export interface Invitation {
  id: string;
  tenantId: string;
  email: string;
  role: 'Professional';
  status: 'Pending' | 'Accepted' | 'Expired' | 'Revoked';
  expiresAt: string;
  createdAt: string;
}

export type Day = 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
export interface WeeklyBlock { dayOfWeek: Day; startTime: string; endTime: string }
export interface WeeklyAvailability { staffMemberId: string; timeZone: string; blocks: (WeeklyBlock & { id: string })[] }
export type ExceptionType = 'Block' | 'AdditionalAvailability';
export interface ExceptionRequest { type: ExceptionType; startAt: string; endAt: string; reason: string | null }
export interface AvailabilityException extends ExceptionRequest { id: string; staffMemberId: string; createdAt: string }
export interface ExceptionResult {
  exception: AvailabilityException;
  potentiallyAffectedBookingCount: number;
  potentiallyAffectedBookings: { bookingId: string; startAt: string; endAt: string }[];
}
export interface TimeBlock { startTime: string; endTime: string }
export interface AvailabilityDayOverride {
  id: string;
  staffMemberId: string;
  localDate: string;
  timeZone: string;
  blocks: (TimeBlock & { id: string })[];
  timeWarnings: string[];
  createdAt: string;
}
export interface OverrideResult {
  override: AvailabilityDayOverride;
  created: boolean;
  potentiallyAffectedBookingCount: number;
  potentiallyAffectedBookings: { bookingId: string; startAt: string; endAt: string }[];
}

@Injectable({ providedIn: 'root' })
export class ProfessionalService {
  private readonly http = inject(HttpClient);
  private tenant(tenantId: string): string {
    return `${environment.apiBaseUrl}/tenants/${encodeURIComponent(tenantId)}`;
  }
  private professionals(tenantId: string): string { return `${this.tenant(tenantId)}/professionals`; }
  private person(tenantId: string, id: string): string {
    return `${this.professionals(tenantId)}/${encodeURIComponent(id)}`;
  }
  private availability(tenantId: string, id: string): string {
    return `${this.person(tenantId, id)}/availability`;
  }
  list(tenantId: string): Observable<Professional[]> {
    return allPages(this.http, this.professionals(tenantId));
  }
  memberships(tenantId: string): Observable<BusinessMembership[]> {
    return this.http.get<BusinessMembership[]>(`${this.tenant(tenantId)}/memberships`);
  }
  updateMembershipRole(
    tenantId: string, membershipId: string, role: 'Administrator' | 'Professional', displayName?: string,
  ): Observable<BusinessMembership> {
    return this.http.patch<BusinessMembership>(
      `${this.tenant(tenantId)}/memberships/${encodeURIComponent(membershipId)}/role`, { role, displayName },
    );
  }
  deactivateMembership(tenantId: string, membershipId: string): Observable<void> {
    return this.http.delete<void>(`${this.tenant(tenantId)}/memberships/${encodeURIComponent(membershipId)}`);
  }
  reactivateMembership(tenantId: string, membershipId: string): Observable<void> {
    return this.http.post<void>(`${this.tenant(tenantId)}/memberships/${encodeURIComponent(membershipId)}/reactivate`, {});
  }
  transferOwnership(tenantId: string, membershipId: string): Observable<void> {
    return this.http.post<void>(`${this.tenant(tenantId)}/ownership/transfer`, { newOwnerMembershipId: membershipId });
  }
  get(tenantId: string, id: string): Observable<Professional> {
    return this.http.get<Professional>(this.person(tenantId, id));
  }
  me(tenantId: string): Observable<Professional> {
    return this.http.get<Professional>(`${this.professionals(tenantId)}/me`);
  }
  services(tenantId: string, id: string): Observable<ProfessionalServiceAssociation[]> {
    return this.http.get<ProfessionalServiceAssociation[]>(`${this.person(tenantId, id)}/services`);
  }
  setService(tenantId: string, id: string, serviceId: string, associate: boolean): Observable<void> {
    const url = `${this.person(tenantId, id)}/services/${encodeURIComponent(serviceId)}`;
    return associate ? this.http.put<void>(url, {}) : this.http.delete<void>(url);
  }
  invitations(tenantId: string): Observable<Invitation[]> {
    return this.http.get<Invitation[]>(`${this.tenant(tenantId)}/invitations`);
  }
  invite(tenantId: string, email: string): Observable<Invitation> {
    return this.http.post<Invitation>(`${this.tenant(tenantId)}/invitations`, { email, role: 'Professional' });
  }
  resendInvitation(tenantId: string, invitationId: string): Observable<Invitation> {
    return this.http.post<Invitation>(
      `${this.tenant(tenantId)}/invitations/${encodeURIComponent(invitationId)}/resend`, {},
    );
  }
  weekly(tenantId: string, id: string): Observable<WeeklyAvailability> {
    return this.http.get<WeeklyAvailability>(`${this.availability(tenantId, id)}/weekly`);
  }
  saveWeekly(tenantId: string, id: string, blocks: WeeklyBlock[]): Observable<WeeklyAvailability> {
    return this.http.put<WeeklyAvailability>(`${this.availability(tenantId, id)}/weekly`, { blocks });
  }
  overrides(tenantId: string, id: string, date: string): Observable<AvailabilityDayOverride[]> {
    return allPages(this.http, `${this.availability(tenantId, id)}/overrides`, { fromDate: date, toDate: date });
  }
  saveOverride(tenantId: string, id: string, localDate: string, blocks: TimeBlock[]): Observable<OverrideResult> {
    return this.http.put<OverrideResult>(`${this.availability(tenantId, id)}/overrides`, { localDate, blocks });
  }
  deleteOverride(tenantId: string, id: string, overrideId: string): Observable<void> {
    return this.http.delete<void>(`${this.availability(tenantId, id)}/overrides/${encodeURIComponent(overrideId)}`);
  }
  exceptions(tenantId: string, id: string, fromAt: string, toAt: string): Observable<AvailabilityException[]> {
    return allPages(this.http, `${this.availability(tenantId, id)}/exceptions`, { fromAt, toAt });
  }
  saveException(tenantId: string, id: string, request: ExceptionRequest, exceptionId?: string): Observable<ExceptionResult> {
    const url = `${this.availability(tenantId, id)}/exceptions`;
    return exceptionId
      ? this.http.put<ExceptionResult>(`${url}/${encodeURIComponent(exceptionId)}`, request)
      : this.http.post<ExceptionResult>(url, request);
  }
  deleteException(tenantId: string, id: string, exceptionId: string): Observable<void> {
    return this.http.delete<void>(`${this.availability(tenantId, id)}/exceptions/${encodeURIComponent(exceptionId)}`);
  }
}
