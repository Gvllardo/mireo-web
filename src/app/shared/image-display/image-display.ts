import { Component, computed, input, signal } from '@angular/core';

@Component({
  selector: 'app-image-display',
  template: `
    @if (visibleUrl(); as url) {
      <img [src]="url" [alt]="alt()" (error)="failed.set(url)" />
    } @else {
      <span class="placeholder" role="img" [attr.aria-label]="fallback()">{{ initial() }}</span>
    }
  `,
  styles: [`
    :host { display: block; overflow: hidden; background: var(--color-brand-soft, #f7e9e2); }
    img, .placeholder { display: block; width: 100%; height: 100%; }
    img { object-fit: cover; }
    .placeholder { display: grid; place-items: center; color: var(--color-brand-dark, #784c3c); font-weight: 700; }
  `],
})
export class ImageDisplay {
  readonly src = input<string | null | undefined>();
  readonly alt = input('');
  readonly fallback = input('Imagen no disponible');
  readonly initial = input('✦');
  protected readonly failed = signal<string | null>(null);
  protected readonly visibleUrl = computed(() => {
    const url = this.src();
    return url && url !== this.failed() ? url : null;
  });
}
