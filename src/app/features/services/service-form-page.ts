import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest, distinctUntilChanged, filter, finalize, map, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ServiceCatalogService, ServiceRequest } from '../../core/services/service-catalog.service';
import { LoadingLabel } from '../../shared/loading/loading-label';
import { Skeleton } from '../../shared/loading/skeleton';
import { serviceErrorMessage } from './service-errors';
import { NotificationService } from '../../core/notifications/notification.service';
import { ApiError } from '../../core/http/api-error';
import { HttpErrorResponse } from '@angular/common/http';

const integer: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  control.value === null || Number.isInteger(control.value) ? null : { integer: true };
const maxPrice = 9999999999;
const money: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value: unknown = control.value;
  if (value === '') return null;
  return typeof value === 'string' && /^\d{1,3}(\.\d{3})*$/.test(value)
    && Number(value.replaceAll('.', '')) <= maxPrice ? null : { money: true };
};
const formatPrice = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const nonBlank: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  typeof control.value === 'string' && control.value.trim().length > 0 ? null : { blank: true };
const intMax = 2147483647;

@Component({
  imports: [ReactiveFormsModule, RouterLink, LoadingLabel, Skeleton],
  templateUrl: './service-form-page.html',
  styleUrl: './services.scss',
})
export class ServiceFormPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly contextChanged = new Subject<void>();
  private priceDisplay = '';
  private priceSelection: [number, number] | null = null;
  protected readonly tenantId = signal('');
  protected readonly serviceId = signal<string | null>(null);
  protected readonly currency = signal('CLP');
  protected readonly previousDecimalPrice = signal<string | null>(null);
  protected readonly canManage = computed(() => this.auth.memberships().some((membership) =>
    membership.tenantId.toLowerCase() === this.tenantId().toLowerCase()
      && membership.status === 'Active'
      && (membership.role === 'Owner' || membership.role === 'Administrator'),
  ));
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly submitting = signal(false);
  protected readonly form = this.fb.group({
    name: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(200), nonBlank]),
    description: this.fb.nonNullable.control('', [Validators.maxLength(2000)]),
    durationMinutes: this.fb.control<number | null>(null, [Validators.required, Validators.min(1), Validators.max(intMax), integer]),
    price: this.fb.nonNullable.control('', [Validators.required, money]),
    bufferBeforeMinutes: this.fb.control<number | null>(0, [Validators.required, Validators.min(0), Validators.max(intMax), integer]),
    bufferAfterMinutes: this.fb.control<number | null>(0, [Validators.required, Validators.min(0), Validators.max(intMax), integer]),
  });

  constructor() {
    combineLatest([this.route.parent!.paramMap, this.route.paramMap]).pipe(
      map(([parent, current]) => ({ tenantId: parent.get('tenantId'), serviceId: current.get('serviceId') })),
      filter((context): context is { tenantId: string; serviceId: string | null } => !!context.tenantId),
      distinctUntilChanged((a, b) => a.tenantId === b.tenantId && a.serviceId === b.serviceId),
      takeUntilDestroyed(),
    ).subscribe(({ tenantId, serviceId }) => {
      this.contextChanged.next();
      this.tenantId.set(tenantId);
      this.serviceId.set(serviceId);
      this.currency.set('CLP');
      this.priceDisplay = '';
      this.priceSelection = null;
      this.previousDecimalPrice.set(null);
      this.form.reset({ name: '', description: '', durationMinutes: null, price: '', bufferBeforeMinutes: 0, bufferAfterMinutes: 0 });
      this.error.set('');
      if (this.canManage()) {
        if (serviceId) this.load();
        else this.state.set('ready');
      }
    });
  }

  protected load(): void {
    const id = this.serviceId();
    if (!id || !this.canManage()) return;
    this.state.set('loading');
    this.error.set('');
    this.catalog.get(this.tenantId(), id).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (service) => {
        this.currency.set(service.currency);
        const integerPrice = Number.isInteger(service.price);
        this.priceDisplay = integerPrice ? formatPrice(String(service.price)) : '';
        this.previousDecimalPrice.set(integerPrice ? null : new Intl.NumberFormat('es-CL', {
          minimumFractionDigits: 2, maximumFractionDigits: 2,
        }).format(service.price));
        this.form.reset({
          name: service.name, description: service.description ?? '', durationMinutes: service.durationMinutes,
          price: this.priceDisplay, bufferBeforeMinutes: service.bufferBeforeMinutes, bufferAfterMinutes: service.bufferAfterMinutes,
        });
        this.state.set('ready');
      },
      error: (error: unknown) => { this.error.set(serviceErrorMessage(error)); this.state.set('error'); },
    });
  }

  protected invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected beforePriceInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.priceSelection = [input.selectionStart ?? 0, input.selectionEnd ?? 0];
    if (event instanceof InputEvent && event.inputType.startsWith('insert')
      && event.data !== null && !/^\d*$/.test(event.data)) {
      event.preventDefault();
      this.priceSelection = null;
    }
  }

  protected priceInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const raw = input.value;
    const previous = this.priceDisplay;
    let start = 0;
    while (start < previous.length && start < raw.length && previous[start] === raw[start]) start++;
    let end = 0;
    while (end < previous.length - start && end < raw.length - start
      && previous[previous.length - 1 - end] === raw[raw.length - 1 - end]) end++;
    const inputType = event instanceof InputEvent ? event.inputType : '';
    let inserted = raw.slice(start, raw.length - end);
    if (inputType.startsWith('insert') && this.priceSelection) {
      const [selectionStart, selectionEnd] = this.priceSelection;
      const prefix = previous.slice(0, selectionStart);
      const suffix = previous.slice(selectionEnd);
      if (raw.startsWith(prefix) && raw.endsWith(suffix) && raw.length >= prefix.length + suffix.length) {
        inserted = raw.slice(prefix.length, raw.length - suffix.length);
      }
    }
    if (!/^\d*$/.test(inserted)) {
      this.form.controls.price.setValue(previous);
      input.value = previous;
      const [selectionStart, selectionEnd] = this.priceSelection ?? [start, start];
      input.setSelectionRange(selectionStart, selectionEnd);
      this.priceSelection = null;
      return;
    }

    let digits = raw.replaceAll('.', '');
    let position = raw.slice(0, input.selectionStart ?? raw.length).replaceAll('.', '').length;
    if (digits === previous.replaceAll('.', '') && raw.length < previous.length
      && (!this.priceSelection || this.priceSelection[0] === this.priceSelection[1])) {
      if (inputType === 'deleteContentBackward' && position > 0) {
        digits = digits.slice(0, position - 1) + digits.slice(position);
        position--;
      } else if (inputType === 'deleteContentForward' && position < digits.length) {
        digits = digits.slice(0, position) + digits.slice(position + 1);
      }
    }
    const formatted = formatPrice(digits);
    this.priceDisplay = formatted;
    this.priceSelection = null;
    this.form.controls.price.setValue(formatted);
    input.value = formatted;
    let cursor = 0;
    for (let count = 0; cursor < formatted.length && count < position; cursor++) {
      if (formatted[cursor] !== '.') count++;
    }
    input.setSelectionRange(cursor, cursor);
  }

  protected submit(): void {
    if (this.submitting() || !this.canManage() || this.state() !== 'ready') return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const values = this.form.getRawValue();
    if (values.durationMinutes === null || values.bufferBeforeMinutes === null || values.bufferAfterMinutes === null) {
      this.error.set('Comprueba los datos del formulario antes de continuar.');
      return;
    }
    const request: ServiceRequest = {
      ...values,
      name: values.name.trim(),
      description: values.description.trim() || null,
      durationMinutes: values.durationMinutes,
      price: Number(values.price.replaceAll('.', '')),
      bufferBeforeMinutes: values.bufferBeforeMinutes,
      bufferAfterMinutes: values.bufferAfterMinutes,
    };
    const id = this.serviceId();
    this.submitting.set(true);
    this.error.set('');
    (id ? this.catalog.update(this.tenantId(), id, request) : this.catalog.create(this.tenantId(), request)).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: () => {
        this.notifications.show('success', id ? 'Servicio actualizado.' : 'Servicio creado.');
        void this.router.navigate(['/app', this.tenantId(), 'services']);
      },
      error: (error: unknown) => {
        const response = error instanceof ApiError ? error.response : error instanceof HttpErrorResponse ? error : null;
        const body: unknown = response?.error;
        if (body && typeof body === 'object' && 'errors' in body) this.error.set(serviceErrorMessage(error));
        else this.notifications.show('error', serviceErrorMessage(error));
      },
    });
  }
}
