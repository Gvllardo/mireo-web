import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { distinctUntilChanged, filter, finalize, map, startWith, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { AvailabilityException, ExceptionRequest, ExceptionResult, ExceptionType, Professional, ProfessionalService } from '../../core/professionals/professional.service';
import { professionalErrorMessage } from './professional-errors';

type State = 'loading' | 'ready' | 'error';

@Component({
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './professional-exceptions-page.html',
  styleUrls: ['./professionals-page.scss', './professional-detail-page.scss', './professional-exceptions-page.scss'],
})
export class ProfessionalExceptionsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ProfessionalService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly contextChanged = new Subject<void>();
  private readonly reloaded = new Subject<void>();

  protected readonly ownAvailability = this.route.snapshot.data['ownAvailability'] === true;
  protected readonly tenantId = signal('');
  protected readonly staffId = signal('');
  protected readonly search = signal('');
  protected readonly canManage = computed(() => this.auth.memberships().some((m) =>
    m.tenantId.toLowerCase() === this.tenantId().toLowerCase() && m.status === 'Active'
      && (this.ownAvailability ? m.role === 'Professional' : (m.role === 'Owner' || m.role === 'Administrator'))));
  protected readonly person = signal<Professional | null>(null);
  protected readonly state = signal<State>('loading');
  protected readonly error = signal('');
  protected readonly exceptionsState = signal<State>('loading');
  protected readonly exceptionsError = signal('');
  protected readonly exceptions = signal<AvailabilityException[]>([]);
  protected readonly result = signal<ExceptionResult | null>(null);
  protected readonly saving = signal(false);
  protected readonly confirmingDelete = signal<string | null>(null);
  protected readonly mode = signal<'list' | 'form'>('list');
  protected readonly formError = signal('');
  protected readonly rangeError = signal('');
  protected editing: AvailabilityException | null = null;
  protected fromDate = '';
  protected toDate = '';
  protected exceptionType: ExceptionType = 'Block';
  protected startAt = '';
  protected endAt = '';
  protected reason = '';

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
      this.tenantId.set(tenantId);
      this.staffId.set(staffId);
      this.person.set(null);
      this.result.set(null);
      this.mode.set('list');
      this.confirmingDelete.set(null);
      this.formError.set('');
      this.rangeError.set('');
      const now = new Date();
      this.fromDate = now.toISOString().slice(0, 10);
      this.toDate = new Date(now.getTime() + 90 * 86400000).toISOString().slice(0, 10);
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
        this.state.set('ready');
        this.loadExceptions();
      },
      error: (error: unknown) => { this.error.set(professionalErrorMessage(error, this.ownAvailability)); this.state.set('error'); },
    });
  }

  protected loadExceptions(): void {
    if (!this.person() || !this.canManage()) return;
    this.reloaded.next();
    const from = Date.parse(`${this.fromDate}T00:00:00Z`);
    const to = Date.parse(`${this.toDate}T00:00:00Z`) + 86400000;
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 366 * 86400000) {
      this.rangeError.set('Selecciona un intervalo de fechas válido de hasta 366 días.');
      return;
    }
    this.rangeError.set('');
    this.exceptionsState.set('loading');
    this.exceptionsError.set('');
    this.api.exceptions(this.tenantId(), this.staffId(), new Date(from).toISOString(), new Date(to).toISOString()).pipe(
      takeUntil(this.reloaded), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (items) => { this.exceptions.set(items); this.exceptionsState.set('ready'); },
      error: (error: unknown) => { this.exceptionsError.set(professionalErrorMessage(error)); this.exceptionsState.set('error'); },
    });
  }

  protected openForm(item: AvailabilityException | null): void {
    if (this.saving()) return;
    this.editing = item;
    this.exceptionType = item?.type ?? 'Block';
    this.startAt = item ? new Date(item.startAt).toISOString().slice(0, 23) : '';
    this.endAt = item ? new Date(item.endAt).toISOString().slice(0, 23) : '';
    this.reason = item?.reason ?? '';
    this.formError.set('');
    this.result.set(null);
    this.mode.set('form');
  }

  protected save(): void {
    const person = this.person();
    if (!person || !person.isActive || person.membershipStatus !== 'Active' || this.saving() || !this.canManage()) return;
    const start = Date.parse(`${this.startAt}Z`);
    const end = Date.parse(`${this.endAt}Z`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || this.reason.length > 500) {
      this.formError.set('Ingresa fechas y horas UTC válidas, con término posterior al inicio y motivo de hasta 500 caracteres.');
      return;
    }
    const existing = this.editing;
    const request: ExceptionRequest = {
      type: this.exceptionType,
      startAt: existing && this.startAt === new Date(existing.startAt).toISOString().slice(0, 23)
        ? existing.startAt : new Date(start).toISOString(),
      endAt: existing && this.endAt === new Date(existing.endAt).toISOString().slice(0, 23)
        ? existing.endAt : new Date(end).toISOString(),
      reason: this.reason.trim() || null,
    };
    this.formError.set('');
    this.saving.set(true);
    this.api.saveException(this.tenantId(), person.id, request, existing?.id).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)),
    ).subscribe({
      next: (result) => {
        this.mode.set('list');
        this.result.set(result);
        this.loadExceptions();
        const count = result.potentiallyAffectedBookingCount;
        this.notifications.show(count ? 'warning' : 'success',
          `Excepción guardada. Reservas potencialmente afectadas: ${count}. No se modificó ninguna reserva.`, count ? 0 : undefined);
      },
      error: (error: unknown) => this.notifications.show('error', professionalErrorMessage(error)),
    });
  }

  protected remove(item: AvailabilityException): void {
    const person = this.person();
    if (!person || !person.isActive || person.membershipStatus !== 'Active' || this.saving() || !this.canManage()) return;
    this.saving.set(true);
    this.api.deleteException(this.tenantId(), person.id, item.id).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => {
        this.confirmingDelete.set(null);
        this.result.set(null);
        this.loadExceptions();
        this.notifications.show('success', 'Excepción eliminada. No se modificó ninguna reserva.');
      },
      error: (error: unknown) => this.notifications.show('error', professionalErrorMessage(error)),
    });
  }
}
