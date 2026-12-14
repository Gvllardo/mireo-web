import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, finalize, Observable, of, shareReplay, switchMap, tap } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class CsrfService {
  private readonly http = inject(HttpClient);
  private token: string | null = null;
  private pending: Observable<string> | null = null;
  private generation = 0;

  getToken(): Observable<string> {
    if (this.token !== null) return of(this.token);
    if (this.pending) return this.pending;

    const generation = this.generation;
    const pending = defer(() =>
      this.http.get<{ requestToken: string }>(`${environment.apiBaseUrl}/auth/csrf`, {
        withCredentials: true,
      }),
    ).pipe(
      tap(({ requestToken }) => {
        if (!requestToken) throw new Error('La API no devolvió un token CSRF.');
        if (generation === this.generation) this.token = requestToken;
      }),
      // An obsolete request must never be used for a mutation after an identity change.
      switchMap(({ requestToken }) =>
        generation === this.generation ? of(requestToken) : this.getToken(),
      ),
      finalize(() => {
        if (this.pending === pending) this.pending = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.pending = pending;
    return pending;
  }

  invalidate(): void {
    this.generation++;
    this.token = null;
    this.pending = null;
  }
}
