import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { distinctUntilChanged, filter, finalize, map, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ServiceCatalogService, ServiceDetails } from '../../core/services/service-catalog.service';
import { LoadingLabel } from '../../shared/loading/loading-label';
import { Skeleton } from '../../shared/loading/skeleton';
import { serviceErrorMessage } from './service-errors';

@Component({
  imports: [RouterLink, LoadingLabel, Skeleton],
  templateUrl: './services-page.html',
  styleUrl: './services.scss',
})
export class ServicesPage {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly contextChanged = new Subject<void>();
  private readonly reloaded = new Subject<void>();
  protected readonly tenantId = signal('');
  protected readonly canManage = computed(() => this.auth.memberships().some((membership) =>
    membership.tenantId.toLowerCase() === this.tenantId().toLowerCase()
      && membership.status === 'Active'
      && (membership.role === 'Owner' || membership.role === 'Administrator'),
  ));
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly services = signal<ServiceDetails[]>([]);
  protected readonly search = signal('');
  protected readonly filtered = computed(() => {
    const query = this.search().trim().toLocaleLowerCase('es');
    return this.services().filter((service) => service.name.toLocaleLowerCase('es').includes(query));
  });
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly success = signal('');
  protected readonly confirming = signal<string | null>(null);
  protected readonly saving = signal<string | null>(null);

  constructor() {
    this.route.parent!.paramMap.pipe(
      map((params) => params.get('tenantId')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((id) => {
      this.contextChanged.next();
      this.tenantId.set(id);
      this.services.set([]);
      this.search.set('');
      this.confirming.set(null);
      this.error.set('');
      this.actionError.set('');
      this.success.set('');
      if (this.canManage()) this.load();
    });
  }

  protected load(): void {
    if (!this.canManage()) return;
    this.reloaded.next();
    this.state.set('loading');
    this.error.set('');
    this.catalog.list(this.tenantId()).pipe(
      takeUntil(this.reloaded), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (services) => { this.services.set(services); this.state.set('ready'); },
      error: (error: unknown) => { this.error.set(serviceErrorMessage(error)); this.state.set('error'); },
    });
  }

  protected setActive(service: ServiceDetails): void {
    if (this.saving() || !this.canManage()) return;
    this.saving.set(service.id);
    this.actionError.set('');
    this.success.set('');
    this.catalog.setActive(this.tenantId(), service.id, !service.isActive).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(null)),
    ).subscribe({
      next: () => {
        this.confirming.set(null);
        this.success.set(service.isActive ? 'Servicio desactivado.' : 'Servicio activado.');
        this.load();
      },
      error: (error: unknown) => {
        this.actionError.set(serviceErrorMessage(error));
        this.confirming.set(null);
        this.load();
      },
    });
  }

  protected formatPrice(service: ServiceDetails): string {
    return `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 }).format(service.price)} ${service.currency}`;
  }

  protected updateSearch(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.search.set(event.target.value);
  }
}
