import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { EmailLinkService } from '../../core/auth/email-link.service';
import { ApiError } from '../../core/http/api-error';
import { LoadingLabel } from '../../shared/loading/loading-label';
import { authErrorMessage } from './auth-errors';
import { passwordValidator } from './password.validator';

@Component({
  imports: [ReactiveFormsModule, RouterLink, LoadingLabel],
  template: `
    <section class="auth-page" aria-labelledby="title">
      <span class="eyebrow">TU CUENTA EN MIREO</span>
      <h1 id="title" class="motion-title">Aceptar invitación</h1>
      @if (complete()) {
        <p class="status" role="status">Tu invitación ha sido aceptada.</p>
        <p class="foot"><a routerLink="/negocios">Ir a mis negocios</a></p>
      } @else if (!token) {
        <p class="error alert" role="alert">
          El enlace de invitación no es válido. Solicita uno nuevo al negocio.
        </p>
      } @else if (signIn()) {
        <p class="intro">Inicia sesión con la cuenta que recibió la invitación.</p>
        <form [formGroup]="loginForm" (ngSubmit)="login()" novalidate>
          <div class="field">
            <label for="email">Correo electrónico</label>
            <input
              id="email"
              type="email"
              autocomplete="email"
              formControlName="email"
              maxlength="256"
            />
          </div>
          <div class="field">
            <label for="login-password">Contraseña</label>
            <input
              id="login-password"
              type="password"
              autocomplete="current-password"
              formControlName="password"
              maxlength="128"
            />
          </div>
          @if (error()) {
            <p class="error alert" role="alert">{{ error() }}</p>
          }
          <button class="button" type="submit" [disabled]="sending()">
            <app-loading-label
              [loading]="sending()"
              label="Iniciar sesión"
              pendingLabel="Entrando…"
            />
          </button>
        </form>
      } @else {
        <p class="intro">Completa tus datos para unirte al negocio.</p>
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="field">
            <label for="display-name">Nombre profesional</label>
            <input
              id="display-name"
              formControlName="displayName"
              maxlength="200"
              autocomplete="name"
            />
          </div>
          @if (auth.state() !== 'authenticated') {
          <div class="field">
            <label for="password">Contraseña para una cuenta nueva</label>
            <input
              id="password"
              type="password"
              autocomplete="new-password"
              formControlName="password"
              maxlength="128"
            />
            <p class="hint">
              Si ya tienes cuenta, deja este campo vacío. Para una cuenta nueva, usa entre 12 y 128
              caracteres, con mayúscula, minúscula, número y carácter especial.
            </p>
          </div>
          } @else {
            <p class="hint">Sesión iniciada como {{ auth.user()?.email }}. No necesitas una contraseña nueva.</p>
          }
          @if (error()) {
            <p class="error alert" role="alert">{{ error() }}</p>
          }
          <button class="button" type="submit" [disabled]="sending()">
            <app-loading-label
              [loading]="sending()"
              label="Aceptar invitación"
              pendingLabel="Aceptando…"
            />
          </button>
        </form>
        @if (accountMismatch()) {
          <p class="foot">
            <a href="#" (click)="switchAccount($event)">Cerrar sesión y usar otra cuenta</a>
          </p>
        }
      }
    </section>
  `,
  styleUrl: './auth-page.scss',
})
export class AcceptInvitationPage implements OnInit {
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly auth = inject(AuthService);
  private readonly link = inject(EmailLinkService);
  private readonly destroyRef = inject(DestroyRef);
  protected token: string | null = null;
  protected readonly sending = signal(false);
  protected readonly complete = signal(false);
  protected readonly signIn = signal(false);
  protected readonly accountMismatch = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.group({
    displayName: ['', [Validators.required, Validators.maxLength(200)]],
    password: [''],
  });
  protected readonly loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    password: ['', [Validators.required, Validators.maxLength(128)]],
  });

  ngOnInit(): void {
    this.link.changes.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.readLink());
    this.readLink();
  }

  private readLink(): void {
    this.token = this.link.takeInvitation();
    this.complete.set(false);
    this.signIn.set(false);
    this.accountMismatch.set(false);
    this.error.set('');
  }

  protected submit(): void {
    if (this.sending() || !this.token) return;
    const { displayName, password } = this.form.getRawValue();
    if (
      !displayName.trim() ||
      this.form.invalid ||
      (password && passwordValidator(this.form.controls.password))
    ) {
      this.error.set('Introduce un nombre y una contraseña válida para una cuenta nueva.');
      return;
    }
    this.error.set('');
    this.accountMismatch.set(false);
    this.sending.set(true);
    this.auth
      .acceptInvitation(this.token, displayName.trim(), password || undefined)
      .pipe(
        finalize(() => this.sending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.token = null;
          this.form.controls.password.reset();
          this.complete.set(true);
        },
        error: (error: unknown) => {
          if (error instanceof ApiError) {
            const code = error.response.error?.code;
            if (code === 'sign_in_required') {
              this.form.controls.password.reset();
              this.signIn.set(true);
              return;
            }
            if (code === 'invitation_account_mismatch') {
              this.accountMismatch.set(true);
              this.error.set('Esta invitación corresponde a otra cuenta. Cierra sesión y utiliza la cuenta correspondiente.');
              return;
            }
            const invitationErrors: Record<string, string> = {
              invitation_expired: 'La invitación ha vencido. Solicita una nueva al negocio.',
              invitation_accepted: 'Esta invitación ya fue aceptada.',
              invitation_revoked: 'Esta invitación fue revocada. Solicita una nueva al negocio.',
              invitation_unavailable: 'Esta invitación ya no está disponible. Solicita una nueva al negocio.',
              invitation_token_invalid: 'El enlace de invitación no es válido. Solicita uno nuevo al negocio.',
            };
            if (code && invitationErrors[code]) {
              this.error.set(invitationErrors[code]);
              return;
            }
            if (code === 'password_required') {
              this.error.set('Introduce una contraseña para crear tu cuenta.');
              return;
            }
          }
          this.error.set(authErrorMessage(error));
        },
      });
  }

  protected login(): void {
    if (this.sending()) return;
    if (this.loginForm.invalid) {
      this.error.set('Introduce un correo y una contraseña válidos.');
      return;
    }
    this.error.set('');
    this.sending.set(true);
    const { email, password } = this.loginForm.getRawValue();
    this.auth
      .login(email, password)
      .pipe(
        finalize(() => this.sending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (state) => {
          this.loginForm.controls.password.reset();
          if (state === 'authenticated') this.signIn.set(false);
          else this.error.set('No pudimos recuperar tu sesión. Inténtalo de nuevo.');
        },
        error: (error: unknown) => {
          this.loginForm.controls.password.reset();
          this.error.set(authErrorMessage(error));
        },
      });
  }

  protected switchAccount(event: Event): void {
    event.preventDefault();
    if (this.sending()) return;
    this.sending.set(true);
    this.auth
      .logout()
      .pipe(
        finalize(() => this.sending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.accountMismatch.set(false);
          this.error.set('');
          this.signIn.set(true);
        },
        error: (error: unknown) => this.error.set(authErrorMessage(error)),
      });
  }
}
