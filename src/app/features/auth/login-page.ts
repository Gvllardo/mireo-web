import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService, SessionRecoveryError } from '../../core/auth/auth.service';
import { sessionDestination } from '../../core/auth/navigation';
import { ApiError } from '../../core/http/api-error';
import { authErrorMessage } from './auth-errors';
import { LoadingLabel } from '../../shared/loading/loading-label';

@Component({
  imports: [ReactiveFormsModule, RouterLink, LoadingLabel],
  template: `
    <section class="auth-page" aria-labelledby="title">
      <span class="eyebrow">QUÉ BUENO TENERTE AQUÍ</span>
      <h1 id="title" class="motion-title">Iniciar sesión</h1>
      <p class="intro motion-description">Tu espacio para que cada encuentro cuente.</p>
      <form class="motion-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="email">Correo electrónico</label>
          <input
            id="email"
            type="email"
            autocomplete="email"
            formControlName="email"
            maxlength="256"
            [attr.aria-invalid]="invalid('email')"
            aria-describedby="email-error"
          />
          @if (invalid('email')) {
            <p class="error" id="email-error">Introduce un correo válido.</p>
          }
        </div>
        <div class="field">
          <label for="password">Contraseña</label>
          <input
            id="password"
            type="password"
            autocomplete="current-password"
            formControlName="password"
            maxlength="128"
            [attr.aria-invalid]="invalid('password')"
            aria-describedby="password-error"
          />
          @if (invalid('password')) {
            <p class="error" id="password-error">Introduce tu contraseña.</p>
          }
        </div>
        @if (error()) {
          <p class="error alert" role="alert">{{ error() }}</p>
        }
        <button class="button" type="submit" [disabled]="sending()">
          <app-loading-label [loading]="sending()" label="Entrar" pendingLabel="Entrando…" />
        </button>
      </form>
      <p class="foot">¿Aún no tienes cuenta? <a routerLink="/auth/register">Crear cuenta</a></p>
    </section>
  `,
  styleUrl: './auth-page.scss',
})
export class LoginPage {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly sending = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    password: ['', [Validators.required, Validators.maxLength(128)]],
  });

  protected invalid(field: 'email' | 'password'): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || control.dirty);
  }

  protected submit(): void {
    if (this.sending()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.error.set('');
    this.sending.set(true);
    const { email, password } = this.form.getRawValue();
    this.auth
      .login(email, password)
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: (state) => {
          this.form.controls.password.reset();
          const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
          const user = this.auth.user();
          if (state === 'authenticated' && user) {
            void this.router.navigateByUrl(sessionDestination(user, returnTo));
          } else if (state === 'anonymous') {
            this.error.set('No pudimos recuperar tu sesión. Intenta iniciar sesión de nuevo.');
          } else {
            void this.router.navigate(['/auth/unavailable'], { queryParams: { returnTo } });
          }
        },
        error: (error: unknown) => {
          this.form.controls.password.reset();
          if (error instanceof SessionRecoveryError) {
            void this.router.navigate(['/auth/unavailable'], {
              queryParams: { returnTo: this.route.snapshot.queryParamMap.get('returnTo') },
            });
            return;
          }
          this.error.set(
            error instanceof ApiError && error.kind === 'unauthorized'
              ? 'No pudimos iniciar sesión. Comprueba tus datos e inténtalo de nuevo.'
              : authErrorMessage(error),
          );
        },
      });
  }
}
