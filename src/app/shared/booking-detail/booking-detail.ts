import { DOCUMENT } from '@angular/common';
import { AfterViewInit, afterNextRender, Component, DestroyRef, ElementRef, inject, Injector, input, OnDestroy, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, interval } from 'rxjs';
import { Booking, BookingAction, BookingChangeRequest, BookingService, Professional } from '../../core/bookings/booking.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { ImageDisplay } from '../image-display/image-display';

type Resolution = { kind: 'booking'; action: BookingAction } |
  { kind: 'change'; action: 'approve' | 'reject'; changeId: string };

@Component({
  selector: 'app-booking-detail',
  imports: [ImageDisplay],
  templateUrl: './booking-detail.html',
  styleUrl: './booking-detail.scss',
})
export class BookingDetail implements AfterViewInit, OnDestroy {
  private readonly service = inject(BookingService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');
  private readonly confirmationDialog = viewChild<ElementRef<HTMLElement>>('confirmationDialog');
  private confirmationOpener: HTMLElement | null = null;
  private readonly opener = this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
  private readonly fallback = this.opener?.closest<HTMLElement>('section') ?? null;
  private readonly previousOverflow = this.document.body.style.overflow;
  private closeTimer?: ReturnType<typeof setTimeout>;

  readonly booking = input.required<Booking>();
  readonly tenantId = input.required<string>();
  readonly zone = input.required<string>();
  readonly canManage = input.required<boolean>();
  readonly professionals = input.required<Professional[]>();
  readonly closed = output<void>();
  readonly updated = output<Booking | null>();

  protected photo(id: string): string | null {
    return this.professionals().find((person) => person.id === id)?.photoUrl ?? null;
  }

  protected readonly changes = signal<BookingChangeRequest[]>([]);
  protected readonly changesState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly resolution = signal<Resolution | null>(null);
  protected readonly reason = signal('');
  protected readonly saving = signal(false);
  protected readonly actionError = signal('');
  protected readonly closing = signal(false);
  protected readonly now = signal(Date.now());

  constructor() {
    interval(30_000).pipe(takeUntilDestroyed()).subscribe(() => this.now.set(Date.now()));
  }

  ngAfterViewInit(): void {
    this.document.body.style.overflow = 'hidden';
    this.dialog().nativeElement.focus();
    this.document.addEventListener('focusin', this.keepFocus);
    this.loadChanges();
  }

  ngOnDestroy(): void {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.document.removeEventListener('focusin', this.keepFocus);
    this.document.body.style.overflow = this.previousOverflow;
    if (this.opener?.isConnected && !this.opener.hasAttribute('disabled')) this.opener.focus();
    else if (this.fallback?.isConnected) this.fallback.focus();
  }

  private readonly keepFocus = (event: FocusEvent): void => {
    const dialog = this.confirmationDialog()?.nativeElement ?? this.dialog().nativeElement;
    if (event.target instanceof Node && !dialog.contains(event.target)) dialog.focus();
  };

  protected close(): void {
    if (this.saving() || this.closing() || this.resolution()) return;
    this.closing.set(true);
    this.closeTimer = setTimeout(() => this.closed.emit(), 160);
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.resolution()) this.dismissConfirmation();
      else this.close();
    } else if (event.key === 'Tab') {
      const dialog = this.confirmationDialog()?.nativeElement ?? this.dialog().nativeElement;
      const focusable = [...dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )].filter((element) => !element.hasAttribute('hidden'));
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && (this.document.activeElement === focusable[0] || this.document.activeElement === dialog)) {
        event.preventDefault();
        focusable[focusable.length - 1].focus();
      } else if (!event.shiftKey && this.document.activeElement === focusable[focusable.length - 1]) {
        event.preventDefault();
        focusable[0].focus();
      }
    }
  }

  protected loadChanges(): void {
    this.changesState.set('loading');
    this.service.changes(this.tenantId(), this.booking().id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (changes) => { this.changes.set(changes); this.changesState.set('ready'); },
      error: () => this.changesState.set('error'),
    });
  }

  protected canAct(action: BookingAction): boolean {
    const booking = this.booking();
    if (action === 'approve' || action === 'reject') return this.canManage() && booking.status === 'Pending';
    if (action === 'cancel') return this.canManage() && (booking.status === 'Pending' || booking.status === 'Confirmed');
    return booking.status === 'Confirmed' &&
      this.now() >= Date.parse(action === 'complete' ? booking.endAt : booking.startAt);
  }

  protected prepare(resolution: Resolution): void {
    this.confirmationOpener = this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
    this.resolution.set(resolution);
    this.reason.set('');
    this.actionError.set('');
    afterNextRender(() => this.confirmationDialog()?.nativeElement.focus(), { injector: this.injector });
  }

  protected dismissConfirmation(): void {
    if (this.saving()) return;
    this.resolution.set(null);
    this.actionError.set('');
    afterNextRender(() => this.confirmationOpener?.focus(), { injector: this.injector });
  }

  protected requestedChange(resolution: Resolution): BookingChangeRequest | undefined {
    return resolution.kind === 'change'
      ? this.changes().find((change) => change.id === resolution.changeId)
      : undefined;
  }

  protected submit(): void {
    const booking = this.booking();
    const resolution = this.resolution();
    if (!resolution || this.saving()) return;
    if (resolution.kind === 'booking' && !this.canAct(resolution.action)) return;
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
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false))).subscribe({
      next: (result) => {
        this.resolution.set(null);
        afterNextRender(() => this.dialog().nativeElement.focus(), { injector: this.injector });
        this.notifications.show('success', 'Los cambios se guardaron correctamente.');
        this.updated.emit('serviceName' in result ? result : null);
        this.loadChanges();
      },
      error: () => {
        const message = 'No pudimos guardar los cambios. La reserva puede haber cambiado; actualiza e inténtalo de nuevo.';
        this.actionError.set(message);
        this.notifications.show('error', message);
        if (resolution.kind === 'booking') {
          this.updated.emit(null);
          this.loadChanges();
        }
      },
    });
  }

  protected name(id: string): string {
    return this.professionals().find((person) => person.id === id)?.displayName ??
      (this.canManage() ? 'Profesional no disponible' : 'Profesional asignado');
  }

  protected formatPrice(price: number, currency: string): string {
    return `${new Intl.NumberFormat('es-CL', { style: 'currency', currency, maximumFractionDigits: 2 }).format(price)} ${currency}`;
  }

  protected format(value: string, withDate = false): string {
    return new Intl.DateTimeFormat('es', {
      timeZone: this.zone(),
      ...(withDate ? { dateStyle: 'medium', timeStyle: 'short' } : { hour: '2-digit', minute: '2-digit' }),
    }).format(new Date(value));
  }

  protected statusLabel(status: Booking['status']): string {
    const labels: Record<Booking['status'], string> = {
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

  protected expirationLabel(value: string, status: BookingChangeRequest['status']): string {
    const expiry = new Date(value);
    const day = (date: Date) => new Intl.DateTimeFormat('en-CA', {
      timeZone: this.zone(), year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
    const today = day(new Date(this.now()));
    const tomorrow = new Date(`${today}T12:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const expiryDay = day(expiry);
    const time = this.format(value);
    const date = new Intl.DateTimeFormat('es', {
      timeZone: this.zone(), day: 'numeric', month: 'long', year: 'numeric',
    }).format(expiry);
    if (status !== 'Pending') return `Vencimiento: ${date} a las ${time}`;
    const verb = expiry.getTime() <= this.now() ? 'Venció' : 'Vence';
    if (expiryDay === today) return `${verb} hoy a las ${time}`;
    if (expiryDay === tomorrow.toISOString().slice(0, 10)) return `${verb} mañana a las ${time}`;
    return `${verb} el ${date} a las ${time}`;
  }

  protected actionLabel(resolution: Resolution): string {
    if (resolution.kind === 'change') return resolution.action === 'approve' ? 'Aprobar cambio' : 'Rechazar cambio';
    const labels: Record<BookingAction, string> = {
      approve: 'Aprobar reserva', reject: 'Rechazar reserva', cancel: 'Cancelar reserva',
      complete: 'Marcar completada', 'no-show': 'Registrar inasistencia',
    };
    return labels[resolution.action];
  }
}
