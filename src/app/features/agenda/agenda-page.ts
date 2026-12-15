import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { distinctUntilChanged, filter, interval, map, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Booking, BookingService, BookingStatus, Professional } from '../../core/bookings/booking.service';
import { BusinessService } from '../../core/businesses/business.service';
import { BookingDetail } from '../../shared/booking-detail/booking-detail';
import { ImageDisplay } from '../../shared/image-display/image-display';

type State = 'loading' | 'ready' | 'error';
@Component({
  imports: [BookingDetail, ImageDisplay],
  templateUrl: './agenda-page.html',
  styleUrl: './agenda-page.scss',
})
export class AgendaPage {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly businesses = inject(BusinessService);
  private readonly service = inject(BookingService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly tenantChanged = new Subject<void>();
  private readonly bookingsReloaded = new Subject<void>();
  private dateChanged = false;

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
  protected readonly bookings = signal<Booking[]>([]);
  protected readonly professionals = signal<Professional[]>([]);
  protected readonly selected = signal<Booking | null>(null);
  protected readonly date = signal('');
  private readonly now = signal(new Date());
  protected readonly currentDay = computed(() => this.dayKey(this.now()));
  protected readonly view = signal<'day' | 'week'>('week');
  protected readonly status = signal<BookingStatus | ''>('');
  protected readonly professional = signal('');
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
  protected readonly isCurrentPeriod = computed(() => this.days().includes(this.currentDay()));
  protected readonly periodLabel = computed(() => {
    const days = this.days();
    if (!days.length) return '';
    const formatter = new Intl.DateTimeFormat('es', {
      ...(this.view() === 'day' ? { weekday: 'long' as const } : {}),
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
    });
    const start = new Date(`${days[0]}T12:00:00Z`);
    return days.length === 1
      ? formatter.format(start)
      : formatter.formatRange(start, new Date(`${days[days.length - 1]}T12:00:00Z`));
  });

  constructor() {
    interval(60_000).pipe(takeUntilDestroyed()).subscribe(() => this.now.set(new Date()));
    this.route.parent!.paramMap.pipe(
      map((params) => params.get('tenantId')),
      filter((id): id is string => !!id),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((id) => {
      this.tenantChanged.next();
      this.tenantId.set(id);
      this.bookings.set([]);
      this.professionals.set([]);
      this.selected.set(null);
      this.status.set('');
      this.professional.set('');
      this.zone.set('UTC');
      this.dateChanged = false;
      this.now.set(new Date());
      this.date.set(this.currentDay());
      this.loadZone();
      if (this.canManage()) {
        this.loadProfessionals();
      } else {
        this.loadOwnProfessional();
      }
      this.loadBookings();
    });
  }

  protected today(): void {
    this.now.set(new Date());
    this.dateChanged = true;
    this.date.set(this.currentDay());
  }

  protected selectDate(date: string): void {
    if (!date) return;
    this.dateChanged = true;
    this.date.set(date);
  }

  protected move(amount: number): void {
    this.now.set(new Date());
    const date = new Date(`${this.date()}T12:00:00Z`);
    if (Number.isNaN(date.getTime())) return;
    date.setUTCDate(date.getUTCDate() + amount * (this.view() === 'week' ? 7 : 1));
    this.selectDate(date.toISOString().slice(0, 10));
  }

  protected loadZone(): void {
    this.zoneState.set('loading');
    const request = this.canManage()
      ? this.businesses.configuration(this.tenantId()).pipe(map((business) => business.settings.timeZone))
      : this.businesses.timeZone(this.tenantId()).pipe(map((result) => result.timeZone));
    request.pipe(
      takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (timeZone) => {
        try {
          if (!timeZone) throw new RangeError('Missing business time zone');
          new Intl.DateTimeFormat('es', { timeZone }).format();
          this.zone.set(timeZone);
          this.zoneState.set('ready');
          this.now.set(new Date());
          if (!this.dateChanged) this.date.set(this.currentDay());
        } catch {
          this.zoneState.set('error');
        }
      },
      error: () => this.zoneState.set('error'),
    });
  }

  protected loadBookings(background = false): void {
    this.bookingsReloaded.next();
    if (!background) this.bookingsState.set('loading');
    this.service.bookings(this.tenantId()).pipe(
      takeUntil(this.bookingsReloaded), takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (bookings) => {
        this.bookings.set(bookings);
        const selected = this.selected();
        if (selected) this.selected.set(bookings.find((item) => item.id === selected.id) ?? null);
        this.bookingsState.set('ready');
      },
      error: () => {
        this.bookingsState.set('error');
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

  protected loadOwnProfessional(): void {
    this.professionalsState.set('loading');
    this.service.ownProfessional(this.tenantId()).pipe(
      takeUntil(this.tenantChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (person) => { this.professionals.set([person]); this.professionalsState.set('ready'); },
      error: () => this.professionalsState.set('error'),
    });
  }

  protected professionalPhoto(id: string): string | null {
    return this.professionals().find((person) => person.id === id)?.photoUrl ?? null;
  }

  protected select(booking: Booking | null): void {
    this.selected.set(booking);
  }

  protected refresh(booking: Booking | null): void {
    if (booking) this.selected.set(booking);
    this.loadBookings(true);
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

  private dayKey(date: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: this.zone(), year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
  }
}
