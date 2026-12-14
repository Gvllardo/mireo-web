import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Brand } from '../shared/brand/brand';

@Component({
  selector: 'app-auth-layout',
  imports: [Brand, RouterOutlet],
  template: `
    <div class="auth-layout">
      <section class="auth-main">
        <header class="auth-header"><app-brand /></header>
        <main class="auth-content" id="main-content"><router-outlet /></main>
        <footer class="auth-footer">Hecho para que cada encuentro cuente.</footer>
      </section>
      <aside class="auth-aside" aria-label="Sobre Mireo">
        <div class="aside-content">
          <span class="aside-label"
            ><span aria-hidden="true">✦</span> MÁS TIEMPO PARA LO IMPORTANTE</span
          >
          <h2>Tu negocio tiene una forma mejor de conectar.</h2>
          <p>Un espacio pensado para cuidar cada reserva y cada encuentro.</p>
          <div class="aside-note">
            <span class="aside-note__icon" aria-hidden="true">✳</span>
            <span>Menos vueltas.<br /><strong>Más momentos que importan.</strong></span>
          </div>
        </div>
        <span class="aside-bottom">MIREO · GESTIÓN CON CALMA</span>
      </aside>
    </div>
  `,
  styleUrl: './auth-layout.scss',
})
export class AuthLayout {}
