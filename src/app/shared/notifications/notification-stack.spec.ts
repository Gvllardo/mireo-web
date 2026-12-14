import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { NotificationService } from '../../core/notifications/notification.service';
import { NotificationStack } from './notification-stack';

describe('Notificaciones globales', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ imports: [NotificationStack] });
  });
  afterEach(() => vi.useRealTimers());

  it('apila avisos accesibles y permite cerrarlos manualmente', () => {
    const fixture = TestBed.createComponent(NotificationStack);
    const service = TestBed.inject(NotificationService);
    fixture.detectChanges();
    service.show('success', 'Guardado');
    service.show('error', 'No se pudo guardar');
    service.show('warning', 'Revisa las reservas', 0);
    service.show('info', 'Información');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.toast').length).toBe(4);
    expect(element.querySelector('[aria-live="assertive"]')?.textContent).toContain('No se pudo guardar');
    expect(element.querySelector('[aria-live="polite"]')?.textContent).toContain('Guardado');
    expect(element.querySelector('[aria-live="polite"]')?.textContent).toContain('Revisa las reservas');
    expect(getComputedStyle(element.querySelector('.stack')!).position).toBe('fixed');
    element.querySelector<HTMLButtonElement>('.toast--error button')!.click();
    fixture.detectChanges();
    expect(element.querySelectorAll('.toast').length).toBe(3);
    expect(service.notifications().some((item) => item.type === 'error')).toBe(false);
  });

  it('cierra éxitos antes que errores y permite una duración configurable', () => {
    const service = TestBed.inject(NotificationService);
    service.show('success', 'Éxito');
    service.show('error', 'Error');
    service.show('warning', 'Persistente', 0);
    service.show('info', 'Breve', 100);
    vi.advanceTimersByTime(4500);
    expect(service.notifications().map((item) => item.message)).toEqual(['Error', 'Persistente']);
    vi.advanceTimersByTime(7500);
    expect(service.notifications().map((item) => item.message)).toEqual(['Persistente']);
  });
});
