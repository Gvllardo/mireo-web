import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { distinctUntilChanged, filter, finalize, interval, map, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Booking, BookingAction, BookingChangeRequest, BookingService, BookingStatus, Professional } from '../../core/bookings/booking.service';
import { BusinessService } from '../../core/businesses/business.service';
import { NotificationService } from '../../core/notifications/notification.service';

type State = 'loading' | 'ready' | 'error';
type Resolution = { kind: 'booking'; action: BookingAction } |
  { kind: 'change'; action: 'approve' | 'reject'; changeId: string };

@Component({
  templateUrl: './agenda-page.html',
  styleUrl: './agenda-page.scss',
})
export class AgendaPage {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly businesses = inject(BusinessService);
  private readonly service = inject(BookingService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly tenantChanged = new Subject<void>();
  private readonly bookingsReloaded = new Subject<void>();
  private readonly selectionChanged = new Subject<void>();
  private readonly changesReloaded = new Subject<void>();

  protected readonly tenantId = signal('');
  protected readonly canManage = computed(() => {
    const role = this.auth.memberships().find((item) =>
      item.tenantId.toLowerCase() === this.tenantId().toLowerCase())?.role;
    return role === 'Owner' || role === 'Administrator';
  });
  protected readonly zone = signal('UTC');
  protected readonly zoneState = signal<State>('loading');
  protected readonly bookingsState = signal<State>('loading');
  protected readonly professionalsState = signal<State>('loading');
  protected readonly changesState = signal<State>('ready');
  protected readonly bookings = signal<Booking[]>([]);
  protected readonly professionals = signal<Professional[]>([]);
  protected readonly changes = signal<BookingChangeRequest[]>([]);
  protected readonly selected = signal<Booking | null>(null);
  protected readonly date = signal('');
  protected readonly view = signal<'day' | 'week'>('week');
  protected readonly status = signal<BookingStatus | ''>('');
  protected readonly professional = signal('');
  protected readonly resolution = signal<Resolution | null>(null);
  protected readonly reason = signal('');
  protected readonly saving = signal(false);
  protected readonly now = signal(Date.now());
  protected readonly actionError = signal('');
  protected readonly statuses: BookingStatus[] = ['Pending', 'Confirmed', 'Rejected', 'Cancelled', 'Expired', 'Completed', 'NoShow'];
  protected readonly days = computed(() => {
    const date = this.date();
    if (!date) return [];
    const anchor = new Date(`${date}T12:00:00Z`);
    if (Number.isNaN(anchor.getTime())) return [];
    if (this.view() === 'week') anchor.setUTCDate(anchor.getUTCDate() - (anchor.getUTCDay() + 6) % 7);
    return Array.from({ length: this.view() === 'week' ? 7 : 1 }, (_, index) => {
      const day = new Date(anchor);
      day.setUTCDate(day.getUTCDate() + index);
      return day.toISOString().slice(0, 10);
    });
  });
  protected readonly visible = computed(() => {
    const days = new Set(this.days());
    return this.bookings().filter((booking) =>
      days.has(this.dayKey(new Date(booking.startAt))) &&
      (!this.status() || booking.status === this.status()) &&
      (!this.professional() || booking.staffMemberId === this.professional()))
      .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  });

  constructor() {
    this.route.parent!.paramMap.pipe(
      map((params) => params.get('tenantId')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((id) => {
      this.tenantChanged.next();
      this.selectionChanged.next();
      this.tenantId.set(id);
      this.bookings.set([]);
      this.professionals.set([]);
      this.selected.set(null);
      this.resolution.set(null);
      this.actionError.set('');
      this.status.set('');
      this.professional.set('');
      this.zone.set('UTC');
      this.today();
      if (this.canManage()) {
        this.loadZone();
        this.loadProfessionals();
      } else {
        this.zoneState.set('loading');
        this.professionalsState.set('ready');
      }
      this.loadBookings();
    });
    interval(30_000).pipe(takeUntilDestroyed()).subscribe(() => this.now.set(Date.now()));
  }

  protected today(): void {
    this.date.set(this.dayKey(new Date()));
  }

  protected move(amount: number): void {
    const date = new Date(`${this.date()}T12:00:00Z`);
    if (Number.isNaN(date.getTime())) return;
    date.setUTCDate(date.getUTCDate() + amount * (this.view() === 'week' ? 7 : 1));
    this.date.set(date.toISOString().slice(0, 10));
  }

  protected loadZone(): void {
    this.zoneState.set('loading');
    const staffId = this.bookings()[0]?.staffMemberId;
    if (!this.canManage() && !staffId) {
      this.zoneState.set('error');
      return;
    }
    const request = this.canManage()
      ? this.businesses.configuration(this.tenantId()).pipe(map((business) => business.settings.timeZone))
      : this.service.professionalTimeZone(this.tenantId(), staffId!).pipe(map((result) => result.timeZone));
    request.pipe(
      takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (timeZone) => {
        try {
          new Intl.DateTimeFormat('es', { timeZone }).format();
          this.zone.set(timeZone);
          this.zoneState.set('ready');
          this.today();
        } catch {
          this.zoneState.set('error');
        }
      },
      error: () => this.zoneState.set('error'),
    });
  }

  protected loadBookings(): void {
    this.bookingsReloaded.next();
    this.bookingsState.set('loading');
    this.service.bookings(this.tenantId()).pipe(
      takeUntil(this.bookingsReloaded), takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (bookings) => {
        this.bookings.set(bookings);
        if (!this.canManage() && this.zoneState() !== 'ready') this.loadZone();
        const selected = this.selected();
        if (selected) this.selected.set(bookings.find((item) => item.id === selected.id) ?? null);
        this.bookingsState.set('ready');
      },
      error: () => {
        this.bookingsState.set('error');
        if (!this.canManage()) this.zoneState.set('error');
      },
    });
  }

  protected loadProfessionals(): void {
    this.professionalsState.set('loading');
    this.service.professionals(this.tenantId()).pipe(
      takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (people) => { this.professionals.set(people); this.professionalsState.set('ready'); },
      error: () => this.professionalsState.set('error'),
    });
  }

