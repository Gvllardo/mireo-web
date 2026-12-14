import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { allPages } from '../http/all-pages';

export interface ServiceDetails {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  price: number;
  currency: string;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceRequest {
  name: string;
  description: string | null;
  durationMinutes: number;
  price: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
}

@Injectable({ providedIn: 'root' })
export class ServiceCatalogService {
  private readonly http = inject(HttpClient);

  list(tenantId: string): Observable<ServiceDetails[]> {
    return allPages<ServiceDetails>(this.http, this.url(tenantId));
  }

  get(tenantId: string, id: string): Observable<ServiceDetails> {
    return this.http.get<ServiceDetails>(this.url(tenantId, id));
  }

  create(tenantId: string, request: ServiceRequest): Observable<ServiceDetails> {
    return this.http.post<ServiceDetails>(this.url(tenantId), request);
  }

  update(tenantId: string, id: string, request: ServiceRequest): Observable<ServiceDetails> {
    return this.http.put<ServiceDetails>(this.url(tenantId, id), request);
  }

  setActive(tenantId: string, id: string, isActive: boolean): Observable<void> {
    return this.http.patch<void>(`${this.url(tenantId, id)}/status`, { isActive });
  }

  private url(tenantId: string, id?: string): string {
    const base = `${environment.apiBaseUrl}/tenants/${encodeURIComponent(tenantId)}/services`;
    return id === undefined ? base : `${base}/${encodeURIComponent(id)}`;
  }
}
