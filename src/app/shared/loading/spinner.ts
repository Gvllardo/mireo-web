import { Component, input } from '@angular/core';

@Component({
  selector: 'app-spinner',
  template: `<span class="spinner" [class]="'spinner spinner--' + size()" role="status"
    ><span class="sr-only">{{ label() }}</span></span
  >`,
  styles: `
    :host { display: inline-flex; vertical-align: middle; }
    .spinner {
      display: inline-block;
      width: 1.25rem;
      height: 1.25rem;
      border: 2px solid currentColor;
      border-right-color: transparent;
      border-radius: 50%;
      color: var(--spinner-color, var(--color-brand));
      opacity: 0;
      animation: spinner-reveal 0s linear 150ms forwards, spinner-rotate 700ms linear infinite;
    }
    .spinner--small { width: 1rem; height: 1rem; }
    .spinner--large { width: 2rem; height: 2rem; border-width: 3px; }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    @keyframes spinner-reveal { to { opacity: 1; } }
    @keyframes spinner-rotate { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) {
      .spinner {
        animation: spinner-reveal 0s linear 150ms forwards;
        animation-delay: 150ms !important;
      }
    }
  `,
})
export class Spinner {
  readonly size = input<'small' | 'medium' | 'large'>('medium');
  readonly label = input('Cargando');
}
