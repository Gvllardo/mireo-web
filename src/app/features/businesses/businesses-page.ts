import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { finalize, switchMap } from 'rxjs';
import { BusinessMembership, BusinessService } from '../../core/businesses/business.service';
import { businessErrorMessage } from './business-errors';
import { categoryIcon, categoryLabel } from '../../core/businesses/business-categories';
import { LoadingLabel } from '../../shared/loading/loading-label';
import { Skeleton } from '../../shared/loading/skeleton';

@Component({
  imports: [RouterLink, LoadingLabel, Skeleton],
  template: `
    <section class="business-page" aria-labelledby="business-title">
      <header class="business-heading">
        <div>
          <span class="eyebrow">TU ESPACIO EN MIREO</span>
          <h1 id="business-title" class="motion-title">Tus negocios</h1>
          <p class="motion-description">Elige el espacio que quieres organizar hoy.</p>
        </div>
        @if (businesses().length > 0) {
          <a class="button" routerLink="/negocios/crear">Crear otro negocio</a>
        }
      </header>

      @if (loading()) {
        <p class="business-status" role="status">Cargando tus negocios…</p>
        <app-skeleton />
      } @else if (error()) {
        <section class="business-empty motion-card" aria-labelledby="business-error-title">
          <div class="business-mark" aria-hidden="true">↻</div>
          <h2 id="business-error-title">No pudimos cargar tus negocios.</h2>
          <p role="alert">{{ error() }}</p>
          <button class="button" type="button" (click)="loadBusinesses()">Intentar de nuevo</button>
        </section>
      } @else if (businesses().length === 0) {
        <section class="business-empty motion-card" aria-labelledby="business-empty-title">
          <div class="business-mark" aria-hidden="true">✳</div>
          <span class="eyebrow">UN BUEN COMIENZO</span>
          <h2 id="business-empty-title">Todavía no tienes un negocio.</h2>
          <p>
            Crea tu espacio de trabajo en Mireo y comienza a organizar tus servicios y reservas.
          </p>
          <a class="button" routerLink="/negocios/crear">Crear mi negocio</a>
        </section>
      } @else {
        <div class="business-grid motion-stagger" aria-label="Negocios disponibles">
          @for (business of businesses(); track business.tenantId) {
            <article class="business-card motion-card">
              <div class="business-card__top">
                <span class="business-card__icon" aria-hidden="true">
                  {{ iconFor(business.category) }}
                </span>
                <span class="business-card__role">{{ roleLabel(business.role) }}</span>
              </div>
              <h2>{{ business.tenantName }}</h2>
              <p class="business-card__category">{{ labelFor(business.category) }}</p>
              <p class="business-card__slug">mireo.app/{{ business.tenantSlug }}</p>
              <button
                class="button business-card__action"
                type="button"
                [disabled]="selecting() !== null"
                (click)="openBusiness(business)"
              >
                <app-loading-label
                  [loading]="selecting() === business.tenantId"
                  label="Acceder al negocio"
                  pendingLabel="Abriendo…"
                />
              </button>
            </article>
          }
        </div>
      }

      @if (actionError()) {
        <p class="business-error" role="alert">{{ actionError() }}</p>
      }
    </section>
  `,
  styleUrl: './businesses-page.scss',
})
export class BusinessesPage {
  private readonly service = inject(BusinessService);
  private readonly router = inject(Router);

  protected readonly businesses = signal<BusinessMembership[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly selecting = signal<string | null>(null);

  constructor() {
    this.loadBusinesses();
  }

  protected labelFor = categoryLabel;
  protected iconFor = categoryIcon;

  protected roleLabel(role: BusinessMembership['role']): string {
    return role === 'Owner'
      ? 'Propietaria/o'
      : role === 'Administrator'
        ? 'Administración'
        : 'Profesional';
  }

  protected loadBusinesses(): void {
    this.loading.set(true);
    this.error.set('');
    this.service
      .list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (businesses) => this.businesses.set(businesses),
        error: (error: unknown) => this.error.set(businessErrorMessage(error)),
      });
  }

  protected openBusiness(business: BusinessMembership): void {
    if (this.selecting()) return;
    this.actionError.set('');
    this.selecting.set(business.tenantId);
    this.service
      .select(business.tenantId)
      .pipe(
        switchMap(() => this.router.navigateByUrl(`/app/${encodeURIComponent(business.tenantId)}/dashboard`)),
        finalize(() => this.selecting.set(null)),
      )
      .subscribe({
        error: (error: unknown) => this.actionError.set(businessErrorMessage(error)),
      });
  }
}
