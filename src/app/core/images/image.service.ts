import { HttpClient, HttpEvent } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export type ImageTarget = 'logo' | 'banner' | 'professional' | 'me';
export interface ImageResponse { imageUrl: string }

@Injectable({ providedIn: 'root' })
export class ImageService {
  private readonly http = inject(HttpClient);

  private url(tenantId: string, target: ImageTarget, staffId?: string): string {
    const root = `${environment.apiBaseUrl}/tenants/${encodeURIComponent(tenantId)}`;
    if (target === 'logo' || target === 'banner') return `${root}/images/${target}`;
    if (target === 'me') return `${root}/professionals/me/photo`;
    if (!staffId) throw new Error('Professional image requires an identifier.');
    return `${root}/professionals/${encodeURIComponent(staffId)}/photo`;
  }

  upload(tenantId: string, target: ImageTarget, file: Blob, staffId?: string): Observable<HttpEvent<ImageResponse>> {
    const form = new FormData();
    form.append('file', file, file.type === 'image/webp' ? 'image.webp' : 'image.png');
    return this.http.put<ImageResponse>(this.url(tenantId, target, staffId), form, {
      observe: 'events', reportProgress: true,
    });
  }

  delete(tenantId: string, target: ImageTarget, staffId?: string): Observable<void> {
    return this.http.delete<void>(this.url(tenantId, target, staffId));
  }
}
