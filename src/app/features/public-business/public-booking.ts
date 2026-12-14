import { DOCUMENT } from '@angular/common';
import {
  afterNextRender, Component, DestroyRef, ElementRef, HostListener, inject, Injector, input, OnInit,
  signal, ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { catchError, EMPTY, interval, map, of, Subject, switchMap } from 'rxjs';
import { Booking } from '../../core/bookings/booking.service';
import { ApiError } from '../../core/http/api-error';
import {
  PublicAvailability,
  PublicBookingOptions,
  PublicBusinessService,
  PublicService,
  PublicSlot,
} from '../../core/public-business/public-business.service';

type OptionsState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; options: PublicBookingOptions };
type SlotState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; slots: PublicSlot[] };

function localDate(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.response.error?.code === 'csrf_validation_failed')
      return 'La verificación de seguridad ha caducado. Inténtalo nuevamente.';
    if (error.kind === 'rate-limited') return 'Demasiadas solicitudes. Espera un momento e inténtalo nuevamente.';
    if (error.kind === 'not-found') return 'El negocio o servicio ya no está disponible. Actualiza la página.';
    if (error.kind === 'conflict') return 'El negocio no puede aceptar reservas en este momento.';
  }
  return 'No pudimos completar la consulta. Comprueba tu conexión e inténtalo nuevamente.';
}

function validationMessages(error: unknown): string[] {
  if (!(error instanceof ApiError) || !['bad-request', 'unprocessable'].includes(error.kind)) return [];
  const errors: unknown = error.response.error?.errors;
  if (!errors || typeof errors !== 'object' || Array.isArray(errors)) return [];
  const labels: Record<string, string> = {
    customername: 'Nombre', customeremail: 'Correo', customerphone: 'Teléfono',
    serviceid: 'Servicio', startat: 'Horario',
  };
  return Object.entries(errors).flatMap(([key, values]) => {
    if (!Array.isArray(values)) return [];
    const label = labels[key.toLowerCase()] ?? key;
    return values.filter((value): value is string => typeof value === 'string')
      .map((value) => `${label}: ${value}`);
  });
}

@Component({
  selector: 'app-public-booking',
  imports: [ReactiveFormsModule],
  templateUrl: './public-booking.html',
  styleUrl: './public-booking.scss',
})
export class PublicBooking implements OnInit {
  readonly slug = input.required<string>();
  readonly businessName = input.required<string>();
  private readonly api = inject(PublicBusinessService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly availabilityRequests = new Subject<{ serviceId: string; date: string; timeZone: string } | null>();
  @ViewChild('stepHeading') private stepHeading?: ElementRef<HTMLElement>;

  readonly optionsState = signal<OptionsState>({ kind: 'loading' });
  readonly step = signal<'service' | 'time' | 'details' | 'success'>('service');
  readonly selectedService = signal<PublicService | null>(null);
  readonly selectedDate = signal('');
  readonly selectedSlot = signal<PublicSlot | null>(null);
  readonly minDate = signal('');
  readonly maxDate = signal('');
  readonly slotState = signal<SlotState>({ kind: 'loading' });
  readonly sending = signal(false);
  readonly uncertain = signal(false);
  readonly notice = signal('');
  readonly formError = signal('');
  readonly serverErrors = signal<string[]>([]);
  readonly booking = signal<Booking | null>(null);
  readonly form = this.fb.group({
    customerName: ['', [Validators.required, Validators.maxLength(200), Validators.pattern(/\S/)]],
    customerEmail: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    customerPhone: ['', Validators.maxLength(40)],
  });

  constructor() {
    this.availabilityRequests.pipe(
      switchMap((request) =>
        request === null ? EMPTY : this.api.availability(this.slug(), request.serviceId, request.date).pipe(
          map((result): SlotState => this.slotsFrom(result, request.date, request.timeZone, request.serviceId)),
          catchError((error: unknown) => of<SlotState>({ kind: 'error', message: errorMessage(error) })),
        ),
      ),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((state) => this.slotState.set(state));
    interval(60_000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const state = this.slotState();
      if (this.step() === 'time' && state.kind === 'ready' && !this.document.hidden) this.refreshSlots();
    });
  }

  ngOnInit(): void {
    this.loadOptions();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (!this.document.hidden && this.step() === 'time' && !this.sending()) this.refreshSlots();
  }

  loadOptions(): void {
    this.optionsState.set({ kind: 'loading' });
    this.api.bookingOptions(this.slug()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (options) => {
        try {
          this.setDateBounds(options);
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
          this.optionsState.set({ kind: 'error', message: 'Tu navegador no admite la zona horaria del negocio.' });
          return;
        }
        this.optionsState.set({ kind: 'ready', options });
      },
      error: (error: unknown) => this.optionsState.set({ kind: 'error', message: errorMessage(error) }),
    });
  }

  selectService(service: PublicService, options: PublicBookingOptions): void {
    if (this.sending()) return;
    this.setDateBounds(options);
    this.selectedService.set(service);
    this.selectedDate.set(this.minDate());
    this.selectedSlot.set(null);
    this.notice.set('');
    this.step.set('time');
    this.focusStep();
    this.refreshSlots();
  }

  changeDate(value: string): void {
    if (this.sending()) return;
    const state = this.optionsState();
    if (state.kind !== 'ready') return;
    this.setDateBounds(state.options);
    this.selectedSlot.set(null);
    this.notice.set('');
    if (!value || value < this.minDate() || value > this.maxDate()) {
      this.availabilityRequests.next(null);
      this.selectedDate.set('');
      this.slotState.set({ kind: 'error', message: 'Elige una fecha dentro del periodo disponible.' });
      return;
    }
    this.selectedDate.set(value);
    this.refreshSlots();
  }

