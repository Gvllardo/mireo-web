import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize, map, switchMap } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { BusinessService, CreateBusinessRequest } from '../../core/businesses/business.service';
import { businessErrorMessage } from './business-errors';
import { BUSINESS_CATEGORIES, TenantCategory } from '../../core/businesses/business-categories';
import { LoadingLabel } from '../../shared/loading/loading-label';

const TIME_ZONES = [
  { id: 'America/Santiago', label: 'Santiago, Chile' },
  { id: 'America/Buenos_Aires', label: 'Buenos Aires, Argentina' },
  { id: 'America/Montevideo', label: 'Montevideo, Uruguay' },
  { id: 'America/Lima', label: 'Lima, Perú' },
  { id: 'America/Bogota', label: 'Bogotá, Colombia' },
  { id: 'America/Mexico_City', label: 'Ciudad de México' },
  { id: 'America/New_York', label: 'Nueva York' },
  { id: 'Europe/Madrid', label: 'Madrid, España' },
  { id: 'UTC', label: 'Tiempo universal coordinado' },
];

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '');
}

@Component({
  imports: [ReactiveFormsModule, RouterLink, LoadingLabel],
  template: `
    <section class="create-business" aria-labelledby="create-title">
      <a class="back-link" routerLink="/negocios">
        <span aria-hidden="true">←</span> Tus negocios
      </a>
      <header class="create-heading">
        <span class="eyebrow">PREPAREMOS TU ESPACIO</span>
        <h1 id="create-title" class="motion-title">Crea tu negocio</h1>
        <p class="motion-description">Un comienzo sencillo para organizar lo que haces.</p>
      </header>

      <ol class="progress" aria-label="Progreso de creación">
        <li
          [class.is-current]="step() === 1"
          [class.is-complete]="step() > 1"
          [attr.aria-current]="step() === 1 ? 'step' : null"
        >
          <span>01</span> Área
        </li>
        <li
          [class.is-current]="step() === 2"
          [class.is-complete]="step() > 2"
          [attr.aria-current]="step() === 2 ? 'step' : null"
        >
          <span>02</span> Información
        </li>
        <li [class.is-current]="step() === 3" [attr.aria-current]="step() === 3 ? 'step' : null">
          <span>03</span> Confirmación
        </li>
      </ol>

      @if (step() === 1) {
        <div class="wizard-panel motion-step">
          <div class="step-copy">
            <span class="step-count">PASO 1 DE 3</span>
            <h2>¿A qué se dedica tu negocio?</h2>
            <p>Elige el área que mejor lo representa. Podrás continuar con una sola selección.</p>
          </div>
          <div class="category-grid" role="group" aria-label="Área de actividad del negocio">
            @for (category of categories; track category.id) {
              <button
                class="category-card"
                type="button"
                [class.is-selected]="selectedCategory() === category.id"
                [attr.aria-pressed]="selectedCategory() === category.id"
                (click)="selectedCategory.set(category.id)"
              >
                <span class="category-icon" aria-hidden="true">{{ category.icon }}</span>
                <span class="category-title">{{ category.label }}</span>
                <span class="category-description">{{ category.description }}</span>
              </button>
            }
          </div>
          <div class="wizard-actions">
            <span class="selection-hint" aria-live="polite">
              {{ selectedCategory() ? 'Área seleccionada' : 'Selecciona un área para continuar' }}
            </span>
            <button
              class="button"
              type="button"
              [disabled]="!selectedCategory()"
              (click)="continueToDetails()"
            >
              Continuar <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      } @else if (step() === 2) {
        <form class="wizard-panel motion-step" [formGroup]="form" (ngSubmit)="continueToReview()" novalidate>
          <div class="step-copy">
            <span class="step-count">PASO 2 DE 3</span>
            <h2>Cuéntanos lo esencial</h2>
            <p>Podrás completar otros detalles de tu negocio más adelante.</p>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="business-name">Nombre comercial</label>
              <input
                id="business-name"
                type="text"
                formControlName="name"
                maxlength="200"
                autocomplete="organization"
                [attr.aria-invalid]="invalid('name')"
                aria-describedby="business-name-help business-name-error"
                (input)="syncSlugWithName()"
              />
              <span class="field-hint" id="business-name-help"
                >El nombre que identifica tu espacio.</span
              >
              @if (invalid('name')) {
                <span class="field-error" id="business-name-error"
                  >Ingresa el nombre de tu negocio.</span
                >
              }
            </div>
            <div class="field">
              <label for="business-slug">Identificador público</label>
              <div class="slug-input">
                <span aria-hidden="true">mireo.app/</span>
                <input
                  id="business-slug"
                  type="text"
                  formControlName="slug"
                  maxlength="100"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                  [attr.aria-invalid]="invalid('slug')"
                  aria-describedby="business-slug-help business-slug-error"
                  (blur)="normalizeSlug()"
                />
              </div>
              <span class="field-hint" id="business-slug-help">Usa letras, números y guiones.</span>
              @if (invalid('slug')) {
                <span class="field-error" id="business-slug-error">
                  Usa un identificador válido, sin espacios ni guiones consecutivos.
                </span>
              }
            </div>
            <div class="field">
              <label for="business-time-zone">Zona horaria</label>
              <select id="business-time-zone" formControlName="timeZone">
                @for (zone of timeZones; track zone.id) {
                  <option [value]="zone.id">{{ zone.label }} · {{ zone.id }}</option>
                }
              </select>
              <span class="field-hint"
                >Se utilizará para organizar la actividad local del negocio.</span
              >
            </div>
          </div>
          @if (error()) {
            <p class="form-alert" role="alert">{{ error() }}</p>
          }
          <div class="wizard-actions">
            <button class="button button--quiet" type="button" (click)="step.set(1)">
              <span aria-hidden="true">←</span> Volver
            </button>
            <button class="button" type="submit">
              Revisar negocio <span aria-hidden="true">→</span>
            </button>
          </div>
        </form>
      } @else {
        <section class="wizard-panel motion-step" aria-labelledby="review-title">
          <div class="step-copy">
            <span class="step-count">PASO 3 DE 3</span>
            <h2 id="review-title">Revisa tu espacio</h2>
            <p>Confirma los datos antes de crear tu negocio.</p>
          </div>
          <dl class="review-list">
            <div>
              <dt>Nombre comercial</dt>
              <dd>{{ form.controls.name.value }}</dd>
            </div>
            <div>
              <dt>Área de actividad</dt>
              <dd>{{ selectedCategoryInfo()?.label }}</dd>
            </div>
            <div>
              <dt>Identificador público</dt>
              <dd>mireo.app/{{ form.controls.slug.value }}</dd>
            </div>
            <div>
              <dt>Zona horaria</dt>
              <dd>{{ form.controls.timeZone.value }}</dd>
            </div>
          </dl>
          @if (error()) {
            <p class="form-alert" role="alert">{{ error() }}</p>
          }
          <div class="wizard-actions">
            <button class="button button--quiet" type="button" (click)="step.set(2)">
              <span aria-hidden="true">←</span> Modificar datos
            </button>
            <button
              class="button"
              type="button"
              [disabled]="submitting()"
              (click)="createBusiness()"
            >
              <app-loading-label [loading]="submitting()" label="Crear negocio" pendingLabel="Creando…" />
            </button>
          </div>
        </section>
      }
    </section>
  `,
  styleUrl: './create-business-page.scss',
})
export class CreateBusinessPage {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly service = inject(BusinessService);
  private readonly router = inject(Router);

