import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';
import { authErrorMessage } from '../features/auth/auth-errors';
import { Brand } from '../shared/brand/brand';
import { LoadingLabel } from '../shared/loading/loading-label';

@Component({
  selector: 'app-app-layout',
  imports: [Brand, RouterLink, RouterOutlet, LoadingLabel],
  template: `
    <div class="workspace">
      <header class="workspace-header">
        <app-brand />
        <a class="workspace-link" routerLink="/negocios"
          >Tus negocios <span aria-hidden="true">↗</span></a
        >
        <button class="button" type="button" [disabled]="loggingOut()" (click)="logout()">
          <app-loading-label [loading]="loggingOut()" label="Cerrar sesión" pendingLabel="Cerrando…" />
        </button>
      </header>
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
      <main class="workspace-main" id="main-content"><router-outlet /></main>
      <footer class="workspace-footer">Mireo · Un espacio para tu negocio</footer>
    </div>
  `,
  styleUrl: './app-layout.scss',
})
export class AppLayout {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly loggingOut = signal(false);
  protected readonly error = signal('');

  protected logout(): void {
    if (this.loggingOut()) return;
    this.loggingOut.set(true);
    this.error.set('');
    this.auth
      .logout()
      .pipe(finalize(() => this.loggingOut.set(false)))
      .subscribe({
        next: () => {
          void this.router.navigateByUrl('/auth/login');
        },
        error: (error: unknown) => this.error.set(authErrorMessage(error)),
      });
  }
}
