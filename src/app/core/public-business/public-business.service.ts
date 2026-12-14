import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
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

@Injectable({ providedIn: 'root' })
export class PublicBusinessService {
  private readonly http = inject(HttpClient);

  profile(slug: string): Observable<PublicBusinessProfile> {
    return this.http.get<PublicBusinessProfile>(
      `${environment.apiBaseUrl}/public/tenants/${encodeURIComponent(slug)}`,
    );
  }
}
