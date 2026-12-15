import { Location } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest, distinctUntilChanged, map, catchError, EMPTY, of, Subject, switchMap } from 'rxjs';
import { Booking, BookingChangeRequest } from '../../core/bookings/booking.service';
import { ApiError } from '../../core/http/api-error';
import { addLocalDays, businessLocalDate } from '../../core/public-business/public-booking-time';
import {
  PublicAvailability,
  CustomerBookingActions,
  PublicBookingOptions,
  PublicBusinessService,
  PublicSlot,
} from '../../core/public-business/public-business.service';
import { Brand } from '../../shared/brand/brand';

type LoadState = 'loading' | 'ready' | 'unavailable' | 'error';
type OptionsState = 'loading' | 'ready' | 'error';
type ChangesState = 'loading' | 'ready' | 'error';

function isTerminal(status: Booking['status']): boolean {
  return ['Rejected', 'Cancelled', 'Expired', 'Completed', 'NoShow'].includes(status);
}

@Component({
  selector: 'app-public-booking-tracking',
  imports: [Brand, RouterLink],
  templateUrl: './public-booking-tracking.html',
  styleUrl: './public-booking-tracking.scss',
})
export class PublicBookingTracking {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(PublicBusinessService);
  private readonly availabilityRequests = new Subject<{
    bookingId: string;
    slug: string;
    serviceId: string;
    date: string;
    timeZone: string;
  } | null>();

  readonly bookingState = signal<LoadState>('loading');
  readonly optionsState = signal<OptionsState>('loading');
  readonly changesState = signal<ChangesState>('loading');
  readonly booking = signal<Booking | null>(null);
  readonly customerActions = signal<CustomerBookingActions | null>(null);
  readonly options = signal<PublicBookingOptions | null>(null);
  readonly changes = signal<BookingChangeRequest[]>([]);
  readonly selectedDate = signal('');
  readonly slotsState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly slots = signal<PublicSlot[]>([]);
  readonly selectedSlot = signal<PublicSlot | null>(null);
  readonly showCancelConfirmation = signal(false);
  readonly showChangeForm = signal(false);
  readonly busy = signal(false);
  readonly copied = signal(false);
  readonly notice = signal('');
  readonly errorMessage = signal('');
  readonly minDate = signal('');
  readonly maxDate = signal('');
  private bookingId = '';
  private slug = '';

  constructor() {
    this.availabilityRequests.pipe(
      switchMap((request) => request === null
        ? EMPTY
        : this.api.availability(request.slug, request.serviceId, request.date).pipe(
          map((result) => this.slotsFrom(result, request.serviceId, request.date, request.timeZone)),
          catchError(() => of(null)),
        )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((slots) => {
      if (slots === null) {
        this.slotsState.set('error');
        return;
      }
      this.slots.set(slots);
      this.slotsState.set('ready');
    });

    combineLatest([this.route.paramMap, this.route.fragment]).pipe(
      map(([params, fragment]) => ({
        bookingId: params.get('bookingId') ?? '',
        slug: params.get('slug') ?? '',
        fragment,
      })),
      distinctUntilChanged((previous, current) =>
        previous.bookingId === current.bookingId
        && previous.slug === current.slug
        && previous.fragment === current.fragment),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ bookingId, slug, fragment }) => {
      this.bookingId = bookingId;
      this.slug = slug;
      this.api.captureAccessToken(bookingId, fragment);
      if (fragment !== null) this.location.replaceState(this.router.url.split('#')[0]);
      this.resetForRoute();
      this.loadBooking();
    });
  }