  protected readonly categories = BUSINESS_CATEGORIES;
  protected readonly timeZones = TIME_ZONES;
  protected readonly step = signal(1);
  protected readonly selectedCategory = signal<TenantCategory | null>(null);
  protected readonly selectedCategoryInfo = computed(
    () => this.categories.find((category) => category.id === this.selectedCategory()) ?? null,
  );
  protected readonly submitting = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
    slug: [
      '',
      [
        Validators.required,
        Validators.maxLength(100),
        Validators.pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      ],
    ],
    timeZone: ['America/Santiago', [Validators.required, Validators.maxLength(100)]],
  });

  protected continueToDetails(): void {
    if (!this.selectedCategory()) return;
    this.error.set('');
    this.step.set(2);
  }

  protected continueToReview(): void {
    this.error.set('');
    this.normalizeSlug();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.form.invalid || !this.selectedCategory()) {
      this.form.markAllAsTouched();
      return;
    }
    this.step.set(3);
  }

  protected invalid(field: 'name' | 'slug'): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || control.dirty);
  }

  protected syncSlugWithName(): void {
    const slug = this.form.controls.slug;
    if (!slug.dirty) {
      slug.setValue(slugify(this.form.controls.name.value));
    }
  }

  protected normalizeSlug(): void {
    const slug = this.form.controls.slug;
    slug.setValue(slugify(slug.value));
    slug.updateValueAndValidity();
  }

  protected createBusiness(): void {
    const category = this.selectedCategory();
    if (!category || this.form.invalid || this.submitting()) return;

    this.error.set('');
    this.submitting.set(true);
    const { name, slug, timeZone } = this.form.getRawValue();
    const request: CreateBusinessRequest = { name, slug, category, timeZone };

    this.service
      .create(request)
      .pipe(
        switchMap((business) =>
          this.service.select(business.tenantId).pipe(map(() => business.tenantId)),
        ),
        switchMap((tenantId) =>
          this.router.navigateByUrl(`/app/${encodeURIComponent(tenantId)}/dashboard`),
        ),
        finalize(() => this.submitting.set(false)),
      )
      .subscribe({
        error: (error: unknown) => {
          this.error.set(businessErrorMessage(error));
          if (error instanceof ApiError && error.kind === 'conflict') {
            this.step.set(2);
          }
        },
      });
  }
}
