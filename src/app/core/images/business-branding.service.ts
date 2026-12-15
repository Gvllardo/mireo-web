import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class BusinessBrandingService {
  private readonly http = inject(HttpClient);
  private request?: Subscription;
  private tenant: string | null = null;
  private generation = 0;
  readonly logoUrl = signal<string | null>(null);
  readonly error = signal(false);

  select(tenantId: string | null): void {
    if (this.tenant === tenantId) return;
    this.request?.unsubscribe();
    this.generation++;
    this.tenant = tenantId;
    this.logoUrl.set(null);
    this.error.set(false);
    if (tenantId) this.reload();
  }

  reload(): void {
    if (!this.tenant) return;
    this.request?.unsubscribe();
    const generation = ++this.generation;
    this.error.set(false);
    this.request = this.http.get<{ logoUrl: string | null }>(
      `${environment.apiBaseUrl}/tenants/${encodeURIComponent(this.tenant)}/branding`,
    ).subscribe({
      next: (result) => { if (generation === this.generation) this.logoUrl.set(result.logoUrl); },
      error: () => { if (generation === this.generation) this.error.set(true); },
    });
  }

  update(tenantId: string, url: string | null): void {
    if (this.tenant !== tenantId) return;
    this.request?.unsubscribe();
    this.generation++;
    this.logoUrl.set(url);
    this.error.set(false);
  }
}
