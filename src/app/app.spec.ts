import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { App } from './app';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import {
  apiErrorInterceptor,
  credentialsInterceptor,
  csrfInterceptor,
} from './core/http/api.interceptors';
import { environment } from '../environments/environment';

describe('App', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(
          withNoXsrfProtection(),
          withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    TestBed.inject(HttpTestingController).expectOne(`${environment.apiBaseUrl}/auth/me`).flush({
      id: 'user',
      email: 'user@example.com',
      emailConfirmed: true,
      activeTenantId: null,
      memberships: [],
    });
    await initialized;
  });

  it('creates the application', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it('loads each prepared route and the not-found page', async () => {
    const harness = await RouterTestingHarness.create();
    const paths: [string, string][] = [
      ['/', 'Iniciar sesión'],
      ['/auth/login', 'Iniciar sesión'],
      ['/auth/register', 'Crear cuenta'],
      ['/auth/confirm-email', 'Confirmar correo'],
      ['/invitations/accept', 'Aceptar invitación'],
      ['/negocios', 'Tus negocios'],
      ['/app/tenant-id/dashboard', 'Inicio'],
      ['/app/tenant-id/services', 'Servicios'],
      ['/app/tenant-id/professionals', 'Profesionales'],
      ['/app/tenant-id/availability', 'Disponibilidad'],
      ['/app/tenant-id/bookings', 'Reservas'],
      ['/app/tenant-id/settings', 'Configuración'],
      ['/reservar/negocio', 'Reserva tu momento'],
      ['/bookings', 'Tu reserva'],
      ['/no-existe', 'Página no encontrada'],
    ];

    for (const [path, title] of paths) {
      await harness.navigateByUrl(path);
      expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(title);
    }
  });
});
