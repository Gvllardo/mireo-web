import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NotificationService } from '../../core/notifications/notification.service';
import { NotificationStack } from '../notifications/notification-stack';
import { ConfirmationDialog } from './confirmation-dialog';

@Component({
  imports: [ConfirmationDialog, NotificationStack],
  template: `
    <button #opener (click)="open.set(true)">Abrir</button>
    @if (open()) {
      <app-confirmation-dialog title="Eliminar logo" description="No se puede deshacer."
        confirmLabel="Eliminar imagen" [returnFocus]="opener" [busy]="busy()"
        (cancelled)="open.set(false)" (confirmed)="confirm()" />
    }
    <app-notification-stack />
  `,
})
class TestHost {
  readonly open = signal(false);
  readonly busy = signal(false);
  count = 0;
  confirm(): void { this.count++; this.busy.set(true); }
}

describe('Diálogo de confirmación', () => {
  it('encierra el foco, permite cerrar notificaciones y devuelve el foco al cancelar', async () => {
    const fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const opener = element.querySelector<HTMLButtonElement>('button')!;
    opener.focus();
    opener.click();
    fixture.detectChanges();
    const modal = element.querySelector<HTMLElement>('[role=alertdialog]')!;
    const cancel = modal.querySelector<HTMLButtonElement>('.secondary')!;
    const confirm = modal.querySelector<HTMLButtonElement>('.destructive')!;
    expect(document.activeElement).toBe(cancel);
    expect(modal.getAttribute('aria-modal')).toBe('true');
    const titleId = modal.getAttribute('aria-labelledby');
    expect(element.querySelector(`#${titleId}`)?.textContent).toBe('Eliminar logo');

    TestBed.inject(NotificationService).show('error', 'No se pudo eliminar.');
    fixture.detectChanges();
    const closeToast = element.querySelector<HTMLButtonElement>('[aria-label="Cerrar notificación"]')!;
    cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(confirm);
    confirm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(closeToast);
    closeToast.click();
    fixture.detectChanges();
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await Promise.resolve();
    expect(element.querySelector('[role=alertdialog]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('bloquea confirmaciones y cierre mientras procesa', () => {
    const fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    const modal = element.querySelector<HTMLElement>('[role=alertdialog]')!;
    const confirm = modal.querySelector<HTMLButtonElement>('.destructive')!;
    confirm.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.count).toBe(1);
    expect(confirm.disabled).toBe(true);
    expect(modal.querySelector<HTMLButtonElement>('.secondary')!.disabled).toBe(true);
    expect(modal.querySelector('[role=status]')?.textContent).toContain('Procesando');
    confirm.click();
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    element.querySelector<HTMLElement>('.backdrop')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.count).toBe(1);
    expect(element.querySelector('[role=alertdialog]')).toBeTruthy();
  });
});
