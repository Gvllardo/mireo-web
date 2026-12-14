import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { authErrorMessage } from './auth-errors';
import { passwordValidator } from './password.validator';
import { LoadingLabel } from '../../shared/loading/loading-label';

@Component({
  imports: [ReactiveFormsModule, RouterLink, LoadingLabel],
  template: `
    <section class="auth-page" aria-labelledby="title">
      <span class="eyebrow">UN ESPACIO PARA CRECER</span>
      @if (complete()) {
        <h1 id="title" class="motion-title">Revisa tu correo</h1>
        <p class="status motion-description">
          Si la dirección puede registrarse, recibirás instrucciones para confirmar tu cuenta.
        </p>
        <p class="foot"><a routerLink="/auth/login">Volver a iniciar sesión</a></p>
      } @else {
        <h1 id="title" class="motion-title">Crear cuenta</h1>
        <p class="intro motion-description">Empecemos a cuidar mejor de tu tiempo.</p>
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
              autocomplete="new-password"
              formControlName="password"
              maxlength="128"
              [attr.aria-invalid]="invalid('password')"
              aria-describedby="password-hint"
            />
            <p
              id="password-hint"
              [class.error]="invalid('password')"
              [class.hint]="!invalid('password')"
            >
              Entre 12 y 128 caracteres, con al menos 4 distintos, mayúscula, minúscula, número y
              carácter especial.
            </p>
          </div>
          <div class="field">
            <label for="confirmation">Confirmar contraseña</label>
            <input
              id="confirmation"
              type="password"
              autocomplete="new-password"
              formControlName="confirmation"
              maxlength="128"
              [attr.aria-invalid]="confirmationInvalid()"
              aria-describedby="confirmation-error"
            />
            @if (confirmationInvalid()) {
              <p class="error" id="confirmation-error">Las contraseñas deben coincidir.</p>
            }
          </div>
          @if (error()) {
            <p class="error alert" role="alert">{{ error() }}</p>
          }
          <button class="button" type="submit" [disabled]="sending()">
            <app-loading-label [loading]="sending()" label="Crear cuenta" pendingLabel="Creando cuenta…" />
          </button>
        </form>
        <p class="foot">¿Ya tienes cuenta? <a routerLink="/auth/login">Iniciar sesión</a></p>
      }
    </section>
  `,
  styleUrl: './auth-page.scss',
})
export class RegisterPage {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);
  protected readonly sending = signal(false);
  protected readonly complete = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    password: ['', [Validators.required, passwordValidator]],
    confirmation: ['', Validators.required],
  });

  protected invalid(field: 'email' | 'password'): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || control.dirty);
  }

  protected confirmationInvalid(): boolean {
    const control = this.form.controls.confirmation;
    return (
      (control.touched || control.dirty) &&
      (!control.value || control.value !== this.form.controls.password.value)
    );
  }

  protected submit(): void {
    if (this.sending()) return;
    if (
      this.form.invalid ||
      this.form.controls.confirmation.value !== this.form.controls.password.value
    ) {
      this.form.markAllAsTouched();
      return;
    }
    this.error.set('');
    this.sending.set(true);
    const { email, password } = this.form.getRawValue();
    this.auth
      .register(email, password)
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: () => {
          this.form.reset();
          this.complete.set(true);
        },
        error: (error: unknown) => this.error.set(authErrorMessage(error)),
      });
  }
}
