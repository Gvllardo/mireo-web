import { Component } from '@angular/core';

@Component({
  selector: 'app-home-illustration',
  template: `
    <div class="hero-art" role="img" aria-label="Ilustración conceptual de una agenda de reservas">
      <div class="art-orbit orbit-one"></div>
      <div class="art-orbit orbit-two"></div>
      <div class="agenda">
        <div class="agenda-top"><span class="agenda-brand">mireo<span>.</span></span><span class="agenda-dots">● ● ●</span></div>
        <div class="agenda-body">
          <div class="agenda-heading"><div><small>TU ESPACIO</small><strong>Un día a la vez.</strong></div><span class="agenda-star">✳</span></div>
          <div class="agenda-line"><span>09:00</span><div class="appointment"><b>Un momento para cuidar</b><small>Tu agenda, en orden</small></div></div>
          <div class="agenda-line"><span>10:00</span><div class="appointment appointment-light"><b>Un encuentro más</b><small>Todo en su lugar</small></div></div>
          <div class="agenda-line"><span>11:00</span><div class="agenda-empty"></div></div>
        </div>
      </div>
      <div class="art-note"><span>✦</span><div>Haz espacio para<br /><strong>lo importante.</strong></div></div>
      <span class="art-caption">ILUSTRACIÓN CONCEPTUAL</span>
    </div>
  `,
  styleUrl: './home-illustration.scss',
})
export class HomeIllustration {}
