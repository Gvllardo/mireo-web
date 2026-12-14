import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-brand',
  imports: [RouterLink],
  template: `
    <a class="brand" routerLink="/" aria-label="Mireo, inicio">
      <span class="brand__mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none">
          <path
            d="M7 22V10l9 8 9-8v12"
            stroke="currentColor"
            stroke-width="3.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <circle cx="16" cy="23" r="2" fill="currentColor" />
        </svg>
      </span>
      <span class="brand__name">mireo<span>.</span></span>
    </a>
  `,
  styleUrl: './brand.scss',
})
export class Brand {}