  loadBooking(clearError = true): void {
    this.bookingState.set('loading');
    this.customerActions.set(null);
    if (clearError) this.errorMessage.set('');
    const bookingId = this.bookingId;
    if (!this.api.hasAccessToken(bookingId)) {
      this.bookingState.set('unavailable');
      return;
    }
    this.api.booking(bookingId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (booking) => {
        if (bookingId !== this.bookingId) return;
        if (!booking.customerActions
          || typeof booking.customerActions.canCancel !== 'boolean'
          || typeof booking.customerActions.canRequestChange !== 'boolean') {
          this.bookingState.set('error');
          this.errorMessage.set('No pudimos consultar las acciones disponibles. Inténtalo nuevamente.');
          return;
        }
        this.booking.set(booking);
        this.customerActions.set(booking.customerActions);
        if (!booking.customerActions.canCancel) this.showCancelConfirmation.set(false);
        if (!booking.customerActions.canRequestChange) this.showChangeForm.set(false);
        this.bookingState.set('ready');
        if (isTerminal(booking.status)) this.api.clearAccessToken(bookingId);
        this.loadOptions();
        this.loadChanges();
      },
      error: (error: unknown) => {
        if (bookingId !== this.bookingId) return;
        if (error instanceof ApiError && error.kind === 'not-found') {
          this.api.clearAccessToken(bookingId);
          this.bookingState.set('unavailable');
          return;
        }
        this.bookingState.set('error');
        this.errorMessage.set('No pudimos consultar la solicitud. Comprueba tu conexión e inténtalo nuevamente.');
      },
    });
  }

  loadChanges(): void {
    this.changesState.set('loading');
    const bookingId = this.bookingId;
    this.api.changeRequests(bookingId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (changes) => {
        if (bookingId !== this.bookingId) return;
        this.changes.set(changes);
        this.changesState.set('ready');
      },
      error: (error: unknown) => {
        if (bookingId !== this.bookingId) return;
        if (error instanceof ApiError && error.kind === 'not-found') {
          this.api.clearAccessToken(bookingId);
          this.bookingState.set('unavailable');
          return;
        }
        this.changesState.set('error');
      },
    });
  }

  private loadOptions(): void {
    this.optionsState.set('loading');
    const slug = this.slug;
    this.api.bookingOptions(slug).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (options) => {
        if (slug !== this.slug) return;
        this.options.set(options);
        const today = businessLocalDate(options.timeZone);
        this.minDate.set(today);
        this.maxDate.set(addLocalDays(today, options.bookingAdvanceLimitDays));
        this.optionsState.set('ready');
      },
      error: () => {
        if (slug === this.slug) this.optionsState.set('error');
      },
    });
  }

  changeDate(value: string): void {
    this.selectedDate.set(value);
    this.selectedSlot.set(null);
    this.slots.set([]);
    this.notice.set('');
    if (!value || value < this.minDate() || value > this.maxDate()) {
      this.slotsState.set('error');
      this.notice.set('Elige una fecha dentro del periodo disponible.');
      this.availabilityRequests.next(null);
      return;
    }
    const booking = this.booking();
    const options = this.options();
    if (!booking || !options) return;
    this.slotsState.set('loading');
    this.availabilityRequests.next({
      bookingId: this.bookingId,
      slug: this.slug,
      serviceId: booking.serviceId,
      date: value,
      timeZone: options.timeZone,
    });
  }

  selectSlot(slot: PublicSlot): void {
    if (Date.parse(slot.startAt) <= Date.now()) {
      this.notice.set('Ese horario ya pasó. Elige otro.');
      this.changeDate(this.selectedDate());
      return;
    }
    this.selectedSlot.set(slot);
    this.notice.set('');
  }

  requestChange(reason: string): void {
    const slot = this.selectedSlot();
    if (!slot || this.busy() || !this.canReschedule()) return;
    this.errorMessage.set('');
    this.busy.set(true);
    this.api.requestChange(this.bookingId, { startAt: slot.startAt, reason: reason.trim() || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.showChangeForm.set(false);
          this.selectedSlot.set(null);
          this.notice.set('La solicitud de cambio fue enviada. El horario actual se mantiene hasta que el negocio la apruebe.');
          this.loadBooking();
        },
        error: (error: unknown) => this.handleActionError(error),
      });
  }

  cancelBooking(reason: string): void {
    if (this.busy() || !this.canCancel()) return;
    this.errorMessage.set('');
    this.busy.set(true);
    this.api.cancelBooking(this.bookingId, reason).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (booking) => {
        this.busy.set(false);
        this.booking.set(booking);
        this.customerActions.set(null);
        this.showCancelConfirmation.set(false);
        this.api.clearAccessToken(this.bookingId);
        this.changes.update((changes) => changes.map((change) =>
          change.status === 'Pending' ? { ...change, status: 'Rejected' } : change));
        this.notice.set('La reserva fue cancelada.');
      },
      error: (error: unknown) => this.handleActionError(error),
    });
  }

  resolveProposal(changeId: string, action: 'accept' | 'reject'): void {
    if (this.busy()) return;
    this.errorMessage.set('');
    this.busy.set(true);
    this.api.resolveBusinessProposal(this.bookingId, changeId, action)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          if ('serviceName' in result) this.booking.set(result);
          this.notice.set(action === 'accept' ? 'La propuesta fue aceptada.' : 'La propuesta fue rechazada.');
          this.loadBooking();
        },
        error: (error: unknown) => this.handleActionError(error),
      });
  }

  canCancel(): boolean {
    return this.customerActions()?.canCancel === true;
  }

  canReschedule(): boolean {
    return this.customerActions()?.canRequestChange === true;
  }

  hasPendingChange(): boolean {
    return this.changes().some((change) => change.status === 'Pending');
  }

  statusLabel(status: Booking['status']): string {
    const labels: Record<Booking['status'], string> = {
      Pending: 'Pendiente de aprobación', Confirmed: 'Confirmada', Rejected: 'Rechazada',
      Cancelled: 'Cancelada', Expired: 'Vencida', Completed: 'Completada', NoShow: 'No asistió',
    };
    return labels[status];
  }

  changeStatusLabel(status: BookingChangeRequest['status']): string {
    const labels: Record<BookingChangeRequest['status'], string> = {
      Pending: 'Pendiente', Accepted: 'Aceptada', Applied: 'Aplicada',
      Rejected: 'Rechazada', Expired: 'Vencida', Failed: 'No se pudo aplicar',
    };
    return labels[status];
  }

  isBusinessProposal(change: BookingChangeRequest): boolean {
    return change.requestedByType === 'Business' && change.status === 'Pending';
  }

  formatDate(value: string): string {
    const timeZone = this.options()?.timeZone ?? 'UTC';
    return new Intl.DateTimeFormat('es-CL', {
      timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    }).format(new Date(value));
  }

  formatTime(value: string): string {
    const timeZone = this.options()?.timeZone ?? 'UTC';
    return new Intl.DateTimeFormat('es-CL', {
      timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset',
    }).format(new Date(value));
  }

  formatPrice(price: number, currency: string): string {
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency }).format(price);
  }

  async copyLink(): Promise<void> {
    try {
      await this.api.copyTrackingLink(this.bookingId, this.slug);
      this.copied.set(true);
      this.notice.set('Enlace seguro copiado. Guárdalo para volver a consultar tu reserva.');
    } catch {
      this.errorMessage.set('No pudimos copiar el enlace seguro. Comprueba los permisos del navegador e inténtalo nuevamente.');
    }
  }

  private slotsFrom(
    result: PublicAvailability,
    serviceId: string,
    date: string,
    timeZone: string,
  ): PublicSlot[] | null {
    const day = result.days.find((item) => item.localDate === date);
    if (result.serviceId !== serviceId || result.timeZone !== timeZone || !day) {
      this.notice.set('La disponibilidad cambió. Actualiza la página e inténtalo nuevamente.');
      return null;
    }
    return day.slots.filter((slot) => Date.parse(slot.startAt) > Date.now());
  }

  private resetForRoute(): void {
    this.bookingState.set('loading');
    this.optionsState.set('loading');
    this.changesState.set('loading');
    this.booking.set(null);
    this.customerActions.set(null);
    this.options.set(null);
    this.changes.set([]);
    this.selectedDate.set('');
    this.slotsState.set('idle');
    this.slots.set([]);
    this.selectedSlot.set(null);
    this.showCancelConfirmation.set(false);
    this.showChangeForm.set(false);
    this.busy.set(false);
    this.copied.set(false);
    this.notice.set('');
    this.errorMessage.set('');
    this.minDate.set('');
    this.maxDate.set('');
    this.availabilityRequests.next(null);
  }

  private handleActionError(error: unknown): void {
    this.busy.set(false);
    if (!(error instanceof ApiError)) {
      this.errorMessage.set('No pudimos completar la operación. Inténtalo nuevamente.');
      return;
    }
    const code = error.response.error?.code;
    if (code === 'booking_expired') {
      const booking = this.booking();
      if (booking) this.booking.set({ ...booking, status: 'Expired' });
      this.customerActions.set(null);
      this.showCancelConfirmation.set(false);
      this.showChangeForm.set(false);
      this.api.clearAccessToken(this.bookingId);
      this.errorMessage.set('');
      this.notice.set('La solicitud venció y ya no se puede gestionar.');
      return;
    }
    if (error.kind === 'not-found') {
      this.api.clearAccessToken(this.bookingId);
      this.bookingState.set('unavailable');
      return;
    }
    const messages: Record<string, string> = {
      booking_slot_unavailable: 'Ese horario ya no está disponible. Elige otro.',
      booking_transition_invalid: 'La reserva cambió de estado y ya no admite esta operación.',
      customer_cancellation_disabled: 'Este negocio no permite cancelar desde el seguimiento.',
      cancellation_notice_too_short: 'Ya pasó el plazo mínimo para cancelar. Contacta al negocio.',
      customer_rescheduling_disabled: 'Este negocio no permite solicitar cambios de horario.',
      booking_change_pending: 'Ya existe una solicitud de cambio pendiente.',
      booking_change_empty: 'Selecciona un nuevo horario antes de enviar.',
    };
    this.errorMessage.set(messages[code ?? ''] ?? 'No pudimos completar la operación. La reserva pudo cambiar; actualiza el seguimiento e inténtalo nuevamente.');
    if (code === 'booking_slot_unavailable') this.changeDate(this.selectedDate());
    if (code === 'customer_cancellation_disabled' || code === 'cancellation_notice_too_short'
      || code === 'customer_rescheduling_disabled' || code === 'booking_change_pending'
      || code === 'booking_transition_invalid') this.loadBooking(false);
  }
}
