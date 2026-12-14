import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { safeReturnTo, sessionDestination } from '../../core/auth/navigation';
import { LoadingLabel } from '../../shared/loading/loading-label';

@Component({
  imports: [RouterLink, LoadingLabel],
  template: `
    <section class="auth-page" aria-labelledby="title">
      <span class="eyebrow">ESTAMOS AQUÍ PARA AYUDAR</span>
      <h1 id="title" class="motion-title">No pudimos comprobar tu sesión</h1>
      <p class="status motion-description">Puede tratarse de un problema temporal de conexión. Vuelve a intentarlo.</p>
      @if (failed()) {
        <p class="error" role="alert">Seguimos sin poder conectar. Inténtalo más tarde.</p>
      }
      <button class="button" type="button" [disabled]="loading()" (click)="retry()">
        <app-loading-label [loading]="loading()" label="Intentar de nuevo" pendingLabel="Comprobando…" />
      </button>
      <p class="foot"><a routerLink="/auth/login">Ir a iniciar sesión</a></p>
    </section>
  `,
  styleUrl: './auth-page.scss',
})
export class UnavailablePage {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);

  protected retry(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.failed.set(false);
    this.auth
      .syncSession()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe((state) => {
        const returnTo = safeReturnTo(this.route.snapshot.queryParamMap.get('returnTo'));
        const user = this.auth.user();
        if (state === 'authenticated' && user) {
          void this.router.navigateByUrl(sessionDestination(user, returnTo));
        } else if (state === 'anonymous') {
          void this.router.navigate(['/auth/login'], { queryParams: { returnTo } });
        } else {
          this.failed.set(true);
        }
      });
  }
}
