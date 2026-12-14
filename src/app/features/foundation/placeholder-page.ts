import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-placeholder-page',
  imports: [RouterLink],
  template: `
    <section class="placeholder" aria-labelledby="page-title">
      <div class="placeholder__symbol" aria-hidden="true">✳</div>
      <span class="placeholder__eyebrow">ESTAMOS PREPARANDO ESTE ESPACIO</span>
      <h1 id="page-title">{{ route.snapshot.data['title'] }}</h1>
      <p>{{ route.snapshot.data['description'] }}</p>
      <div class="placeholder__divider"></div>
      <p class="placeholder__note">
        Estamos construyendo una experiencia más simple para gestionar tu tiempo.
      </p>
      @if (route.snapshot.routeConfig?.path !== 'login') {
        <a class="placeholder__link" routerLink="/auth/login"
          >Volver al inicio <span aria-hidden="true">→</span></a
        >
      }
    </section>
  `,
  styleUrl: './placeholder-page.scss',
})
export class PlaceholderPage {
  protected readonly route = inject(ActivatedRoute);
}
