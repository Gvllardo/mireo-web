import { Component, input } from '@angular/core';

@Component({
  selector: 'app-skeleton',
  template: `
    <div class="skeleton" [class.skeleton--list]="variant() === 'list'" aria-hidden="true">
      @for (item of items; track item) {
        <div class="item">
          <span class="block icon"></span>
          <span class="block title"></span>
          <span class="block line"></span>
          <span class="block short"></span>
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .skeleton {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
      gap: var(--space-5);
      opacity: 0;
      animation: reveal 0s linear 150ms forwards;
    }
    .skeleton--list { grid-template-columns: 1fr; }
    .item {
      min-height: 16rem;
      padding: var(--space-6);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      background: var(--color-surface);
    }
    .skeleton--list .item { min-height: 0; }
    .block { display: block; height: 0.75rem; margin-top: 1rem; border-radius: 0.5rem; background: var(--color-brand-soft); }
    .icon { width: 3rem; height: 3rem; margin: 0 0 1.5rem; }
    .title { width: 60%; height: 1.1rem; }
    .line { width: 80%; }
    .short { width: 45%; }
    @keyframes reveal { to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) {
      .skeleton { animation: reveal 0s linear 150ms forwards; animation-delay: 150ms !important; }
    }
  `,
})
export class Skeleton {
  readonly variant = input<'card' | 'list'>('card');
  protected readonly items = [0, 1, 2];
}
