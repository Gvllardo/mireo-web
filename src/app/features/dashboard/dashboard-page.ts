import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { distinctUntilChanged, filter, finalize, interval, map, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Booking, BookingService, BookingStatus, PendingBookingChange, Professional } from '../../core/bookings/booking.service';
import { BusinessService } from '../../core/businesses/business.service';
import { ApiError } from '../../core/http/api-error';
import { LoadingLabel } from '../../shared/loading/loading-label';
import { Skeleton } from '../../shared/loading/skeleton';
import { NotificationService } from '../../core/notifications/notification.service';
import { BookingDetail } from '../../shared/booking-detail/booking-detail';
import { ImageDisplay } from '../../shared/image-display/image-display';
import { BusinessBrandingService } from '../../core/images/business-branding.service';

type LoadState = 'loading' | 'ready' | 'error';

@Component({
  imports: [RouterLink, Skeleton, LoadingLabel, BookingDetail, ImageDisplay],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly businesses = inject(BusinessService);
  private readonly service = inject(BookingService);
  private readonly notifications = inject(NotificationService);
  protected readonly branding = inject(BusinessBrandingService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly tenantChanged = new Subject<void>();
  private readonly bookingsReloaded = new Subject<void>();
  private readonly pendingReloaded = new Subject<void>();
  private readonly changesReloaded = new Subject<void>();
  protected readonly tenantId = signal('');
  protected readonly business = computed(() => this.auth.memberships().find(
    (item) => item.tenantId.toLowerCase() === this.tenantId().toLowerCase(),
  ));
  protected readonly canManage = computed(() => {
    const role = this.business()?.role;
    return role === 'Owner' || role === 'Administrator';
  });
  protected readonly zone = signal<string | null>(null);
  protected readonly zoneState = signal<LoadState>('loading');
  protected readonly bookingsState = signal<LoadState>('loading');
  protected readonly pendingState = signal<LoadState>('loading');
  protected readonly professionalsState = signal<LoadState>('loading');
  protected readonly changesState = signal<LoadState>('loading');
  protected readonly bookings = signal<Booking[]>([]);
  protected readonly pending = signal<Booking[]>([]);
  protected readonly professionals = signal<Professional[]>([]);
  protected readonly pendingChanges = signal<PendingBookingChange[]>([]);
  protected readonly selected = signal<Booking | null>(null);
  protected readonly now = signal(new Date());
  protected readonly resolving = signal<string | null>(null);
  protected readonly confirmation = signal<string | null>(null);
  protected readonly today = computed(() => {
    const zone = this.zone();
    if (!zone) return [];
    const date = this.dayKey(this.now(), zone);
    return this.bookings().filter((booking) => this.dayKey(new Date(booking.startAt), zone) === date)
      .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  });
  protected readonly nextBooking = computed(() => this.today().find(
    (booking) => (booking.status === 'Pending' || booking.status === 'Confirmed')
      && Date.parse(booking.startAt) >= this.now().getTime(),
  ));
  protected readonly dateLabel = computed(() => this.zone()
    ? new Intl.DateTimeFormat('es', { dateStyle: 'full', timeZone: this.zone()! }).format(this.now())
    : '');
  protected readonly greeting = computed(() => {
    const zone = this.zone();
    if (!zone) return 'Hola';
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(this.now()));
    return hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
  });

  constructor() {
    this.route.parent!.paramMap.pipe(
      map((params) => params.get('tenantId')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((id) => {
      this.tenantChanged.next();
      this.tenantId.set(id);
      this.zone.set(null);
      this.bookings.set([]);
      this.pending.set([]);
      this.pendingChanges.set([]);
      this.professionals.set([]);
      this.selected.set(null);
      this.confirmation.set(null);
      this.now.set(new Date());
      this.loadZone();
      if (this.canManage()) {
        this.loadProfessionals();
      } else {
        this.loadOwnProfessional();
      }
      this.loadPending();
    });
    interval(60_000).pipe(takeUntilDestroyed()).subscribe(() => {
      const zone = this.zone();
      const previousDay = zone ? this.dayKey(this.now(), zone) : null;
      this.now.set(new Date());
      if (zone && previousDay !== this.dayKey(this.now(), zone)) this.loadBookings();
    });
  }

  protected loadZone(): void {
    this.zoneState.set('loading');
    const request = this.canManage()
      ? this.businesses.configuration(this.tenantId()).pipe(map((business) => business.settings.timeZone))
      : this.businesses.timeZone(this.tenantId()).pipe(map((business) => business.timeZone));
    request.pipe(
      takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (timeZone) => {
        try {
          if (!timeZone) throw new RangeError('Missing business time zone');
          new Intl.DateTimeFormat('es', { timeZone }).format();
          this.zone.set(timeZone);
          this.zoneState.set('ready');
          this.loadBookings();
        } catch {
          this.zone.set(null);
          this.zoneState.set('error');
        }
      },
      error: () => { this.zone.set(null); this.zoneState.set('error'); },
    });
  }

  protected loadBookings(background = false): void {
    const zone = this.zone();
    if (!zone) return;
    this.bookingsReloaded.next();
    if (!background) this.bookingsState.set('loading');
    this.service.bookings(this.tenantId(), undefined, this.dayKey(this.now(), zone)).pipe(
      takeUntil(this.bookingsReloaded), takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (bookings) => {
        this.bookings.set(bookings);
        const selected = this.selected();
        const updated = selected && bookings.find((item) => item.id === selected.id);
        if (updated) this.selected.set(updated);
        this.bookingsState.set('ready');
      },
      error: () => this.bookingsState.set('error'),
    });
  }

  protected loadPending(background = false): void {
    this.pendingReloaded.next();
    if (this.canManage()) {
      this.changesReloaded.next();
      this.changesState.set('loading');
    }
    if (!background) this.pendingState.set('loading');
    this.service.bookings(this.tenantId(), 'Pending').pipe(
      takeUntil(this.pendingReloaded), takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (bookings) => {
        this.pending.set(bookings);
        const selected = this.selected();
        const updated = selected && bookings.find((item) => item.id === selected.id);
        if (updated) this.selected.set(updated);
        this.pendingState.set('ready');
        if (this.canManage()) this.loadPendingChanges(bookings);
      },
      error: () => {
        this.pendingState.set('error');
        if (this.canManage()) this.changesState.set('error');
      },
    });
  }

  protected loadPendingChanges(pending = this.pending()): void {
    this.changesReloaded.next();
    this.changesState.set('loading');
    this.service.pendingCustomerChanges(this.tenantId(), pending).pipe(
      takeUntil(this.changesReloaded), takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (changes) => { this.pendingChanges.set(changes); this.changesState.set('ready'); },
      error: () => this.changesState.set('error'),
    });
  }

  protected retryChanges(): void {
    if (this.pendingState() === 'error') this.loadPending();
    else this.loadPendingChanges();
  }

  protected refresh(booking: Booking | null): void {
    if (booking) this.selected.set(booking);
    else {
      const selected = this.selected();
      if (selected) {
        this.service.booking(this.tenantId(), selected.id).pipe(
          takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
        ).subscribe({
          next: (updated) => {
            if (this.selected()?.id === updated.id) this.selected.set(updated);
          },
          error: () => this.notifications.show('error', 'No pudimos actualizar el detalle de la reserva.'),
        });
      }
    }
    this.loadBookings(true);
    this.loadPending(true);
  }

  protected loadProfessionals(): void {
    this.professionalsState.set('loading');
    this.service.professionals(this.tenantId()).pipe(
      takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (professionals) => { this.professionals.set(professionals); this.professionalsState.set('ready'); },
      error: () => this.professionalsState.set('error'),
    });
  }

  protected loadOwnProfessional(): void {
    this.professionalsState.set('loading');
    this.service.ownProfessional(this.tenantId()).pipe(
      takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (professional) => { this.professionals.set([professional]); this.professionalsState.set('ready'); },
      error: () => this.professionalsState.set('error'),
    });
  }

  protected professionalPhoto(id: string): string | null {
    return this.professionals().find((person) => person.id === id)?.photoUrl ?? null;
  }

  protected resolve(booking: Booking, action: 'approve' | 'reject'): void {
    if (this.resolving() || !this.canManage()) return;
    this.resolving.set(booking.id);
    this.service.resolve(this.tenantId(), booking.id, action).pipe(
      takeUntil(this.tenantChanged),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.resolving.set(null)),
    ).subscribe({
      next: () => {
        this.confirmation.set(null);
        this.notifications.show('success', action === 'approve' ? 'Reserva aprobada.' : 'Solicitud rechazada.');
        this.loadBookings();
        this.loadPending();
      },
      error: (error: unknown) => {
        this.notifications.show('error', error instanceof ApiError && error.kind === 'conflict'
          ? 'La solicitud cambió o ya no está disponible. Actualiza la información e inténtalo de nuevo.'
          : 'No pudimos completar la acción. Revisa tu conexión y tus permisos e inténtalo de nuevo.');
        this.loadBookings();
        this.loadPending();
      },
    });
  }

  protected professionalName(id: string): string | null {
    return this.professionals().find((person) => person.id === id)?.displayName ?? null;
  }

  protected formatTime(value: string, withDate = false): string {
    return new Intl.DateTimeFormat('es', {
      timeZone: this.zone() ?? 'UTC',
      ...(withDate ? { dateStyle: 'medium' as const, timeStyle: 'short' as const } : { hour: '2-digit' as const, minute: '2-digit' as const }),
    }).format(new Date(value));
  }

  protected statusLabel(status: BookingStatus): string {
    const labels: Record<BookingStatus, string> = {
      Pending: 'Pendiente', Confirmed: 'Confirmada', Rejected: 'Rechazada',
      Cancelled: 'Cancelada', Expired: 'Vencida', Completed: 'Completada', NoShow: 'No asistió',
    };
    return labels[status];
  }

  private dayKey(date: Date, zone: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  }
}
