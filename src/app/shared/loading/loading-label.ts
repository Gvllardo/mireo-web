import { Component, input } from '@angular/core';
import { Spinner } from './spinner';

@Component({
  selector: 'app-loading-label',
  imports: [Spinner],
  template: `
    <span class="label" [attr.aria-hidden]="loading() ? 'true' : null">{{ label() }}</span>
    <span class="pending" role="status" [class.is-active]="loading()" [attr.aria-hidden]="loading() ? null : 'true'">
      @if (loading()) {
        <app-spinner size="small" aria-hidden="true" />
      } @else {
        <span class="spinner-space" aria-hidden="true"></span>
      }
      <span>{{ pendingLabel() }}</span>
    </span>
  `,
  styles: `
    :host { display: inline-grid; vertical-align: middle; }
    .label, .pending { grid-area: 1 / 1; }
    .label[aria-hidden='true'], .pending:not(.is-active) { visibility: hidden; }
    .pending { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; }
    .pending app-spinner { flex: none; }
    .spinner-space { width: 1rem; height: 1rem; flex: none; }
  `,
})
export class LoadingLabel {
  readonly loading = input(false);
  readonly label = input.required<string>();
  readonly pendingLabel = input.required<string>();
}
