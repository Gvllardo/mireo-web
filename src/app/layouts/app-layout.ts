import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';
import { authErrorMessage } from '../features/auth/auth-errors';
import { Brand } from '../shared/brand/brand';
import { LoadingLabel } from '../shared/loading/loading-label';
import { ImageDisplay } from '../shared/image-display/image-display';
import { BusinessBrandingService } from '../core/images/business-branding.service';

@Component({
  selector: 'app-app-layout',
  imports: [Brand, RouterLink, RouterLinkActive, RouterOutlet, LoadingLabel, ImageDisplay],
  template: `
    <div class="workspace">
      <header class="workspace-header">
        <app-brand />
        @if (business()) {
          <app-image-display class="workspace-logo" [src]="branding.logoUrl()"
            [alt]="'Logo de ' + business()?.tenantName" fallback="Logo del negocio no disponible" />
          <span class="workspace-business">{{ business()?.tenantName }}</span>
          @if (branding.error()) {
            <button type="button" class="workspace-link" (click)="branding.reload()">Reintentar logo</button>
          }
        }
        <a class="workspace-link" routerLink="/negocios"
          >Tus negocios <span aria-hidden="true">↗</span></a
        >
        <button class="button" type="button" [disabled]="loggingOut()" (click)="logout()">
          <app-loading-label [loading]="loggingOut()" label="Cerrar sesión" pendingLabel="Cerrando…" />
        </button>
      </header>
      @if (business() && isWorkspace()) {
        <nav class="workspace-nav" aria-label="Espacio de trabajo">
          <a [routerLink]="['/app', business()?.tenantId, 'dashboard']" routerLinkActive="active" ariaCurrentWhenActive="page">Inicio</a>
          <a [routerLink]="['/app', business()?.tenantId, 'bookings']" routerLinkActive="active" ariaCurrentWhenActive="page">Agenda y reservas</a>
          @if (business()?.status === 'Active' && business()?.role === 'Professional') {
            <a [routerLink]="['/app', business()?.tenantId, 'availability', 'me']" routerLinkActive="active" ariaCurrentWhenActive="page">Mi disponibilidad</a>
          }
          @if (business()?.status === 'Active' && (business()?.role === 'Owner' || business()?.role === 'Administrator')) {
            <a [routerLink]="['/app', business()?.tenantId, 'services']" routerLinkActive="active" ariaCurrentWhenActive="page">Servicios</a>
            <a [routerLink]="['/app', business()?.tenantId, 'professionals']" routerLinkActive="active" ariaCurrentWhenActive="page">Profesionales</a>
            <a [routerLink]="['/app', business()?.tenantId, 'availability']" routerLinkActive="active" ariaCurrentWhenActive="page">Disponibilidad</a>
            <a [routerLink]="['/app', business()?.tenantId, 'settings']" routerLinkActive="active" ariaCurrentWhenActive="page">Configuración</a>
          }
        </nav>
      }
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
  protected readonly branding = inject(BusinessBrandingService);
  protected readonly business = computed(() =>
    this.auth.memberships().find((item) =>
      item.tenantId.toLowerCase() === this.auth.activeTenantId()?.toLowerCase(),
    ),
  );
  protected isWorkspace(): boolean {
    return this.router.url.startsWith('/app/');
  }
  protected readonly loggingOut = signal(false);
  protected readonly error = signal('');

  constructor() {
    effect(() => this.branding.select(this.business()?.tenantId ?? null));
  }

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
