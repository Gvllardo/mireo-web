import { TestBed } from '@angular/core/testing';
import { LoadingLabel } from './loading-label';
import { Skeleton } from './skeleton';
import { Spinner } from './spinner';

describe('Loading indicators', () => {
  it('exposes an accessible label and supports spinner sizes', () => {
    const fixture = TestBed.createComponent(Spinner);
    fixture.componentRef.setInput('size', 'large');
    fixture.componentRef.setInput('label', 'Cargando negocios');
    fixture.detectChanges();
    const spinner = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(spinner.classList.contains('spinner--large')).toBe(true);
    expect(spinner.textContent).toContain('Cargando negocios');
  });

  it('keeps both button labels measured and creates the spinner only while pending', () => {
    const fixture = TestBed.createComponent(LoadingLabel);
    fixture.componentRef.setInput('label', 'Crear negocio');
    fixture.componentRef.setInput('pendingLabel', 'Creando…');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-spinner')).toBeNull();
    expect(element.querySelector('.pending')?.getAttribute('aria-hidden')).toBe('true');
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    expect(element.querySelector('app-spinner')).toBeTruthy();
    expect(element.querySelector('.label')?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.pending')?.textContent).toContain('Creando…');
    fixture.componentRef.setInput('loading', false);
    fixture.detectChanges();
    expect(element.querySelector('app-spinner')).toBeNull();
    expect(element.querySelector('.label')?.getAttribute('aria-hidden')).toBeNull();
  });

  it('renders decorative card and list skeletons', () => {
    const fixture = TestBed.createComponent(Skeleton);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.item')).toHaveLength(3);
    expect(element.querySelector('.skeleton')?.getAttribute('aria-hidden')).toBe('true');
    fixture.componentRef.setInput('variant', 'list');
    fixture.detectChanges();
    expect(element.querySelector('.skeleton--list')).toBeTruthy();
  });
});
