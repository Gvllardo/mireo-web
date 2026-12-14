import { DOCUMENT } from '@angular/common';
import { AfterViewInit, afterNextRender, Component, DestroyRef, ElementRef, inject, Injector, input, OnDestroy, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, interval } from 'rxjs';
import { Booking, BookingAction, BookingChangeRequest, BookingService, Professional } from '../../core/bookings/booking.service';
import { NotificationService } from '../../core/notifications/notification.service';

type Resolution = { kind: 'booking'; action: BookingAction } |
  { kind: 'change'; action: 'approve' | 'reject'; changeId: string };

@Component({
  selector: 'app-booking-detail',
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
    const dialog = this.dialog().nativeElement;
    if (event.target instanceof Node && !dialog.contains(event.target)) dialog.focus();
  };

  protected close(): void {
    if (this.saving() || this.closing()) return;
    this.closing.set(true);
    this.closeTimer = setTimeout(() => this.closed.emit(), 160);
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
    } else if (event.key === 'Tab') {
      const focusable = [...this.dialog().nativeElement.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )].filter((element) => !element.hasAttribute('hidden'));
      if (!focusable.length) {
        event.preventDefault();
        this.dialog().nativeElement.focus();
      } else if (event.shiftKey && (this.document.activeElement === focusable[0] || this.document.activeElement === this.dialog().nativeElement)) {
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
    this.resolution.set(resolution);
    this.reason.set('');
    this.actionError.set('');
    afterNextRender(() => this.dialog().nativeElement.querySelector<HTMLElement>('.confirmation h3')?.focus(), { injector: this.injector });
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
        this.notifications.show('success', 'Los cambios se guardaron correctamente.');
        this.updated.emit('serviceName' in result ? result : null);
        this.loadChanges();
      },
      error: () => {
        const message = 'No pudimos guardar los cambios. La reserva puede haber cambiado; actualiza e inténtalo de nuevo.';
        this.actionError.set(message);
        this.notifications.show('error', message);
        this.updated.emit(null);
        this.loadChanges();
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

  protected actionLabel(resolution: Resolution): string {
    if (resolution.kind === 'change') return resolution.action === 'approve' ? 'Aprobar cambio' : 'Rechazar cambio';
    const labels: Record<BookingAction, string> = {
      approve: 'Aprobar reserva', reject: 'Rechazar reserva', cancel: 'Cancelar reserva',
      complete: 'Marcar completada', 'no-show': 'Registrar inasistencia',
    };
    return labels[resolution.action];
  }
}
