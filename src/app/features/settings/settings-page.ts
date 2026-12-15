import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { distinctUntilChanged, filter, finalize, map, Subject, switchMap, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { categoryLabel } from '../../core/businesses/business-categories';
import { BusinessConfiguration, BusinessConfigurationService, configurationRequest, UpdateBusinessConfiguration } from '../../core/businesses/business-configuration.service';
import { ApiError } from '../../core/http/api-error';
import { NotificationService } from '../../core/notifications/notification.service';
import { LoadingLabel } from '../../shared/loading/loading-label';
import { Skeleton } from '../../shared/loading/skeleton';
import { ImageEditor } from '../../shared/image-editor/image-editor';
import { BusinessBrandingService } from '../../core/images/business-branding.service';

const nonBlank: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  typeof control.value === 'string' && control.value.trim() ? null : { blank: true };
const integer: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  control.value == null || Number.isInteger(control.value) ? null : { integer: true };
const optional = (value: string): string | null => value.trim() || null;

@Component({
  imports: [ReactiveFormsModule, LoadingLabel, Skeleton, ImageEditor],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.scss',
})
export class SettingsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly service = inject(BusinessConfigurationService);
  private readonly notifications = inject(NotificationService);
  private readonly branding = inject(BusinessBrandingService);
  private logoVersion = 0;
  private bannerVersion = 0;
  private readonly destroyRef = inject(DestroyRef);
  private readonly contextChanged = new Subject<void>();
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly tenantId = signal('');
  protected readonly section = signal<'general' | 'contact' | 'hours' | 'policies' | 'public'>('general');
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly saving = signal(false);
  protected readonly config = signal<BusinessConfiguration | null>(null);
  protected readonly membership = computed(() => this.auth.memberships().find((item) =>
    item.tenantId.toLowerCase() === this.tenantId().toLowerCase() && item.status === 'Active'));
  protected readonly canRead = computed(() => this.membership()?.role === 'Owner' || this.membership()?.role === 'Administrator');
  protected readonly canEdit = computed(() => this.membership()?.role === 'Owner');
  protected readonly canManageImages = computed(() => this.canRead());
  protected readonly categoryLabel = categoryLabel;
  protected readonly general = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(200), nonBlank]],
    displayName: ['', [Validators.required, Validators.maxLength(200), nonBlank]],
    slug: ['', [Validators.required, Validators.maxLength(100), Validators.pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)]],
    description: ['', [Validators.maxLength(2000)]],
  });
  protected readonly contact = this.fb.group({
    contactEmail: ['', [Validators.email, Validators.maxLength(256)]],
    contactPhone: ['', [Validators.maxLength(40)]],
    address: ['', [Validators.maxLength(500)]],
  });
  protected readonly hours = this.fb.group({
    timeZone: ['', [Validators.required, Validators.maxLength(100), Validators.pattern(/^(?:UTC|[^\s/]+\/[^\s]+)$/)]],
  });
  protected readonly policies = this.fb.group({
    bookingAdvanceLimitDays: [1, [Validators.required, integer, Validators.min(1), Validators.max(60)]],
    pendingExpirationHours: [1, [Validators.required, integer, Validators.min(1), Validators.max(2147483647)]],
    cancellationMinimumNoticeHours: [0, [Validators.required, integer, Validators.min(0), Validators.max(2147483647)]],
    allowCustomerCancellation: [false],
    allowCustomerRescheduling: [false],
  });

  constructor() {
    this.route.parent!.paramMap.pipe(
      map((params) => params.get('tenantId')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((id) => {
      this.contextChanged.next();
      this.tenantId.set(id);
      this.config.set(null);
      this.state.set('loading');
      this.section.set('general');
      if (this.canRead()) this.load();
    });
  }

  protected load(): void {
    if (!this.canRead()) return;
    this.state.set('loading');
    this.error.set('');
    this.service.get(this.tenantId()).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (config) => {
        this.config.set(config);
        this.resetGeneral(config);
        this.resetContact(config);
        this.hours.reset({ timeZone: config.settings.timeZone });
        this.resetPolicies(config);
        this.state.set('ready');
      },
      error: (error: unknown) => {
        this.error.set(this.errorMessage(error));
        this.state.set('error');
      },
    });
  }

  protected saveGeneral(): void {
    if (!this.canEdit() || this.saving()) return;
    this.general.controls.slug.setValue(this.general.controls.slug.value.trim().toLowerCase());
    this.general.markAllAsTouched();
    if (this.general.invalid) {
      this.notifications.show('error', 'Revisa los campos indicados antes de guardar.');
      return;
    }
    const values = this.general.getRawValue();
    this.save({
      name: values.name.trim(), displayName: values.displayName.trim(), slug: values.slug,
      description: optional(values.description),
    }, 'general');
  }

  protected saveContact(): void {
    if (!this.canEdit() || this.saving()) return;
    this.contact.markAllAsTouched();
    if (this.contact.invalid) {
      this.notifications.show('error', 'Revisa los campos indicados antes de guardar.');
      return;
    }
    const values = this.contact.getRawValue();
    this.save({
      contactEmail: optional(values.contactEmail), contactPhone: optional(values.contactPhone),
      address: optional(values.address),
    }, 'contact');
  }

  protected saveHours(): void {
    if (!this.canEdit() || this.saving()) return;
    this.hours.controls.timeZone.setValue(this.hours.controls.timeZone.value.trim());
    this.hours.markAllAsTouched();
    if (this.hours.invalid) {
      this.notifications.show('error', 'Ingresa una zona horaria IANA válida.');
      return;
    }
    this.save({ timeZone: this.hours.controls.timeZone.value }, 'hours');
  }

  protected savePolicies(): void {
    if (!this.canEdit() || this.saving()) return;
    this.policies.markAllAsTouched();
    if (this.policies.invalid) {
      this.notifications.show('error', 'Revisa los campos indicados antes de guardar.');
      return;
    }
    this.save(this.policies.getRawValue(), 'policies');
  }

  protected setPublished(published: boolean): void {
    if (!this.canEdit() || this.saving()) return;
    this.save({ isPublished: published }, 'public');
  }

  protected publicUrl(slug: string): string {
    return `${window.location.origin}/reservar/${encodeURIComponent(slug.trim().toLowerCase())}`;
  }

  protected imageChanged(kind: 'logo' | 'banner', url: string | null): void {
    if (kind === 'logo') this.logoVersion++;
    else this.bannerVersion++;
    this.config.update((config) => config ? {
      ...config, publicProfile: { ...config.publicProfile, [kind === 'logo' ? 'logoUrl' : 'coverImageUrl']: url },
    } : config);
    if (kind === 'logo') this.branding.update(this.tenantId(), url);
  }

  protected async copyLink(): Promise<void> {
    const config = this.config();
    if (!config?.publicProfile.isPublished) return;
    try {
      await navigator.clipboard.writeText(this.publicUrl(config.slug));
      this.notifications.show('success', 'Enlace copiado.');
    } catch {
      this.notifications.show('error', 'No pudimos copiar el enlace. Puedes seleccionarlo y copiarlo manualmente.');
    }
  }

  private save(changes: Partial<UpdateBusinessConfiguration>, section: 'general' | 'contact' | 'hours' | 'policies' | 'public'): void {
    if (this.state() !== 'ready') return;
    const tenantId = this.tenantId();
    const logoVersion = this.logoVersion;
    const bannerVersion = this.bannerVersion;
    this.saving.set(true);
    this.service.get(tenantId).pipe(
      switchMap((latest) => this.service.update(tenantId, { ...configurationRequest(latest), ...changes })),
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: (config) => {
        const current = this.config();
        const merged = current ? {
          ...config,
          publicProfile: {
            ...config.publicProfile,
            logoUrl: logoVersion === this.logoVersion ? config.publicProfile.logoUrl : current.publicProfile.logoUrl,
            coverImageUrl: bannerVersion === this.bannerVersion ? config.publicProfile.coverImageUrl : current.publicProfile.coverImageUrl,
          },
        } : config;
        this.config.set(merged);
        if (logoVersion === this.logoVersion) this.branding.update(tenantId, merged.publicProfile.logoUrl);
        if (section === 'general') this.resetGeneral(config);
        if (section === 'contact') this.resetContact(config);
        if (section === 'hours') this.hours.reset({ timeZone: config.settings.timeZone });
        if (section === 'policies') this.resetPolicies(config);
        this.notifications.show('success', section === 'public'
          ? (config.publicProfile.isPublished ? 'Página publicada.' : 'Página despublicada.')
          : 'Configuración guardada.');
      },
      error: (error: unknown) => this.notifications.show('error', this.errorMessage(error, true)),
    });
  }

  private resetGeneral(config: BusinessConfiguration): void {
    const profile = config.publicProfile;
    this.general.reset({
      name: config.name, slug: config.slug, displayName: profile.displayName,
      description: profile.description ?? '',
    });
  }

  private resetContact(config: BusinessConfiguration): void {
    const profile = config.publicProfile;
    this.contact.reset({
      contactEmail: profile.contactEmail ?? '',
      contactPhone: profile.contactPhone ?? '', address: profile.address ?? '',
    });
  }

  private resetPolicies(config: BusinessConfiguration): void {
    const settings = config.settings;
    this.policies.reset({
      bookingAdvanceLimitDays: settings.bookingAdvanceLimitDays,
      pendingExpirationHours: settings.pendingExpirationHours,
      cancellationMinimumNoticeHours: settings.cancellationMinimumNoticeHours,
      allowCustomerCancellation: settings.allowCustomerCancellation,
      allowCustomerRescheduling: settings.allowCustomerRescheduling,
    });
  }

  private errorMessage(error: unknown, mutation = false): string {
    if (error instanceof ApiError) {
      const code: unknown = error.response.error?.code;
      if (code === 'business_slug_conflict') return 'Ese identificador público ya está en uso. Prueba con otro.';
      if (code === 'time_zone_invalid') return 'La zona horaria no es válida o no está disponible en el servidor.';
      if (code === 'business_slug_invalid') return 'El identificador público no es válido.';
      if (error.kind === 'forbidden') return 'No tienes permiso para realizar esta acción.';
      if (error.kind === 'unauthorized') return 'Tu sesión ya no está disponible. Inicia sesión nuevamente.';
      if (error.kind === 'network' || error.kind === 'server') return mutation
        ? 'No pudimos guardar. El resultado podría ser incierto; recarga la configuración antes de reintentar.'
        : 'No pudimos conectar con el servicio. Inténtalo de nuevo.';
      if (error.kind === 'bad-request' || error.kind === 'unprocessable') return 'Revisa los datos de la configuración e inténtalo de nuevo.';
    }
    return 'No pudimos completar la solicitud. Inténtalo de nuevo.';
  }
}
