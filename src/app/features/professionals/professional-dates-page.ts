import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { distinctUntilChanged, filter, finalize, map, startWith, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { AvailabilityDayOverride, OverrideResult, Professional, ProfessionalService, TimeBlock } from '../../core/professionals/professional.service';
import { validTimeBlocks } from './availability-blocks';
import { professionalErrorMessage } from './professional-errors';

type State = 'loading' | 'ready' | 'error';

@Component({
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './professional-dates-page.html',
  styleUrls: ['./professionals-page.scss', './professional-detail-page.scss'],
})
export class ProfessionalDatesPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ProfessionalService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly contextChanged = new Subject<void>();
  private readonly dateChanged = new Subject<void>();
  protected readonly ownAvailability = this.route.snapshot.data['ownAvailability'] === true;
  protected readonly tenantId = signal('');
  protected readonly staffId = signal('');
  protected readonly search = signal('');
  protected readonly canManage = computed(() => this.auth.memberships().some((m) =>
    m.tenantId.toLowerCase() === this.tenantId().toLowerCase() && m.status === 'Active'
      && (this.ownAvailability ? m.role === 'Professional' : (m.role === 'Owner' || m.role === 'Administrator'))));
  protected readonly person = signal<Professional | null>(null);
  protected readonly state = signal<State>('loading');
  protected readonly dateState = signal<State>('loading');
  protected readonly error = signal('');
  protected readonly dateError = signal('');
  protected readonly zone = signal('');
  protected readonly current = signal<AvailabilityDayOverride | null>(null);
  protected readonly blocks = signal<TimeBlock[]>([]);
  protected readonly result = signal<OverrideResult | null>(null);
  protected readonly saving = signal(false);
  protected readonly confirmingDelete = signal(false);
  protected date = '';

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => this.search.set(params.get('q') ?? ''));
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      startWith(null),
      map(() => ({ tenantId: this.route.parent!.snapshot.paramMap.get('tenantId'), staffId: this.ownAvailability ? 'me' : this.route.snapshot.paramMap.get('staffMemberId') })),
      filter((ids): ids is { tenantId: string; staffId: string } => !!ids.tenantId && !!ids.staffId),
      distinctUntilChanged((a, b) => a.tenantId === b.tenantId && a.staffId === b.staffId),
      takeUntilDestroyed(),
    ).subscribe(({ tenantId, staffId }) => {
      this.contextChanged.next();
      this.dateChanged.next();
      this.tenantId.set(tenantId);
      this.staffId.set(staffId);
      this.person.set(null);
      this.current.set(null);
      this.result.set(null);
      this.date = '';
      if (this.canManage()) this.loadPerson();
    });
  }

  protected loadPerson(): void {
    if (!this.canManage()) return;
    this.state.set('loading');
    this.error.set('');
    const request = this.ownAvailability
      ? this.api.me(this.tenantId())
      : this.api.get(this.tenantId(), this.staffId());
    request.pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (person) => {
        if (!this.ownAvailability && person.id.toLowerCase() !== this.staffId().toLowerCase()) {
          this.error.set('El profesional devuelto no coincide con el solicitado.');
          this.state.set('error');
          return;
        }
        this.staffId.set(person.id);
        this.person.set(person);
        this.api.weekly(this.tenantId(), person.id).pipe(
          takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
        ).subscribe({
          next: (schedule) => {
            this.zone.set(schedule.timeZone);
            const parts = new Intl.DateTimeFormat('en-CA', {
              timeZone: schedule.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
            }).formatToParts(new Date());
            const part = (type: string) => parts.find((item) => item.type === type)?.value;
            this.date = `${part('year')}-${part('month')}-${part('day')}`;
            this.state.set('ready');
            this.loadDate();
          },
          error: (error: unknown) => { this.error.set(professionalErrorMessage(error, this.ownAvailability)); this.state.set('error'); },
        });
      },
      error: (error: unknown) => { this.error.set(professionalErrorMessage(error)); this.state.set('error'); },
    });
  }

  protected loadDate(): void {
    if (!this.person() || !this.canManage() || this.saving()) return;
    this.dateChanged.next();
    this.current.set(null);
    this.blocks.set([]);
    this.result.set(null);
    this.confirmingDelete.set(false);
    const parsed = Date.parse(`${this.date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.date) || !Number.isFinite(parsed)
      || new Date(parsed).toISOString().slice(0, 10) !== this.date
      || this.date < '0001-01-01' || this.date === '9999-12-31') {
      this.dateError.set('Selecciona una fecha válida.');
      this.dateState.set('error');
      return;
    }
    this.dateError.set('');
    this.dateState.set('loading');
    this.api.overrides(this.tenantId(), this.staffId(), this.date).pipe(
      takeUntil(this.dateChanged), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (items) => {
        const item = items[0] ?? null;
        this.current.set(item);
        this.blocks.set(item ? item.blocks.map(({ startTime, endTime }) => ({ startTime, endTime })) : []);
        this.dateState.set('ready');
      },
      error: (error: unknown) => { this.dateError.set(professionalErrorMessage(error)); this.dateState.set('error'); },
    });
  }

  protected addBlock(): void {
    this.blocks.update((blocks) => [...blocks, { startTime: '', endTime: '' }]);
  }

  protected removeBlock(index: number): void {
    this.blocks.update((blocks) => blocks.filter((_, i) => i !== index));
  }

  protected save(): void {
    const person = this.person();
    if (!person || !person.isActive || person.membershipStatus !== 'Active' || !this.canManage()
      || this.saving() || this.dateState() !== 'ready') return;
    if (!validTimeBlocks(this.blocks())) {
      this.dateError.set('Revisa los bloques: deben tener horarios válidos, no solaparse y terminar el mismo día. Máximo 100 bloques.');
      return;
    }
    this.dateError.set('');
    this.saving.set(true);
    this.api.saveOverride(this.tenantId(), person.id, this.date, this.blocks()).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)),
    ).subscribe({
      next: (result) => {
        this.current.set(result.override);
        this.blocks.set(result.override.blocks.map(({ startTime, endTime }) => ({ startTime, endTime })));
        this.result.set(result);
        this.notifications.show(result.potentiallyAffectedBookingCount ? 'warning' : 'success',
          `Horario por fecha guardado. Reservas potencialmente afectadas: ${result.potentiallyAffectedBookingCount}. No se modificó ninguna reserva.`,
          result.potentiallyAffectedBookingCount ? 0 : undefined);
      },
      error: (error: unknown) => { this.dateError.set(professionalErrorMessage(error)); },
    });
  }

  protected remove(): void {
    const person = this.person();
    const item = this.current();
    if (!person || !person.isActive || person.membershipStatus !== 'Active' || !item
      || !this.canManage() || this.saving() || !this.confirmingDelete()) return;
    this.saving.set(true);
    this.api.deleteOverride(this.tenantId(), person.id, item.id).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => {
        this.current.set(null);
        this.blocks.set([]);
        this.result.set(null);
        this.confirmingDelete.set(false);
        this.dateError.set('');
        this.notifications.show('success', 'Horario por fecha eliminado. Se aplica el horario semanal; no se modificó ninguna reserva.');
      },
      error: (error: unknown) => this.dateError.set(professionalErrorMessage(error)),
    });
  }
}
