import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService, Membership, SessionRecoveryError } from '../auth/auth.service';
import { TenantCategory } from './business-categories';

export type BusinessMembership = Membership;

export interface CreateBusinessRequest {
  name: string;
  slug: string;
  category: TenantCategory;
  timeZone: string;
}

export interface CreatedBusiness {
  tenantId: string;
  name: string;
  slug: string;
  category: TenantCategory | null;
  settings: {
    timeZone: string;
  };
}

@Injectable({ providedIn: 'root' })
export class BusinessService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly base = `${environment.apiBaseUrl}/tenants`;

  list(): Observable<BusinessMembership[]> {
    return this.http.get<BusinessMembership[]>(this.base);
  }

  create(request: CreateBusinessRequest): Observable<CreatedBusiness> {
    return this.http.post<CreatedBusiness>(this.base, request);
  }

  configuration(tenantId: string): Observable<CreatedBusiness> {
    return this.http.get<CreatedBusiness>(`${this.base}/${encodeURIComponent(tenantId)}/configuration`);
  }

  timeZone(tenantId: string): Observable<{ timeZone: string }> {
    return this.http.get<{ timeZone: string }>(`${this.base}/${encodeURIComponent(tenantId)}/time-zone`);
  }

  select(tenantId: string): Observable<void> {
    return this.http.post<void>(`${this.base}/${encodeURIComponent(tenantId)}/select`, {}).pipe(
      switchMap(() => this.auth.refreshSession()),
      map((state) => {
        if (state !== 'authenticated') {
          throw new SessionRecoveryError(
            new Error('The active business context could not be restored.'),
          );
        }
      }),
    );
  }
}