  protected select(booking: Booking | null): void {
    if (this.saving()) return;
    this.selectionChanged.next();
    this.selected.set(booking);
    this.resolution.set(null);
    this.actionError.set('');
    this.changes.set([]);
    if (booking) this.loadChanges();
  }

  protected loadChanges(): void {
    const booking = this.selected();
    if (!booking) return;
    this.changesReloaded.next();
    this.changesState.set('loading');
    this.service.changes(this.tenantId(), booking.id).pipe(
      takeUntil(this.changesReloaded), takeUntil(this.selectionChanged),
      takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (changes) => { this.changes.set(changes); this.changesState.set('ready'); },
      error: () => this.changesState.set('error'),
    });
  }

  protected canAct(booking: Booking, action: BookingAction): boolean {
    if (action === 'approve' || action === 'reject') return this.canManage() && booking.status === 'Pending';
    if (action === 'cancel') return this.canManage() && (booking.status === 'Pending' || booking.status === 'Confirmed');
    return booking.status === 'Confirmed' &&
      this.now() >= Date.parse(action === 'complete' ? booking.endAt : booking.startAt);
  }

  protected prepare(resolution: Resolution): void {
    this.resolution.set(resolution);
    this.reason.set('');
    this.actionError.set('');
  }

  protected submit(): void {
    const booking = this.selected();
    const resolution = this.resolution();
    if (!booking || !resolution || this.saving()) return;
    if (resolution.kind === 'booking' && !this.canAct(booking, resolution.action)) return;
    if (resolution.kind === 'change' && (!this.canManage() || !this.changes().some((change) =>
      change.id === resolution.changeId && change.status === 'Pending' && change.requestedByType === 'Customer'))) return;
    const reason = this.reason().trim();
    if (resolution.kind === 'booking' && resolution.action === 'cancel' && !reason) {
      this.actionError.set('Indica el motivo de la cancelación.');
      return;
    }
    this.actionError.set('');
    this.saving.set(true);
    const request = resolution.kind === 'booking'
      ? this.service.act(this.tenantId(), booking.id, resolution.action, reason)
      : this.service.resolveChange(this.tenantId(), booking.id, resolution.changeId, resolution.action);
    request.pipe(
      takeUntil(this.selectionChanged), takeUntil(this.tenantChanged),
      takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => {
        this.resolution.set(null);
        this.notifications.show('success', 'Los cambios se guardaron correctamente.');
        this.loadBookings();
        this.loadChanges();
      },
      error: () => {
        this.notifications.show('error', 'No pudimos guardar los cambios. La reserva puede haber cambiado; actualiza e inténtalo de nuevo.');
        this.loadBookings();
        this.loadChanges();
      },
    });
  }

  protected name(id: string): string {
    return this.professionals().find((person) => person.id === id)?.displayName ??
      (this.canManage() ? 'Profesional no disponible' : 'Profesional asignado');
  }

  protected format(value: string, withDate = false): string {
    return new Intl.DateTimeFormat('es', {
      timeZone: this.zone(),
      ...(withDate ? { dateStyle: 'medium', timeStyle: 'short' } : { hour: '2-digit', minute: '2-digit' }),
    }).format(new Date(value));
  }

  protected dayLabel(day: string): string {
    return new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
      .format(new Date(`${day}T12:00:00Z`));
  }

  protected dayBookings(day: string): Booking[] {
    return this.visible().filter((booking) => this.dayKey(new Date(booking.startAt)) === day);
  }

  protected statusLabel(status: BookingStatus): string {
    const labels: Record<BookingStatus, string> = {
      Pending: 'Pendiente', Confirmed: 'Confirmada', Rejected: 'Rechazada', Cancelled: 'Cancelada',
      Expired: 'Vencida', Completed: 'Completada', NoShow: 'No asistió',
    };
    return labels[status];
  }

  protected changeStatusLabel(status: BookingChangeRequest['status']): string {
    const labels: Record<BookingChangeRequest['status'], string> = {
      Pending: 'Pendiente', Accepted: 'Aceptada', Applied: 'Aplicada',
      Rejected: 'Rechazada', Expired: 'Vencida', Failed: 'Fallida',
    };
    return labels[status];
  }

  protected actionLabel(resolution: Resolution): string {
    if (resolution.kind === 'change') return resolution.action === 'approve' ? 'Aprobar cambio' : 'Rechazar cambio';
    const labels: Record<BookingAction, string> = {
      approve: 'Aprobar reserva', reject: 'Rechazar reserva', cancel: 'Cancelar reserva',
      complete: 'Marcar completada', 'no-show': 'Registrar inasistencia',
    };
    return labels[resolution.action];
  }

  private dayKey(date: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: this.zone(), year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
  }
}
