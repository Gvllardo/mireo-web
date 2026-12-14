import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmationLinkService } from '../../core/auth/confirmation-link.service';
import { authErrorMessage } from './auth-errors';
import { Spinner } from '../../shared/loading/spinner';

@Component({
  imports: [RouterLink, Spinner],
  template: `
    <section class="auth-page" aria-labelledby="title">
      <span class="eyebrow">TU CUENTA EN MIREO</span>
      <h1 id="title" class="motion-title">Confirmar correo</h1>
      @if (status() === 'processing') {
        <p class="status" role="status"><app-spinner size="small" aria-hidden="true" /> Estamos confirmando tu correo…</p>
      } @else if (status() === 'success') {
        <p class="status motion-description" role="status">Tu correo está confirmado. Ya puedes iniciar sesión.</p>
        <p class="foot"><a routerLink="/auth/login">Iniciar sesión</a></p>
      } @else {
        <p class="error alert" role="alert">{{ error() }}</p>
        @if (credentials) {
          <button class="button" type="button" (click)="confirm()">Intentar de nuevo</button>
        }
        <p class="foot"><a routerLink="/auth/login">Volver a iniciar sesión</a></p>
      }
    </section>
  `,
  styleUrl: './auth-page.scss',
})
export class ConfirmEmailPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly link = inject(ConfirmationLinkService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly status = signal<'processing' | 'success' | 'error'>('processing');
  protected readonly error = signal('');
  protected credentials: { userId: string; token: string } | null = null;
  private request: Subscription | null = null;

  ngOnInit(): void {
    this.link.changes.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.processLink());
    this.processLink();
  }

  private processLink(): void {
    this.request?.unsubscribe();
    this.credentials = this.link.take();
    if (!this.credentials) {
      this.error.set('El enlace de confirmación no es válido.');
      this.status.set('error');
    } else {
      this.confirm();
    }
  }

  protected confirm(): void {
    if (!this.credentials) return;
    this.status.set('processing');
    this.error.set('');
    const { userId, token } = this.credentials;
    this.request = this.auth
      .confirmEmail(userId, token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.credentials = null;
          this.status.set('success');
        },
        error: (error: unknown) => {
          this.error.set(authErrorMessage(error));
          this.status.set('error');
        },
      });
  }
}