  refreshSlots(): void {
    const state = this.optionsState();
    const service = this.selectedService();
    if (state.kind !== 'ready' || !service || !this.selectedDate()) return;
    this.setDateBounds(state.options);
    if (this.selectedDate() < this.minDate() || this.selectedDate() > this.maxDate()) {
      this.selectedDate.set('');
      this.slotState.set({ kind: 'error', message: 'Elige una fecha dentro del periodo disponible.' });
      return;
    }
    this.slotState.set({ kind: 'loading' });
    this.availabilityRequests.next({
      serviceId: service.id, date: this.selectedDate(), timeZone: state.options.timeZone,
    });
  }

  selectSlot(slot: PublicSlot): void {
    if (this.sending()) return;
    if (Date.parse(slot.startAt) <= Date.now()) {
      this.notice.set('Ese horario ya no está disponible. Elige otro.');
      this.refreshSlots();
      return;
    }
    this.selectedSlot.set(slot);
    this.formError.set('');
    this.serverErrors.set([]);
    this.notice.set('');
    this.step.set('details');
    this.focusStep();
  }

  goToService(): void {
    if (!this.sending()) {
      this.step.set('service');
      this.focusStep();
      this.notice.set('');
    }
  }

  goToTime(): void {
    if (!this.sending()) {
      this.selectedSlot.set(null);
      this.step.set('time');
      this.focusStep();
      this.notice.set('');
      this.refreshSlots();
    }
  }

  invalid(field: 'customerName' | 'customerEmail' | 'customerPhone'): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || control.dirty);
  }

  submit(): void {
    if (this.sending() || this.uncertain()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const state = this.optionsState();
    const service = this.selectedService();
    const slot = this.selectedSlot();
    if (state.kind !== 'ready' || !service || !slot) return;
    this.setDateBounds(state.options);
    if (this.selectedDate() < this.minDate() || this.selectedDate() > this.maxDate()) {
      this.goToTime();
      this.notice.set('La fecha ya no está dentro del periodo disponible. Elige otra fecha.');
      return;
    }

    this.formError.set('');
    this.serverErrors.set([]);
    const values = this.form.getRawValue();
    this.sending.set(true);
    const date = this.selectedDate();
    this.api.availability(this.slug(), service.id, date).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (availability) => {
        const fresh = this.slotsFrom(availability, date, state.options.timeZone, service.id);
        if (fresh.kind === 'error') {
          this.sending.set(false);
          this.formError.set(fresh.message);
          return;
        }
        if (!fresh.slots.some((item) => Date.parse(item.startAt) === Date.parse(slot.startAt))) {
          this.sending.set(false);
          this.selectedSlot.set(null);
          this.slotState.set(fresh);
          this.step.set('time');
          this.focusStep();
          this.notice.set('Ese horario ya no está disponible. Elige otro.');
          return;
        }
        this.api.createBooking(this.slug(), {
          serviceId: service.id,
          startAt: slot.startAt,
          customerName: values.customerName.trim(),
          customerEmail: values.customerEmail.trim(),
          customerPhone: values.customerPhone.trim() || null,
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: (booking) => {
            this.sending.set(false);
            this.booking.set(booking);
            this.step.set('success');
            this.focusStep();
          },
          error: (error: unknown) => this.handleSubmitError(error),
        });
      },
      error: (error: unknown) => {
        this.sending.set(false);
        this.formError.set(errorMessage(error));
      },
    });
  }

  formatTime(value: string, timeZone: string): string {
    return new Intl.DateTimeFormat('es-CL', {
      timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset',
    }).format(new Date(value));
  }

  formatDate(value: string, timeZone: string): string {
    return new Intl.DateTimeFormat('es-CL', {
      timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    }).format(new Date(value));
  }

  formatPrice(price: number, currency: string): string {
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency }).format(price);
  }

  private setDateBounds(options: PublicBookingOptions): void {
    const today = localDate(options.timeZone);
    this.minDate.set(today);
    this.maxDate.set(addDays(today, options.bookingAdvanceLimitDays));
  }

  private focusStep(): void {
    afterNextRender(() => this.stepHeading?.nativeElement.focus(), { injector: this.injector });
  }

  private slotsFrom(
    result: PublicAvailability, date: string, timeZone: string, serviceId: string,
  ): Exclude<SlotState, { kind: 'loading' }> {
    if (result.timeZone !== timeZone) {
      return { kind: 'error', message: 'La zona horaria del negocio cambió. Actualiza la página para continuar.' };
    }
    const day = result.days.find((item) => item.localDate === date);
    if (result.serviceId !== serviceId || !day) {
      return { kind: 'error', message: 'La disponibilidad recibida no corresponde a la consulta. Inténtalo nuevamente.' };
    }
    return { kind: 'ready', slots: day.slots.filter((slot) => Date.parse(slot.startAt) > Date.now()) };
  }

  private handleSubmitError(error: unknown): void {
    this.sending.set(false);
    if (error instanceof ApiError && error.response.error?.code === 'booking_slot_unavailable') {
      this.selectedSlot.set(null);
      this.step.set('time');
      this.focusStep();
      this.notice.set('Ese horario ya no está disponible. Elige otro.');
      this.refreshSlots();
      return;
    }
    if (error instanceof ApiError && (error.kind === 'network' || error.kind === 'server')) {
      this.uncertain.set(true);
      this.formError.set('No pudimos confirmar el resultado. Antes de volver a solicitar, contacta al negocio para evitar una reserva duplicada.');
      return;
    }
    const messages = validationMessages(error);
    this.serverErrors.set(messages);
    this.formError.set(messages.length ? 'Revisa los datos indicados por el servidor.' : errorMessage(error));
  }
}
