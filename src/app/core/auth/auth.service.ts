import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import {
  catchError,
  defer,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  tap,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiError } from '../http/api-error';
import { CsrfService } from '../http/csrf.service';
import { TenantCategory } from '../businesses/business-categories';

export interface Membership {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  category: TenantCategory | null;
  role: 'Owner' | 'Administrator' | 'Professional';
  status: 'Active' | 'Inactive';
}

export interface CurrentUser {
  id: string;
  email: string;
  emailConfirmed: boolean;
  activeTenantId: string | null;
  memberships: Membership[];
}

export type SessionState = 'loading' | 'authenticated' | 'anonymous' | 'unavailable';

export class SessionRecoveryError extends Error {
  constructor(cause: unknown) {
    super('No se pudo recuperar la sesión después de iniciar sesión.', { cause });
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly csrf = inject(CsrfService);
  private readonly base = `${environment.apiBaseUrl}/auth`;
  private readonly stateValue = signal<SessionState>('loading');
  private readonly userValue = signal<CurrentUser | null>(null);
  private pending: Observable<SessionState> | null = null;
  private generation = 0;
  readonly state = this.stateValue.asReadonly();
  readonly user = this.userValue.asReadonly();
  readonly activeTenantId = computed(() => this.userValue()?.activeTenantId ?? null);
  readonly memberships = computed(() => this.userValue()?.memberships ?? []);

  initialize(): Observable<SessionState> {
    return this.state() === 'loading' ? this.syncSession() : of(this.state());
  }

  syncSession(): Observable<SessionState> {
    if (this.pending) return this.pending;
    const generation = this.generation;
    const pending = defer(() => this.http.get<CurrentUser>(`${this.base}/me`)).pipe(
      map((user): SessionState => {
        if (generation !== this.generation) return this.state();
        this.userValue.set(user);
        this.stateValue.set('authenticated');
        return 'authenticated';
      }),
      catchError((error: unknown) => {
        if (generation !== this.generation) return of(this.state());
        const state: SessionState =
          error instanceof ApiError && error.kind === 'unauthorized' ? 'anonymous' : 'unavailable';
        this.userValue.set(null);
        this.stateValue.set(state);
        return of(state);
      }),
      finalize(() => {
        if (this.pending === pending) this.pending = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.pending = pending;
    return pending;
  }

  refreshSession(): Observable<SessionState> {
    this.generation++;
    this.pending = null;
    return this.syncSession();
  }

  login(email: string, password: string): Observable<SessionState> {
    return this.http.post<void>(`${this.base}/login`, { email, password }).pipe(
      switchMap(() => {
        this.resetSession('loading');
        this.csrf.invalidate();
        return this.csrf.getToken().pipe(
          switchMap(() => this.syncSession()),
          catchError((error: unknown) => {
            this.stateValue.set('unavailable');
            throw new SessionRecoveryError(error);
          }),
        );
      }),
    );
  }

  register(email: string, password: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/register`, { email, password });
  }

  confirmEmail(userId: string, token: string): Observable<void> {
    return this.http.post<void>(`${this.base}/confirm-email`, { userId, token });
  }

  acceptInvitation(token: string, displayName: string, password?: string): Observable<SessionState> {
    return this.http
      .post(`${environment.apiBaseUrl}/invitations/accept`, { token, displayName, password })
      .pipe(
        switchMap(() => {
          this.resetSession('loading');
          this.csrf.invalidate();
          return this.syncSession();
        }),
      );
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${this.base}/logout`, {}).pipe(
      tap(() => {
        this.resetSession('anonymous');
        this.csrf.invalidate();
      }),
    );
  }

  private resetSession(state: SessionState): void {
    this.generation++;
    this.pending = null;
    this.userValue.set(null);
    this.stateValue.set(state);
  }
}
