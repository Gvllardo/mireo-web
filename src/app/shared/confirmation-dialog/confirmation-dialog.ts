import { DOCUMENT } from '@angular/common';
import { AfterViewInit, Component, ElementRef, inject, input, OnDestroy, output, viewChild } from '@angular/core';

let nextDialogId = 0;

@Component({
  selector: 'app-confirmation-dialog',
  templateUrl: './confirmation-dialog.html',
  styleUrl: './confirmation-dialog.scss',
})
export class ConfirmationDialog implements AfterViewInit, OnDestroy {
  readonly title = input.required<string>();
  readonly description = input.required<string>();
  readonly confirmLabel = input.required<string>();
  readonly processingLabel = input('Procesando…');
  readonly busy = input(false);
  readonly returnFocus = input<HTMLElement | null>(null);
  readonly fallbackFocus = input<HTMLElement | null>(null);
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  protected readonly id = `confirmation-dialog-${++nextDialogId}`;
  private readonly document = inject(DOCUMENT);
  private readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');
  private readonly cancelButton = viewChild.required<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly opener = this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
  private readonly previousOverflow = this.document.body.style.overflow;

  ngAfterViewInit(): void {
    this.document.body.style.overflow = 'hidden';
    this.cancelButton().nativeElement.focus();
    this.document.addEventListener('focusin', this.keepFocus);
    this.document.addEventListener('keydown', this.keydown);
  }

  ngOnDestroy(): void {
    this.document.removeEventListener('focusin', this.keepFocus);
    this.document.removeEventListener('keydown', this.keydown);
    this.document.body.style.overflow = this.previousOverflow;
    const opener = this.returnFocus() ?? this.opener;
    const fallback = this.fallbackFocus();
    queueMicrotask(() => {
      if (opener?.isConnected && !opener.hasAttribute('disabled')) opener.focus();
      else if (fallback?.isConnected && !fallback.hasAttribute('disabled')) fallback.focus();
    });
  }

  protected cancel(): void {
    if (!this.busy()) this.cancelled.emit();
  }

  protected confirm(): void {
    if (!this.busy()) this.confirmed.emit();
  }

  private readonly keydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancel();
    } else if (event.key === 'Tab') {
      const buttons = [
        ...this.dialog().nativeElement.querySelectorAll<HTMLElement>('button:not([disabled])'),
        ...this.document.querySelectorAll<HTMLElement>('app-notification-stack button:not([disabled])'),
      ];
      event.preventDefault();
      if (!buttons.length) {
        this.dialog().nativeElement.focus();
      } else {
        const index = buttons.findIndex((button) => button === this.document.activeElement);
        const next = index < 0 ? (event.shiftKey ? buttons.length - 1 : 0)
          : (index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        buttons[next].focus();
      }
    }
  };

  private readonly keepFocus = (event: FocusEvent): void => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (this.dialog().nativeElement.contains(target)
      || this.document.querySelector('app-notification-stack')?.contains(target)) return;
    this.dialog().nativeElement.focus();
  };
}
