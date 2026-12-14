import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TenantCategory } from './business-categories';

export interface BusinessConfiguration {
  tenantId: string;
  name: string;
  slug: string;
  category: TenantCategory | null;
  createdAt: string;
  updatedAt: string;
  settings: {
    timeZone: string;
    bookingAdvanceLimitDays: number;
    pendingExpirationHours: number;
    cancellationMinimumNoticeHours: number;
    allowCustomerCancellation: boolean;
    allowCustomerRescheduling: boolean;
    updatedAt: string;
  };
  publicProfile: {
    displayName: string;
    description: string | null;
    logoUrl: string | null;
    coverImageUrl: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    address: string | null;
    isPublished: boolean;
    updatedAt: string;
  };
}

export interface UpdateBusinessConfiguration {
  name: string;
  slug: string;
  timeZone: string;
  bookingAdvanceLimitDays: number;
  pendingExpirationHours: number;
  cancellationMinimumNoticeHours: number;
  allowCustomerCancellation: boolean;
  allowCustomerRescheduling: boolean;
  displayName: string;
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  isPublished: boolean;
}

export function configurationRequest(config: BusinessConfiguration): UpdateBusinessConfiguration {
  const { settings, publicProfile } = config;
  return {
    name: config.name, slug: config.slug, timeZone: settings.timeZone,
    bookingAdvanceLimitDays: settings.bookingAdvanceLimitDays,
    pendingExpirationHours: settings.pendingExpirationHours,
    cancellationMinimumNoticeHours: settings.cancellationMinimumNoticeHours,
    allowCustomerCancellation: settings.allowCustomerCancellation,
    allowCustomerRescheduling: settings.allowCustomerRescheduling,
    displayName: publicProfile.displayName, description: publicProfile.description,
    logoUrl: publicProfile.logoUrl, coverImageUrl: publicProfile.coverImageUrl,
    contactEmail: publicProfile.contactEmail, contactPhone: publicProfile.contactPhone,
    address: publicProfile.address, isPublished: publicProfile.isPublished,
  };
}

@Injectable({ providedIn: 'root' })
export class BusinessConfigurationService {
  private readonly http = inject(HttpClient);
  private url(tenantId: string): string {
    return `${environment.apiBaseUrl}/tenants/${encodeURIComponent(tenantId)}/configuration`;
  }

  get(tenantId: string): Observable<BusinessConfiguration> {
    return this.http.get<BusinessConfiguration>(this.url(tenantId));
  }

  update(tenantId: string, request: UpdateBusinessConfiguration): Observable<BusinessConfiguration> {
    return this.http.put<BusinessConfiguration>(this.url(tenantId), request);
  }
}
