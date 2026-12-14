import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Brand } from '../shared/brand/brand';

@Component({
  selector: 'app-public-layout',
  imports: [Brand, RouterOutlet],
  template: `
    <div class="public-layout">
      <header class="public-header"><app-brand /></header>
      <main class="public-main" id="main-content"><router-outlet /></main>
      <footer class="public-footer">Una experiencia de reservas con Mireo.</footer>
    </div>
  `,
  styleUrl: './public-layout.scss',
})
export class PublicLayout {}
