import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { distinctUntilChanged, filter, finalize, map, startWith, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import {
  Day, Professional,
  ProfessionalService, ProfessionalServiceAssociation, WeeklyBlock,
} from '../../core/professionals/professional.service';
import { ServiceCatalogService, ServiceDetails } from '../../core/services/service-catalog.service';
import { professionalErrorMessage } from './professional-errors';
import { NotificationService } from '../../core/notifications/notification.service';
import { validTimeBlocks } from './availability-blocks';
import { ImageEditor } from '../../shared/image-editor/image-editor';

type State = 'loading' | 'ready' | 'error';

@Component({
  imports: [FormsModule, RouterLink, ImageEditor],
  templateUrl: './professional-detail-page.html',
  styleUrls: ['./professionals-page.scss', './professional-detail-page.scss'],
})
export class ProfessionalDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ProfessionalService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly contextChanged = new Subject<void>();
  private readonly selectionChanged = new Subject<void>();
  private readonly associationsReloaded = new Subject<void>();

  protected readonly ownAvailability = this.route.snapshot.data['ownAvailability'] === true;
  protected readonly tenantId = signal('');
  protected readonly staffMemberId = signal('');
  protected readonly canManage = computed(() => this.auth.memberships().some((m) =>
    m.tenantId.toLowerCase() === this.tenantId().toLowerCase() && m.status === 'Active'
      && (this.ownAvailability ? m.role === 'Professional' : (m.role === 'Owner' || m.role === 'Administrator'))));
  protected readonly state = signal<State>('loading');
  protected readonly error = signal('');
  protected readonly search = signal('');
  protected readonly section = signal<'general' | 'services' | 'availability'>('general');
  protected readonly associations = signal<ProfessionalServiceAssociation[]>([]);
  protected readonly associationState = signal<State>('loading');
  protected readonly selected = signal<Professional | null>(null);
  protected readonly catalogState = signal<State>('loading');
  protected readonly services = signal<ServiceDetails[]>([]);
  protected readonly weeklyState = signal<State>('loading');
  protected readonly weekly = signal<WeeklyBlock[]>([]);
  protected readonly zone = signal('');
  protected readonly detailError = signal('');
  protected readonly saving = signal(false);
  protected readonly days: { value: Day; label: string }[] = [
    { value: 'Monday', label: 'Lunes' }, { value: 'Tuesday', label: 'Martes' },
    { value: 'Wednesday', label: 'Miércoles' }, { value: 'Thursday', label: 'Jueves' },
    { value: 'Friday', label: 'Viernes' }, { value: 'Saturday', label: 'Sábado' },
    { value: 'Sunday', label: 'Domingo' },
  ];

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.search.set(params.get('q') ?? '');
      if (params.get('section') === 'availability') this.section.set('availability');
    });
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      startWith(null),
      map(() => ({ tenantId: this.route.parent!.snapshot.paramMap.get('tenantId'), staffId: this.ownAvailability ? 'me' : this.route.snapshot.paramMap.get('staffMemberId') })),
      filter((ids): ids is { tenantId: string; staffId: string } => !!ids.tenantId && !!ids.staffId),
      distinctUntilChanged((a, b) => a.tenantId === b.tenantId && a.staffId === b.staffId),
      takeUntilDestroyed(),
    ).subscribe(({ tenantId, staffId }) => {
      this.contextChanged.next();
      this.selectionChanged.next();
      this.tenantId.set(tenantId);
      this.staffMemberId.set(staffId);
      this.selected.set(null);
      this.section.set(this.ownAvailability || this.route.snapshot.queryParamMap.get('section') === 'availability' ? 'availability' : 'general');
      this.detailError.set('');
      if (this.canManage()) this.load();
    });
  }

  protected load(): void {
    if (!this.canManage()) return;
    this.selectionChanged.next();
    this.selected.set(null);
    this.state.set('loading');
    this.error.set('');
    const request = this.ownAvailability
      ? this.api.me(this.tenantId())
      : this.api.get(this.tenantId(), this.staffMemberId());
    request.pipe(
      takeUntil(this.selectionChanged), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (person) => {
        if (!this.ownAvailability && person.id.toLowerCase() !== this.staffMemberId().toLowerCase()) {
          this.error.set('El profesional devuelto no coincide con el solicitado.');
          this.state.set('error');
          return;
        }

        this.selected.set(person);
        this.state.set('ready');
        if (!this.ownAvailability) {
          this.loadAssociations(person.id);
          this.loadCatalog();
        }
        this.loadWeekly();
      },
      error: (error: unknown) => { this.error.set(professionalErrorMessage(error, this.ownAvailability)); this.state.set('error'); },
    });
  }

  protected photoChanged(url: string | null): void {
    this.selected.update((person) => person ? { ...person, photoUrl: url } : null);
  }

  protected loadAssociations(id: string): void {
    this.associationsReloaded.next();
    this.associationState.set('loading');
    this.api.services(this.tenantId(), id).pipe(
      takeUntil(this.associationsReloaded), takeUntil(this.selectionChanged),
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (items) => { this.associations.set(items); this.associationState.set('ready'); },
      error: () => this.associationState.set('error'),
    });
  }

  protected loadCatalog(): void {
    this.catalogState.set('loading');
    this.catalog.list(this.tenantId()).pipe(
      takeUntil(this.selectionChanged), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (items) => { this.services.set(items); this.catalogState.set('ready'); },
      error: () => this.catalogState.set('error'),
    });
  }

  protected isAssigned(serviceId: string): boolean {
    return this.associations().some((item) => item.serviceId === serviceId && item.associationIsActive);
  }

  protected toggleService(service: ServiceDetails): void {
    const person = this.selected();
    if (!person || !this.canManage() || this.saving()) return;
    const associate = !this.isAssigned(service.id);
    this.saving.set(true);
    this.detailError.set('');
    this.api.setService(this.tenantId(), person.id, service.id, associate).pipe(
      takeUntil(this.selectionChanged), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => { this.notifications.show('success', associate ? 'Servicio asociado.' : 'Servicio desasociado.'); this.loadAssociations(person.id); },
      error: (error: unknown) => { this.notifications.show('error', professionalErrorMessage(error)); this.loadAssociations(person.id); },
    });
  }

  protected loadWeekly(): void {
    const person = this.selected();
    if (!person) return;
    this.weeklyState.set('loading');
    this.api.weekly(this.tenantId(), person.id).pipe(
      takeUntil(this.selectionChanged), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (schedule) => {
        this.zone.set(schedule.timeZone);
        this.weekly.set(schedule.blocks.map(({ dayOfWeek, startTime, endTime }) => ({
          dayOfWeek, startTime, endTime,
        })));
        this.weeklyState.set('ready');
      },
      error: () => this.weeklyState.set('error'),
    });
  }

  protected addBlock(): void {
    this.weekly.update((blocks) => [...blocks, { dayOfWeek: 'Monday', startTime: '', endTime: '' }]);
  }
  protected removeBlock(index: number): void {
    this.weekly.update((blocks) => blocks.filter((_, i) => i !== index));
  }
  protected saveWeekly(): void {
    const person = this.selected();
    if (!person || !person.isActive || person.membershipStatus !== 'Active'
      || this.saving() || !this.canManage()) return;
    const blocks = this.weekly();
    if (!validTimeBlocks(blocks, (block) => block.dayOfWeek)) {
      this.detailError.set('Revisa los bloques: deben tener horarios válidos, no solaparse y terminar el mismo día. Máximo 100 bloques.');
      return;
    }
    this.detailError.set('');
    this.saving.set(true);
    this.api.saveWeekly(this.tenantId(), person.id, blocks).pipe(
      takeUntil(this.selectionChanged), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => { this.notifications.show('success', 'Disponibilidad semanal guardada. Revisa las reservas existentes.'); this.loadWeekly(); },
      error: (error: unknown) => this.notifications.show('error', professionalErrorMessage(error)),
    });
  }

}
